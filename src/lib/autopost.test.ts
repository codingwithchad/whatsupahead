import { readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
	airportText,
	stormThanks,
	thanksText,
	weeklyDue,
	weeklyText,
	weeklyTheme,
	WEEKLY_THEMES,
	pickAirports,
	chainChanges,
	changeWords,
	chainText,
	forecastStory,
	forecastText,
	keepRecent,
	pickChains,
	passOutlook,
	pickForecasts,
	pickPosts,
	postClock,
	postsToUpdate,
	queueUpdates,
	ruleOf,
	updatesToSend,
	ownPost,
	QUIET_PASSES,
	updatePost,
	type ChainChange,
	type PassMemory,
	type PassOutlook,
	type PostEntry
} from './autopost';
import type { PassReport, PassStatus } from './passes';
import type { SnowingSpot } from './snowing';

const HOUR = 3600_000;
// 10 AM Pacific.
const NOW = Date.parse('2026-12-10T10:00:00-08:00');

const spot = (id: string, now = true, state = 'WA'): SnowingSpot => ({
	id,
	name: id,
	kind: 'pass',
	state,
	href: `/passes/${id}`,
	pictured: true,
	preview: `/og/search?place=pass-${id}`,
	gauge: null,
	gaugeFeet: null,
	gaugeMiles: null,
	gaugeLink: null,
	last3: 2,
	sinceSix: 4,
	change24: 4,
	reported: null,
	now
});

const entry = (id: string, hoursAgo: number, over: Partial<PostEntry> = {}): PostEntry => ({
	id,
	name: id,
	state: 'WA',
	at: NOW - hoursAgo * HOUR,
	text: '',
	post: null,
	dry: true,
	...over
});

const ids = (list: SnowingSpot[]) => list.map((s) => s.id);

describe('pickPosts', () => {
	it('posts the first spot snowing now', () => {
		expect(ids(pickPosts([spot('a', false), spot('b'), spot('c')], [], NOW))).toEqual(['b']);
	});

	it('posts one spot in each state at once', () => {
		const list = [spot('a'), spot('b'), spot('c', true, 'OR'), spot('d', true, 'UT')];
		expect(ids(pickPosts(list, [], NOW))).toEqual(['a', 'c', 'd']);
	});

	it('skips a spot with no camera pictures of its own', () => {
		expect(ids(pickPosts([{ ...spot('a'), pictured: false }, spot('b')], [], NOW))).toEqual(['b']);
	});

	it('waits for 3 inches today, so the pictures show snow', () => {
		const light = { ...spot('a'), sinceSix: 2, change24: 2 };
		expect(ids(pickPosts([light, spot('b')], [], NOW))).toEqual(['b']);
	});

	it('posts day and night', () => {
		expect(ids(pickPosts([spot('a')], [], Date.parse('2026-12-10T02:30:00-08:00')))).toEqual(['a']);
		expect(ids(pickPosts([spot('a')], [], Date.parse('2026-12-10T22:00:00-08:00')))).toEqual(['a']);
	});

	it('counts only snow posts', () => {
		const others = [
			entry('a', 1, { kind: 'chains' }),
			entry('b', 1, { kind: 'forecast' }),
			entry('c', 1, { kind: 'forecast' })
		];
		expect(ids(pickPosts([spot('a')], others, NOW))).toEqual(['a']);
	});

	it('waits two hours between posts in one state, not in another', () => {
		const list = [spot('b'), spot('c', true, 'OR')];
		expect(ids(pickPosts(list, [entry('a', 1)], NOW))).toEqual(['c']);
		expect(ids(pickPosts(list, [entry('a', 2.5)], NOW))).toEqual(['b', 'c']);
	});

	it('posts at most three a day in one state, ten in all', () => {
		const wa = [entry('a', 20), entry('b', 12), entry('c', 4)];
		expect(ids(pickPosts([spot('d'), spot('e', true, 'OR')], wa, NOW))).toEqual(['e']);
		const many = Array.from({ length: 10 }, (_, i) => entry(`x${i}`, 20, { state: `S${i}` }));
		expect(pickPosts([spot('d')], many, NOW)).toEqual([]);
	});

	it('skips a spot posted in the last three days', () => {
		expect(ids(pickPosts([spot('a'), spot('b')], [entry('a', 48)], NOW))).toEqual(['b']);
		expect(ids(pickPosts([spot('a')], [entry('a', 80)], NOW))).toEqual(['a']);
	});

	it('tries a spot again after a failed post, but not straight away', () => {
		const failed = [entry('a', 1, { dry: false, error: 'bad key' })];
		expect(pickPosts([spot('a')], failed, NOW)).toEqual([]);
		expect(ids(pickPosts([spot('a')], [entry('a', 3, { error: 'bad key' })], NOW))).toEqual(['a']);
	});
});

describe('keepRecent', () => {
	it('keeps two weeks, oldest first', () => {
		const kept = keepRecent([entry('b', 1), entry('old', 15 * 24), entry('a', 5)], NOW);
		expect(kept.map((e) => e.id)).toEqual(['a', 'b']);
	});
});

describe('chain changes', () => {
	const report = (status: PassStatus, text = ''): PassReport => ({
		id: 1,
		status,
		label: status,
		restrictions: text ? [{ direction: 'Eastbound', text }] : [],
		road: '',
		weather: '',
		tempF: null,
		advisory: false,
		updated: null
	});
	const pass = (id: string, state = 'WA') => ({
		id,
		name: `${id} Pass`,
		route: 'I-90',
		place: `pass-${id}`,
		state
	});
	const MIN = 60_000;

	it('only remembers a pass the first time, so a deploy posts nothing', () => {
		const memory: Record<string, PassMemory> = {};
		const reports = new Map([['snoq', report('chains')]]);
		expect(chainChanges([pass('snoq')], reports, memory, NOW)).toEqual([]);
		expect(memory.snoq).toMatchObject({ posted: 'chains', seen: 'chains' });
	});

	it('posts a change once it has held for half an hour', () => {
		const memory: Record<string, PassMemory> = {
			snoq: { posted: 'open', seen: 'open', since: NOW - 5 * HOUR }
		};
		const reports = new Map([['snoq', report('traction')]]);
		expect(chainChanges([pass('snoq')], reports, memory, NOW)).toEqual([]);
		const later = chainChanges([pass('snoq')], reports, memory, NOW + 30 * MIN);
		expect(later.map((c) => [c.from, c.to])).toEqual([['open', 'traction']]);
	});

	it('a report fixed before then is never posted', () => {
		const memory: Record<string, PassMemory> = {
			snoq: { posted: 'open', seen: 'open', since: NOW - 5 * HOUR }
		};
		chainChanges([pass('snoq')], new Map([['snoq', report('chains')]]), memory, NOW);
		const back = new Map([['snoq', report('open')]]);
		expect(chainChanges([pass('snoq')], back, memory, NOW + 30 * MIN)).toEqual([]);
	});

	it('leaves closures and missing reports alone', () => {
		const memory: Record<string, PassMemory> = {
			snoq: { posted: 'chains', seen: 'chains', since: NOW - 5 * HOUR }
		};
		const closed = new Map([['snoq', report('closed')]]);
		expect(chainChanges([pass('snoq')], closed, memory, NOW)).toEqual([]);
		expect(memory.snoq.seen).toBe('chains');
		const off = new Map([['snoq', report('off-season')]]);
		expect(chainChanges([pass('snoq')], off, memory, NOW + HOUR)).toEqual([]);
	});

	it('starts again after days without a report, not posting last spring as a change', () => {
		const memory: Record<string, PassMemory> = {
			snoq: { posted: 'chains', seen: 'chains', since: NOW - 90 * 24 * HOUR }
		};
		const reports = new Map([['snoq', report('open')]]);
		expect(chainChanges([pass('snoq')], reports, memory, NOW)).toEqual([]);
		expect(chainChanges([pass('snoq')], reports, memory, NOW + HOUR)).toEqual([]);
		expect(memory.snoq.posted).toBe('open');
	});

	const LABEL = {
		chains: 'Chains required',
		required: 'Traction tires required',
		traction: 'Traction tires advised',
		open: 'Open'
	} as const;
	const change = (
		id: string,
		to: ChainChange['to'],
		state = 'WA',
		from: ChainChange['from'] = 'open'
	): ChainChange => ({
		...pass(id, state),
		from,
		to,
		report: {
			...report(
				to === 'required' ? 'chains' : to,
				to === 'chains' ? 'Chains are required on all vehicles except AWD.' : ''
			),
			label: LABEL[to]
		}
	});

	it('tells traction tires required (chains for trucks only) from chains', () => {
		expect(ruleOf({ ...report('chains'), label: 'Traction tires required' })).toBe('required');
		expect(ruleOf({ ...report('chains'), label: 'Chains required' })).toBe('chains');
		expect(ruleOf(report('closed'))).toBe(null);
		// Chains for towing and trucks only: amber for a car, and the words say whose chains came off.
		const trucks = {
			...change('Santiam', 'traction', 'OR', 'chains'),
			report: { ...report('traction'), label: 'Chains required for towing and over 10,000 lb' }
		};
		expect(ruleOf(trucks.report)).toBe('traction');
		expect(changeWords(trucks)).toBe(
			'⚠️ Easing on Santiam Pass (I-90): chains are off for cars, chains required for towing and over 10,000 lb now.'
		);
	});

	it('one post a state with every pass that changed, chains first, an hour apart', () => {
		const list = [change('a', 'traction'), change('b', 'chains'), change('c', 'chains', 'OR')];
		const groups = pickChains(list, [], NOW);
		expect(groups.map((g) => g.map((c) => c.id))).toEqual([['b', 'a'], ['c']]);
		const recent = [entry('x', 0.5, { kind: 'chains' })];
		expect(pickChains(list, recent, NOW).map((g) => g.map((c) => c.id))).toEqual([['c']]);
	});

	it('says what changed, in plain words with a sign, and links the pass', () => {
		expect(chainText([change('Snoqualmie', 'chains')], 'https://x.com', 'fb')).toBe(
			'⛓️❄️ Chains required on Snoqualmie Pass (I-90). Eastbound: Chains are required on all vehicles except AWD.\n\nWhat it means for your car, the latest report and cameras: https://x.com/passes/Snoqualmie?ref=fb'
		);
		const both = change('White', 'required');
		both.report.restrictions = ['Eastbound', 'Westbound'].map((direction) => ({
			direction,
			text: 'Traction Tires Required, Chains required on Vehicles over 10,000 gross vehicle weight.  Oversize Vehicles Prohibited.'
		}));
		expect(chainText([both], 'https://x.com')).toMatch(
			/^⚠️ Traction tires required on White Pass \(I-90\)\. Both ways: Traction Tires Required, Chains required on Vehicles over 10,000 gross vehicle weight\. Oversize Vehicles Prohibited\.\n/
		);
		expect(chainText([change('Stevens', 'open', 'WA', 'traction')], 'https://x.com')).toBe(
			'✅ No more restrictions on Stevens Pass (I-90).\n\nThe latest report and cameras: https://x.com/passes/Stevens'
		);
		expect(chainText([change('White', 'traction', 'WA', 'chains')], 'https://x.com')).toMatch(
			/^⚠️ Easing on White Pass \(I-90\): chains are off, traction tires advised now\./
		);
	});

	it('several passes in a state: a line each and the state link', () => {
		const two = chainText(
			[change('Stevens', 'chains'), change('White', 'open', 'WA', 'traction')],
			'https://x.com',
			'fb'
		);
		expect(two.split('\n')).toEqual([
			'Washington pass update:',
			'⛓️❄️ Stevens Pass (I-90): chains required',
			'✅ White Pass (I-90): no more restrictions',
			'',
			'The latest report and cameras for every pass: https://x.com/passes?in=washington&ref=fb'
		]);
	});

	it('puts an update at the top of the earlier post when its pass changes again', () => {
		const tue = entry('White', 30, {
			kind: 'chains',
			dry: false,
			post: 'p1',
			text: '⛓️❄️ Chains required on White Pass (I-90).'
		});
		const group = entry('chains:WA', 20, {
			kind: 'chains',
			dry: false,
			post: 'p2',
			passes: ['Stevens', 'White'],
			text: 'Washington pass update: ...'
		});
		const off = change('White', 'open', 'WA', 'chains');
		// Every post of the week about White Pass, not one a dry run or a failure made, nor one over a week old.
		expect(postsToUpdate([off], [tue, group], NOW).map((u) => u.entry.post)).toEqual(['p1', 'p2']);
		expect(postsToUpdate([off], [tue], NOW).map((u) => u.entry.post)).toEqual(['p1']);
		expect(postsToUpdate([off], [{ ...tue, dry: true }], NOW)).toEqual([]);
		expect(postsToUpdate([off], [{ ...tue, at: NOW - 8 * 24 * HOUR }], NOW)).toEqual([]);

		const once = updatePost(tue, [off], NOW);
		expect(once.text).toBe(
			'🔄 Update Thu 10:00 AM: No more restrictions on White Pass (I-90): chains are off.\n\n⛓️❄️ Chains required on White Pass (I-90).'
		);
		const again = updatePost(
			{ ...tue, ...once },
			[change('White', 'traction', 'WA', 'open')],
			NOW + HOUR
		);
		// The earlier update about White Pass is no longer true: only the newest stays.
		expect(again.text.split('\n\n')).toEqual([
			'🔄 Update Thu 11:00 AM: Traction tires advised on White Pass (I-90).',
			'⛓️❄️ Chains required on White Pass (I-90).'
		]);
	});

	it('posts only rules going on or getting stricter', () => {
		expect(ownPost(change('a', 'chains', 'WA', 'open'))).toBe(true);
		expect(ownPost(change('a', 'chains', 'WA', 'required'))).toBe(true);
		expect(ownPost(change('a', 'traction', 'WA', 'chains'))).toBe(false);
		expect(ownPost(change('a', 'open', 'WA', 'traction'))).toBe(false);
	});

	it('leaves out the passes few people open, in every kind of post, but still updates their earlier ones', () => {
		expect(ownPost(change('luther', 'chains', 'CA'))).toBe(false);
		expect(pickPosts([spot('luther', true, 'CA')], [], NOW)).toEqual([]);
		const luther = entry('luther', 5, { kind: 'chains', dry: false, post: 'p1', text: 'Chains.' });
		queueUpdates([change('luther', 'open', 'CA', 'chains')], [luther], NOW);
		expect(updatesToSend([luther])).toHaveLength(1);
		// Each is a real pass.
		const files = readdirSync('data/passes', { recursive: true }).map(String);
		for (const id of QUIET_PASSES)
			expect(
				files.some((f) => f.endsWith(`/${id}.json`)),
				id
			).toBe(true);
	});

	it('keeps a refused update to try again, for a day, with the newest words', () => {
		const post = (id: string, hoursAgo: number) =>
			entry(id, hoursAgo, { kind: 'chains', dry: false, post: `p${hoursAgo}`, text: 'Chains.' });
		const log = [post('White', 30), post('White', 5), post('Stevens', 3)];
		expect(updatesToSend(log)).toEqual([]);
		queueUpdates([change('White', 'open', 'WA', 'chains')], log, NOW);
		expect(updatesToSend(log).map((e) => e.post)).toEqual(['p5', 'p30']);
		// The first went up; the other was refused, and the pass has changed again since.
		delete log[1].updateTries;
		log[0].updateTries = 1;
		expect(updatesToSend(log).map((e) => e.post)).toEqual(['p30']);
		queueUpdates([change('White', 'traction', 'WA', 'open')], log, NOW + HOUR);
		expect(updatesToSend(log).map((e) => e.post)).toEqual(['p5', 'p30']);
		expect(log[0].text).toBe(
			'🔄 Update Thu 11:00 AM: Traction tires advised on White Pass (I-90).\n\nChains.'
		);
		log[0].updateTries = 48;
		expect(updatesToSend(log).map((e) => e.post)).toEqual(['p5']);
	});

	it("keeps the lines about a group post's other passes, one line a pass", () => {
		const group = entry('chains:WA', 20, {
			kind: 'chains',
			dry: false,
			post: 'p2',
			passes: ['Stevens', 'White'],
			text: 'Washington pass update: ...'
		});
		const both = updatePost(
			group,
			[change('Stevens', 'open', 'WA', 'chains'), change('White', 'open', 'WA', 'chains')],
			NOW
		);
		const later = updatePost(
			{ ...group, ...both },
			[change('White', 'chains', 'WA', 'open')],
			NOW + HOUR
		);
		expect(later.text.split('\n\n')).toEqual([
			'🔄 Update Thu 11:00 AM: Chains required on White Pass (I-90).',
			'🔄 Update Thu 10:00 AM: No more restrictions on Stevens Pass (I-90): chains are off.',
			'Washington pass update: ...'
		]);
	});
});

describe('snow on the way over the passes', () => {
	const outlook = (id: string, over: Partial<PassOutlook> = {}): PassOutlook => ({
		id,
		name: `${id} Pass`,
		state: 'WA',
		href: `/passes/${id}`,
		preview: `/og/search?place=pass-${id}`,
		feet: 4061,
		inches: 4,
		from: NOW + 11 * HOUR,
		crossBefore: NOW + 11 * HOUR,
		crossAfter: NOW + 24 * HOUR,
		timeZone: 'America/Los_Angeles',
		...over
	});
	const picked = (list: PassOutlook[], log: PostEntry[] = []) =>
		pickForecasts(list, log, NOW).map((g) => g.map((o) => o.id));

	it('one post a state, its snowiest passes first, four at most', () => {
		const list = [
			outlook('a', { inches: 2 }),
			outlook('b', { inches: 6 }),
			outlook('c', { state: 'OR' }),
			outlook('d', { inches: 1 }),
			outlook('e'),
			outlook('f'),
			outlook('g')
		];
		expect(picked(list)).toEqual([['b', 'e', 'f', 'g'], ['c']]);
	});

	it('once a day in a state; a failed try again after two hours', () => {
		expect(picked([outlook('a')], [entry('x', 10, { kind: 'forecast' })])).toEqual([]);
		expect(picked([outlook('a')], [entry('x', 25, { kind: 'forecast' })])).toEqual([['a']]);
		const failed = [entry('x', 3, { kind: 'forecast', error: 'down' })];
		expect(picked([outlook('a')], failed)).toEqual([['a']]);
	});

	it('one pass: when it snows, how much at what height, when to cross', () => {
		// 10 AM: snow from 9 PM.
		expect(forecastText([outlook('Stevens')], 'https://x.com', 'fb', NOW)).toBe(
			'🌨️ Snow on the way at Stevens Pass: about 4 in at the summit (4,061 ft) from about 9 PM tonight. Cross before 9 PM tonight to get ahead of it, or after 10 AM tomorrow once it has passed.\n\nThe best time to cross, hour by hour, and cameras: https://x.com/passes/Stevens?ref=fb\n\nFollow this Page for snow and chain news on your pass.'
		);
	});

	it('a road that ends at a ski area: drive up, at the top of the road', () => {
		const baker = outlook('mt-baker', { name: 'Mt. Baker Highway', feet: 4250, deadEnd: true });
		expect(forecastText([baker], 'https://x.com', 'fb', NOW)).toBe(
			'🌨️ Snow on the way at Mt. Baker Highway: about 4 in at the top of the road (4,250 ft) from about 9 PM tonight. Drive up before 9 PM tonight to get ahead of it, or after 10 AM tomorrow once it has passed.\n\nThe best time to drive up, hour by hour, and cameras: https://x.com/passes/mt-baker?ref=fb\n\nFollow this Page for snow and chain news on your pass.'
		);
	});

	it('several passes: a line and a link each; too soon to beat it, or no end in sight', () => {
		const text = forecastText(
			[
				outlook('Stevens', { crossBefore: NOW + HOUR }),
				outlook('Snoqualmie', { crossBefore: null, crossAfter: null })
			],
			'https://x.com',
			'fb',
			NOW
		);
		expect(text.split('\n\n')).toEqual([
			'🌨️ Snow on the way in the Washington mountains. When to go, hour by hour:',
			'Stevens Pass: about 4 in at the summit (4,061 ft) from about 9 PM tonight. Cross after 10 AM tomorrow, once it has passed (plows need time too). https://x.com/passes/Stevens?ref=fb',
			'Snoqualmie Pass: about 4 in at the summit (4,061 ft) from about 9 PM tonight. It keeps on through the next day: go prepared. https://x.com/passes/Snoqualmie?ref=fb',
			'Follow this Page for snow and chain news on your pass.'
		]);
	});

	it('asks for the follow on Facebook only', () => {
		const text = forecastText([outlook('Stevens')], 'https://x.com', 'th', NOW);
		expect(text).not.toContain('Follow this Page');
	});

	it('a story prints how much, at what height, when, and when to go', () => {
		expect(forecastStory(outlook('Stevens'), NOW)).toEqual({
			headline: { value: 'About 4 in', label: 'from about 9 PM tonight, at the summit (4,061 ft)' },
			advice:
				'Cross before 9 PM tonight to get ahead of it, or after 10 AM tomorrow once it has passed.'
		});
		const baker = outlook('mt-baker', { feet: 4250, deadEnd: true });
		expect(forecastStory(baker, NOW).headline.label).toBe('from about 9 PM tonight, at 4,250 ft');
		expect(forecastStory(baker, NOW).advice).toContain('Drive up before');
	});

	it('reads a pass with snow coming, and none without', () => {
		const pass = {
			id: 'stevens',
			name: 'Stevens Pass',
			place: 'pass-stevens',
			lat: 47.74,
			lon: -121.08,
			elevation_ft: 4061
		};
		const advice = { leaveBefore: 5, leaveAfter: 9 };
		const timeZone = 'America/Los_Angeles';
		const snow = [{ inches: 4, from: 7 }];
		expect(passOutlook(pass, { timeZone, advice: { ...advice, snow } })).toMatchObject({
			state: 'WA',
			inches: 4,
			from: 7,
			crossBefore: 5,
			crossAfter: 9,
			feet: 4061
		});
		expect(passOutlook(pass, { timeZone, advice: { ...advice, snow: [] } })).toBeNull();
	});
});

describe('postClock', () => {
	const tz = 'America/Los_Angeles';
	const at = (iso: string) => Date.parse(`${iso}-08:00`);
	it('says times the way people do', () => {
		expect(postClock(at('2026-12-11T00:00:00'), NOW, tz)).toBe('midnight tonight');
		expect(postClock(at('2026-12-10T21:00:00'), NOW, tz)).toBe('9 PM tonight');
		expect(postClock(at('2026-12-10T21:45:00'), NOW, tz)).toBe('9:45 PM tonight');
		expect(postClock(at('2026-12-10T15:00:00'), NOW, tz)).toBe('3 PM');
		expect(postClock(at('2026-12-10T12:00:00'), NOW, tz)).toBe('noon');
		expect(postClock(at('2026-12-11T09:00:00'), NOW, tz)).toBe('9 AM tomorrow');
		expect(postClock(at('2026-12-12T00:00:00'), NOW, tz)).toBe('Sat midnight');
	});
});

describe('snow on the way at an airport', () => {
	const seaTac = {
		id: 'airport-sea-tac',
		name: 'Sea-Tac Airport',
		state: 'WA',
		href: '/search?place=airport-sea-tac',
		preview: '/og/search?place=airport-sea-tac',
		inches: 2.2,
		from: NOW + 18 * HOUR,
		until: NOW + 24 * HOUR,
		timeZone: 'America/Los_Angeles'
	};

	it('says how much, when, and links the roads to the terminal', () => {
		expect(airportText(seaTac, 'https://whatsupahead.com', 'fb-airport', NOW)).toBe(
			'🌨️ Snow on the way at Sea-Tac Airport: about 2 in from about 4 AM to 10 AM tomorrow. Flying out or picking someone up? Give the roads extra time, and check your flight before you leave.\n\nCameras on the roads to the terminal: https://whatsupahead.com/search?place=airport-sea-tac&ref=fb-airport'
		);
		expect(airportText({ ...seaTac, from: NOW - HOUR }, '', 'fb', NOW)).toContain(
			'about 2 in now until about 10 AM tomorrow.'
		);
	});

	it('posts an inch or more, once a day for each airport', () => {
		const pdx = { ...seaTac, id: 'airport-portland', name: 'Portland Airport', inches: 0.6 };
		expect(pickAirports([seaTac, pdx], [], NOW).map((o) => o.id)).toEqual(['airport-sea-tac']);
		const posted = {
			id: 'airport-sea-tac',
			name: 'x',
			kind: 'airport' as const,
			text: '',
			dry: false,
			post: null
		};
		expect(pickAirports([seaTac], [{ ...posted, at: NOW - 5 * HOUR }], NOW)).toEqual([]);
		expect(pickAirports([seaTac], [{ ...posted, at: NOW - 25 * HOUR }], NOW)).toHaveLength(1);
		// A failed try is tried again after two hours.
		expect(
			pickAirports([seaTac], [{ ...posted, at: NOW - 3 * HOUR, error: 'x' }], NOW)
		).toHaveLength(1);
		// A pass forecast in Washington doesn't hold it back.
		expect(
			pickAirports([seaTac], [{ ...posted, kind: 'forecast' as const, state: 'WA', at: NOW }], NOW)
		).toHaveLength(1);
	});
});

describe('now and then: a storm thank-you and a weekly look', () => {
	const news = (hoursAgo: number, state = 'WA', kind: 'chains' | 'snow' = 'chains') => ({
		id: `x${hoursAgo}`,
		name: 'x',
		kind,
		state,
		text: '',
		at: NOW - hoursAgo * HOUR,
		post: 'p',
		dry: false
	});
	// 90 updates from 72 to 14 hours ago, then a calm half day with 4.
	const storm = [
		...Array.from({ length: 90 }, (_, i) => news(14 + (i * 58) / 90, i % 3 ? 'WA' : 'ID')),
		...[1, 4, 7, 10].map((h) => news(h, 'OR'))
	];

	it('thanks once a big storm calms, in the day, at most every two weeks', () => {
		expect(stormThanks(storm, NOW, 10)).toEqual({ posts: 94, states: 3 });
		expect(stormThanks(storm, NOW, 22)).toBeNull();
		// Still busy: no thank-you yet.
		const busy = [...storm, ...Array.from({ length: 6 }, (_, i) => news(i + 0.5))];
		expect(stormThanks(busy, NOW, 10)).toBeNull();
		// An ordinary winter week, 17 a day: not a big storm.
		const ordinary = Array.from({ length: 50 }, (_, i) => news(13 + i * 1.4));
		expect(stormThanks(ordinary, NOW, 10)).toBeNull();
		const thanked = { ...news(24 * 10), id: 'thanks:x', kind: 'thanks' as const };
		expect(stormThanks([...storm, thanked], NOW, 10)).toBeNull();
		expect(
			stormThanks([...storm, { ...thanked, at: NOW - 15 * 24 * HOUR }], NOW, 10)
		).not.toBeNull();
	});

	it('says what the storm took, then the coffee, and thanks', () => {
		expect(thanksText({ posts: 94, states: 3 }, 'https://buymeacoffee.com/x')).toBe(
			'❄️ What a storm: 94 snow and chain updates across 3 states in the last 4 days, day and night.\n\nIf one of them got you there safely, you can buy us a coffee: https://buymeacoffee.com/x\n\nThanks for following, and for every share. 🙏'
		);
	});

	it('looks at the passes on a quiet Friday morning, once a week, with no ask', () => {
		const friday = { weekday: 'Fri', hour: 11 };
		expect(weeklyDue([news(30)], NOW, friday)).toBe(true);
		expect(weeklyDue([news(30)], NOW, { weekday: 'Sat', hour: 11 })).toBe(false);
		expect(weeklyDue([news(30)], NOW, { weekday: 'Fri', hour: 15 })).toBe(false);
		// Snow news this week: the posts carry the Page.
		expect(weeklyDue([news(5), news(30), news(60)], NOW, friday)).toBe(false);
		const looked = { ...news(24 * 3), id: 'weekly:x', kind: 'weekly' as const };
		expect(weeklyDue([looked], NOW, friday)).toBe(false);
		const text = weeklyText(WEEKLY_THEMES[0], 'https://whatsupahead.com', 'fb-weekly');
		expect(text).toBe(
			'🌊 Heading to the coast this weekend? See the beach cameras and the weather before you go: https://whatsupahead.com/collections/coast?ref=fb-weekly'
		);
		expect(weeklyText(WEEKLY_THEMES[2], 'https://whatsupahead.com', 'fb-weekly')).toMatch(
			/whatsupahead\.com\/\?ref=fb-weekly$/
		);
		// A new theme each week, never road rules.
		const weeks = [0, 1, 2, 3].map((w) => weeklyTheme(NOW + w * 7 * 24 * HOUR).text);
		expect(new Set(weeks).size).toBe(4);
		for (const t of WEEKLY_THEMES) expect(t.text).not.toMatch(/chain|tire|traction|closed/i);
		expect(text).not.toMatch(/coffee/i);
	});
});

import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import {
	chainChanges,
	chainText,
	forecastText,
	keepRecent,
	pickChains,
	pickForecasts,
	passOutlook,
	pickPosts,
	queueUpdates,
	updatesToSend,
	ownPost,
	type ChainChange,
	type PassMemory,
	type PassOutlook,
	type PostEntry,
	airportText,
	stormThanks,
	thanksText,
	weeklyDue,
	weeklyText,
	weeklyTheme,
	pickAirports,
	type AirportOutlook
} from '../autopost';
import { blocksRoad, type PassReport } from '../passes';
import { regionAt, timeZoneAt } from '../regions';
import { dayName } from '../format';
import { COFFEE_URL } from '../brand';
import { localDay } from '../passHistory';
import { postText, snowWords, type SnowingSpot } from '../snowing';
import { getCatalog } from './catalog';
import { crossingTimes } from './crossing';
import { allPassReports } from './passes';
import { snowingNow } from './snowing';
import { homePasses, homeWords } from './driveHome';
import { driveHomeDue, driveHomeText } from '../driveHome';
import { skiSnow } from './skiSnow';
import { storyRun } from './instagram';
import { threadRun } from './threads';
import type { ThreadItem } from '../threads';
import { AREAS } from '../areas';
import {
	middle,
	skiAreasIn,
	gaugesMissing,
	topSnow,
	topSnowCaption,
	topSnowDue,
	topSnowText,
	worthPosting
} from '../topSnow';

// Every half hour, day and night, the site's own Facebook Page posts what drivers and skiers want to know: passes, ski
// areas or parks snowing now (one a state), a pass's chain rules changing, and snow on the way over the passes with
// the best time to cross each. Each post is a preview picture (camera pictures, each source's credit printed on it,
// the same picture a shared link shows) and a few lines with the link. Without FACEBOOK_PAGE_ID and
// FACEBOOK_PAGE_TOKEN it only notes what it would have posted, shown on /stats, so the rules can be watched before
// anything goes up. The notes, and each pass's last posted chain rule, are saved next to the visit counts.

const FILE =
	process.env.AUTOPOST_FILE ||
	path.join(path.dirname(process.env.STATS_FILE || '.stats/stats.json'), 'autopost.json');
const MEMORY_FILE = path.join(path.dirname(FILE), 'autopost-passes.json');
const HOUR = 3600_000;
const EVERY_MS = 30 * 60 * 1000;
const GRAPH = 'https://graph.facebook.com/v24.0';
const SITE = process.env.SITE_URL || 'https://whatsupahead.com';

let started = false;

function readLog(): PostEntry[] {
	try {
		return JSON.parse(readFileSync(FILE, 'utf8')) as PostEntry[];
	} catch {
		return [];
	}
}

function saveLog(log: PostEntry[]) {
	try {
		mkdirSync(path.dirname(FILE), { recursive: true });
		writeFileSync(`${FILE}.tmp`, JSON.stringify(log));
		renameSync(`${FILE}.tmp`, FILE);
	} catch (err) {
		console.warn(`[autopost] could not save: ${(err as Error).message}`);
	}
}

function readMemory(): Record<string, PassMemory> {
	try {
		return JSON.parse(readFileSync(MEMORY_FILE, 'utf8')) as Record<string, PassMemory>;
	} catch {
		return {};
	}
}

function saveMemory(memory: Record<string, PassMemory>) {
	try {
		mkdirSync(path.dirname(MEMORY_FILE), { recursive: true });
		writeFileSync(`${MEMORY_FILE}.tmp`, JSON.stringify(memory));
		renameSync(`${MEMORY_FILE}.tmp`, MEMORY_FILE);
	} catch (err) {
		console.warn(`[autopost] could not save the passes: ${(err as Error).message}`);
	}
}

/** The posts so far, newest first, and whether it really posts. Dry runs show only until the Page's key is set. */
export function autopostLog(): { live: boolean; entries: PostEntry[] } {
	const live = pageKey() !== null;
	return {
		live,
		entries: readLog()
			.filter((e) => !live || !e.dry)
			.reverse()
	};
}

function pageKey(): { page: string; token: string } | null {
	const page = process.env.FACEBOOK_PAGE_ID;
	const token = process.env.FACEBOOK_PAGE_TOKEN;
	return page && token ? { page, token } : null;
}

/** The health check's last look at the Page key: Facebook is asked about it twice a day. */
let keyLook: { at: number; problem: string | undefined } | null = null;
/** Warn this long before the key's data access ends (Meta renews it when someone signs in to the app again). */
const KEY_WARN_DAYS = 14;

/**
 * For the daily health check (which emails the owner): null without a key; a problem when the last post failed, the
 * key no longer works, or its data access ends within two weeks. Never says the key.
 */
export async function facebookProblem(now = Date.now()): Promise<string | null | undefined> {
	const key = pageKey();
	if (!key) return null;
	const last = readLog()
		.filter((e) => !e.dry)
		.at(-1);
	if (last?.error)
		return `the last post failed: ${last.error.replace(/https?:\S+/g, '').slice(0, 100)}`;
	if (!keyLook || now - keyLook.at > 12 * HOUR) {
		const res = await fetch(
			`${GRAPH}/debug_token?${new URLSearchParams({ input_token: key.token, access_token: key.token })}`,
			{ signal: AbortSignal.timeout(10000) }
		);
		const body = (await res.json().catch(() => ({}))) as {
			data?: { is_valid?: boolean; data_access_expires_at?: number };
		};
		const ends = body.data?.data_access_expires_at;
		const days = ends ? Math.floor((ends * 1000 - now) / 86_400_000) : null;
		keyLook = {
			at: now,
			problem:
				!res.ok || body.data?.is_valid === false
					? 'the Page key no longer works'
					: days !== null && days <= KEY_WARN_DAYS
						? `the Page key's data access ends in ${days} days`
						: undefined
		};
	}
	return keyLook.problem;
}

/** A photo post on the Page. Returns Facebook's id for it. Facebook's error message never holds the key. */
async function postPhoto(
	key: { page: string; token: string },
	picture: string,
	caption: string
): Promise<string> {
	const res = await fetch(`${GRAPH}/${encodeURIComponent(key.page)}/photos`, {
		method: 'POST',
		body: new URLSearchParams({ url: picture, caption, access_token: key.token }),
		signal: AbortSignal.timeout(30000)
	});
	const body = (await res.json().catch(() => ({}))) as {
		post_id?: string;
		id?: string;
		error?: { message?: string };
	};
	if (!res.ok || body.error)
		throw new Error(body.error?.message ?? `Facebook answered ${res.status}`);
	return body.post_id ?? body.id ?? '';
}

/** New words for one of the Page's own posts (an update at the top of an old chain post). */
async function editPost(key: { page: string; token: string }, post: string, message: string) {
	const res = await fetch(`${GRAPH}/${encodeURIComponent(post)}`, {
		method: 'POST',
		body: new URLSearchParams({ message, access_token: key.token }),
		signal: AbortSignal.timeout(30000)
	});
	const body = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
	if (!res.ok || body.error)
		throw new Error(body.error?.message ?? `Facebook answered ${res.status}`);
}

/** Puts the waiting updates on the Page. Once Facebook says "too often", the rest wait for the next run. */
async function sendUpdates(key: { page: string; token: string }, log: PostEntry[]) {
	for (const e of updatesToSend(log))
		try {
			await editPost(key, e.post!, e.text);
			delete e.updateTries;
			delete e.updateError;
			console.log(`[autopost] updated ${e.id}`);
		} catch (err) {
			e.updateTries = (e.updateTries ?? 0) + 1;
			e.updateError = (err as Error).message;
			console.warn(`[autopost] update ${e.id}: ${e.updateError}`);
			if (/limit/i.test(e.updateError)) break;
		}
}

/** Posts each entry's picture with its text (or only notes it, without the Page's key), and returns the entries. */
async function send(
	key: { page: string; token: string } | null,
	posts: { entry: Omit<PostEntry, 'at' | 'post' | 'dry'>; picture: string }[],
	now: number
): Promise<PostEntry[]> {
	const out: PostEntry[] = [];
	for (const { entry: e, picture } of posts) {
		const entry: PostEntry = { ...e, at: Date.now(), post: null, dry: !key };
		if (key)
			try {
				// A fresh picture each time (the preview is otherwise kept for a while).
				entry.post = await postPhoto(
					key,
					`${SITE}${picture}${picture.includes('?') ? '&' : '?'}v=${now}`,
					entry.text
				);
				console.log(`[autopost] posted ${entry.id}`);
			} catch (err) {
				entry.error = (err as Error).message;
				console.warn(`[autopost] ${entry.id}: ${entry.error}`);
			}
		out.push(entry);
	}
	return out;
}

/** Snowing now, one spot a state. */
/** The last run's spots with new snow, to tell whether a Threads snow post still holds. */
let snowSpots: SnowingSpot[] = [];

async function snowPosts(log: PostEntry[], now: number) {
	const spots = await snowingNow(now);
	snowSpots = spots;
	return pickPosts(spots, log, now).map((spot) => ({
		entry: {
			id: spot.id,
			name: spot.name,
			kind: 'snow' as const,
			state: spot.state,
			text: `❄️ ${postText(spot, SITE, 'fb-snow')}`
		},
		// Only cameras up on the mountain, or the card with the name: not a valley road under "Snowing".
		picture: `${spot.preview}&near=1`,
		threads: [
			{
				key: spot.id,
				kind: 'snow' as const,
				name: spot.name,
				text: `❄️ ${postText(spot, SITE, 'th-snow')}`,
				picture: `${spot.preview}&near=1&shape=tall&news=snow`
			}
		] as ThreadItem[]
	}));
}

/** The passes whose chain rules changed. Updates `memory`. */
async function chainNews(memory: Record<string, PassMemory>, now: number) {
	const { passes } = getCatalog();
	const reports = await allPassReports(passes);
	return chainChanges(
		passes.map((p) => ({
			id: p.id,
			name: p.name,
			route: p.route,
			place: p.place,
			state: regionAt(p.lat, p.lon)?.abbr ?? null,
			timeZone: timeZoneAt(p.lat, p.lon)
		})),
		reports,
		memory,
		now
	);
}

/** Threads: a post a pass, or a reply under its earlier post when that is still up. The rest is only ever a reply. */
const chainThread = (c: ChainChange): ThreadItem => ({
	key: c.id,
	kind: 'chains',
	name: c.name,
	text: chainText([c], SITE, 'th-chains'),
	picture: `/og/search?place=${encodeURIComponent(c.place)}&shape=tall&news=chains`,
	rule: c.to,
	replyOnly: !ownPost(c)
});

/** Chain rules that went on or got stricter, one post a state. */
const chainPosts = (changes: ChainChange[], log: PostEntry[], now: number) =>
	pickChains(changes, log, now).map((group) => ({
		group,
		entry: {
			id: group.length === 1 ? group[0].id : `chains:${group[0].state}`,
			name: group.map((c) => c.name).join(', '),
			kind: 'chains' as const,
			state: group[0].state,
			passes: group.map((c) => c.id),
			text: chainText(group, SITE, 'fb-chains')
		},
		picture: `/og/search?place=${encodeURIComponent(group[0].place)}`,
		threads: group.map(chainThread)
	}));

/** Summit forecasts for every pass every three hours (Open-Meteo, one call a pass, kept for the pass pages too). */
const FORECAST_EVERY = 3 * HOUR;
let forecastAt = 0;

/** Snow on the way over the passes, with when to cross each: one post a day in each state. */
async function forecastPosts(log: PostEntry[], now: number) {
	if (now - forecastAt < FORECAST_EVERY) return [];
	forecastAt = now;
	const { passes } = getCatalog();
	const reports = await allPassReports(passes).catch(() => new Map<string, PassReport>());
	const outlooks: PassOutlook[] = [];
	// One at a time, gently; a road shut for the winter or closed now is left out.
	for (const p of passes) {
		if (reports.get(p.id)?.status === 'closed' || blocksRoad(p, reports.get(p.id), now)) continue;
		const crossing = await crossingTimes([{ pass: p, minutesToPass: 0 }], now);
		const outlook = crossing && passOutlook(p, crossing);
		if (outlook) outlooks.push(outlook);
	}
	return pickForecasts(outlooks, log, now).map((group) => ({
		entry: {
			id: group.length === 1 ? group[0].id : `forecast:${group[0].state}`,
			name: group.map((o) => o.name).join(', '),
			kind: 'forecast' as const,
			state: group[0].state,
			text: forecastText(group, SITE, 'fb-forecast', now)
		},
		picture: group[0].preview,
		threads: [
			{
				key: `forecast:${group[0].state ?? group[0].id}`,
				kind: 'forecast' as const,
				name: group.map((o) => o.name).join(', '),
				text: forecastText(group, SITE, 'th-forecast', now),
				picture: `${group[0].preview}&shape=tall`
			}
		] as ThreadItem[]
	}));
}

/** City airports where a little snow snarls the roads to the terminal: Sea-Tac and Portland. */
const SNOW_AIRPORTS = ['airport-sea-tac', 'airport-portland'];
let airportAt = 0;

/** Snow on the way at a city airport: one post an airport a day while an inch or more is forecast. */
async function airportPosts(log: PostEntry[], now: number) {
	if (now - airportAt < FORECAST_EVERY) return [];
	airportAt = now;
	const { places } = getCatalog();
	const outlooks: AirportOutlook[] = [];
	for (const id of SNOW_AIRPORTS) {
		const place = places.find((p) => p.id === id);
		if (!place) continue;
		const crossing = await crossingTimes(
			[
				{
					pass: { id: place.id, name: place.name, lat: place.lat, lon: place.lon },
					minutesToPass: 0
				}
			],
			now
		);
		const snow = crossing?.advice.snow[0];
		if (!crossing || !snow) continue;
		outlooks.push({
			id: place.id,
			// "Sea-Tac Airport (SEA)" reads as "Sea-Tac Airport" in a sentence.
			name: place.name.replace(/\s*\([A-Z]{3}\)$/, ''),
			state: regionAt(place.lat, place.lon)?.abbr ?? null,
			href: `/search?place=${encodeURIComponent(place.id)}`,
			preview: `/og/search?place=${encodeURIComponent(place.id)}`,
			inches: snow.inches,
			from: snow.from,
			until: snow.until,
			timeZone: crossing.timeZone
		});
	}
	return pickAirports(outlooks, log, now).map((o) => ({
		entry: {
			id: o.id,
			name: o.name,
			kind: 'airport' as const,
			state: o.state,
			text: airportText(o, SITE, 'fb-airport', now)
		},
		picture: o.preview,
		threads: [
			{
				key: o.id,
				kind: 'airport' as const,
				name: o.name,
				text: airportText(o, SITE, 'th-airport', now),
				picture: `${o.preview}&shape=tall`
			}
		] as ThreadItem[]
	}));
}

/** Where the Page's people are: the thank-you waits for the day, the weekly look for Friday morning. */
const PAGE_TZ = 'America/Los_Angeles';

/** The pass posted about most in the last four days (its picture for the thank-you), else the first pass. */
function busiestPass(log: PostEntry[], now: number) {
	const { passes } = getCatalog();
	const count = new Map<string, number>();
	for (const e of log)
		if (now - e.at < 4 * HOUR * 24 && !e.error)
			for (const id of e.passes ?? [e.id]) count.set(id, (count.get(id) ?? 0) + 1);
	return [...passes].sort((a, b) => (count.get(b.id) ?? 0) - (count.get(a.id) ?? 0))[0];
}

/** Now and then: a thank-you with the coffee link once a big storm calms, and a weekly look in a quiet week. */
async function nowAndThenPosts(log: PostEntry[], now: number) {
	const hour = Number(
		new Intl.DateTimeFormat('en-US', {
			timeZone: PAGE_TZ,
			hour: 'numeric',
			hourCycle: 'h23'
		}).format(now)
	);
	const weekday = new Date(now).toLocaleDateString('en-US', {
		timeZone: PAGE_TZ,
		weekday: 'short'
	});
	const day = localDay(now, PAGE_TZ);
	const posts: { entry: Omit<PostEntry, 'at' | 'post' | 'dry'>; picture: string }[] = [];
	const storm = COFFEE_URL ? stormThanks(log, now, hour) : null;
	const pass = busiestPass(log, now);
	if (storm && pass)
		posts.push({
			entry: {
				id: `thanks:${day}`,
				name: 'Storm thank-you',
				kind: 'thanks',
				state: null,
				text: thanksText(storm, COFFEE_URL)
			},
			picture: `/og/search?place=${encodeURIComponent(pass.place)}`
		});
	if (weeklyDue(log, now, { weekday, hour })) {
		const theme = weeklyTheme(now);
		posts.push({
			entry: {
				id: `weekly:${day}`,
				name: 'Weekly look',
				kind: 'weekly',
				state: null,
				text: weeklyText(theme, SITE, 'fb-weekly')
			},
			// It stays up: only cameras whose past pictures we may keep (no ODOT).
			picture: `/og/collection/${theme.list}?keep=1`
		});
	}
	return posts;
}

/** Early on a holiday morning, once: the big passes, and whether today or tomorrow has less snow for the drive home. */
async function driveHomePosts(log: PostEntry[], now: number) {
	const day = localDay(now, PAGE_TZ);
	const hour = Number(
		new Intl.DateTimeFormat('en-US', {
			timeZone: PAGE_TZ,
			hour: 'numeric',
			hourCycle: 'h23'
		}).format(now)
	);
	if (!driveHomeDue(log, day, hour)) return [];
	const passes = await homePasses(now);
	const words = homeWords(now, 'long');
	const id = `drive-home:${day}`;
	return [
		{
			entry: {
				id,
				name: 'The drive home',
				kind: 'forecast' as const,
				state: null,
				text: driveHomeText(passes, words, SITE, 'fb-christmas')
			},
			picture: '/og/drive-home',
			threads: [
				{
					key: id,
					kind: 'forecast' as const,
					name: 'The drive home',
					text: driveHomeText(passes, words, SITE, 'th-christmas', true),
					picture: '/og/drive-home'
				}
			] as ThreadItem[]
		}
	];
}

/** The gauges are read for this at most once an hour (the ski areas page keeps them for 30 minutes too). */
const TOP_EVERY = HOUR;
let topAt = 0;
/**
 * An area whose gauges didn't all answer waits for the next half hour and asks again, for up to this long; then
 * it goes up with what there is (a gauge that is broken for days mustn't stop the post).
 */
const TOP_HOLD = HOUR;
/** When each area's list was first held back, by area and day. */
const topHeld = new Map<string, number>();

/**
 * The morning's most new snow in each mountain area, one area each half hour, from 6 AM to noon there; an area
 * with less than 3 inches at its snowiest ski area isn't posted.
 */
async function topSnowPosts(log: PostEntry[], now: number) {
	const { places, collections } = getCatalog();
	const also = collections.find((c) => c.id === 'ski-areas')?.also ?? [];
	const due = AREAS.filter((a) => a.kind === 'mountains')
		.map((area) => ({ area, list: skiAreasIn(area, places, also) }))
		.filter(
			({ area, list }) =>
				list.length && topSnowDue(area, timeZoneAt(middle(area).lat, middle(area).lon), log, now)
		);
	if (!due.length || now - topAt < TOP_EVERY) return [];
	topAt = now;
	const snow = await skiSnow(
		due.flatMap((d) => d.list),
		now
	);
	let held = false;
	for (const [key, at] of topHeld) if (now - at > 24 * HOUR) topHeld.delete(key);
	for (const { area, list } of due) {
		const lines = topSnow(list, snow);
		const missing = gaugesMissing(list, snow);
		if (missing.length) {
			const key = `${area.id}:${new Date(now).toISOString().slice(0, 10)}`;
			const since = topHeld.get(key) ?? now;
			topHeld.set(key, since);
			if (now - since < TOP_HOLD) {
				console.warn(`[autopost] top:${area.id} waits: no numbers from ${missing.join(', ')}`);
				held = true;
				continue;
			}
			console.warn(`[autopost] top:${area.id} goes up without ${missing.join(', ')}`);
		}
		if (!worthPosting(lines)) continue;
		// The next area waits for the next half hour (and the gauges are read again then).
		topAt = 0;
		return [
			{
				entry: {
					id: `top:${area.id}`,
					name: area.name,
					kind: 'top' as const,
					state: null,
					text: topSnowText(area, lines, SITE, 'fb-top')
				},
				picture: `/og/top-snow/${area.id}`,
				// Instagram's feed and Threads keep these, dated: the profile's history of snowy mornings.
				feed: {
					id: `feed:${area.id}:${new Date(now).toISOString().slice(0, 10)}`,
					name: area.name,
					picture: `/og/top-snow/${area.id}?shape=tall&keep=1`,
					caption: topSnowCaption(
						area,
						lines,
						dayName(now, timeZoneAt(middle(area).lat, middle(area).lon))
					)
				},
				threads: [
					{
						key: `top:${area.id}:${new Date(now).toISOString().slice(0, 10)}`,
						kind: 'top' as const,
						name: area.name,
						text: topSnowText(
							area,
							lines,
							SITE,
							'th-top',
							dayName(now, timeZoneAt(middle(area).lat, middle(area).lon))
						),
						picture: `/og/top-snow/${area.id}?shape=tall&keep=1`
					}
				] as ThreadItem[]
			}
		];
	}
	// A held area is asked about again next half hour, not in an hour.
	if (held) topAt = 0;
	return [];
}

/** One part of a run; a source that fails only skips that part. */
async function part<T>(name: string, run: () => Promise<T[]>): Promise<T[]> {
	try {
		return await run();
	} catch (err) {
		console.warn(`[autopost] ${name}: ${(err as Error).message}`);
		return [];
	}
}

async function tick() {
	const now = Date.now();
	const log = readLog();
	const memory = readMemory();
	const key = pageKey();
	const changes = await part('chains', () => chainNews(memory, now));
	const updateOnly = changes.filter((c) => !ownPost(c));
	const chains = chainPosts(changes.filter(ownPost), log, now);
	const snow = await part('snow', () => snowPosts(log, now));
	const sentSnow = await send(key, snow, now);
	const sentChains = await send(key, chains, now);
	const forecast = await part('forecast', () => forecastPosts(log, now));
	const sentForecast = await send(key, forecast, now);
	const airport = await part('airport', () => airportPosts(log, now));
	const sentAirport = await send(key, airport, now);
	const home = await part('drive home', () => driveHomePosts(log, now));
	const sentHome = await send(key, home, now);
	const top = await part('top snow', () => topSnowPosts(log, now));
	const sentTop = await send(key, top, now);
	const nowAndThen = await part('now and then', () => nowAndThenPosts(log, now));
	const sentNowAndThen = await send(key, nowAndThen, now);
	const entries = [
		...sentSnow,
		...sentChains,
		...sentForecast,
		...sentAirport,
		...sentHome,
		...sentTop,
		...sentNowAndThen
	];
	// Instagram: only the morning's most new snow, in the feed. Stories (a story or a video with every post) stopped on
	// 2026-12-21: 716 in 30 days had about one view each, no follows and two visits, and the videos used the server's
	// one core in a storm.
	const feed = top.flatMap((p, i) => (sentTop[i].error ? [] : [p.feed]));
	await storyRun([], now, feed).catch((err) =>
		console.warn(`[instagram] ${(err as Error).message}`)
	);
	// Threads too, with every kind (snow on the way as well), for the posts that went up.
	const sentForecastOk = forecast.map((_, i) => !sentForecast[i].error);
	const threads: ThreadItem[] = [
		...snow.flatMap((p, i) => (sentSnow[i].error ? [] : p.threads)),
		...chains.flatMap((p, i) => (sentChains[i].error ? [] : p.threads)),
		...updateOnly.map(chainThread),
		...forecast.flatMap((p, i) => (sentForecastOk[i] ? p.threads : [])),
		...airport.flatMap((p, i) => (sentAirport[i].error ? [] : p.threads)),
		...home.flatMap((p, i) => (sentHome[i].error ? [] : p.threads)),
		...top.flatMap((p, i) => (sentTop[i].error ? [] : p.threads))
	];
	await threadRun(
		threads,
		{
			// Still true: the pass's rule is the one posted last; it is still snowing there.
			holds: (e) =>
				e.kind === 'chains'
					? e.rule !== 'open' && memory[e.key]?.seen === e.rule
					: snowSpots.some((s) => s.id === e.key && s.now),
			stillSnowing: (e) => {
				const s = snowSpots.find((x) => x.id === e.key && x.now);
				const words = s && snowWords(s);
				if (!s || !words) return null;
				return {
					key: s.id,
					kind: 'snow',
					name: s.name,
					text: `🔄 Still snowing at ${s.name}: ${words}. ${SITE}${s.href}${s.href.includes('?') ? '&' : '?'}ref=th-snow`,
					picture: `${s.preview}&near=1&shape=tall&news=snow`
				};
			}
		},
		now
	).catch((err) => console.warn(`[threads] ${(err as Error).message}`));
	// A chain change is posted once it went up (or would have, in a dry run); a failed one is tried again. Easing
	// and the quiet passes have no post of their own.
	const news = [
		...updateOnly,
		...chains.filter((_, i) => !sentChains[i].error).flatMap((p) => p.group)
	];
	for (const c of news) memory[c.id].posted = c.to;
	// Someone may see Tuesday's "chains required" on Friday: the earlier posts about each pass get the change at their
	// top. For those without a post that is the only place it is said, so a refused update is tried again.
	if (key) queueUpdates(news, log, now);
	const updates = key ? updatesToSend(log).length : 0;
	if (key && updates) await sendUpdates(key, log);
	saveMemory(memory);
	if (entries.length || updates) saveLog(keepRecent([...log, ...entries], now));
}

/**
 * One run at a time. The log is saved at the end of a run, and a storm's run can outlast the half hour (each story
 * waits on a drawing, and a video on Instagram), so a second run on top of it would post the same news again.
 */
let running = false;
async function run() {
	if (running) {
		console.warn('[autopost] the last run is still going; skipped this one');
		return;
	}
	running = true;
	try {
		await tick();
	} catch (err) {
		console.warn(`[autopost] ${(err as Error).message}`);
	} finally {
		running = false;
	}
}

/** Start watching for snow. Safe to call more than once. */
export function startAutopost() {
	if (started) return;
	started = true;
	const first = setTimeout(() => void run(), 2 * 60_000);
	const timer = setInterval(() => void run(), EVERY_MS);
	first.unref?.();
	timer.unref?.();
}

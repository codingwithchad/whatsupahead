import { clockWithDay } from './format';
import { HEAVY_CHAINS, type PassReport, type PassStatus } from './passes';
import { DEFAULT_TIME_ZONE, REGIONS, regionAt } from './regions';
import type { SnowingSpot } from './snowing';

/**
 * What a post is about: snow falling at a spot, a pass's chain rules changing, snow on the way over the passes
 * (with the best time to cross each), or the morning's most new snow in a mountain area. Each has its own limits.
 */
export type PostKind = 'snow' | 'chains' | 'forecast' | 'airport' | 'top' | 'thanks' | 'weekly';

/** One post to the site's Facebook Page, or one it would have made (a dry run, before the Page's key is set). */
export interface PostEntry {
	/** The spot or pass (`chains:WA`, `forecast:WA` for a post about several passes). */
	id: string;
	name: string;
	/** Missing on the first posts, which were all snow. */
	kind?: PostKind;
	/** The spot's state ("WA"), as each state has its own spacing and daily limit. */
	state?: string | null;
	at: number;
	text: string;
	/** Facebook's id for the post, when it went up. */
	post: string | null;
	/** A chain post's passes (its id alone for one pass), to update the post when they change again. */
	passes?: string[];
	/** Update lines put at the top of the post since, newest first, and its words before them. */
	updates?: string[];
	original?: string;
	/** Why the last update didn't go up. */
	updateError?: string;
	/** Set while `text` has an update Facebook doesn't show yet: how many times it was refused. */
	updateTries?: number;
	dry: boolean;
	error?: string;
}

const HOUR = 3600_000;
const kindOf = (e: PostEntry): PostKind => e.kind ?? 'snow';
const ofKind = (log: PostEntry[], kind: PostKind) => log.filter((e) => kindOf(e) === kind);
const linkWith = (href: string, ref?: string) =>
	ref ? `${href}${href.includes('?') ? '&' : '?'}ref=${ref}` : href;

/**
 * Passes few people open from a post, so the Page leaves them out and gives the room to the ones they do: each had 2
 * posts or more from December 13 to 26, 2026, fewer than 10 visits to its page and less than one a post (Lookout and
 * Fourth of July had 15). Their pages stay as they are, and posts already up about them still get their updates. Look
 * again now and then: a pass left out here can't earn its way back.
 */
export const QUIET_PASSES = new Set([
	'bennett',
	'big-bear',
	'big-cottonwood',
	'brockway',
	'carson',
	'conway',
	'horseshoe-bend',
	'little-cottonwood',
	'luther',
	'manastash-ridge',
	'mores-creek',
	'sherwin',
	'targee',
	'willow-creek',
	'yuba'
]);

// ---- Snow falling now ----------------------------------------------------------------------------------------

/** The Page should read like people watching the mountains, not a feed: a few posts a day for each state. */
const PER_STATE_PER_DAY = 3;
export const MAX_PER_DAY = 10;
/** Posts in one state at least this far apart; different states go out together. */
const SPACING = 2 * HOUR;
/** The same spot again only after this long: a storm lasts days. */
const SAME_SPOT = 3 * 24 * HOUR;
/**
 * New snow today before a spot is posted: with an inch or two, the cameras (often lower than the gauge, or in fog)
 * show wet pavement under a line that says snowing.
 */
const POST_INCHES = 3;

/**
 * The spots to post about now, at any hour, at most one a state: each snowing now with 3 inches or more today and its
 * own camera pictures, not posted about in three days. A state's posts are two hours apart and three a day, and ten
 * a day in all. Dry runs and failed tries count too, so a dry run shows what would really go up and a failing post
 * isn't retried every half hour. `spots` comes snowing now first, most snow first.
 */
export function pickPosts(spots: SnowingSpot[], all: PostEntry[], now: number): SnowingSpot[] {
	const log = ofKind(all, 'snow');
	const day = log.filter((e) => now - e.at < 24 * HOUR && !e.error);
	const posted = new Set(log.filter((e) => !e.error && now - e.at < SAME_SPOT).map((e) => e.id));
	const today = (s: SnowingSpot) => Math.max(s.sinceSix ?? 0, s.change24 ?? 0);
	const stateOf = (s: SnowingSpot) => s.state ?? s.id;
	const busy = (state: string) =>
		log.some((e) => e.state === state && now - e.at < SPACING) ||
		day.filter((e) => e.state === state).length >= PER_STATE_PER_DAY;
	const out: SnowingSpot[] = [];
	for (const s of spots) {
		if (day.length + out.length >= MAX_PER_DAY) break;
		const state = stateOf(s);
		if (!s.now || !s.pictured || today(s) < POST_INCHES || posted.has(s.id)) continue;
		if (s.kind === 'pass' && QUIET_PASSES.has(s.id)) continue;
		if (busy(state) || out.some((o) => stateOf(o) === state)) continue;
		out.push(s);
	}
	return out;
}

// ---- Chain rules changing ------------------------------------------------------------------------------------

/**
 * The rules a chain post is about, worst first. "Required" is traction tires required, with chains only for big
 * trucks (WSDOT's "Chains required on vehicles over 10,000 GVW"): for a car, not chains. Closures and "no report"
 * are left to the pass pages.
 */
export type Rule = 'chains' | 'required' | 'traction' | 'open';
const RULES: Rule[] = ['chains', 'required', 'traction', 'open'];

/** The rule a pass report gives, if it gives one. */
export function ruleOf(report: PassReport | undefined): Rule | null {
	if (report?.status === 'chains' && report.label === 'Traction tires required') return 'required';
	return RULES.find((r) => r === report?.status) ?? null;
}

/** What we last posted about a pass, and what its report says lately (since when). */
export interface PassMemory {
	posted: Rule;
	seen: Rule;
	since: number;
	/** The last time its report gave a rule. */
	read?: number;
}

export interface ChainChange {
	id: string;
	name: string;
	route: string;
	/** The pass's place, for its preview picture. */
	place: string;
	state: string | null;
	/** Where the pass is, for the time in an update line; Pacific when missing. */
	timeZone?: string;
	from: Rule;
	to: Rule;
	report: PassReport;
}

/** A new rule must hold this long (two checks half an hour apart), so a report fixed a minute later isn't posted. */
const STEADY = 25 * 60_000;
/**
 * A pass with no rule this long (reports over for the season, or closed for days) starts again from what its report
 * says, so the first report next winter isn't posted as a change from last spring.
 */
const FORGET = 3 * 24 * HOUR;
/** One chain post an hour in a state, with every pass that changed in it; eight a day. */
const CHAIN_SPACING = HOUR;
const CHAINS_PER_STATE_PER_DAY = 8;

/**
 * The passes whose chain rules changed from what was last posted and have held for half an hour. `memory` is
 * updated in place (except `posted`, set once the post goes up). A pass seen for the first time (or after days
 * without a rule) is only remembered, so a deploy doesn't post every pass.
 */
export function chainChanges(
	passes: {
		id: string;
		name: string;
		route: string;
		place: string;
		state: string | null;
		timeZone?: string;
	}[],
	reports: Map<string, PassReport>,
	memory: Record<string, PassMemory>,
	now: number
): ChainChange[] {
	const out: ChainChange[] = [];
	for (const p of passes) {
		const report = reports.get(p.id);
		const rule = ruleOf(report);
		if (!report || !rule) continue;
		const m = memory[p.id];
		if (!m || now - (m.read ?? m.since) > FORGET) {
			memory[p.id] = { posted: rule, seen: rule, since: now, read: now };
			continue;
		}
		m.read = now;
		if (m.seen !== rule) {
			m.seen = rule;
			m.since = now;
		}
		if (rule !== m.posted && now - m.since >= STEADY)
			out.push({ ...p, from: m.posted, to: rule, report });
	}
	return out;
}

/**
 * The chain posts to make now: one for each state with changes, unless the state had one in the last hour (its
 * changes wait, and one that flips back before then is never posted). Chains first.
 */
export function pickChains(changes: ChainChange[], all: PostEntry[], now: number): ChainChange[][] {
	const log = ofKind(all, 'chains');
	const busy = (state: string) =>
		log.some((e) => e.state === state && now - e.at < CHAIN_SPACING) ||
		log.filter((e) => e.state === state && !e.error && now - e.at < 24 * HOUR).length >=
			CHAINS_PER_STATE_PER_DAY;
	const states = [...new Set(changes.map((c) => c.state ?? c.id))];
	return states
		.filter((s) => !busy(s))
		.map((s) =>
			changes
				.filter((c) => (c.state ?? c.id) === s)
				.sort((a, b) => RULES.indexOf(a.to) - RULES.indexOf(b.to))
		);
}

/** A sign to see at a glance in a feed: chains, a tire rule, or clear. */
const ICON: Record<Rule, string> = { chains: '⛓️❄️', required: '⚠️', traction: '⚠️', open: '✅' };
/**
 * What coming off sounds like, for each rule. Nothing for `traction`: it was an advisory (WSDOT, ODOT's "carry
 * chains") or chains for towing and trucks only, and "No more restrictions" says it for both.
 */
const LIFTED: Record<Rule, string> = {
	chains: 'chains are off',
	required: 'traction tires are no longer required',
	traction: '',
	open: ''
};
const worse = (c: ChainChange) => RULES.indexOf(c.to) < RULES.indexOf(c.from);
/** Rules going on or getting stricter get a post of their own; the rest only updates the earlier posts. */
export const ownPost = (c: ChainChange) => worse(c) && !QUIET_PASSES.has(c.id);
const sentence = (s: string) =>
	s
		.trim()
		.replace(/\s+/g, ' ')
		.replace(/[.\s]+$/, '');
/** "Traction tires required", in the middle of a sentence. */
const lower = (label: string) => label.charAt(0).toLowerCase() + label.slice(1);

/** "⛓️❄️ Chains required on Snoqualmie Pass (I-90).", "✅ No more restrictions on Stevens Pass (US 2): ..." */
export function changeWords(c: ChainChange): string {
	const pass = `${c.name} (${c.route})`;
	if (c.to === 'open')
		return `${ICON.open} No more restrictions on ${pass}${LIFTED[c.from] ? `: ${LIFTED[c.from]}` : ''}.`;
	if (worse(c)) return `${ICON[c.to]} ${c.report.label} on ${pass}.`;
	// "Chains are off for cars, chains required for towing and over 10,000 lb now."
	const off = c.report.label === HEAVY_CHAINS ? `${LIFTED[c.from]} for cars` : LIFTED[c.from];
	return `${ICON[c.to]} Easing on ${pass}: ${off}, ${lower(c.report.label)} now.`;
}

/** The state's own words, once when both ways say the same: "Both ways: Traction Tires Required, ...". */
function ruleLines(report: PassReport): string[] {
	const rules = report.restrictions.filter((r) => !/^no restrictions/i.test(r.text));
	const texts = [...new Set(rules.map((r) => sentence(r.text)))];
	if (rules.length > 1 && texts.length === 1) return [`Both ways: ${texts[0]}.`];
	return rules.map((r) =>
		r.direction ? `${r.direction}: ${sentence(r.text)}.` : `${sentence(r.text)}.`
	);
}

/** A post about one state's chain changes, ending with the link to the pass (or the state's passes). */
export function chainText(changes: ChainChange[], origin: string, ref?: string): string {
	if (changes.length === 1) {
		const c = changes[0];
		const link = `${origin}${linkWith(`/passes/${encodeURIComponent(c.id)}`, ref)}`;
		if (c.to === 'open') return `${changeWords(c)}\n\nThe latest report and cameras: ${link}`;
		return `${[changeWords(c), ...ruleLines(c.report)].join(' ')}\n\nWhat it means for your car, the latest report and cameras: ${link}`;
	}
	const region = REGIONS.find((r) => r.abbr === changes[0].state);
	const list = changes.map(
		(c) =>
			`${ICON[c.to]} ${c.name} (${c.route}): ${c.to === 'open' ? 'no more restrictions' : lower(c.report.label)}`
	);
	const where = region ? `/passes?in=${region.name.toLowerCase().replace(/\s+/g, '-')}` : '/passes';
	return [
		`${region ? `${region.name} pass` : 'Pass'} update:`,
		...list,
		`\nThe latest report and cameras for every pass: ${origin}${linkWith(where, ref)}`
	].join('\n');
}

/** How long an old chain post is still worth updating when its pass changes again. */
const UPDATE_WITHIN = 7 * 24 * HOUR;

/**
 * Earlier chain posts that are now out of date, each with the passes in it that changed since: Facebook shows an
 * old post days later, so "chains required" on Tuesday gets "Update Thu 4:30 AM: no more restrictions" at its top.
 * Every post of the week about the pass, not only the last: Saturday morning's "no more restrictions" must not still
 * stand on Sunday, under chains again.
 */
export function postsToUpdate(
	changes: ChainChange[],
	all: PostEntry[],
	now: number
): { entry: PostEntry; changes: ChainChange[] }[] {
	const live = ofKind(all, 'chains').filter(
		(e) => e.post && !e.dry && !e.error && now - e.at < UPDATE_WITHIN
	);
	const out = new Map<PostEntry, ChainChange[]>();
	for (const c of changes)
		for (const e of live.filter((e) => (e.passes ?? [e.id]).includes(c.id)))
			out.set(e, [...(out.get(e) ?? []), c]);
	return [...out].map(([entry, list]) => ({ entry, changes: list }));
}

/**
 * The old post's words with the newest update on top: one line a pass, and a pass's earlier update line goes (it is
 * no longer true). Lines about the post's other passes stay under it.
 */
export function updatePost(
	entry: PostEntry,
	changes: ChainChange[],
	now: number
): Required<Pick<PostEntry, 'text' | 'updates' | 'original'>> {
	const when = new Intl.DateTimeFormat('en-US', {
		weekday: 'short',
		hour: 'numeric',
		minute: '2-digit',
		timeZone: changes[0].timeZone ?? DEFAULT_TIME_ZONE
	}).format(new Date(now));
	// The words without their sign: "No more restrictions on Crystal to Greenwater (SR 410): chains are off."
	const lines = changes.map((c) => `🔄 Update ${when}: ${changeWords(c).replace(/^\S+ /, '')}`);
	const passes = changes.map((c) => `${c.name} (${c.route})`);
	const updates = [
		...lines,
		...(entry.updates ?? []).filter((u) => !passes.some((p) => u.includes(p)))
	];
	const original = entry.original ?? entry.text;
	return { updates, original, text: [...updates, original].join('\n\n') };
}

/** A refused update is tried again each half hour, for a day. */
const UPDATE_TRIES = 48;

/** Puts the changes at the top of the earlier posts about their passes, to go up with `updatesToSend`. */
export function queueUpdates(changes: ChainChange[], all: PostEntry[], now: number) {
	for (const { entry, changes: its } of postsToUpdate(changes, all, now))
		Object.assign(entry, updatePost(entry, its, now), { updateTries: 0 });
}

/** The posts whose newest update isn't on Facebook yet, the newest post first (the one most people still see). */
export const updatesToSend = (all: PostEntry[]): PostEntry[] =>
	all
		.filter((e) => e.post && e.updateTries !== undefined && e.updateTries < UPDATE_TRIES)
		.sort((a, b) => b.at - a.at);

// ---- Snow on the way over the passes -------------------------------------------------------------------------

/** A pass with snow forecast at its summit in the next day, and when to cross to miss it. */
export interface PassOutlook {
	id: string;
	name: string;
	state: string | null;
	href: string;
	preview: string;
	/** The summit's height, where the forecast is for (the road's height: drivers' snow). */
	feet: number | null;
	/** The road ends up there (Mt. Baker Highway): drive up, not across. */
	deadEnd?: boolean;
	/** Snow forecast at the summit, in inches, and when it starts. */
	inches: number;
	from: number;
	/** Be over the summit before this to get ahead of the snow, or after this once it has passed. */
	crossBefore: number | null;
	crossAfter: number | null;
	timeZone: string;
}

/** Enough forecast snow at a summit for a pass to be in a post. */
const FORECAST_INCHES = 2;
/** "Cross before" must leave time to read the post and get there. */
const LEAD = 2 * HOUR;
/**
 * Promoting "Best time to cross" without overdoing it: one post a day in each state, naming its snowiest passes
 * (people ask about the pass they're crossing: Stevens on Thursday, Snoqualmie Saturday).
 */
const FORECAST_SPACING = 24 * HOUR;
const PASSES_PER_POST = 4;

/** The posts to make now: for each state not posted today, its passes with 2 inches or more coming, snowiest first. */
export function pickForecasts(
	outlooks: PassOutlook[],
	all: PostEntry[],
	now: number
): PassOutlook[][] {
	const log = ofKind(all, 'forecast');
	// A failed try waits two hours, like a snow post.
	const busy = (state: string) =>
		log.some((e) => e.state === state && now - e.at < (e.error ? SPACING : FORECAST_SPACING));
	const snowy = outlooks
		.filter((o) => o.inches >= FORECAST_INCHES && !QUIET_PASSES.has(o.id))
		.sort((a, b) => b.inches - a.inches || a.name.localeCompare(b.name));
	const states = [...new Set(snowy.map((o) => o.state ?? o.id))].filter((s) => !busy(s));
	return states.map((s) => snowy.filter((o) => (o.state ?? o.id) === s).slice(0, PASSES_PER_POST));
}

/** "9 PM tonight", "midnight tonight", "10 AM tomorrow", "Sat 9:45 AM": how people say it. */
export function postClock(ms: number, now: number, timeZone: string): string {
	const c = clockWithDay(ms, now, timeZone).replace(':00', '');
	if (/^12\sAM tomorrow$/.test(c)) return 'midnight tonight';
	const tonight = /^(\d+)(:\d+)?\sPM$/.exec(c);
	if (tonight && Number(tonight[1]) >= 6 && Number(tonight[1]) < 12) return `${c} tonight`;
	return c.replace(/(^|\s)12\sAM/, '$1midnight').replace(/(^|\s)12\sPM/, '$1noon');
}

/** A pass's outlook from its crossing times, when snow is coming in the next day. */
export function passOutlook(
	p: {
		id: string;
		name: string;
		place: string;
		lat: number;
		lon: number;
		elevation_ft?: number;
		dead_end?: boolean;
	},
	crossing: {
		timeZone: string;
		advice: {
			snow: { inches: number; from: number }[];
			leaveBefore: number | null;
			leaveAfter: number | null;
		};
	}
): PassOutlook | null {
	const snow = crossing.advice.snow[0];
	if (!snow) return null;
	return {
		id: p.id,
		name: p.name,
		state: regionAt(p.lat, p.lon)?.abbr ?? null,
		href: `/passes/${encodeURIComponent(p.id)}`,
		preview: `/og/search?place=${encodeURIComponent(p.place)}`,
		feet: p.elevation_ft ?? null,
		deadEnd: p.dead_end,
		inches: snow.inches,
		from: snow.from,
		crossBefore: crossing.advice.leaveBefore,
		crossAfter: crossing.advice.leaveAfter,
		timeZone: crossing.timeZone
	};
}

/** "Cross before 9:45 PM tonight to get ahead of it, or after 10 AM tomorrow once it has passed." */
function crossWords(o: PassOutlook, now: number): string {
	const when = (t: number) => postClock(t, now, o.timeZone);
	const go = o.deadEnd ? 'Drive up' : 'Cross';
	const before = o.crossBefore !== null && o.crossBefore - now >= LEAD ? o.crossBefore : null;
	if (before !== null && o.crossAfter !== null)
		return `${go} before ${when(before)} to get ahead of it, or after ${when(o.crossAfter)} once it has passed.`;
	if (before !== null) return `${go} before ${when(before)} to get ahead of it.`;
	if (o.crossAfter !== null)
		return `${go} after ${when(o.crossAfter)}, once it has passed (plows need time too).`;
	return 'It keeps on through the next day: go prepared.';
}

const snowLine = (o: PassOutlook, now: number) =>
	`about ${Math.round(o.inches)} in at ${o.deadEnd ? 'the top of the road' : 'the summit'}${o.feet ? ` (${o.feet.toLocaleString('en-US')} ft)` : ''} from about ${postClock(o.from, now, o.timeZone)}`;

/** A snow-on-the-way story's words: it has no caption, so the amount, its height, when, and when to go. */
export function forecastStory(o: PassOutlook, now: number) {
	const height = o.feet ? o.feet.toLocaleString('en-US') : null;
	const top = o.deadEnd
		? height
			? `at ${height} ft`
			: 'at the top of the road'
		: `at the summit${height ? ` (${height} ft)` : ''}`;
	return {
		headline: {
			value: `About ${Math.round(o.inches)} in`,
			label: `from about ${postClock(o.from, now, o.timeZone)}, ${top}`
		},
		advice: crossWords(o, now)
	};
}

/** Who follows the Page sees the next storm; said only on the post people share, not on every one. */
const FOLLOW = 'Follow this Page for snow and chain news on your pass.';

/** A post about the snow coming to one state's passes, each with when to cross and its link. */
export function forecastText(
	passes: PassOutlook[],
	origin: string,
	ref?: string,
	now = Date.now()
): string {
	const link = (o: PassOutlook) => `${origin}${linkWith(o.href, ref)}`;
	const follow = ref?.startsWith('fb') ? `\n\n${FOLLOW}` : '';
	if (passes.length === 1) {
		const o = passes[0];
		return `🌨️ Snow on the way at ${o.name}: ${snowLine(o, now)}. ${crossWords(o, now)}\n\nThe best time to ${o.deadEnd ? 'drive up' : 'cross'}, hour by hour, and cameras: ${link(o)}${follow}`;
	}
	const region = REGIONS.find((r) => r.abbr === passes[0].state);
	return (
		[
			`🌨️ Snow on the way in the ${region ? `${region.name} ` : ''}mountains. When to go, hour by hour:`,
			...passes.map((o) => `${o.name}: ${snowLine(o, now)}. ${crossWords(o, now)} ${link(o)}`)
		].join('\n\n') + follow
	);
}

// ---- Snow on the way at a city airport ------------------------------------------------------------------------

/**
 * Snow forecast at an airport where snow is rare, so a little brings the roads to the terminal to a crawl (Sea-Tac,
 * December 2026, in the holiday rush).
 */
export interface AirportOutlook {
	/** The place's id, "airport-sea-tac". */
	id: string;
	/** "Sea-Tac Airport". */
	name: string;
	state: string | null;
	href: string;
	preview: string;
	inches: number;
	from: number;
	until: number;
	timeZone: string;
}

/** Enough forecast snow at an airport for a post. Lowland snow: an inch shuts down roads that see it once a year. */
export const AIRPORT_INCHES = 1;
/** One post an airport a day, while snow keeps being forecast; a failed try waits two hours. */
const AIRPORT_SPACING = 24 * HOUR;

/** The airports to post about now: an inch or more coming, not posted in the last day. */
export function pickAirports(
	outlooks: AirportOutlook[],
	all: PostEntry[],
	now: number
): AirportOutlook[] {
	const log = ofKind(all, 'airport');
	const busy = (id: string) =>
		log.some((e) => e.id === id && now - e.at < (e.error ? SPACING : AIRPORT_SPACING));
	return outlooks
		.filter((o) => o.inches >= AIRPORT_INCHES && !busy(o.id))
		.sort((a, b) => b.inches - a.inches);
}

/** "🌨️ Snow on the way at Sea-Tac Airport: about 2 in from about 4 AM to 10 AM tomorrow. ..." */
export function airportText(
	o: AirportOutlook,
	origin: string,
	ref?: string,
	now = Date.now()
): string {
	const when = (t: number) => postClock(t, now, o.timeZone);
	const [from, until] = [when(o.from), when(o.until)];
	// "from about 4 AM to 10 AM tomorrow", not "4 AM tomorrow to 10 AM tomorrow".
	const day = / (tomorrow|tonight)$/.exec(from)?.[0];
	const start = day && until.endsWith(day) ? from.slice(0, -day.length) : from;
	const span = o.from <= now ? `now until about ${until}` : `from about ${start} to ${until}`;
	return [
		`🌨️ Snow on the way at ${o.name}: about ${Math.round(o.inches)} in ${span}. Flying out or picking someone up? Give the roads extra time, and check your flight before you leave.`,
		`Cameras on the roads to the terminal: ${origin}${linkWith(o.href, ref)}`
	].join('\n\n');
}

// ---- Now and then: a thank-you after a big storm, a weekly look when it's quiet ---------------------------------

/** The posts that are news: what a storm is counted in, and what a quiet week has few of. */
const NEWS: PostKind[] = ['snow', 'chains', 'forecast', 'airport'];
const DAY = 24 * HOUR;
/**
 * A big storm: this many news posts in three days. Across six states the Page posts all winter, so a storm is a busy
 * stretch, not any post at all: without the easing posts, December 2026 had 38 to 57 in three days, and 60 to 75 in
 * its two storms.
 */
export const STORM_POSTS = 60;
/** The storm is over: a half day this calm after it. */
export const CALM_POSTS = 6;
/** A coffee is salt, not the meal: at most one thank-you in two weeks. */
const THANKS_SPACING = 14 * DAY;

const wentUp = (all: PostEntry[], kinds: PostKind[]) =>
	all.filter((e) => !e.error && kinds.includes(kindOf(e)));

/**
 * After a big storm, once it calms: how many updates it took and in how many states, or null. Only in the day
 * (`hour`, 0 to 23, where the Page's people are), never twice in two weeks.
 */
export function stormThanks(
	all: PostEntry[],
	now: number,
	hour: number
): { posts: number; states: number } | null {
	if (hour < 9 || hour >= 20) return null;
	if (ofKind(all, 'thanks').some((e) => now - e.at < (e.error ? SPACING : THANKS_SPACING)))
		return null;
	const news = wentUp(all, NEWS);
	const count = (from: number, to: number) => news.filter((e) => e.at > from && e.at <= to).length;
	if (count(now - 12 * HOUR, now) > CALM_POSTS) return null;
	// The busy stretch ended in the last two days.
	let busiest = 0;
	for (let end = now - 2 * DAY; end <= now; end += HOUR)
		busiest = Math.max(busiest, count(end - 3 * DAY, end));
	if (busiest < STORM_POSTS) return null;
	const storm = news.filter((e) => e.at > now - 4 * DAY && e.at <= now);
	return {
		posts: storm.length,
		states: new Set(storm.map((e) => e.state).filter(Boolean)).size
	};
}

/** "❄️ What a storm: 92 snow and chain updates across 6 states in the last 4 days, day and night. ..." */
export function thanksText(storm: { posts: number; states: number }, coffee: string): string {
	const where =
		storm.states > 1 ? ` across ${storm.states} states` : storm.states === 1 ? ' in one state' : '';
	return [
		`❄️ What a storm: ${storm.posts} snow and chain updates${where} in the last 4 days, day and night.`,
		`If one of them got you there safely, you can buy us a coffee: ${coffee}`,
		'Thanks for following, and for every share. 🙏'
	].join('\n\n');
}

/** A quiet week (spring to fall): fewer news posts than this in seven days gets the weekly look. */
export const QUIET_POSTS = 3;

/** Friday late morning, before weekend drives, in a week with almost no news, once a week. */
export function weeklyDue(
	all: PostEntry[],
	now: number,
	local: { weekday: string; hour: number }
): boolean {
	if (local.weekday !== 'Fri' || local.hour < 10 || local.hour >= 13) return false;
	if (ofKind(all, 'weekly').some((e) => now - e.at < (e.error ? SPACING : 6 * DAY))) return false;
	return wentUp(all, [...NEWS, 'top']).filter((e) => now - e.at < 7 * DAY).length < QUIET_POSTS;
}

/**
 * The weekly look, a different trip each week: no road rules or chains, only a nudge to look before a weekend drive
 * (the beach, a hike, a road trip). `list` is the collection whose picture goes with it.
 */
export const WEEKLY_THEMES = [
	{
		list: 'coast',
		href: '/collections/coast',
		text: '🌊 Heading to the coast this weekend? See the beach cameras and the weather before you go'
	},
	{
		list: 'national-parks',
		href: '/collections/national-parks',
		text: '🥾 Hiking this weekend? See the park cameras and the weather up high before you go'
	},
	{
		list: 'scenic',
		href: '/',
		text: '🚗 Road trip this weekend? See the cameras and the weather along your whole drive, in the order you pass them'
	},
	{
		list: 'scenic',
		href: '/collections/scenic',
		text: '🏞️ Out for a drive this weekend? See the views before you go'
	}
] as const;

/** This week's theme (the same all week, the next one the week after). */
export const weeklyTheme = (now: number) =>
	WEEKLY_THEMES[Math.floor(now / (7 * DAY)) % WEEKLY_THEMES.length];

/** "🌊 Heading to the coast this weekend? ...: https://whatsupahead.com/collections/coast?ref=fb-weekly" */
export function weeklyText(
	theme: (typeof WEEKLY_THEMES)[number],
	origin: string,
	ref?: string
): string {
	return `${theme.text}: ${origin}${linkWith(theme.href, ref)}`;
}

/** The log, newest last, keeping the last two weeks. */
export function keepRecent(log: PostEntry[], now: number): PostEntry[] {
	return log.filter((e) => now - e.at < 14 * 24 * HOUR).sort((a, b) => a.at - b.at);
}

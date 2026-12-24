import { localDay } from './passHistory';
import type { PassStatus } from './passes';

// The holiday drive home: for the big passes, is there less snow today or tomorrow? Posted once, early, on the days
// below, with numbers read that morning.

/** The days it goes up (Pacific). */
export const DRIVE_HOME_DAYS = ['2026-12-25'];

/** The passes people cross to get home, west to east. */
export const HOME_PASSES = [
	'snoqualmie',
	'stevens',
	'santiam',
	'siskiyou',
	'donner',
	'cabbage-hill',
	'lookout',
	'horseshoe-bend'
];

export interface HomePass {
	name: string;
	route: string;
	/** The road's height at the summit, where the snow is forecast. */
	feet: number;
	/** Inches forecast for the rest of today, and for all of tomorrow. */
	today: number;
	tomorrow: number;
	status: PassStatus | null;
	/** "Chains required", when there is a rule right now. */
	rule: string | null;
}

const HOUR = 3600_000;

/** 6 AM to noon Pacific on one of the days, until it is up (a failed try is made again the next half hour). */
export function driveHomeDue(
	log: { id: string; error?: string }[],
	day: string,
	hour: number
): boolean {
	if (!DRIVE_HOME_DAYS.includes(day) || hour < 6 || hour >= 12) return false;
	return !log.some((e) => e.id === `drive-home:${day}` && !e.error);
}

/** Snow forecast from now to midnight, and tomorrow (each hour's snow fell in the hour before its time). */
export function snowTodayTomorrow(
	times: number[],
	snowfall: number[],
	now: number,
	timeZone: string
): { today: number; tomorrow: number } {
	const today = localDay(now, timeZone);
	const tomorrow = localDay(now + 24 * HOUR, timeZone);
	const sum = (day: string) =>
		times.reduce(
			(a, t, i) => (t > now && localDay(t - HOUR, timeZone) === day ? a + (snowfall[i] ?? 0) : a),
			0
		);
	return { today: sum(today), tomorrow: sum(tomorrow) };
}

export type BetterDay = 'closed' | 'today' | 'tomorrow' | 'either' | 'both';

/** Which day has clearly less snow; a difference of under an inch is no reason to wait. */
export function betterDay(p: HomePass): BetterDay {
	if (p.status === 'closed') return 'closed';
	if (p.today < 1 && p.tomorrow < 1) return 'either';
	if (p.tomorrow - p.today >= 1) return 'today';
	if (p.today - p.tomorrow >= 1) return 'tomorrow';
	return 'both';
}

export const inchWords = (n: number) =>
	n < 0.1 ? 'no snow' : n < 1 ? 'under 1 in' : `${Math.round(n)} in`;

const snowWords = (p: HomePass, tomorrow: string) =>
	p.today < 0.1 && p.tomorrow < 0.1
		? 'no snow either day'
		: `${inchWords(p.today)} today, ${inchWords(p.tomorrow)} ${tomorrow}`;

/** One pass on the picture: "Today", "Snoqualmie Pass (I-90)", "3,022 ft: under 1 in today, 2 in Sat. Chains required". */
export function homeRow(p: HomePass, tomorrow: string) {
	// "Carry chains or traction tires" is cut off on the picture; the post has it whole.
	const rule = p.rule && /carry chains/i.test(p.rule) ? 'Carry chains' : p.rule;
	const value = { closed: 'Closed', today: 'Today', tomorrow, either: 'Either', both: 'Snow' };
	return {
		value: value[betterDay(p)],
		name: `${p.name} (${p.route})`,
		note: `${p.feet.toLocaleString('en-US')} ft: ${snowWords(p, tomorrow)}${rule ? `. ${rule}` : ''}`
	};
}

/** The post. `short` is for Threads: names only. */
export function driveHomeText(
	passes: HomePass[],
	{ asOf, tomorrow }: { asOf: string; tomorrow: string },
	origin: string,
	ref: string,
	short = false
): string {
	const group = (day: BetterDay, title: string) => {
		const list = passes.filter((p) => betterDay(p) === day);
		if (!list.length) return null;
		if (short) return `${title}: ${list.map((p) => p.name).join(', ')}`;
		return [
			`${title}:`,
			...list.map(
				(p) =>
					`${p.name} (${p.route}, ${p.feet.toLocaleString('en-US')} ft)${day === 'closed' ? '' : `: ${snowWords(p, tomorrow)}`}`
			)
		].join('\n');
	};
	const rules = passes.filter((p) => p.rule && p.status !== 'closed');
	return [
		`🎄 Merry Christmas! Driving home over the mountains today or ${tomorrow}? Snow forecast at the summits, as of ${asOf} Pacific:`,
		group('closed', '⛔ Closed right now'),
		group('today', '🚗 Less snow today'),
		group('tomorrow', `📅 Less snow ${tomorrow}`),
		group('either', '✅ Little or no snow either day'),
		group('both', '❄️ Some snow both days'),
		rules.length && !short
			? `⛓️ Rules right now:\n${rules.map((p) => `${p.name}: ${p.rule!.toLowerCase().replace(': ', ', ')}`).join('\n')}`
			: null,
		short
			? 'Roads can be icy even when it stops snowing.'
			: 'Roads can be icy even when it stops snowing, and forecasts change, so look again before you leave. Take the leftovers, a blanket and a full tank. 🎁',
		short
			? `Rules and cameras: ${origin}/passes?ref=${ref}`
			: `The latest rules and cameras for every pass: ${origin}/passes?ref=${ref}\n\nFlying home? Airport roads and flight delays: ${origin}/collections/airports?ref=${ref}`
	]
		.filter(Boolean)
		.join('\n\n');
}

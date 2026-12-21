import type { PassReport } from './passes';
import { closureCause, type RoadWarnings } from './roadAhead';
import { duration } from './format';
import { FREEZING_F } from './roadSurface';
import type { StopWeather } from './routeWeather';
import { passAnswer, type Need, type Vehicle } from './vehicle';

// The answer to "am I OK to go?" in one glance: a colour, a few words, one sentence and a handful of facts.
// Everything comes from what the page already has; the details stay one tap away.

export type Level = 'go' | 'ready' | 'stop' | 'unknown';

export interface Fact {
	icon: 'pass' | 'chains' | 'temp' | 'snow' | 'ice' | 'warning' | 'closed' | 'clock';
	text: string;
	tone: Level;
}

export interface Verdict {
	level: Level;
	/** "Looks good", "Go prepared", "Not now", "Check before you go". */
	title: string;
	/** One plain sentence with the main reason. */
	sentence: string;
	facts: Fact[];
}

export const TITLES: Record<Level, string> = {
	go: 'Looks good',
	ready: 'Go prepared',
	stop: 'Not now',
	unknown: 'Check before you go'
};

const ORDER: Level[] = ['stop', 'ready', 'unknown', 'go'];
/** Pass lines in the answer before the rest fold into one. */
const MAX_PASS_ROWS = 3;
const worst = (a: Level, b: Level) => (ORDER.indexOf(a) <= ORDER.indexOf(b) ? a : b);
// Lower-case the first letter for the middle of a sentence, but not in a short form like "AWD" or "SR 20".
const lower = (s: string) => (/^[A-Z]{2}/.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1));
const NEED_LEVEL: Record<Need, Level> = {
	closed: 'stop',
	chains: 'ready',
	tires: 'ready',
	carry: 'go',
	ok: 'go',
	unknown: 'unknown'
};

export interface DriveInput {
	avoided: { closed: string; instead: string; extraMinutes: number }[];
	blocked: string[];
	passes: { name: string; report: PassReport | null; heading: number | null }[];
	/** Null while still loading. */
	warnings: RoadWarnings | null;
	/** With a road closed on the way: the other way across that misses it, when there is one. */
	around?: { label: string; extraMinutes: number | null } | null;
	/** The forecast stops still ahead, null while loading. */
	weather: StopWeather[] | null;
	vehicle: Vehicle | null;
	/** Formats a time ("7:10 PM") for a stop. */
	clock?: (s: StopWeather) => string;
	/** For tests: the time now. */
	now?: number;
}

/** November through March: when snow can close a pass any day and a missing report matters. */
export const reportSeason = (now: number) => {
	const month = new Date(now).getMonth();
	return month >= 10 || month < 3;
};

/** Snow, ice or freezing forecast at a stop for when you get there. */
const wintry = (s: StopWeather | undefined) =>
	!!s &&
	((s.tempF !== null && s.tempF <= 32) ||
		s.precip === 'snow' ||
		s.precip === 'ice' ||
		s.hazards.some((h) => /snow|ice/i.test(h)));

/** The drive in one glance. */
export function driveVerdict(d: DriveInput): Verdict {
	let level: Level = 'go';
	const reasons: string[] = [];
	const facts: Fact[] = [];
	const add = (l: Level, reason: string | null, fact?: Fact) => {
		level = worst(level, l);
		if (reason) reasons.push(reason);
		if (fact) facts.push(fact);
	};

	for (const name of d.blocked)
		add('stop', `${name} is closed and there's no open way around`, {
			icon: 'closed',
			text: `${name} closed`,
			tone: 'stop'
		});
	for (const a of d.avoided)
		add('ready', `${a.closed} is closed, so this drive goes over ${a.instead}`, {
			icon: 'closed',
			text: `${a.closed} closed`,
			tone: 'stop'
		});

	// Each pass in road order, one line ("Snoqualmie Pass · 11:10 AM · chains required · 28°F snow"): when you get
	// there, what its report means for your vehicle (or, before you say, the
	// state's own status) and its forecast for then. A drive over two passes gets two lines, not one.
	const reported = d.passes.filter((p) => p.report && p.report.status !== 'off-season');
	// A pass with no report isn't a pass with no rules: show that it wasn't reported. In winter, or when snow or
	// freezing is forecast there, not knowing is not "Looks good".
	const silent = d.passes.filter((p) => !p.report || p.report.status === 'off-season');
	const season = reportSeason(d.now ?? Date.now());
	const rows: Fact[] = [];
	for (const p of d.passes) {
		const r = p.report;
		const there = d.weather?.find((s) => s.kind === 'pass' && s.label === p.name);
		const when = there ? d.clock?.(there) : undefined;
		const row: Fact = { icon: 'pass', text: '', tone: 'unknown' };
		const said: string[] = [];
		if (!r || r.status === 'off-season') {
			said.push('no report yet');
			const cold = wintry(there);
			if (season || cold)
				add(
					'unknown',
					cold
						? `${p.name} has no official report, and snow or freezing is forecast there`
						: `${p.name} has no official report yet`
				);
		} else {
			const a = d.vehicle ? passAnswer(r, d.vehicle, p.heading) : null;
			const l: Level = a
				? NEED_LEVEL[a.need]
				: r.status === 'closed'
					? 'stop'
					: r.status === 'chains' || r.status === 'traction'
						? 'ready'
						: 'go';
			const cause = r.status === 'closed' ? passCause(r) : null;
			const text = `${a ? a.text : r.label}${cause ? ` (${cause})` : ''}`;
			add(l, l === 'go' ? null : `${p.name}: ${lower(text)}`);
			said.push(lower(l === 'go' && !a ? r.label : text));
			row.tone = l;
			if (l !== 'go') row.icon = 'chains';
			// A closure in the notes of an open pass (a night closure, a gate past the summit): worth a look.
			if (r.notice) {
				add('ready', `${p.name}: ${lower(r.notice)}`);
				said.push('closure noted');
				row.tone = worst(row.tone, 'ready');
			}
		}
		if (there && there.hazard >= 2) {
			const what = there.hazards[0] ?? there.phrase;
			add('ready', `${lower(what)} expected at ${p.name}${when ? ` around ${when}` : ''}`);
			said.push(lower(what));
			row.tone = worst(row.tone, 'ready');
			row.icon = /ice/i.test(what) ? 'ice' : /snow/i.test(what) ? 'snow' : 'warning';
		} else if (there) {
			const weather = [there.tempF !== null ? `${there.tempF}°F` : '', lower(there.phrase ?? '')]
				.filter(Boolean)
				.join(' ');
			if (weather) said.push(weather);
		}
		row.text = [p.name, when, ...said].filter(Boolean).join(' · ');
		rows.push(row);
	}
	// Four passes or more: the worst two, and a line for the rest (they are all in "More" below).
	if (rows.length > MAX_PASS_ROWS) {
		const keep = new Set(
			rows
				.map((f, i) => ({ f, i }))
				.sort((a, b) => ORDER.indexOf(a.f.tone) - ORDER.indexOf(b.f.tone) || a.i - b.i)
				.slice(0, MAX_PASS_ROWS - 1)
				.map((x) => x.i)
		);
		const rest = rows.filter((_, i) => !keep.has(i));
		facts.push(...rows.filter((_, i) => keep.has(i)));
		facts.push({
			icon: 'pass',
			text: `${rest.length} more passes ${rest.every((f) => f.tone === 'go') ? 'look fine' : 'on the way'}`,
			tone: rest.reduce<Level>((l, f) => worst(l, f.tone), 'go')
		});
	} else facts.push(...rows);

	const w = d.warnings;
	if (w) {
		for (const c of w.closures) {
			const cause = closureCause(c.headline);
			// A closure with a detour posted slows you down; one without stops the drive.
			const detour = DETOUR.test(c.headline);
			add(
				detour ? 'ready' : 'stop',
				`a road is closed on the way: ${firstSentence(c.headline)}${detour ? ', with a detour posted' : ''}`,
				{
					icon: 'closed',
					text: `${detour ? 'Detour' : 'Closed'} on the way${cause ? `: ${cause}` : ''}`,
					tone: detour ? 'ready' : 'stop'
				}
			);
		}
		for (const c of w.chainControls)
			add('ready', `chain control ${c.level} at ${c.name}`, {
				icon: 'chains',
				text: `Chains ${c.level} at ${c.name}`,
				tone: 'ready'
			});
		for (const a of w.alerts)
			add(
				a.tone === 'danger' ? 'ready' : 'go',
				a.tone === 'danger' ? `${lower(a.event)} on the way` : null,
				{
					icon: 'warning',
					text: a.event,
					tone: a.tone === 'danger' ? 'ready' : 'go'
				}
			);
		const icy = w.surface.filter((s) => s.surfaceF <= FREEZING_F);
		if (icy.length) {
			const coldest = icy.reduce((a, b) => (b.surfaceF < a.surfaceF ? b : a));
			add('ready', `the road surface is at freezing near ${shortName(coldest.name)}`, {
				icon: 'ice',
				text: `Road ${coldest.surfaceF}°F`,
				tone: 'ready'
			});
		}
	}

	// Weather when you get there, beyond the passes' own lines: the worst other stop, or with no pass on the drive
	// the highest one if all is calm (where snow and ice come first; not simply the first on the way, which from
	// Yakima is Manastash Ridge rather than Snoqualmie), else the end.
	const others = d.weather?.filter(
		(s) => s.kind !== 'pass' || !d.passes.some((p) => p.name === s.label)
	);
	if (others?.length) {
		const bad = others.filter((s) => s.hazard >= 2);
		const pick =
			bad.sort((a, b) => b.hazard - a.hazard)[0] ??
			(d.passes.length ? undefined : (highestPass(others) ?? others.find((s) => s.kind === 'end')));
		if (pick) {
			const when = d.clock?.(pick);
			const temp = pick.tempF !== null ? `${pick.tempF}°F` : '';
			if (pick.hazard >= 2) {
				const what = pick.hazards[0] ?? pick.phrase;
				add('ready', `${lower(what)} expected at ${pick.label}${when ? ` around ${when}` : ''}`, {
					icon: /ice/i.test(what) ? 'ice' : /snow/i.test(what) ? 'snow' : 'warning',
					text: `${what} at ${pick.label}`,
					tone: 'ready'
				});
			} else
				facts.push({
					icon: pick.precip === 'snow' ? 'snow' : 'temp',
					text: [temp, pick.phrase ? lower(pick.phrase) : '', `at ${pick.label}`, when ? when : '']
						.filter(Boolean)
						.join(' ')
						.replace(/^\w/, (c) => c.toUpperCase()),
					tone: 'go'
				});
		}
	}

	// Below freezing on the way, with nothing else saying ice: not "Looks good". Ice "possible" above needs rain in the
	// last three hours, but a road wet or slushy from yesterday freezes overnight too (Snohomish to Lake Stevens, a
	// December morning: "Looks good", icy roads). A pass with its own report is left to that report.
	const iceSaid =
		facts.some((f) => f.icon === 'ice') || reasons.some((r) => /\bice\b|freez/i.test(r));
	const freezing = d.weather
		?.filter(
			(s) =>
				s.tempF !== null &&
				s.tempF <= FREEZING_F &&
				!reported.some((p) => s.kind === 'pass' && p.name === s.label)
		)
		.sort((a, b) => (a.tempF ?? 0) - (b.tempF ?? 0))[0];
	if (freezing && !iceSaid) {
		const when = d.clock?.(freezing);
		add(
			'ready',
			`${freezing.tempF}°F at ${freezing.label}${when ? ` around ${when}` : ''}: watch for ice, above all on bridges and in shade`,
			{
				icon: 'ice',
				text: `${freezing.tempF}°F at ${freezing.label}: watch for ice`,
				tone: 'ready'
			}
		);
	}

	// Nothing reported anywhere yet (passes off season, warnings still loading): say so rather than "all clear".
	const nothingKnown = !reported.length && !w;
	if (level === 'go' && nothingKnown) level = 'unknown';
	if (w?.unchecked.length && level === 'go') level = 'unknown';

	const around =
		w?.closures.length && d.around
			? ` Going over ${d.around.label} gets around it${d.around.extraMinutes ? ` (${duration(d.around.extraMinutes)} longer)` : ''}.`
			: '';
	const sentence =
		reasons.length > 0
			? `${capital(reasons.slice(0, 2).join('; '))}.${around}`
			: level === 'unknown'
				? w?.unchecked.length
					? `Couldn't check ${w.unchecked.length > 1 ? 'some reports' : lower(w.unchecked[0])} just now. Look at the cameras below.`
					: 'No official pass reports yet. Look at the cameras below.'
				: `No closures, chain rules or warnings on the way.${
						silent.length
							? ` ${silent.map((p) => p.name).join(' and ')} ${silent.length > 1 ? 'have' : 'has'} no official report yet.`
							: ''
					}`;
	return { level, title: TITLES[level], sentence, facts: dedupe(facts).slice(0, 4) };
}

export interface PassInput {
	name: string;
	report: PassReport | null;
	snowDepthIn?: number | null;
}

/** A pass right now, in one glance. */
export function passVerdict(p: PassInput): Verdict {
	const r = p.report;
	if (!r || r.status === 'off-season')
		return {
			level: 'unknown',
			title: TITLES.unknown,
			sentence: `No official report for ${p.name} right now.${r?.notice ? ` ${r.notice}` : ''} The cameras below show the road.`,
			facts: []
		};
	const level: Level =
		r.status === 'closed'
			? 'stop'
			: r.status === 'chains' || r.status === 'traction' || r.notice
				? 'ready'
				: 'go';
	const cause = r.status === 'closed' ? passCause(r) : null;
	const bits = [
		cause ? `${r.label} (${cause})` : r.label,
		r.tempF !== null ? `${Math.round(r.tempF)}°F` : null,
		r.weather || null
	]
		.filter(Boolean)
		.map((s) => lower(s as string));
	const facts: Fact[] = [
		{
			icon: level === 'go' ? 'pass' : level === 'stop' ? 'closed' : 'chains',
			text: r.label,
			tone: level
		}
	];
	if (r.tempF !== null) facts.push({ icon: 'temp', text: `${Math.round(r.tempF)}°F`, tone: 'go' });
	if (r.weather)
		facts.push({ icon: /snow/i.test(r.weather) ? 'snow' : 'temp', text: r.weather, tone: 'go' });
	if (p.snowDepthIn && p.snowDepthIn >= 2)
		facts.push({ icon: 'snow', text: `${p.snowDepthIn} in on the ground`, tone: 'go' });
	return {
		level,
		title: level === 'stop' ? 'Closed' : TITLES[level],
		sentence: `${p.name} right now: ${bits.join(', ')}.${r.notice ? ` ${r.notice}` : ''}`,
		facts: facts.slice(0, 4)
	};
}

/** Why a closed pass is closed, from the state's words in its report. */
const passCause = (r: PassReport) =>
	closureCause([r.label, r.road, r.notice ?? '', ...r.restrictions.map((x) => x.text)].join(' '));

/** The highest pass among the forecast stops (the first one when no heights are known). */
const highestPass = (stops: StopWeather[]) =>
	stops
		.filter((s) => s.kind === 'pass')
		.reduce<StopWeather | undefined>(
			(high, s) => (!high || (s.elevation_ft ?? 0) > (high.elevation_ft ?? 0) ? s : high),
			undefined
		);
const DETOUR =
	/\bdetours? (?:is |are |will be )?(?:available|in place|posted|marked|signed)\b|\bfollow (?:the )?detour/i;
/** A closure's first sentence, short enough for the answer ("Road closed due to flooding on US-95 ..."). */
const firstSentence = (s: string) => {
	const first = s.split(/(?<=[.!])\s/)[0].replace(/[.!\s]+$/, '');
	return first.length <= 110 ? first : `${first.slice(0, 110).replace(/\s+\S*$/, '')}…`;
};
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** "Denny Creek on I-90 at mp 50.44" -> "Denny Creek". */
const shortName = (s: string) => s.replace(/\s+on\s+(I-|SR |US ).*$/i, '');
const dedupe = (facts: Fact[]) =>
	facts.filter((f, i) => facts.findIndex((g) => g.text === f.text) === i);

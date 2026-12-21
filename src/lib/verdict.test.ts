import { describe, expect, it } from 'vitest';
import { driveVerdict, passVerdict, type DriveInput } from './verdict';
import type { PassReport } from './passes';
import type { RoadWarnings } from './roadAhead';
import type { StopWeather } from './routeWeather';

const report = (
	status: PassReport['status'],
	label: string,
	over: Partial<PassReport> = {}
): PassReport => ({
	id: 1,
	status,
	label,
	restrictions: [],
	road: '',
	weather: '',
	tempF: null,
	advisory: false,
	updated: null,
	...over
});
const warnings = (over: Partial<RoadWarnings> = {}): RoadWarnings => ({
	closures: [],
	chainControls: [],
	alerts: [],
	surface: [],
	unchecked: [],
	...over
});
const stop = (over: Partial<StopWeather> = {}): StopWeather => ({
	kind: 'pass',
	label: 'Stevens Pass',
	lat: 47.7,
	lon: -121.1,
	along: 80,
	minutesIn: 90,
	phrase: 'Cloudy',
	tempF: 38,
	precip: null,
	windMph: 5,
	gustMph: 10,
	hazard: 0,
	hazards: [],
	...over
});
const drive = (over: Partial<DriveInput> = {}): DriveInput => ({
	avoided: [],
	blocked: [],
	passes: [{ name: 'Stevens Pass', report: report('open', 'Open'), heading: 90 }],
	warnings: warnings(),
	weather: [stop()],
	vehicle: null,
	clock: () => '7:10 PM',
	// A mild October day, before report season.
	now: Date.UTC(2026, 9, 14, 18),
	...over
});

describe('driveVerdict', () => {
	it('says go when nothing is required and nothing is wrong', () => {
		const v = driveVerdict(drive());
		expect(v.level).toBe('go');
		expect(v.title).toBe('Looks good');
		expect(v.facts.map((f) => f.text)).toContain('Stevens Pass · 7:10 PM · open · 38°F cloudy');
	});

	it('answers for your vehicle', () => {
		const chains = report('chains', 'Chains required', {
			restrictions: [
				{
					direction: 'Eastbound',
					text: 'Chains are required on all vehicles except all wheel drive.'
				}
			]
		});
		const passes = [{ name: 'Stevens Pass', report: chains, heading: 90 }];
		expect(driveVerdict(drive({ passes, vehicle: 'car' })).level).toBe('ready');
		const awd = driveVerdict(drive({ passes, vehicle: 'awd' }));
		expect(awd.level).toBe('ready');
		expect(awd.facts[0].text).toBe(
			'Stevens Pass · 7:10 PM · AWD with traction tires: no chains. Carry them · 38°F cloudy'
		);
	});

	it('says stop for a closed pass with no way around, or a closed road', () => {
		expect(driveVerdict(drive({ blocked: ['Stevens Pass'] })).level).toBe('stop');
		const closure = {
			source: 'WSDOT' as const,
			headline: 'US 2 is closed at milepost 60',
			start: { lat: 47, lon: -121 },
			end: { lat: 47, lon: -121 },
			updated: null,
			link: '',
			along: 60
		};
		expect(driveVerdict(drive({ warnings: warnings({ closures: [closure] }) })).level).toBe('stop');
	});

	it('says a closed road in a short sentence, and the way around it', () => {
		const closure = {
			source: 'NDOT' as const,
			headline:
				'Road closed due to flooding on US-95 Southbound Near California Nevada Border. All lanes blocked - use other routes. Start time: 10/11/2026 2:01 AM.',
			start: { lat: 39, lon: -118 },
			end: { lat: 39, lon: -118 },
			updated: null,
			link: '',
			along: 60
		};
		const v = driveVerdict(
			drive({
				warnings: warnings({ closures: [closure] }),
				around: { label: 'Santiam Pass', extraMinutes: 41 }
			})
		);
		expect(v.level).toBe('stop');
		expect(v.sentence).toBe(
			'A road is closed on the way: Road closed due to flooding on US-95 Southbound Near California Nevada Border. Going over Santiam Pass gets around it (41 min longer).'
		);
		expect(v.facts.map((f) => f.text)).toContain('Closed on the way: flooding');
		// With a detour posted it slows the drive down rather than stopping it.
		const detour = { ...closure, headline: 'US 2 is closed at milepost 60. Detour in place.' };
		const d = driveVerdict(drive({ warnings: warnings({ closures: [detour] }) }));
		expect(d.level).toBe('ready');
		expect(d.facts.map((f) => f.text)).toContain('Detour on the way');
	});

	it('says go prepared for ice, freezing pavement and a rerouted drive', () => {
		const icy = driveVerdict(drive({ weather: [stop({ hazard: 2, hazards: ['Ice possible'] })] }));
		expect(icy.level).toBe('ready');
		expect(icy.sentence).toBe('Ice possible expected at Stevens Pass around 7:10 PM.');
		const surface = [
			{
				name: 'Denny Creek on I-90 at mp 50.44',
				lat: 47,
				lon: -121,
				surfaceF: 31,
				airF: 36,
				wet: true,
				at: 0,
				along: 50
			}
		];
		const cold = driveVerdict(drive({ warnings: warnings({ surface }) }));
		expect(cold.level).toBe('ready');
		expect(cold.sentence).toContain('near Denny Creek');
		const avoided = [{ closed: 'Stevens Pass', instead: 'Snoqualmie Pass', extraMinutes: 40 }];
		expect(driveVerdict(drive({ avoided })).level).toBe('ready');
	});

	it('says watch for ice below freezing on a drive with no pass, even with no rain lately', () => {
		const town = (label: string, tempF: number, kind: StopWeather['kind'] = 'end') =>
			stop({ kind, label, tempF, phrase: 'Mostly cloudy' });
		const v = driveVerdict(
			drive({
				passes: [],
				weather: [town('Snohomish', 33, 'start'), town('Lake Stevens', 31)],
				now: Date.UTC(2026, 11, 21, 15)
			})
		);
		expect(v.level).toBe('ready');
		expect(v.title).toBe('Go prepared');
		expect(v.sentence).toBe(
			'31°F at Lake Stevens around 7:10 PM: watch for ice, above all on bridges and in shade.'
		);
		expect(v.facts.map((f) => f.text)).toContain('31°F at Lake Stevens: watch for ice');
		// Above freezing everywhere: still fine.
		expect(driveVerdict(drive({ passes: [], weather: [town('Lake Stevens', 36)] })).level).toBe(
			'go'
		);
		// A reported pass at 25°F is left to its own report; ice already said isn't said twice.
		expect(driveVerdict(drive({ weather: [stop({ tempF: 25 })] })).level).toBe('go');
		const icy = driveVerdict(
			drive({ weather: [stop({ hazard: 2, hazards: ['Ice possible'], tempF: 30 })] })
		);
		expect(icy.sentence).toBe('Ice possible expected at Stevens Pass around 7:10 PM.');
	});

	it('says which passes have no report yet', () => {
		const offSeason = [
			{ name: 'Stevens Pass', report: report('off-season', 'No report yet'), heading: 90 }
		];
		const v = driveVerdict(drive({ passes: offSeason }));
		expect(v.sentence).toBe(
			'No closures, chain rules or warnings on the way. Stevens Pass has no official report yet.'
		);
		expect(v.facts[0]).toMatchObject({
			text: 'Stevens Pass · 7:10 PM · no report yet · 38°F cloudy',
			tone: 'unknown'
		});
	});

	it('says check before you go, not looks good, for a pass with no report in winter', () => {
		const offSeason = [
			{ name: 'Stevens Pass', report: report('off-season', 'No report yet'), heading: 90 }
		];
		const v = driveVerdict(drive({ passes: offSeason, now: Date.UTC(2026, 10, 26, 18) }));
		expect(v.level).toBe('unknown');
		expect(v.title).toBe('Check before you go');
		expect(v.sentence).toBe('Stevens Pass has no official report yet.');
		expect(driveVerdict(drive({ passes: [], now: Date.UTC(2027, 1, 2) })).level).toBe('go');
	});

	it('says check before you go when freezing or snow is forecast at a pass with no report', () => {
		const offSeason = [
			{ name: 'Stevens Pass', report: report('off-season', 'No report yet'), heading: 90 }
		];
		for (const weather of [
			[stop({ tempF: 31 })],
			[stop({ precip: 'snow', phrase: 'Light snow' })]
		]) {
			const v = driveVerdict(drive({ passes: offSeason, weather }));
			expect(v.level).toBe('unknown');
			expect(v.sentence).toContain('snow or freezing is forecast there');
		}
	});

	it('gives each pass its own line, in road order, with its own forecast', () => {
		const v = driveVerdict(
			drive({
				passes: [
					{ name: 'Snoqualmie Pass', report: report('off-season', 'No report yet'), heading: 90 },
					{ name: 'Blewett Pass', report: report('off-season', 'No report yet'), heading: 0 }
				],
				weather: [
					stop({ label: 'Snoqualmie Pass', along: 40, tempF: 50 }),
					stop({
						label: 'Blewett Pass',
						along: 110,
						tempF: 30,
						precip: 'snow',
						phrase: 'Light snow'
					})
				],
				clock: (s) => (s.label === 'Blewett Pass' ? '12:20 PM' : '11:10 AM')
			})
		);
		expect(v.facts.map((f) => f.text)).toEqual([
			'Snoqualmie Pass · 11:10 AM · no report yet · 50°F cloudy',
			'Blewett Pass · 12:20 PM · no report yet · 30°F light snow'
		]);
		expect(v.sentence).toBe(
			'Blewett Pass has no official report, and snow or freezing is forecast there.'
		);
	});

	it('shows the worst two of four passes and folds the rest into one line', () => {
		const passes = ['A Pass', 'B Pass', 'C Pass', 'D Pass'].map((name) => ({
			name,
			report: report(
				name === 'C Pass' ? 'chains' : 'open',
				name === 'C Pass' ? 'Chains required' : 'Open'
			),
			heading: 90
		}));
		const v = driveVerdict(drive({ passes, weather: [] }));
		expect(v.facts.map((f) => f.text)).toEqual([
			'A Pass · open',
			'C Pass · chains required',
			'2 more passes look fine'
		]);
	});

	it('never says all clear when it knows nothing', () => {
		const offSeason = [
			{ name: 'Stevens Pass', report: report('off-season', 'No report yet'), heading: 90 }
		];
		expect(driveVerdict(drive({ passes: offSeason, warnings: null })).level).toBe('unknown');
		expect(
			driveVerdict(drive({ warnings: warnings({ unchecked: ['WSDOT closures'] }) })).level
		).toBe('unknown');
	});
});

describe('passVerdict', () => {
	it('puts the report in one line', () => {
		const v = passVerdict({
			name: 'Snoqualmie Pass',
			report: report('traction', 'Traction tires advised', { tempF: 31, weather: 'Snowing' })
		});
		expect(v.level).toBe('ready');
		expect(v.sentence).toBe('Snoqualmie Pass right now: traction tires advised, 31°F, snowing.');
		expect(passVerdict({ name: 'X', report: report('closed', 'Closed') }).title).toBe('Closed');
		expect(passVerdict({ name: 'X', report: null }).level).toBe('unknown');
	});
});

describe('driveVerdict weather pick', () => {
	it('shows the highest pass when the weather is calm, not the first one on the way', () => {
		const v = driveVerdict({
			avoided: [],
			blocked: [],
			passes: [],
			warnings: warnings(),
			weather: [
				stop({ label: 'Manastash Ridge', elevation_ft: 2672, along: 20, tempF: 41 }),
				stop({ label: 'Snoqualmie Pass', elevation_ft: 3022, along: 90, tempF: 33 })
			],
			vehicle: null
		});
		expect(v.facts.some((f) => f.text.includes('Snoqualmie Pass'))).toBe(true);
		expect(v.facts.some((f) => f.text.includes('Manastash'))).toBe(false);
	});
});

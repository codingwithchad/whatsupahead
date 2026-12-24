import { homeRow, HOME_PASSES, snowTodayTomorrow, type HomePass } from '../driveHome';
import { DEFAULT_TIME_ZONE, timeZoneAt } from '../regions';
import { localDay } from '../passHistory';
import { getCatalog } from './catalog';
import { summitSnow } from './crossing';
import { allPassReports } from './passes';
import { renderTall } from './shareCard';

const HOUR = 3600_000;

/** Rules worth naming: anything but open, no report or a road shut for the season. */
const RULES = ['chains', 'traction'];

/** Today's and tomorrow's snow and the rule right now at each big pass; too few forecasts is an error, not a post. */
export async function homePasses(now = Date.now()): Promise<HomePass[]> {
	const all = getCatalog().passes;
	const list = HOME_PASSES.flatMap((id) => all.find((p) => p.id === id) ?? []);
	const reports = await allPassReports(list);
	const read = await Promise.all(
		list.map(async (p): Promise<HomePass | null> => {
			if (!p.elevation_ft) return null;
			const timeZone = timeZoneAt(p.lat, p.lon);
			const snow = await summitSnow(p)
				.catch(() => summitSnow(p))
				.catch((err: Error) => {
					console.warn(`[drive home] ${p.id}: ${err.message}`);
					return null;
				});
			// A forecast that ends before tomorrow does would count too little snow.
			const ends = snow?.times.at(-1);
			if (!snow || !ends || localDay(ends, timeZone) <= localDay(now + 24 * HOUR, timeZone))
				return null;
			const r = reports.get(p.id);
			return {
				// What drivers call it: "Deadman Pass (Cabbage Hill)".
				name: p.id === 'cabbage-hill' ? 'Cabbage Hill' : p.name,
				route: p.route,
				feet: p.elevation_ft,
				...snowTodayTomorrow(snow.times, snow.snowfall, now, timeZone),
				status: r?.status ?? null,
				rule: r && RULES.includes(r.status) ? r.label : null
			};
		})
	);
	const known = read.filter((p) => p !== null);
	// The next half hour tries again. Donner alone can be the news, so at most one may be missing.
	if (known.length < list.length - 1)
		throw new Error(`only ${known.length} of ${list.length} passes have a forecast`);
	return known;
}

const say = (ms: number, options: Intl.DateTimeFormatOptions) =>
	new Intl.DateTimeFormat('en-US', { timeZone: DEFAULT_TIME_ZONE, ...options }).format(ms);

/** "6:05 AM" and tomorrow's name, both Pacific. */
export const homeWords = (now: number, weekday: 'long' | 'short') => ({
	asOf: say(now, { hour: 'numeric', minute: '2-digit' }),
	tomorrow: say(now + 24 * HOUR, { weekday })
});

/** The picture: each pass with the day that has less snow, under a string of lights. */
export async function driveHomePreview(site: string, now = Date.now()): Promise<Buffer> {
	const { asOf, tomorrow } = homeWords(now, 'short');
	const day = say(now, { weekday: 'short', month: 'short', day: 'numeric' });
	return renderTall(
		{
			title: `Less snow today or ${homeWords(now, 'long').tomorrow}?`,
			lines: [],
			pictures: [],
			site,
			snowing: true,
			lights: true,
			ranking: {
				heading: 'The drive home',
				day: `${day}, ${asOf} Pacific. Forecast at each summit`,
				rows: (await homePasses(now)).map((p) => homeRow(p, tomorrow))
			}
		},
		'tall'
	);
}

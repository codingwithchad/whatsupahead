import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RouteStop } from '../routeWeather';

const azureWeatherAlongRoute = vi.fn(async (stops: RouteStop[]) =>
	stops.map(() => ({ shortPhrase: 'Cloudy' }))
);
vi.mock('./azureMaps', () => ({
	AZURE_WEATHER_MINUTES: 120,
	azureMapsKey: () => 'test',
	azureWeatherAlongRoute
}));
const hour = (h: number) => new Date(Date.now() + h * 3600_000).toISOString().slice(0, 13) + ':00';
vi.mock('./openMeteo', () => ({
	forecastAt: async (points: unknown[]) =>
		points.map(() => ({
			hourly: {
				time: Array.from({ length: 30 }, (_, h) => hour(h)),
				temperature_2m: Array(30).fill(40),
				weather_code: Array(30).fill(3),
				wind_speed_10m: Array(30).fill(5),
				wind_gusts_10m: Array(30).fill(5),
				snowfall: Array(30).fill(0),
				precipitation: Array(30).fill(0)
			}
		}))
}));
const { weatherOnTheWay } = await import('./routeWeather');

const drive = (lat: number, arrive: number): RouteStop[] => [
	{ kind: 'start', label: 'A', lat, lon: -122, along: 0, minutesIn: 0 },
	{ kind: 'end', label: 'B', lat: lat + 1, lon: -121, along: 60, minutesIn: arrive }
];

describe('weatherOnTheWay', () => {
	beforeEach(() => {
		azureWeatherAlongRoute.mockClear();
	});

	it('asks Azure Maps when you arrive within its two hours', async () => {
		expect((await weatherOnTheWay(drive(40, 120)))?.source).toBe('Azure Maps');
		expect(azureWeatherAlongRoute).toHaveBeenCalledTimes(1);
	});

	it('goes straight to the free forecast past two hours, without spending a request', async () => {
		expect((await weatherOnTheWay(drive(42, 121)))?.source).toBe('Open-Meteo');
		expect(azureWeatherAlongRoute).not.toHaveBeenCalled();
	});
});

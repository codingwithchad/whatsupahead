import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./mapsBudget', () => ({ takeMapsRequest: () => true }));

const { azureRoute } = await import('./azureMaps');
const { withVisitor } = await import('./visitor');

const route = {
	routes: [
		{
			summary: { lengthInMeters: 1609, travelTimeInSeconds: 60 },
			legs: [
				{
					points: [
						{ latitude: 47, longitude: -122 },
						{ latitude: 47.01, longitude: -122 }
					]
				}
			]
		}
	]
};
const stops = [
	{ lat: 47, lon: -122 },
	{ lat: 47.01, lon: -122 }
];

describe('Azure Maps per visitor', () => {
	beforeEach(() => {
		process.env.AZURE_MAPS_KEY = 'test';
		vi.stubGlobal(
			'fetch',
			vi.fn(async () => new Response(JSON.stringify(route)))
		);
	});
	afterEach(() => {
		delete process.env.AZURE_MAPS_KEY;
		vi.unstubAllGlobals();
	});

	it('stops one visitor after their hourly share, without stopping anyone else', async () => {
		for (let i = 0; i < 10; i++) await withVisitor('203.0.113.9', () => azureRoute(stops));
		await expect(withVisitor('203.0.113.9', () => azureRoute(stops))).rejects.toThrow();
		await expect(withVisitor('198.51.100.4', () => azureRoute(stops))).resolves.toBeTruthy();
	});

	it('stops a slow, steady visitor at their daily share', async () => {
		vi.useFakeTimers();
		try {
			let served = 0;
			for (let i = 0; i < 40; i++) {
				await withVisitor('203.0.113.10', () => azureRoute(stops)).then(
					() => served++,
					() => {}
				);
				vi.advanceTimersByTime(10 * 60_000);
			}
			expect(served).toBe(20);
			vi.advanceTimersByTime(24 * 3600_000);
			await expect(withVisitor('203.0.113.10', () => azureRoute(stops))).resolves.toBeTruthy();
		} finally {
			vi.useRealTimers();
		}
	});

	it('is for the US and Canada; an unknown country is let through', async () => {
		const from = (who: string, country?: string) =>
			withVisitor(who, () => azureRoute(stops), country);
		await expect(from('203.0.113.20', 'SG')).rejects.toThrow();
		await expect(from('203.0.113.21', 'XX')).rejects.toThrow();
		expect(fetch).not.toHaveBeenCalled();
		await expect(from('203.0.113.22', 'US')).resolves.toBeTruthy();
		await expect(from('203.0.113.23', 'CA')).resolves.toBeTruthy();
		await expect(from('203.0.113.24')).resolves.toBeTruthy();
	});
});

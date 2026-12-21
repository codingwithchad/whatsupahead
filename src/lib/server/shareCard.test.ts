import sharp from 'sharp';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
	fetchPicture,
	fit,
	grid,
	HEIGHT,
	renderCard,
	renderPair,
	renderPairTall,
	renderShape,
	STORY,
	TALL,
	tallLayers,
	textWidth,
	tooDark,
	WIDTH,
	wrap
} from './shareCard';

describe('text layout', () => {
	it('measures, shortens and wraps', () => {
		expect(textWidth('Snoqualmie Pass', 40, 'bold')).toBeGreaterThan(200);
		const short = fit('Government Camp (Mount Hood) and beyond', 24, 200);
		expect(short.endsWith('…')).toBe(true);
		expect(textWidth(short, 24)).toBeLessThanOrEqual(200);
		const lines = wrap(
			'Ski areas in Washington, Oregon and California: roads, cameras and forecasts',
			26,
			380,
			2
		);
		expect(lines).toHaveLength(2);
		expect(lines[1].endsWith('…')).toBe(true);
	});
	it('keeps a time like "9:26 AM" on one line', () => {
		const lines = wrap('Mon, Oct 12, 9:26 AM', 20, 150, 3);
		expect(lines.some((l) => l.includes('9:26 AM'))).toBe(true);
	});
});

describe('grid', () => {
	it('splits the picture area into tiles', () => {
		const area = { x: 0, y: 0, w: 672, h: 534 };
		expect(grid(1, area)).toEqual([area]);
		expect(grid(2, area)).toHaveLength(2);
		const three = grid(3, area);
		expect(three[0].w).toBe(672);
		expect(three[1].w).toBeLessThan(672);
		expect(grid(4, area)).toHaveLength(4);
	});
});

describe('renderCard', () => {
	const picture = () =>
		sharp({ create: { width: 320, height: 260, channels: 3, background: '#4a7a3a' } })
			.jpeg()
			.toBuffer();

	it('draws a 1200 by 630 picture with a camera picture', async () => {
		const out = await renderCard({
			title: 'I-90 at MP 52: Snoqualmie Summit',
			lines: ['Camera near Snoqualmie Pass'],
			credit: 'Picture: WSDOT',
			pictures: [{ image: await picture() }],
			site: 'example.com'
		});
		const meta = await sharp(out).metadata();
		expect([meta.format, meta.width, meta.height]).toEqual(['jpeg', WIDTH, HEIGHT]);
	});

	it('draws a drive with its map, and a card with no picture at all', async () => {
		const drive = await renderCard({
			title: 'Everett to Leavenworth',
			lines: ['101 mi · about 1 h 55 min'],
			pictures: [{ image: await picture(), caption: 'Stevens Pass' }],
			map: {
				route: [
					[47.98, -122.2],
					[47.75, -121.09],
					[47.6, -120.66]
				],
				from: 'Everett',
				to: 'Leavenworth',
				marks: [{ lat: 47.75, lon: -121.09, label: 'Stevens Pass' }]
			},
			site: 'example.com'
		});
		const plain = await renderCard({
			title: 'Salem weather camera',
			lines: [],
			pictures: [{ image: Buffer.from('not a picture') }],
			site: 'example.com'
		});
		for (const out of [drive, plain]) expect((await sharp(out).metadata()).width).toBe(WIDTH);
	});
});

describe('renderPair', () => {
	it('draws a before-and-after at 1200 by 630', async () => {
		const shot = (color: string) =>
			sharp({ create: { width: 480, height: 360, channels: 3, background: color } })
				.jpeg()
				.toBuffer();
		const out = await renderPair({
			title: 'I-90 at MP 52: Snoqualmie Summit',
			line: '3 h apart · Mon, Oct 12 · Pictures: WSDOT',
			before: { image: await shot('#556b2f'), label: 'Before · 6:05 AM' },
			after: { image: await shot('#f0f4f8'), label: 'After · 9:10 AM' },
			site: 'example.com'
		});
		const meta = await sharp(out).metadata();
		expect([meta.width, meta.height]).toEqual([WIDTH, HEIGHT]);
	});
});

describe('renderPairTall', () => {
	it("stacks a before-and-after in Instagram's portrait size", async () => {
		const shot = (color: string) =>
			sharp({ create: { width: 480, height: 360, channels: 3, background: color } })
				.jpeg()
				.toBuffer();
		const out = await renderPairTall({
			title: 'I-90 at MP 52: Snoqualmie Summit',
			line: '3 h apart · Mon, Oct 12 · Pictures: WSDOT',
			before: { image: await shot('#556b2f'), label: 'Before · 6:05 AM' },
			after: { image: await shot('#f0f4f8'), label: 'After · 9:10 AM' },
			site: 'whatsupahead.com'
		});
		const meta = await sharp(out).metadata();
		expect([meta.width, meta.height]).toEqual([TALL.width, TALL.height]);
	});
});

describe('renderShape', () => {
	it('draws the feed and Story sizes as JPEG, with pictures or none', async () => {
		const shot = await sharp({
			create: { width: 640, height: 480, channels: 3, background: '#f0f4f8' }
		})
			.jpeg()
			.toBuffer();
		const card = {
			title: 'Most new snow: Washington Cascades',
			headline: { value: '+7 in', label: 'Mt. Baker, last 24 hours (gauge at 4,040 ft)' },
			lines: ['+4 in: Stevens Pass', '+3 in: Crystal Mountain'],
			credit: 'Pictures: WSDOT',
			pictures: [{ image: shot, caption: 'Mt. Baker +7 in' }, { image: shot }],
			site: 'whatsupahead.com'
		};
		for (const [shape, size] of [
			['tall', TALL],
			['story', STORY]
		] as const) {
			const meta = await sharp(await renderShape(card, shape)).metadata();
			expect([meta.format, meta.width, meta.height]).toEqual(['jpeg', size.width, size.height]);
			const bare = await sharp(await renderShape({ ...card, pictures: [] }, shape)).metadata();
			expect([bare.width, bare.height]).toEqual([size.width, size.height]);
		}
		const wide = await sharp(await renderShape(card)).metadata();
		expect([wide.width, wide.height]).toEqual([WIDTH, HEIGHT]);
	});
});

describe('posted cards', () => {
	const flat = (background: string) =>
		sharp({ create: { width: 320, height: 240, channels: 3, background } })
			.jpeg()
			.toBuffer();
	const news = { value: 'Chains required', label: 'WSDOT report, 3:43 AM' };
	const card = { title: 'Chinook Pass (SR 410)', lines: [], pictures: [], site: 'x.com' };
	const size = async (image: Buffer) => {
		const { width, height } = await sharp(image).metadata();
		return { width, height };
	};

	it('leaves out a picture too dark to see, and keeps a night road with its lights', async () => {
		expect(await tooDark(await flat('#050505'))).toBe(true);
		expect(await tooDark(Buffer.from('not a picture'))).toBe(true);
		expect(await tooDark(await flat('#6a8a9a'))).toBe(false);
		// Black, but a fifth of it lit.
		const lights = await sharp({
			create: { width: 320, height: 240, channels: 3, background: '#000000' }
		})
			.composite([
				{
					input: await sharp({
						create: { width: 320, height: 48, channels: 3, background: '#ffffff' }
					})
						.png()
						.toBuffer(),
					top: 100,
					left: 0
				}
			])
			.jpeg()
			.toBuffer();
		expect(await tooDark(lights)).toBe(false);
	});

	it('draws the news over mountains when there is no picture, in both shapes', async () => {
		expect(await size(await renderShape({ ...card, headline: news }, 'story'))).toEqual(STORY);
		expect(await size(await renderShape({ ...card, headline: news }, 'tall'))).toEqual(TALL);
	});

	it('gives each place its own mountains, the same each time', async () => {
		const scene = (title: string) =>
			tallLayers({ ...card, title, headline: news }, 'story').then((l) => l.base);
		const first = await scene('Chinook Pass');
		expect(first.equals(await scene('Chinook Pass'))).toBe(true);
		expect(first.equals(await scene('Carson Pass'))).toBe(false);
	});

	it('shows snow only when the card says it is falling', async () => {
		const still = await renderShape({ ...card, headline: news }, 'story');
		const falling = await renderShape({ ...card, headline: news, snowing: true }, 'story');
		expect(still.equals(falling)).toBe(false);
		expect((await tallLayers({ ...card, headline: news }, 'story')).snowing).toBe(false);
	});

	it('makes a ranked list, with or without pictures', async () => {
		const ranking = {
			heading: 'MOST NEW SNOW',
			day: 'Wed, Nov 4, last 24 hours',
			rows: [
				{ value: '+14 in', name: 'Crystal Mountain', note: 'USDA gauge at 5,900 ft' },
				{ value: '+9 in', name: 'Stevens Pass', note: 'USDA gauge at 4,000 ft' }
			]
		};
		const pictures = [{ image: await flat('#6a8a9a'), caption: 'Stevens Pass +9 in' }];
		expect(await size(await renderShape({ ...card, ranking }, 'tall'))).toEqual(TALL);
		expect(await size(await renderShape({ ...card, ranking, pictures }, 'story'))).toEqual(STORY);
	});
});

describe('fetchPicture', () => {
	afterEach(() => vi.unstubAllGlobals());
	const NOW = Date.parse('2026-12-21T20:00:00Z');
	const serve = (lastModified?: string) =>
		vi.stubGlobal(
			'fetch',
			async () =>
				new Response(new Uint8Array(2000), {
					headers: {
						'content-type': 'image/jpeg',
						...(lastModified ? { 'last-modified': lastModified } : {})
					}
				})
		);

	it('leaves out a picture more than six hours old, keeps a fresh one or one with no time', async () => {
		serve('Tue, 20 Oct 2026 18:15:04 GMT');
		expect(await fetchPicture('https://x/cam.jpg', NOW)).toBeNull();
		serve('Mon, 21 Dec 2026 19:50:00 GMT');
		expect(await fetchPicture('https://x/cam.jpg', NOW)).not.toBeNull();
		serve();
		expect(await fetchPicture('https://x/cam.jpg', NOW)).not.toBeNull();
	});
});

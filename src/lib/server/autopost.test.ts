import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { PassReport } from '../passes';
import type { ThreadItem } from '../threads';

const dir = mkdtempSync(path.join(tmpdir(), 'autopost-'));
process.env.AUTOPOST_FILE = path.join(dir, 'autopost.json');
process.env.FACEBOOK_PAGE_ID = 'page';
process.env.FACEBOOK_PAGE_TOKEN = 'test';

const pass = {
	id: 'white',
	name: 'White Pass',
	route: 'US 12',
	place: 'white-pass',
	lat: 46.6,
	lon: -121.4
};
let status: PassReport['status'] = 'open';
const LABEL: Record<string, string> = { chains: 'Chains required', open: 'Open' };
const threads: ThreadItem[] = [];
vi.mock('./catalog', () => ({ getCatalog: () => ({ passes: [pass], places: [], cameras: [] }) }));
vi.mock('./passes', () => ({
	allPassReports: async () =>
		new Map([
			[pass.id, { status, label: LABEL[status], restrictions: [] } as unknown as PassReport]
		])
}));
vi.mock('./snowing', () => ({ snowingNow: async () => [] }));
vi.mock('./skiSnow', () => ({ skiSnow: async () => [] }));
vi.mock('./crossing', () => ({ crossingTimes: async () => null }));
vi.mock('./driveHome', () => ({ homePasses: async () => [], homeWords: () => '' }));
vi.mock('./instagram', () => ({ storyRun: async () => {} }));
vi.mock('./threads', () => ({
	threadRun: async (items: ThreadItem[]) => void threads.push(...items)
}));

const HALF_HOUR = 30 * 60_000;
// A Thursday evening: no morning lists.
const START = Date.parse('2026-12-10T21:00:00-08:00');
let calls: { url: string; message: string }[] = [];
let refuse = false;

beforeEach(() => {
	vi.useFakeTimers({ now: START });
	vi.stubGlobal(
		'fetch',
		vi.fn(async (url: string, init?: { body?: URLSearchParams }) => {
			if (!String(url).includes('graph.facebook.com')) return new Response('', { status: 503 });
			const body = init?.body;
			calls.push({ url: String(url), message: body?.get('message') ?? body?.get('caption') ?? '' });
			return refuse
				? Response.json({ error: { message: 'We limit how often you can post' } }, { status: 400 })
				: Response.json({ id: 'new', post_id: 'new' });
		})
	);
});
afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

it('easing updates the earlier post, trying again after a refusal, and makes no new post', async () => {
	const at = START - 5 * 3600_000;
	const text = '⛓️❄️ Chains required on White Pass (US 12).';
	writeFileSync(
		process.env.AUTOPOST_FILE!,
		JSON.stringify([
			{
				id: 'white',
				name: 'White Pass',
				kind: 'chains',
				state: 'WA',
				at,
				text,
				post: 'p1',
				passes: ['white'],
				dry: false
			}
		])
	);
	writeFileSync(
		path.join(dir, 'autopost-passes.json'),
		JSON.stringify({ white: { posted: 'chains', seen: 'open', since: at, read: START } })
	);
	const log = () => JSON.parse(readFileSync(process.env.AUTOPOST_FILE!, 'utf8'));
	const { startAutopost } = await import('./autopost');

	refuse = true;
	startAutopost();
	await vi.advanceTimersByTimeAsync(3 * 60_000);
	expect(calls).toHaveLength(1);
	expect(calls[0].url).toMatch(/\/p1$/);
	expect(log()[0]).toMatchObject({ updateTries: 1, updateError: expect.stringMatching(/limit/) });
	expect(threads).toMatchObject([{ key: 'white', rule: 'open', replyOnly: true }]);

	refuse = false;
	await vi.advanceTimersByTimeAsync(HALF_HOUR);
	expect(calls).toHaveLength(2);
	expect(calls[1].message).toMatch(/^🔄 Update Thu 9:02 PM: No more restrictions on White Pass/);
	expect(log()).toHaveLength(1);
	expect(log()[0].updateError).toBeUndefined();

	// Up to date: nothing more is sent.
	await vi.advanceTimersByTimeAsync(HALF_HOUR);
	expect(calls).toHaveLength(2);

	// Chains on again: a post of its own once it has held, and the earlier post updated.
	status = 'chains';
	await vi.advanceTimersByTimeAsync(2 * HALF_HOUR);
	expect(log()).toHaveLength(2);
	expect(calls.slice(2).map((c) => c.message.split('\n')[0])).toEqual([
		expect.stringMatching(/^⛓️❄️ Chains required on White Pass/),
		expect.stringMatching(/^🔄 Update Thu .*Chains required on White Pass/)
	]);
	expect(threads.at(-1)).toMatchObject({ rule: 'chains', replyOnly: false });
});

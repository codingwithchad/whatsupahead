import { describe, expect, it } from 'vitest';
import {
	betterDay,
	driveHomeDue,
	driveHomeText,
	homeRow,
	snowTodayTomorrow,
	type HomePass
} from './driveHome';
import { fitText } from './threads';

const DAY = '2026-12-25';
const pass = (over: Partial<HomePass> = {}): HomePass => ({
	name: 'Snoqualmie Pass',
	route: 'I-90',
	feet: 3022,
	today: 0.4,
	tomorrow: 2.1,
	status: 'chains',
	rule: 'Chains required',
	...over
});

describe('the holiday drive home', () => {
	it('goes up once, from 6 AM to noon on its day, and tries again after a failure', () => {
		const id = `drive-home:${DAY}`;
		expect(driveHomeDue([], DAY, 5)).toBe(false);
		expect(driveHomeDue([], DAY, 6)).toBe(true);
		expect(driveHomeDue([], DAY, 12)).toBe(false);
		expect(driveHomeDue([], '2026-12-26', 6)).toBe(false);
		expect(driveHomeDue([{ id }], DAY, 7)).toBe(false);
		expect(driveHomeDue([{ id, error: 'no answer' }], DAY, 7)).toBe(true);
	});

	it("adds up the rest of today and all of tomorrow, by the pass's own midnight", () => {
		const now = Date.parse('2026-12-25T14:05:00Z'); // 6:05 AM Pacific
		const times = [
			'2026-12-25T14:00:00Z', // already fallen
			'2026-12-25T15:00:00Z',
			'2026-12-26T08:00:00Z', // the hour before midnight
			'2026-12-26T09:00:00Z', // the hour after it
			'2026-12-27T08:00:00Z',
			'2026-12-27T09:00:00Z' // Sunday
		].map((t) => Date.parse(t));
		expect(snowTodayTomorrow(times, [9, 1, 1, 2, 2, 9], now, 'America/Los_Angeles')).toEqual({
			today: 2,
			tomorrow: 4
		});
	});

	it('picks a day only when it has clearly less snow', () => {
		expect(betterDay(pass())).toBe('today');
		expect(betterDay(pass({ today: 5, tomorrow: 1 }))).toBe('tomorrow');
		expect(betterDay(pass({ today: 0.2, tomorrow: 0.8 }))).toBe('either');
		expect(betterDay(pass({ today: 1.5, tomorrow: 2 }))).toBe('both');
		expect(betterDay(pass({ status: 'closed' }))).toBe('closed');
	});

	it('says the height each number is forecast at, and the rule', () => {
		expect(homeRow(pass(), 'Sat')).toEqual({
			value: 'Today',
			name: 'Snoqualmie Pass (I-90)',
			note: '3,022 ft: under 1 in today, 2 in Sat. Chains required'
		});
		const long = pass({ rule: 'Snow or ice: carry chains' });
		expect(homeRow(long, 'Sat').note).toMatch(/2 in Sat\. Carry chains$/);
	});

	it('never sends anyone over a closed pass, and fits Threads', () => {
		const list = [
			pass(),
			pass({ name: 'Donner Summit', status: 'closed', rule: null }),
			...['Stevens', 'Santiam', 'Siskiyou', 'Lookout', 'Cabbage Hill', 'Horseshoe Bend'].map(
				(name) => pass({ name })
			)
		];
		const words = { asOf: '6:05 AM', tomorrow: 'Saturday' };
		const text = driveHomeText(list, words, 'https://whatsupahead.com', 'fb-christmas');
		expect(text).toMatch(/Closed right now:\nDonner Summit/);
		expect(text.split('Less snow today')[1]).not.toContain('Donner');
		const short = driveHomeText(list, words, 'https://whatsupahead.com', 'th-christmas', true);
		expect([...fitText(short)].length).toBeLessThanOrEqual(500);
		expect(short).toMatch(/passes\?ref=th-christmas$/);
	});
});

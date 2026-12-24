import { describe, expect, it } from 'vitest';
import { alreadyGone } from './threads';

describe('taking a Threads post down', () => {
	it('counts a post that no longer exists as down', () => {
		expect(
			alreadyGone(
				"Unsupported delete request. Object with ID '18442203028145786' does not exist, cannot be loaded due to missing permissions, or does not support this operation"
			)
		).toBe(true);
	});

	it('keeps trying after any other refusal', () => {
		expect(alreadyGone('Invalid OAuth access token')).toBe(false);
		expect(alreadyGone('The requested resource does not exist')).toBe(false);
		expect(alreadyGone('Threads answered 500')).toBe(false);
	});
});

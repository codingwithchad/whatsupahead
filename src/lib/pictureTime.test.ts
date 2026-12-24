import { describe, expect, it } from 'vitest';
import { tellsTime, unknownTime } from './pictureTime';

describe('when a picture was taken', () => {
	it("doesn't ask the states that always answer right now", () => {
		for (const s of ['ITD', 'ACHD', 'NDOT', 'UDOT']) expect(tellsTime(s), s).toBe(false);
		for (const s of ['WSDOT', 'ODOT', 'Caltrans']) expect(tellsTime(s), s).toBe(true);
	});

	it('points to the time printed on the picture where there is one', () => {
		expect(unknownTime('ITD')).toBe('Time is on the picture');
		expect(unknownTime('NDOT')).toBe('Time unknown');
	});
});

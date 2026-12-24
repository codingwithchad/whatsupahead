/**
 * Idaho 511, Nevada 511 and UDOT Traffic answer "last changed: right now" whenever they're asked, so their answer
 * says nothing about the picture (Utah's "camera is offline" notice read "just now"). They aren't asked. Idaho and
 * Utah print the time on the picture itself; Nevada prints none.
 */
const PRINTED = new Set(['ITD', 'ACHD', 'UDOT']);
const NO_TIME = new Set([...PRINTED, 'NDOT']);

export const tellsTime = (source: string) => !NO_TIME.has(source);
export const unknownTime = (source: string) =>
	PRINTED.has(source) ? 'Time is on the picture' : 'Time unknown';

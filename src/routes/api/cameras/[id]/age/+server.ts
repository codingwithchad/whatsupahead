import { error, json } from '@sveltejs/kit';
import { getCatalog } from '../../../../../lib/server/catalog';
import { cached } from '../../../../../lib/server/cache';
import { resolveWindy } from '../../../../../lib/server/windy';
import { tellsTime } from '../../../../../lib/pictureTime';
import type { RequestHandler } from './$types';

/** When did this camera's image last change? (and, for provider cameras, its current picture link) */
export const GET: RequestHandler = async ({ params }) => {
	const camera = getCatalog().cameras.find((c) => c.id === params.id);
	if (!camera || camera.feed_type !== 'image') error(404, 'Unknown camera');

	if (camera.provider === 'windy') {
		const view = await resolveWindy(camera);
		return json(
			{ modified: view?.modified ?? null, url: view?.url ?? null },
			{ headers: { 'cache-control': 'public, max-age=30' } }
		);
	}

	if (!camera.feed_url) error(404, 'Unknown camera');
	if (!tellsTime(camera.source))
		return json(
			{ modified: null, url: null },
			{ headers: { 'cache-control': 'public, max-age=30' } }
		);
	const url = camera.feed_url;
	const modified = await cached(`age:${camera.id}`, 30_000, async () => {
		try {
			const res = await fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(5000) });
			const header = res.headers.get('last-modified');
			const time = header ? new Date(header) : null;
			return time && !Number.isNaN(time.getTime()) ? time.toISOString() : null;
		} catch {
			return null;
		}
	});
	return json({ modified, url: null }, { headers: { 'cache-control': 'public, max-age=30' } });
};

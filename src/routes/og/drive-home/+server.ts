import { driveHomePreview } from '../../../lib/server/driveHome';
import { previewResponse, siteName } from '../../../lib/server/sharePictures';
import type { RequestHandler } from './$types';

/** The picture on the holiday drive-home post: the big passes, and which day has less snow at each. */
export const GET: RequestHandler = ({ url }) =>
	previewResponse('drive-home', () => driveHomePreview(siteName(url)));

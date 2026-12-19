import { founderHandlers } from '../../../../../lib/objects-server';
import { objectsPreviewOnly, previewDisabledResponse } from '../../../../../lib/objects-release-mode';

export const runtime = 'nodejs';
export const GET = (request: Request) => objectsPreviewOnly() ? previewDisabledResponse() : founderHandlers.callback(request);

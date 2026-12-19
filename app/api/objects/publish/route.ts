import { founderHandlers } from '../../../../lib/objects-server';
import { objectsPreviewOnly, previewDisabledResponse } from '../../../../lib/objects-release-mode';

export const runtime = 'nodejs';
export const POST = (request: Request) => objectsPreviewOnly() ? previewDisabledResponse() : founderHandlers.publish(request);

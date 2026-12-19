import { founderHandlers } from '../../../../lib/objects-server';
import { objectsPreviewOnly, previewDisabledResponse } from '../../../../lib/objects-release-mode';

export const runtime = 'nodejs';
export const GET = (request: Request) => objectsPreviewOnly() ? previewDisabledResponse() : founderHandlers.session(request);
export const POST = (request: Request) => objectsPreviewOnly() ? previewDisabledResponse() : founderHandlers.signIn(request);
export const DELETE = (request: Request) => objectsPreviewOnly() ? previewDisabledResponse() : founderHandlers.signOut(request);

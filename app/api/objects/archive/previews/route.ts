import { backfillArchivePreviews } from '../../../../../lib/archive-preview-server';
import { founderHandlers } from '../../../../../lib/objects-server';
import { objectsPreviewOnly, previewDisabledResponse } from '../../../../../lib/objects-release-mode';

export const runtime = 'nodejs';

export async function POST(request: Request) {
    if (objectsPreviewOnly()) return previewDisabledResponse();
    try {
        await founderHandlers.assertFounder(request);
        return Response.json(await backfillArchivePreviews());
    } catch {
        return Response.json({ error: 'Founder authentication is required.' }, { status: 401 });
    }
}

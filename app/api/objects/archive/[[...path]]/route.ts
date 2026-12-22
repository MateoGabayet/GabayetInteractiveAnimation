import { backfillArchivePreviews, archivePage } from '../../../../../lib/archive-preview-server';
import { founderHandlers } from '../../../../../lib/objects-server';
import { objectsPreviewOnly, previewDisabledResponse } from '../../../../../lib/objects-release-mode';
import { objectRoutePath } from '../../../../../lib/objects-route-path';

export const runtime = 'nodejs';

export async function GET(request: Request) {
    if (objectsPreviewOnly()) return previewDisabledResponse();
    if (objectRoutePath(request, '/api/objects/archive')) return Response.json({ error: 'Unknown archive route.' }, { status: 404 });
    try {
        const url = new URL(request.url);
        const result = await archivePage(Number(url.searchParams.get('offset') ?? 0), Number(url.searchParams.get('limit') ?? 12));
        return Response.json(result, { headers: { 'Cache-Control': 'no-store' } });
    } catch {
        return Response.json({ error: 'The archive could not be loaded.' }, { status: 503 });
    }
}

export async function POST(request: Request) {
    if (objectsPreviewOnly()) return previewDisabledResponse();
    const path = objectRoutePath(request, '/api/objects/archive');
    if (path === 'unpublish') {
        try { return await founderHandlers.unpublish(request); }
        catch { return Response.json({ error: 'Founder authentication is required.' }, { status: 401 }); }
    }
    if (path !== 'previews') return Response.json({ error: 'Unknown archive route.' }, { status: 404 });
    try {
        await founderHandlers.assertFounder(request);
        return Response.json(await backfillArchivePreviews());
    } catch {
        return Response.json({ error: 'Founder authentication is required.' }, { status: 401 });
    }
}

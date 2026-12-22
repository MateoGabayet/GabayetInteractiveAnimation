import { archivePage } from '../../../../lib/archive-preview-server';
import { objectsPreviewOnly, previewDisabledResponse } from '../../../../lib/objects-release-mode';

export const runtime = 'nodejs';

export async function GET(request: Request) {
    if (objectsPreviewOnly()) return previewDisabledResponse();
    try {
        const url = new URL(request.url);
        const result = await archivePage(Number(url.searchParams.get('offset') ?? 0), Number(url.searchParams.get('limit') ?? 12));
        return Response.json(result, { headers: { 'Cache-Control': 'no-store' } });
    } catch {
        return Response.json({ error: 'The archive could not be loaded.' }, { status: 503 });
    }
}

import { createStoredDevelopmentMockupPreview, readDevelopmentMockupTask } from '../../../../../lib/printful-mockup-server';
import { objectsPreviewOnly, previewDisabledResponse } from '../../../../../lib/objects-release-mode';

export const runtime = 'nodejs';

function message(error: unknown) {
    return error instanceof Error ? error.message : 'Manufacturer preview unavailable.';
}

function status(error: unknown) {
    const text = message(error);
    if (text.includes('rate limit')) return 429;
    if (text.includes('Explicit artwork authorization')) return 403;
    if (typeof error === 'object' && error && 'status' in error && typeof error.status === 'number' && error.status === 429) return 429;
    return 400;
}

export async function POST(request: Request) {
    if (objectsPreviewOnly()) return previewDisabledResponse();
    try {
        const form = await request.formData();
        const productId = Number(form.get('productId'));
        const variantId = Number(form.get('variantId'));
        const authorized = form.get('authorized') === 'true';
        if (!authorized) return Response.json({ error: 'Explicit artwork authorization is required.' }, { status: 403 });
        const placementValues = form.getAll('placements');
        const placements = placementValues.length === 1 && typeof placementValues[0] === 'string'
            ? JSON.parse(placementValues[0]) as unknown
            : placementValues;
        const files = form.getAll('artwork');
        if (!Array.isArray(placements) || placements.length !== files.length || files.some(value => !(value instanceof File))) {
            return Response.json({ error: 'A complete manufacturing artwork set is required.' }, { status: 422 });
        }
        const uploads = await Promise.all(files.map(async (value, index) => ({
            type: typeof placements[index] === 'string' ? placements[index] : '',
            bytes: await (value as File).arrayBuffer(),
        })));
        const result = await createStoredDevelopmentMockupPreview({ productId, variantId, uploads, authorized });
        return Response.json({ task: result.task, cached: result.cached });
    } catch (error) {
        return Response.json({ error: message(error) }, { status: status(error) });
    }
}

export async function GET(request: Request) {
    if (objectsPreviewOnly()) return previewDisabledResponse();
    try {
        const taskKey = new URL(request.url).searchParams.get('taskKey') ?? '';
        return Response.json(await readDevelopmentMockupTask(taskKey));
    } catch (error) {
        return Response.json({ error: message(error) }, { status: status(error) });
    }
}

import { constructSignedPreviewUrl } from './printful-preview-url.ts';

const bucket = 'collective-archive-previews';

function config() {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, '');
    const secret = process.env.SUPABASE_SECRET_KEY;
    if (!url || !secret) throw Error('Archive preview storage is not configured.');
    return { url, secret };
}

function pathFor(id: string, side: 'front' | 'back') {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) throw Error('Invalid archive composition id.');
    return `archive/${id}/v1/${side}.png`;
}

export function archivePreviewPath(id: string, side: 'front' | 'back') {
    return pathFor(id, side);
}

export async function storeArchivePreview(id: string, side: 'front' | 'back', bytes: Buffer) {
    const { url, secret } = config();
    const path = pathFor(id, side);
    const response = await fetch(`${url}/storage/v1/object/${bucket}/${path}`, {
        method: 'POST',
        headers: { apikey: secret, Authorization: `Bearer ${secret}`, 'Content-Type': 'image/png', 'x-upsert': 'true' },
        body: bytes as unknown as BodyInit,
    });
    if (!response.ok) throw Error('Archive preview upload failed.');
    return path;
}

export async function signArchivePreview(path: string, expiresIn = 900) {
    if (!/^archive\/[0-9a-f-]{36}\/v1\/(front|back)\.png$/i.test(path)) throw Error('Invalid archive preview path.');
    const { url, secret } = config();
    const response = await fetch(`${url}/storage/v1/object/sign/${bucket}/${path}`, {
        method: 'POST',
        headers: { apikey: secret, Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ expiresIn }),
    });
    if (!response.ok) throw Error('Archive preview signing failed.');
    const result = await response.json() as { signedURL?: string };
    if (!result.signedURL) throw Error('Archive preview URL was not returned.');
    return constructSignedPreviewUrl(url, result.signedURL);
}

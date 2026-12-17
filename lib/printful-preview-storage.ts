import 'server-only';
import { constructSignedPreviewUrl } from './printful-preview-url';

const bucket = process.env.PRINTFUL_PREVIEW_BUCKET || 'printful-previews';

function storageConfig() {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const secret = process.env.SUPABASE_SECRET_KEY;
    if (!url || !secret) throw Error('Temporary preview storage is not configured.');
    return { url: url.replace(/\/$/, ''), secret };
}

function safePath(path: string) {
    if (!/^[a-zA-Z0-9/_-]+\.png$/.test(path) || path.includes('..')) throw Error('Invalid temporary preview path.');
    return path;
}

export async function storeTemporaryPreview(path: string, bytes: ArrayBuffer) {
    const { url, secret } = storageConfig();
    const response = await fetch(`${url}/storage/v1/object/${encodeURIComponent(bucket)}/${safePath(path)}`, {
        method: 'POST', headers: { apikey: secret, Authorization: `Bearer ${secret}`, 'Content-Type': 'image/png', 'x-upsert': 'false' }, body: bytes,
    });
    if (!response.ok) throw Error('Temporary preview storage is unavailable.');
}

export async function signedTemporaryPreview(path: string, expiresIn = 600) {
    const { url, secret } = storageConfig();
    const response = await fetch(`${url}/storage/v1/object/sign/${encodeURIComponent(bucket)}/${safePath(path)}`, {
        method: 'POST', headers: { apikey: secret, Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ expiresIn }),
    });
    if (!response.ok) throw Error('Temporary preview URL could not be created.');
    const result = await response.json() as { signedURL?: string };
    if (!result.signedURL) throw Error('Temporary preview URL was not returned.');
    return constructSignedPreviewUrl(url, result.signedURL);
}

export async function removeTemporaryPreview(path: string) {
    const { url, secret } = storageConfig();
    const response = await fetch(`${url}/storage/v1/object/${encodeURIComponent(bucket)}`, {
        method: 'DELETE', headers: { apikey: secret, Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ prefixes: [safePath(path)] }),
    });
    if (!response.ok) throw Error('Temporary preview cleanup failed.');
}

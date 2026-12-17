export function constructSignedPreviewUrl(baseUrl: string, signedURL: string) {
    const resolved = new URL(signedURL, `${baseUrl.replace(/\/$/, '')}/`);
    if (resolved.pathname.startsWith('/object/')) resolved.pathname = `/storage/v1${resolved.pathname}`;
    if (!resolved.pathname.startsWith('/storage/v1/object/sign/')) throw Error('Unexpected temporary preview URL.');
    return resolved.toString();
}

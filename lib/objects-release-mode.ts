// Fail closed in every deployed build; only local development may use the sandbox.
export function objectsPreviewOnly(environment = process.env.NODE_ENV, flag = process.env.OBJECTS_PREVIEW_ONLY) {
    return environment === 'development' ? flag === 'true' : flag !== 'false';
}
export function previewDisabledResponse() {
    return Response.json({ error: 'Purchasing and publication are disabled in the creative preview.' }, { status: 403, headers: { 'Cache-Control': 'no-store' } });
}

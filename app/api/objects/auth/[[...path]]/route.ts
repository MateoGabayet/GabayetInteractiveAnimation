import { founderHandlers } from '../../../../../lib/objects-server';
import { objectsPreviewOnly, previewDisabledResponse } from '../../../../../lib/objects-release-mode';
import { objectRoutePath } from '../../../../../lib/objects-route-path';

export const runtime = 'nodejs';

function disabled() { return previewDisabledResponse(); }

export async function GET(request: Request) {
    if (objectsPreviewOnly()) return disabled();
    return objectRoutePath(request, '/api/objects/auth') === 'callback'
        ? founderHandlers.callback(request)
        : founderHandlers.session(request);
}

export async function POST(request: Request) {
    if (objectsPreviewOnly()) return disabled();
    const path = objectRoutePath(request, '/api/objects/auth');
    if (path === '') return founderHandlers.signIn(request);
    if (path === 'password') return founderHandlers.passwordSignIn(request);
    if (path === 'recover') return founderHandlers.recoverPassword(request);
    if (path === 'set-password') return founderHandlers.setPassword(request);
    return Response.json({ error: 'Unknown authentication route.' }, { status: 404 });
}

export async function DELETE(request: Request) {
    if (objectsPreviewOnly()) return disabled();
    if (objectRoutePath(request, '/api/objects/auth')) return Response.json({ error: 'Unknown authentication route.' }, { status: 404 });
    return founderHandlers.signOut(request);
}

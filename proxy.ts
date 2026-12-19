import { NextResponse, type NextRequest } from 'next/server';
import { objectsPreviewOnly, previewDisabledResponse } from './lib/objects-release-mode';
export function proxy(request: NextRequest) {
    if (!objectsPreviewOnly()) return NextResponse.next();
    const path = request.nextUrl.pathname;
    if (path === '/api/objects/checkout/status') return NextResponse.json({ enabled: false }, { headers: { 'Cache-Control': 'no-store' } });
    if (path.startsWith('/api/objects/')) return previewDisabledResponse();
    if (path === '/objects/founder' || path.startsWith('/objects/founder/')) return NextResponse.redirect(new URL('/objects/archive', request.url));
    const response = NextResponse.next();
    response.headers.set('X-Robots-Tag', 'noindex, nofollow');
    return response;
}
export const config = { matcher: ['/objects/:path*', '/api/objects/:path*'] };

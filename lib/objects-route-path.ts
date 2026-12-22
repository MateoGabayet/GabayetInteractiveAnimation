export function objectRoutePath(request: Request, prefix: string): string {
    const pathname = new URL(request.url).pathname;
    if (pathname === prefix || pathname === `${prefix}/`) return '';
    return pathname.slice(prefix.length).replace(/^\/+|\/+$/g, '');
}

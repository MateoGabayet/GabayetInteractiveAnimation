import { createHash, randomBytes } from 'node:crypto';
import { PUBLIC_ID, publicationSnapshot, readPublicEntry } from '../app/objects/design.ts';
import { enqueueArchivePreview } from './archive-preview-server.ts';

export type FounderConfig = { url: string; publicKey: string; secretKey: string; founderId: string; founderEmail: string; origin: string };
type Dependencies = { assets: Set<string>; fetch?: typeof fetch; now?: () => number };
export const SESSION_COOKIE = 'gabayet-founder-session';
export const REFRESH_COOKIE = 'gabayet-founder-refresh';
export const VERIFIER_COOKIE = 'gabayet-founder-verifier';
export const PUBLIC_SELECT = 'id,object_number::text,composition';

class RequestError extends Error {
    status: number;
    constructor(status: number, message: string) { super(message); this.status = status; }
}

export function publicationId(founderId: string, localId: string, snapshot: unknown) {
    const hex = createHash('sha256').update(JSON.stringify([founderId, localId, snapshot])).digest('hex');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

export function createFounderHandlers(config: FounderConfig, dependencies: Dependencies) {
    const requestFetch = dependencies.fetch ?? fetch;
    const now = dependencies.now ?? Date.now;
    const recent = new Map<string, number[]>();
    const configured = /^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(config.url)
        && /^sb_publishable_[A-Za-z0-9_-]+$/.test(config.publicKey)
        && /^sb_secret_[A-Za-z0-9_-]+$/.test(config.secretKey)
        && PUBLIC_ID.test(config.founderId) && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(config.founderEmail)
        && /^(https:\/\/[^/?#]+|http:\/\/(localhost|127\.0\.0\.1)(:\d+)?)$/.test(config.origin);
    const secure = config.origin.startsWith('https://');
    const headers = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff' };
    const json = (body: unknown, status = 200) => Response.json(body, { status, headers });
    const cookie = (name: string, value: string, age: number, sameSite = 'Strict') =>
        `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=${sameSite}; Max-Age=${age}${secure ? '; Secure' : ''}`;
    const setSessionCookies = (response: Response, session: { access_token: string; refresh_token?: string; expires_in?: number }) => {
        const accessAge = Math.min(3600, Math.max(60, Math.floor(Number(session.expires_in) || 3600)));
        response.headers.append('Set-Cookie', cookie(SESSION_COOKIE, session.access_token, accessAge));
        if (session.refresh_token) response.headers.append('Set-Cookie', cookie(REFRESH_COOKIE, session.refresh_token, 2592000));
    };
    const clearSessionCookies = (response: Response) => {
        response.headers.append('Set-Cookie', cookie(SESSION_COOKIE, '', 0));
        response.headers.append('Set-Cookie', cookie(REFRESH_COOKIE, '', 0));
    };
    const readCookie = (request: Request, name: string) => {
        const value = request.headers.get('cookie')?.split(';').map(part => part.trim()).find(part => part.startsWith(`${name}=`));
        try { return value ? decodeURIComponent(value.slice(name.length + 1)) : ''; } catch { return ''; }
    };
    function requireConfiguration() {
        if (!configured) throw new RequestError(503, 'Founder publishing has not been configured.');
    }
    function sameOrigin(request: Request) {
        if (request.headers.get('origin') !== config.origin || request.headers.get('sec-fetch-site') === 'cross-site') {
            throw new RequestError(403, 'Open this page on the configured application address and try again.');
        }
    }
    function limit(key: string, maximum: number, windowMs: number) {
        const times = (recent.get(key) ?? []).filter(time => now() - time < windowMs);
        if (times.length >= maximum) throw new RequestError(429, 'Please wait a minute before trying again.');
        recent.set(key, [...times, now()]);
    }
    async function body(request: Request, maximum = 262144): Promise<Record<string, unknown>> {
        if (request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') {
            throw new RequestError(415, 'A JSON request is required.');
        }
        if (Number(request.headers.get('content-length')) > maximum) throw new RequestError(413, 'The request is too large.');
        const reader = request.body?.getReader();
        if (!reader) throw new RequestError(400, 'The request is empty.');
        let bytes = 0;
        let raw = '';
        const decoder = new TextDecoder();
        try {
            while (true) {
                const chunk = await reader.read();
                if (chunk.done) break;
                bytes += chunk.value.byteLength;
                if (bytes > maximum) { await reader.cancel(); throw new RequestError(413, 'The request is too large.'); }
                raw += decoder.decode(chunk.value, { stream: true });
            }
            const parsed = JSON.parse(raw + decoder.decode());
            if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw Error('Invalid body');
            return parsed;
        } catch (error) {
            if (error instanceof RequestError) throw error;
            throw new RequestError(400, 'The request could not be read.');
        }
    }
    async function supabase(path: string, init: RequestInit = {}, privileged = false) {
        const requestHeaders = new Headers(init.headers);
        requestHeaders.set('apikey', privileged ? config.secretKey : config.publicKey);
        if (init.body) requestHeaders.set('Content-Type', 'application/json');
        try {
            return await requestFetch(new URL(path, config.url), {
                ...init, headers: requestHeaders, cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(15000),
            });
        } catch { throw new RequestError(503, 'The archive service is unavailable. Please try again.'); }
    }
    async function founder(token: string) {
        if (!token || token.length > 8192) throw new RequestError(401, 'Sign in as the founder to publish.');
        const response = await supabase('/auth/v1/user', { headers: { Authorization: `Bearer ${token}` } });
        if (response.status === 401 || response.status === 403) throw new RequestError(401, 'Your session has expired. Please sign in again.');
        if (!response.ok) throw new RequestError(503, 'Sign-in could not be verified. Please try again.');
        const user = await response.json();
        if (user.id !== config.founderId || typeof user.email !== 'string'
            || user.email.toLowerCase() !== config.founderEmail.toLowerCase() || !user.email_confirmed_at || user.is_anonymous) {
            throw new RequestError(403, 'Only the authorized founder can publish.');
        }
        return user.id as string;
    }
    async function refresh(refreshToken: string) {
        if (!refreshToken || refreshToken.length > 8192) return null;
        const response = await supabase('/auth/v1/token?grant_type=refresh_token', {
            method: 'POST', body: JSON.stringify({ refresh_token: refreshToken }),
        });
        if (!response.ok) return null;
        const session = await response.json() as { access_token?: unknown; refresh_token?: unknown; expires_in?: unknown };
        if (typeof session.access_token !== 'string' || typeof session.refresh_token !== 'string') return null;
        await founder(session.access_token);
        return { access_token: session.access_token, refresh_token: session.refresh_token, expires_in: typeof session.expires_in === 'number' ? session.expires_in : 3600 };
    }
    const protect = (action: (request: Request) => Promise<Response>) => async (request: Request) => {
        try { return await action(request); } catch (error) {
            return error instanceof RequestError ? json({ error: error.message }, error.status)
                : json({ error: 'The request could not be completed. Please try again.' }, 503);
        }
    };
    return {
        assertFounder: async (request: Request) => {
            requireConfiguration();
            sameOrigin(request);
            return founder(readCookie(request, SESSION_COOKIE));
        },
        session: protect(async request => {
            if (!configured) return json({ configured: false, authenticated: false });
            try { await founder(readCookie(request, SESSION_COOKIE)); }
            catch (error) {
                if (error instanceof RequestError && error.status === 401) {
                    const renewed = await refresh(readCookie(request, REFRESH_COOKIE));
                    if (renewed) {
                        const result = json({ configured: true, authenticated: true });
                        setSessionCookies(result, renewed);
                        return result;
                    }
                }
                if (error instanceof RequestError && [401, 403].includes(error.status)) return json({ configured: true, authenticated: false });
                throw error;
            }
            return json({ configured: true, authenticated: true });
        }),
        passwordSignIn: protect(async request => {
            requireConfiguration();
            sameOrigin(request);
            const input = await body(request, 4096);
            if (typeof input.email !== 'string' || input.email.trim().toLowerCase() !== config.founderEmail.toLowerCase()
                || typeof input.password !== 'string' || input.password.length < 8 || input.password.length > 256) {
                throw new RequestError(401, 'The email or password is incorrect.');
            }
            limit('password-sign-in', 5, 60000);
            const response = await supabase('/auth/v1/token?grant_type=password', {
                method: 'POST', body: JSON.stringify({ email: config.founderEmail, password: input.password }),
            });
            if (!response.ok) throw new RequestError(response.status === 429 ? 429 : 401, 'The email or password is incorrect.');
            const session = await response.json() as { access_token?: unknown; refresh_token?: unknown; expires_in?: unknown };
            if (typeof session.access_token !== 'string' || typeof session.refresh_token !== 'string') throw new RequestError(503, 'Sign-in returned an invalid session.');
            await founder(session.access_token);
            const result = json({ authenticated: true });
            setSessionCookies(result, { access_token: session.access_token, refresh_token: session.refresh_token, expires_in: typeof session.expires_in === 'number' ? session.expires_in : 3600 });
            return result;
        }),
        recoverPassword: protect(async request => {
            requireConfiguration();
            sameOrigin(request);
            const input = await body(request, 2048);
            if (typeof input.email !== 'string' || input.email.trim().toLowerCase() !== config.founderEmail.toLowerCase()) {
                throw new RequestError(403, 'Use the authorized founder email address.');
            }
            limit('password-recovery', 3, 60000);
            const response = await supabase('/auth/v1/recover', {
                method: 'POST', body: JSON.stringify({ email: config.founderEmail, redirect_to: config.origin + '/objects/founder' }),
            });
            if (!response.ok) throw new RequestError(response.status === 429 ? 429 : 503, 'The password recovery email could not be sent.');
            return json({ sent: true });
        }),
        setPassword: protect(async request => {
            requireConfiguration();
            sameOrigin(request);
            const input = await body(request, 4096);
            if (typeof input.password !== 'string' || input.password.length < 8 || input.password.length > 256) {
                throw new RequestError(422, 'Use a password with at least 8 characters.');
            }
            const recoveryToken = typeof input.accessToken === 'string' ? input.accessToken : '';
            const token = recoveryToken || readCookie(request, SESSION_COOKIE);
            await founder(token);
            const response = await supabase('/auth/v1/user', {
                method: 'PUT', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify({ password: input.password }),
            });
            if (!response.ok) throw new RequestError(response.status === 422 ? 422 : 503, 'The password could not be updated.');
            return json({ passwordUpdated: true });
        }),
        signIn: protect(async request => {
            requireConfiguration();
            sameOrigin(request);
            const input = await body(request, 2048);
            if (typeof input.email !== 'string' || input.email.trim().toLowerCase() !== config.founderEmail.toLowerCase()) {
                throw new RequestError(403, 'Use the authorized founder email address.');
            }
            limit('sign-in', 1, 60000);
            const verifier = randomBytes(32).toString('base64url');
            const challenge = createHash('sha256').update(verifier).digest('base64url');
            const response = await supabase(`/auth/v1/otp?redirect_to=${encodeURIComponent(config.origin + '/')}`, {
                method: 'POST', body: JSON.stringify({ email: config.founderEmail, create_user: false, code_challenge: challenge, code_challenge_method: 's256' }),
            });
            if (!response.ok) throw new RequestError(response.status === 429 ? 429 : 503, 'The sign-in email could not be sent. Please try again later.');
            const result = json({ sent: true });
            result.headers.append('Set-Cookie', cookie(VERIFIER_COOKIE, verifier, 600, 'Lax'));
            return result;
        }),
        callback: async (request: Request) => {
            let result: Response;
            try {
                requireConfiguration();
                const url = new URL(request.url);
                const code = url.searchParams.get('code');
                const verifier = readCookie(request, VERIFIER_COOKIE);
                if (url.origin !== config.origin || !code || code.length > 1024 || !/^[A-Za-z0-9_-]{43}$/.test(verifier)) throw Error('Invalid callback');
                const response = await supabase('/auth/v1/token?grant_type=pkce', {
                    method: 'POST', body: JSON.stringify({ auth_code: code, code_verifier: verifier }),
                });
                if (!response.ok) throw Error('Invalid sign-in');
                const session = await response.json();
                if (typeof session.access_token !== 'string' || !Number.isFinite(session.expires_in) || session.expires_in <= 0) throw Error('Invalid session');
                await founder(session.access_token);
                result = new Response(null, { status: 303, headers: { ...headers, Location: config.origin + '/objects/founder' } });
                setSessionCookies(result, session);
            } catch {
                result = new Response(null, { status: 303, headers: { ...headers, Location: '/objects/founder?signin=failed' } });
            }
            result.headers.append('Set-Cookie', cookie(VERIFIER_COOKIE, '', 0, 'Lax'));
            return result;
        },
        signOut: protect(async request => {
            requireConfiguration();
            sameOrigin(request);
            const token = readCookie(request, SESSION_COOKIE);
            if (token) {
                try { await supabase('/auth/v1/logout?scope=local', { method: 'POST', headers: { Authorization: `Bearer ${token}` } }); } catch {}
            }
            const result = json({ authenticated: false });
            clearSessionCookies(result);
            return result;
        }),
        publish: protect(async request => {
            requireConfiguration();
            sameOrigin(request);
            const founderId = await founder(readCookie(request, SESSION_COOKIE));
            limit('publish', 30, 60000);
            const input = await body(request);
            if (input.consent !== true) throw new RequestError(422, 'Explicit consent is required to publish this composition.');
            if (typeof input.localDesignId !== 'string' || !input.localDesignId || input.localDesignId.length > 128) {
                throw new RequestError(422, 'Select a previously saved design.');
            }
            let snapshot: ReturnType<typeof publicationSnapshot>;
            try { snapshot = publicationSnapshot(input.composition, dependencies.assets); }
            catch { throw new RequestError(422, 'This composition is invalid or contains unsupported stencils.'); }
            if (snapshot.remixOf) {
                const source = await supabase(`/rest/v1/collective_designs?select=id&id=eq.${snapshot.remixOf}&status=eq.published&limit=1`);
                if (!source.ok) throw new RequestError(503, 'The remix source could not be checked.');
                if ((await source.json()).length !== 1) throw new RequestError(422, 'The original composition is no longer public.');
            }
            const id = publicationId(founderId, input.localDesignId, snapshot);
            const timestamp = new Date(now()).toISOString();
            const row = {
                id, composition: snapshot.composition, schema_version: 1, remix_of: snapshot.remixOf,
                status: 'published', publication_basis: 'founder', consent_at: timestamp, published_at: timestamp,
            };
            const response = await supabase(`/rest/v1/collective_designs?select=${PUBLIC_SELECT}`, {
                method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify(row),
            }, true);
            if (response.status === 409) {
                const existing = await supabase(`/rest/v1/collective_designs?select=${PUBLIC_SELECT}&id=eq.${id}&status=eq.published&limit=1`);
                if (!existing.ok) throw new RequestError(503, 'Publication could not be checked. Retry this same design.');
                const rows = await existing.json();
                if (rows.length !== 1) throw new RequestError(409, 'This snapshot was published previously and is no longer public.');
                return json({ entry: readPublicEntry(rows[0], dependencies.assets), alreadyPublished: true });
            }
            if (!response.ok) throw new RequestError(503, 'Publication could not be confirmed. Retry this same design safely.');
            const rows = await response.json();
            const entry = readPublicEntry(rows[0], dependencies.assets);
            await enqueueArchivePreview(entry.id, entry.draft);
            return json({ entry, alreadyPublished: false }, 201);
        }),
        unpublish: protect(async request => {
            requireConfiguration();
            sameOrigin(request);
            await founder(readCookie(request, SESSION_COOKIE));
            const input = await body(request, 2048);
            if (typeof input.id !== 'string' || !PUBLIC_ID.test(input.id)) throw new RequestError(422, 'Select a published composition.');
            const response = await supabase(`/rest/v1/collective_designs?id=eq.${encodeURIComponent(input.id)}&status=eq.published`, {
                method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ status: 'hidden' }),
            }, true);
            if (!response.ok) throw new RequestError(503, 'The composition could not be unpublished.');
            return json({ unpublished: true });
        }),
    };
}

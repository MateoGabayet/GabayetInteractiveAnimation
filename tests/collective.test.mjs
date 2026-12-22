import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { createFounderHandlers, publicationId, SESSION_COOKIE, VERIFIER_COOKIE } from '../lib/collective-server.ts';
import { appendLocalDesign, historyReducer, publicationSnapshot, readDraft, readLocalDesigns, readPublicEntry } from '../app/objects/design.ts';

const assets = new Set(['known']);
const founderId = '12345678-1234-4123-a123-123456789012';
const parentId = '87654321-1234-4123-a123-123456789012';
const config = {
    url: 'https://example.supabase.co', publicKey: 'sb_publishable_test', secretKey: 'sb_secret_test',
    founderId, founderEmail: 'founder@example.com', origin: 'http://localhost:3000',
};
const layer = { id: 'private-layer-id', asset: 'known', color: '#df432c', x: 50, y: 50, size: 58, rotation: 0 };
const composition = {
    version: 1, product: 'shirt', side: 'front', colors: { shirt: '#f4efe5' },
    designs: { 'shirt:front': [layer], 'shirt:back': [{ ...layer, id: 'reverse' }] },
};
const payload = { localDesignId: 'saved-001', consent: true, composition };
const verifiedUser = { id: founderId, email: config.founderEmail, email_confirmed_at: '2026-12-15T12:00:00Z', is_anonymous: false };

function fixture(options = {}) {
    const calls = [];
    const rows = new Map();
    let time = Date.parse('2026-12-15T12:00:00Z');
    let number = 0;
    const remoteFetch = async (input, init) => {
        const url = new URL(input);
        const headers = new Headers(init.headers);
        const body = init.body ? JSON.parse(init.body) : undefined;
        calls.push({ url, method: init.method ?? 'GET', headers, body });
        assert.equal(init.cache, 'no-store');
        assert.equal(init.redirect, 'error');
        if (url.pathname === '/auth/v1/user' && (init.method ?? 'GET') === 'GET') {
            assert.equal(headers.get('apikey'), config.publicKey);
            if (headers.get('authorization') !== 'Bearer valid-session') return Response.json({}, { status: 401 });
            return Response.json(options.user ?? verifiedUser);
        }
        if (url.pathname === '/auth/v1/user' && init.method === 'PUT') {
            assert.equal(headers.get('apikey'), config.publicKey);
            assert.equal(headers.get('authorization'), 'Bearer valid-session');
            assert.equal(body.password, 'new-password');
            return Response.json({}, { status: 200 });
        }
        if (url.pathname === '/auth/v1/otp') return Response.json({}, { status: options.otpStatus ?? 200 });
        if (url.pathname === '/auth/v1/recover') return Response.json({}, { status: options.recoverStatus ?? 200 });
        if (url.pathname === '/auth/v1/token') return Response.json({ access_token: 'valid-session', refresh_token: 'never-return-this', expires_in: 7200 });
        if (url.pathname === '/auth/v1/logout') return new Response(null, { status: 204 });
        assert.equal(url.pathname, '/rest/v1/collective_designs');
        if (init.method === 'PATCH') {
            assert.equal(headers.get('apikey'), config.secretKey);
            const row = rows.get(url.searchParams.get('id')?.slice(3));
            if (!row || row.status !== 'published') return Response.json([], { status: 200 });
            row.status = body.status;
            return new Response(null, { status: 204 });
        }
        if (init.method === 'POST') {
            assert.equal(headers.get('apikey'), config.secretKey);
            assert.equal(headers.get('authorization'), null);
            if (options.writeFailure) return Response.json({ secret: config.secretKey }, { status: 500 });
            if (rows.has(body.id)) return Response.json({}, { status: 409 });
            number++;
            const row = { ...body, object_number: String(number) };
            rows.set(body.id, row);
            if (options.lostResponse && number === 1) throw Error('Connection lost after insert');
            return Response.json([row], { status: 201 });
        }
        assert.equal(headers.get('apikey'), config.publicKey);
        assert.equal(url.searchParams.get('status'), 'eq.published');
        const id = url.searchParams.get('id')?.slice(3);
        if (id === parentId) return Response.json(options.hiddenParent ? [] : [{ id: parentId }]);
        const row = rows.get(id);
        return Response.json(row && row.status === 'published' ? [row] : []);
    };
    return {
        handlers: createFounderHandlers({ ...config, ...options.config }, { assets, fetch: remoteFetch, now: () => time }),
        calls, rows, advance: milliseconds => { time += milliseconds; },
    };
}

function request(body = payload, options = {}) {
    return new Request(config.origin + '/api/objects/publish', {
        method: 'POST', headers: {
            origin: config.origin, 'content-type': 'application/json', cookie: `${SESSION_COOKIE}=valid-session`, ...options.headers,
        }, body: JSON.stringify(body),
    });
}

test('anonymous, forged, expired and non-founder sessions cannot publish', async () => {
    for (const cookie of ['', `${SESSION_COOKIE}=forged-session`]) {
        const { handlers, calls } = fixture();
        assert.equal((await handlers.publish(request(payload, { headers: { cookie } }))).status, 401);
        assert(!calls.some(call => call.method === 'POST'));
    }
    for (const user of [
        { ...verifiedUser, id: parentId, user_metadata: { role: 'founder' } },
        { ...verifiedUser, email: 'visitor@example.com' },
        { ...verifiedUser, email_confirmed_at: null },
        { ...verifiedUser, is_anonymous: true },
    ]) {
        const { handlers, calls } = fixture({ user });
        assert.equal((await handlers.publish(request())).status, 403);
        assert(!calls.some(call => call.method === 'POST'));
    }
});

test('unconfigured founder publishing fails closed', async () => {
    for (const key of ['secretKey', 'founderId', 'founderEmail', 'origin']) {
        const { handlers, calls } = fixture({ config: { [key]: '' } });
        assert.equal((await handlers.publish(request())).status, 503);
        assert.equal(calls.length, 0);
    }
});

test('cross-site requests, missing Origin, and non-JSON bodies are rejected', async () => {
    for (const headers of [{ origin: 'https://attacker.example' }, { origin: '' }, { 'sec-fetch-site': 'cross-site' }]) {
        const { handlers, calls } = fixture();
        assert.equal((await handlers.publish(request(payload, { headers }))).status, 403);
        assert.equal(calls.length, 0);
    }
    const { handlers } = fixture();
    assert.equal((await handlers.publish(request(payload, { headers: { 'content-type': 'text/plain' } }))).status, 415);
});

test('consent must be a literal true and a saved design must be selected', async () => {
    for (const consent of [false, undefined, 'true', 1]) {
        const { handlers, rows } = fixture();
        assert.equal((await handlers.publish(request({ ...payload, consent }))).status, 422);
        assert.equal(rows.size, 0);
    }
    const { handlers } = fixture();
    assert.equal((await handlers.publish(request({ ...payload, localDesignId: '' }))).status, 422);
});

test('publication whitelists artwork fields and excludes other private products', async () => {
    const input = structuredClone(composition);
    input.customer = { email: 'private@example.com', address: 'private address' };
    input.designs['shirt:front'][0].privateNote = 'private layer note';
    input.designs['mug:front'] = [{ ...layer, id: 'private-mug' }];
    input.colors.mug = '#292728';
    const { handlers, rows } = fixture();
    const response = await handlers.publish(request({ ...payload, composition: input, status: 'hidden', object_number: 99, publication_basis: 'order' }));
    assert.equal(response.status, 201);
    const row = [...rows.values()][0];
    assert.equal(row.status, 'published');
    assert.equal(row.publication_basis, 'founder');
    assert.equal(row.schema_version, 1);
    assert.equal(row.consent_at, row.published_at);
    assert.equal(row.object_number, '1');
    assert.deepEqual(Object.keys(row.composition.designs), ['shirt:front', 'shirt:back']);
    assert.deepEqual(Object.keys(row.composition.colors), ['shirt']);
    assert.equal(row.composition.designs['shirt:front'][0].id, 'layer-1');
    assert(!JSON.stringify(row).includes('private'));
    assert.equal(input.designs['shirt:front'][0].privateNote, 'private layer note');
    assert(!JSON.stringify(await response.json()).includes(config.secretKey));
});

test('invalid stencils, invalid coordinates and oversized streamed requests never write', async () => {
    for (const changedLayer of [{ ...layer, asset: 'missing' }, { ...layer, x: -1 }, { ...layer, color: 'url(https://bad.example)' }]) {
        const { handlers, rows } = fixture();
        const invalid = { ...composition, designs: { 'shirt:front': [changedLayer] } };
        assert.equal((await handlers.publish(request({ ...payload, composition: invalid }))).status, 422);
        assert.equal(rows.size, 0);
    }
    const { handlers, rows } = fixture();
    assert.equal((await handlers.publish(request({ ...payload, extra: 'x'.repeat(262144) }))).status, 413);
    assert.equal(rows.size, 0);
});

test('retries and simultaneous submissions retain one permanent database number', async () => {
    const { handlers, rows } = fixture();
    const responses = await Promise.all([handlers.publish(request()), handlers.publish(request())]);
    assert.deepEqual(responses.map(response => response.status).sort(), [200, 201]);
    const results = await Promise.all(responses.map(response => response.json()));
    assert.equal(results[0].entry.id, results[1].entry.id);
    assert.equal(results[0].entry.number, results[1].entry.number);
    assert.equal(rows.size, 1);
    assert.notEqual(publicationId(founderId, 'first', composition), publicationId(founderId, 'second', composition));
});

test('retry recovers from a response lost after a committed insert', async () => {
    const { handlers, rows } = fixture({ lostResponse: true });
    assert.equal((await handlers.publish(request())).status, 503);
    const response = await handlers.publish(request());
    assert.equal(response.status, 200);
    assert.equal((await response.json()).entry.number, '1');
    assert.equal(rows.size, 1);
});

test('hidden previously published snapshots cannot be republished by retry', async () => {
    const { handlers, rows } = fixture();
    await handlers.publish(request());
    [...rows.values()][0].status = 'hidden';
    assert.equal((await handlers.publish(request())).status, 409);
    assert.equal(rows.size, 1);
});

test('remix publication creates a new record and checks that its source is public', async () => {
    const remixed = { ...composition, remixOf: parentId };
    const { handlers, rows, calls } = fixture();
    assert.equal((await handlers.publish(request({ ...payload, composition: remixed }))).status, 201);
    const row = [...rows.values()][0];
    assert.equal(row.remix_of, parentId);
    assert.notEqual(row.id, parentId);
    assert.equal(row.composition.remixOf, undefined);
    assert(!calls.some(call => ['PATCH', 'PUT', 'DELETE'].includes(call.method)));
    const hidden = fixture({ hiddenParent: true });
    assert.equal((await hidden.handlers.publish(request({ ...payload, composition: remixed }))).status, 422);
    assert.equal(hidden.rows.size, 0);
});

test('public numbers remain exact beyond JavaScript integer precision', () => {
    const row = { id: parentId, object_number: '9007199254740993', composition };
    assert.equal(readPublicEntry(row, assets).number, '9007199254740993');
    assert.throws(() => readPublicEntry({ ...row, object_number: 9007199254740993 }, assets));
});

test('publication preserves continuous wraps, printing methods and reverse-side artwork', () => {
    const wrapped = {
        ...composition, side: 'back', methods: { shirt: 'all-over' },
        coverages: { 'shirt:front': 'all-over', 'shirt:back': 'all-over' },
        wraps: { shirt: [{ ...layer, x: 98, size: 180 }] },
    };
    const snapshot = publicationSnapshot(wrapped, assets);
    const restored = readDraft(JSON.stringify(snapshot.composition), assets);
    assert.equal(restored.side, 'back');
    assert.equal(restored.methods.shirt, 'all-over');
    assert.equal(restored.coverages['shirt:back'], 'all-over');
    assert.equal(restored.wraps.shirt[0].x, 98);
    assert.equal(restored.wraps.shirt[0].size, 180);
    assert.equal(restored.designs['shirt:back'][0].asset, 'known');
});

test('remixing, undo, save and reload preserve source and existing local designs', () => {
    const original = readPublicEntry({ id: parentId, object_number: '7', composition }, assets);
    const before = JSON.stringify(original);
    const remix = readDraft(JSON.stringify({ ...original.draft, version: 1, remixOf: original.id }), assets);
    const edited = historyReducer({ past: [], present: remix, future: [] }, {
        type: 'edit', update: { ...remix, colors: { shirt: '#292728' } }, time: 1,
    });
    assert.equal(historyReducer(edited, { type: 'undo' }).present.remixOf, parentId);
    const initial = [{ id: 'existing', savedAt: null, draft: original.draft }];
    const saved = appendLocalDesign(initial, edited.present, 'remix-copy', '2026-12-15T12:00:00Z', assets);
    const restored = readLocalDesigns(JSON.stringify({ version: 1, entries: saved }), null, assets);
    assert.deepEqual(restored[0], initial[0]);
    assert.equal(restored[1].draft.remixOf, parentId);
    assert.equal(initial.length, 1);
    assert.equal(JSON.stringify(original), before);
    assert.equal(publicationSnapshot({ ...restored[1].draft, version: 1 }, assets).remixOf, parentId);
});

test('magic-link sign-in uses PKCE, a short HttpOnly verifier, and no automatic signup', async () => {
    const { handlers, calls } = fixture();
    const response = await handlers.signIn(request({ email: 'Founder@example.com' }));
    assert.equal(response.status, 200);
    const setCookie = response.headers.get('set-cookie');
    assert.match(setCookie, /HttpOnly; SameSite=Lax; Max-Age=600/);
    const verifier = setCookie.split(';')[0].split('=')[1];
    assert.equal(calls[0].body.code_challenge, createHash('sha256').update(verifier).digest('base64url'));
    assert.equal(calls[0].body.create_user, false);
    assert.equal(calls[0].url.searchParams.get('redirect_to'), config.origin + '/');
    assert.equal(calls[0].headers.get('apikey'), config.publicKey);
    assert.deepEqual(await response.json(), { sent: true });
    assert.equal((await handlers.signIn(request({ email: config.founderEmail }))).status, 429);
});

test('callback validates founder identity and stores only a bounded HttpOnly access session', async () => {
    const { handlers } = fixture({ config: { origin: 'https://objects.example' } });
    const callback = new Request('https://objects.example/api/objects/auth/callback?code=one-use-code', {
        headers: { cookie: `${VERIFIER_COOKIE}=${'a'.repeat(43)}` },
    });
    const response = await handlers.callback(callback);
    assert.equal(response.status, 303);
    assert.equal(response.headers.get('location'), 'https://objects.example/objects/founder');
    const cookies = response.headers.getSetCookie().join('\n');
    assert.match(cookies, /gabayet-founder-session=valid-session; Path=\/; HttpOnly; SameSite=Strict; Max-Age=3600; Secure/);
    assert.match(cookies, /gabayet-founder-refresh=never-return-this; Path=\/; HttpOnly; SameSite=Strict; Max-Age=2592000/);
    assert.match(cookies, /gabayet-founder-verifier=;.*Max-Age=0/);
    assert.equal(await response.text(), '');
    assert.equal(response.headers.get('cache-control'), 'no-store');
});

test('password sign-in, recovery and password setup use the existing founder account', async () => {
    const { handlers, calls } = fixture();
    const passwordRequest = new Request(config.origin + '/api/objects/auth/password', {
        method: 'POST', headers: { origin: config.origin, 'content-type': 'application/json' },
        body: JSON.stringify({ email: config.founderEmail, password: 'new-password' }),
    });
    const signedIn = await handlers.passwordSignIn(passwordRequest);
    assert.equal(signedIn.status, 200);
    assert.match(signedIn.headers.get('set-cookie'), /gabayet-founder-refresh=/);
    assert.equal(calls.find(call => call.url.pathname === '/auth/v1/token').url.searchParams.get('grant_type'), 'password');

    const recover = await handlers.recoverPassword(new Request(config.origin + '/api/objects/auth/recover', {
        method: 'POST', headers: { origin: config.origin, 'content-type': 'application/json' },
        body: JSON.stringify({ email: config.founderEmail }),
    }));
    assert.equal(recover.status, 200);
    assert.equal(calls.find(call => call.url.pathname === '/auth/v1/recover').body.redirect_to, config.origin + '/objects/founder');

    const set = await handlers.setPassword(new Request(config.origin + '/api/objects/auth/set-password', {
        method: 'POST', headers: { origin: config.origin, 'content-type': 'application/json', cookie: `${SESSION_COOKIE}=valid-session` },
        body: JSON.stringify({ password: 'new-password' }),
    }));
    assert.equal(set.status, 200);
});

test('only the authenticated founder can soft-unpublish a composition', async () => {
    const { handlers, rows, calls } = fixture();
    const published = await handlers.publish(request());
    const entry = await published.json();
    const unpublish = new Request(config.origin + '/api/objects/archive/unpublish', {
        method: 'POST', headers: { origin: config.origin, 'content-type': 'application/json', cookie: `${SESSION_COOKIE}=valid-session` },
        body: JSON.stringify({ id: entry.entry.id }),
    });
    assert.equal((await handlers.unpublish(unpublish)).status, 200);
    assert.equal([...rows.values()][0].status, 'hidden');
    assert.equal(calls.at(-1).method, 'PATCH');
    const unauthenticated = new Request(unpublish.url, { method: 'POST', headers: { origin: config.origin, 'content-type': 'application/json' }, body: JSON.stringify({ id: entry.entry.id }) });
    assert.equal((await handlers.unpublish(unauthenticated)).status, 401);
});

test('callback fails closed for missing verifier, non-founder identity and wrong application origin', async () => {
    for (const options of [
        { cookie: '' },
        { cookie: `${VERIFIER_COOKIE}=${'a'.repeat(43)}`, user: { ...verifiedUser, id: parentId } },
        { cookie: `${VERIFIER_COOKIE}=${'a'.repeat(43)}`, origin: 'https://attacker.example' },
    ]) {
        const { handlers } = fixture({ user: options.user });
        const response = await handlers.callback(new Request(`${options.origin ?? config.origin}/api/objects/auth/callback?code=code`, { headers: { cookie: options.cookie } }));
        assert.equal(response.headers.get('location'), '/objects/founder?signin=failed');
        assert(!response.headers.get('set-cookie').includes(`${SESSION_COOKIE}=`));
    }
});

test('session status and sign-out never disclose tokens or credentials', async () => {
    const { handlers, calls } = fixture();
    const status = await handlers.session(request());
    assert.deepEqual(await status.json(), { configured: true, authenticated: true });
    const result = await handlers.signOut(request());
    assert.equal(result.status, 200);
    assert.match(result.headers.get('set-cookie'), /Max-Age=0/);
    assert.deepEqual(await result.json(), { authenticated: false });
    assert(calls.some(call => call.url.pathname === '/auth/v1/logout' && call.url.searchParams.get('scope') === 'local'));
});

test('remote errors never expose credentials and public callers cannot claim verified purchases', async () => {
    const { handlers } = fixture({ writeFailure: true });
    const result = await handlers.publish(request());
    assert.equal(result.status, 503);
    assert(!(await result.text()).includes(config.secretKey));
    const visitor = fixture({ user: { ...verifiedUser, id: parentId } });
    const purchase = { ...payload, verifiedPurchase: true, publication_basis: 'order', role: 'founder' };
    assert.equal((await visitor.handlers.publish(request(purchase))).status, 403);
});

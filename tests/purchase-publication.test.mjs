import assert from 'node:assert/strict';
import test from 'node:test';
import { createPurchasePublicationHandlers } from '../lib/purchase-publication-server.ts';

const config = {
    stripeSecretKey: 'sk_test_synthetic',
    supabaseUrl: 'https://example.supabase.co',
    supabaseSecretKey: 'sb_secret_synthetic',
    origin: 'http://localhost:3000',
};
const orderId = '12345678-1234-4123-a123-123456789012';
const sessionId = 'cs_test_purchase_publication';
const composition = {
    version: 1, product: 'shirt', side: 'front', colors: { shirt: '#f4efe5' },
    designs: { 'shirt:front': [{ id: 'layer-1', asset: 'known', color: '#df432c', x: 50, y: 50, size: 58, rotation: 0 }] },
};

function fixture(options = {}) {
    let published;
    const order = { id: orderId, status: options.orderStatus ?? 'paid', stripe_session_id: sessionId, composition, total_amount_cents: 114900, currency: 'MXN' };
    const remoteFetch = async (input, init = {}) => {
        const url = new URL(input);
        if (url.origin === 'https://api.stripe.com') return Response.json({ status: options.stripeStatus ?? 'complete', payment_status: options.paymentStatus ?? 'paid', amount_total: 114900, currency: 'mxn', metadata: { order_id: orderId } });
        assert.equal(init.cache, 'no-store');
        assert.equal(init.redirect, 'error');
        if (url.pathname.endsWith('/objects_test_orders')) return Response.json([options.order ?? order]);
        if (url.pathname.endsWith('/collective_designs') && init.method === 'POST') {
            const body = JSON.parse(init.body);
            if (published) return Response.json({}, { status: 409 });
            published = { ...body, object_number: '42' };
            return Response.json([published], { status: 201 });
        }
        if (url.pathname.endsWith('/collective_designs')) return Response.json(published ? [published] : []);
        throw Error(`Unexpected request ${url}`);
    };
    const handlers = createPurchasePublicationHandlers(config, { assets: new Set(['known']), fetch: remoteFetch });
    return { handlers, get published() { return published; } };
}

function request(body, headers = {}) {
    return new Request(config.origin + '/api/objects/checkout/publish', {
        method: 'POST',
        headers: { origin: config.origin, 'content-type': 'application/json', ...headers },
        body: JSON.stringify(body),
    });
}

test('declined publication never writes the purchased composition', async () => {
    const fixtureState = fixture();
    const response = await fixtureState.handlers.publish(request({ orderId, consent: false, composition }));
    assert.equal(response.status, 422);
    assert.equal(fixtureState.published, undefined);
});

test('paid ownership, consent and composition are required before publication', async () => {
    const fixtureState = fixture();
    const response = await fixtureState.handlers.publish(request({ orderId, consent: true, composition }));
    assert.equal(response.status, 201);
    const result = await response.json();
    assert.equal(result.entry.number, '42');
    assert.equal(fixtureState.published.publication_basis, 'order');
    assert.equal(fixtureState.published.remix_of, null);

    const duplicate = await fixtureState.handlers.publish(request({ orderId, consent: true, composition }));
    assert.equal(duplicate.status, 200);
    assert.equal((await duplicate.json()).alreadyPublished, true);
});

test('mismatched composition, unpaid orders and cross-site requests are rejected', async () => {
    const mismatched = fixture();
    const changed = { ...composition, colors: { shirt: '#292728' } };
    assert.equal((await mismatched.handlers.publish(request({ orderId, consent: true, composition: changed }))).status, 403);
    const unpaid = fixture({ orderStatus: 'pending' });
    assert.equal((await unpaid.handlers.publish(request({ orderId, consent: true, composition }))).status, 403);
    const crossSite = fixture();
    assert.equal((await crossSite.handlers.publish(request({ orderId, consent: true, composition }, { origin: 'https://attacker.example', 'sec-fetch-site': 'cross-site' }))).status, 403);
});

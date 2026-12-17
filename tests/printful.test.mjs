import test from 'node:test';
import assert from 'node:assert/strict';
import { createPrintfulClient, PrintfulApiError } from '../lib/printful-client.ts';
import { calculateRetailPrice, parseRetailMarkupBps } from '../lib/checkout-pricing.ts';

function fakeFetch(response, requests) {
    return async (url, init) => {
        requests.push({ url, init });
        return new Response(JSON.stringify(response), { status: 200, headers: { 'content-type': 'application/json' } });
    };
}

test('Printful client keeps credentials server-side and uses GET-only catalog requests', async () => {
    const requests = [];
    const client = createPrintfulClient({ token: 'test-token', fetchImpl: async (url, init) => {
        const path = new URL(url).pathname;
        const result = path === '/products/733'
            ? { product: { id: 733, title: 'Premium T-shirt' }, variants: [{ id: 18773, size: 'M', color: 'Black', price: '325.00' }] }
            : [{ id: 1, name: 'Gabayet Objects' }];
        return fakeFetch({ code: 200, result }, requests)(url, init);
    } });
    const stores = await client.getStores();
    const product = await client.getCatalogProduct(733);
    assert.equal(product.id, 733);
    assert.equal(product.title, 'Premium T-shirt');
    assert.equal(product.variants[0].id, 18773);
    await client.getPrintfiles(1414, 'direct-to-fabric');
    await client.getTemplates(1414);
    assert.equal(stores[0].name, 'Gabayet Objects');
    assert.deepEqual(requests.map(request => new URL(request.url).pathname), ['/stores', '/products/733', '/mockup-generator/printfiles/1414', '/mockup-generator/templates/1414']);
    assert.ok(requests.every(request => request.init.method === 'GET'));
    assert.equal(requests[0].init.headers.Authorization, 'Bearer test-token');
});

test('shipping quotation is the only supported write-shaped request', async () => {
    const requests = [];
    const client = createPrintfulClient({ token: 'test-token', fetchImpl: fakeFetch({ code: 200, result: [{ id: 'STANDARD', rate: '100.00', currency: 'MXN' }] }, requests) });
    const rates = await client.calculateShippingRates({ recipient: { country_code: 'MX', city: 'Mexico City' }, items: [{ variant_id: 18773, quantity: 1 }] });
    assert.equal(rates[0].currency, 'MXN');
    assert.equal(requests[0].init.method, 'POST');
    assert.match(requests[0].url, /\/shipping\/rates$/);
    assert.equal(JSON.parse(requests[0].init.body).items[0].quantity, 1);
});

test('Printful client fails closed when unconfigured and sanitizes API errors', async () => {
    assert.throws(() => createPrintfulClient({ token: '' }), /not configured/);
    const client = createPrintfulClient({ token: 'test-token', fetchImpl: async () => new Response(JSON.stringify({ code: 401, error: 'Unauthorized' }), { status: 401 }) });
    await assert.rejects(client.getStores(), error => error instanceof PrintfulApiError && error.status === 401 && !error.message.includes('test-token'));
});

test('development retail pricing is deterministic and configurable without exposing server settings', () => {
    assert.equal(parseRetailMarkupBps(undefined), 3000);
    assert.equal(parseRetailMarkupBps('2500'), 2500);
    assert.equal(calculateRetailPrice('325.00', 3000), '422.50');
    assert.equal(calculateRetailPrice('505.00', 2500), '631.25');
    assert.throws(() => parseRetailMarkupBps('-1'), /Invalid retail pricing/);
});

 test('catalog product rejects a malformed or mismatched response', async () => {
    const client = createPrintfulClient({ token: 'test-token', fetchImpl: fakeFetch({ code: 200, result: { id: 1414 } }, []) });
    await assert.rejects(client.getCatalogProduct(1414), /Unexpected Printful product response/);
});


test('mockup task sends the documented placement and image_url keys', async () => {
    const requests = [];
    const client = createPrintfulClient({ token: 'test-token', fetchImpl: fakeFetch({ code: 200, result: { task_key: 'gt-123', status: 'pending' } }, requests) });
    const position = { area_width: 4200, area_height: 5400, width: 4200, height: 5400, top: 0, left: 0 };
    await client.createMockupTask(1414, { variant_ids: [33939], format: 'png', width: 1200, option_groups: ['Flat', "Men's"], options: ['Front', 'Back'], files: [{ type: 'front', url: 'https://preview.example/front.png', position }] });
    assert.deepEqual(JSON.parse(requests[0].init.body).files, [{ placement: 'front', image_url: 'https://preview.example/front.png', position }]);
    assert.deepEqual(JSON.parse(requests[0].init.body).option_groups, ['Flat', "Men's"]);
    assert.deepEqual(JSON.parse(requests[0].init.body).options, ['Front', 'Back']);
});

test('structured Printful errors retain useful messages without signed URLs or tokens', async () => {
    const client = createPrintfulClient({ token: 'test-token', fetchImpl: async () => new Response(JSON.stringify({ code: 400, error: { reason: 'Invalid file at https://preview.example/front.png?token=private test-token' } }), { status: 400 }) });
    await assert.rejects(client.getStores(), error => error instanceof PrintfulApiError && error.status === 400 && error.message.includes('Invalid file') && !error.message.includes('private') && !error.message.includes('test-token'));
});

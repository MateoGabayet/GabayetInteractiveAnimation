import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';

test('Stripe checkout accepts test keys and rejects live keys', async () => {
    const { stripeMode } = await import('../lib/stripe-security.ts');
    assert.equal(stripeMode('sk_test_example'), 'test');
    assert.equal(stripeMode('sk_live_example'), 'live');
    assert.equal(stripeMode(undefined), 'unconfigured');
    assert.notEqual(stripeMode('sk_live_example'), 'test');
});

test('Stripe webhook signatures require a fresh, matching v1 signature', async () => {
    const { verifyStripeSignature } = await import('../lib/stripe-security.ts');
    const payload = JSON.stringify({ id: 'evt_test' });
    const secret = 'whsec_test';
    const timestamp = 1700000000;
    const digest = createHmac('sha256', secret).update(`${timestamp}.${payload}`).digest('hex');
    assert.equal(verifyStripeSignature(payload, `t=${timestamp},v1=${digest}`, secret, timestamp), true);
    assert.equal(verifyStripeSignature(payload, `t=${timestamp},v1=${digest}`, secret, timestamp + 301), false);
    assert.equal(verifyStripeSignature(payload, `t=${timestamp},v1=${'0'.repeat(64)}`, secret, timestamp), false);
});

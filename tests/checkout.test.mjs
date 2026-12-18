import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeCountries, validateCheckoutDestination } from '../lib/checkout-destination.ts';
import { CHECKOUT_SIZE_CHARTS } from '../lib/checkout-size-charts.ts';

test('country metadata preserves Printful subdivisions and sorts safely', () => {
    const countries = normalizeCountries([
        { code: 'US', name: 'United States', states: [{ code: 'NY', name: 'New York' }] },
        { code: 'MX', name: 'Mexico', states: [{ code: 'CMX', name: 'Ciudad de Mexico' }] },
        { code: 'bad', name: 'Invalid', states: null },
    ]);
    assert.deepEqual(countries.map(country => country.code), ['MX', 'US']);
    assert.deepEqual(countries[1].states, ['NY']);
});

test('destination validation requires subdivisions only where Printful supplies them', () => {
    const us = { code: 'US', name: 'United States', states: ['NY'] };
    assert.match(validateCheckoutDestination({ countryCode: 'US', city: 'New York', postalCode: '10001' }, us), /state/i);
    assert.equal(validateCheckoutDestination({ countryCode: 'US', city: 'New York', stateCode: 'NY', postalCode: '10001' }, us), null);
    assert.equal(validateCheckoutDestination({ countryCode: 'FR', city: 'Paris', postalCode: '75001' }, { code: 'FR', name: 'France', states: [] }), null);
});

test('checkout charts cover the live size labels in centimetres and inches can be derived', () => {
    assert.deepEqual(CHECKOUT_SIZE_CHARTS[733].measurements.map(row => row.size), ['XS', 'S', 'M', 'L', 'XL', '2XL', '3XL']);
    assert.deepEqual(CHECKOUT_SIZE_CHARTS[1414].measurements.map(row => row.size), ['XS', 'S', 'M', 'L', 'XL', '2XL']);
    assert.ok(CHECKOUT_SIZE_CHARTS[733].measurements.every(row => row.chestWidthCm > 0 && row.bodyLengthCm > 0));
    assert.ok(CHECKOUT_SIZE_CHARTS[1414].source.startsWith('https://www.printful.com/'));
});

test('launch prices distinguish print coverage even when the same shirt variant is used', async () => {
    const { launchCoverage, launchRetailPrice, checkoutTotalCents } = await import('../lib/checkout-pricing.ts');
    assert.equal(launchCoverage('standard', 'oversized'), 'oversized');
    assert.equal(launchCoverage('oversized', 'all-over'), 'all-over');
    assert.equal(launchRetailPrice('standard', 733), '899.00');
    assert.equal(launchRetailPrice('oversized', 733), '999.00');
    assert.equal(launchRetailPrice('all-over', 1414), '1299.00');
    assert.throws(() => launchRetailPrice('all-over', 733));
    assert.equal(checkoutTotalCents('1299.00', '250.00', 'MXN'), 154900);
    assert.throws(() => checkoutTotalCents('899.00', '10.00', 'USD'));
    assert.throws(() => checkoutTotalCents('899.00', '-1', 'MXN'));
});

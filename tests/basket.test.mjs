import test from 'node:test';
import assert from 'node:assert/strict';
import { basketReducer, basketQuantity, basketSubtotalCents, createBasketItem, readBasket, snapshotComposition } from '../lib/basket.ts';

const draft = { product: 'shirt', side: 'front', colors: { shirt: '#f4efe5' }, designs: { 'shirt:front': [{ id: 'a', asset: 'Stencil02334', color: '#df432c', x: 50, y: 50, size: 80, rotation: 12 }] } };
const item = (id, composition = draft, quantity = 1) => createBasketItem({ id, provider: 'printful', source: 'original', composition, productId: 733, productTitle: 'Premium T-shirt', variantId: 1, size: 'M', color: 'White', coverage: 'standard', quantity, unitPrice: '899.00', currency: 'MXN' });

test('basket supports multiple independent snapshots and quantities', () => {
    const first = item('one');
    const secondDraft = { ...draft, designs: { 'shirt:front': [] } };
    let state = basketReducer({ version: 1, items: [] }, { type: 'add', item: first });
    state = basketReducer(state, { type: 'add', item: item('two', secondDraft, 2) });
    state = basketReducer(state, { type: 'update', id: 'one', changes: { quantity: 3 } });
    assert.equal(basketQuantity(state), 5);
    assert.equal(basketSubtotalCents(state), 89900 * 5);
    assert.equal(state.items[0].composition.designs['shirt:front'].length, 1);
    assert.equal(state.items[1].composition.designs['shirt:front'].length, 0);
});

test('duplicate and remove operate on line identities', () => {
    let state = { version: 1, items: [item('one')] };
    state = basketReducer(state, { type: 'duplicate', id: 'one', newId: 'copy' });
    assert.deepEqual(state.items.map(entry => entry.id), ['one', 'copy']);
    state = basketReducer(state, { type: 'remove', id: 'one' });
    assert.deepEqual(state.items.map(entry => entry.id), ['copy']);
});

test('persisted guest state is versioned and rejects duplicate ids', () => {
    const state = { version: 1, items: [item('one')] };
    assert.equal(readBasket(JSON.stringify(state)).items[0].id, 'one');
    assert.throws(() => readBasket(JSON.stringify({ ...state, items: [item('one'), item('one')] })), /Invalid basket item/);
    assert.throws(() => readBasket(JSON.stringify({ version: 99, items: [] })), /Invalid basket/);
});

test('composition snapshots do not share mutable layer arrays', () => {
    const copy = snapshotComposition(draft);
    copy.designs['shirt:front'][0].x = 10;
    assert.equal(draft.designs['shirt:front'][0].x, 50);
});

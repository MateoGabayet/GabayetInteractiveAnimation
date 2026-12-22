import test from 'node:test';
import assert from 'node:assert/strict';
import { ASSET_IDS } from '../lib/assets.ts';
import { FOUNDER_COLLECTION_SPECS, generateFounderCollection, mergeFounderCollection } from '../app/objects/founder-collection.ts';
import { readDraft } from '../app/objects/design.ts';

test('founder collection creates twenty named editable drafts from approved stencils', () => {
    const entries = generateFounderCollection('2026-12-22T00:00:00.000Z');
    assert.equal(entries.length, 20);
    assert.equal(new Set(entries.map(entry => entry.id)).size, 20);
    assert.deepEqual(entries.map(entry => entry.name), FOUNDER_COLLECTION_SPECS.map(spec => spec.name));
    for (const entry of entries) {
        const draft = readDraft(JSON.stringify({ ...entry.draft, version: 1 }), ASSET_IDS);
        const layers = Object.values(draft.designs).flat();
        assert.ok(layers.length >= 1);
        assert.ok(layers.every(layer => ASSET_IDS.has(layer.asset)));
    }
});

test('founder collection merge is idempotent and preserves existing private drafts', () => {
    const existing = [{ id: 'existing-private', savedAt: null, draft: generateFounderCollection()[0].draft }];
    const first = mergeFounderCollection(existing, '2026-12-22T00:00:00.000Z');
    const second = mergeFounderCollection(first.entries, '2026-12-23T00:00:00.000Z');
    assert.equal(first.added, 20);
    assert.equal(first.skipped, 0);
    assert.equal(second.added, 0);
    assert.equal(second.skipped, 20);
    assert.equal(second.entries[0].id, 'existing-private');
    assert.equal(second.entries.length, 21);
});

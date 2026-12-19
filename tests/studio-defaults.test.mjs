import test from 'node:test';
import assert from 'node:assert/strict';
import { newStudioDraft, EMPTY_DRAFT, getCoverage, readDraft } from '../app/objects/design.ts';
test('new studio opens as an empty all-over shirt without changing legacy draft semantics', () => {
    const fresh = newStudioDraft();
    assert.equal(fresh.side, 'front');
    assert.equal(getCoverage(fresh, 'shirt', 'front'), 'all-over');
    assert.equal(getCoverage(fresh, 'shirt', 'back'), 'all-over');
    assert.equal(getCoverage(EMPTY_DRAFT, 'shirt', 'front'), 'standard');
    assert.equal(getCoverage(readDraft(JSON.stringify({version:1, ...EMPTY_DRAFT}), new Set()), 'shirt', 'front'), 'standard');
});

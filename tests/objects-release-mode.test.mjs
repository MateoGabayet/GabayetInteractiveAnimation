import test from 'node:test';
import assert from 'node:assert/strict';
import { objectsPreviewOnly, previewDisabledResponse } from '../lib/objects-release-mode.ts';
test('deployed builds require an explicit preview flag', () => {
    assert.equal(objectsPreviewOnly('production', 'false'), false);
    assert.equal(objectsPreviewOnly('production', undefined), true);
    assert.equal(objectsPreviewOnly('production', 'true'), true);
    assert.equal(objectsPreviewOnly('development', 'true'), true);
    assert.equal(objectsPreviewOnly('development', 'false'), false);
    assert.equal(previewDisabledResponse().status, 403);
});

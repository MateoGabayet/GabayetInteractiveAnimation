import test from 'node:test';
import assert from 'node:assert/strict';
import { objectsPreviewOnly, previewDisabledResponse } from '../lib/objects-release-mode.ts';
test('deployed builds fail closed even with preview flag disabled', () => {
    assert.equal(objectsPreviewOnly('production', 'false'), true);
    assert.equal(objectsPreviewOnly('production', 'true'), true);
    assert.equal(objectsPreviewOnly('development', 'true'), true);
    assert.equal(objectsPreviewOnly('development', 'false'), false);
    assert.equal(previewDisabledResponse().status, 403);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { validateMockupFiles, validatePreviewAuthorization, validatePreviewPlacements } from '../lib/printful-mockup-validation.ts';

test('manufacturer preview rejects non-HTTPS artwork URLs', () => {
    assert.throws(() => validateMockupFiles([{ type: 'front', url: 'http://localhost/design.png' }]), /HTTPS/);
    assert.equal(validateMockupFiles([{ type: 'front', url: 'https://preview.example/design.png' }]), true);
});

test('private artwork preview requires explicit authorization before storage or Printful access', () => {
    assert.throws(() => validatePreviewAuthorization(false), /Explicit artwork authorization/);
});

test('manufacturer preview requires the complete placement set', () => {
    assert.throws(() => validatePreviewPlacements(1414, ['front']), /complete manufacturing artwork set/);
    assert.equal(validatePreviewPlacements(733, ['front', 'back']), true);
});

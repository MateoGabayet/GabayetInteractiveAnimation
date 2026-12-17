import test from 'node:test';
import assert from 'node:assert/strict';
import { validateMockupFiles } from '../lib/printful-mockup-validation.ts';

test('manufacturer preview rejects non-HTTPS artwork URLs', () => {
    assert.throws(() => validateMockupFiles([{ type: 'front', url: 'http://localhost/design.png' }]), /HTTPS/);
    assert.equal(validateMockupFiles([{ type: 'front', url: 'https://preview.example/design.png' }]), true);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { constructSignedPreviewUrl } from '../lib/printful-preview-url.ts';

test('Supabase signed preview URLs include the Storage API path', () => {
    const url = constructSignedPreviewUrl('https://project.supabase.co', '/object/sign/printful-previews/checkout/test.png?token=synthetic');
    const parsed = new URL(url);
    assert.equal(parsed.pathname, '/storage/v1/object/sign/printful-previews/checkout/test.png');
    assert.equal(parsed.searchParams.get('token'), 'synthetic');
});

test('unexpected signed preview URL paths are rejected', () => {
    assert.throws(() => constructSignedPreviewUrl('https://project.supabase.co', '/rest/v1/private'), /Unexpected temporary preview URL/);
});

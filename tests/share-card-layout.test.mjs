import test from 'node:test';
import assert from 'node:assert/strict';
import { shareArtworkSource, publicStudioUrl, shareCaption, BETA_STUDIO_URL } from '../app/objects/share-card-layout.ts';

test('all-over share card uses distinct front and back halves', () => {
    const front = shareArtworkSource('front', true, 2048, 1024);
    const back = shareArtworkSource('back', true, 2048, 1024);
    assert.deepEqual(front, { x: 0, y: 0, width: 1024, height: 1024 });
    assert.deepEqual(back, { x: 1024, y: 0, width: 1024, height: 1024 });
    assert.equal(front.x + front.width, back.x);
    assert.equal(back.x + back.width, 2048);
});

test('standard and oversized share cards retain the complete face-specific artwork', () => {
    for (const side of ['front', 'back']) {
        assert.deepEqual(shareArtworkSource(side, false, 480, 621), { x: 0, y: 0, width: 480, height: 621 });
    }
});

test('beta share caption contains the public studio URL, not a local or preview deployment address', () => {
    for (const origin of ['http://localhost:3000', 'https://temporary-preview.vercel.app']) {
        const url = publicStudioUrl(true, origin);
        assert.equal(url, BETA_STUDIO_URL);
        assert.ok(shareCaption(url).endsWith('\n' + BETA_STUDIO_URL));
    }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { adaptivePixelRatio, previewTextureResolution } from '../app/objects/render-quality.ts';

test('adaptive rendering drops to one pixel ratio during interaction', () => {
    assert.equal(adaptivePixelRatio(3, 8, 8, true), 1);
    assert.equal(adaptivePixelRatio(1, 2, 4, true), 1);
});

test('adaptive resting quality respects device capability and caps at 1.75', () => {
    assert.equal(adaptivePixelRatio(3, 8, 8, false), 1.75);
    assert.equal(adaptivePixelRatio(3, 2, 4, false), 1.25);
    assert.equal(adaptivePixelRatio(1, undefined, undefined, false), 1);
});

test('preview artwork uses a lower active resolution and a 2048px idle target', () => {
    assert.equal(previewTextureResolution(true), 1024);
    assert.equal(previewTextureResolution(false), 2048);
});

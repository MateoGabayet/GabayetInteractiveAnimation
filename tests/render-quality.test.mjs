import test from 'node:test';
import assert from 'node:assert/strict';
import { adaptivePixelRatio, portraitGarmentZoom, previewTextureResolution } from '../app/objects/render-quality.ts';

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

test('portrait garment framing fits both dimensions with a safety margin', () => {
    const wide = portraitGarmentZoom(2.4, 2.4, 1.2, 6.1);
    const short = portraitGarmentZoom(2.4, 2.4, .65, 6.1);
    assert.ok(wide <= 1.32 && wide >= .9);
    assert.ok(short < wide);
    assert.equal(portraitGarmentZoom(0, 2.4, 1, 6.1), 1);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { certificationBlockers, getManufacturingProfile, PRINTFUL_PROFILE_VERSION } from '../lib/printful-profiles.ts';
import { calibrationMarkerId, coverScale, segmentCoordinate, segmentOffset, segmentVirtualBounds } from '../lib/printful-1414-mapping.ts';

test('versioned premium T-shirt profile preserves verified Printful front and back specifications', () => {
    const profile = getManufacturingProfile(733, 18773);
    assert.equal(profile.version, PRINTFUL_PROFILE_VERSION);
    assert.deepEqual(profile.placements.map(placement => [placement.key, placement.width, placement.height, placement.printfileId]), [
        ['front', 1800, 2400, 1], ['back', 1800, 2400, 1],
    ]);
    assert.ok(certificationBlockers(profile).length > 0);
});

test('versioned all-over profile exposes all panels and blocks certification for unverified sleeves', () => {
    const profile = getManufacturingProfile(1414, 33939);
    assert.deepEqual(profile.placements.map(placement => placement.key), ['front', 'back', 'sleeve_left', 'sleeve_right']);
    assert.deepEqual(profile.placements.map(placement => placement.printfileId), [1340, 1340, 1341, 1341]);
    assert.deepEqual(profile.placements.map(placement => [placement.compositionViewport.x, placement.compositionViewport.width, placement.compositionViewport.flipX ?? false]), [
        [0, 100, false], [100, 100, false], [0, 200, false], [0, 200, false],
    ]);
    assert.deepEqual(profile.placements.slice(2).map(placement => placement.compositionSegments.map(segment => [segment.x, segment.width])), [
        [[0, 50], [150, 50]], [[100, 50], [50, 50]],
    ]);
    assert.equal(profile.placements[2].templateId, 1011156);
    assert.equal(profile.placements[3].templateId, 1011157);
    assert.ok(certificationBlockers(profile).some(message => message.includes('sleeve')));
});

test('unknown variants never receive a production profile', () => {
    assert.equal(getManufacturingProfile(733, 18774), null);
    assert.deepEqual(certificationBlockers(null), ['No exact Printful variant profile is available.']);
});

test('1414 panel segments cover the intended shared composition without overlap', () => {
    const profile = getManufacturingProfile(1414, 33939);
    for (const placement of profile.placements) {
        const segments = placement.compositionSegments;
        assert.ok(segments?.length);
        assert.equal(segments.reduce((total, segment) => total + segment.width, 0), 100);
        for (let index = 1; index < segments.length; index++) {
            const previous = segmentVirtualBounds(segments, index - 1);
            const current = segmentVirtualBounds(segments, index);
            assert.equal(previous.left + previous.width, current.left);
        }
    }
});

test('sleeve segment clipping retains continuous canonical seam coordinates', () => {
    const profile = getManufacturingProfile(1414, 33939);
    const left = profile.placements[2].compositionSegments;
    const right = profile.placements[3].compositionSegments;
    assert.equal(segmentCoordinate(left[0], left[0].width), 50);
    assert.equal(segmentCoordinate(left[1], 0), 150);
    assert.equal(segmentOffset(left, 1), 50);
    assert.equal(segmentCoordinate(right[0], right[0].width), 150);
    assert.equal(segmentCoordinate(right[1], 0), 50);
    assert.equal(calibrationMarkerId('sleeve_left', 2, 0), 'SL-03-S01');
    assert.notEqual(calibrationMarkerId('sleeve_left', 2, 0), calibrationMarkerId('sleeve_right', 3, 0));
});

test('1414 sleeve reading order follows the observed wearer-relative torso seams', () => {
    const profile = getManufacturingProfile(1414, 33939);
    const [front, back, left, right] = profile.placements;
    assert.deepEqual([front.compositionViewport.x, back.compositionViewport.x], [0, 100]);
    assert.deepEqual(left.compositionSegments.map(segment => segment.x), [0, 150]);
    assert.deepEqual(right.compositionSegments.map(segment => segment.x), [100, 50]);
    assert.equal(segmentCoordinate(left.compositionSegments[0], 0), 0);
    assert.equal(segmentCoordinate(right.compositionSegments[0], 0), 100);
    assert.equal(segmentCoordinate(right.compositionSegments[1], 0), 50);
});

test('manufacturing uses cover scaling to avoid letterboxing while preserving aspect ratio', () => {
    assert.equal(coverScale(4200, 5400, 100, 100), 54);
    assert.equal(coverScale(3000, 1800, 100, 100), 30);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { certificationBlockers, getManufacturingProfile, PRINTFUL_PROFILE_VERSION } from '../lib/printful-profiles.ts';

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
        [[0, 50], [150, 50]], [[50, 50], [100, 50]],
    ]);
    assert.equal(profile.placements[2].templateId, 1011156);
    assert.equal(profile.placements[3].templateId, 1011157);
    assert.ok(certificationBlockers(profile).some(message => message.includes('sleeve')));
});

test('unknown variants never receive a production profile', () => {
    assert.equal(getManufacturingProfile(733, 18774), null);
    assert.deepEqual(certificationBlockers(null), ['No exact Printful variant profile is available.']);
});

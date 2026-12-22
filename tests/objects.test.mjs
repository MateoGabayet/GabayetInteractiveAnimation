import assert from 'node:assert/strict';
import test from 'node:test';
import { EMPTY_DRAFT, MAX_SCALE, PRODUCTS, appendLocalDesign, clearArtwork, readLocalDesigns, getArea, getCoverage, getWrapLayers, historyReducer, readDraft, withCoverage } from '../app/objects/design.ts';
import { RESTING_FABRIC, stepFabric } from '../app/objects/fabric-response.ts';
import { ghostBody, projectBody } from '../app/objects/ghost-body.ts';

test('fabric remains still without user input', () => {
    let state = { ...RESTING_FABRIC };
    for (let frame = 0; frame < 180; frame++) state = stepFabric(state, 0, 0, 1 / 60);
    assert.deepEqual(state, RESTING_FABRIC);
});

test('ghost body colliders cover the supported garments', () => {
    for (const product of ['shirt', 'hoodie', 'pants']) assert(ghostBody(product).length >= 5);
    assert.deepEqual(ghostBody('mug'), []);
    assert.deepEqual(ghostBody('tote'), []);
});

test('cloth particles inside torso and limb colliders are pushed outside', () => {
    const ellipsoid = [{ kind: 'ellipsoid', center: [0, 0, 0], radii: [1, 2, .5] }];
    const point = new Float32Array([.1, .2, .1]);
    assert(projectBody(point, 0, ellipsoid, .02, 1));
    assert(Math.hypot(point[0] / 1.02, point[1] / 2.02, point[2] / .52) >= .999999);
    const capsule = [{ kind: 'capsule', start: [0, -1, 0], end: [0, 1, 0], radius: .3 }];
    const center = new Float32Array([0, 0, 0]);
    assert(projectBody(center, 0, capsule, .02, -1));
    assert(center[2] < -.31);
    assert(center.every(Number.isFinite));
    const outside = new Float32Array([2, 3, 4]);
    assert.equal(projectBody(outside, 0, capsule, .02, 1), false);
    assert.deepEqual([...outside], [2, 3, 4]);
});

test('turning excites fabric and the response settles after release', () => {
    let state = stepFabric(RESTING_FABRIC, 8, 3, 1 / 60);
    assert.notEqual(state.bend, 0);
    assert.notEqual(state.sway, 0);
    for (let frame = 0; frame < 600; frame++) state = stepFabric(state, 0, 0, 1 / 60);
    assert(Object.values(state).every(value => Number.isFinite(value) && Math.abs(value) < 1e-8));
});

test('fabric remains stable under fast input and irregular frame timing', () => {
    let state = { ...RESTING_FABRIC };
    for (let frame = 0; frame < 3000; frame++) {
        state = stepFabric(state, frame % 2 ? 10000 : -10000, 10000, frame % 3 ? .001 : 10);
        assert(Object.values(state).every(value => Number.isFinite(value) && Math.abs(value) < 20));
    }
});

test('undo and redo restore designs and a new edit clears redo', () => {
    const initial = { past: [], present: EMPTY_DRAFT, future: [] };
    const next = { ...EMPTY_DRAFT, product: 'hoodie', side: 'back' };
    const edited = historyReducer(initial, { type: 'edit', update: next, time: 1 });
    const undone = historyReducer(edited, { type: 'undo' });
    assert.equal(undone.present, EMPTY_DRAFT);
    assert.equal(historyReducer(undone, { type: 'redo' }).present, next);
    const branched = historyReducer(undone, { type: 'edit', update: { ...EMPTY_DRAFT, product: 'tote' }, time: 2 });
    assert.equal(branched.future.length, 0);
});

test('continuous dragging groups into one undo operation', () => {
    let history = { past: [], present: EMPTY_DRAFT, future: [] };
    for (let frame = 0; frame < 120; frame++) {
        history = historyReducer(history, {
            type: 'edit', update: previous => ({ ...previous }), group: 'layer-position', time: frame * 16,
        });
    }
    assert.equal(history.past.length, 1);
});

test('older areas infer oversized coverage and all products retain reverse-side designs', () => {
    const layer = { id: 'first', asset: 'known', color: '#df432c', x: 50, y: 50, size: MAX_SCALE, rotation: 0 };
    const saved = {
        version: 1, product: 'hoodie', side: 'back',
        designs: { 'hoodie:back': [layer] }, areas: { 'shirt:front': PRODUCTS.shirt.bounds },
        methods: { hoodie: 'all-over' }, coverages: { 'hoodie:back': 'all-over' },
    };
    const draft = readDraft(JSON.stringify(saved), new Set(['known']));
    assert.equal(draft.side, 'back');
    assert.deepEqual(draft.designs['hoodie:back'], [layer]);
    assert.equal(getCoverage(draft, 'shirt', 'front'), 'oversized');
    assert.deepEqual(getArea(draft, 'hoodie', 'back'), PRODUCTS.hoodie.full);
    assert.equal(draft.methods.hoodie, 'all-over');
});

test('all-over uses one layer collection from either viewing side', () => {
    const front = { id: 'front', asset: 'known', color: '#df432c', x: 98, y: 50, size: 100, rotation: 0 };
    const back = { ...front, id: 'back', x: 3 };
    const initial = { ...EMPTY_DRAFT, designs: { 'shirt:front': [front], 'shirt:back': [back] } };
    const wrapped = withCoverage(initial, 'all-over');
    assert.equal(getCoverage(wrapped, 'shirt', 'front'), 'all-over');
    assert.equal(getCoverage(wrapped, 'shirt', 'back'), 'all-over');
    assert.equal(getWrapLayers(wrapped, 'shirt').length, 2);
    assert.equal(getWrapLayers(wrapped, 'shirt')[0].x, 49);
    assert.equal(getWrapLayers(wrapped, 'shirt')[1].x, 51.5);
    const restored = readDraft(JSON.stringify({ ...wrapped, version: 1 }), new Set(['known']));
    assert.deepEqual(restored.wraps.shirt, wrapped.wraps.shirt);
    const standard = withCoverage(restored, 'standard');
    assert.equal(getCoverage(standard, 'shirt', 'front'), 'standard');
    assert.equal(getCoverage(standard, 'shirt', 'back'), 'standard');
    assert.deepEqual(standard.designs['shirt:front'], initial.designs['shirt:front']);
    assert.deepEqual(standard.designs['shirt:back'], initial.designs['shirt:back']);
    assert.deepEqual(withCoverage(standard, 'all-over').wraps, restored.wraps);
});

test('legacy all-over drafts migrate both sides into a persistent wrap', () => {
    const layer = { id: 'old', asset: 'known', color: '#df432c', x: 50, y: 50, size: MAX_SCALE, rotation: 0 };
    const restored = readDraft(JSON.stringify({
        version: 1, product: 'pants', side: 'back',
        coverages: { 'pants:front': 'all-over' }, designs: { 'pants:front': [layer], 'pants:back': [layer] },
    }), new Set(['known']));
    assert.equal(restored.wraps.pants.length, 2);
    assert.equal(getCoverage(restored, 'pants', 'back'), 'all-over');
    assert.notEqual(restored.wraps.pants[0].id, restored.wraps.pants[1].id);
});


test('local drafts preserve the old single saved design and append editable snapshots', () => {
    const assets = new Set(['known']);
    const legacy = JSON.stringify({ ...EMPTY_DRAFT, version: 1, product: 'hoodie' });
    const entries = readLocalDesigns(null, legacy, assets);
    assert.equal(entries.length, 1);
    assert.equal(entries[0].draft.product, 'hoodie');
    const layer = { id: 'layer', asset: 'known', color: '#df432c', x: 20, y: 50, size: 100, rotation: 10 };
    const draft = withCoverage({ ...EMPTY_DRAFT, designs: { 'shirt:front': [layer] } }, 'all-over');
    const next = appendLocalDesign(entries, draft, 'second', '2026-12-15T00:00:00.000Z', assets);
    assert.equal(entries.length, 1);
    assert.equal(next.length, 2);
    assert.deepEqual(next[1].draft.wraps.shirt, draft.wraps.shirt);
    const reopened = readLocalDesigns(JSON.stringify({ version: 1, entries: next }), legacy, assets);
    assert.deepEqual(reopened, next);
    assert.equal(reopened[0].id, 'legacy');
});

test('invalid local saved libraries are rejected instead of silently overwritten', () => {
    const assets = new Set();
    assert.throws(() => readLocalDesigns('invalid', null, assets));
    const first = appendLocalDesign([], EMPTY_DRAFT, 'same', '2026-12-15T00:00:00.000Z', assets);
    assert.throws(() => appendLocalDesign(first, EMPTY_DRAFT, 'same', '2026-12-15T00:00:00.000Z', assets));
});

test('stencil drops map flat print-area coordinates, not the surrounding preview', async () => {
    const { rectDropPoint, surfaceCoordinates, validDropPoint } = await import('../app/objects/stencil-drop.ts');
    const rect = { left: 30, top: 100, width: 200, height: 300 };
    assert.deepEqual(rectDropPoint(80, 325, rect, 'front'), { side: 'front', x: 25, y: 75 });
    assert.equal(rectDropPoint(29, 325, rect, 'front'), undefined);
    assert.equal(rectDropPoint(80, 401, rect, 'front'), undefined);
    assert.equal(rectDropPoint(80, 325, { ...rect, width: 0 }, 'front'), undefined);
    const area = [100, 100, 200, 200];
    const coords = surfaceCoordinates(150 / 520, 1 - 250 / 520, area, false);
    assert(Math.abs(coords.x - 25) < 1e-8);
    assert(Math.abs(coords.y - 75) < 1e-8);
    assert.equal(validDropPoint({ side: 'back', ...surfaceCoordinates(0, .5, area, false) }), undefined);
    assert.equal(validDropPoint({ side: 'front', x: NaN, y: 50 }), undefined);
});
test('stencil drops preserve continuous wrap UVs and the visible garment side', async () => {
    const { surfaceCoordinates, validDropPoint } = await import('../app/objects/stencil-drop.ts');
    assert.deepEqual(validDropPoint({ side: 'back', ...surfaceCoordinates(.75, .25, [0, 0, 520, 520], true) }), { side: 'back', x: 75, y: 75 });
    assert.deepEqual(surfaceCoordinates(1.25, .5, [0, 0, 520, 520], true), { x: 25, y: 50 });
});

test('dragging layers moves the actual bottom-to-top composition, not just its display', async () => {
    const { moveLayerToLayer } = await import('../app/objects/studio-interaction.ts');
    const layers = [{id:'bottom'}, {id:'middle'}, {id:'top'}];
    assert.deepEqual(moveLayerToLayer(layers, 'bottom', 'top').map(layer => layer.id), ['middle','top','bottom']);
    assert.deepEqual(moveLayerToLayer(layers, 'top', 'bottom').map(layer => layer.id), ['top','bottom','middle']);
    assert.equal(moveLayerToLayer(layers, 'middle', 'middle'), layers);
    assert.equal(moveLayerToLayer(layers, 'missing', 'top'), layers);
    assert.deepEqual(layers.map(layer => layer.id), ['bottom','middle','top']);
});

test('individual layer controls update, duplicate, delete and reorder by stable id', async () => {
    const { duplicateLayerById, moveLayerToLayer, removeLayerById, updateLayerById } = await import('../app/objects/studio-interaction.ts');
    const layers = [
        { id: 'bottom', color: '#111111', x: 10 },
        { id: 'top', color: '#222222', x: 20 },
    ];
    const updated = updateLayerById(layers, 'top', { color: '#ff0000', x: 44 });
    assert.deepEqual(updated[1], { id: 'top', color: '#ff0000', x: 44 });
    const copy = { ...updated[1], id: 'copy', x: 51 };
    assert.deepEqual(duplicateLayerById(updated, 'top', copy).map(layer => layer.id), ['bottom', 'top', 'copy']);
    assert.deepEqual(removeLayerById(updated, 'top').map(layer => layer.id), ['bottom']);
    assert.deepEqual(moveLayerToLayer(updated, 'bottom', 'top').map(layer => layer.id), ['top', 'bottom']);
});

test('clear artwork removes both sides and wrap layers without changing product configuration', () => {
    const front = { id: 'front', asset: 'known', color: '#df432c', x: 50, y: 50, size: 100, rotation: 0 };
    const back = { ...front, id: 'back' };
    const draft = {
        ...EMPTY_DRAFT,
        product: 'shirt',
        colors: { shirt: '#292728' },
        methods: { shirt: 'all-over' },
        coverages: { 'shirt:front': 'all-over', 'shirt:back': 'all-over' },
        designs: { 'shirt:front': [front], 'shirt:back': [back] },
        wraps: { shirt: [front, back] },
    };
    const cleared = clearArtwork(draft);
    assert.deepEqual(cleared.designs['shirt:front'], []);
    assert.deepEqual(cleared.designs['shirt:back'], []);
    assert.deepEqual(cleared.wraps.shirt, []);
    assert.equal(cleared.colors.shirt, '#292728');
    assert.equal(cleared.methods.shirt, 'all-over');
    assert.deepEqual(cleared.coverages, draft.coverages);
});

test('clearing artwork is one undoable operation and redo restores it', () => {
    const layer = { id: 'layer', asset: 'known', color: '#df432c', x: 50, y: 50, size: 100, rotation: 0 };
    const initial = { ...EMPTY_DRAFT, designs: { 'shirt:front': [layer] } };
    const edited = historyReducer({ past: [], present: initial, future: [] }, { type: 'edit', update: clearArtwork, time: 1 });
    assert.deepEqual(edited.present.designs['shirt:front'], []);
    assert.equal(edited.past.length, 1);
    assert.deepEqual(historyReducer(edited, { type: 'undo' }).present, initial);
    assert.deepEqual(historyReducer(edited, { type: 'redo' }).present.designs['shirt:front'], []);
});
test('archive swipes distinguish horizontal browsing from upward stencil placement', async () => {
    const { archiveSwipeDirection } = await import('../app/objects/studio-interaction.ts');
    assert.equal(archiveSwipeDirection(-70, 10), 1);
    assert.equal(archiveSwipeDirection(70, -10), -1);
    assert.equal(archiveSwipeDirection(20, 0), 0);
    assert.equal(archiveSwipeDirection(45, -100), 0);
});

test('consolidated Objects API paths preserve every endpoint namespace', async () => {
    const { objectRoutePath } = await import('../lib/objects-route-path.ts');
    const request = path => new Request(`https://objects.test${path}`);
    assert.equal(objectRoutePath(request('/api/objects/auth'), '/api/objects/auth'), '');
    assert.equal(objectRoutePath(request('/api/objects/auth/callback'), '/api/objects/auth'), 'callback');
    assert.equal(objectRoutePath(request('/api/objects/auth/password'), '/api/objects/auth'), 'password');
    assert.equal(objectRoutePath(request('/api/objects/auth/recover'), '/api/objects/auth'), 'recover');
    assert.equal(objectRoutePath(request('/api/objects/auth/set-password'), '/api/objects/auth'), 'set-password');
    assert.equal(objectRoutePath(request('/api/objects/archive'), '/api/objects/archive'), '');
    assert.equal(objectRoutePath(request('/api/objects/archive/previews'), '/api/objects/archive'), 'previews');
    assert.equal(objectRoutePath(request('/api/objects/archive/unpublish'), '/api/objects/archive'), 'unpublish');
    for (const endpoint of ['basket-quote', 'basket-session', 'catalog', 'countries', 'mockup', 'publish', 'result', 'session', 'shipping', 'status', 'webhook']) {
        assert.equal(objectRoutePath(request(`/api/objects/checkout/${endpoint}`), '/api/objects/checkout'), endpoint);
    }
});

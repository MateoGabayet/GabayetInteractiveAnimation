import test from 'node:test';
import assert from 'node:assert/strict';
import { historyReducer, newStudioDraft } from '../app/objects/design.ts';

test('two fast touch gestures on the same stencil undo separately and redo in order', () => {
    const base = newStudioDraft();
    const first = { ...base, colors: { shirt: '#292728' } };
    const second = { ...base, colors: { shirt: '#a8a394' } };
    let history = { past: [], present: base, future: [] };
    history = historyReducer(history, { type: 'edit', update: first, group: 'touch-gesture:1', continuous: true, time: 10 });
    history = historyReducer(history, { type: 'edit', update: second, group: 'touch-gesture:2', continuous: true, time: 20 });
    assert.equal(history.past.length, 2);
    history = historyReducer(history, { type: 'undo' });
    assert.equal(history.present, first);
    history = historyReducer(history, { type: 'undo' });
    assert.equal(history.present, base);
    assert.equal(history.past.length, 0);
    assert.equal(history.future.length, 2);
    history = historyReducer(history, { type: 'redo' });
    assert.equal(history.present, first);
    history = historyReducer(history, { type: 'redo' });
    assert.equal(history.present, second);
    assert.equal(history.future.length, 0);
});

test('a slow continuous touch gesture still forms exactly one undo step', () => {
    const base = newStudioDraft();
    let history = { past: [], present: base, future: [] };
    for (let i = 0; i < 5; i++) {
        history = historyReducer(history, { type: 'edit', update: previous => ({ ...previous }), group: 'touch-gesture:1', continuous: true, time: i * 600 });
    }
    assert.equal(history.past.length, 1);
    assert.equal(historyReducer(history, { type: 'undo' }).present, base);
});

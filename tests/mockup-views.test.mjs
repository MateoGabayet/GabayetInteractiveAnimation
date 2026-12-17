import test from 'node:test';
import assert from 'node:assert/strict';
import { uniqueMockupViews } from '../lib/printful-mockup-views.ts';

test('mockup views prefer extra viewing angles and remove duplicate URLs', () => {
    const views = uniqueMockupViews([
        { placement: 'front', mockup_url: 'https://cdn/zoom.png', extra: [
            { title: 'Front', option: 'Front', option_group: "Men's", url: 'https://cdn/front.png' },
            { title: 'Back', option: 'Back', option_group: "Men's", url: 'https://cdn/back.png' },
        ] },
        { placement: 'back', mockup_url: 'https://cdn/back.png', extra: [{ title: 'Front', option: 'Front', option_group: 'Flat', url: 'https://cdn/front.png' }] },
    ]);
    assert.deepEqual(views.map(view => view.url), ['https://cdn/front.png', 'https://cdn/back.png', 'https://cdn/zoom.png']);
    assert.equal(views[0].label, "Front · Men's");
    assert.equal(views[1].label, "Back · Men's");
});

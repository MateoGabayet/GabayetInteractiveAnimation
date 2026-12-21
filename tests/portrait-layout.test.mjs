import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

const css = await fs.readFile(new URL('../app/objects/studio.module.css', import.meta.url), 'utf8');
const studio = await fs.readFile(new URL('../app/objects/studio.tsx', import.meta.url), 'utf8');
const garmentPreview = await fs.readFile(new URL('../app/objects/garment-preview.tsx', import.meta.url), 'utf8');

test('portrait archive collapse keeps the garment in a non-zero workspace column', () => {
    assert.match(css, /\.editorShell\.portraitArchiveCollapsed \.workspace\s*\{\s*grid-template-columns:\s*minmax\(0, 1fr\);/);
    assert.match(css, /\.editorShell\.portraitArchiveCollapsed \.archive\s*\{\s*display:\s*none;/);
    assert.match(studio, /panel === 'shapes' \? portraitArchiveOpen && landscapeArchiveOpen/);
});

test('portrait angle controls are ordered above the garment viewport', () => {
    assert.match(css, /\.editorShell \.fixedAngleControls\s*\{\s*order:\s*-1;/);
    assert.match(garmentPreview, /className=\{styles\.fixedAngleControls\}/);
});

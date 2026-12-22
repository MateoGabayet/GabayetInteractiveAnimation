import { gunzip } from 'node:zlib';
import { promisify } from 'node:util';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { ARCHIVE_ASSET_IDS } from './archive-preview-assets.ts';
import { COLORS, getArea, getCoverage, getWrapLayers, PRODUCTS } from '../app/objects/design.ts';
import type { Draft, Layer, Side } from '../app/objects/design.ts';

const unzip = promisify(gunzip);
const stencilCache = new Map<string, Promise<{ body: string; viewBox: string; ratio: number }>>();

async function stencil(asset: string) {
    if (!ARCHIVE_ASSET_IDS.has(asset)) throw Error('Unsupported stencil.');
    let cached = stencilCache.get(asset);
    if (!cached) {
        cached = (async () => {
            const compressed = await readFile(join(process.cwd(), 'public', 'stencils', `${asset}.svg.gz`));
            const source = (await unzip(compressed)).toString('utf8');
            const viewBox = source.match(/viewBox=["']\s*([-\d.]+\s+[-\d.]+\s+[\d.]+\s+[\d.]+)\s*["']/i)?.[1]
                ?? `0 0 ${source.match(/width=["']([\d.]+)/i)?.[1] ?? 1} ${source.match(/height=["']([\d.]+)/i)?.[1] ?? 1}`;
            const [, , width, height] = viewBox.split(/\s+/).map(Number);
            const body = source.replace(/^\s*<svg\b[^>]*>/i, '').replace(/<\/svg>\s*$/i, '').replace(/\sfill=["'][^"']*["']/gi, '');
            return { body, viewBox, ratio: Number(width) / Math.max(1, Number(height)) };
        })();
        stencilCache.set(asset, cached);
        cached.catch(() => stencilCache.delete(asset));
    }
    return cached;
}

function esc(value: string) {
    return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

async function layerMarkup(layer: Layer, left: number, top: number, width: number, height: number, index: number) {
    const image = await stencil(layer.asset);
    const size = Math.min(width, height) * layer.size / 100;
    const boxWidth = size * Math.min(1, image.ratio);
    const boxHeight = size * Math.min(1, 1 / image.ratio);
    const centerX = left + width * layer.x / 100;
    const centerY = top + height * layer.y / 100;
    const [viewX, viewY, viewWidth, viewHeight] = image.viewBox.split(/\s+/).map(Number);
    const scaleX = boxWidth / viewWidth;
    const scaleY = boxHeight / viewHeight;
    const pathTransform = `translate(${(-boxWidth / 2) - viewX * scaleX} ${(-boxHeight / 2) - viewY * scaleY}) scale(${scaleX} ${scaleY})`;
    return `<g transform="translate(${centerX} ${centerY}) rotate(${layer.rotation})"><g transform="${pathTransform}" fill="${esc(layer.color)}">${image.body}</g></g>`;
}

export async function renderArchivePreview(draft: Draft, side: Side) {
    const product = PRODUCTS[draft.product];
    const color = draft.colors[draft.product] ?? COLORS[0];
    const wrapped = getCoverage(draft, draft.product, side) === 'all-over';
    const area = getArea(draft, draft.product, side);
    const layers = wrapped
        ? getWrapLayers(draft, draft.product).map(layer => ({ ...layer, x: side === 'front' ? layer.x * 2 : layer.x * 2 - 100, size: layer.size * 2 }))
        : draft.designs[`${draft.product}:${side}`] ?? [];
    const artwork = (await Promise.all(layers.map((layer, index) => layerMarkup(layer, area[0], area[1], area[2], area[3], index)))).join('');
    const path = side === 'back' && draft.product === 'shirt' ? PRODUCTS.shirt.back : product.path;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="900" viewBox="0 0 520 520"><defs><clipPath id="garment"><path d="${path}" /></clipPath><clipPath id="print-area"><rect x="${area[0]}" y="${area[1]}" width="${area[2]}" height="${area[3]}" /></clipPath></defs><rect width="520" height="520" fill="#f9f6ee" /><g clip-path="url(#garment)"><path d="${path}" fill="${esc(color)}" /><g clip-path="url(#print-area)">${artwork}</g></g><path d="${product.seams}" fill="none" stroke="#928779" stroke-width="2" opacity=".65" /><path d="${path}" fill="none" stroke="#282623" stroke-width="3" stroke-linejoin="round" /></svg>`;
    return sharp(Buffer.from(svg)).png().toBuffer();
}

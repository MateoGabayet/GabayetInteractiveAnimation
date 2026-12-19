import { loadStencil } from '../../lib/assets';
import { drawLayers } from './render';
import { COLORS, getArea, getCoverage, getWrapLayers, PRODUCTS } from './design';
import type { Draft, Side } from './design';
import { PRINTFUL_1414_COMPOSITION } from '../../lib/printful-1414-mapping';
import { shareArtworkSource } from './share-card-layout';

export const SHARE_CARD_WIDTH = 1080;
export const SHARE_CARD_HEIGHT = 1350;

async function drawGarment(context: CanvasRenderingContext2D, draft: Draft, side: Side, left: number, top: number, size: number) {
    const product = PRODUCTS[draft.product];
    const path = draft.product === 'shirt' && side === 'back' ? PRODUCTS.shirt.back : product.path;
    const scale = size / 520;
    const [areaLeft, areaTop, areaWidth, areaHeight] = getArea({ ...draft, side }, draft.product, side);
    const wrapped = getCoverage(draft, draft.product, side) === 'all-over';
    const layers = wrapped ? getWrapLayers(draft, draft.product) : draft.designs[`${draft.product}:${side}`] ?? [];
    const printWidth = wrapped ? areaWidth * 2 : areaWidth;
    const artwork = document.createElement('canvas');
    // Match the studio's continuous artwork proportions before sampling either face.
    const ratio = wrapped && draft.product === 'shirt'
        ? PRINTFUL_1414_COMPOSITION.width / PRINTFUL_1414_COMPOSITION.height
        : printWidth / areaHeight;
    artwork.width = wrapped ? 2048 : Math.max(1, Math.round(printWidth * 3));
    artwork.height = Math.max(1, Math.round(artwork.width / ratio));
    const assets = [...new Set(layers.map(layer => layer.asset))];
    const images = new Map(await Promise.all(assets.map(async asset => [asset, await loadStencil(asset)] as const)));
    drawLayers(artwork, layers, images, document.createElement('canvas'), undefined, wrapped);

    context.save();
    context.translate(left, top);
    context.scale(scale, scale);
    context.fillStyle = draft.colors[draft.product] ?? COLORS[0];
    context.strokeStyle = '#282623';
    context.lineWidth = 2;
    context.beginPath();
    context.fill(new Path2D(path));
    context.stroke(new Path2D(path));
    context.save();
    context.clip(new Path2D(path));
    // Front = first half of the continuous UV artwork; back = second half.
    // Crop the already composited image, not individual layers: artwork that crosses
    // a boundary remains continuous and appears on both appropriate faces.
    const source = shareArtworkSource(side, wrapped, artwork.width, artwork.height);
    context.drawImage(artwork, source.x, source.y, source.width, source.height,
        areaLeft, areaTop, areaWidth, areaHeight);
    context.restore();
    context.strokeStyle = '#928779';
    context.lineWidth = 1.5;
    context.globalAlpha = .65;
    context.stroke(new Path2D(product.seams));
    context.restore();
}

export async function createShareCard(draft: Draft): Promise<Blob> {
    const canvas = document.createElement('canvas');
    canvas.width = SHARE_CARD_WIDTH;
    canvas.height = SHARE_CARD_HEIGHT;
    const context = canvas.getContext('2d');
    if (!context) throw Error('Share card could not be created.');
    context.fillStyle = '#f4efe5';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = '#252421';
    context.font = '600 25px Arial, sans-serif';
    context.letterSpacing = '4px';
    context.fillText('GABAYET', 70, 82);
    context.font = 'italic 400 31px Georgia, serif';
    context.letterSpacing = '0px';
    context.fillText('Objects', 70, 122);
    context.font = '400 18px Arial, sans-serif';
    context.fillStyle = '#68655d';
    context.fillText('A composition from the interactive studio', 70, 170);
    const garmentSize = 430;
    await drawGarment(context, draft, 'front', 72, 260, garmentSize);
    await drawGarment(context, draft, 'back', 578, 260, garmentSize);
    context.fillStyle = '#252421';
    context.font = '600 16px Arial, sans-serif';
    context.fillText('FRONT', 72, 745);
    context.fillText('BACK', 578, 745);
    context.strokeStyle = '#252421';
    context.lineWidth = 1;
    context.beginPath();
    context.moveTo(70, 790);
    context.lineTo(1010, 790);
    context.stroke();
    context.fillStyle = '#252421';
    context.font = '400 46px Georgia, serif';
    context.fillText('Make a form your own.', 70, 900);
    context.font = '400 20px Arial, sans-serif';
    context.fillStyle = '#68655d';
    context.fillText('Create, save and remix at mateogabayet.com/objects', 70, 952);
    context.font = '600 18px Arial, sans-serif';
    context.fillStyle = '#252421';
    context.fillText('GABAYET OBJECTS · PEER-TESTING BETA', 70, 1238);
    return new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(Error('Share card could not be encoded.')), 'image/png'));
}

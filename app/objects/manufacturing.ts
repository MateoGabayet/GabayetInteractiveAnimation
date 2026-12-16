import { loadStencil } from '../../lib/assets';
import { certificationBlockers, getManufacturingProfile, type ManufacturingPlacement, type ManufacturingProfile } from '../../lib/printful-profiles';
import { PRINTFUL_1414_COMPOSITION } from '../../lib/printful-1414-mapping';
import { COLORS, getWrapLayers } from './design';
import type { Draft, Layer } from './design';

type CompositionSpace = { width: number; height: number };
type CanonicalLayer = { image: HTMLImageElement; color: string; centerX: number; centerY: number; width: number; height: number; angle: number };
type PanelSegment = { x: number; y: number; width: number; height: number };

export type ManufacturingFile = {
    placement: ManufacturingPlacement;
    blob: Blob;
    mapping: 'verified' | 'unverified';
};

export type ManufacturingOutput = {
    profile: ManufacturingProfile | null;
    files: ManufacturingFile[];
    certificationBlockers: string[];
};

function sourceLayers(draft: Draft, productId: number, placement: string): Layer[] {
    if (productId === 733) return draft.designs[`shirt:${placement as 'front' | 'back'}`] ?? [];
    return getWrapLayers(draft, 'shirt');
}

function canvasBlob(canvas: HTMLCanvasElement) {
    return new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(Error('Manufacturing PNG could not be created')), 'image/png'));
}

function compositionSpace(productId: number): CompositionSpace {
    return productId === 1414 ? PRINTFUL_1414_COMPOSITION : { width: 100, height: 100 };
}

function canonicalLayers(layers: Layer[], images: Map<string, HTMLImageElement>, space: CompositionSpace): CanonicalLayer[] {
    return layers.flatMap(layer => {
        const image = images.get(layer.asset);
        if (!image) return [];
        const size = Math.min(space.width, space.height) * layer.size / 100;
        const ratio = image.naturalWidth / image.naturalHeight;
        return [{
            image,
            color: layer.color,
            centerX: space.width * layer.x / 100,
            centerY: space.height * layer.y / 100,
            width: size * Math.min(1, ratio),
            height: size * Math.min(1, 1 / ratio),
            angle: layer.rotation * Math.PI / 180,
        }];
    });
}

function segmentsFor(placement: ManufacturingPlacement): PanelSegment[] {
    return placement.compositionSegments ? [...placement.compositionSegments] : [placement.compositionViewport];
}

function drawComposition(canvas: HTMLCanvasElement, layers: Layer[], images: Map<string, HTMLImageElement>, placement: ManufacturingPlacement, productId: number, background: string) {
    const context = canvas.getContext('2d')!;
    const scratch = document.createElement('canvas');
    scratch.width = canvas.width;
    scratch.height = canvas.height;
    const ink = scratch.getContext('2d')!;
    const space = compositionSpace(productId);
    const canonical = canonicalLayers(layers, images, space);
    const segments = segmentsFor(placement);
    const virtualWidth = segments.reduce((total, segment) => total + segment.width, 0);
    const virtualHeight = Math.max(...segments.map(segment => segment.height));
    const scale = Math.min(canvas.width / virtualWidth, canvas.height / virtualHeight);
    const offsetX = (canvas.width - virtualWidth * scale) / 2;
    const offsetY = (canvas.height - virtualHeight * scale) / 2;

    context.clearRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = background;
    context.fillRect(0, 0, canvas.width, canvas.height);
    let segmentOffset = 0;
    for (const segment of segments) {
        for (const layer of canonical) {
            const nearest = Math.round((segment.x + segment.width / 2 - layer.centerX) / space.width);
            const centerX = (segmentOffset + layer.centerX + nearest * space.width - segment.x) * scale + offsetX;
            const centerY = (layer.centerY - segment.y) * scale + offsetY;
            ink.clearRect(0, 0, scratch.width, scratch.height);
            ink.save();
            ink.translate(centerX, centerY);
            ink.rotate(layer.angle);
            ink.drawImage(layer.image, -layer.width * scale / 2, -layer.height * scale / 2, layer.width * scale, layer.height * scale);
            ink.restore();
            ink.globalCompositeOperation = 'source-in';
            ink.fillStyle = layer.color;
            ink.fillRect(0, 0, scratch.width, scratch.height);
            ink.globalCompositeOperation = 'source-over';
            context.drawImage(scratch, 0, 0);
        }
        segmentOffset += segment.width;
    }
}

function drawCalibration(canvas: HTMLCanvasElement, placement: ManufacturingPlacement, background: string) {
    const context = canvas.getContext('2d')!;
    const segments = segmentsFor(placement);
    const virtualWidth = segments.reduce((total, segment) => total + segment.width, 0);
    const virtualHeight = Math.max(...segments.map(segment => segment.height));
    const scale = Math.min(canvas.width / virtualWidth, canvas.height / virtualHeight);
    const offsetX = (canvas.width - virtualWidth * scale) / 2;
    const offsetY = (canvas.height - virtualHeight * scale) / 2;
    context.fillStyle = background;
    context.fillRect(0, 0, canvas.width, canvas.height);
    let segmentOffset = 0;
    segments.forEach((segment, segmentIndex) => {
        const left = offsetX + segmentOffset * scale;
        const top = offsetY;
        const width = segment.width * scale;
        const height = segment.height * scale;
        context.fillStyle = segmentIndex % 2 ? '#1d4ed833' : '#d9362033';
        context.fillRect(left, top, width, height);
        context.strokeStyle = '#24211dcc';
        context.lineWidth = Math.max(2, scale * 0.7);
        for (let x = 0; x <= segment.width; x += 10) {
            const position = left + x * scale;
            context.beginPath();
            context.moveTo(position, top);
            context.lineTo(position, top + height);
            context.stroke();
        }
        for (let y = 0; y <= segment.height; y += 10) {
            const position = top + y * scale;
            context.beginPath();
            context.moveTo(left, position);
            context.lineTo(left + width, position);
            context.stroke();
        }
        context.fillStyle = '#171513';
        context.font = `${Math.max(24, 110 * scale)}px Arial`;
        context.fillText(`${segmentIndex + 1}`, left + 18 * scale, top + 70 * scale);
        context.fillStyle = segmentIndex % 2 ? '#164e63' : '#991b1b';
        context.beginPath();
        context.arc(left + width / 2, top + height / 2, Math.max(12, 28 * scale), 0, Math.PI * 2);
        context.fill();
        segmentOffset += segment.width;
    });
    context.strokeStyle = '#facc15';
    context.lineWidth = Math.max(3, scale * 1.2);
    context.setLineDash([16, 10]);
    context.strokeRect(offsetX, offsetY, virtualWidth * scale, virtualHeight * scale);
    context.setLineDash([]);
}

export async function createManufacturingFiles(draft: Draft): Promise<ManufacturingOutput> {
    const productId = getCoverageProductId(draft);
    const profile = getManufacturingProfile(productId, productId === 733 ? 18773 : 33939);
    if (!profile) return { profile, files: [], certificationBlockers: certificationBlockers(profile) };
    const assets = [...new Set(profile.placements.flatMap(placement => sourceLayers(draft, productId, placement.key).map(layer => layer.asset)))];
    const images = new Map(await Promise.all(assets.map(async asset => [asset, await loadStencil(asset)] as const)));
    const files = await Promise.all(profile.placements.map(async placement => {
        const canvas = document.createElement('canvas');
        canvas.width = placement.width;
        canvas.height = placement.height;
        drawComposition(canvas, sourceLayers(draft, productId, placement.key), images, placement, productId, draft.colors.shirt ?? COLORS[0]);
        return { placement, blob: await canvasBlob(canvas), mapping: placement.mapping };
    }));
    return { profile, files, certificationBlockers: certificationBlockers(profile) };
}

export async function createCalibrationFiles(draft: Draft): Promise<ManufacturingFile[]> {
    const profile = getManufacturingProfile(1414, 33939);
    if (!profile) return [];
    return Promise.all(profile.placements.map(async placement => {
        const canvas = document.createElement('canvas');
        canvas.width = placement.width;
        canvas.height = placement.height;
        drawCalibration(canvas, placement, draft.colors.shirt ?? COLORS[0]);
        return { placement, blob: await canvasBlob(canvas), mapping: placement.mapping };
    }));
}

function getCoverageProductId(draft: Draft) {
    return draft.coverages?.['shirt:front'] === 'all-over' || draft.coverages?.['shirt:back'] === 'all-over' ? 1414 : 733;
}

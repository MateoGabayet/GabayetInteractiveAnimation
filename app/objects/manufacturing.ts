import { loadStencil } from '../../lib/assets';
import { certificationBlockers, getManufacturingProfile, type ManufacturingPlacement, type ManufacturingProfile } from '../../lib/printful-profiles';
import { getWrapLayers } from './design';
import type { Draft, Layer } from './design';

type CompositionSpace = { width: number; height: number };
type CanonicalLayer = { image: HTMLImageElement; color: string; centerX: number; centerY: number; width: number; height: number; angle: number };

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
    return productId === 1414 ? { width: 200, height: 100 } : { width: 100, height: 100 };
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

function drawComposition(canvas: HTMLCanvasElement, layers: Layer[], images: Map<string, HTMLImageElement>, placement: ManufacturingPlacement, productId: number) {
    const context = canvas.getContext('2d')!;
    const scratch = document.createElement('canvas');
    scratch.width = canvas.width;
    scratch.height = canvas.height;
    const ink = scratch.getContext('2d')!;
    const space = compositionSpace(productId);
    const canonical = canonicalLayers(layers, images, space);
    const viewport = placement.compositionViewport;
    const scale = Math.min(canvas.width / viewport.width, canvas.height / viewport.height);
    const offsetX = (canvas.width - viewport.width * scale) / 2;
    const offsetY = (canvas.height - viewport.height * scale) / 2;

    context.clearRect(0, 0, canvas.width, canvas.height);
    for (const layer of canonical) {
        const distanceX = layer.centerX - viewport.x;
        const centerX = (viewport.flipX ? viewport.width - distanceX : distanceX) * scale + offsetX;
        const centerY = (layer.centerY - viewport.y) * scale + offsetY;
        ink.clearRect(0, 0, scratch.width, scratch.height);
        ink.save();
        ink.translate(centerX, centerY);
        if (viewport.flipX) ink.scale(-1, 1);
        ink.rotate(viewport.flipX ? -layer.angle : layer.angle);
        ink.drawImage(layer.image, -layer.width * scale / 2, -layer.height * scale / 2, layer.width * scale, layer.height * scale);
        ink.restore();
        ink.globalCompositeOperation = 'source-in';
        ink.fillStyle = layer.color;
        ink.fillRect(0, 0, scratch.width, scratch.height);
        ink.globalCompositeOperation = 'source-over';
        context.drawImage(scratch, 0, 0);
    }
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
        drawComposition(canvas, sourceLayers(draft, productId, placement.key), images, placement, productId);
        return { placement, blob: await canvasBlob(canvas), mapping: placement.mapping };
    }));
    return { profile, files, certificationBlockers: certificationBlockers(profile) };
}

function getCoverageProductId(draft: Draft) {
    return draft.coverages?.['shirt:front'] === 'all-over' || draft.coverages?.['shirt:back'] === 'all-over' ? 1414 : 733;
}

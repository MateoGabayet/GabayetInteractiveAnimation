import { loadStencil } from '../../lib/assets';
import { certificationBlockers, getManufacturingProfile, type ManufacturingPlacement, type ManufacturingProfile } from '../../lib/printful-profiles';
import { getWrapLayers } from './design';
import type { Draft, Layer } from './design';
import { drawLayers } from './render';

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
    const wrap = getWrapLayers(draft, 'shirt');
    if (placement === 'front') return wrap.filter(layer => layer.x < 50).map(layer => ({ ...layer, x: layer.x * 2 }));
    if (placement === 'back') return wrap.filter(layer => layer.x >= 50).map(layer => ({ ...layer, x: (layer.x - 50) * 2 }));
    return wrap;
}

function canvasBlob(canvas: HTMLCanvasElement) {
    return new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(Error('Manufacturing PNG could not be created')), 'image/png'));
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
        const layers = sourceLayers(draft, productId, placement.key);
        drawLayers(canvas, layers, images, document.createElement('canvas'), undefined, false);
        return { placement, blob: await canvasBlob(canvas), mapping: placement.mapping };
    }));
    return { profile, files, certificationBlockers: certificationBlockers(profile) };
}

function getCoverageProductId(draft: Draft) {
    return draft.coverages?.['shirt:front'] === 'all-over' || draft.coverages?.['shirt:back'] === 'all-over' ? 1414 : 733;
}

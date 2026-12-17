import { loadStencil } from '../../lib/assets';
import { certificationBlockers, getManufacturingProfile, type ManufacturingPlacement, type ManufacturingProfile } from '../../lib/printful-profiles';
import { calibrationMarkerId, calibrationPanelId, coverScale, PRINTFUL_1414_COMPOSITION, segmentCoordinate, segmentOffset } from '../../lib/printful-1414-mapping';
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

export function renderManufacturingPanel(canvas: HTMLCanvasElement, layers: Layer[], images: Map<string, HTMLImageElement>, placement: ManufacturingPlacement, productId: number, background: string) {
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
    const scale = coverScale(canvas.width, canvas.height, virtualWidth, virtualHeight);
    const offsetX = (canvas.width - virtualWidth * scale) / 2;
    const offsetY = (canvas.height - virtualHeight * scale) / 2;

    context.clearRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = background;
    context.fillRect(0, 0, canvas.width, canvas.height);
    segments.forEach((segment, segmentIndex) => {
        const panelLeft = offsetX + segmentOffset(segments, segmentIndex) * scale;
        context.save();
        context.beginPath();
        context.rect(panelLeft, offsetY, segment.width * scale, segment.height * scale);
        context.clip();
        for (const layer of canonical) {
            const nearest = Math.round((segment.x + segment.width / 2 - layer.centerX) / space.width);
            const centerX = (segmentOffset(segments, segmentIndex) + layer.centerX + nearest * space.width - segment.x) * scale + offsetX;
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
        context.restore();
    });
}

function panelCanvas(placement: ManufacturingPlacement) {
    const canvas = document.createElement('canvas');
    canvas.width = placement.width;
    canvas.height = placement.height;
    return canvas;
}

export async function createManufacturingPanelCanvases(draft: Draft) {
    const productId = getCoverageProductId(draft);
    const profile = getManufacturingProfile(productId, productId === 733 ? 18773 : 33939);
    if (!profile) return { profile, panels: new Map<string, HTMLCanvasElement>() };
    const assets = [...new Set(profile.placements.flatMap(placement => sourceLayers(draft, productId, placement.key).map(layer => layer.asset)))];
    const images = new Map(await Promise.all(assets.map(async asset => [asset, await loadStencil(asset)] as const)));
    const panels = new Map<string, HTMLCanvasElement>();
    profile.placements.forEach(placement => {
        const canvas = panelCanvas(placement);
        renderManufacturingPanel(canvas, sourceLayers(draft, productId, placement.key), images, placement, productId, draft.colors.shirt ?? COLORS[0]);
        panels.set(placement.key, canvas);
    });
    return { profile, panels };
}

function drawCover(context: CanvasRenderingContext2D, image: HTMLCanvasElement, left: number, top: number, width: number, height: number) {
    const scale = coverScale(width, height, image.width, image.height);
    const sourceWidth = width / scale;
    const sourceHeight = height / scale;
    context.drawImage(image, (image.width - sourceWidth) / 2, (image.height - sourceHeight) / 2, sourceWidth, sourceHeight, left, top, width, height);
}

/**
 * Builds the flat UV texture from the same manufacturing panel PNGs. The
 * torso-to-sleeve assembly is intentionally marked approximate until the
 * cut-and-sew UV correspondence is confirmed against a physical sample.
 */
export function composeGarmentPreviewPanel(panels: Map<string, HTMLCanvasElement>, productId: number, side: 'front' | 'back', background: string) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1040;
    const context = canvas.getContext('2d')!;
    context.fillStyle = background;
    context.fillRect(0, 0, canvas.width, canvas.height);
    const torso = panels.get(side);
    if (!torso) return canvas;
    if (productId === 733) {
        drawCover(context, torso, 0, 0, canvas.width, canvas.height);
        return canvas;
    }
    // The individual sleeve placement files are kept independent here. Their
    // physical edge correspondence remains unverified and is not certification.
    drawCover(context, torso, 210, 0, 620, canvas.height);
    const leftSleeve = panels.get('sleeve_left');
    const rightSleeve = panels.get('sleeve_right');
    if (leftSleeve) drawCover(context, leftSleeve, 0, 0, 210, canvas.height);
    if (rightSleeve) drawCover(context, rightSleeve, 830, 0, 210, canvas.height);
    return canvas;
}

function drawCalibration(canvas: HTMLCanvasElement, placement: ManufacturingPlacement, background: string, panelIndex: number) {
    const context = canvas.getContext('2d')!;
    const segments = segmentsFor(placement);
    const virtualWidth = segments.reduce((total, segment) => total + segment.width, 0);
    const virtualHeight = Math.max(...segments.map(segment => segment.height));
    const scale = coverScale(canvas.width, canvas.height, virtualWidth, virtualHeight);
    const offsetX = (canvas.width - virtualWidth * scale) / 2;
    const offsetY = (canvas.height - virtualHeight * scale) / 2;
    const panelKey = placement.key as 'front' | 'back' | 'sleeve_left' | 'sleeve_right';
    const panelId = calibrationPanelId(panelKey);
    // Sizes below are output pixels, not composition units. Labels must remain
    // smaller than the grid cells and must not hide the seam evidence.
    const fontSize = Math.round(Math.min(10 * scale * .23, Math.min(canvas.width, canvas.height) * .035));
    const tint = ['#fff1d0', '#dff4e4', '#dceafa', '#f8dce8'][panelIndex] ?? background;
    context.fillStyle = tint;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    function label(text: string, x: number, y: number, size = fontSize) {
        context.font = `600 ${size}px Arial, sans-serif`;
        const w = context.measureText(text).width + size * .4;
        context.fillStyle = '#ffffffdf';
        context.fillRect(x - w / 2, y - size * .62, w, size * 1.24);
        context.fillStyle = '#171513';
        context.fillText(text, x, y);
    }
    segments.forEach((segment, segmentIndex) => {
        const left = offsetX + segmentOffset(segments, segmentIndex) * scale;
        const top = offsetY;
        const width = segment.width * scale;
        const height = segment.height * scale;
        context.save();
        context.beginPath();
        context.rect(left, top, width, height);
        context.clip();
        const firstX = Math.ceil(segment.x / 10) * 10;
        const firstY = Math.ceil(segment.y / 10) * 10;
        // Use global source coordinates and the same transform as the artwork.
        for (let gx = firstX; gx <= segment.x + segment.width; gx += 10) {
            const x = left + (gx - segment.x) * scale;
            context.strokeStyle = gx % 50 === 0 ? '#1759a0' : '#64748b';
            context.lineWidth = Math.max(2, scale * (gx % 50 === 0 ? .18 : .055));
            context.beginPath(); context.moveTo(x, top); context.lineTo(x, top + height); context.stroke();
        }
        for (let gy = firstY; gy <= segment.y + segment.height; gy += 10) {
            const y = top + (gy - segment.y) * scale;
            context.strokeStyle = gy % 20 === 0 ? '#b32626' : '#64748b';
            context.lineWidth = Math.max(2, scale * (gy % 20 === 0 ? .18 : .055));
            context.beginPath(); context.moveTo(left, y); context.lineTo(left + width, y); context.stroke();
        }
        for (let gx = firstX; gx < segment.x + segment.width; gx += 10) {
            for (let gy = firstY; gy < segment.y + segment.height; gy += 10) {
                const x = left + (gx - segment.x + 5) * scale;
                const y = top + (gy - segment.y + 5) * scale;
                if (x < fontSize * 2 || x > canvas.width - fontSize * 2 || y < fontSize || y > canvas.height - fontSize) continue;
                label(`${gx + 5},${gy + 5}`, x, y);
            }
        }
        const cx = (Math.max(0, left) + Math.min(canvas.width, left + width)) / 2;
        const cy = (Math.max(0, top) + Math.min(canvas.height, top + height)) / 2;
        label(calibrationMarkerId(panelKey, panelIndex, segmentIndex), cx, cy, fontSize * 1.3);
        context.restore();
        context.strokeStyle = '#172554';
        context.lineWidth = Math.max(3, scale * .18);
        context.setLineDash([scale * .65, scale * .35]);
        context.strokeRect(left, top, width, height);
        context.setLineDash([]);
    });
    label(`CAL 003 · ${panelId}`, canvas.width / 2, canvas.height * .13, fontSize * 1.6);
}

export async function createManufacturingFiles(draft: Draft): Promise<ManufacturingOutput> {
    const { profile, panels } = await createManufacturingPanelCanvases(draft);
    if (!profile) return { profile, files: [], certificationBlockers: certificationBlockers(profile) };
    const files = await Promise.all(profile.placements.map(async placement => {
        const canvas = panels.get(placement.key)!;
        return { placement, blob: await canvasBlob(canvas), mapping: placement.mapping };
    }));
    return { profile, files, certificationBlockers: certificationBlockers(profile) };
}

export async function createCalibrationFiles(draft: Draft): Promise<ManufacturingFile[]> {
    const profile = getManufacturingProfile(1414, 33939);
    if (!profile) return [];
    return Promise.all(profile.placements.map(async (placement, panelIndex) => {
        const canvas = document.createElement('canvas');
        canvas.width = placement.width;
        canvas.height = placement.height;
        drawCalibration(canvas, placement, draft.colors.shirt ?? COLORS[0], panelIndex);
        return { placement, blob: await canvasBlob(canvas), mapping: placement.mapping };
    }));
}

function getCoverageProductId(draft: Draft) {
    return draft.coverages?.['shirt:front'] === 'all-over' || draft.coverages?.['shirt:back'] === 'all-over' ? 1414 : 733;
}

import { loadStencil } from '../../lib/assets';
import type { Layer } from './design';

export function layerBox(layer: Layer, image: HTMLImageElement, width: number, height: number) {
    const size = Math.min(width, height) * layer.size / 100;
    const ratio = image.naturalWidth / image.naturalHeight;
    return {
        centerX: width * layer.x / 100,
        centerY: height * layer.y / 100,
        width: size * Math.min(1, ratio),
        height: size * Math.min(1, 1 / ratio),
        angle: layer.rotation * Math.PI / 180,
    };
}

export function drawLayers(
    canvas: HTMLCanvasElement,
    layers: Layer[],
    images: Map<string, HTMLImageElement>,
    scratch: HTMLCanvasElement,
    selected?: string,
    wrapped = false,
) {
    const context = canvas.getContext('2d')!;
    context.clearRect(0, 0, canvas.width, canvas.height);
    const active = layers.find(layer => layer.id === selected);
    if (scratch.width !== canvas.width) scratch.width = canvas.width;
    if (scratch.height !== canvas.height) scratch.height = canvas.height;
    const ink = scratch.getContext('2d')!;

    for (const layer of layers) {
        const image = images.get(layer.asset);
        if (!image) continue;
        const box = layerBox(layer, image, canvas.width, canvas.height);
        ink.clearRect(0, 0, scratch.width, scratch.height);
        const copies = wrapped ? Math.ceil(Math.hypot(box.width, box.height) / canvas.width) : 0;
        for (let copy = -copies; copy <= copies; copy++) {
            ink.save();
            ink.translate(box.centerX + copy * canvas.width, box.centerY);
            ink.rotate(box.angle);
            ink.drawImage(image, -box.width / 2, -box.height / 2, box.width, box.height);
            ink.restore();
        }
        ink.globalCompositeOperation = 'source-in';
        ink.fillStyle = layer.color;
        ink.fillRect(0, 0, scratch.width, scratch.height);
        ink.globalCompositeOperation = 'source-over';
        context.drawImage(scratch, 0, 0);
    }

    const image = active && images.get(active.asset);
    if (active && image) {
        const box = layerBox(active, image, canvas.width, canvas.height);
        const copies = wrapped ? Math.ceil(Math.hypot(box.width, box.height) / canvas.width) : 0;
        for (let copy = -copies; copy <= copies; copy++) {
            context.save();
            context.translate(box.centerX + copy * canvas.width, box.centerY);
            context.rotate(box.angle);
            context.strokeStyle = '#fff';
            context.lineWidth = 5;
            context.strokeRect(-box.width / 2, -box.height / 2, box.width, box.height);
            context.strokeStyle = '#222';
            context.lineWidth = 2;
            context.setLineDash([8, 5]);
            context.strokeRect(-box.width / 2, -box.height / 2, box.width, box.height);
            context.restore();
        }
    }
}

export async function exportArtwork(layers: Layer[], width: number, height: number, wrapped = false) {
    const assets = [...new Set(layers.map(layer => layer.asset))];
    const images = new Map(await Promise.all(assets.map(async asset => [asset, await loadStencil(asset)] as const)));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(width / Math.max(width, height) * 3600);
    canvas.height = Math.round(height / Math.max(width, height) * 3600);
    drawLayers(canvas, layers, images, document.createElement('canvas'), undefined, wrapped);
    return new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(blob => blob ? resolve(blob) : reject(Error('PNG could not be created')), 'image/png');
    });
}

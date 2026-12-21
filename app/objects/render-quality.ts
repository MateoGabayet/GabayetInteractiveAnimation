export function adaptivePixelRatio(
    devicePixelRatio: number,
    deviceMemory: number | undefined,
    hardwareConcurrency: number | undefined,
    interacting: boolean,
) {
    const safePixelRatio = Math.max(1, Number.isFinite(devicePixelRatio) ? devicePixelRatio : 1);
    if (interacting) return Math.min(1, safePixelRatio);
    const capable = (deviceMemory === undefined || deviceMemory >= 4)
        && (hardwareConcurrency === undefined || hardwareConcurrency >= 4);
    return Math.min(1.75, safePixelRatio, capable ? 1.75 : 1.25);
}

export function previewTextureResolution(interacting: boolean) {
    return interacting ? 1024 : 2048;
}

export function portraitGarmentZoom(width: number, height: number, aspect: number, distance: number, fov = 33) {
    if (![width, height, aspect, distance].every(Number.isFinite) || width <= 0 || height <= 0 || aspect <= 0 || distance <= 0) return 1;
    const visibleAtOne = 2 * distance * Math.tan((fov * Math.PI) / 360);
    const requiredVisible = Math.max(height, width / aspect) * 1.08;
    return Math.min(1.32, Math.max(.9, visibleAtOne / requiredVisible));
}

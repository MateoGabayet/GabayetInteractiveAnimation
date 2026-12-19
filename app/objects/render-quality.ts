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

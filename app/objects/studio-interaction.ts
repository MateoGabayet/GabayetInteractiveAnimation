// Layers are stored bottom-to-top; the inspector renders them in reverse.
export function moveLayerToLayer<T extends { id: string }>(layers: T[], id: string, targetId: string): T[] {
    const from = layers.findIndex(layer => layer.id === id);
    const to = layers.findIndex(layer => layer.id === targetId);
    if (from < 0 || to < 0 || from === to) return layers;
    const next = layers.slice();
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    return next;
}
export function archiveSwipeDirection(dx: number, dy: number): -1 | 0 | 1 {
    return Math.abs(dx) >= 35 && Math.abs(dx) > Math.abs(dy) * 1.3 ? (dx < 0 ? 1 : -1) : 0;
}

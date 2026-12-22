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

export function updateLayerById<T extends { id: string }>(layers: T[], id: string, changes: Partial<T>): T[] {
    return layers.map(layer => layer.id === id ? { ...layer, ...changes } : layer);
}

export function removeLayerById<T extends { id: string }>(layers: T[], id: string): T[] {
    return layers.filter(layer => layer.id !== id);
}

export function duplicateLayerById<T extends { id: string }>(layers: T[], id: string, copy: T): T[] {
    const index = layers.findIndex(layer => layer.id === id);
    return index < 0 ? layers : [...layers.slice(0, index + 1), copy, ...layers.slice(index + 1)];
}
export function archiveSwipeDirection(dx: number, dy: number): -1 | 0 | 1 {
    return Math.abs(dx) >= 35 && Math.abs(dx) > Math.abs(dy) * 1.3 ? (dx < 0 ? 1 : -1) : 0;
}

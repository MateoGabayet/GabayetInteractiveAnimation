import type { Side } from './design';

// Matches the shirt reference mesh: front U 0–0.5, back U 0.5–1.
// A non-wrap artwork is already specific to the requested face.
export function shareArtworkSource(side: Side, wrapped: boolean, width: number, height: number) {
    if (!wrapped) return { x: 0, y: 0, width, height };
    const half = width / 2;
    return { x: side === 'front' ? 0 : half, y: 0, width: half, height };
}

import type { Side } from './design';

// Matches the shirt reference mesh: front U 0–0.5, back U 0.5–1.
// A non-wrap artwork is already specific to the requested face.
export function shareArtworkSource(side: Side, wrapped: boolean, width: number, height: number) {
    if (!wrapped) return { x: 0, y: 0, width, height };
    const half = width / 2;
    return { x: side === 'front' ? 0 : half, y: 0, width: half, height };
}

// Beta shares must lead recipients to the public studio, never to localhost or a private draft.
export const BETA_STUDIO_URL = 'https://gabayet-objects-beta.vercel.app/objects';
export function publicStudioUrl(previewOnly: boolean, origin: string) {
    if (previewOnly || !origin.startsWith('https://')) return BETA_STUDIO_URL;
    return new URL('/objects', origin).href;
}
export function shareCaption(studioUrl: string) {
    return 'I created this design with GABAYET Objects. Make a form your own:\n' + studioUrl;
}

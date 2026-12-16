export type CompositionSegment = { x: number; y: number; width: number; height: number };
export type Printful1414PanelKey = 'front' | 'back' | 'sleeve_left' | 'sleeve_right';

export const PRINTFUL_1414_COMPOSITION = { width: 200, height: 100 } as const;

export const PRINTFUL_1414_MAPPING = {
    front: [{ x: 0, y: 0, width: 100, height: 100 }],
    back: [{ x: 100, y: 0, width: 100, height: 100 }],
    sleeve_left: [
        { x: 0, y: 0, width: 50, height: 100 },
        { x: 150, y: 0, width: 50, height: 100 },
    ],
    sleeve_right: [
        { x: 50, y: 0, width: 50, height: 100 },
        { x: 100, y: 0, width: 50, height: 100 },
    ],
} as const satisfies Record<string, readonly CompositionSegment[]>;

export function canonical1414X(normalizedX: number) {
    return PRINTFUL_1414_COMPOSITION.width * normalizedX / 100;
}

export function normalized1414X(canonicalX: number) {
    return canonicalX / PRINTFUL_1414_COMPOSITION.width * 100;
}

export const PRINTFUL_1414_PANEL_IDS: Record<Printful1414PanelKey, string> = {
    front: 'F',
    back: 'B',
    sleeve_left: 'SL',
    sleeve_right: 'SR',
};

export function calibrationPanelId(key: Printful1414PanelKey) {
    return PRINTFUL_1414_PANEL_IDS[key];
}

export function calibrationMarkerId(key: Printful1414PanelKey, panelIndex: number, segmentIndex: number) {
    return `${calibrationPanelId(key)}-${String(panelIndex + 1).padStart(2, '0')}-S${String(segmentIndex + 1).padStart(2, '0')}`;
}

export function segmentOffset(segments: readonly CompositionSegment[], segmentIndex: number) {
    return segments.slice(0, segmentIndex).reduce((total, segment) => total + segment.width, 0);
}

export function segmentVirtualBounds(segments: readonly CompositionSegment[], segmentIndex: number) {
    return { left: segmentOffset(segments, segmentIndex), width: segments[segmentIndex].width };
}

export function segmentCoordinate(segment: CompositionSegment, localX: number) {
    return segment.x + localX;
}

export function coverScale(canvasWidth: number, canvasHeight: number, sourceWidth: number, sourceHeight: number) {
    return Math.max(canvasWidth / sourceWidth, canvasHeight / sourceHeight);
}

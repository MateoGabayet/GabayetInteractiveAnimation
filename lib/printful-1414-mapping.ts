export type CompositionSegment = { x: number; y: number; width: number; height: number };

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

import type { Area, Side } from './design';

export type DropPoint = { side: Side; x: number; y: number };
export type GarmentDropResolver = (clientX: number, clientY: number) => DropPoint | undefined;
type Rect = { left: number; top: number; width: number; height: number };

export function rectDropPoint(clientX: number, clientY: number, rect: Rect, side: Side): DropPoint | undefined {
    if (!(rect.width > 0 && rect.height > 0)) return;
    const x = (clientX - rect.left) / rect.width * 100;
    const y = (clientY - rect.top) / rect.height * 100;
    return validDropPoint({ side, x, y });
}

// Match the continuous wrap and flat-area UVs used by the interactive renderer.
export function surfaceCoordinates(u: number, v: number, area: Area, wrapped: boolean) {
    return {
        x: wrapped ? ((u % 1 + 1) % 1) * 100 : (u * 520 - area[0]) / area[2] * 100,
        y: wrapped ? (1 - v) * 100 : ((1 - v) * 520 - area[1]) / area[3] * 100,
    };
}

export function validDropPoint(point: DropPoint): DropPoint | undefined {
    return Number.isFinite(point.x) && Number.isFinite(point.y) && point.x >= 0 && point.x <= 100 && point.y >= 0 && point.y <= 100 ? point : undefined;
}

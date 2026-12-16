import { ghostBody, projectBody } from './ghost-body';
import type { BodyCollider } from './ghost-body';

export type ClothSurface = {
    rest: Float32Array;
    triangles: number[];
    facing: number;
    update: (positions: Float32Array) => void;
    weldAll?: boolean;
    pinned?: Uint8Array;
};

function anchored(product: string, horizontal: number, vertical: number) {
    if (product === 'pants') return vertical > 1.18;
    const shoulder = Math.abs(Math.abs(horizontal) - .49) < .11 && vertical > .86 && vertical < 1.15;
    return shoulder || (Math.abs(horizontal) < .26 && vertical > .92 && vertical < 1.09);
}

function opening(product: string, horizontal: number, vertical: number) {
    if (product === 'pants') return vertical > 1.2 || vertical < -1.24;
    if (product === 'hoodie') return vertical < -1.22 || (vertical > .92 && Math.abs(horizontal) < .46);
    return vertical < -1.13 || (vertical > .92 && Math.abs(horizontal) < .46)
        || (Math.abs(horizontal) > .83 && vertical < .56);
}

export function createBodyCloth(product: string, surfaces: ClothSurface[], body: BodyCollider[] = ghostBody(product)) {
    const clearance = product === 'hoodie' ? .035 : .018;
    const welded = new Map<string, number>();
    const restValues: number[] = [];
    const fixed: boolean[] = [];
    const facings: number[] = [];
    const mappings = surfaces.map(surface => {
        const mapping: number[] = [];
        for (let offset = 0; offset < surface.rest.length; offset += 3) {
            const horizontal = surface.rest[offset];
            const vertical = surface.rest[offset + 1];
            const depth = surface.rest[offset + 2];
            const seam = surface.weldAll || (Math.abs(depth) < 1e-5 && !opening(product, horizontal, vertical));
            const key = `${horizontal.toFixed(5)}:${vertical.toFixed(5)}:${depth.toFixed(5)}`;
            let particle = seam ? welded.get(key) : undefined;
            if (particle === undefined) {
                particle = restValues.length / 3;
                restValues.push(horizontal, vertical, depth);
                fixed.push(surface.pinned ? !!surface.pinned[offset / 3] : anchored(product, horizontal, vertical));
                facings.push(surface.weldAll ? (depth < 0 ? -1 : 1) : surface.facing);
                if (seam) welded.set(key, particle);
            }
            mapping.push(particle);
        }
        return mapping;
    });
    const positions = new Float32Array(restValues);
    for (let pass = 0; pass < 3; pass++) {
        for (let particle = 0; particle < fixed.length; particle++) projectBody(positions, particle * 3, body, clearance, facings[particle]);
    }
    const rest = positions.slice();
    const previous = positions.slice();
    const constraints: { first: number; second: number; length: number; stiffness: number }[] = [];
    const edges = new Map<string, number>();
    surfaces.forEach((surface, surfaceIndex) => {
        const mapping = mappings[surfaceIndex];
        for (let triangle = 0; triangle < surface.triangles.length; triangle += 3) {
            const corners = surface.triangles.slice(triangle, triangle + 3).map(index => mapping[index]);
            for (let edge = 0; edge < 3; edge++) {
                const first = corners[edge];
                const second = corners[(edge + 1) % 3];
                const opposite = corners[(edge + 2) % 3];
                const key = first < second ? `${first}:${second}` : `${second}:${first}`;
                const neighbor = edges.get(key);
                if (neighbor === undefined) {
                    edges.set(key, opposite);
                    constrain(first, second, .95);
                } else constrain(neighbor, opposite, .1);
            }
        }
    });
    function constrain(first: number, second: number, stiffness: number) {
        if (first === second) return;
        const length = Math.hypot(
            rest[first * 3] - rest[second * 3],
            rest[first * 3 + 1] - rest[second * 3 + 1],
            rest[first * 3 + 2] - rest[second * 3 + 2],
        );
        if (length > 1e-6) constraints.push({ first, second, length, stiffness });
    }
    const outputs = surfaces.map(surface => new Float32Array(surface.rest.length));
    function render() {
        surfaces.forEach((surface, index) => {
            mappings[index].forEach((particle, vertex) => {
                outputs[index][vertex * 3] = positions[particle * 3];
                outputs[index][vertex * 3 + 1] = positions[particle * 3 + 1];
                outputs[index][vertex * 3 + 2] = positions[particle * 3 + 2];
            });
            surface.update(outputs[index]);
        });
    }
    let lastHorizontal = 0;
    let lastVertical = 0;
    function step(seconds: number, horizontalSpeed = 0, verticalSpeed = 0) {
        const delta = Math.max(0, Math.min(seconds, 1 / 30));
        if (!delta) return;
        const horizontal = Math.max(-8, Math.min(8, horizontalSpeed));
        const vertical = Math.max(-8, Math.min(8, verticalSpeed));
        const acceleration = Math.max(-25, Math.min(25, (horizontal - lastHorizontal) / delta));
        const pitchAcceleration = Math.max(-20, Math.min(20, (vertical - lastVertical) / delta));
        lastHorizontal = horizontal;
        lastVertical = vertical;
        for (let offset = 0; offset < positions.length; offset += 3) {
            const particle = offset / 3;
            if (fixed[particle]) continue;
            const horizontalVelocity = Math.max(-.035, Math.min(.035, (positions[offset] - previous[offset]) * .94));
            const verticalVelocity = Math.max(-.035, Math.min(.035, (positions[offset + 1] - previous[offset + 1]) * .94));
            const depthVelocity = Math.max(-.035, Math.min(.035, (positions[offset + 2] - previous[offset + 2]) * .94));
            const horizontalForce = -acceleration * positions[offset + 2] * .32;
            const depthForce = (acceleration * positions[offset] - pitchAcceleration * positions[offset + 1]) * .32;
            previous[offset] = positions[offset];
            previous[offset + 1] = positions[offset + 1];
            previous[offset + 2] = positions[offset + 2];
            positions[offset] += horizontalVelocity + horizontalForce * delta * delta;
            positions[offset + 1] += verticalVelocity - 1.8 * delta * delta;
            positions[offset + 2] += depthVelocity + depthForce * delta * delta;
        }
        for (let iteration = 0; iteration < 5; iteration++) {
            for (const { first, second, length, stiffness } of constraints) {
                const firstOffset = first * 3;
                const secondOffset = second * 3;
                const offsetX = positions[secondOffset] - positions[firstOffset];
                const offsetY = positions[secondOffset + 1] - positions[firstOffset + 1];
                const offsetZ = positions[secondOffset + 2] - positions[firstOffset + 2];
                const distance = Math.hypot(offsetX, offsetY, offsetZ);
                const weight = Number(!fixed[first]) + Number(!fixed[second]);
                if (!weight || distance < 1e-8) continue;
                const correction = (distance - length) / distance * stiffness / weight;
                if (!fixed[first]) {
                    positions[firstOffset] += offsetX * correction;
                    positions[firstOffset + 1] += offsetY * correction;
                    positions[firstOffset + 2] += offsetZ * correction;
                }
                if (!fixed[second]) {
                    positions[secondOffset] -= offsetX * correction;
                    positions[secondOffset + 1] -= offsetY * correction;
                    positions[secondOffset + 2] -= offsetZ * correction;
                }
            }
            for (let particle = 0; particle < fixed.length; particle++) {
                const offset = particle * 3;
                if (fixed[particle]) {
                    positions[offset] = rest[offset];
                    positions[offset + 1] = rest[offset + 1];
                    positions[offset + 2] = rest[offset + 2];
                } else if (projectBody(positions, offset, body, clearance, facings[particle])) {
                    previous[offset] += (positions[offset] - previous[offset]) * .15;
                    previous[offset + 1] += (positions[offset + 1] - previous[offset + 1]) * .15;
                    previous[offset + 2] += (positions[offset + 2] - previous[offset + 2]) * .15;
                }
            }
        }
    }
    for (let frame = 0; frame < 35; frame++) step(1 / 60);
    render();
    return { step, render };
}

export type BodyCollider =
    | { kind: 'ellipsoid'; center: readonly number[]; radii: readonly number[] }
    | { kind: 'capsule'; start: readonly number[]; end: readonly number[]; radius: number };

export function ghostBody(product: string): BodyCollider[] {
    if (product === 'pants') return [
        { kind: 'ellipsoid', center: [0, .88, 0], radii: [.75, .46, .35] },
        ...[-1, 1].flatMap(sign => [
            { kind: 'capsule' as const, start: [sign * .46, .67, 0], end: [sign * .49, -.25, 0], radius: .27 },
            { kind: 'capsule' as const, start: [sign * .49, -.25, 0], end: [sign * .49, -1.31, 0], radius: .205 },
        ]),
    ];
    if (product !== 'shirt' && product !== 'hoodie') return [];
    const body: BodyCollider[] = [
        { kind: 'ellipsoid', center: [0, .48, 0], radii: [.58, .61, .33] },
        { kind: 'ellipsoid', center: [0, -.24, 0], radii: [.47, .54, .27] },
        { kind: 'ellipsoid', center: [0, -.82, 0], radii: [.51, .35, .32] },
        { kind: 'capsule', start: [0, .9, 0], end: [0, 1.28, 0], radius: .19 },
    ];
    for (const sign of [-1, 1]) {
        body.push({
            kind: 'capsule', start: [sign * .48, .91, 0],
            end: product === 'hoodie' ? [sign * .89, -.17, 0] : [sign * 1.22, .42, 0], radius: .17,
        });
        if (product === 'hoodie') body.push({
            kind: 'capsule', start: [sign * .89, -.17, 0], end: [sign * 1.07, -1.11, 0], radius: .135,
        });
    }
    if (product === 'hoodie') body.push({ kind: 'ellipsoid', center: [0, 1.06, -.08], radii: [.38, .38, .32] });
    return body;
}

export function projectBody(positions: Float32Array, offset: number, body: BodyCollider[], clearance: number, facing: number) {
    let touched = false;
    for (const collider of body) {
        let normalX: number;
        let normalY: number;
        let normalZ: number;
        let centerX: number;
        let centerY: number;
        let centerZ: number;
        if (collider.kind === 'ellipsoid') {
            [centerX, centerY, centerZ] = collider.center;
            const radiusX = collider.radii[0] + clearance;
            const radiusY = collider.radii[1] + clearance;
            const radiusZ = collider.radii[2] + clearance;
            normalX = (positions[offset] - centerX) / radiusX;
            normalY = (positions[offset + 1] - centerY) / radiusY;
            normalZ = (positions[offset + 2] - centerZ) / radiusZ;
            const distance = Math.hypot(normalX, normalY, normalZ);
            if (distance >= 1) continue;
            if (distance < 1e-8) { normalX = 0; normalY = 0; normalZ = facing; }
            const length = Math.max(1e-8, Math.hypot(normalX, normalY, normalZ));
            positions[offset] = centerX + normalX / length * radiusX;
            positions[offset + 1] = centerY + normalY / length * radiusY;
            positions[offset + 2] = centerZ + normalZ / length * radiusZ;
        } else {
            const directionX = collider.end[0] - collider.start[0];
            const directionY = collider.end[1] - collider.start[1];
            const directionZ = collider.end[2] - collider.start[2];
            const lengthSquared = directionX ** 2 + directionY ** 2 + directionZ ** 2;
            const projection = Math.max(0, Math.min(1, (
                (positions[offset] - collider.start[0]) * directionX
                + (positions[offset + 1] - collider.start[1]) * directionY
                + (positions[offset + 2] - collider.start[2]) * directionZ
            ) / Math.max(lengthSquared, 1e-8)));
            centerX = collider.start[0] + projection * directionX;
            centerY = collider.start[1] + projection * directionY;
            centerZ = collider.start[2] + projection * directionZ;
            normalX = positions[offset] - centerX;
            normalY = positions[offset + 1] - centerY;
            normalZ = positions[offset + 2] - centerZ;
            const distance = Math.hypot(normalX, normalY, normalZ);
            const radius = collider.radius + clearance;
            if (distance >= radius) continue;
            if (distance < 1e-8) { normalX = 0; normalY = 0; normalZ = facing; }
            const length = Math.max(1e-8, Math.hypot(normalX, normalY, normalZ));
            positions[offset] = centerX + normalX / length * radius;
            positions[offset + 1] = centerY + normalY / length * radius;
            positions[offset + 2] = centerZ + normalZ / length * radius;
        }
        touched = true;
    }
    return touched;
}

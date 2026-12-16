import { BufferGeometry, Float32BufferAttribute, ShapeGeometry, Vector2 } from 'three';
import { SVGLoader } from 'three/addons/loaders/SVGLoader.js';
import { PRODUCTS } from './design';
import type { Product } from './design';

const toMesh = (x: number, y: number) => new Vector2((x - 260) / 160, (260 - y) / 160);
const WORN_OUTLINES = {
    shirt: 'M191 68Q141 78 96 99Q91 101 87 108L39 192Q35 200 43 205L119 242Q127 246 131 238L149 203Q155 192 155 208L155 442Q155 452 165 452L355 452Q365 452 365 442L365 208Q365 192 371 203L389 238Q393 246 401 242L477 205Q485 200 481 192L433 108Q429 101 424 99Q379 78 329 68Q260 126 191 68Z',
    hoodie: 'M174 116Q175 29 260 29Q345 29 346 116L404 134Q410 136 412 148L464 429Q466 438 457 441L402 451Q394 453 392 441L366 249Q360 226 360 253L360 463Q360 473 350 473H170Q160 473 160 463L160 253Q160 226 154 249L128 441Q126 453 118 451L63 441Q54 438 56 429L108 148Q110 136 116 134Z',
    pants: 'M137 49H383Q396 49 398 63L411 140Q414 153 412 172L392 465Q391 476 379 476H297Q285 476 284 463L267 256Q260 219 253 256L236 463Q235 476 223 476H141Q129 476 128 465L108 172Q106 153 109 140L122 63Q124 49 137 49Z',
    tote: 'M150 166V123C150 19 370 19 370 123V166H417Q428 166 427 180L413 440Q413 452 402 454Q260 474 118 454Q107 452 107 440L93 180Q92 166 103 166Z M181 166H339V123C339 58 181 58 181 123Z',
};

export function makeClothMesh(product: Exclude<Product, 'mug'>, back: boolean) {
    const result = new SVGLoader().parse(`<svg xmlns="http://www.w3.org/2000/svg"><path fill-rule="evenodd" d="${WORN_OUTLINES[product]}"/></svg>`);
    const shapes = result.paths.flatMap(path => path.toShapes());
    const base = new ShapeGeometry(shapes, 20);
    const contours = shapes.flatMap(shape => [shape.getPoints(20), ...shape.holes.map(hole => hole.getPoints(20))]);
    const source = base.getAttribute('position');
    const vertices = Array.from({ length: source.count }, (_, index) => toMesh(source.getX(index), source.getY(index)));
    let triangles = Array.from(base.index!.array);
    base.dispose();
    const midpointIndices = new Map<string, number>();
    const skinWeights: Map<number, number>[] = [];
    let cageCount = 0;
    let cageTriangles: number[] = [];
    function midpoint(first: number, second: number) {
        const key = first < second ? `${first}:${second}` : `${second}:${first}`;
        const existing = midpointIndices.get(key);
        if (existing !== undefined) return existing;
        const index = vertices.length;
        vertices.push(vertices[first].clone().lerp(vertices[second], .5));
        if (cageCount) {
            const weights = new Map<number, number>();
            for (const parent of [first, second]) {
                for (const [vertex, weight] of skinWeights[parent]) weights.set(vertex, (weights.get(vertex) ?? 0) + weight / 2);
            }
            skinWeights.push(weights);
        }
        midpointIndices.set(key, index);
        return index;
    }

    for (let level = 0; level < 3; level++) {
        if (level === 2) {
            cageCount = vertices.length;
            cageTriangles = [...triangles];
            vertices.forEach((_, index) => skinWeights.push(new Map([[index, 1]])));
        }
        const next: number[] = [];
        for (let offset = 0; offset < triangles.length; offset += 3) {
            const [first, second, third] = triangles.slice(offset, offset + 3);
            const firstMid = midpoint(first, second);
            const secondMid = midpoint(second, third);
            const thirdMid = midpoint(third, first);
            next.push(first, firstMid, thirdMid, firstMid, second, secondMid,
                thirdMid, secondMid, third, firstMid, secondMid, thirdMid);
        }
        triangles = next;
    }

    if (!back) {
        for (let offset = 0; offset < triangles.length; offset += 3) {
            [triangles[offset + 1], triangles[offset + 2]] = [triangles[offset + 2], triangles[offset + 1]];
        }
    }

    const spans = contours.flatMap(contour => contour.map((point, index) => {
        const start = toMesh(point.x, point.y);
        const end = contour[(index + 1) % contour.length];
        return { start, direction: toMesh(end.x, end.y).sub(start) };
    })).filter(span => span.direction.lengthSq() > 1e-12);
    const sectionCache = new Map<number, number[]>();
    function sections(y: number) {
        const key = Math.round(y * 100000);
        const cached = sectionCache.get(key);
        if (cached) return cached;
        const probe = y + 1e-7;
        const intersections = spans.flatMap(({ start, direction }) => {
            const endY = start.y + direction.y;
            if ((start.y <= probe && endY > probe) || (start.y > probe && endY <= probe)) {
                return [start.x + (probe - start.y) / direction.y * direction.x];
            }
            return [];
        }).sort((first, second) => first - second);
        sectionCache.set(key, intersections);
        return intersections;
    }
    const profiles = vertices.map(({ x, y }) => {
        const intersections = sections(y);
        let left = x - .001;
        let right = x + .001;
        for (let index = 0; index + 1 < intersections.length; index += 2) {
            if (x >= intersections[index] - 1e-5 && x <= intersections[index + 1] + 1e-5) {
                left = intersections[index];
                right = intersections[index + 1];
                break;
            }
        }
        const radius = Math.max(.001, (right - left) / 2);
        const local = Math.max(-1, Math.min(1, (x - (left + right) / 2) / radius));
        const roundness = Math.sqrt(Math.max(0, 1 - local * local));
        const wholeLeft = intersections[0] ?? left;
        const wholeRight = intersections.at(-1) ?? right;
        const horizontal = Math.max(-1, Math.min(1, (x - (wholeLeft + wholeRight) / 2) / Math.max(.001, (wholeRight - wholeLeft) / 2)));
        const circumference = (Math.asin(horizontal) + Math.PI / 2) / (2 * Math.PI);
        return { roundness, local, radius, circumference };
    });

    const edgeNormals = profiles.map((profile, index) => {
        if (Math.abs(profile.local) < .9999) return;
        const vertex = vertices[index];
        let bestDistance = Infinity;
        let normalX = Math.sign(profile.local);
        let normalY = 0;
        for (const { start, direction } of spans) {
            const offsetX = vertex.x - start.x;
            const offsetY = vertex.y - start.y;
            const projected = Math.max(0, Math.min(1, (offsetX * direction.x + offsetY * direction.y) / direction.lengthSq()));
            const distance = Math.hypot(offsetX - projected * direction.x, offsetY - projected * direction.y);
            if (distance < bestDistance) {
                bestDistance = distance;
                const length = direction.length();
                normalX = -direction.y / length;
                normalY = direction.x / length;
                if (normalX * profile.local < 0) { normalX *= -1; normalY *= -1; }
            }
        }
        return [normalX, normalY] as const;
    });

    const geometry = new BufferGeometry();
    geometry.setIndex(triangles);
    const positions = new Float32BufferAttribute(vertices.flatMap(vertex => [vertex.x, vertex.y, 0]), 3);
    geometry.setAttribute('position', positions);
    geometry.setAttribute('uv', new Float32BufferAttribute(vertices.flatMap(vertex => {
        const horizontal = (vertex.x * 160 + 260) / 520;
        return [back ? 1 - horizontal : horizontal, (vertex.y * 160 + 260) / 520];
    }), 2));
    geometry.setAttribute('flatUv', geometry.getAttribute('uv'));
    const [, fullTop, , fullHeight] = PRODUCTS[product].full;
    geometry.setAttribute('wrapUv', new Float32BufferAttribute(vertices.flatMap((vertex, index) => [
        back ? 1 - profiles[index].circumference : profiles[index].circumference,
        1 - (260 - vertex.y * 160 - fullTop) / fullHeight,
    ]), 2));

    function pose(bend: number, sway = 0) {
        vertices.forEach(({ x, y }, index) => {
            const profile = profiles[index];
            const relaxed = Math.max(0, Math.min(1.3, (1.15 - y) / 2.4));
            const chest = Math.exp(-Math.pow(x / .72, 4));
            let volume = (.24 + chest * .155) * (1 - .1 * relaxed);
            if (product === 'hoodie') volume += .075;
            if (product === 'pants') volume = Math.min(.5, profile.radius * .91) * (1.04 - .12 * relaxed);
            if (product === 'tote') volume = Math.min(.26, profile.radius * .5);
            const fold = Math.sin(x * 17 + y * 2.3) * (.006 + relaxed * .011)
                + Math.sin(x * 7 - y * 5.2) * .008;
            const surface = (back ? -1 : 1) * profile.roundness * (volume + fold);
            positions.setXYZ(index, x + .14 * relaxed * sway, y - .025 * relaxed * Math.abs(bend),
                surface + relaxed * bend * (.3 + x * .17) + sway * .09 * relaxed * Math.sin(x * 6 + y));
        });
        positions.needsUpdate = true;
        geometry.computeVertexNormals();
        const normals = geometry.getAttribute('normal');
        edgeNormals.forEach((normal, index) => {
            if (normal) normals.setXYZ(index, normal[0], normal[1], 0);
        });
        normals.needsUpdate = true;
    }

    pose(0, 0);
    const rest = new Float32Array(positions.array);
    const cageRest = rest.slice(0, cageCount * 3);
    const physics = {
        rest: cageRest,
        triangles: cageTriangles,
        facing: back ? -1 : 1,
        update(simulated: Float32Array) {
            skinWeights.forEach((weights, index) => {
                let offsetX = 0;
                let offsetY = 0;
                let offsetZ = 0;
                for (const [vertex, weight] of weights) {
                    const offset = vertex * 3;
                    offsetX += (simulated[offset] - cageRest[offset]) * weight;
                    offsetY += (simulated[offset + 1] - cageRest[offset + 1]) * weight;
                    offsetZ += (simulated[offset + 2] - cageRest[offset + 2]) * weight;
                }
                positions.setXYZ(index, rest[index * 3] + offsetX, rest[index * 3 + 1] + offsetY, rest[index * 3 + 2] + offsetZ);
            });
            positions.needsUpdate = true;
            geometry.computeVertexNormals();
            geometry.computeBoundingSphere();
        },
    };
    return { geometry, pose, physics };
}

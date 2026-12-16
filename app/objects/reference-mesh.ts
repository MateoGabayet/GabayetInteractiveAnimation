import { BufferGeometry, Float32BufferAttribute } from 'three';
import shirt from '../../public/models/shirt.json';
import hoodie from '../../public/models/hoodie.json';
import pants from '../../public/models/pants.json';
import { PRODUCTS } from './design';
import type { Product } from './design';

type Reference = {
    positions: number[]; indices: number[]; cagePositions: number[]; cageIndices: number[];
    bindings: number[]; weights: number[];
};
const MODELS: Partial<Record<Product, Reference>> = { shirt, hoodie, pants };

export function makeReferenceMesh(product: Product, back: boolean) {
    const source = MODELS[product];
    if (!source) return;
    const rest = new Float32Array(source.positions);
    const cageRest = new Float32Array(source.cagePositions);
    const minimum = [Infinity, Infinity, Infinity];
    const maximum = [-Infinity, -Infinity, -Infinity];
    for (let offset = 0; offset < rest.length; offset++) {
        const axis = offset % 3;
        minimum[axis] = Math.min(minimum[axis], rest[offset]);
        maximum[axis] = Math.max(maximum[axis], rest[offset]);
    }
    function faceIndices(indices: number[], positions: ArrayLike<number>) {
        const filtered: number[] = [];
        for (let offset = 0; offset < indices.length; offset += 3) {
            const depth = positions[indices[offset] * 3 + 2] + positions[indices[offset + 1] * 3 + 2] + positions[indices[offset + 2] * 3 + 2];
            if ((depth < 0) === back) filtered.push(...indices.slice(offset, offset + 3));
        }
        return filtered;
    }
    const geometry = new BufferGeometry();
    const renderIndices = faceIndices(source.indices, rest);
    const vertexMap = Array.from({ length: rest.length / 3 }, (_, index) => index);
    const renderPositions = [...rest];
    const [left, top, width, height] = PRODUCTS[product].full;
    const flat: number[] = [];
    const wrap: number[] = [];
    for (let offset = 0; offset < rest.length; offset += 3) {
        const horizontal = (rest[offset] - minimum[0]) / (maximum[0] - minimum[0]);
        const vertical = (rest[offset + 1] - minimum[1]) / (maximum[1] - minimum[1]);
        flat.push((left + (back ? 1 - horizontal : horizontal) * width) / 520,
            1 - (top + (1 - vertical) * height) / 520);
        const normalizedX = (horizontal - .5) * 2;
        const normalizedZ = rest[offset + 2] / Math.max(.001, (maximum[2] - minimum[2]) / 2);
        const circumference = (Math.atan2(normalizedX, normalizedZ) + Math.PI / 2) / (2 * Math.PI);
        wrap.push((circumference + 1) % 1, vertical);
    }
    const seamCopies = new Map<number, number>();
    for (let triangle = 0; triangle < renderIndices.length; triangle += 3) {
        const corners = renderIndices.slice(triangle, triangle + 3);
        const coordinates = corners.map(vertex => wrap[vertex * 2]);
        if (Math.max(...coordinates) - Math.min(...coordinates) <= .5) continue;
        corners.forEach((vertex, corner) => {
            if (wrap[vertex * 2] >= .5) return;
            let duplicate = seamCopies.get(vertex);
            if (duplicate === undefined) {
                duplicate = vertexMap.length;
                vertexMap.push(vertex);
                renderPositions.push(rest[vertex * 3], rest[vertex * 3 + 1], rest[vertex * 3 + 2]);
                flat.push(flat[vertex * 2], flat[vertex * 2 + 1]);
                wrap.push(wrap[vertex * 2] + 1, wrap[vertex * 2 + 1]);
                seamCopies.set(vertex, duplicate);
            }
            renderIndices[triangle + corner] = duplicate;
        });
    }
    geometry.setAttribute('position', new Float32BufferAttribute(renderPositions, 3));
    geometry.setIndex(renderIndices);
    geometry.setAttribute('flatUv', new Float32BufferAttribute(flat, 2));
    geometry.setAttribute('wrapUv', new Float32BufferAttribute(wrap, 2));
    geometry.setAttribute('uv', geometry.getAttribute('flatUv'));
    geometry.computeVertexNormals();
    const particles = new Float32Array(cageRest.length);
    const physics = {
        rest: cageRest, triangles: faceIndices(source.cageIndices, cageRest),
        facing: back ? -1 : 1, weldAll: true,
        pinned: new Uint8Array(cageRest.length / 3),
        update(simulated: Float32Array) {
            particles.set(simulated);
            const positions = geometry.getAttribute('position');
            for (let renderVertex = 0; renderVertex < vertexMap.length; renderVertex++) {
                const vertex = vertexMap[renderVertex];
                const deformation = [0, 0, 0];
                for (let neighbor = 0; neighbor < 4; neighbor++) {
                    const binding = vertex * 4 + neighbor;
                    const particle = source.bindings[binding] * 3;
                    const weight = source.weights[binding];
                    for (let axis = 0; axis < 3; axis++) deformation[axis] += (particles[particle + axis] - cageRest[particle + axis]) * weight;
                }
                const length = Math.hypot(...deformation);
                const influence = length > .055 ? .055 / length : 1;
                positions.setXYZ(renderVertex, rest[vertex * 3] + deformation[0] * influence,
                    rest[vertex * 3 + 1] + deformation[1] * influence, rest[vertex * 3 + 2] + deformation[2] * influence);
            }
            positions.needsUpdate = true;
            geometry.computeVertexNormals();
            geometry.computeBoundingSphere();
        },
    };
    for (let offset = 0; offset < cageRest.length; offset += 3) {
        const horizontal = Math.abs(cageRest[offset]);
        const vertical = cageRest[offset + 1];
        const pin = product === 'pants' ? vertical > maximum[1] - .12
            : product === 'hoodie' ? (horizontal < .35 && vertical > .3 && vertical < .65)
                || (horizontal > .42 && horizontal < .7 && vertical > .22 && vertical < .55)
            : (horizontal > .4 && horizontal < .63 && vertical > .85)
                || (horizontal < .25 && vertical > .9);
        physics.pinned[offset / 3] = Number(pin);
    }
    return { geometry, physics, pose: () => {} };
}

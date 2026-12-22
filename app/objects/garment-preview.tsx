'use client';

import { useEffect, useRef, useState } from 'react';
import {
    ACESFilmicToneMapping, AmbientLight, Box3, CanvasTexture, CylinderGeometry, DirectionalLight, Group, LatheGeometry,
    Mesh, MeshStandardMaterial, PerspectiveCamera, PMREMGenerator, Raycaster, RepeatWrapping,
    Scene, SRGBColorSpace, TorusGeometry, Vector2, WebGLRenderer, DoubleSide, ClampToEdgeWrapping,
    LinearFilter, LinearMipmapLinearFilter, NoToneMapping,
} from 'three';
import type { BufferGeometry } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { loadStencil } from '../../lib/assets';
import { PRINTFUL_1414_COMPOSITION } from '../../lib/printful-1414-mapping';
import { COLORS, getArea, getCoverage, getWrapLayers, PRODUCTS } from './design';
import type { Draft, Layer, Side } from './design';
import { drawLayers, layerBox } from './render';
import { rectDropPoint, surfaceCoordinates, validDropPoint } from './stencil-drop';
import type { GarmentDropResolver } from './stencil-drop';
import { makeClothMesh } from './cloth-mesh';
import { RESTING_FABRIC, stepFabric } from './fabric-response';
import { createBodyCloth } from './body-cloth';
import type { ClothSurface } from './body-cloth';
import { makeReferenceMesh } from './reference-mesh';
import { adaptivePixelRatio, portraitGarmentZoom } from './render-quality';
import { ghostBody } from './ghost-body';
import styles from './studio.module.css';

const SIDES = ['front', 'back'] as const;
const clampPosition = (value: number) => Math.round(Math.max(0, Math.min(100, value)));
type Props = {
    draft: Draft; selected?: string;
    onSelect: (id: string | undefined) => void;
    onChange: (id: string, changes: Partial<Layer>) => void;
    onEditStart?: (pointerType: string) => void;
    onEditEnd?: () => void;
    onSide: (side: Side) => void;
    compact?: boolean;
    allowTouchOrbit?: boolean;
    onSnapshot?: (dataUrl: string) => void;
    onSnapshotError?: () => void;
    dynamicCloth?: boolean;
    dropResolver?: { current: GarmentDropResolver | null };
};
type Surface = {
    side: Side; mesh: Mesh<BufferGeometry, MeshStandardMaterial>;
    texture: CanvasTexture; pose: (bend: number, sway: number) => void;
    physics?: ClothSurface;
};

function makeWeave() {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 128;
    const context = canvas.getContext('2d')!;
    const pixels = context.createImageData(128, 128);
    for (let index = 0; index < 128 * 128; index++) {
        const column = index % 128;
        const row = Math.floor(index / 128);
        const brightness = 128 + Math.sin(column * Math.PI / 4) * 30 + Math.cos(row * Math.PI / 4) * 22;
        pixels.data.set([brightness, brightness, brightness, 255], index * 4);
    }
    context.putImageData(pixels, 0, 0);
    const texture = new CanvasTexture(canvas);
    texture.wrapS = texture.wrapT = RepeatWrapping;
    texture.repeat.set(55, 55);
    return texture;
}

function drawTailoring(context: CanvasRenderingContext2D, draft: Draft, side: Side) {
    context.save();
    context.scale(2, 2);
    context.strokeStyle = '#756e6240';
    context.lineWidth = 1.8;
    const seams = new Path2D(PRODUCTS[draft.product].seams);
    if (side === 'front' || draft.product !== 'hoodie') context.stroke(seams);
    context.setLineDash([1.6, 2.1]);
    context.lineWidth = .7;
    context.strokeStyle = '#fff9e699';
    if (side === 'front' || draft.product !== 'hoodie') context.stroke(seams);
    context.setLineDash([]);
    if (draft.product === 'shirt') {
        context.strokeStyle = '#524b3938';
        context.lineWidth = 8;
        context.stroke(new Path2D('M191 68Q260 126 329 68'));
        context.lineWidth = .7;
        context.strokeStyle = '#fff9e677';
        for (let offset = 1; offset < 7; offset += 1.4) {
            context.stroke(new Path2D(`M${191 + offset} ${68 + offset}Q260 ${126 + offset} ${329 - offset} ${68 + offset}`));
        }
    }
    if (draft.product === 'hoodie' && side === 'front') {
        context.fillStyle = '#33291d55';
        context.fill(new Path2D('M188 113Q202 50 260 43Q318 50 332 113Q260 141 188 113'));
        context.strokeStyle = '#eee6d7';
        context.lineWidth = 3;
        context.stroke(new Path2D('M238 133Q233 169 236 206 M282 133Q289 163 285 198'));
    }
    if (draft.product === 'pants' && side === 'front') {
        context.strokeStyle = '#eee6d7';
        context.lineWidth = 3;
        context.stroke(new Path2D('M252 85Q238 98 248 132 M267 85Q278 100 265 139'));
    }
    context.restore();
}

export default function GarmentPreview(props: Props) {
    const { draft, compact = false } = props;
    const allowTouchOrbit = props.allowTouchOrbit ?? false;
    const dynamicCloth = props.dynamicCloth ?? false;
    const latest = useRef(props);
    latest.current = props;
    const container = useRef<HTMLDivElement>(null);
    const controller = useRef<{
        surfaces: Surface[]; images: Map<string, HTMLImageElement>; ceramic: MeshStandardMaterial;
        lookAtSide: (side: Side) => void;
        setEditing: (editing: boolean) => void;
        invalidate: () => void;
        rotateQuarter: (direction: number) => void;
        setInteractionQuality: (active: boolean) => void;
        snapshot: () => string;
        artworkCanvas: HTMLCanvasElement;
        scratchCanvas: HTMLCanvasElement;
        mobile: boolean;
    }>(null);
    const editMode = useRef(!compact);
    const [editing, setEditing] = useState(!compact);
    const [touchViewer, setTouchViewer] = useState(false);
    const [failure, setFailure] = useState('');
    const [artworkError, setArtworkError] = useState(false);

    useEffect(() => {
        const host = container.current;
        if (!host) return;
        setFailure('');
        const smallScreen = window.matchMedia('(pointer: coarse)').matches && !window.matchMedia('(any-pointer: fine)').matches;
        const portraitScreen = window.matchMedia('(max-width: 560px) and (orientation: portrait)').matches;
        setTouchViewer(smallScreen);
        let renderer: WebGLRenderer;
        try {
            renderer = new WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'high-performance' });
        } catch {
            setFailure('3D needs WebGL. Return to 2D to keep editing.');
            props.onSnapshotError?.();
            return;
        }
        const deviceMemory = Number((navigator as Navigator & { deviceMemory?: number }).deviceMemory);
        const memory = Number.isFinite(deviceMemory) ? deviceMemory : undefined;
        const hardware = navigator.hardwareConcurrency;
        const desktopPixelRatio = Math.min(window.devicePixelRatio, 1.75);
        const restPixelRatio = smallScreen
            ? adaptivePixelRatio(window.devicePixelRatio, memory, hardware, false)
            : desktopPixelRatio;
        const interactionPixelRatio = smallScreen
            ? adaptivePixelRatio(window.devicePixelRatio, memory, hardware, true)
            : desktopPixelRatio;
        renderer.setPixelRatio(restPixelRatio);
        renderer.outputColorSpace = SRGBColorSpace;
        // Preserve the approved desktop photographic lighting; neutral mobile lighting is independent.
        renderer.toneMapping = smallScreen ? NoToneMapping : ACESFilmicToneMapping;
        renderer.toneMappingExposure = smallScreen ? 1 : .9;
        const element = renderer.domElement;
        element.setAttribute('aria-label', `Interactive 3D ${PRODUCTS[draft.product].label} model`);
        element.setAttribute('role', 'img');
        host.appendChild(element);
        const scene = new Scene();
        // Avoid costly HDR environment generation on touch devices; direct lighting remains.
        const environment = smallScreen ? null : new PMREMGenerator(renderer);
        const room = environment ? new RoomEnvironment() : null;
        const illumination = environment && room ? environment.fromScene(room, .04) : null;
        if (illumination) scene.environment = illumination.texture;
        room?.dispose();
        const camera = new PerspectiveCamera(33, 1, .1, 25);
        camera.position.set(0, .2, draft.product === 'hoodie' ? 8.5 : 6.1);
        const orbit = new OrbitControls(camera, element);
        orbit.enablePan = false;
        orbit.enabled = !smallScreen || allowTouchOrbit;
        orbit.enableDamping = false;
        orbit.enableZoom = !smallScreen;
        orbit.rotateSpeed = smallScreen ? .65 : 1;
        // Fixed-angle controls on touch devices; never allow artwork gestures to orbit.
        let frame = 0;
        const invalidate = () => {
            if (!smallScreen || dynamicCloth || frame) return;
            frame = requestAnimationFrame(() => { frame = 0; renderer.render(scene, camera); });
        };
        const setInteractionQuality = (active: boolean) => {
            if (!smallScreen) return;
            const ratio = active ? interactionPixelRatio : restPixelRatio;
            if (renderer.getPixelRatio() === ratio) return;
            renderer.setPixelRatio(ratio);
            if (host.clientWidth && host.clientHeight) renderer.setSize(host.clientWidth, host.clientHeight, false);
            invalidate();
        };
        const beginOrbit = () => setInteractionQuality(true);
        const endOrbit = () => setInteractionQuality(false);
        orbit.addEventListener('start', beginOrbit);
        orbit.addEventListener('end', endOrbit);
        orbit.addEventListener('change', invalidate);
        orbit.minDistance = 3.8;
        orbit.maxDistance = 12;
        orbit.minPolarAngle = Math.PI * .15;
        orbit.maxPolarAngle = Math.PI * .8;
        if (portraitScreen) orbit.target.y = -.06;
        orbit.update();
        scene.add(new AmbientLight(smallScreen ? '#ffffff' : '#fff5e4', smallScreen ? .7 : .55));
        const key = new DirectionalLight(smallScreen ? '#ffffff' : '#fff1dc', smallScreen ? 1.8 : 2);
        key.position.set(-2.2, 4.5, 4);
        const fill = new DirectionalLight(smallScreen ? '#ffffff' : '#d6e4ff', smallScreen ? .6 : .8);
        fill.position.set(3, .4, -4);
        scene.add(key, fill);
        const model = new Group();
        scene.add(model);
        const weave = makeWeave();
        const rigid = draft.product === 'mug';
        const extras: Mesh[] = [];
        const ceramic = new MeshStandardMaterial({ color: draft.colors.mug ?? COLORS[0], roughness: .18, metalness: .02 });
        if (rigid) {
            const profile = [[.05, -.99], [.78, -.99], [.85, -.94], [.87, -.86], [.87, 1],
                [.85, 1.03], [.8, 1.03], [.78, .98], [.78, -.8], [.05, -.8]].map(([radius, height]) => new Vector2(radius, height));
            const body = new Mesh(new LatheGeometry(profile, 96), ceramic);
            const handle = new Mesh(new TorusGeometry(.48, .115, 20, 72, Math.PI * 1.6), ceramic);
            handle.position.set(.99, .05, 0);
            handle.rotation.z = -Math.PI * .8;
            model.add(body, handle);
            extras.push(body, handle);
        }
        const surfaces: Surface[] = SIDES.map(side => {
            const surface = document.createElement('canvas');
            surface.width = surface.height = smallScreen ? 640 : 1400;
            const context = surface.getContext('2d')!;
            context.fillStyle = COLORS[0];
            context.fillRect(0, 0, surface.width, surface.height);
            const texture = new CanvasTexture(surface);
            texture.colorSpace = SRGBColorSpace;
            texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
            texture.minFilter = LinearMipmapLinearFilter;
            texture.magFilter = LinearFilter;
            texture.generateMipmaps = true;
            const material = new MeshStandardMaterial({
                map: texture, roughness: rigid ? .2 : .92,
                bumpMap: rigid || smallScreen ? null : weave, bumpScale: rigid || smallScreen ? 0 : .008,
                envMapIntensity: rigid ? .8 : .35,
                side: DoubleSide,
            });
            let geometry: BufferGeometry;
            let pose: Surface['pose'] = () => {};
            let physics: ClothSurface | undefined;
            if (draft.product === 'mug') {
                geometry = new CylinderGeometry(.872, .872, 1.98, 64, 8, true, side === 'front' ? -Math.PI / 2 : Math.PI / 2, Math.PI);
                const coordinates = geometry.getAttribute('uv');
                const wrapCoordinates = coordinates.clone();
                for (let index = 0; index < coordinates.count; index++) {
                    wrapCoordinates.setXY(index, coordinates.getX(index) / 2 + (side === 'back' ? .5 : 0), coordinates.getY(index));
                    coordinates.setXY(index, (66 + coordinates.getX(index) * 299) / 520,
                        (131 + coordinates.getY(index) * 246) / 520);
                }
                geometry.setAttribute('flatUv', coordinates);
                geometry.setAttribute('wrapUv', wrapCoordinates);
            } else {
                const cloth = makeReferenceMesh(draft.product, side === 'back') ?? makeClothMesh(draft.product, side === 'back');
                geometry = cloth.geometry;
                pose = cloth.pose;
                physics = cloth.physics;
            }
            const mesh = new Mesh(geometry, material);
            geometry.computeVertexNormals();
            model.add(mesh);
            return { side, mesh, texture, pose, physics };
        });
        const colliders = ghostBody(draft.product);
        if (draft.product === 'hoodie') {
            const torso = colliders.filter(collider => collider.kind === 'ellipsoid'
                || (collider.kind === 'capsule' && collider.start[0] === 0));
            colliders.splice(0, colliders.length, ...torso);
            for (const sign of [-1, 1]) colliders.push({
                kind: 'capsule', start: [sign * .5, .36, 0], end: [sign * 2.1, .32, 0], radius: .14,
            });
        }
        const bodyCloth = dynamicCloth && ['shirt', 'hoodie', 'pants'].includes(draft.product)
            ? createBodyCloth(draft.product, surfaces.map(surface => surface.physics!), colliders) : undefined;

        function turn(angle: number) {
            const distance = Math.hypot(camera.position.x, camera.position.z);
            camera.position.x = Math.sin(angle) * distance;
            camera.position.z = Math.cos(angle) * distance;
            orbit.update();
            invalidate();
        }
        const images = new Map<string, HTMLImageElement>();
        const artworkCanvas = document.createElement('canvas');
        const scratchCanvas = document.createElement('canvas');
        controller.current = {
            surfaces, images, ceramic,
            lookAtSide: side => turn(side === 'back' ? Math.PI : 0),
            setEditing: () => { orbit.enabled = !smallScreen || allowTouchOrbit; },
            snapshot: () => element.toDataURL('image/png'),
            invalidate, mobile: smallScreen,
            setInteractionQuality,
            artworkCanvas, scratchCanvas,
            rotateQuarter: direction => turn(Math.atan2(camera.position.x, camera.position.z) + direction * Math.PI / 2),
        };
        turn(latest.current.draft.side === 'back' ? Math.PI : 0);
        const raycaster = new Raycaster();
        let dragging: { pointer: number; id: string; side: Side; offsetX: number; offsetY: number } | undefined;
        let lastMove = 0;
        let pendingMove: Partial<Layer> | undefined;
        function hitSurface(event: Pick<PointerEvent, 'clientX' | 'clientY'>) {
            const rect = element.getBoundingClientRect();
            if (!rectDropPoint(event.clientX, event.clientY, rect, latest.current.draft.side)) return;
            camera.updateMatrixWorld();
            model.updateMatrixWorld(true);
            raycaster.setFromCamera(new Vector2(
                (event.clientX - rect.left) / rect.width * 2 - 1,
                -(event.clientY - rect.top) / rect.height * 2 + 1,
            ), camera);
            const hit = raycaster.intersectObjects(surfaces.map(surface => surface.mesh))[0];
            if (!hit?.uv) return;
            const surface = surfaces.find(candidate => candidate.mesh === hit.object)!;
            const state = latest.current.draft;
            const area = getArea(state, state.product, surface.side);
            const wrapped = getCoverage(state, state.product, surface.side) === 'all-over';
            return {
                side: surface.side, area, wrapped,
                ...surfaceCoordinates(hit.uv.x, hit.uv.y, area, wrapped),
            };
        }
        const resolver = props.dropResolver;
        const resolveDrop: GarmentDropResolver = (clientX, clientY) => {
            const hit = hitSurface({ clientX, clientY });
            return hit ? validDropPoint({ side: hit.side, x: hit.x, y: hit.y }) : undefined;
        };
        if (resolver) resolver.current = resolveDrop;
        function start(event: PointerEvent) {
            if (!editMode.current || !event.isPrimary || event.button !== 0) return;
            // Touch editing must never orbit. Desktop retains its original mouse orbit on misses.
            if (smallScreen) event.stopImmediatePropagation();
            const hit = hitSurface(event);
            if (!hit || hit.x < 0 || hit.x > 100 || hit.y < 0 || hit.y > 100) return;
            const state = latest.current;
            const layers = hit.wrapped ? getWrapLayers(state.draft, state.draft.product)
                : state.draft.designs[`${state.draft.product}:${hit.side}`] ?? [];
            const picked = [...layers].reverse().find(layer => {
                const image = images.get(layer.asset);
                if (!image) return false;
                const shirtWrap = hit.wrapped && state.draft.product === 'shirt';
                const width = shirtWrap ? PRINTFUL_1414_COMPOSITION.width : hit.area[2] * (hit.wrapped ? 2 : 1);
                const height = shirtWrap ? PRINTFUL_1414_COMPOSITION.height : hit.area[3];
                const box = layerBox(layer, image, width, height);
                let offsetX = hit.x * width / 100 - box.centerX;
                if (hit.wrapped) offsetX -= Math.round(offsetX / width) * width;
                const offsetY = hit.y * height / 100 - box.centerY;
                return Math.abs(offsetX * Math.cos(box.angle) + offsetY * Math.sin(box.angle)) <= box.width / 2
                    && Math.abs(-offsetX * Math.sin(box.angle) + offsetY * Math.cos(box.angle)) <= box.height / 2;
            });
            if (!picked) return;
            orbit.enabled = false;
            setInteractionQuality(true);
            event.stopImmediatePropagation();
            element.setPointerCapture(event.pointerId);
            if (!hit.wrapped && state.draft.side !== hit.side) state.onSide(hit.side);
            state.onSelect(picked.id);
            state.onEditStart?.(event.pointerType);
            pendingMove = undefined; lastMove = 0;
            dragging = { pointer: event.pointerId, id: picked.id, side: hit.side, offsetX: hit.x - picked.x, offsetY: hit.y - picked.y };
        }
        function move(event: PointerEvent) {
            if (!dragging || event.pointerId !== dragging.pointer) return;
            event.stopImmediatePropagation();
            const hit = hitSurface(event);
            if (!hit || (!hit.wrapped && hit.side !== dragging.side)) return;
            const horizontal = hit.x - dragging.offsetX;
            pendingMove = { x: hit.wrapped ? Math.round((horizontal % 100 + 100) % 100) : clampPosition(horizontal), y: clampPosition(hit.y - dragging.offsetY) };
            const now = performance.now();
            if (!smallScreen || now - lastMove >= 45) {
                latest.current.onChange(dragging.id, pendingMove);
                pendingMove = undefined; lastMove = now;
            }
        }
        function finish(event: PointerEvent) {
            if (event.pointerId !== dragging?.pointer) return;
            if (event.type === 'pointerup' && pendingMove) latest.current.onChange(dragging.id, pendingMove);
            pendingMove = undefined;
            dragging = undefined;
            latest.current.onEditEnd?.();
            orbit.enabled = !smallScreen || allowTouchOrbit;
            setInteractionQuality(false);
            if (element.hasPointerCapture(event.pointerId)) element.releasePointerCapture(event.pointerId);
        }
        element.addEventListener('pointerdown', start, true);
        element.addEventListener('pointermove', move, true);
        element.addEventListener('pointerup', finish, true);
        element.addEventListener('pointercancel', finish, true);
        element.addEventListener('lostpointercapture', finish);
        const contextLost = () => setFailure('The 3D connection was interrupted. Return to 2D and reopen 3D.');
        element.addEventListener('webglcontextlost', contextLost);
        const garmentBounds = new Box3();
        const resize = () => {
            if (!host.clientWidth || !host.clientHeight) return;
            camera.aspect = host.clientWidth / host.clientHeight;
            // Fit the actual garment bounds after the panel changes the viewport height.
            if (!compact && portraitScreen) {
                model.updateMatrixWorld(true);
                garmentBounds.setFromObject(model);
                camera.zoom = portraitGarmentZoom(
                    garmentBounds.max.x - garmentBounds.min.x,
                    garmentBounds.max.y - garmentBounds.min.y,
                    camera.aspect,
                    camera.position.distanceTo(orbit.target),
                );
            } else camera.zoom = 1;
            camera.updateProjectionMatrix();
            renderer.setSize(host.clientWidth, host.clientHeight, false);
            invalidate();
        };
        const observer = new ResizeObserver(resize);
        observer.observe(host);
        resize();
        let fabric = { ...RESTING_FABRIC };
        let last = 0;
        let lastAzimuth = orbit.getAzimuthalAngle();
        let lastPolar = orbit.getPolarAngle();
        let wasMoving = false;
        let accumulated = 0;
        if (!smallScreen || dynamicCloth) renderer.setAnimationLoop(time => {
            const delta = last ? Math.max(.001, Math.min((time - last) / 1000, .05)) : .016;
            const azimuth = orbit.getAzimuthalAngle();
            const polar = orbit.getPolarAngle();
            const rotation = azimuth - lastAzimuth;
            const horizontal = Math.atan2(Math.sin(rotation), Math.cos(rotation)) / delta;
            if (dynamicCloth && bodyCloth) {
                accumulated += delta;
                let advanced = false;
                while (accumulated >= 1 / 60) {
                    bodyCloth.step(1 / 60, horizontal, (polar - lastPolar) / delta);
                    accumulated -= 1 / 60;
                    advanced = true;
                }
                if (advanced) bodyCloth.render();
            } else if (dynamicCloth && !rigid) {
                fabric = stepFabric(fabric, horizontal, (polar - lastPolar) / delta, delta);
                const motion = Math.abs(fabric.bendVelocity) + Math.abs(fabric.swayVelocity) + Math.abs(fabric.bend) + Math.abs(fabric.sway);
                if (motion > .0001 || wasMoving) surfaces.forEach(surface => surface.pose(fabric.bend, fabric.sway));
                wasMoving = motion > .0001;
            }
            lastAzimuth = azimuth;
            lastPolar = polar;
            last = time;
            renderer.render(scene, camera);
        });
        invalidate();
        return () => {
            if (dragging) latest.current.onEditEnd?.();
            if (resolver?.current === resolveDrop) resolver.current = null;
            controller.current = null;
            observer.disconnect();
            renderer.setAnimationLoop(null);
            if (frame) cancelAnimationFrame(frame);
            orbit.removeEventListener('change', invalidate);
            element.removeEventListener('pointerdown', start, true);
            element.removeEventListener('pointermove', move, true);
            element.removeEventListener('pointerup', finish, true);
            element.removeEventListener('pointercancel', finish, true);
            element.removeEventListener('lostpointercapture', finish);
            element.removeEventListener('webglcontextlost', contextLost);
            orbit.dispose();
            orbit.removeEventListener('start', beginOrbit);
            orbit.removeEventListener('end', endOrbit);
            surfaces.forEach(({ mesh, texture }) => {
                mesh.geometry.dispose();
                mesh.material.dispose();
                texture.dispose();
            });
            extras.forEach(mesh => mesh.geometry.dispose());
            ceramic.dispose();
            weave.dispose();
            illumination?.dispose();
            environment?.dispose();
            renderer.dispose();
            renderer.forceContextLoss();
            element.remove();
        };
    }, [draft.product]);

    useEffect(() => {
        controller.current?.lookAtSide(draft.side);
    }, [draft.side, draft.product]);

    useEffect(() => {
        const viewer = controller.current;
        if (!viewer) return;
        let current = true;
        viewer.ceramic.color.set(draft.colors.mug ?? COLORS[0]);
        // The reference mesh has cylindrical wrap UVs, not Printful panel UVs.
        // Feed it a complete continuous composition. Manufacturing exports
        // remain independent until actual cut-and-sew UV islands are available.
        const wrap = getCoverage(draft, draft.product, draft.side) === 'all-over';
        const wrapLayers = wrap ? getWrapLayers(draft, draft.product) : [];
        const allLayers = wrap ? wrapLayers : SIDES.flatMap(side => draft.designs[`${draft.product}:${side}`] ?? []);
        const ids = [...new Set(allLayers.map(layer => layer.asset))];
        void Promise.allSettled(ids.map(loadStencil)).then(results => {
            if (!current) return;
            results.forEach((result, index) => {
                if (result.status === 'fulfilled') viewer.images.set(ids[index], result.value);
            });
            const artwork = viewer.artworkCanvas;
            const scratch = viewer.scratchCanvas;
            // Keep GPU artwork dimensions stable throughout a drag. Only framebuffer quality
            // adapts to interaction; resizing an uploaded texture causes artifacts on some mobile GPUs.
            const textureResolution = 1400;
            if (wrap) {
                const area = getArea(draft, draft.product, draft.side);
                const ratio = draft.product === 'shirt'
                    ? PRINTFUL_1414_COMPOSITION.width / PRINTFUL_1414_COMPOSITION.height
                    : area[2] * 2 / area[3];
                const wrapWidth = 2048;
                const wrapHeight = Math.round(wrapWidth / ratio);
                if (artwork.width !== wrapWidth) artwork.width = wrapWidth;
                if (artwork.height !== wrapHeight) artwork.height = wrapHeight;
                drawLayers(artwork, wrapLayers, viewer.images, scratch, undefined, true);
            }
            for (const surface of viewer.surfaces) {
                const geometry = surface.mesh.geometry;
                geometry.setAttribute('uv', geometry.getAttribute(wrap ? 'wrapUv' : 'flatUv'));
                const target = surface.texture.image as HTMLCanvasElement;
                const targetWidth = wrap ? artwork.width : textureResolution;
                const targetHeight = wrap ? artwork.height : textureResolution;
                const wrapS = wrap ? RepeatWrapping : ClampToEdgeWrapping;
                if (target.width !== targetWidth || target.height !== targetHeight) {
                    // A print-mode change needs new texture storage; never resize a live GPU texture.
                    const old = surface.texture;
                    target.width = targetWidth; target.height = targetHeight;
                    const replacement = new CanvasTexture(target);
                    replacement.colorSpace = old.colorSpace;
                    replacement.anisotropy = old.anisotropy;
                    replacement.minFilter = old.minFilter;
                    replacement.magFilter = old.magFilter;
                    replacement.generateMipmaps = old.generateMipmaps;
                    replacement.wrapS = wrapS;
                    surface.texture = replacement;
                    surface.mesh.material.map = replacement;
                    surface.mesh.material.needsUpdate = true;
                    old.dispose();
                } else {
                    surface.texture.wrapS = wrapS;
                }
                const context = target.getContext('2d')!;
                context.fillStyle = draft.colors[draft.product] ?? COLORS[0];
                context.fillRect(0, 0, target.width, target.height);
                if (wrap) {
                    context.drawImage(artwork, 0, 0);
                } else {
                    const [left, top, width, height] = getArea(draft, draft.product, surface.side);
                    const scale = target.width / 520;
                    const artworkWidth = Math.max(1, Math.round(width * scale));
                    const artworkHeight = Math.max(1, Math.round(height * scale));
                    if (artwork.width !== artworkWidth) artwork.width = artworkWidth;
                    if (artwork.height !== artworkHeight) artwork.height = artworkHeight;
                    drawLayers(artwork, draft.designs[`${draft.product}:${surface.side}`] ?? [], viewer.images, scratch, undefined, false);
                    if (draft.product === 'mug' || draft.product === 'tote') {
                        context.save();
                        context.scale(scale / 2, scale / 2);
                        drawTailoring(context, draft, surface.side);
                        context.restore();
                    }
                    context.drawImage(artwork, left * scale, top * scale, width * scale, height * scale);
                }
                surface.texture.needsUpdate = true;
            }
            viewer.invalidate();
            if (props.onSnapshot) {
                window.requestAnimationFrame(() => window.requestAnimationFrame(() => {
                    if (current) {
                        try { props.onSnapshot?.(viewer.snapshot()); }
                        catch { props.onSnapshotError?.(); }
                    }
                }));
            }
            setArtworkError(results.some(result => result.status === 'rejected'));
        }).catch(() => {
            if (current) {
                setArtworkError(true);
                props.onSnapshotError?.();
            }
        });
        return () => { current = false; };
    }, [draft]);

    return (
        <div className={styles.model}>
            <div ref={container} className={styles.modelViewport} hidden={!!failure} />
            {failure ? <p role="status">{failure}</p> : <>
                {!compact && touchViewer && <div className={styles.fixedAngleControls} role="group" aria-label="Garment viewing angle">
                    <button type="button" onClick={() => { controller.current?.lookAtSide('front'); if (draft.side !== 'front') props.onSide('front'); }}>Front</button>
                    <button type="button" onClick={() => controller.current?.rotateQuarter(-1)} aria-label="Turn garment left">↶</button>
                    <button type="button" onClick={() => controller.current?.rotateQuarter(1)} aria-label="Turn garment right">↷</button>
                    <button type="button" onClick={() => { controller.current?.lookAtSide('back'); if (draft.side !== 'back') props.onSide('back'); }}>Back</button>
                </div>}
                {!compact && !touchViewer && <div className={styles.orbitControls}>
                    <button type="button" className={styles.orbitButton} aria-label={editing ? 'Enable orbit-only rotation' : 'Return to artwork editing'}
                        title={editing ? 'Orbit: drag anywhere to rotate' : 'Edit: drag artwork to move it'}
                        aria-pressed={!editing} onClick={() => { editMode.current = !editMode.current; controller.current?.setEditing(editMode.current); setEditing(editMode.current); }}>
                        <svg viewBox="0 0 32 32" width="25" height="25" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <circle cx="16" cy="16" r="9" strokeDasharray="2 3" opacity=".65" />
                            <ellipse cx="16" cy="16" rx="14" ry="6" transform="rotate(-32 16 16)" />
                            <path d="M25 5l4 1-1 4M7 27l-4-1 1-4" />
                        </svg>
                    </button>
                    <span>{editing ? 'Drag to edit · orbit' : 'Orbit mode'}</span>
                </div>}
                {!compact && <p className={`${styles.note} ${styles.previewDisclaimer}`}>{draft.product === 'shirt'
                    ? 'Interactive artwork preview · Printful panel and seam accuracy remains unverified'
                    : 'Interactive garment preview · Fit and material remain illustrative'}</p>}
                {artworkError && <p role="status">Some stencils could not load in 3D.</p>}
                </>}
        </div>
    );
}

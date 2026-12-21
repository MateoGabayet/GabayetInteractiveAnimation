'use client';

import { useEffect, useReducer, useRef, useState } from 'react';
import type { CSSProperties, MouseEvent, PointerEvent } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { ASSET_IDS, colorStencil, loadStencil, STENCILS } from '../../lib/assets';
import { COLORS, DRAFT_KEY, EMPTY_DRAFT, INKS, MAX_LAYERS, MAX_WRAP_LAYERS, MAX_SCALE, MIN_AREA_SIZE, PRODUCTS, fitArea, getArea, getCoverage, getWrapLayers, historyReducer, withCoverage, newStudioDraft } from './design';
import { LOCAL_DESIGNS_KEY, MAX_LOCAL_DESIGNS, appendLocalDesign, readLocalDesigns } from './design';
import type { Area, Coverage, Draft, Layer, LocalDesign, Side } from './design';
import { drawLayers, exportArtwork, layerBox } from './render';
import { rectDropPoint } from './stencil-drop';
import { archiveSwipeDirection, moveLayerToLayer } from './studio-interaction';
import type { DropPoint, GarmentDropResolver } from './stencil-drop';
import styles from './studio.module.css';
import SavedDesignThumbnail from './saved-design-thumbnail';
import ManufacturingPreview from './manufacturing-preview';
import Checkout from './checkout';
import { createShareCard } from './share-card';
import { publicStudioUrl, shareCaption } from './share-card-layout';
import { AddToBagButton, BasketButton, useBasket } from './basket';

const PAGE_SIZE = 8;
const MOBILE_PAGE_SIZE = 4;
const SAVED_PAGE_SIZE = 8;
const EMPTY_LAYERS: Layer[] = [];
const COLOR_NAMES = ['Chalk', 'Ink', 'Stone'];
// Curated sRGB starting points, not a manufacturer-certified gamut or ink chart.
const INK_SWATCHES = [
    ['White', '#ffffff'], ['Chalk', '#f4efe5'], ['Sand', '#d7c6a5'], ['Stone', '#a8a394'], ['Graphite', '#5b5857'], ['Black', '#232323'],
    ['Rose', '#c66f81'], ['Red', '#bd363c'], ['Brick', '#a54c37'], ['Orange', '#d87836'], ['Ochre', '#c49b36'], ['Yellow', '#e4c64a'],
    ['Olive', '#797d45'], ['Sage', '#94ad89'], ['Green', '#378653'], ['Forest', '#235b47'], ['Teal', '#348c8a'], ['Turquoise', '#58b8b6'],
    ['Sky', '#82b1d2'], ['Blue', '#376fa9'], ['Cobalt', '#304d9b'], ['Navy', '#28384f'], ['Violet', '#78599e'], ['Plum', '#70415e'],
] as const;
const PRINT_CHOICES: Record<Coverage, { title: string; description: string }> = {
    standard: { title: 'Standard print', description: 'Small central print area' },
    oversized: { title: 'Large print', description: 'Adjustable print area' },
    'all-over': { title: 'All-over print', description: 'Design across the whole object' },
};
const clamp = (value: number) => Math.round(Math.max(0, Math.min(100, value)));
const randomItem = <Item,>(items: readonly Item[]) => items[Math.floor(Math.random() * items.length)];
const randomBetween = (min: number, max: number) => min + Math.floor(Math.random() * (max - min + 1));
const LAYOUT_POINTS = [[10, 12], [50, 9], [90, 14], [13, 48], [50, 51], [87, 55], [11, 86], [50, 91], [89, 87]];
const GarmentPreview = dynamic(() => import('./garment-preview'), { ssr: false, loading: () => <p>Loading 3D preview…</p> });
type MobilePanel = 'shapes' | 'colour' | 'layers' | 'product' | 'tools' | 'actions' | null;

function StencilTile({ asset, onAdd, disabled, onPointerDown, onPointerMove, onPointerUp, onPointerCancel }: {
    asset: typeof STENCILS[number];
    onAdd: (event: MouseEvent<HTMLButtonElement>) => void;
    disabled: boolean;
    onPointerDown?: (event: PointerEvent<HTMLButtonElement>) => void;
    onPointerMove?: (event: PointerEvent<HTMLButtonElement>) => void;
    onPointerUp?: (event: PointerEvent<HTMLButtonElement>) => void;
    onPointerCancel?: (event: PointerEvent<HTMLButtonElement>) => void;
}) {
    const canvas = useRef<HTMLCanvasElement>(null);
    const [failed, setFailed] = useState(false);

    useEffect(() => {
        let current = true;
        colorStencil(asset.id, '#252421').then(image => {
            const element = canvas.current;
            if (!current || !element) return;
            element.width = image.width;
            element.height = image.height;
            element.getContext('2d')?.drawImage(image, 0, 0);
        }).catch(() => { if (current) setFailed(true); });
        return () => { current = false; };
    }, [asset.id]);

    return (
        <button type="button" onClick={onAdd} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerCancel} onLostPointerCapture={onPointerCancel} disabled={disabled || failed} aria-label={`Add ${asset.name}`}>
            <canvas ref={canvas} aria-hidden="true" />
            <span>{failed ? 'Unavailable' : asset.name}</span>
        </button>
    );
}

export default function ObjectsStudio({ initialDraft, sourceNumber, previewOnly = true }: { initialDraft?: Draft; sourceNumber?: string; previewOnly?: boolean }) {
    const [history, dispatch] = useReducer(historyReducer, { past: [], present: initialDraft ?? newStudioDraft(), future: [] });
    const draft = history.present;
    const touchEdit = useRef<string | undefined>(undefined);
    const touchEditSequence = useRef(0);
    function beginTouchEdit(pointerType: string) {
        if (pointerType === 'touch' || pointerType === 'pen') touchEdit.current = `touch-gesture:${++touchEditSequence.current}`;
    }
    function endTouchEdit() { touchEdit.current = undefined; }
    function setDraft(update: Draft | ((previous: Draft) => Draft), group?: string) {
        const gesture = group ? touchEdit.current : undefined;
        dispatch({ type: 'edit', update, group: gesture ?? group, continuous: Boolean(gesture), time: Date.now() });
    }
    const [archive, setArchive] = useState(STENCILS);
    const [buttonStencil, setButtonStencil] = useState<string>();
    const [viewOverride, setViewOverride] = useState<{ key: string; show3D: boolean } | null>(null);
    const [selected, setSelected] = useState<string>();
    const [mobileLayersOpen, setMobileLayersOpen] = useState(false);
    const [mobilePanel, setMobilePanel] = useState<MobilePanel>(null);
    const [landscapeArchiveOpen, setLandscapeArchiveOpen] = useState(true);
    const [landscapeLayersOpen, setLandscapeLayersOpen] = useState(true);
    const [portraitArchiveOpen, setPortraitArchiveOpen] = useState(true);
    const [layersSectionOpen, setLayersSectionOpen] = useState(true);
    const [inksSectionOpen, setInksSectionOpen] = useState(true);
    const [sidebarRetracted, setSidebarRetracted] = useState(false);
    const [archiveOffset, setArchiveOffset] = useState(0);
    const [phoneLayout, setPhoneLayout] = useState(false);
    const [portraitPhone, setPortraitPhone] = useState(false);
    const pageSize = portraitPhone ? PAGE_SIZE : phoneLayout ? MOBILE_PAGE_SIZE : PAGE_SIZE;
    useEffect(() => {
        const media = window.matchMedia('(max-width: 560px)');
        const portraitMedia = window.matchMedia('(max-width: 560px) and (orientation: portrait)');
        const sync = () => {
            setPhoneLayout(media.matches);
            setPortraitPhone(portraitMedia.matches);
        };
        sync();
        media.addEventListener('change', sync);
        portraitMedia.addEventListener('change', sync);
        return () => {
            media.removeEventListener('change', sync);
            portraitMedia.removeEventListener('change', sync);
        };
    }, []);
    const [layerDragDisplay, setLayerDragDisplay] = useState<{ id: string; targetId: string } | null>(null);
    const layerDrag = useRef<{ pointer: number; id: string; startY: number; moved: boolean } | null>(null);
    const layerList = useRef<HTMLOListElement>(null);
    const suppressLayerClick = useRef(false);
    const archiveTiles = useRef<HTMLDivElement>(null);
    const [status, setStatus] = useState('');
    const [portraitColorLayerId, setPortraitColorLayerId] = useState<string>();
    useEffect(() => {
        if (!status || /could not|unavailable|failed|error/i.test(status)) return;
        const timeout = window.setTimeout(() => setStatus(''), 2200);
        return () => window.clearTimeout(timeout);
    }, [status]);
    const [savedDesigns, setSavedDesigns] = useState<LocalDesign[]>([]);
    const [savedOpen, setSavedOpen] = useState(false);
    const [savedPage, setSavedPage] = useState(0);
    const savedPageCount = Math.max(1, Math.ceil(savedDesigns.length / SAVED_PAGE_SIZE));
    const [exporting, setExporting] = useState(false);
    const [sharing, setSharing] = useState(false);
    const [manufacturingOpen, setManufacturingOpen] = useState(false);
    const [checkoutOpen, setCheckoutOpen] = useState(false);
    const [checkoutResult, setCheckoutResult] = useState<'success' | 'cancelled' | null>(null);
    const [checkoutOrderId, setCheckoutOrderId] = useState<string | null>(null);
    const [checkoutBasket, setCheckoutBasket] = useState(false);
    const [founderAuthenticated, setFounderAuthenticated] = useState<boolean | null>(null);
    const [preview, setPreview] = useState({ images: new Map<string, HTMLImageElement>(), failed: false });
    const { clear: clearBasket } = useBasket();
    useEffect(() => {
        if (previewOnly) return;
        const params = new URLSearchParams(window.location.search);
        const checkout = params.get('checkout');
        if (checkout === 'success' || checkout === 'cancelled') {
            setCheckoutResult(checkout);
            setCheckoutBasket(Boolean(params.get('basket_order_id')));
            setCheckoutOrderId(params.get('basket_order_id') ?? params.get('order_id'));
            setCheckoutOpen(true);
            window.history.replaceState({}, '', `${window.location.pathname}${window.location.hash}`);
        }
    }, []);
    const canvas = useRef<HTMLCanvasElement>(null);
    const scratch = useRef<HTMLCanvasElement>(null);
    const drag = useRef<{ pointer: number; id: string; offsetX: number; offsetY: number }>(null);
    const stencilDrag = useRef<{ pointer: number; asset: string; moved: boolean; startX: number; startY: number }>(null);
    const suppressStencilClick = useRef(false);
    const previewDropTarget = useRef<HTMLDivElement>(null);
    const dropResolver = useRef<GarmentDropResolver | null>(null);
    const stencilGhost = useRef<HTMLDivElement>(null);
    const stencilGhostCanvas = useRef<HTMLCanvasElement>(null);
    const product = PRODUCTS[draft.product];
    const placement = `${draft.product}:${draft.side}` as const;
    const coverage = getCoverage(draft, draft.product, draft.side);
    const wrapped = coverage === 'all-over';
    const viewKey = `${draft.product}:${wrapped ? 'wrap' : 'flat'}`;
    // A continuous print is easier to understand on the object itself.
    // Manual view choices last until the product or wrap mode changes.
    const show3D = viewOverride?.key === viewKey ? viewOverride.show3D : true;
    const [left, top, areaWidth, height] = getArea(draft, draft.product, draft.side);
    const width = wrapped ? areaWidth * 2 : areaWidth;
    const path = draft.side === 'back' && draft.product === 'shirt' ? PRODUCTS.shirt.back : product.path;
    const [minLeft, minTop, maxWidth, maxHeight] = product.bounds;
    const layers = wrapped ? getWrapLayers(draft, draft.product) : draft.designs[placement] ?? EMPTY_LAYERS;
    const active = layers.find(layer => layer.id === selected);
    const assetKey = [...new Set(layers.map(layer => layer.asset))].sort().join(' ');
    const matches = archive;
    const pageCount = Math.max(1, Math.ceil(matches.length / pageSize));
    const page = Math.min(Math.floor(archiveOffset / pageSize), pageCount - 1);
    function setPage(next: number) {
        setArchiveOffset(Math.max(0, Math.min(pageCount - 1, next)) * pageSize);
    }
    const archiveRange = matches.length ? `${page * pageSize + 1}–${Math.min((page + 1) * pageSize, matches.length)} / ${matches.length.toLocaleString('en-US')}` : '0';
    const layerLimit = wrapped ? MAX_WRAP_LAYERS : MAX_LAYERS;
    const atLimit = layers.length >= layerLimit;

    useEffect(() => {
        setViewOverride(previous => previous?.key === viewKey ? previous : null);
    }, [viewKey]);

    useEffect(() => {
        let current = true;
        const asset = STENCILS.find(entry => entry.name === 'Stencil02334');
        if (asset) {
            colorStencil(asset.id, '#000000').then(image => {
                if (current) setButtonStencil(`url("${image.toDataURL('image/png')}")`);
            }).catch(() => { /* Keep the plain button style if the stencil cannot load. */ });
        }
        return () => { current = false; };
    }, []);

    useEffect(() => {
        const shuffled = [...STENCILS];
        for (let index = shuffled.length - 1; index > 0; index--) {
            const other = randomBetween(0, index);
            [shuffled[index], shuffled[other]] = [shuffled[other], shuffled[index]];
        }
        setArchive(shuffled);
        try {
            const entries = readLocalDesigns(localStorage.getItem(LOCAL_DESIGNS_KEY), localStorage.getItem(DRAFT_KEY), ASSET_IDS);
            setSavedDesigns(entries);
            const latest = entries.at(-1);
            if (latest && !initialDraft) {
                dispatch({ type: 'restore', draft: latest.draft });
                setStatus('Latest local design restored.');
            }
        } catch {
            setStatus('The saved design could not be restored.');
        }
        if (initialDraft) setStatus(`Remixing OBJECT No. ${sourceNumber?.padStart(6, '0')}. The original is unchanged. Save design to keep your own private copy.`);
    }, [initialDraft, sourceNumber]);

    useEffect(() => {
        let current = true;
        const ids = assetKey ? assetKey.split(' ') : [];
        Promise.allSettled(ids.map(loadStencil)).then(results => {
            if (!current) return;
            const images = new Map<string, HTMLImageElement>();
            results.forEach((result, index) => {
                if (result.status === 'fulfilled') images.set(ids[index], result.value);
            });
            setPreview({ images, failed: results.some(result => result.status === 'rejected') });
        });
        return () => { current = false; };
    }, [assetKey]);

    useEffect(() => {
        let current = true;
        fetch('/api/objects/auth', { cache: 'no-store' }).then(response => response.ok ? response.json() : null)
            .then(result => { if (current) setFounderAuthenticated(result?.authenticated === true); })
            .catch(() => { if (current) setFounderAuthenticated(false); });
        return () => { current = false; };
    }, []);

    useEffect(() => {
        if (!canvas.current) return;
        scratch.current ??= document.createElement('canvas');
        drawLayers(canvas.current, layers, preview.images, scratch.current, selected, wrapped);
    }, [layers, preview, selected, width, height, show3D, wrapped]);

    function updateArea(area: Area) {
        setStatus('');
        setDraft(previous => ({
            ...previous,
            areas: { ...previous.areas, [placement]: fitArea(area, product.bounds) },
            coverages: { ...previous.coverages, [placement]: 'oversized' },
        }));
    }

    function chooseCoverage(choice: Coverage) {
        if (choice === 'all-over') setViewOverride(null);
        setStatus('');
        setDraft(previous => ({
            ...withCoverage(previous, choice),
            methods: {
                ...previous.methods,
                [previous.product]: previous.product === 'mug' ? 'sublimation'
                    : choice === 'all-over' ? 'all-over'
                    : previous.methods?.[previous.product] === 'all-over' ? 'dtg'
                    : previous.methods?.[previous.product] ?? 'dtg',
            },
        }));
    }

    function editLayers(update: (previous: Layer[]) => Layer[], group?: string) {
        setStatus('');
        setDraft(previous => wrapped ? {
            ...previous, wraps: { ...previous.wraps, [previous.product]: update(getWrapLayers(previous, previous.product)) },
        } : {
            ...previous,
            designs: { ...previous.designs, [placement]: update(previous.designs[placement] ?? EMPTY_LAYERS) },
        }, group);
    }

    function removeLayer(id: string) {
        editLayers(previous => previous.filter(layer => layer.id !== id));
        if (selected === id) setSelected(undefined);
    }

    function toggleMobilePanel(panel: MobilePanel) {
        const portrait = window.matchMedia('(max-width: 560px) and (orientation: portrait)').matches;
        if (portrait && panel === 'shapes') {
            setPortraitArchiveOpen(open => !open);
            setMobilePanel(current => current === 'shapes' ? null : 'shapes');
            return;
        }
        if (panel === 'shapes' || panel === 'layers') {
            const landscape = window.matchMedia('(max-width: 900px) and (orientation: landscape) and (max-height: 600px)').matches;
            if (landscape) {
                if (panel === 'shapes') setLandscapeArchiveOpen(open => !open);
                else setLandscapeLayersOpen(open => !open);
                return;
            }
        }
        setMobilePanel(current => current === panel ? null : panel);
    }

    function toggleLayersSection() {
        const next = !layersSectionOpen;
        if (next && window.matchMedia('(max-width: 900px) and (orientation: landscape) and (max-height: 380px)').matches) setInksSectionOpen(false);
        setLayersSectionOpen(next);
        setMobileLayersOpen(open => !open);
    }

    function toggleInksSection() {
        const next = !inksSectionOpen;
        if (next && window.matchMedia('(max-width: 900px) and (orientation: landscape) and (max-height: 380px)').matches) setLayersSectionOpen(false);
        setInksSectionOpen(next);
    }

    function updateLayer(id: string, changes: Partial<Layer>) {
        editLayers(previous => previous.map(layer => layer.id === id ? { ...layer, ...changes } : layer),
            phoneLayout && !touchEdit.current ? undefined : id + Object.keys(changes).join());
    }

    function addLayer(asset: string, position?: DropPoint) {
        const side = position?.side ?? draft.side;
        const targetPlacement = `${draft.product}:${side}` as const;
        const targetWrapped = getCoverage(draft, draft.product, side) === 'all-over';
        const targetLayers = targetWrapped ? getWrapLayers(draft, draft.product) : draft.designs[targetPlacement] ?? EMPTY_LAYERS;
        const limit = targetWrapped ? MAX_WRAP_LAYERS : MAX_LAYERS;
        if (targetLayers.length >= limit) return;
        const layer = { id: crypto.randomUUID(), asset, color: INKS[targetLayers.length % INKS.length], x: position?.x ?? (targetWrapped && show3D ? (side === 'front' ? 25 : 75) : 50), y: position?.y ?? 50, size: 58, rotation: 0 };
        // One history edit, including a side change if the drop lands on the other side.
        setStatus('');
        setDraft(previous => targetWrapped ? {
            ...previous, wraps: { ...previous.wraps, [previous.product]: [...getWrapLayers(previous, previous.product), layer] },
        } : {
            ...previous, side,
            designs: { ...previous.designs, [targetPlacement]: [...(previous.designs[targetPlacement] ?? EMPTY_LAYERS), layer] },
        });
        setSelected(layer.id);
    }

    function resolveStencilDrop(clientX: number, clientY: number): DropPoint | undefined {
        const point = show3D
            ? dropResolver.current?.(clientX, clientY)
            : canvas.current ? rectDropPoint(clientX, clientY, canvas.current.getBoundingClientRect(), draft.side) : undefined;
        if (!point) return;
        const targetWrapped = getCoverage(draft, draft.product, point.side) === 'all-over';
        const count = targetWrapped ? getWrapLayers(draft, draft.product).length : (draft.designs[`${draft.product}:${point.side}`] ?? EMPTY_LAYERS).length;
        return count < (targetWrapped ? MAX_WRAP_LAYERS : MAX_LAYERS) ? point : undefined;
    }

    function hideStencilGhost() {
        if (stencilGhost.current) stencilGhost.current.hidden = true;
    }

    function startStencilDrag(event: PointerEvent<HTMLButtonElement>, asset: string) {
        if (!event.isPrimary || event.button !== 0 || atLimit) return;
        suppressStencilClick.current = false;
        event.stopPropagation();
        event.currentTarget.setPointerCapture(event.pointerId);
        stencilDrag.current = { pointer: event.pointerId, asset, moved: false, startX: event.clientX, startY: event.clientY };
    }

    function moveStencilDrag(event: PointerEvent<HTMLButtonElement>) {
        const moving = stencilDrag.current;
        if (!moving || moving.pointer !== event.pointerId) return;
        event.preventDefault();
        event.stopPropagation();
        if (!moving.moved && Math.hypot(event.clientX - moving.startX, event.clientY - moving.startY) <= 8) return;
        const ghost = stencilGhost.current;
        if (!moving.moved) {
            moving.moved = true;
            const source = event.currentTarget.querySelector('canvas');
            const target = stencilGhostCanvas.current;
            if (source && target) {
                target.width = source.width;
                target.height = source.height;
                target.getContext('2d')?.drawImage(source, 0, 0);
            }
        }
        const bounds = archiveTiles.current?.getBoundingClientRect();
        const insideArchive = bounds && event.clientX >= bounds.left && event.clientX <= bounds.right && event.clientY >= bounds.top && event.clientY <= bounds.bottom;
        if (phoneLayout && insideArchive && Math.abs(event.clientX - moving.startX) > Math.abs(event.clientY - moving.startY) * 1.3) {
            hideStencilGhost();
            return;
        }
        if (ghost) {
            ghost.hidden = false;
            ghost.style.left = `${event.clientX}px`;
            ghost.style.top = `${event.clientY}px`;
            // Raycast only at release; repeatedly intersecting the full mesh on phones is expensive.
            ghost.dataset.valid = 'false';
        }
    }

    function finishStencilDrag(event: PointerEvent<HTMLButtonElement>) {
        const moving = stencilDrag.current;
        if (!moving || moving.pointer !== event.pointerId) return;
        stencilDrag.current = null;
        event.stopPropagation();
        hideStencilGhost();
        if (moving.moved) {
            suppressStencilClick.current = true;
            const point = resolveStencilDrop(event.clientX, event.clientY);
            if (point) {
                addLayer(moving.asset, { ...point, x: clamp(point.x), y: clamp(point.y) });
                return;
            }
            const bounds = archiveTiles.current?.getBoundingClientRect();
            const insideArchive = bounds && event.clientX >= bounds.left && event.clientX <= bounds.right && event.clientY >= bounds.top && event.clientY <= bounds.bottom;
            if (phoneLayout && insideArchive) {
                const direction = archiveSwipeDirection(event.clientX - moving.startX, event.clientY - moving.startY);
                if (direction) setPage(page + direction);
            }
        }
    }

    function cancelStencilDrag(event: PointerEvent<HTMLButtonElement>) {
        if (stencilDrag.current?.pointer !== event.pointerId) return;
        stencilDrag.current = null;
        suppressStencilClick.current = true;
        hideStencilGhost();
    }

    function addStencil(asset: string, keyboard = false) {
        if (suppressStencilClick.current && !keyboard) {
            suppressStencilClick.current = false;
            return;
        }
        addLayer(asset);
    }

    function addRandom() {
        if (atLimit) return;
        const layer: Layer = {
            id: crypto.randomUUID(), asset: randomItem(STENCILS).id, color: randomItem(INKS),
            x: randomBetween(8, 92), y: randomBetween(8, 92), size: randomBetween(24, MAX_SCALE), rotation: randomBetween(-180, 180),
        };
        editLayers(previous => [...previous, layer]);
        setSelected(layer.id);
    }

    function duplicateLayer(layer: Layer) {
        if (atLimit) return;
        const copy = {
            ...layer, id: crypto.randomUUID(),
            x: layer.x > 93 ? layer.x - 7 : layer.x + 7,
            y: layer.y > 93 ? layer.y - 7 : layer.y + 7,
        };
        editLayers(previous => {
            const index = previous.findIndex(entry => entry.id === layer.id);
            return [...previous.slice(0, index + 1), copy, ...previous.slice(index + 1)];
        });
        setSelected(copy.id);
    }

    function shuffle(mode: 'layout' | 'inks' | 'both') {
        const starter = !layers.length;
        const source = starter
            ? INKS.slice(0, 3).map(color => ({
                id: crypto.randomUUID(), asset: randomItem(STENCILS).id, color, x: 50, y: 50, size: 58, rotation: 0,
            }))
            : layers;
        const positions = [...LAYOUT_POINTS];
        const updated = source.map((layer, index) => {
            const next = { ...layer };
            if (mode !== 'inks') {
                const point = positions.length
                    ? positions.splice(randomBetween(0, positions.length - 1), 1)[0]
                    : randomItem(LAYOUT_POINTS);
                next.x = clamp(point[0] + randomBetween(-10, 10));
                next.y = clamp(point[1] + randomBetween(-10, 10));
                next.size = index === 0 ? randomBetween(150, MAX_SCALE) : randomBetween(62, 150);
                next.rotation = randomBetween(-165, 165);
            }
            if (mode !== 'layout') next.color = randomItem(INKS.filter(color => color !== layer.color.toLowerCase()));
            return next;
        });
        editLayers(() => updated);
        if (starter) setSelected(updated[updated.length - 1].id);
    }

    function reorder(id: string, step: number) {
        editLayers(previous => {
            const index = previous.findIndex(layer => layer.id === id);
            const target = index + step;
            if (index < 0 || target < 0 || target >= previous.length) return previous;
            const next = [...previous];
            [next[index], next[target]] = [next[target], next[index]];
            return next;
        });
    }

    function layerTarget(clientX: number, clientY: number): string | undefined {
        const list = layerList.current;
        if (!list) return;
        const rect = list.getBoundingClientRect();
        if (clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) return;
        if (clientY < rect.top + 20) list.scrollTop -= 12;
        else if (clientY > rect.bottom - 20) list.scrollTop += 12;
        const rows = Array.from(list.querySelectorAll<HTMLElement>('[data-layer-id]'));
        // Prefer the nearest visible row, including the gap between rows.
        let closest: HTMLElement | undefined;
        let distance = Infinity;
        for (const row of rows) {
            const bounds = row.getBoundingClientRect();
            if (bounds.bottom <= rect.top || bounds.top >= rect.bottom) continue;
            const delta = Math.abs(clientY - (Math.max(bounds.top, rect.top) + Math.min(bounds.bottom, rect.bottom)) / 2);
            if (delta < distance) { closest = row; distance = delta; }
        }
        return closest?.dataset.layerId;
    }

    function startLayerDrag(event: PointerEvent<HTMLElement>, id: string) {
        if (!event.isPrimary || event.button !== 0) return;
        suppressLayerClick.current = false;
        event.currentTarget.setPointerCapture(event.pointerId);
        layerDrag.current = { pointer: event.pointerId, id, startY: event.clientY, moved: false };
    }

    function moveLayerDrag(event: PointerEvent<HTMLElement>) {
        const moving = layerDrag.current;
        if (!moving || moving.pointer !== event.pointerId) return;
        if (!moving.moved && Math.abs(event.clientY - moving.startY) < 7) return;
        moving.moved = true;
        const targetId = layerTarget(event.clientX, event.clientY);
        setLayerDragDisplay(targetId ? { id: moving.id, targetId } : null);
    }

    function finishLayerDrag(event: PointerEvent<HTMLElement>) {
        const moving = layerDrag.current;
        if (!moving || moving.pointer !== event.pointerId) return;
        layerDrag.current = null;
        setLayerDragDisplay(null);
        if (!moving.moved) return;
        suppressLayerClick.current = true;
        const targetId = layerTarget(event.clientX, event.clientY);
        if (targetId && targetId !== moving.id) {
            editLayers(previous => moveLayerToLayer(previous, moving.id, targetId));
            setSelected(moving.id);
        }
    }

    function cancelLayerDrag(event: PointerEvent<HTMLElement>) {
        if (layerDrag.current?.pointer !== event.pointerId) return;
        layerDrag.current = null;
        suppressLayerClick.current = true;
        setLayerDragDisplay(null);
    }

    function point(event: PointerEvent<HTMLCanvasElement>) {
        const rect = event.currentTarget.getBoundingClientRect();
        return { x: (event.clientX - rect.left) / rect.width * 100, y: (event.clientY - rect.top) / rect.height * 100 };
    }

    function startDrag(event: PointerEvent<HTMLCanvasElement>) {
        if (!event.isPrimary || event.button !== 0) return;
        const position = point(event);
        const hit = [...layers].reverse().find(layer => {
            const image = preview.images.get(layer.asset);
            if (!image) return false;
            const box = layerBox(layer, image, width, height);
            let offsetX = position.x * width / 100 - box.centerX;
            if (wrapped) offsetX -= Math.round(offsetX / width) * width;
            const offsetY = position.y * height / 100 - box.centerY;
            const localX = offsetX * Math.cos(box.angle) + offsetY * Math.sin(box.angle);
            const localY = -offsetX * Math.sin(box.angle) + offsetY * Math.cos(box.angle);
            return Math.abs(localX) <= box.width / 2 && Math.abs(localY) <= box.height / 2;
        });
        setSelected(hit?.id);
        if (!hit) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        beginTouchEdit(event.pointerType);
        let offsetX = position.x - hit.x;
        if (wrapped) offsetX -= Math.round(offsetX / 100) * 100;
        drag.current = { pointer: event.pointerId, id: hit.id, offsetX, offsetY: position.y - hit.y };
    }

    function moveDrag(event: PointerEvent<HTMLCanvasElement>) {
        const moving = drag.current;
        if (moving?.pointer !== event.pointerId) return;
        const position = point(event);
        const horizontal = position.x - moving.offsetX;
        updateLayer(moving.id, { x: wrapped ? Math.round((horizontal % 100 + 100) % 100) : clamp(horizontal), y: clamp(position.y - moving.offsetY) });
    }

    function save() {
        try {
            const entries = readLocalDesigns(localStorage.getItem(LOCAL_DESIGNS_KEY), localStorage.getItem(DRAFT_KEY), ASSET_IDS);
            if (entries.length >= MAX_LOCAL_DESIGNS) {
                setStatus('My designs is full. Your current design remains open.');
                return;
            }
            const next = appendLocalDesign(entries, draft, crypto.randomUUID(), new Date().toISOString(), ASSET_IDS);
            localStorage.setItem(LOCAL_DESIGNS_KEY, JSON.stringify({ version: 1, entries: next }));
            setSavedDesigns(next);
            setSavedPage(0);
            setSavedOpen(false);
            setStatus(`Local draft ${String(next.length).padStart(3, '0')} saved. Find it in My designs below.`);
        } catch {
            setStatus('Design could not be saved. Your current design remains open; existing saved designs have not been replaced.');
        }
    }

    function openLocalDesign(entry: LocalDesign, index: number) {
        if (!window.confirm('Open this saved design? Unsaved changes in the editor will be replaced.')) return;
        dispatch({ type: 'restore', draft: entry.draft });
        setViewOverride(null);
        setSelected(undefined);
        setSavedOpen(false);
        setStatus(`Local draft ${String(index + 1).padStart(3, '0')} opened. Saving will create a new draft.`);
    }

    async function download() {
        setExporting(true);
        try {
            const blob = await exportArtwork(layers, width, height, wrapped);
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = `gabayet-${draft.product}-${wrapped ? 'continuous-wrap' : draft.side}-artwork.png`;
            link.click();
            window.setTimeout(() => URL.revokeObjectURL(url), 1000);
            setStatus('Artwork downloaded.');
        } catch {
            setStatus('Artwork export failed. Check the shapes and try again.');
        } finally {
            setExporting(false);
        }
    }

    async function getShareCard() {
        setSharing(true);
        try { return await createShareCard(draft, publicStudioUrl(previewOnly, window.location.origin)); }
        catch { setStatus('Share card creation failed. Your design remains open.'); return null; }
        finally { setSharing(false); }
    }

    async function downloadShareCard() {
        const blob = await getShareCard();
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = 'gabayet-objects-share-card.png';
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        setStatus('Share card downloaded.');
    }

    async function shareNative() {
        const blob = await getShareCard();
        if (!blob) return;
        const file = new File([blob], 'gabayet-objects-share-card.png', { type: 'image/png' });
        if (navigator.share && (!navigator.canShare || navigator.canShare({ files: [file] }))) {
            try { await navigator.share({ title: 'GABAYET Objects', text: shareCaption(publicStudioUrl(previewOnly, window.location.origin)), files: [file] }); setStatus('Share sheet opened.'); }
            catch (error) { if (error instanceof DOMException && error.name === 'AbortError') return; setStatus('Native sharing was unavailable. Download the share card instead.'); }
        } else {
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url; link.download = file.name; link.click();
            window.setTimeout(() => URL.revokeObjectURL(url), 1000);
            setStatus('Share card downloaded. Attach it to a message or social post; use Copy studio link to add a clickable link.');
        }
    }

    async function copyStudioLink() {
        try { await navigator.clipboard.writeText(publicStudioUrl(previewOnly, window.location.origin)); setStatus('Studio link copied.'); }
        catch { setStatus('The studio link could not be copied.'); }
    }

    return (
        <main className={`${styles.shell} ${styles.editorShell} ${mobilePanel ? styles.mobilePanelOpen : ''} ${mobilePanel === 'shapes' ? styles.mobileShapesOpen : ''} ${mobilePanel === 'layers' ? styles.mobileLayersPanelOpen : ''} ${!landscapeArchiveOpen ? styles.landscapeArchiveCollapsed : ''} ${!landscapeLayersOpen ? styles.landscapeLayersCollapsed : ''} ${!portraitArchiveOpen ? styles.portraitArchiveCollapsed : ''} ${portraitArchiveOpen || mobilePanel ? styles.portraitEditingOpen : styles.portraitEditingClosed} ${sidebarRetracted ? styles.sidebarRetracted : ''}`}
            style={{ '--button-stencil': buttonStencil ?? 'none' } as CSSProperties}>
            <header className={styles.header}>
                <div className={styles.editorIdentity}>
                    <h1>GABAYET <em>Objects</em></h1>
                    {previewOnly && <span className={styles.previewModeLabel}>Creative preview · Orders closed</span>}
                    <nav className={styles.archiveNav} aria-label="Objects navigation">
                        <Link href="/gallery">SVG gallery</Link>
                        <Link href="/objects/archive">Collective Archive</Link>
                    </nav>
                </div>
                <div className={styles.mobileHistory} role="group" aria-label="Edit history">
                    <button type="button" aria-label="Undo" title="Undo" disabled={!history.past.length} onClick={() => { dispatch({ type: 'undo' }); setStatus('Change undone.'); }}>
                        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M8 5 3 10l5 5M3 10h10a6 6 0 0 1 0 12" /></svg>
                    </button>
                    <button type="button" aria-label="Redo" title="Redo" disabled={!history.future.length} onClick={() => { dispatch({ type: 'redo' }); setStatus('Change restored.'); }}>
                        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m16 5 5 5-5 5m5-5H11a6 6 0 0 0 0 12" /></svg>
                    </button>
                    <BasketButton />
                </div>
                <div className={`${styles.actions} ${styles.desktopHeaderActions}`}>
                    <button type="button" className={styles.shareIconButton} disabled={!history.past.length} title="Undo the last change" aria-label="Undo" onClick={() => {
                        dispatch({ type: 'undo' }); setStatus('Change undone.');
                    }}><svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d="M9 5 3 11l6 6M3 11h10a7 7 0 0 1 7 7"/></svg></button>
                    <button type="button" className={styles.shareIconButton} disabled={!history.future.length} title="Redo the last undone change" aria-label="Redo" onClick={() => {
                        dispatch({ type: 'redo' }); setStatus('Change restored.');
                    }}><svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d="m15 5 6 6-6 6m6-6H11a7 7 0 0 0-7 7"/></svg></button>
                    <button type="button" className={styles.shareIconButton} onClick={save} title="Save private design" aria-label="Save private design"><svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h12l4 4v12a2 2 0 0 1-2 2ZM7 3v6h10V3M7 21v-8h10v8"/></svg></button>
                    <button type="button" className={styles.shareIconButton} onClick={shareNative} disabled={!layers.length || sharing} aria-label={sharing ? 'Preparing share card' : 'Share design'} title={sharing ? 'Preparing share card' : 'Share design'} aria-busy={sharing}><svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d="M12 15V3m-4 4 4-4 4 4M8 9H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1V10a1 1 0 0 0-1-1h-3"/></svg></button>
                    {founderAuthenticated && <Link className={styles.publishLink} href="/objects/founder" target="_blank" rel="noopener noreferrer"
                        title="Choose a saved design and explicitly publish it">Publish to archive ↗</Link>}
                    <AddToBagButton draft={draft} />
                    <BasketButton />
                    <button className={styles.primary} onClick={download} disabled={!layers.length || exporting}
                        title={wrapped ? 'Export continuous wrap artwork; manufacturing requires separate panel files.' : 'Export transparent artwork; manufacturing requires supplier-specific dimensions.'}>
                        {exporting ? 'Exporting…' : 'Export PNG'}
                    </button>
                    <details className={styles.desktopUtilityMenu}>
                        <summary>More</summary>
                        <div>
                            <button type="button" onClick={downloadShareCard} disabled={!layers.length || sharing}>Download share card</button>
                            <button type="button" onClick={copyStudioLink}>Copy studio link</button>
                        </div>
                    </details>
                    {founderAuthenticated && <button onClick={() => setManufacturingOpen(true)} disabled={!layers.length}>Manufacturing files · inspection</button>}
                </div>
            </header>
            <div className={`${styles.mobileActionBar} ${styles.mobileLegacyActions}`} aria-label="Primary mobile actions">
                <button type="button" onClick={save}>Save</button>
                {previewOnly ? <button type="button" className={styles.shareIconButton} onClick={shareNative} disabled={!layers.length || sharing} aria-label={sharing ? 'Preparing share card' : 'Share design'} title={sharing ? 'Preparing share card' : 'Share design'} aria-busy={sharing}><svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d="M12 15V3m-4 4 4-4 4 4M8 9H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1V10a1 1 0 0 0-1-1h-3"/></svg></button> : <AddToBagButton draft={draft} />}
                <BasketButton />
                <details className={styles.mobileTools}>
                    <summary aria-label="More studio tools">More</summary>
                    <div className={styles.mobileToolsPanel}>
                        <Link href="/gallery">SVG gallery</Link>
                        <Link href="/objects/archive">Collective Archive</Link>
                        <button type="button" onClick={download} disabled={!layers.length || exporting}>{exporting ? 'Exporting…' : 'Export PNG'}</button>
                        {!previewOnly && <button type="button" className={styles.shareIconButton} onClick={shareNative} disabled={!layers.length || sharing} aria-label={sharing ? 'Preparing share card' : 'Share design'} title={sharing ? 'Preparing share card' : 'Share design'} aria-busy={sharing}><svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d="M12 15V3m-4 4 4-4 4 4M8 9H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1V10a1 1 0 0 0-1-1h-3"/></svg></button>}
                        <button type="button" onClick={downloadShareCard} disabled={!layers.length || sharing}>Download share card</button>
                        <button type="button" onClick={copyStudioLink}>Copy studio link</button>
                        {founderAuthenticated && <Link href="/objects/founder" target="_blank" rel="noopener noreferrer">Publish ↗</Link>}
                        {founderAuthenticated && <button type="button" onClick={() => setManufacturingOpen(true)} disabled={!layers.length}>Inspect files</button>}
                    </div>
                </details>
            </div>
            <div className={styles.mobileStudioBar} aria-label="Mobile studio controls">
                {(['shapes', 'colour', 'layers', 'product', 'tools', 'actions'] as const).map(panel => <button key={panel} type="button" aria-pressed={panel === 'shapes' ? portraitArchiveOpen && landscapeArchiveOpen : panel === 'layers' ? landscapeLayersOpen : mobilePanel === panel} onClick={() => toggleMobilePanel(panel)}>{panel[0].toUpperCase() + panel.slice(1)}</button>)}
            </div>
            <div className={`${styles.mobileMenuPanel} ${mobilePanel === 'tools' ? styles.mobileToolsMenu : mobilePanel === 'product' ? styles.mobileProductMenu : mobilePanel === 'actions' ? styles.mobileActionsMenu : ''}`} aria-live="polite">
                {mobilePanel === 'colour' && <div className={styles.mobileMenuContent}><h2>Colour</h2><div className={styles.actions} aria-label="Product colour">{COLORS.map((color, index) => <button key={color} className={`${styles.swatch} ${styles.garmentSwatch}`} aria-label={COLOR_NAMES[index]} aria-pressed={(draft.colors[draft.product] ?? COLORS[0]) === color} onClick={() => setDraft({ ...draft, colors: { ...draft.colors, [draft.product]: color } })}><svg viewBox="0 0 100 100" aria-hidden="true"><path d="M29 16 8 27l12 21 11-6v41h38V42l11 6 12-21-21-11Q50 29 29 16Z" fill={color} stroke="#282623" strokeWidth="3" strokeLinejoin="round" /><path d="M38 17Q50 29 62 17" fill="none" stroke="#282623" strokeWidth="2" /></svg></button>)}</div><p className={styles.note}>Select a layer to edit its ink colour in Layers.</p></div>}
                {mobilePanel === 'product' && <div className={styles.mobileMenuContent}><h2>Product</h2><label>Print method<select value={coverage} onChange={event => chooseCoverage(event.target.value as Coverage)}>{(Object.keys(PRINT_CHOICES) as Coverage[]).map(choice => <option key={choice} value={choice}>{PRINT_CHOICES[choice].title}</option>)}</select></label><div className={styles.actions} role="group" aria-label="Product view"><button aria-pressed={show3D} onClick={() => setViewOverride({ key: viewKey, show3D: true })}>3D preview</button><button aria-pressed={!show3D} onClick={() => setViewOverride({ key: viewKey, show3D: false })}>Flat view</button></div>{!wrapped && <div className={styles.actions} role="group" aria-label="Print side"><button aria-pressed={draft.side === 'front'} onClick={() => setDraft({ ...draft, side: 'front' })}>Front</button><button aria-pressed={draft.side === 'back'} onClick={() => setDraft({ ...draft, side: 'back' })}>Back</button></div>}{coverage === 'oversized' && <details><summary>Print area</summary><div className={styles.areaControls}>{([['Width', width, MIN_AREA_SIZE, maxWidth, (value: number) => updateArea([left, top, value, height])], ['Height', height, MIN_AREA_SIZE, maxHeight, (value: number) => updateArea([left, top, width, value])], ['Left', left, minLeft, minLeft + maxWidth - width, (value: number) => updateArea([value, top, width, height])], ['Top', top, minTop, minTop + maxHeight - height, (value: number) => updateArea([left, value, width, height])]] as const).map(([label, value, min, max, change]) => <label key={label}>{label}<input type="range" min={min} max={max} value={value} disabled={min === max} onChange={event => change(event.target.valueAsNumber)} /></label>)}</div></details>}</div>}
                {mobilePanel === 'tools' && <div className={styles.mobileMenuContent}><h2>Tools</h2><div className={styles.mobileMenuGrid}><Link href="/gallery">SVG gallery</Link><Link href="/objects/archive">Collective Archive</Link><button type="button" onClick={download} disabled={!layers.length || exporting}>{exporting ? 'Exporting…' : 'Export PNG'}</button><button type="button" onClick={downloadShareCard} disabled={!layers.length || sharing}>Download share card</button><button type="button" onClick={copyStudioLink}>Copy studio link</button></div></div>}
                {mobilePanel === 'actions' && <div className={styles.mobileMenuContent}><h2>Actions</h2><div className={styles.mobileMenuGrid}><button type="button" onClick={save}>Save Design</button><AddToBagButton draft={draft} />{!previewOnly && <button type="button" onClick={shareNative} disabled={!layers.length || sharing}>Share design</button>}{founderAuthenticated && <Link href="/objects/founder" target="_blank" rel="noopener noreferrer">Publish to archive ↗</Link>}{founderAuthenticated && <button type="button" onClick={() => setManufacturingOpen(true)} disabled={!layers.length}>Inspect files</button>}</div></div>}
            </div>
            <p className={`${styles.saveStatus} ${status === 'Latest local design restored.' && !preview.failed ? styles.mobileRestoredStatus : ''}`} role="status">{status || (preview.failed ? 'Some stencils could not load.' : '')}</p>
            <div className={styles.workspace}>
                <section className={styles.archive} aria-labelledby="archive-heading">
                    <div className={styles.archiveHeading}>
                        <h2 id="archive-heading">Shape archive <span className={styles.archiveTotal}>{matches.length.toLocaleString('en-US')}</span></h2>
                        <div className={styles.mobileArchivePager} aria-label="Browse shapes">
                            <button type="button" aria-label="Previous four stencils" disabled={page === 0} onClick={() => setPage(page - 1)}>‹</button>
                            <span aria-live="polite">{archiveRange}<small>Swipe to browse</small></span>
                            <button type="button" aria-label="Next four stencils" disabled={page + 1 >= pageCount} onClick={() => setPage(page + 1)}>›</button>
                        </div>
                    </div>
                    <button className={styles.addRandom} disabled={atLimit} onClick={addRandom}>Add random</button>
                    <div className={styles.tiles} ref={archiveTiles}>
                        {matches.slice(page * pageSize, (page + 1) * pageSize).map(asset =>
                            <StencilTile key={asset.id} asset={asset} onAdd={event => addStencil(asset.id, event.detail === 0)} disabled={atLimit}
                                onPointerDown={event => startStencilDrag(event, asset.id)} onPointerMove={moveStencilDrag} onPointerUp={finishStencilDrag} onPointerCancel={cancelStencilDrag} />
                        )}
                    </div>
                    {matches.length ? (
                        <div className={styles.pagination}>
                            <button disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</button>
                            <span aria-live="polite">{archiveRange}</span>
                            <button disabled={page + 1 >= pageCount} onClick={() => setPage(page + 1)}>Next</button>
                        </div>
                    ) : <p>No matching stencils.</p>}
                </section>
                <section className={styles.product} aria-label="Product editor">
                    <div className={`${styles.productIdentity} ${draft.product === 'shirt' ? styles.mobileShirtTitle : ''}`}>
                        <h2>{product.label}</h2>
                        {draft.product !== 'shirt' && <button onClick={() => {
                            setDraft({ ...draft, product: 'shirt', side: 'front' });
                            setSelected(undefined);
                            setStatus('');
                        }}>Return to T-shirt</button>}
                    </div>
                    <fieldset className={styles.choices} aria-label="Print coverage">
                        <div className={styles.printChoices} role="group" aria-label="Print coverage">
                            {(Object.keys(PRINT_CHOICES) as Coverage[]).map(choice => (
                                <button key={choice} aria-pressed={coverage === choice} onClick={() => chooseCoverage(choice)}>
                                    <strong>{PRINT_CHOICES[choice].title}</strong>
                                    <small>{PRINT_CHOICES[choice].description}</small>
                                </button>
                            ))}
                        </div>
                        <select className={styles.printChoiceSelect} aria-label="Print method" value={coverage} onChange={event => chooseCoverage(event.target.value as Coverage)}>
                            {(Object.keys(PRINT_CHOICES) as Coverage[]).map(choice => <option key={choice} value={choice}>{PRINT_CHOICES[choice].title}</option>)}
                        </select>
                    </fieldset>
                    <div className={styles.viewToolbar}>
                        <div className={styles.actions} role="group" aria-label="Product view">
                            <button aria-pressed={show3D} onClick={() => setViewOverride({ key: viewKey, show3D: true })}><span className={styles.desktopViewLabel}>3D object</span><span className={styles.mobileViewLabel}>3D</span></button>
                            <button aria-pressed={!show3D} onClick={() => setViewOverride({ key: viewKey, show3D: false })}>
                                <span className={styles.desktopViewLabel}>{wrapped ? 'Flat wrap' : '2D object'}</span><span className={styles.mobileViewLabel}>Flat</span>
                            </button>
                        </div>
                    </div>
                    <div className={styles.previewSurface} ref={previewDropTarget}>
                    {show3D ? <GarmentPreview draft={draft} selected={selected} dropResolver={dropResolver}
                        onSelect={setSelected} onChange={updateLayer} onEditStart={beginTouchEdit} onEditEnd={endTouchEdit}
                        onSide={side => setDraft(previous => ({ ...previous, side }))} /> : <div className={`${styles.stage} ${wrapped ? styles.wrapStage : ''}`}
                            style={wrapped ? { aspectRatio: `${width} / ${height}`, '--wrap-ratio': width / height } as CSSProperties : undefined}>
                        {!wrapped && <svg viewBox="0 0 520 520" role="img" aria-label={`Flat ${product.label} mockup, ${draft.side}`}>
                            <path d={path}
                                fill={draft.colors[draft.product] ?? COLORS[0]}
                                fillRule="evenodd" stroke="#282623" strokeWidth="2" strokeLinejoin="round" />
                            <path d={product.seams} fill="none" stroke="#928779" strokeWidth="1.5" opacity=".65" />
                        </svg>}
                        <canvas ref={canvas} width={width * 3} height={height * 3}
                            aria-label={wrapped ? 'Continuous wrap editor. Left and right edges join.' : 'Editable print area. Layer controls also provide positioning.'}
                            className={styles.printArea}
                            style={wrapped ? { inset: 0, width: '100%', height: '100%' }
                                : { left: `${left / 5.2}%`, top: `${top / 5.2}%`, width: `${width / 5.2}%`, height: `${height / 5.2}%` }}
                            onPointerDown={startDrag} onPointerMove={moveDrag}
                            onPointerUp={() => { drag.current = null; endTouchEdit(); }}
                            onPointerCancel={() => { drag.current = null; endTouchEdit(); }}
                            onLostPointerCapture={() => { drag.current = null; endTouchEdit(); }} />
                    </div>}
                    </div>
                    <div className={styles.options}>
                        <div className={styles.actions} aria-label="Product color">
                            {COLORS.map((color, index) => (
                                <button key={color} className={`${styles.swatch} ${styles.garmentSwatch}`}
                                    aria-label={COLOR_NAMES[index]} title={COLOR_NAMES[index]}
                                    aria-pressed={(draft.colors[draft.product] ?? COLORS[0]) === color}
                                    onClick={() => {
                                        setDraft({ ...draft, colors: { ...draft.colors, [draft.product]: color } });
                                        setStatus('');
                                    }}>
                                    <svg viewBox="0 0 100 100" aria-hidden="true" focusable="false">
                                        <path d="M29 16 8 27l12 21 11-6v41h38V42l11 6 12-21-21-11Q50 29 29 16Z" fill={color} stroke="#282623" strokeWidth="3" strokeLinejoin="round" />
                                        <path d="M38 17Q50 29 62 17" fill="none" stroke="#282623" strokeWidth="2" />
                                    </svg>
                                </button>
                            ))}
                        </div>
                        {!wrapped && (
                            <div className={styles.actions} aria-label="Print side">
                                {(['front', 'back'] as Side[]).map(side => (
                                    <button key={side} aria-pressed={draft.side === side} onClick={() => {
                                        setDraft({ ...draft, side });
                                        setSelected(undefined);
                                        setStatus('');
                                    }}>{side === 'front' ? 'Front' : 'Back'}</button>
                                ))}
                            </div>
                        )}
                    </div>
                    {coverage === 'oversized' && <details className={styles.placement}>
                        <summary>Adjust preview print area</summary>
                        <div className={styles.actions}>
                            <button onClick={() => updateArea(product.bounds)}>Reset oversized area</button>
                        </div>
                        <div className={styles.areaControls}>
                            {([
                                ['Area width', width, MIN_AREA_SIZE, maxWidth, (value: number) => updateArea([left, top, value, height])],
                                ['Area height', height, MIN_AREA_SIZE, maxHeight, (value: number) => updateArea([left, top, width, value])],
                                ['Area left', left, minLeft, minLeft + maxWidth - width, (value: number) => updateArea([value, top, width, height])],
                                ['Area top', top, minTop, minTop + maxHeight - height, (value: number) => updateArea([left, value, width, height])],
                            ] as const).map(([label, value, min, max, change]) => (
                                <label key={label}>
                                    {label}
                                    <input type="range" min={min} max={max} value={value} disabled={min === max}
                                        onChange={event => change(event.target.valueAsNumber)} />
                                </label>
                            ))}
                        </div>
                        <p className={styles.note}>These adjustments apply to the preview and artwork export. Supplier coverage varies by product.</p>
                    </details>}
                </section>
                <section className={`${styles.inspector} ${sidebarRetracted ? styles.sidebarRetracted : ''}`} aria-labelledby="layers-heading">
                    <button type="button" className={styles.sidebarRetract} aria-label={sidebarRetracted ? 'Expand Layers and Inks sidebar' : 'Retract Layers and Inks sidebar'} title={sidebarRetracted ? 'Expand sidebar' : 'Retract sidebar'} onClick={() => setSidebarRetracted(value => !value)}>{sidebarRetracted ? '‹' : '›'}</button>
                    <div className={styles.inspectorContent}>
                    <h2 id="layers-heading" className={styles.desktopLayerTitle}>Layers</h2>
                    <button type="button" className={styles.mobilePortraitLayerToggle} aria-expanded={mobileLayersOpen} aria-controls="objects-layer-list"
                        onClick={toggleLayersSection}>Layers · {layers.length} <span aria-hidden="true">{mobileLayersOpen ? '▴' : '▾'}</span></button>
                    <button type="button" className={`${styles.inspectorSectionToggle} ${styles.layersSectionToggle}`} aria-expanded={layersSectionOpen} aria-controls="objects-layer-list"
                        onClick={toggleLayersSection}><span>Layers <small>{layers.length}</small></span><b aria-hidden="true">{layersSectionOpen ? '−' : '+'}</b></button>
                    <div id="objects-layer-list" className={`${styles.layerListPanel} ${layersSectionOpen ? styles.layerListOpen : ''} ${mobileLayersOpen ? styles.mobilePortraitLayerListOpen : ''}`}>
                    {layers.length ? (
                        <details className={styles.shuffleMenu}>
                            <summary>Shuffle</summary>
                            <div className={styles.actions} role="group" aria-label="Randomize">
                                <button onClick={() => shuffle('layout')}>Layout</button>
                                <button onClick={() => shuffle('inks')}>Inks</button>
                                <button onClick={() => shuffle('both')}>Both</button>
                            </div>
                        </details>
                    ) : <button onClick={() => shuffle('both')}>Start with 3 shapes</button>}
                    {atLimit && <p>{layerLimit}-layer limit reached.</p>}
                    {!layers.length && <p>Choose a stencil to add your first layer.</p>}
                    <ol ref={layerList} className={styles.layers} aria-label="Layers, top to bottom">
                        {[...layers].reverse().map((layer, index) => (
                            <li key={layer.id} data-layer-id={layer.id} data-selected={selected === layer.id ? 'true' : undefined}
                                tabIndex={0} aria-selected={selected === layer.id}
                                aria-label={`Layer ${layers.length - index}`}
                                onPointerDown={event => startLayerDrag(event, layer.id)} onPointerMove={moveLayerDrag}
                                onPointerUp={finishLayerDrag} onPointerCancel={cancelLayerDrag} onLostPointerCapture={cancelLayerDrag}
                                onClick={event => { if (event.target === event.currentTarget) setSelected(layer.id); }}
                                onKeyDown={event => {
                                    if (!event.altKey || !['ArrowUp', 'ArrowDown'].includes(event.key)) return;
                                    event.preventDefault();
                                    const step = event.key === 'ArrowUp' ? 1 : -1;
                                    const target = layers.findIndex(entry => entry.id === layer.id) + step;
                                    if (target >= 0 && target < layers.length) { reorder(layer.id, step); setSelected(layer.id); }
                                }}
                                data-dragging={layerDragDisplay?.id === layer.id ? 'true' : undefined}
                                data-drop-edge={layerDragDisplay?.targetId === layer.id && layerDragDisplay.id !== layer.id
                                    ? layers.findIndex(entry => entry.id === layerDragDisplay.id) < layers.findIndex(entry => entry.id === layer.id) ? 'top' : 'bottom' : undefined}>
                                <button type="button" className={styles.layerSelect} aria-pressed={selected === layer.id}
                                    title="Select or drag to reorder. Alt + Up/Down also changes stacking order."
                                    aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
                                    onKeyDown={event => {
                                        if (!event.altKey || !['ArrowUp', 'ArrowDown'].includes(event.key)) return;
                                        event.preventDefault();
                                        const step = event.key === 'ArrowUp' ? 1 : -1;
                                        const target = layers.findIndex(entry => entry.id === layer.id) + step;
                                        if (target >= 0 && target < layers.length) {
                                            reorder(layer.id, step);
                                            setSelected(layer.id);
                                        }
                                    }}
                                    onPointerDown={event => startLayerDrag(event, layer.id)} onPointerMove={moveLayerDrag}
                                    onPointerUp={finishLayerDrag} onPointerCancel={cancelLayerDrag} onLostPointerCapture={cancelLayerDrag}
                                    onClick={event => {
                                        if (suppressLayerClick.current && event.detail !== 0) { suppressLayerClick.current = false; return; }
                                        setSelected(layer.id);
                                    }}>
                                    <span className={styles.layerGrip} aria-hidden="true">⠿</span>
                                    <span className={styles.ink} style={{ background: layer.color }} />
                                    {layers.length - index}. {STENCILS.find(asset => asset.id === layer.asset)?.name}
                                </button>
                                <button type="button" className={styles.layerColorButton} title={`Edit ink colour for layer ${layers.length - index}`} aria-label={`Colour for layer ${layers.length - index}`} onClick={() => { setSelected(layer.id); setPortraitColorLayerId(current => current === layer.id ? undefined : layer.id); }}>
                                    <span style={{ backgroundColor: layer.color }} aria-hidden="true" />
                                    <small aria-hidden="true">{layers.length - index}</small>
                                </button>
                                <button type="button" disabled={atLimit}
                                    aria-label={`Duplicate layer ${layers.length - index}`}
                                    className={styles.layerDuplicate} title="Duplicate layer"
                                    onClick={() => duplicateLayer(layer)}>D</button>
                                <button type="button" className={styles.removeLayer}
                                    aria-label={`Delete layer ${layers.length - index}, ${STENCILS.find(asset => asset.id === layer.asset)?.name ?? 'stencil'}`}
                                    title="Delete layer (undo available)"
                                    onClick={() => removeLayer(layer.id)}>×</button>
                                {portraitColorLayerId === layer.id && <div className={styles.layerColorMenu} role="group" aria-label={`Colour choices for layer ${layers.length - index}`}>
                                    {INK_SWATCHES.map(([name, color]) => <button key={color} type="button" className={styles.layerInkChoice} style={{ backgroundColor: color }} aria-label={`Ink: ${name}`} title={name} onClick={() => { updateLayer(layer.id, { color }); setSelected(layer.id); setPortraitColorLayerId(undefined); }} />)}
                                    <label className={styles.layerCustomColor} title="Custom stencil ink">
                                        <span aria-hidden="true">+</span>
                                        <input type="color" value={layer.color} aria-label="Custom stencil ink" onChange={event => { updateLayer(layer.id, { color: event.target.value }); setSelected(layer.id); }} />
                                    </label>
                                </div>}
                            </li>
                        ))}
                    </ol>
                    </div>
                    <button type="button" className={`${styles.inspectorSectionToggle} ${styles.inksSectionToggle}`} aria-expanded={inksSectionOpen} aria-controls="objects-ink-controls"
                        onClick={toggleInksSection}><span>Inks <small>{INK_SWATCHES.length}</small></span><b aria-hidden="true">{inksSectionOpen ? '−' : '+'}</b></button>
                    <div id="objects-ink-controls" className={`${styles.controls} ${inksSectionOpen ? styles.inkSectionOpen : styles.inkSectionCollapsed}`}>
                    {active && <>
                        <fieldset className={styles.inkPalette}>
                            <legend>Ink</legend>
                            <div className={styles.inkSwatches} role="group" aria-label="Stencil ink colours">
                                {INK_SWATCHES.map(([name, color]) => (
                                    <button key={color} type="button" className={`${styles.swatch} ${styles.inkSwatch}`}
                                        style={{ backgroundColor: color }} title={`${name} · ${color}`} aria-label={`Ink: ${name}`}
                                        aria-pressed={active.color.toLowerCase() === color}
                                        onClick={() => updateLayer(active.id, { color })} />
                                ))}
                            </div>
                            <label className={styles.customInk} title="Custom sRGB ink. Printed colours may differ.">
                                <span>Custom</span>
                                <input type="color" aria-label="Custom stencil ink" value={active.color}
                                    onChange={event => updateLayer(active.id, { color: event.target.value })} />
                                <code>{active.color.toUpperCase()}</code>
                            </label>
                        </fieldset>
                        {([
                            ['Scale', 'size', 8, MAX_SCALE, '%'],
                            ['Rotation', 'rotation', -180, 180, '°'],
                        ] as const).map(([label, key, min, max, unit]) => (
                            <label key={key}>
                                <span>{label} <span aria-hidden="true">{active[key]}{unit}</span></span>
                                <input type="range" aria-label={label} min={min} max={max} value={active[key]}
                                    onPointerDown={event => beginTouchEdit(event.pointerType)} onPointerUp={endTouchEdit}
                                    onPointerCancel={endTouchEdit} onLostPointerCapture={endTouchEdit}
                                    onChange={event => updateLayer(active.id, { [key]: event.target.valueAsNumber })} />
                            </label>
                        ))}
                        <details className={styles.precisePosition} key={active.id}>
                            <summary>Position</summary>
                            <label>Layer order
                                <select aria-label="Layer stacking position" value={layers.findIndex(layer => layer.id === active.id)}
                                    onChange={event => {
                                        const target = layers[Number(event.target.value)];
                                        if (target && target.id !== active.id) editLayers(previous => moveLayerToLayer(previous, active.id, target.id));
                                    }}>
                                    {[...layers].reverse().map((layer, index) => <option key={layer.id} value={layers.length - 1 - index}>{index + 1}{index === 0 ? ' · Top' : index === layers.length - 1 ? ' · Bottom' : ''}</option>)}
                                </select>
                            </label>
                            {([
                                ['Horizontal position', 'x'],
                                ['Vertical position', 'y'],
                            ] as const).map(([label, key]) => (
                                <label key={key}>
                                    <span>{label} <span aria-hidden="true">{active[key]}%</span></span>
                                    <input type="range" aria-label={label} min={0} max={100} value={active[key]}
                                        onPointerDown={event => beginTouchEdit(event.pointerType)} onPointerUp={endTouchEdit}
                                    onPointerCancel={endTouchEdit} onLostPointerCapture={endTouchEdit}
                                    onChange={event => updateLayer(active.id, { [key]: event.target.valueAsNumber })} />
                                </label>
                            ))}
                        </details>
 
                    </>}
                    </div>
                    </div>
                </section>
            </div>
            <details className={styles.savedDesigns} open={savedOpen} onToggle={event => setSavedOpen(event.currentTarget.open)}>
                <summary>My designs · {savedDesigns.length}</summary>
                <p>Private drafts saved in this browser only. Nothing is published automatically.</p>
                {!previewOnly && (founderAuthenticated ? <Link href="/objects/founder" target="_blank" rel="noopener noreferrer">Publish a saved composition ↗</Link>
                    : <Link className={styles.founderSignIn} href="/objects/founder" target="_blank" rel="noopener noreferrer">Founder sign-in ↗</Link>)}
                {savedOpen && (savedDesigns.length === 0 ? <p>Save a design to keep an editable copy here.</p> : (
                    <>
                        <ol reversed start={savedDesigns.length - savedPage * SAVED_PAGE_SIZE}>
                            {savedDesigns.map((entry, index) => ({ entry, index })).reverse()
                                .slice(savedPage * SAVED_PAGE_SIZE, (savedPage + 1) * SAVED_PAGE_SIZE).map(({ entry, index }) => (
                                <li key={entry.id}>
                                    <button type="button" className={styles.designCard} onClick={() => openLocalDesign(entry, index)}
                                        aria-label={`Open local draft ${String(index + 1).padStart(3, '0')}, ${PRODUCTS[entry.draft.product].label}`}>
                                        <SavedDesignThumbnail draft={entry.draft} />
                                        <span className={styles.designMeta}>
                                            <strong>{PRODUCTS[entry.draft.product].label} · {String(index + 1).padStart(3, '0')}</strong>
                                            {entry.savedAt && <small>{new Date(entry.savedAt).toLocaleString()}</small>}
                                            <span className={styles.designOpen}>Open design ↗</span>
                                        </span>
                                    </button>
                                </li>
                            ))}
                        </ol>
                        {savedPageCount > 1 && <div className={styles.pagination} aria-label="Saved design pages">
                            <button disabled={savedPage === 0} onClick={() => setSavedPage(page => page - 1)}>Previous designs</button>
                            <span>{savedPage + 1} / {savedPageCount}</span>
                            <button disabled={savedPage + 1 >= savedPageCount} onClick={() => setSavedPage(page => page + 1)}>Next designs</button>
                        </div>}
                    </>
                ))}
            </details>
            <div ref={stencilGhost} className={styles.stencilDragGhost} aria-hidden="true" hidden>
                <canvas ref={stencilGhostCanvas} />
            </div>
            {manufacturingOpen && founderAuthenticated && <ManufacturingPreview draft={draft} onClose={() => setManufacturingOpen(false)} />}
            {!previewOnly && checkoutOpen && <Checkout draft={draft} result={checkoutResult} orderId={checkoutOrderId} basketOrder={checkoutBasket} onPaymentConfirmed={checkoutBasket ? clearBasket : undefined} onClose={() => { setCheckoutOpen(false); setCheckoutResult(null); setCheckoutOrderId(null); setCheckoutBasket(false); }} />}
        </main>
    );
}

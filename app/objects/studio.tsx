'use client';

import { useEffect, useReducer, useRef, useState } from 'react';
import type { PointerEvent } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { ASSET_IDS, colorStencil, loadStencil, STENCILS } from '../../lib/assets';
import { COLORS, COVERAGE_LABELS, DRAFT_KEY, EMPTY_DRAFT, INKS, MAX_LAYERS, MAX_WRAP_LAYERS, MAX_SCALE, MIN_AREA_SIZE, PRODUCTS, PRINT_METHODS, PRODUCT_METHODS, fitArea, getArea, getCoverage, getWrapLayers, historyReducer, withCoverage } from './design';
import { LOCAL_DESIGNS_KEY, MAX_LOCAL_DESIGNS, appendLocalDesign, readLocalDesigns } from './design';
import type { Area, Coverage, Draft, Layer, LocalDesign, PrintMethod, Product, Side } from './design';
import { drawLayers, exportArtwork, layerBox } from './render';
import styles from './studio.module.css';

const PAGE_SIZE = 18;
const SAVED_PAGE_SIZE = 8;
const EMPTY_LAYERS: Layer[] = [];
const COLOR_NAMES = ['Chalk', 'Ink', 'Stone'];
const clamp = (value: number) => Math.round(Math.max(0, Math.min(100, value)));
const randomItem = <Item,>(items: readonly Item[]) => items[Math.floor(Math.random() * items.length)];
const randomBetween = (min: number, max: number) => min + Math.floor(Math.random() * (max - min + 1));
const LAYOUT_POINTS = [[10, 12], [50, 9], [90, 14], [13, 48], [50, 51], [87, 55], [11, 86], [50, 91], [89, 87]];
const GarmentPreview = dynamic(() => import('./garment-preview'), { ssr: false, loading: () => <p>Loading 3D preview…</p> });

function StencilTile({ asset, onAdd, disabled }: {
    asset: typeof STENCILS[number];
    onAdd: () => void;
    disabled: boolean;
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
        <button type="button" onClick={onAdd} disabled={disabled || failed} aria-label={`Add ${asset.name}`}>
            <canvas ref={canvas} aria-hidden="true" />
            <span>{failed ? 'Unavailable' : asset.name}</span>
        </button>
    );
}

function SavedDesignThumbnail({ draft }: { draft: Draft }) {
    const canvas = useRef<HTMLCanvasElement>(null);
    const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
    const product = PRODUCTS[draft.product];
    const wrapped = getCoverage(draft, draft.product, draft.side) === 'all-over';
    const opposite: Side = draft.side === 'front' ? 'back' : 'front';
    const side = !wrapped && !draft.designs[`${draft.product}:${draft.side}`]?.length
        && draft.designs[`${draft.product}:${opposite}`]?.length ? opposite : draft.side;
    const [left, top, areaWidth, height] = getArea(draft, draft.product, side);
    const width = wrapped ? areaWidth * 2 : areaWidth;
    const color = draft.colors[draft.product] ?? COLORS[0];
    const path = side === 'back' && draft.product === 'shirt' ? PRODUCTS.shirt.back : product.path;
    const label = wrapped ? 'Continuous wrap' : side === 'front' ? 'Front' : 'Back';

    useEffect(() => {
        let current = true;
        setState('loading');
        const layers = wrapped ? getWrapLayers(draft, draft.product) : draft.designs[`${draft.product}:${side}`] ?? EMPTY_LAYERS;
        const ids = [...new Set(layers.map(layer => layer.asset))];
        Promise.all(ids.map(async id => [id, await loadStencil(id)] as const)).then(entries => {
            if (!current || !canvas.current) return;
            drawLayers(canvas.current, layers, new Map(entries), document.createElement('canvas'), undefined, wrapped);
            setState('ready');
        }).catch(() => { if (current) setState('error'); });
        return () => { current = false; };
    }, [draft, side, wrapped]);

    const scale = 320 / Math.max(width, height);
    return (
        <div className={styles.thumbnail} role="img"
            aria-label={state === 'error' ? `${product.label} preview unavailable`
                : `${product.label}, ${label.toLowerCase()} design preview`}>
            {wrapped ? <div className={styles.thumbnailWrap} style={{ aspectRatio: `${width} / ${height}`, background: color }}>
                <canvas ref={canvas} width={Math.max(1, Math.round(width * scale))} height={Math.max(1, Math.round(height * scale))} aria-hidden="true" />
            </div> : <div className={styles.thumbnailObject}>
                <svg viewBox="0 0 520 520" aria-hidden="true">
                    <path d={path} fill={color} fillRule="evenodd" stroke="#282623" strokeWidth="3" strokeLinejoin="round" />
                    <path d={product.seams} fill="none" stroke="#928779" strokeWidth="2" opacity=".65" />
                </svg>
                <canvas ref={canvas} width={Math.max(1, Math.round(width * scale))} height={Math.max(1, Math.round(height * scale))} aria-hidden="true"
                    style={{ position: 'absolute', left: `${left / 5.2}%`, top: `${top / 5.2}%`, width: `${width / 5.2}%`, height: `${height / 5.2}%` }} />
            </div>}
            {state !== 'ready' && <span className={styles.thumbnailMessage}>{state === 'error' ? 'Preview unavailable' : 'Loading preview…'}</span>}
            <span className={styles.thumbnailLabel}>{label}</span>
        </div>
    );
}

export default function ObjectsStudio() {
    const [history, dispatch] = useReducer(historyReducer, { past: [], present: EMPTY_DRAFT, future: [] });
    const draft = history.present;
    function setDraft(update: Draft | ((previous: Draft) => Draft), group?: string) {
        dispatch({ type: 'edit', update, group, time: Date.now() });
    }
    const [archive, setArchive] = useState(STENCILS);
    const [viewOverride, setViewOverride] = useState<{ key: string; show3D: boolean } | null>(null);
    const [selected, setSelected] = useState<string>();
    const [query, setQuery] = useState('');
    const [page, setPage] = useState(0);
    const [status, setStatus] = useState('');
    const [savedDesigns, setSavedDesigns] = useState<LocalDesign[]>([]);
    const [savedOpen, setSavedOpen] = useState(false);
    const [savedPage, setSavedPage] = useState(0);
    const savedPageCount = Math.max(1, Math.ceil(savedDesigns.length / SAVED_PAGE_SIZE));
    const [exporting, setExporting] = useState(false);
    const [preview, setPreview] = useState({ images: new Map<string, HTMLImageElement>(), failed: false });
    const canvas = useRef<HTMLCanvasElement>(null);
    const scratch = useRef<HTMLCanvasElement>(null);
    const drag = useRef<{ pointer: number; id: string; offsetX: number; offsetY: number }>(null);
    const product = PRODUCTS[draft.product];
    const placement = `${draft.product}:${draft.side}` as const;
    const coverage = getCoverage(draft, draft.product, draft.side);
    const wrapped = coverage === 'all-over';
    const viewKey = `${draft.product}:${wrapped ? 'wrap' : 'flat'}`;
    // A continuous print is easier to understand on the object itself.
    // Manual view choices last until the product or wrap mode changes.
    const show3D = viewOverride?.key === viewKey ? viewOverride.show3D : wrapped;
    const [left, top, areaWidth, height] = getArea(draft, draft.product, draft.side);
    const width = wrapped ? areaWidth * 2 : areaWidth;
    const path = draft.side === 'back' && draft.product === 'shirt' ? PRODUCTS.shirt.back : product.path;
    const [minLeft, minTop, maxWidth, maxHeight] = product.bounds;
    const layers = wrapped ? getWrapLayers(draft, draft.product) : draft.designs[placement] ?? EMPTY_LAYERS;
    const active = layers.find(layer => layer.id === selected);
    const assetKey = [...new Set(layers.map(layer => layer.asset))].sort().join(' ');
    const matches = archive.filter(asset => asset.name.toLowerCase().includes(query.trim().toLowerCase()));
    const pageCount = Math.max(1, Math.ceil(matches.length / PAGE_SIZE));
    const layerLimit = wrapped ? MAX_WRAP_LAYERS : MAX_LAYERS;
    const atLimit = layers.length >= layerLimit;

    useEffect(() => {
        setViewOverride(previous => previous?.key === viewKey ? previous : null);
    }, [viewKey]);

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
            if (latest) {
                dispatch({ type: 'restore', draft: latest.draft });
                setStatus('Latest local design restored.');
            }
        } catch {
            setStatus('The saved design could not be restored.');
        }
    }, []);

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

    function updateLayer(id: string, changes: Partial<Layer>) {
        editLayers(previous => previous.map(layer => layer.id === id ? { ...layer, ...changes } : layer), id + Object.keys(changes).join());
    }

    function addLayer(asset: string) {
        if (atLimit) return;
        const layer = { id: crypto.randomUUID(), asset, color: INKS[layers.length % INKS.length], x: 50, y: 50, size: 58, rotation: 0 };
        editLayers(previous => [...previous, layer]);
        setSelected(layer.id);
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
            setSavedOpen(true);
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

    return (
        <main className={styles.shell}>
            <header className={styles.header}>
                <Link href="/gallery">← SVG gallery</Link>
                <div className={styles.actions}>
                    <button disabled={!history.past.length} title="Undo the last change" onClick={() => {
                        dispatch({ type: 'undo' }); setStatus('Change undone.');
                    }}>Back · Undo</button>
                    <button disabled={!history.future.length} title="Redo the last undone change" onClick={() => {
                        dispatch({ type: 'redo' }); setStatus('Change restored.');
                    }}>Reverse · Redo</button>
                    <button onClick={save}>Save design</button>
                    <button className={styles.primary} onClick={download} disabled={!layers.length || exporting}>
                        {exporting ? 'Exporting…' : 'Export artwork PNG'}
                    </button>
                </div>
            </header>
            <p className={styles.saveStatus} role="status">{status || (preview.failed ? 'Some stencils could not load.' : '')}</p>
            <div className={styles.title}>
                <h1>GABAYET <em>Objects</em></h1>
                <p>Compose with Mateo Gabayet’s original stencil archive.</p>
            </div>
            <details className={styles.savedDesigns} open={savedOpen} onToggle={event => setSavedOpen(event.currentTarget.open)}>
                <summary>My designs · {savedDesigns.length}</summary>
                <p>Private drafts saved in this browser only. Nothing is published to the Collective Archive.</p>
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
            <div className={styles.workspace}>
                <section className={styles.archive} aria-labelledby="archive-heading">
                    <h2 id="archive-heading">Shape archive</h2>
                    <button className={styles.addRandom} disabled={atLimit} onClick={addRandom}>Add random</button>
                    <input aria-label="Search shapes" type="search" placeholder="Search by stencil name" value={query}
                        onChange={event => { setQuery(event.target.value); setPage(0); }} />
                    <div className={styles.tiles}>
                        {matches.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE).map(asset =>
                            <StencilTile key={asset.id} asset={asset} onAdd={() => addLayer(asset.id)} disabled={atLimit} />
                        )}
                    </div>
                    {matches.length ? (
                        <div className={styles.pagination}>
                            <button disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</button>
                            <span>{page + 1} / {pageCount}</span>
                            <button disabled={page + 1 >= pageCount} onClick={() => setPage(page + 1)}>Next</button>
                        </div>
                    ) : <p>No matching stencils.</p>}
                </section>
                <section className={styles.product} aria-label="Product editor">
                    <fieldset className={styles.choices}>
                    <legend>Object</legend>
                    <div className={styles.products} aria-label="Product">
                        {(Object.keys(PRODUCTS) as Product[]).map(key => (
                            <button key={key} aria-pressed={key === draft.product} onClick={() => {
                                setDraft({ ...draft, product: key, side: 'front' });
                                setSelected(undefined);
                                setStatus('');
                            }}>{PRODUCTS[key].label}</button>
                        ))}
                    </div>
                    </fieldset>
                    <fieldset className={styles.choices}>
                        <legend>Printing method</legend>
                        <select aria-label="Printing method"
                            value={draft.methods?.[draft.product] ?? (coverage === 'all-over' && draft.product !== 'mug' ? 'all-over' : PRODUCT_METHODS[draft.product][0])}
                            onChange={event => {
                                const method = event.target.value as PrintMethod;
                                if (method === 'all-over') setViewOverride(null);
                                setDraft(previous => ({
                                    ...withCoverage(previous, method === 'all-over' ? 'all-over'
                                        : coverage === 'all-over' && previous.product !== 'mug' ? 'standard' : coverage),
                                    methods: { ...previous.methods, [previous.product]: method },
                                }));
                            }}>
                            {PRODUCT_METHODS[draft.product].map(method => <option key={method} value={method}>{PRINT_METHODS[method]}</option>)}
                        </select>
                    </fieldset>
                    <p className={styles.note}>Print methods are preview options. Availability and prices follow the chosen supplier product.</p>
                    <fieldset className={styles.choices}>
                    <legend>Print coverage</legend>
                    <div className={styles.previewOptions}>
                        <div className={styles.actions} role="group" aria-label="Coverage">
                            {(Object.keys(COVERAGE_LABELS) as Coverage[]).map(choice => (
                                <button key={choice} aria-pressed={coverage === choice} onClick={() => chooseCoverage(choice)}>
                                    {COVERAGE_LABELS[choice]}
                                </button>
                            ))}
                        </div>
                    </div>
                    </fieldset>
                    <div className={styles.viewToolbar}>
                        <div className={styles.actions} role="group" aria-label="Product view">
                            <button aria-pressed={show3D} onClick={() => setViewOverride({ key: viewKey, show3D: true })}>3D object</button>
                            <button aria-pressed={!show3D} onClick={() => setViewOverride({ key: viewKey, show3D: false })}>
                                {wrapped ? 'Flat wrap' : '2D object'}
                            </button>
                        </div>
                    </div>
                    {wrapped && <p className={styles.note}>{show3D
                        ? 'All-over print · See the design on the object. Choose Flat wrap for precise placement or seam editing.'
                        : 'Flat wrap · Edit the full print surface here, then select 3D object to see it on the product.'}</p>}
                    {show3D ? <GarmentPreview draft={draft} selected={selected}
                        onSelect={setSelected} onChange={updateLayer}
                        onSide={side => setDraft(previous => ({ ...previous, side }))} /> : <div className={styles.stage}
                            style={wrapped ? { aspectRatio: `${width} / ${height}`, marginBlock: '22px' } : undefined}>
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
                            onLostPointerCapture={() => { drag.current = null; }} />
                    </div>}
                    <div className={styles.options}>
                        <div className={styles.actions} aria-label="Product color">
                            {COLORS.map((color, index) => (
                                <button key={color} className={styles.swatch} style={{ background: color }}
                                    aria-label={COLOR_NAMES[index]} title={COLOR_NAMES[index]}
                                    aria-pressed={(draft.colors[draft.product] ?? COLORS[0]) === color}
                                    onClick={() => {
                                        setDraft({ ...draft, colors: { ...draft.colors, [draft.product]: color } });
                                        setStatus('');
                                    }} />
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
                    <p className={styles.note}>
                        {coverage === 'all-over' ? 'One continuous wrap · Left and right edges join around the object.'
                            : 'Preview coverage · The artwork clips at the print boundary.'}
                    </p>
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
                <section className={styles.inspector} aria-labelledby="layers-heading">
                    <h2 id="layers-heading">Layers</h2>
                    {layers.length ? (
                        <div className={styles.actions} role="group" aria-label="Randomize">
                            <button onClick={() => shuffle('layout')}>Shuffle layout</button>
                            <button onClick={() => shuffle('inks')}>Shuffle inks</button>
                            <button onClick={() => shuffle('both')}>Shuffle both</button>
                        </div>
                    ) : <button onClick={() => shuffle('both')}>Start with 3 shapes</button>}
                    {atLimit && <p>{layerLimit}-layer limit reached.</p>}
                    {!layers.length && <p>Choose a stencil to add your first layer.</p>}
                    <ol className={styles.layers} aria-label="Layers, top to bottom">
                        {[...layers].reverse().map((layer, index) => (
                            <li key={layer.id}>
                                <button aria-pressed={selected === layer.id} onClick={() => setSelected(layer.id)}>
                                    <span className={styles.ink} style={{ background: layer.color }} />
                                    {layers.length - index}. {STENCILS.find(asset => asset.id === layer.asset)?.name}
                                </button>
                                <button type="button" disabled={atLimit}
                                    aria-label={`Duplicate layer ${layers.length - index}`}
                                    onClick={() => duplicateLayer(layer)}>Duplicate</button>
                            </li>
                        ))}
                    </ol>
                    {active && <div className={styles.controls}>
                        <label>Ink <input type="color" value={active.color}
                            onChange={event => updateLayer(active.id, { color: event.target.value })} /></label>
                        {([
                            ['Horizontal position', 'x', 0, 100, '%'],
                            ['Vertical position', 'y', 0, 100, '%'],
                            ['Scale', 'size', 8, MAX_SCALE, '%'],
                            ['Rotation', 'rotation', -180, 180, '°'],
                        ] as const).map(([label, key, min, max, unit]) => (
                            <label key={key}>
                                <span>{label} <span aria-hidden="true">{active[key]}{unit}</span></span>
                                <input type="range" aria-label={label} min={min} max={max} value={active[key]}
                                    onChange={event => updateLayer(active.id, { [key]: event.target.valueAsNumber })} />
                            </label>
                        ))}
                        <div className={styles.actions}>
                            <button disabled={layers.at(-1)?.id === active.id} onClick={() => reorder(active.id, 1)}>Raise</button>
                            <button disabled={layers[0]?.id === active.id} onClick={() => reorder(active.id, -1)}>Lower</button>
                            <button onClick={() => {
                                editLayers(previous => previous.filter(layer => layer.id !== active.id));
                                setSelected(undefined);
                            }}>Remove</button>
                        </div>
                    </div>}
                </section>
            </div>
            <footer className={styles.footer}>
                <p>{coverage === 'all-over'
                    ? 'PNG exports the continuous wrap. Production requires the supplier’s panel templates.'
                    : 'PNG contains transparent artwork for the current placement. Production dimensions require a supplier template.'}</p>
            </footer>
        </main>
    );
}

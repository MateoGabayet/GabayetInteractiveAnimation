export const PRODUCTS = {
    shirt: {
        label: 'T-shirt',
        path: 'M191 68 91 99 36 199 126 245 155 192 155 452 365 452 365 192 394 245 484 199 429 99 329 68 Q260 126 191 68Z',
        back: 'M191 68 91 99 36 199 126 245 155 192 155 452 365 452 365 192 394 245 484 199 429 99 329 68 Q260 95 191 68Z',
        seams: 'M155 440H365 M47 188 132 231 M473 188 388 231',
        area: [180, 153, 160, 207],
        bounds: [156, 126, 208, 314],
        full: [36, 68, 448, 384],
    },
    hoodie: {
        label: 'Hoodie',
        path: 'M174 116 Q175 29 260 29 Q345 29 346 116 L410 136 465 438 394 452 360 238 360 473 160 473 160 238 126 452 55 438 110 136Z',
        seams: 'M174 116Q260 168 346 116 M260 29V140 M160 449H360 M190 439V386L218 350H302L330 386V439Z',
        area: [179, 157, 162, 156],
        bounds: [164, 150, 192, 299],
        full: [55, 29, 410, 444],
    },
    pants: {
        label: 'Sweatpants',
        path: 'M124 49H396L414 153 391 476H285L260 235 235 476H129L106 153Z',
        seams: 'M117 90H403 M123 111Q146 134 165 130 M397 111Q374 134 355 130 M128 454H237 M283 454H393',
        area: [137, 156, 91, 238],
        bounds: [129, 145, 107, 309],
        full: [106, 49, 308, 427],
    },
    mug: {
        label: 'Mug',
        path: 'M365 175H413Q478 175 478 237V267Q478 335 399 345H365V308H398Q440 302 440 268V234Q440 211 409 211H365Z M66 143H365V349Q365 389 216 389Q66 389 66 349Z',
        seams: 'M66 152Q216 175 365 152',
        area: [88, 169, 257, 170],
        bounds: [70, 166, 291, 186],
        full: [66, 143, 412, 246],
    },
    tote: {
        label: 'Tote',
        path: 'M150 166V123C150 19 370 19 370 123V166H428L413 452Q260 475 107 452L92 166Z M181 166H339V123C339 58 181 58 181 123Z',
        seams: 'M93 181H427 M120 195 132 442Q260 459 388 442L400 195',
        area: [145, 203, 230, 200],
        bounds: [109, 183, 302, 261],
        full: [92, 44, 336, 420],
    },
} as const;

export type Product = keyof typeof PRODUCTS;
export type Side = 'front' | 'back';
export type Layer = {
    id: string;
    asset: string;
    color: string;
    x: number;
    y: number;
    size: number;
    rotation: number;
};

export const COLORS = ['#f4efe5', '#292728', '#a8a394'] as const;
export const INKS = ['#df432c', '#2447bd', '#ebaf37', '#232323', '#faf6eb'];
export const MAX_LAYERS = 24;
export const MAX_WRAP_LAYERS = MAX_LAYERS * 2;
export const MAX_SCALE = 240;
export const MIN_AREA_SIZE = 48;
export type Area = readonly [left: number, top: number, width: number, height: number];
export type Coverage = 'standard' | 'oversized' | 'all-over';
export type PrintMethod = 'dtg' | 'dtf' | 'all-over' | 'sublimation';
export const PRINT_METHODS: Record<PrintMethod, string> = {
    dtg: 'Direct-to-garment', dtf: 'Direct-to-film', 'all-over': 'All-over cut & sew', sublimation: 'Sublimation',
};
export const PRODUCT_METHODS: Record<Product, PrintMethod[]> = {
    shirt: ['dtg', 'dtf', 'all-over'], hoodie: ['dtg', 'dtf', 'all-over'],
    pants: ['dtg', 'dtf', 'all-over'], tote: ['dtg', 'dtf', 'all-over'], mug: ['sublimation'],
};
export const COVERAGE_LABELS: Record<Coverage, string> = {
    standard: 'Standard', oversized: 'Oversized', 'all-over': 'All-over',
};
export const DRAFT_KEY = 'gabayet-objects-v1';
export type Placement = `${Product}:${Side}`;
export type Draft = {
    remixOf?: string;
    product: Product;
    side: Side;
    colors: Partial<Record<Product, string>>;
    designs: Partial<Record<Placement, Layer[]>>;
    areas?: Partial<Record<Placement, Area>>;
    coverages?: Partial<Record<Placement, Coverage>>;
    methods?: Partial<Record<Product, PrintMethod>>;
    wraps?: Partial<Record<Product, Layer[]>>;
};

export const EMPTY_DRAFT: Draft = { product: 'shirt', side: 'front', colors: {}, designs: {} };

// A new studio starts with the immersive garment. Saved designs keep their original coverage.
export function newStudioDraft(): Draft {
    return { ...EMPTY_DRAFT, colors: {}, designs: {}, wraps: { shirt: [] },
        coverages: { 'shirt:front': 'all-over', 'shirt:back': 'all-over' }, methods: { shirt: 'all-over' } };
}

export function getCoverage(draft: Draft, product: Product, side: Side): Coverage {
    if (draft.coverages?.[`${product}:front`] === 'all-over' || draft.coverages?.[`${product}:back`] === 'all-over') return 'all-over';
    const key: Placement = `${product}:${side}`;
    const area = draft.areas?.[key];
    return draft.coverages?.[key] ?? (area?.some((value, index) => value !== PRODUCTS[product].area[index]) ? 'oversized' : 'standard');
}

export function getWrapLayers(draft: Draft, product: Product): Layer[] {
    if (draft.wraps?.[product]) return draft.wraps[product]!;
    const [, , width, height] = PRODUCTS[product].full;
    const scale = Math.min(width, height) / Math.min(width * 2, height);
    return (['front', 'back'] as Side[]).flatMap((side, index) =>
        (draft.designs[`${product}:${side}`] ?? []).map(layer => ({
            ...layer, id: `${side}-${layer.id}`, x: (layer.x + index * 100) / 2,
            size: Math.max(8, layer.size * scale),
        })),
    );
}

export function clearArtwork(draft: Draft, product: Product = draft.product): Draft {
    const designs = {
        ...draft.designs,
        [`${product}:front`]: [],
        [`${product}:back`]: [],
    } as Draft['designs'];
    return draft.wraps
        ? { ...draft, designs, wraps: { ...draft.wraps, [product]: [] } }
        : { ...draft, designs };
}

export function withCoverage(draft: Draft, coverage: Coverage): Draft {
    const { product, side } = draft;
    const wasWrapped = getCoverage(draft, product, side) === 'all-over';
    const coverages = { ...draft.coverages, [`${product}:${side}`]: coverage };
    if (coverage === 'all-over' || wasWrapped) {
        coverages[`${product}:front`] = coverage;
        coverages[`${product}:back`] = coverage;
    }
    return {
        ...draft, coverages,
        wraps: coverage === 'all-over' ? { ...draft.wraps, [product]: getWrapLayers(draft, product) } : draft.wraps,
    };
}

export function validLayers(layers: unknown, assets: Set<string>, maximum: number): layers is Layer[] {
    return Array.isArray(layers) && layers.length <= maximum
        && layers.every(layer => layer && typeof layer.id === 'string' && assets.has(layer.asset)
            && /^#[0-9a-f]{6}$/i.test(layer.color)
            && [layer.x, layer.y, layer.size, layer.rotation].every(Number.isFinite)
            && layer.x >= 0 && layer.x <= 100 && layer.y >= 0 && layer.y <= 100
            && layer.size >= 8 && layer.size <= MAX_SCALE && Math.abs(layer.rotation) <= 180)
        && new Set(layers.map(layer => layer.id)).size === layers.length;
}

export function getArea(draft: Draft, product: Product, side: Side): Area {
    const template = PRODUCTS[product];
    const coverage = getCoverage(draft, product, side);
    if (coverage === 'all-over') return template.full;
    if (coverage === 'standard') return template.area;
    return draft.areas?.[`${product}:${side}`] ?? template.bounds;
}

export function fitArea(area: Area, bounds: Area): Area {
    const [minLeft, minTop, maxWidth, maxHeight] = bounds;
    const width = Math.min(maxWidth, Math.max(MIN_AREA_SIZE, area[2]));
    const height = Math.min(maxHeight, Math.max(MIN_AREA_SIZE, area[3]));
    const left = Math.max(minLeft, Math.min(area[0], minLeft + maxWidth - width));
    const top = Math.max(minTop, Math.min(area[1], minTop + maxHeight - height));
    return [left, top, width, height];
}

export function readDraft(raw: string, assets: Set<string>): Draft {
    const saved = JSON.parse(raw);
    if (saved.version !== 1 || !Object.hasOwn(PRODUCTS, saved.product)
        || !['front', 'back'].includes(saved.side)) throw Error('Invalid draft');
    const areas: NonNullable<Draft['areas']> = {};
    const coverages: NonNullable<Draft['coverages']> = {};
    const methods: NonNullable<Draft['methods']> = {};
    const draft: Draft = { ...EMPTY_DRAFT, product: saved.product, side: saved.side, colors: {}, designs: {}, areas, coverages, methods, wraps: {} };
    if (saved.remixOf !== undefined) {
        if (typeof saved.remixOf !== 'string' || !PUBLIC_ID.test(saved.remixOf)) throw Error('Invalid remix source');
        draft.remixOf = saved.remixOf;
    }
    for (const product of Object.keys(PRODUCTS) as Product[]) {
        const color = saved.colors?.[product];
        if (COLORS.some(option => option === color)) draft.colors[product] = color;
        if (PRODUCT_METHODS[product].includes(saved.methods?.[product])) methods[product] = saved.methods[product];
        for (const side of ['front', 'back'] as Side[]) {
            const placement: Placement = `${product}:${side}`;
            const layers: Layer[] = saved.designs?.[placement] ?? [];
            if (!validLayers(layers, assets, MAX_LAYERS)) {
                throw Error('Invalid layers');
            }
            draft.designs[placement] = layers;
            const area = saved.areas?.[placement];
            if (Array.isArray(area) && area.length === 4 && area.every(Number.isInteger)) {
                areas[placement] = fitArea([area[0], area[1], area[2], area[3]], PRODUCTS[product].bounds);
            }
            const coverage = saved.coverages?.[placement];
            if (typeof coverage === 'string' && Object.hasOwn(COVERAGE_LABELS, coverage)) coverages[placement] = coverage as Coverage;
        }
        const wrap = saved.wraps?.[product];
        if (wrap !== undefined) {
            if (!validLayers(wrap, assets, MAX_WRAP_LAYERS)) throw Error('Invalid wrap layers');
            draft.wraps![product] = wrap;
        } else if (getCoverage(draft, product, 'front') === 'all-over') {
            draft.wraps![product] = getWrapLayers(draft, product);
        }
    }
    return draft;
}

export type History = { past: Draft[]; present: Draft; future: Draft[]; group?: string; time?: number };
export type HistoryAction =
    | { type: 'edit'; update: Draft | ((draft: Draft) => Draft); group?: string; time: number; continuous?: boolean }
    | { type: 'undo' }
    | { type: 'redo' }
    | { type: 'restore'; draft: Draft };

export function historyReducer(history: History, action: HistoryAction): History {
    if (action.type === 'restore') return { past: [], present: action.draft, future: [] };
    if (action.type === 'undo') {
        if (!history.past.length) return history;
        return { past: history.past.slice(0, -1), present: history.past.at(-1)!, future: [history.present, ...history.future] };
    }
    if (action.type === 'redo') {
        if (!history.future.length) return history;
        return { past: [...history.past, history.present], present: history.future[0], future: history.future.slice(1) };
    }
    const present = typeof action.update === 'function' ? action.update(history.present) : action.update;
    if (present === history.present) return history;
    const grouped = history.past.length > 0 && action.group && action.group === history.group
        && (action.continuous || action.time - (history.time ?? 0) < 400);
    return {
        past: grouped ? history.past : [...history.past, history.present].slice(-60),
        present, future: [], group: action.group, time: action.time,
    };
}


// Local snapshots are private to this browser. Public archive IDs will be
// allocated by a shared server-side store, not by this local numbering.
export const LOCAL_DESIGNS_KEY = 'gabayet-objects-local-designs-v1';
export const MAX_LOCAL_DESIGNS = 100;
export type LocalDesign = { id: string; savedAt: string | null; draft: Draft; name?: string; category?: string };

export function readLocalDesigns(raw: string | null, legacy: string | null, assets: Set<string>): LocalDesign[] {
    if (raw === null) {
        return legacy === null ? [] : [{ id: 'legacy', savedAt: null, draft: readDraft(legacy, assets) }];
    }
    const saved = JSON.parse(raw);
    if (saved?.version !== 1 || !Array.isArray(saved.entries) || saved.entries.length > MAX_LOCAL_DESIGNS) {
        throw Error('Invalid saved designs');
    }
    const ids = new Set<string>();
    return saved.entries.map((entry: LocalDesign) => {
        if (!entry || typeof entry.id !== 'string' || !entry.id || ids.has(entry.id)
            || (entry.savedAt !== null && (typeof entry.savedAt !== 'string' || !Number.isFinite(Date.parse(entry.savedAt))))
            || !entry.draft || typeof entry.draft !== 'object') throw Error('Invalid saved design');
        ids.add(entry.id);
        const normalized = { id: entry.id, savedAt: entry.savedAt, draft: readDraft(JSON.stringify({ ...entry.draft, version: 1 }), assets) } as LocalDesign;
        if (typeof entry.name === 'string' && entry.name.length <= 80) normalized.name = entry.name;
        if (typeof entry.category === 'string' && entry.category.length <= 80) normalized.category = entry.category;
        return normalized;
    });
}

export function appendLocalDesign(entries: LocalDesign[], draft: Draft, id: string, savedAt: string, assets: Set<string>): LocalDesign[] {
    if (entries.length >= MAX_LOCAL_DESIGNS) throw Error('Local design library is full');
    return readLocalDesigns(JSON.stringify({ version: 1, entries: [...entries, { id, savedAt, draft }] }), null, assets);
}

export const PUBLIC_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export type PublicEntry = { id: string; number: string; draft: Draft };

export function readPublicEntry(row: unknown, assets: Set<string>): PublicEntry {
    if (!row || typeof row !== 'object') throw Error('Invalid archive entry');
    const value = row as Record<string, unknown>;
    if (typeof value.id !== 'string' || !PUBLIC_ID.test(value.id)
        || typeof value.object_number !== 'string' || !/^[1-9][0-9]*$/.test(value.object_number)) {
        throw Error('Invalid archive identity');
    }
    return { id: value.id, number: value.object_number, draft: readDraft(JSON.stringify(value.composition), assets) };
}

export function publicationSnapshot(raw: unknown, assets: Set<string>): { composition: Draft & { version: 1 }; remixOf: string | null } {
    const serialized = JSON.stringify(raw);
    if (!serialized || new TextEncoder().encode(serialized).length > 262144) throw Error('Composition is too large');
    const draft = readDraft(serialized, assets);
    const { product, side } = draft;
    const cleanLayers = (layers: Layer[]) => layers.map((layer, index) => ({
        id: `layer-${index + 1}`, asset: layer.asset, color: layer.color,
        x: layer.x, y: layer.y, size: layer.size, rotation: layer.rotation,
    }));
    const composition: Draft & { version: 1 } = {
        version: 1, product, side, colors: {}, designs: {}, areas: {}, coverages: {}, methods: {}, wraps: {},
    };
    if (draft.colors[product]) composition.colors[product] = draft.colors[product];
    if (draft.methods?.[product]) composition.methods![product] = draft.methods[product];
    for (const face of ['front', 'back'] as Side[]) {
        const placement: Placement = `${product}:${face}`;
        composition.designs[placement] = cleanLayers(draft.designs[placement] ?? []);
        if (draft.areas?.[placement]) composition.areas![placement] = [...draft.areas[placement]!];
        if (draft.coverages?.[placement]) composition.coverages![placement] = draft.coverages[placement];
    }
    if (draft.wraps?.[product]) composition.wraps![product] = cleanLayers(draft.wraps[product]!);
    return { composition, remixOf: draft.remixOf ?? null };
}

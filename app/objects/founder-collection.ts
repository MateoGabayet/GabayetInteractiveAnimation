import { STENCILS } from '../../lib/assets.ts';
import type { Draft, Layer, LocalDesign } from './design';

type CollectionCategory = 'Monochromatic' | 'Chromatic' | 'Dense compositions' | 'Minimalist' | 'Experimental';
type CollectionSpec = { name: string; category: CollectionCategory; palette: string[]; base: string; front: number; back: number; coverage: 'standard' | 'oversized' | 'all-over' };

export const FOUNDER_COLLECTION_VERSION = 'founder-collection-v1';
export const FOUNDER_COLLECTION_SPECS: readonly CollectionSpec[] = [
    { name: 'Carbon', category: 'Monochromatic', palette: ['#111111', '#F5F1E8'], base: '#f4efe5', front: 1, back: 1, coverage: 'standard' },
    { name: 'Negative', category: 'Monochromatic', palette: ['#F5F1E8', '#111111'], base: '#292728', front: 1, back: 1, coverage: 'standard' },
    { name: 'Graphite', category: 'Monochromatic', palette: ['#252525', '#777777', '#C5C5C5'], base: '#a8a394', front: 1, back: 2, coverage: 'oversized' },
    { name: 'Cobalt', category: 'Monochromatic', palette: ['#14245C', '#264AC5', '#E9EDF4'], base: '#f4efe5', front: 2, back: 1, coverage: 'standard' },
    { name: 'Frequency', category: 'Chromatic', palette: ['#2345D5', '#F35A20', '#F5BD35'], base: '#f4efe5', front: 2, back: 2, coverage: 'standard' },
    { name: 'Acid', category: 'Chromatic', palette: ['#C9F43D', '#131313', '#7036B5'], base: '#292728', front: 2, back: 2, coverage: 'oversized' },
    { name: 'Pulse', category: 'Chromatic', palette: ['#D92B43', '#F6A8BD', '#F1E7D7'], base: '#f4efe5', front: 2, back: 1, coverage: 'standard' },
    { name: 'Spectrum', category: 'Chromatic', palette: ['#009F9D', '#F37636', '#ECD14E', '#222222'], base: '#f4efe5', front: 2, back: 2, coverage: 'oversized' },
    { name: 'Overload', category: 'Dense compositions', palette: ['#171717', '#F5F1E8', '#C63232', '#2448B8'], base: '#f4efe5', front: 8, back: 8, coverage: 'oversized' },
    { name: 'Interference', category: 'Dense compositions', palette: ['#123F36', '#25DA92', '#111111'], base: '#292728', front: 7, back: 6, coverage: 'all-over' },
    { name: 'Distortion', category: 'Dense compositions', palette: ['#552B74', '#2842B7', '#DF79A8'], base: '#292728', front: 8, back: 7, coverage: 'all-over' },
    { name: 'Feedback', category: 'Dense compositions', palette: ['#B22C20', '#EB792C', '#E1B744', '#201B19'], base: '#292728', front: 8, back: 8, coverage: 'oversized' },
    { name: 'Silence', category: 'Minimalist', palette: ['#F5F1E8', '#222222'], base: '#f4efe5', front: 1, back: 0, coverage: 'standard' },
    { name: 'Interval', category: 'Minimalist', palette: ['#D4CAB4', '#82725D'], base: '#a8a394', front: 1, back: 1, coverage: 'standard' },
    { name: 'Signal', category: 'Minimalist', palette: ['#F4F1E8', '#2346C4'], base: '#f4efe5', front: 1, back: 1, coverage: 'oversized' },
    { name: 'Reduction', category: 'Minimalist', palette: ['#1C1C1C', '#BDBDBD'], base: '#292728', front: 1, back: 1, coverage: 'standard' },
    { name: 'Phase Shift', category: 'Experimental', palette: ['#1545B5', '#F0B629', '#F2EEE2'], base: '#f4efe5', front: 3, back: 3, coverage: 'all-over' },
    { name: 'Synesthesia', category: 'Experimental', palette: ['#EF6E99', '#F2762B', '#653BA5'], base: '#f4efe5', front: 4, back: 3, coverage: 'all-over' },
    { name: 'Loop', category: 'Experimental', palette: ['#174D46', '#9EAD79', '#E1D6B9'], base: '#a8a394', front: 3, back: 4, coverage: 'all-over' },
    { name: 'Afterhours', category: 'Experimental', palette: ['#10131D', '#344FC2', '#D1F94A'], base: '#292728', front: 4, back: 3, coverage: 'all-over' },
];

const pools = {
    tall: STENCILS.filter(entry => { const [width, height] = entry.viewBox.split(' ').slice(2).map(Number); return height / width > 1.18; }),
    wide: STENCILS.filter(entry => { const [width, height] = entry.viewBox.split(' ').slice(2).map(Number); return width / height > 1.18; }),
    balanced: STENCILS.filter(entry => { const [width, height] = entry.viewBox.split(' ').slice(2).map(Number); return Math.abs(width / height - 1) <= .18; }),
};

function assetFor(seed: number, role: keyof typeof pools, used: Set<string>) {
    const pool = pools[role].length ? pools[role] : STENCILS;
    for (let offset = 0; offset < pool.length; offset++) {
        const candidate = pool[(seed + offset) % pool.length];
        if (!used.has(candidate.id)) return candidate.id;
    }
    return STENCILS[seed % STENCILS.length].id;
}

function layerFor(spec: CollectionSpec, designIndex: number, side: 'front' | 'back', index: number, used: Set<string>): Layer {
    const role = index % 3 === 0 ? 'tall' : index % 3 === 1 ? 'wide' : 'balanced';
    const asset = assetFor(designIndex * 29 + (side === 'back' ? 113 : 0) + index * 17, role, used);
    used.add(asset);
    const x = spec.coverage === 'all-over'
        ? (side === 'front' ? 18 : 62) + ((designIndex * 11 + index * 13) % 22)
        : 23 + ((designIndex * 17 + (side === 'back' ? 19 : 0) + index * 23) % 55);
    const y = 18 + ((designIndex * 19 + index * 29 + (side === 'back' ? 11 : 0)) % 65);
    const size = spec.category === 'Minimalist' ? 34 + (index % 2) * 8 : spec.category === 'Dense compositions' ? 38 + ((index * 7) % 28) : spec.category === 'Experimental' ? 48 + ((index * 11) % 55) : 42 + ((index * 9) % 28);
    const rotation = ((designIndex * 31 + index * 47 + (side === 'back' ? 23 : 0)) % 121) - 60;
    return { id: `${FOUNDER_COLLECTION_VERSION}-${designIndex + 1}-${side}-${index + 1}`, asset, color: spec.palette[index % spec.palette.length], x, y, size: Math.min(180, size), rotation };
}

function draftFor(spec: CollectionSpec, designIndex: number): Draft {
    const used = new Set<string>();
    const front = Array.from({ length: spec.front }, (_, index) => layerFor(spec, designIndex, 'front', index, used));
    const back = Array.from({ length: spec.back }, (_, index) => layerFor(spec, designIndex, 'back', index, used));
    const coverages = { 'shirt:front': spec.coverage, 'shirt:back': spec.coverage } as Draft['coverages'];
    const areas = spec.coverage === 'oversized' ? { 'shirt:front': [156, 126, 208, 314] as const, 'shirt:back': [156, 126, 208, 314] as const } : {};
    return { product: 'shirt', side: 'front', colors: { shirt: spec.base }, designs: { 'shirt:front': front, 'shirt:back': back }, areas, coverages, methods: { shirt: spec.coverage === 'all-over' ? 'all-over' : 'dtg' }, wraps: { shirt: spec.coverage === 'all-over' ? [...front, ...back] : [] } };
}

export function generateFounderCollection(now = new Date().toISOString()): LocalDesign[] {
    return FOUNDER_COLLECTION_SPECS.map((spec, index) => ({ id: `${FOUNDER_COLLECTION_VERSION}-${String(index + 1).padStart(2, '0')}`, name: spec.name, category: spec.category, savedAt: now, draft: draftFor(spec, index) }));
}

export function mergeFounderCollection(entries: LocalDesign[], now = new Date().toISOString()) {
    const generated = generateFounderCollection(now);
    const existing = new Set(entries.map(entry => entry.id));
    const additions = generated.filter(entry => !existing.has(entry.id));
    return { entries: [...entries, ...additions], added: additions.length, skipped: generated.length - additions.length };
}

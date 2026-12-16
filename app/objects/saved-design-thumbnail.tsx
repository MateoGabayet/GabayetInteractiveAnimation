'use client';

import { useEffect, useRef, useState } from 'react';
import { loadStencil } from '../../lib/assets';
import { COLORS, PRODUCTS, getArea, getCoverage, getWrapLayers } from './design';
import type { Draft, Layer, Side } from './design';
import { drawLayers } from './render';
import styles from './studio.module.css';

const EMPTY_LAYERS: Layer[] = [];

export default function SavedDesignThumbnail({ draft }: { draft: Draft }) {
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


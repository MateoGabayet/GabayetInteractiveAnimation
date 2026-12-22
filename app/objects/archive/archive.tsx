'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ASSET_IDS } from '../../../lib/assets';
import { PRODUCTS, readPublicEntry } from '../design';
import type { PublicEntry } from '../design';
import styles from '../studio.module.css';
import { BasketButton, useBasket } from '../basket';
import ArchiveGarmentViewer from './archive-garment-viewer';
import ArchiveMockupPair from './archive-mockup-pair';

type ArchiveCardEntry = { entry: PublicEntry; previewStatus: string; frontPreviewUrl: string | null; backPreviewUrl: string | null };
type ArchiveState = { kind: 'loading' | 'error' | 'ready'; entries: ArchiveCardEntry[]; hasMore: boolean };
const PAGE_SIZE = 12;

export default function Archive() {
    const [page, setPage] = useState(0);
    const [retry, setRetry] = useState(0);
    const [viewerEntry, setViewerEntry] = useState<PublicEntry | null>(null);
    const [state, setState] = useState<ArchiveState>({ kind: 'loading', entries: [], hasMore: false });

    useEffect(() => {
        const controller = new AbortController();
        setState({ kind: 'loading', entries: [], hasMore: false });
        async function load() {
            try {
                const response = await fetch(`/api/objects/archive?offset=${page * PAGE_SIZE}&limit=${PAGE_SIZE}`, {
                    signal: controller.signal,
                    cache: 'no-store',
                });
                if (!response.ok) throw Error('Archive request failed');
                const payload = await response.json() as { entries?: Array<Record<string, unknown>>; hasMore?: boolean };
                if (!Array.isArray(payload.entries)) throw Error('Invalid archive response');
                const entries = payload.entries.map(row => ({
                    entry: readPublicEntry(row, ASSET_IDS),
                    previewStatus: typeof row.preview_status === 'string' ? row.preview_status : 'pending',
                    frontPreviewUrl: typeof row.front_preview_url === 'string' ? row.front_preview_url : null,
                    backPreviewUrl: typeof row.back_preview_url === 'string' ? row.back_preview_url : null,
                }));
                if (!controller.signal.aborted) setState({ kind: 'ready', entries, hasMore: payload.hasMore === true });
            } catch {
                if (!controller.signal.aborted) setState({ kind: 'error', entries: [], hasMore: false });
            }
        }
        void load();
        return () => controller.abort();
    }, [page, retry]);

    return <main className={styles.shell}>
        <header className={styles.header}>
            <nav className={styles.archiveNav} aria-label="Objects navigation">
                <Link href="/objects">← Create an object</Link>
                <Link href="/gallery">SVG gallery</Link>
                <Link className={styles.publishLink} href="/objects/founder">Publish a composition ↗</Link>
                <BasketButton />
            </nav>
        </header>
        <div className={styles.title}>
            <h1>Collective <em>Archive</em></h1>
            <p>A growing collection of compositions made with Mateo Gabayet’s original stencil archive.</p>
        </div>
        <section aria-label="Public compositions" className={styles.publicArchive}>
            {state.kind === 'loading' && <p role="status">Loading the archive…</p>}
            {state.kind === 'error' && <div role="alert">
                <p>The archive could not be loaded. Check the database connection and try again.</p>
                <button onClick={() => setRetry(value => value + 1)}>Retry</button>
            </div>}
            {state.kind === 'ready' && <>
                {state.entries.length === 0 ? <div className={styles.archiveEmpty}>
                    <p role="status">{page === 0 ? 'The archive is connected. No published compositions yet.' : 'No more compositions on this page.'}</p>
                    <div className={styles.archiveNav} style={{ justifyContent: 'center' }}>
                        <Link href="/objects">Create a composition</Link>
                        {page === 0 && <Link className={styles.publishLink} href="/objects/founder">Publish a saved design ↗</Link>}
                    </div>
                </div> : <ul className={styles.publicGrid}>
                        {state.entries.map(({ entry, previewStatus, frontPreviewUrl, backPreviewUrl }) => <li key={entry.id}>
                            <button type="button" className={styles.archivePreviewTrigger}
                                onClick={() => setViewerEntry(entry)} aria-label={`Inspect OBJECT No. ${entry.number.padStart(6, '0')} in 3D`}>
                                <ArchiveMockupPair frontUrl={frontPreviewUrl} backUrl={backPreviewUrl} status={previewStatus} />
                                <span className={styles.archiveInspectLabel}>Inspect in 3D ↗</span>
                            </button>
                            <div className={styles.designMeta}>
                                <strong>OBJECT No. {entry.number.padStart(6, '0')}</strong>
                                <p>{PRODUCTS[entry.draft.product].label}</p>
                                <Link href={`/objects/remix/${entry.id}`} target="_blank" rel="noopener noreferrer">Open & remix ↗</Link>
                                <ArchiveActions entry={entry} />
                            </div>
                        </li>)}
                </ul>}
                {(page > 0 || state.hasMore) && <div className={styles.pagination}>
                    <button disabled={page === 0} onClick={() => setPage(value => value - 1)}>Previous</button>
                    <span>Page {page + 1}</span>
                    <button disabled={!state.hasMore} onClick={() => setPage(value => value + 1)}>Next</button>
                </div>}
            </>}
        </section>
        {viewerEntry && <ArchiveGarmentViewer draft={viewerEntry.draft} number={viewerEntry.number} onClose={() => setViewerEntry(null)} />}
    </main>;
}

function ArchiveActions({ entry }: { entry: PublicEntry }) {
    const { configure } = useBasket();
    return <div className={styles.archiveActions}>
        <button type="button" onClick={() => configure(entry.draft, 'archive', entry.number)}>Shop this design</button>
        <button type="button" onClick={() => {
            const text = `Explore OBJECT No. ${entry.number.padStart(6, '0')} in GABAYET Objects: ${window.location.origin}/objects/remix/${entry.id}`;
            if (navigator.share) void navigator.share({ title: 'GABAYET Objects', text });
            else void navigator.clipboard?.writeText(text);
        }}>Share</button>
    </div>;
}

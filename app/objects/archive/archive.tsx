'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ASSET_IDS } from '../../../lib/assets';
import { PRODUCTS, readPublicEntry } from '../design';
import type { PublicEntry } from '../design';
import styles from '../studio.module.css';
import { BasketButton, useBasket } from '../basket';
import ArchiveGarmentViewer from './archive-garment-viewer';
import ArchiveDesktopPreview from './archive-desktop-preview';

type ArchiveCardEntry = { entry: PublicEntry; previewStatus: string; frontPreviewUrl: string | null; backPreviewUrl: string | null };
type ArchiveState = { kind: 'loading' | 'error' | 'ready'; entries: ArchiveCardEntry[]; hasMore: boolean };
const PAGE_SIZE = 12;

export default function Archive() {
    const [page, setPage] = useState(0);
    const [retry, setRetry] = useState(0);
    const [viewerEntry, setViewerEntry] = useState<PublicEntry | null>(null);
    const [founderAuthenticated, setFounderAuthenticated] = useState(false);
    const [removingId, setRemovingId] = useState<string | null>(null);
    const [adminMessage, setAdminMessage] = useState('');
    const [state, setState] = useState<ArchiveState>({ kind: 'loading', entries: [], hasMore: false });

    useEffect(() => {
        fetch('/api/objects/auth', { cache: 'no-store' }).then(response => response.ok ? response.json() : null)
            .then(result => setFounderAuthenticated(result?.authenticated === true)).catch(() => setFounderAuthenticated(false));
    }, []);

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

    async function unpublish(entry: PublicEntry) {
        if (!window.confirm(`Unpublish OBJECT No. ${entry.number.padStart(6, '0')}? It will leave the public archive, while its number and remix lineage are preserved.`)) return;
        setRemovingId(entry.id);
        setAdminMessage('');
        try {
            const response = await fetch('/api/objects/archive/unpublish', {
                method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: entry.id }),
            });
            const result = await response.json();
            if (!response.ok) throw Error(result.error ?? 'The composition could not be unpublished.');
            setState(previous => ({ ...previous, entries: previous.entries.filter(item => item.entry.id !== entry.id) }));
            setAdminMessage(`OBJECT No. ${entry.number.padStart(6, '0')} was unpublished.`);
        } catch (error) {
            setAdminMessage(error instanceof Error ? error.message : 'The composition could not be unpublished.');
        } finally { setRemovingId(null); }
    }

    return <main className={styles.shell}>
        <header className={styles.header}>
            <nav className={styles.archiveNav} aria-label="Objects navigation">
                <Link href="/objects">← Create an object</Link>
                <Link className={styles.publishLink} href="/objects/founder">Publish a composition ↗</Link>
                <BasketButton />
            </nav>
        </header>
        <div className={styles.title}>
            <h1>Collective <em>Archive</em></h1>
            <p>A growing collection of compositions made with Mateo Gabayet’s original stencil archive.</p>
        </div>
        <section aria-label="Public compositions" className={styles.publicArchive}>
            {adminMessage && <p role="status" className={styles.saveStatus}>{adminMessage}</p>}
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
                                <ArchiveDesktopPreview draft={entry.draft} frontUrl={frontPreviewUrl} backUrl={backPreviewUrl} status={previewStatus} />
                                <span className={styles.archiveInspectLabel}>Inspect in 3D ↗</span>
                            </button>
                            <div className={styles.designMeta}>
                                <strong>OBJECT No. {entry.number.padStart(6, '0')}</strong>
                                <p>{PRODUCTS[entry.draft.product].label}</p>
                                <Link href={`/objects/remix/${entry.id}`} target="_blank" rel="noopener noreferrer">Open & remix ↗</Link>
                                <ArchiveActions entry={entry} founderAuthenticated={founderAuthenticated} removing={removingId === entry.id} onUnpublish={() => void unpublish(entry)} />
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

function ArchiveActions({ entry, founderAuthenticated, removing, onUnpublish }: { entry: PublicEntry; founderAuthenticated: boolean; removing: boolean; onUnpublish: () => void }) {
    const { configure } = useBasket();
    return <div className={styles.archiveActions}>
        <button type="button" onClick={() => configure(entry.draft, 'archive', entry.number)}>
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d="M5 8h14l-1 13H6L5 8ZM9 8V6a3 3 0 0 1 6 0v2" /></svg>
            <span>Add to basket</span>
        </button>
        <button type="button" className={styles.archiveIconButton} onClick={() => {
            const text = `Explore OBJECT No. ${entry.number.padStart(6, '0')} in GABAYET Objects: ${window.location.origin}/objects/remix/${entry.id}`;
            if (navigator.share) void navigator.share({ title: 'GABAYET Objects', text });
            else void navigator.clipboard?.writeText(text);
        }} aria-label={`Share OBJECT No. ${entry.number.padStart(6, '0')}`} title="Share design">
            <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d="M12 15V3m-4 4 4-4 4 4M8 9H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1V10a1 1 0 0 0-1-1h-3" /></svg>
            <span className={styles.srOnly}>Share</span>
        </button>
        {founderAuthenticated && <button type="button" className={styles.archiveIconButton} disabled={removing} onClick={onUnpublish}
            aria-label={`Unpublish OBJECT No. ${entry.number.padStart(6, '0')}`} title="Unpublish composition">
            <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d="M4 7h16M9 7V4h6v3m-9 0 1 13h10l1-13M10 11v6m4-6v6" /></svg>
            <span className={styles.srOnly}>Unpublish</span>
        </button>}
    </div>;
}

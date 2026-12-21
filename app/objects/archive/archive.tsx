'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ASSET_IDS } from '../../../lib/assets';
import { PRODUCTS, readPublicEntry } from '../design';
import type { PublicEntry } from '../design';
import styles from '../studio.module.css';
import { BasketButton, useBasket } from '../basket';
import ArchiveGarmentViewer from './archive-garment-viewer';
import ArchiveMockupPair from './archive-mockup-pair';
import GarmentPreview from '../garment-preview';
import type { Draft, Side } from '../design';

type ArchiveState = { kind: 'loading' | 'unconfigured' | 'error' | 'ready'; entries: PublicEntry[]; hasMore: boolean };
type MockupJob = { key: string; draft: Draft; side: Side; attempt: number };
const PAGE_SIZE = 12;
const projectUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const publicKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

export default function Archive() {
    const [page, setPage] = useState(0);
    const [retry, setRetry] = useState(0);
    const [viewerEntry, setViewerEntry] = useState<PublicEntry | null>(null);
    const [mockups, setMockups] = useState<Map<string, string>>(() => new Map());
    const [failedMockups, setFailedMockups] = useState<Set<string>>(() => new Set());
    const [activeMockup, setActiveMockup] = useState<MockupJob | null>(null);
    const mockupQueue = useRef<MockupJob[]>([]);
    const queuedMockups = useRef(new Set<string>());
    const [state, setState] = useState<ArchiveState>({ kind: 'loading', entries: [], hasMore: false });

    useEffect(() => {
        const controller = new AbortController();
        if (!projectUrl || !publicKey) {
            setState({ kind: 'unconfigured', entries: [], hasMore: false });
            return;
        }
        setState({ kind: 'loading', entries: [], hasMore: false });
        async function load() {
            try {
                const url = new URL('/rest/v1/collective_designs', projectUrl);
                if (url.protocol !== 'https:') throw Error('HTTPS required');
                url.searchParams.set('select', 'id,object_number::text,composition');
                url.searchParams.set('status', 'eq.published');
                url.searchParams.set('order', 'object_number.desc');
                url.searchParams.set('offset', String(page * PAGE_SIZE));
                url.searchParams.set('limit', String(PAGE_SIZE + 1));
                const response = await fetch(url, {
                    headers: { apikey: publicKey! },
                    signal: controller.signal,
                    cache: 'no-store',
                });
                if (!response.ok) throw Error('Archive request failed');
                const rows: unknown = await response.json();
                if (!Array.isArray(rows)) throw Error('Invalid archive response');
                const entries = rows.slice(0, PAGE_SIZE).map(row => readPublicEntry(row, ASSET_IDS));
                if (!controller.signal.aborted) setState({ kind: 'ready', entries, hasMore: rows.length > PAGE_SIZE });
            } catch {
                if (!controller.signal.aborted) setState({ kind: 'error', entries: [], hasMore: false });
            }
        }
        void load();
        return () => controller.abort();
    }, [page, retry]);

    const requestMockup = useCallback((key: string, draft: Draft, side: Side) => {
        if (mockups.has(key) || queuedMockups.current.has(key)) return;
        queuedMockups.current.add(key);
        mockupQueue.current.push({ key, draft: { ...draft, side }, side, attempt: 1 });
        setActiveMockup(current => current ?? mockupQueue.current.shift() ?? null);
    }, [mockups]);

    const finishMockup = useCallback((key: string, source: string) => {
        setMockups(current => new Map(current).set(key, source));
        queuedMockups.current.delete(key);
        setActiveMockup(current => current?.key === key ? null : current);
    }, []);

    const failMockup = useCallback((key: string) => {
        setActiveMockup(current => {
            if (!current || current.key !== key) return current;
            queuedMockups.current.delete(key);
            if (current.attempt < 3) mockupQueue.current.push({ ...current, attempt: current.attempt + 1 });
            else setFailedMockups(previous => new Set(previous).add(key));
            return null;
        });
    }, []);

    useEffect(() => {
        if (!activeMockup && mockupQueue.current.length) setActiveMockup(mockupQueue.current.shift()!);
    }, [activeMockup]);

    useEffect(() => {
        if (!activeMockup) return;
        const timeout = window.setTimeout(() => failMockup(activeMockup.key), 12000);
        return () => window.clearTimeout(timeout);
    }, [activeMockup, failMockup]);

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
            {state.kind === 'unconfigured' && <p role="status">The archive database has not been connected in this environment.</p>}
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
                        {state.entries.map(entry => <li key={entry.id}>
                            <button type="button" className={styles.archivePreviewTrigger}
                                onClick={() => setViewerEntry(entry)} aria-label={`Inspect OBJECT No. ${entry.number.padStart(6, '0')} in 3D`}>
                                <ArchiveMockupPair draft={entry.draft} cache={mockups} failed={failedMockups}
                                    request={requestMockup} cacheKey={entry.id} />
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
        {activeMockup && <div className={styles.archiveSnapshotRenderer} aria-hidden="true">
            <GarmentPreview compact draft={activeMockup.draft} selected={undefined}
                onSelect={() => undefined} onChange={() => undefined} onSide={() => undefined}
                onSnapshot={source => finishMockup(activeMockup.key, source)}
                onSnapshotError={() => failMockup(activeMockup.key)} />
        </div>}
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

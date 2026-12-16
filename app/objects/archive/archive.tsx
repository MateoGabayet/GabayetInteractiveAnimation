'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ASSET_IDS } from '../../../lib/assets';
import { PRODUCTS, readDraft } from '../design';
import type { Draft } from '../design';
import SavedDesignThumbnail from '../saved-design-thumbnail';
import styles from '../studio.module.css';

type Entry = { id: string; number: string; draft: Draft };
type ArchiveState = { kind: 'loading' | 'unconfigured' | 'error' | 'ready'; entries: Entry[]; hasMore: boolean };
const PAGE_SIZE = 12;
const projectUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const publicKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

function readEntry(row: unknown): Entry {
    if (!row || typeof row !== 'object') throw Error('Invalid archive entry');
    const value = row as Record<string, unknown>;
    const number = String(value.object_number);
    if (typeof value.id !== 'string' || !/^[0-9a-f-]{36}$/i.test(value.id)
        || !/^[1-9][0-9]*$/.test(number)) throw Error('Invalid archive identity');
    return { id: value.id, number, draft: readDraft(JSON.stringify(value.composition), ASSET_IDS) };
}

export default function Archive() {
    const [page, setPage] = useState(0);
    const [retry, setRetry] = useState(0);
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
                url.searchParams.set('select', 'id,object_number,composition');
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
                const entries = rows.slice(0, PAGE_SIZE).map(readEntry);
                if (!controller.signal.aborted) setState({ kind: 'ready', entries, hasMore: rows.length > PAGE_SIZE });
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
                    <Link href="/objects">Create a composition</Link>
                </div> : <ul className={styles.publicGrid}>
                    {state.entries.map(entry => <li key={entry.id}>
                        <SavedDesignThumbnail draft={entry.draft} />
                        <div className={styles.designMeta}>
                            <strong>OBJECT No. {entry.number.padStart(6, '0')}</strong>
                            <p>{PRODUCTS[entry.draft.product].label}</p>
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
    </main>;
}

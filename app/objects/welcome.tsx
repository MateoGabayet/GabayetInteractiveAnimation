'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ASSET_IDS } from '../../lib/assets';
import { DRAFT_KEY, PRODUCTS, readLocalDesigns, newStudioDraft } from './design';
import type { Draft } from './design';
import { LOCAL_DESIGNS_KEY } from './design';
import { BasketButton } from './basket';
import styles from './welcome.module.css';

type PreviewEntry = { id: string; number: string; front: string | null; back: string | null };

function BlankGarment() {
    return <svg viewBox="0 0 520 520" role="img" aria-label="Blank T-shirt silhouette">
        <path d={PRODUCTS.shirt.path} fill="#f4efe5" stroke="#282623" strokeWidth="2" strokeLinejoin="round" />
        <path d={PRODUCTS.shirt.seams} fill="none" stroke="#928779" strokeWidth="1.5" opacity=".65" />
    </svg>;
}

export default function ObjectsWelcome({ resumeDraft, onStart }: { resumeDraft?: Draft; onStart: (draft: Draft) => void }) {
    const [entries, setEntries] = useState<PreviewEntry[]>([]);
    const [count, setCount] = useState<number>();
    const [slide, setSlide] = useState(0);
    const [resume, setResume] = useState<Draft | undefined>(resumeDraft);

    useEffect(() => {
        setResume(resumeDraft);
    }, [resumeDraft]);

    useEffect(() => {
        try {
            if (resumeDraft) return;
            const saved = readLocalDesigns(localStorage.getItem(LOCAL_DESIGNS_KEY), localStorage.getItem(DRAFT_KEY), ASSET_IDS);
            setResume(saved.at(-1)?.draft);
        } catch {
            setResume(undefined);
        }
    }, [resumeDraft]);

    useEffect(() => {
        const controller = new AbortController();
        fetch('/api/objects/archive?offset=0&limit=8', { signal: controller.signal, cache: 'no-store' })
            .then(response => response.ok ? response.json() as Promise<{ entries?: Array<Record<string, unknown>>; total?: number }> : Promise.reject())
            .then(payload => {
                const next = (payload.entries ?? []).map(row => ({
                    id: typeof row.id === 'string' ? row.id : '',
                    number: typeof row.object_number === 'string' ? row.object_number : '',
                    front: typeof row.front_preview_url === 'string' ? row.front_preview_url : null,
                    back: typeof row.back_preview_url === 'string' ? row.back_preview_url : null,
                })).filter(entry => entry.front || entry.back);
                if (!controller.signal.aborted) {
                    setEntries(next);
                    if (typeof payload.total === 'number') setCount(payload.total);
                }
            })
            .catch(() => { /* The remix option remains available if the archive is offline. */ });
        return () => controller.abort();
    }, []);

    const active = useMemo(() => entries.length ? entries[slide % entries.length] : undefined, [entries, slide]);
    useEffect(() => {
        if (entries.length < 2 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        const timer = window.setInterval(() => setSlide(value => value + 1), 7000);
        return () => window.clearInterval(timer);
    }, [entries.length]);

    return <main className={styles.welcome}>
        <header className={styles.header}>
            <div>
                <p className={styles.eyebrow}>GABAYET</p>
                <h1>Objects</h1>
            </div>
            <nav aria-label="Objects navigation">
                <Link href="/objects/archive">Collective Archive</Link>
                <BasketButton />
            </nav>
        </header>
        <section className={styles.intro}>
            <p className={styles.eyebrow}>Compose your own object</p>
            <h2>Compose. <em>Remix.</em> Make it yours.</h2>
            <p>{count === undefined ? 'The Founder Collection' : `${count} published compositions in the Founder Collection`}</p>
        </section>
        <section className={styles.choices} aria-label="Choose how to begin">
            <button type="button" className={styles.choice} onClick={() => onStart(newStudioDraft())}>
                <span className={styles.preview}><BlankGarment /></span>
                <span className={styles.choiceCopy}><strong>START FROM ZERO</strong><small>A blank garment and a fresh composition.</small></span>
            </button>
            <Link className={styles.choice} href="/objects/archive">
                <span className={`${styles.preview} ${styles.archivePreview}`}>
                    {active ? <span className={styles.pair}>
                        {active.front ? <img src={active.front} alt="Published front garment preview" /> : <BlankGarment />}
                        {active.back ? <img src={active.back} alt="Published back garment preview" /> : <BlankGarment />}
                    </span> : <BlankGarment />}
                </span>
                <span className={styles.choiceCopy}><strong>START REMIXING</strong><small>Explore published compositions and make one yours.</small></span>
            </Link>
        </section>
        {resume && <button type="button" className={styles.resume} onClick={() => onStart(resume)}>Resume your last design ↗</button>}
        <footer><Link href="/objects/archive">Browse the Collective Archive ↗</Link></footer>
    </main>;
}

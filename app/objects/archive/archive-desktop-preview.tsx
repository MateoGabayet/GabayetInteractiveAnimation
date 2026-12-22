'use client';

import { useEffect, useRef, useState } from 'react';
import GarmentPreview from '../garment-preview';
import type { Draft } from '../design';
import styles from '../studio.module.css';
import ArchiveMockupPair from './archive-mockup-pair.tsx';

type Props = { draft: Draft; frontUrl: string | null; backUrl: string | null; status: string };

export default function ArchiveDesktopPreview({ draft, frontUrl, backUrl, status }: Props) {
    const host = useRef<HTMLSpanElement>(null);
    const [desktop, setDesktop] = useState(false);
    const [visible, setVisible] = useState(false);
    const [engaged, setEngaged] = useState(false);
    const [failed, setFailed] = useState(false);

    useEffect(() => {
        const query = window.matchMedia('(min-width: 1051px) and (pointer: fine)');
        const update = () => setDesktop(query.matches);
        update();
        query.addEventListener('change', update);
        return () => query.removeEventListener('change', update);
    }, []);

    useEffect(() => {
        const element = host.current;
        if (!element || typeof IntersectionObserver === 'undefined') {
            setVisible(true);
            return;
        }
        const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { rootMargin: '160px' });
        observer.observe(element);
        return () => observer.disconnect();
    }, []);

    useEffect(() => {
        const onVisibility = () => { if (document.visibilityState !== 'visible') setEngaged(false); };
        document.addEventListener('visibilitychange', onVisibility);
        return () => document.removeEventListener('visibilitychange', onVisibility);
    }, []);

    const interactive = desktop && visible && engaged && !failed;
    return <span ref={host} className={styles.archiveDesktopPreview}
        onMouseEnter={() => setEngaged(true)} onMouseLeave={() => setEngaged(false)}
        onFocus={() => setEngaged(true)} onBlur={() => setEngaged(false)}>
        {interactive ? <span className={styles.archiveLivePreview} aria-label="Interactive garment preview">
            <GarmentPreview compact draft={draft} selected={undefined} onSelect={() => undefined}
                onChange={() => undefined} onSide={() => undefined} onSnapshotError={() => setFailed(true)} />
        </span> : <ArchiveMockupPair frontUrl={frontUrl} backUrl={backUrl} status={status} />}
    </span>;
}

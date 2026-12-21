'use client';

import { useEffect, useRef } from 'react';
import type { Draft, Side } from '../design';
import styles from '../studio.module.css';

type Props = {
    draft: Draft;
    cache: ReadonlyMap<string, string>;
    request: (key: string, draft: Draft, side: Side) => void;
    cacheKey: string;
    failed: ReadonlySet<string>;
};

export default function ArchiveMockupPair({ draft, cache, request, cacheKey, failed }: Props) {
    const host = useRef<HTMLSpanElement>(null);
    useEffect(() => {
        const sides: Side[] = ['front', 'back'];
        const enqueue = () => sides.forEach(side => {
            const key = `${cacheKey}:${side}`;
            if (!cache.has(key) && !failed.has(key)) request(key, draft, side);
        });
        const target = host.current;
        if (!target || !('IntersectionObserver' in window)) { enqueue(); return; }
        const observer = new IntersectionObserver(entries => {
            if (!entries.some(entry => entry.isIntersecting)) return;
            observer.disconnect();
            enqueue();
        }, { rootMargin: '240px' });
        observer.observe(target);
        return () => observer.disconnect();
    }, [cache, cacheKey, draft, failed, request]);

    return <span ref={host} className={styles.archivePair}>
        {(['front', 'back'] as Side[]).map(side => {
            const source = cache.get(`${cacheKey}:${side}`);
            return <span className={styles.archiveMockup} key={side}>
                {source ? <img src={source} alt={`${side} T-shirt garment mockup`} /> : failed.has(`${cacheKey}:${side}`)
                    ? <span className={styles.archiveMockupLoading}>Preview unavailable</span>
                    : <span className={styles.archiveMockupLoading}>Preparing {side} view…</span>}
                <small>{side === 'front' ? 'Front' : 'Back'}</small>
            </span>;
        })}
    </span>;
}

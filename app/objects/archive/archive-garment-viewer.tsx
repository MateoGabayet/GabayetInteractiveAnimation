'use client';

import { useEffect, useState } from 'react';
import GarmentPreview from '../garment-preview';
import type { Draft, Side } from '../design';
import styles from '../studio.module.css';

type Props = { draft: Draft; number: string; onClose: () => void };

export default function ArchiveGarmentViewer({ draft, number, onClose }: Props) {
    const [side, setSide] = useState<Side>(draft.side);

    useEffect(() => {
        const previous = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
        window.addEventListener('keydown', onKeyDown);
        return () => {
            document.body.style.overflow = previous;
            window.removeEventListener('keydown', onKeyDown);
        };
    }, [onClose]);

    return <div className={styles.archiveViewerBackdrop} role="presentation" onMouseDown={event => {
        if (event.target === event.currentTarget) onClose();
    }}>
        <section className={styles.archiveViewer} role="dialog" aria-modal="true" aria-label={`OBJECT No. ${number.padStart(6, '0')} garment preview`}>
            <header className={styles.archiveViewerHeader}>
                <div>
                    <strong>OBJECT No. {number.padStart(6, '0')}</strong>
                    <p>Interactive garment preview</p>
                </div>
                <button type="button" onClick={onClose} aria-label="Close garment preview">×</button>
            </header>
            <div className={styles.archiveViewerCanvas}>
                <GarmentPreview compact allowTouchOrbit draft={{ ...draft, side }} selected={undefined}
                    onSelect={() => undefined} onChange={() => undefined} onSide={setSide} />
            </div>
            <div className={styles.archiveViewerControls} role="group" aria-label="Garment view">
                <button type="button" onClick={() => setSide('front')} aria-pressed={side === 'front'}>Front</button>
                <button type="button" onClick={() => setSide('back')} aria-pressed={side === 'back'}>Back</button>
                <span>Drag to rotate</span>
            </div>
        </section>
    </div>;
}

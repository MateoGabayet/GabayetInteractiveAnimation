'use client';

import { useEffect, useState } from 'react';
import { createManufacturingFiles, type ManufacturingFile, type ManufacturingOutput } from './manufacturing';
import type { Draft } from './design';
import styles from './studio.module.css';

function fileName(file: ManufacturingFile) {
    return `gabayet-printful-${file.placement.key}-${file.placement.width}x${file.placement.height}.png`;
}

export default function ManufacturingPreview({ draft, onClose }: { draft: Draft; onClose: () => void }) {
    const [output, setOutput] = useState<ManufacturingOutput>();
    const [error, setError] = useState('');
    const [urls, setUrls] = useState<string[]>([]);

    useEffect(() => {
        let current = true;
        createManufacturingFiles(draft).then(result => {
            if (!current) return;
            setOutput(result);
            setUrls(result.files.map(file => URL.createObjectURL(file.blob)));
        }).catch(() => { if (current) setError('Manufacturing preview could not be generated.'); });
        return () => { current = false; };
    }, [draft]);

    useEffect(() => () => urls.forEach(url => URL.revokeObjectURL(url)), [urls]);

    return (
        <div className={styles.modalBackdrop} role="presentation" onClick={onClose}>
            <section className={styles.manufacturingModal} role="dialog" aria-modal="true" aria-labelledby="manufacturing-heading" onClick={event => event.stopPropagation()}>
                <button className={styles.modalClose} onClick={onClose} aria-label="Close manufacturing preview">×</button>
                <p className={styles.eyebrow}>Local inspection only</p>
                <h2 id="manufacturing-heading">Manufacturing files</h2>
                {error && <p role="alert">{error}</p>}
                {!output && !error && <p role="status">Rendering exact Printful panel dimensions…</p>}
                {output && <>
                    <p className={styles.manufacturingWarning}><strong>Not production-certified.</strong> {output.certificationBlockers.join(' ')}</p>
                    <p className={styles.note}>{output.profile ? `${output.profile.productName} · variant ${output.profile.variantId} · profile ${output.profile.version}` : 'No verified Printful profile for this editor product.'}</p>
                    <div className={styles.manufacturingGrid}>
                        {output.files.map((file, index) => <article key={file.placement.key} className={styles.manufacturingFile}>
                            <img src={urls[index]} alt={`${file.placement.key} manufacturing preview`} />
                            <strong>{file.placement.key}</strong>
                            <small>{file.placement.width} × {file.placement.height}px · {file.placement.dpi} DPI</small>
                            <small>{file.mapping === 'verified' ? 'Placement mapping verified' : 'Placement mapping not verified'}</small>
                            <a className={styles.downloadManufacturing} href={urls[index]} download={fileName(file)}>Download PNG</a>
                        </article>)}
                    </div>
                </>}
            </section>
        </div>
    );
}

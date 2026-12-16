'use client';

import { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { createCalibrationFiles, createManufacturingFiles, type ManufacturingFile, type ManufacturingOutput } from './manufacturing';
import type { Draft } from './design';
import styles from './studio.module.css';

const GarmentPreview = dynamic(() => import('./garment-preview'), { ssr: false, loading: () => <p>Loading 3D preview…</p> });

function fileName(file: ManufacturingFile) {
    return `gabayet-printful-${file.placement.key}-${file.placement.width}x${file.placement.height}.png`;
}

export default function ManufacturingPreview({ draft, onClose }: { draft: Draft; onClose: () => void }) {
    const [output, setOutput] = useState<ManufacturingOutput>();
    const [error, setError] = useState('');
    const [urls, setUrls] = useState<string[]>([]);
    const [calibrationUrls, setCalibrationUrls] = useState<string[]>([]);
    const [seamMode, setSeamMode] = useState(false);
    const [compare3D, setCompare3D] = useState(false);
    const [calibrationBusy, setCalibrationBusy] = useState(false);

    useEffect(() => {
        let current = true;
        createManufacturingFiles(draft).then(result => {
            if (!current) return;
            setOutput(result);
            setUrls(result.files.map(file => URL.createObjectURL(file.blob)));
        }).catch(() => { if (current) setError('Manufacturing preview could not be generated.'); });
        return () => { current = false; };
    }, [draft]);

    useEffect(() => () => [...urls, ...calibrationUrls].forEach(url => URL.revokeObjectURL(url)), [urls, calibrationUrls]);

    async function exportCalibration() {
        setCalibrationBusy(true);
        const files = await createCalibrationFiles(draft);
        setCalibrationUrls(previous => {
            previous.forEach(url => URL.revokeObjectURL(url));
            return files.map(file => URL.createObjectURL(file.blob));
        });
        setCalibrationBusy(false);
    }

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
                    <div className={styles.inspectionToolbar}>
                        <button type="button" aria-pressed={seamMode} onClick={() => setSeamMode(value => !value)}>{seamMode ? 'Hide seam alignment' : 'Inspect seam alignment'}</button>
                        {output.profile?.productId === 1414 && <button type="button" onClick={exportCalibration} disabled={calibrationBusy}>{calibrationBusy ? 'Preparing calibration…' : 'Export calibration set'}</button>}
                        <span>{seamMode ? 'Printful template references shown' : 'Panel files shown without guides'}</span>
                    </div>
                    {calibrationUrls.length > 0 && <div className={styles.calibrationLinks}>
                        <strong>Calibration files</strong>
                        {output.files.map((file, index) => <a key={file.placement.key} href={calibrationUrls[index]} download={`gabayet-printful-1414-calibration-${file.placement.key}.png`}>{file.placement.key}</a>)}
                    </div>}
                    {seamMode && <p className={styles.note}>Compare each exported panel with the supplier reference below. The reference shows the safe area; this is not a seam-mapping certification.</p>}
                    <div className={styles.manufacturingGrid}>
                        {output.files.map((file, index) => <article key={file.placement.key} className={styles.manufacturingFile}>
                            <div className={styles.manufacturingImage}>
                                <img src={urls[index]} alt={`${file.placement.key} manufacturing preview`} />
                            </div>
                            {seamMode && file.placement.templateImageUrl && <div className={styles.templateReference}>
                                <img src={file.placement.templateImageUrl} alt={`${file.placement.key} Printful template reference`} />
                                <small>Printful template reference · safe area shown by Printful</small>
                            </div>}
                            <strong>{file.placement.key}</strong>
                            <small>{file.placement.width} × {file.placement.height}px · {file.placement.dpi} DPI</small>
                            <small>Template {file.placement.templateId} · {file.placement.compositionViewport.flipX ? 'mirrored candidate orientation' : 'template orientation'}</small>
                            <small>{file.mapping === 'verified' ? 'Placement mapping verified' : 'Placement mapping not verified'}</small>
                            <a className={styles.downloadManufacturing} href={urls[index]} download={fileName(file)}>Download PNG</a>
                        </article>)}
                    </div>
                    {seamMode && output.profile?.productId === 1414 && <div className={styles.comparisonGrid}>
                        <button type="button" aria-pressed={compare3D} onClick={() => setCompare3D(value => !value)}>{compare3D ? 'Hide 3D comparison' : 'Show 3D comparison'}</button>
                        {compare3D && <div className={styles.garmentComparison}>
                            <p className={styles.eyebrow}>3D garment preview</p>
                            <GarmentPreview draft={draft} onSelect={() => undefined} onChange={() => undefined} onSide={() => undefined} />
                            <p className={styles.note}>Visual comparison only; the 3D UV surface is not a Printful cut-and-sew template.</p>
                        </div>}
                    </div>}
                </>}
            </section>
        </div>
    );
}

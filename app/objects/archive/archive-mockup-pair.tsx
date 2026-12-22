'use client';

import styles from '../studio.module.css';

type Props = {
    frontUrl: string | null;
    backUrl: string | null;
    status: string;
};

export default function ArchiveMockupPair({ frontUrl, backUrl, status }: Props) {
    return <span className={styles.archivePair}>
        {(['front', 'back'] as const).map(side => {
            const source = side === 'front' ? frontUrl : backUrl;
            return <span className={styles.archiveMockup} key={side}>
                {source ? <img src={source} alt={`${side} T-shirt garment mockup`} loading="lazy" />
                    : <span className={styles.archiveMockupLoading}>{status === 'failed' ? 'Preview unavailable' : 'Preview pending'}</span>}
                <small>{side === 'front' ? 'Front' : 'Back'}</small>
            </span>;
        })}
    </span>;
}

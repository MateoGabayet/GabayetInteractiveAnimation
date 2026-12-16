import type { Metadata } from 'next';
import Archive from './archive';

export const metadata: Metadata = { title: 'Collective Archive · GABAYET Objects' };

export default function ArchivePage() {
    return <Archive />;
}

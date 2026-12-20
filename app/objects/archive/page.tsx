import type { Metadata } from 'next';
import Archive from './archive';
import { BasketProvider } from '../basket';

export const metadata: Metadata = { title: 'Collective Archive · GABAYET Objects' };

export default function ArchivePage() {
    return <BasketProvider><Archive /></BasketProvider>;
}

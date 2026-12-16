import type { Metadata } from 'next';
import ObjectsStudio from './studio';

export const metadata: Metadata = { title: 'GABAYET Objects' };

export default function ObjectsPage() {
    return <ObjectsStudio />;
}

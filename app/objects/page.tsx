import type { Metadata } from 'next';
import ObjectsEntry from './entry';
import { BasketProvider } from './basket';

export const metadata: Metadata = { title: 'GABAYET Objects' };

export default function ObjectsPage() {
    return <BasketProvider><ObjectsEntry /></BasketProvider>;
}

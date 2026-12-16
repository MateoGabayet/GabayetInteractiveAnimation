import type { Metadata } from 'next';
import FounderPublisher from './publisher';

export const metadata: Metadata = { title: 'Founder publishing · GABAYET Objects', robots: { index: false, follow: false } };

export default function FounderPage() {
    return <FounderPublisher />;
}

import { objectsPreviewOnly } from '../../lib/objects-release-mode';
import type { Metadata } from 'next';
import ObjectsStudio from './studio';
import { BasketProvider } from './basket';

export const metadata: Metadata = { title: 'GABAYET Objects' };

export default function ObjectsPage() {
    return <BasketProvider><ObjectsStudio previewOnly={objectsPreviewOnly()} /></BasketProvider>;
}

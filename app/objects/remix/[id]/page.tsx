import { objectsPreviewOnly } from '../../../../lib/objects-release-mode';
import { notFound } from 'next/navigation';
import Link from 'next/link';
import { getPublicComposition } from '../../../../lib/objects-server';
import ObjectsStudio from '../../studio';
import { BasketProvider } from '../../basket';

export const metadata = { title: 'Remix · GABAYET Objects' };

export default async function RemixPage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params;
    let entry;
    try { entry = await getPublicComposition(id); }
    catch {
        return <main className="modal"><h1>The composition could not be loaded.</h1>
            <p>Your saved designs have not changed. Please try again.</p><Link href="/objects/archive">Return to the Collective Archive</Link></main>;
    }
    if (!entry) notFound();
    return <BasketProvider><ObjectsStudio previewOnly={objectsPreviewOnly()} key={entry.id} initialDraft={{ ...entry.draft, remixOf: entry.id }} sourceNumber={entry.number} /></BasketProvider>;
}

import { getCheckoutCountries } from '../../../../../lib/checkout-server';
import { objectsPreviewOnly, previewDisabledResponse } from '../../../../../lib/objects-release-mode';

export const dynamic = 'force-dynamic';

export async function GET() {
    if (objectsPreviewOnly()) return previewDisabledResponse();
    try {
        return Response.json({ countries: await getCheckoutCountries() }, { headers: { 'Cache-Control': 'no-store' } });
    } catch {
        return Response.json({ error: 'The delivery country list could not be loaded.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
    }
}

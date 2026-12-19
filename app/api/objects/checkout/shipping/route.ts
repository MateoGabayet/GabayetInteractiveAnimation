import { getShippingQuote } from '../../../../../lib/checkout-server';
import { objectsPreviewOnly, previewDisabledResponse } from '../../../../../lib/objects-release-mode';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
    if (objectsPreviewOnly()) return previewDisabledResponse();
    try {
        if (request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') return Response.json({ error: 'A JSON request is required.' }, { status: 415 });
        const input = await request.json() as { productId?: number; variantId?: number; destination?: { countryCode?: string; stateCode?: string; city?: string; postalCode?: string } };
        const destination = input.destination;
        if (typeof input.productId !== 'number' || !Number.isInteger(input.productId)
            || typeof input.variantId !== 'number' || !Number.isInteger(input.variantId) || !destination
            || typeof destination.countryCode !== 'string' || typeof destination.city !== 'string' || typeof destination.postalCode !== 'string') {
            return Response.json({ error: 'Select a T-shirt variant and delivery destination.' }, { status: 422 });
        }
        const productId = input.productId;
        const variantId = input.variantId;
        const rates = await getShippingQuote(productId, variantId, {
            countryCode: destination.countryCode.toUpperCase(), stateCode: destination.stateCode?.toUpperCase(), city: destination.city.trim(), postalCode: destination.postalCode.trim(),
        });
        return Response.json({ rates }, { headers: { 'Cache-Control': 'no-store' } });
    } catch {
        return Response.json({ error: 'The shipping quotation could not be retrieved.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
    }
}

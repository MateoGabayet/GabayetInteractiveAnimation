import { getCheckoutCatalog } from '../../../../../lib/checkout-server';

export const dynamic = 'force-dynamic';

export async function GET() {
    try {
        return Response.json(await getCheckoutCatalog(), { headers: { 'Cache-Control': 'no-store' } });
    } catch {
        return Response.json({ error: 'The Printful catalog could not be loaded in development mode.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
    }
}

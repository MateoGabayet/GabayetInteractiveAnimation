import { getCheckoutCatalog } from '../../../../../lib/checkout-server';

export const dynamic = 'force-dynamic';

export async function GET() {
    try {
        const catalog = await getCheckoutCatalog();
        const products = catalog.products.map(product => ({
            ...product, variants: product.variants.map(({ manufacturingPrice: _internal, ...variant }) => variant),
        }));
        return Response.json({ ...catalog, products }, { headers: { 'Cache-Control': 'no-store' } });
    } catch {
        return Response.json({ error: 'The Printful catalog could not be loaded in development mode.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
    }
}

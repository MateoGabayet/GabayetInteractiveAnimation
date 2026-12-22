import { ASSET_IDS } from '../../../../../lib/assets';
import { basketCheckoutHandler } from '../../../../../lib/basket-checkout-server';
import { getCheckoutCatalog, getCheckoutCountries, getShippingQuote } from '../../../../../lib/checkout-server';
import { createPurchasePublicationHandlers } from '../../../../../lib/purchase-publication-server';
import { createStoredDevelopmentMockupPreview, readDevelopmentMockupTask } from '../../../../../lib/printful-mockup-server';
import { objectsPreviewOnly, previewDisabledResponse } from '../../../../../lib/objects-release-mode';
import { stripeCheckoutConfigured, stripeCheckoutHandlers } from '../../../../../lib/stripe-checkout-server';
import { objectRoutePath } from '../../../../../lib/objects-route-path';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const purchasePublicationHandlers = createPurchasePublicationHandlers({
    stripeSecretKey: process.env.STRIPE_SECRET_KEY ?? '',
    supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL ?? '',
    supabaseSecretKey: process.env.SUPABASE_SECRET_KEY ?? '',
    origin: process.env.OBJECTS_APP_ORIGIN ?? '',
}, { assets: ASSET_IDS });

function message(error: unknown) { return error instanceof Error ? error.message : 'Manufacturer preview unavailable.'; }
function mockupStatus(error: unknown) {
    const text = message(error);
    if (text.includes('rate limit')) return 429;
    if (text.includes('Explicit artwork authorization')) return 403;
    if (typeof error === 'object' && error && 'status' in error && typeof error.status === 'number' && error.status === 429) return 429;
    return 400;
}
function checkoutStatus(error: unknown) {
        return error instanceof Error && 'status' in error && typeof (error as { status?: unknown }).status === 'number'
        ? (error as { status: number }).status : 503;
}
function disabled() { return previewDisabledResponse(); }
function route(request: Request) { return objectRoutePath(request, '/api/objects/checkout'); }

async function catalog() {
    try {
        const value = await getCheckoutCatalog();
        const products = value.products.map(product => ({ ...product, variants: product.variants.map(({ manufacturingPrice: _internal, ...variant }) => variant) }));
        return Response.json({ ...value, products }, { headers: { 'Cache-Control': 'no-store' } });
    } catch {
        return Response.json({ error: 'The Printful catalog could not be loaded in development mode.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
    }
}

async function countries() {
    try { return Response.json({ countries: await getCheckoutCountries() }, { headers: { 'Cache-Control': 'no-store' } }); }
    catch { return Response.json({ error: 'The delivery country list could not be loaded.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } }); }
}

async function shipping(request: Request) {
    try {
        if (request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') return Response.json({ error: 'A JSON request is required.' }, { status: 415 });
        const input = await request.json() as { productId?: number; variantId?: number; destination?: { countryCode?: string; stateCode?: string; city?: string; postalCode?: string } };
        const destination = input.destination;
        if (typeof input.productId !== 'number' || !Number.isInteger(input.productId) || typeof input.variantId !== 'number' || !Number.isInteger(input.variantId) || !destination || typeof destination.countryCode !== 'string' || typeof destination.city !== 'string' || typeof destination.postalCode !== 'string') return Response.json({ error: 'Select a T-shirt variant and delivery destination.' }, { status: 422 });
        const rates = await getShippingQuote(input.productId, input.variantId, { countryCode: destination.countryCode.toUpperCase(), stateCode: destination.stateCode?.toUpperCase(), city: destination.city.trim(), postalCode: destination.postalCode.trim() });
        return Response.json({ rates }, { headers: { 'Cache-Control': 'no-store' } });
    } catch { return Response.json({ error: 'The shipping quotation could not be retrieved.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } }); }
}

async function mockup(request: Request) {
    try {
        if (request.method === 'GET') {
            const taskKey = new URL(request.url).searchParams.get('taskKey') ?? '';
            return Response.json(await readDevelopmentMockupTask(taskKey));
        }
        const form = await request.formData();
        const productId = Number(form.get('productId'));
        const variantId = Number(form.get('variantId'));
        const authorized = form.get('authorized') === 'true';
        if (!authorized) return Response.json({ error: 'Explicit artwork authorization is required.' }, { status: 403 });
        const placementValues = form.getAll('placements');
        const placements = placementValues.length === 1 && typeof placementValues[0] === 'string' ? JSON.parse(placementValues[0]) as unknown : placementValues;
        const files = form.getAll('artwork');
        if (!Array.isArray(placements) || placements.length !== files.length || files.some(value => !(value instanceof File))) return Response.json({ error: 'A complete manufacturing artwork set is required.' }, { status: 422 });
        const uploads = await Promise.all(files.map(async (value, index) => ({ type: typeof placements[index] === 'string' ? placements[index] : '', bytes: await (value as File).arrayBuffer() })));
        const result = await createStoredDevelopmentMockupPreview({ productId, variantId, uploads, authorized });
        return Response.json({ task: result.task, cached: result.cached });
    } catch (error) { return Response.json({ error: message(error) }, { status: mockupStatus(error) }); }
}

export async function GET(request: Request) {
    if (objectsPreviewOnly()) return disabled();
    switch (route(request)) {
        case 'catalog': return catalog();
        case 'countries': return countries();
        case 'mockup': return mockup(request);
        case 'result': try { return await stripeCheckoutHandlers.checkoutStatus(request); } catch { return Response.json({ error: 'The test checkout status could not be verified.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } }); }
        case 'status': return Response.json({ enabled: stripeCheckoutConfigured({ secretKey: process.env.STRIPE_SECRET_KEY ?? '', webhookSecret: process.env.STRIPE_WEBHOOK_SECRET ?? '', supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL ?? '', supabaseSecretKey: process.env.SUPABASE_SECRET_KEY ?? '', origin: process.env.OBJECTS_APP_ORIGIN ?? '', taxEnabled: process.env.STRIPE_TAX_ENABLED === 'true' }) }, { headers: { 'Cache-Control': 'no-store' } });
        default: return Response.json({ error: 'Unknown checkout route.' }, { status: 404 });
    }
}

export async function POST(request: Request) {
    if (objectsPreviewOnly()) return disabled();
    try {
        switch (route(request)) {
            case 'basket-quote': return await basketCheckoutHandler.quote(request);
            case 'basket-session': return await basketCheckoutHandler.session(request);
            case 'publish': return await purchasePublicationHandlers.publish(request);
            case 'session': return await stripeCheckoutHandlers.createSession(request);
            case 'shipping': return shipping(request);
            case 'mockup': return mockup(request);
            case 'webhook': return await stripeCheckoutHandlers.webhook(request);
            default: return Response.json({ error: 'Unknown checkout route.' }, { status: 404 });
        }
    } catch (error) {
        const fallback = route(request) === 'basket-quote' || route(request) === 'basket-session' ? 'The basket checkout could not be created.' : 'The test checkout could not be created.';
        return Response.json({ error: error instanceof Error ? error.message : fallback }, { status: checkoutStatus(error), headers: { 'Cache-Control': 'no-store' } });
    }
}

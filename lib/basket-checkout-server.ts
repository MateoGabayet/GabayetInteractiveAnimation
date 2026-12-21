import 'server-only';
import { randomBytes } from 'node:crypto';
import { getCheckoutCatalog, getShippingQuoteForItems, type ShippingDestination } from './checkout-server';
import { checkoutTotalCents, launchRetailPrice, type LaunchCoverage } from './checkout-pricing';
import { stripeMode } from './stripe-security';

const STRIPE_API = 'https://api.stripe.com/v1/checkout/sessions';
const providers = new Set(['printful']);

export type BasketCheckoutItemInput = {
    id?: unknown; provider?: unknown; productId?: unknown; variantId?: unknown; coverage?: unknown;
    quantity?: unknown; composition?: unknown; shippingRateId?: unknown; archiveConsent?: unknown;
};
export type BasketCheckoutInput = { idempotencyKey?: unknown; destination?: unknown; items?: unknown };
export type BasketQuoteLine = { id: string; productId: number; variantId: number; unitPrice: string; quantity: number; shippingGroupId: string; shipping: { id: string; name: string; rate: string; currency: string; minDeliveryDays?: number; maxDeliveryDays?: number }[] };

function fail(message: string): never { throw Object.assign(new Error(message), { status: 422 }); }
function destination(value: unknown): ShippingDestination {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return fail('Enter a delivery destination.');
    const raw = value as Record<string, unknown>;
    const result = { countryCode: typeof raw.countryCode === 'string' ? raw.countryCode.trim().toUpperCase() : '', stateCode: typeof raw.stateCode === 'string' ? raw.stateCode.trim().toUpperCase() : undefined, city: typeof raw.city === 'string' ? raw.city.trim() : '', postalCode: typeof raw.postalCode === 'string' ? raw.postalCode.trim() : '' };
    if (!result.countryCode || !result.city || !result.postalCode) return fail('Enter a delivery destination.');
    return result;
}

export async function validateBasket(input: BasketCheckoutInput) {
    if (!Array.isArray(input.items) || input.items.length < 1 || input.items.length > 50) return fail('Add at least one product to the bag.');
    const catalog = await getCheckoutCatalog();
    const where = destination(input.destination);
    const lines: BasketQuoteLine[] = [];
    const quoteInputs = new Map<string, Array<{ productId: number; variantId: number; quantity: number }>>();
    for (const raw of input.items as BasketCheckoutItemInput[]) {
        if (!raw || typeof raw !== 'object' || !providers.has(String(raw.provider))) return fail('This supplier is not enabled for checkout yet.');
        if (typeof raw.id !== 'string' || !/^[A-Za-z0-9_-]{1,100}$/.test(raw.id)) return fail('Invalid basket line.');
        if (!Number.isInteger(raw.productId) || !Number.isInteger(raw.variantId)) return fail('Select an available product variant.');
        if (!['standard', 'oversized', 'all-over'].includes(String(raw.coverage))) return fail('Select a supported print configuration.');
        const quantity = Number(raw.quantity);
        if (!Number.isInteger(quantity) || quantity < 1 || quantity > 20) return fail('Select a valid quantity.');
        const compositionText = JSON.stringify(raw.composition);
        if (!raw.composition || typeof raw.composition !== 'object' || Array.isArray(raw.composition) || compositionText.length > 262144) return fail('A valid composition snapshot is required.');
        const product = catalog.products.find(entry => entry.id === raw.productId);
        const variant = product?.variants.find(entry => entry.id === raw.variantId);
        const expectedProduct = raw.coverage === 'all-over' ? 1414 : 733;
        if (!product || !variant || product.id !== expectedProduct) return fail('The selected variant is no longer available.');
        const unitPrice = launchRetailPrice(raw.coverage as LaunchCoverage, product.id);
        const shippingGroupId = String(raw.provider);
        const group = quoteInputs.get(shippingGroupId) ?? [];
        group.push({ productId: product.id, variantId: variant.id, quantity });
        quoteInputs.set(shippingGroupId, group);
        lines.push({ id: raw.id, productId: product.id, variantId: variant.id, unitPrice, quantity, shippingGroupId, shipping: [] });
    }
    if (new Set(lines.map(line => line.id)).size !== lines.length) return fail('Basket lines must be unique.');
    for (const [shippingGroupId, items] of quoteInputs) {
        const rates = await getShippingQuoteForItems(items, where);
        const shipping = rates.map(rate => ({ id: rate.id, name: rate.name, rate: rate.rate, currency: rate.currency, minDeliveryDays: rate.minDeliveryDays, maxDeliveryDays: rate.maxDeliveryDays }));
        lines.filter(line => line.shippingGroupId === shippingGroupId).forEach(line => { line.shipping = shipping; });
    }
    return { destination: where, lines, currency: catalog.currency };
}

type Config = { secretKey: string; supabaseUrl: string; supabaseSecretKey: string; origin: string; taxEnabled: boolean };
export function basketCheckoutConfigured(config: Config) { return stripeMode(config.secretKey) === 'test' && /^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(config.supabaseUrl) && /^sb_secret_[A-Za-z0-9_-]+$/.test(config.supabaseSecretKey) && /^(https:\/\/[^/?#]+|http:\/\/(localhost|127\.0\.0\.1)(:\d+)?)$/.test(config.origin); }
function json(body: unknown, status = 200) { return Response.json(body, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } }); }

export function createBasketCheckoutHandler(config: Config, dependencies: { fetch?: typeof fetch } = {}) {
    const requestFetch = dependencies.fetch ?? fetch;
    async function supabase(path: string, init: RequestInit = {}) {
        const headers = new Headers(init.headers); headers.set('apikey', config.supabaseSecretKey); headers.set('Authorization', `Bearer ${config.supabaseSecretKey}`); if (init.body) headers.set('Content-Type', 'application/json');
        return requestFetch(new URL(path, config.supabaseUrl), { ...init, headers, cache: 'no-store', redirect: 'error' });
    }
    async function quote(request: Request) { if (!basketCheckoutConfigured(config)) throw Object.assign(new Error('Basket checkout is disabled until test credentials are configured.'), { status: 503 }); return json(await validateBasket(await request.json() as BasketCheckoutInput)); }
    async function session(request: Request) {
        if (!basketCheckoutConfigured(config)) throw Object.assign(new Error(stripeMode(config.secretKey) === 'live' ? 'Live Stripe keys are rejected.' : 'Basket checkout is disabled until test credentials are configured.'), { status: 503 });
        if (request.headers.get('origin') !== config.origin) throw Object.assign(new Error('Open checkout from the configured application address.'), { status: 403 });
        const input = await request.json() as BasketCheckoutInput;
        if (typeof input.idempotencyKey !== 'string' || !/^[A-Za-z0-9_-]{16,128}$/.test(input.idempotencyKey)) fail('A valid checkout idempotency key is required.');
        const validated = await validateBasket(input);
        const chosen = (input.items as BasketCheckoutItemInput[]).map(raw => { const line = validated.lines.find(entry => entry.id === raw.id)!; const rate = line.shipping.find(entry => entry.id === raw.shippingRateId); if (!rate) fail('A shipping quotation expired. Request a fresh quotation.'); return { raw, line, rate }; });
        const retailCents = chosen.reduce((sum, entry) => sum + Math.round(Number(entry.line.unitPrice) * 100) * entry.line.quantity, 0);
        const selectedGroups = new Map<string, typeof chosen[number]>();
        for (const entry of chosen) if (!selectedGroups.has(entry.line.shippingGroupId)) selectedGroups.set(entry.line.shippingGroupId, entry);
        const shippingCents = [...selectedGroups.values()].reduce((sum, entry) => sum + checkoutTotalCents('0', entry.rate.rate, entry.rate.currency), 0);
        const orderResponse = await supabase('/rest/v1/objects_test_basket_orders', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ idempotency_key: input.idempotencyKey, status: 'creating', destination: validated.destination, retail_amount_cents: retailCents, shipping_amount_cents: shippingCents, tax_amount_cents: 0, total_amount_cents: retailCents + shippingCents, currency: 'MXN' }) });
        if (orderResponse.status === 409) return json({ error: 'This basket checkout already exists. Retry from the same basket.' }, 409);
        if (!orderResponse.ok) throw Object.assign(new Error('Private basket order storage is unavailable.'), { status: 503 });
        const order = (await orderResponse.json() as Array<{ id: string }>)[0];
        if (!order?.id) throw Object.assign(new Error('Private basket order storage returned no order.'), { status: 503 });
        const itemResponse = await supabase('/rest/v1/objects_test_basket_items', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(chosen.map((entry, index) => ({ order_id: order.id, line_number: index + 1, provider: entry.raw.provider, product_id: entry.line.productId, variant_id: entry.line.variantId, coverage: entry.raw.coverage, quantity: entry.line.quantity, composition: entry.raw.composition, retail_unit_amount_cents: Math.round(Number(entry.line.unitPrice) * 100), shipping_amount_cents: selectedGroups.get(entry.line.shippingGroupId) === entry ? Math.round(Number(entry.rate.rate) * 100) : 0, shipping_rate_id: entry.rate.id }))) });
        if (!itemResponse.ok) throw Object.assign(new Error('Private basket item storage is unavailable.'), { status: 503 });
        const form = new URLSearchParams({ mode: 'payment', success_url: `${config.origin}/objects?checkout=success&basket_order_id=${encodeURIComponent(order.id)}`, cancel_url: `${config.origin}/objects?checkout=cancelled`, client_reference_id: order.id, 'metadata[order_id]': order.id, 'metadata[basket]': 'true' });
        chosen.forEach((entry, index) => { const prefix = `line_items[${index}]`; form.set(`${prefix}[quantity]`, String(entry.line.quantity)); form.set(`${prefix}[price_data][currency]`, 'mxn'); form.set(`${prefix}[price_data][unit_amount]`, String(Math.round(Number(entry.line.unitPrice) * 100))); form.set(`${prefix}[price_data][product_data][name]`, `GABAYET Objects · ${entry.line.productId} · ${entry.line.variantId}`); });
        [...selectedGroups.values()].forEach((entry, index) => { const shippingIndex = chosen.length + index; form.set(`line_items[${shippingIndex}][quantity]`, '1'); form.set(`line_items[${shippingIndex}][price_data][currency]`, 'mxn'); form.set(`line_items[${shippingIndex}][price_data][unit_amount]`, String(Math.round(Number(entry.rate.rate) * 100))); form.set(`line_items[${shippingIndex}][price_data][product_data][name]`, `Delivery · ${entry.rate.name}`); });
        if (config.taxEnabled) form.set('automatic_tax[enabled]', 'true');
        const stripeResponse = await requestFetch(STRIPE_API, { method: 'POST', headers: { Authorization: `Bearer ${config.secretKey}`, 'Content-Type': 'application/x-www-form-urlencoded', 'Idempotency-Key': `objects-basket-${input.idempotencyKey}` }, body: form.toString(), cache: 'no-store', redirect: 'error' });
        if (!stripeResponse.ok) throw Object.assign(new Error('Stripe test basket checkout could not be created.'), { status: stripeResponse.status === 429 ? 429 : 503 });
        const stripe = await stripeResponse.json() as { id?: string; url?: string };
        if (!stripe.id || !stripe.url) throw Object.assign(new Error('Stripe returned an incomplete basket checkout.'), { status: 503 });
        const update = await supabase(`/rest/v1/objects_test_basket_orders?id=eq.${encodeURIComponent(order.id)}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ status: 'pending', stripe_session_id: stripe.id }) });
        if (!update.ok) throw Object.assign(new Error('Private basket order could not be finalized.'), { status: 503 });
        return json({ checkoutUrl: stripe.url, orderId: order.id });
    }
    return { quote, session };
}

export const basketCheckoutHandler = createBasketCheckoutHandler({ secretKey: process.env.STRIPE_SECRET_KEY ?? '', supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL ?? '', supabaseSecretKey: process.env.SUPABASE_SECRET_KEY ?? '', origin: process.env.OBJECTS_APP_ORIGIN ?? '', taxEnabled: process.env.STRIPE_TAX_ENABLED === 'true' });

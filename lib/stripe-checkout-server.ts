import 'server-only';
import { randomBytes } from 'node:crypto';
import { getCheckoutCatalog, getShippingQuote, type ShippingDestination } from './checkout-server';
import { checkoutTotalCents, launchRetailPrice, type LaunchCoverage } from './checkout-pricing';
import { stripeMode, verifyStripeSignature } from './stripe-security';

const STRIPE_API = 'https://api.stripe.com/v1/checkout/sessions';
const ORDER_SELECT = 'id,idempotency_key,status,stripe_session_id,checkout_url';

type StripeConfig = {
    secretKey: string;
    webhookSecret: string;
    supabaseUrl: string;
    supabaseSecretKey: string;
    origin: string;
    taxEnabled: boolean;
};

type Dependencies = { fetch?: typeof fetch; now?: () => number };

type OrderInput = {
    idempotencyKey?: unknown;
    productId?: unknown;
    variantId?: unknown;
    coverage?: unknown;
    destination?: unknown;
    shippingRateId?: unknown;
    composition?: unknown;
    archiveConsent?: unknown;
};

type StoredOrder = {
    id: string;
    idempotency_key: string;
    status: string;
    stripe_session_id: string | null;
    checkout_url: string | null;
};

export function stripeCheckoutConfigured(config: StripeConfig) {
    return stripeMode(config.secretKey) === 'test'
        && /^whsec_[A-Za-z0-9_]+$/.test(config.webhookSecret)
        && /^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(config.supabaseUrl)
        && /^sb_secret_[A-Za-z0-9_-]+$/.test(config.supabaseSecretKey)
        && /^(https:\/\/[^/?#]+|http:\/\/(localhost|127\.0\.0\.1)(:\d+)?)$/.test(config.origin);
}

function invalidInput(message: string): never {
    throw Object.assign(new Error(message), { status: 422 });
}

function json(body: unknown, status = 200) {
    return Response.json(body, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
}

export function createStripeCheckoutHandlers(config: StripeConfig, dependencies: Dependencies = {}) {
    const requestFetch = dependencies.fetch ?? fetch;
    const now = dependencies.now ?? Date.now;
    const secureConfig = stripeCheckoutConfigured(config);

    async function supabase(path: string, init: RequestInit = {}) {
        const headers = new Headers(init.headers);
        headers.set('apikey', config.supabaseSecretKey);
        headers.set('Authorization', `Bearer ${config.supabaseSecretKey}`);
        if (init.body) headers.set('Content-Type', 'application/json');
        return requestFetch(new URL(path, config.supabaseUrl), { ...init, headers, cache: 'no-store', redirect: 'error' });
    }

    async function stripe(form: URLSearchParams, idempotencyKey: string) {
        const response = await requestFetch(STRIPE_API, {
            method: 'POST', headers: { Authorization: `Bearer ${config.secretKey}`, 'Content-Type': 'application/x-www-form-urlencoded', 'Idempotency-Key': `objects-${idempotencyKey}` },
            body: form.toString(), cache: 'no-store', redirect: 'error',
        });
        if (!response.ok) throw Object.assign(new Error('Stripe test checkout could not be created.'), { status: response.status === 429 ? 429 : 503 });
        const result = await response.json() as { id?: string; url?: string };
        if (!result.id || !result.url) throw Object.assign(new Error('Stripe returned an incomplete test checkout.'), { status: 503 });
        return result;
    }

    async function readExisting(idempotencyKey: string): Promise<StoredOrder | null> {
        const response = await supabase(`/rest/v1/objects_test_orders?select=${ORDER_SELECT}&idempotency_key=eq.${encodeURIComponent(idempotencyKey)}&limit=1`);
        if (!response.ok) throw Object.assign(new Error('Private test-order storage is unavailable.'), { status: 503 });
        const rows = await response.json() as StoredOrder[];
        return rows[0] ?? null;
    }

    async function updateOrder(id: string, values: Record<string, unknown>) {
        const response = await supabase(`/rest/v1/objects_test_orders?id=eq.${encodeURIComponent(id)}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(values) });
        if (!response.ok) throw Object.assign(new Error('Private test-order storage could not be updated.'), { status: 503 });
    }

    async function updateBasketOrder(id: string, values: Record<string, unknown>) {
        const response = await supabase(`/rest/v1/objects_test_basket_orders?id=eq.${encodeURIComponent(id)}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(values) });
        if (!response.ok) throw Object.assign(new Error('Private basket order storage could not be updated.'), { status: 503 });
    }

    async function recordWebhookEvent(event: { id: string; type: string; orderId?: string }) {
        const response = await supabase('/rest/v1/objects_stripe_test_events', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ id: event.id, event_type: event.type, order_id: event.orderId ?? null }) });
        if (response.status === 409) return false;
        if (!response.ok) throw Object.assign(new Error('Private webhook event storage is unavailable.'), { status: 503 });
        return true;
    }

    async function createOrder(input: Record<string, unknown>) {
        const response = await supabase('/rest/v1/objects_test_orders', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify(input) });
        if (response.status === 409) return null;
        if (!response.ok) throw Object.assign(new Error('Private test-order storage is unavailable.'), { status: 503 });
        const rows = await response.json() as StoredOrder[];
        if (!rows[0]) throw Object.assign(new Error('Private test-order storage returned no order.'), { status: 503 });
        return rows[0];
    }

    async function createSession(request: Request) {
        if (!secureConfig) throw Object.assign(new Error(stripeMode(config.secretKey) === 'live' ? 'Live Stripe keys are rejected. Configure test credentials only.' : 'Stripe test checkout is disabled until test credentials are configured.'), { status: 503 });
        if (request.headers.get('origin') !== config.origin || request.headers.get('sec-fetch-site') === 'cross-site') throw Object.assign(new Error('Open checkout from the configured application address.'), { status: 403 });
        const input = await request.json() as OrderInput;
        const idempotencyKey = typeof input.idempotencyKey === 'string' && /^[A-Za-z0-9_-]{16,128}$/.test(input.idempotencyKey) ? input.idempotencyKey : invalidInput('A valid checkout idempotency key is required.');
        const productId = typeof input.productId === 'number' && Number.isInteger(input.productId) ? input.productId : invalidInput('Select an available T-shirt.');
        const variantId = typeof input.variantId === 'number' && Number.isInteger(input.variantId) ? input.variantId : invalidInput('Select an available T-shirt variant.');
        const coverage = input.coverage === 'standard' || input.coverage === 'oversized' || input.coverage === 'all-over' ? input.coverage as LaunchCoverage : invalidInput('Select a supported print method.');
        if (!input.destination || typeof input.destination !== 'object') invalidInput('Enter a delivery destination.');
        const rawDestination = input.destination as Record<string, unknown>;
        const destination: ShippingDestination = {
            countryCode: typeof rawDestination.countryCode === 'string' ? rawDestination.countryCode.trim().toUpperCase() : '',
            stateCode: typeof rawDestination.stateCode === 'string' ? rawDestination.stateCode.trim().toUpperCase() : undefined,
            city: typeof rawDestination.city === 'string' ? rawDestination.city.trim() : '',
            postalCode: typeof rawDestination.postalCode === 'string' ? rawDestination.postalCode.trim() : '',
        };
        const shippingRateId = typeof input.shippingRateId === 'string' && input.shippingRateId.length <= 128 ? input.shippingRateId : invalidInput('Select a current shipping quotation.');
        const composition = input.composition;
        const archiveConsent = input.archiveConsent === true;
        const compositionText = JSON.stringify(composition);
        if (!composition || typeof composition !== 'object' || Array.isArray(composition) || compositionText.length > 262144) invalidInput('A valid private composition is required.');

        const existing = await readExisting(idempotencyKey);
        if (existing?.checkout_url && existing.stripe_session_id) return json({ checkoutUrl: existing.checkout_url, orderId: existing.id, reused: true });
        if (existing) throw Object.assign(new Error('This checkout is already being prepared. Retry with the same request shortly.'), { status: 409 });

        const catalog = await getCheckoutCatalog();
        const product = catalog.products.find(entry => entry.id === productId);
        const variant = product?.variants.find(entry => entry.id === variantId);
        if (!product || !variant) invalidInput('The selected Printful variant is no longer available.');
        const retail = launchRetailPrice(coverage, productId);
        const rates = await getShippingQuote(productId, variantId, destination);
        const shipping = rates.find(rate => rate.id === shippingRateId);
        if (!shipping) invalidInput('The shipping quotation expired. Request a fresh quotation.');
        const totalCents = checkoutTotalCents(retail, shipping.rate, shipping.currency);
        const order = await createOrder({
            idempotency_key: idempotencyKey, status: 'creating', product_id: productId, variant_id: variantId, coverage,
            composition, destination, shipping_rate_id: shipping.id, retail_amount_cents: Math.round(Number(retail) * 100),
            shipping_amount_cents: Math.round(Number(shipping.rate) * 100), tax_amount_cents: 0, total_amount_cents: totalCents, currency: 'MXN',
        });
        if (!order) {
            const raced = await readExisting(idempotencyKey);
            if (raced?.checkout_url && raced.stripe_session_id) return json({ checkoutUrl: raced.checkout_url, orderId: raced.id, reused: true });
            throw Object.assign(new Error('This checkout is already being prepared. Retry with the same request shortly.'), { status: 409 });
        }
        const integrationSuffix = randomBytes(6).toString('base64url').replace(/[^A-Za-z]/g, '').slice(0, 8).padEnd(8, 'x');
        const form = new URLSearchParams({ mode: 'payment', success_url: `${config.origin}/objects?checkout=success&order_id=${encodeURIComponent(order.id)}`, cancel_url: `${config.origin}/objects?checkout=cancelled`, client_reference_id: order.id, integration_identifier: `gabayet-objects-${integrationSuffix}`, 'line_items[0][quantity]': '1', 'line_items[0][price_data][currency]': 'mxn', 'line_items[0][price_data][unit_amount]': String(Math.round(Number(retail) * 100)), 'line_items[0][price_data][product_data][name]': `${product.title} · ${variant.name}`, 'line_items[0][price_data][product_data][description]': `GABAYET Objects ${coverage} print`, 'line_items[1][quantity]': '1', 'line_items[1][price_data][currency]': 'mxn', 'line_items[1][price_data][unit_amount]': String(Math.round(Number(shipping.rate) * 100)), 'line_items[1][price_data][product_data][name]': `Printful delivery · ${shipping.name}`, 'line_items[1][price_data][product_data][description]': `${shipping.minDeliveryDays ?? '?'}–${shipping.maxDeliveryDays ?? '?'} delivery days`, 'metadata[order_id]': order.id, 'metadata[product_id]': String(productId), 'metadata[variant_id]': String(variantId), 'metadata[coverage]': coverage, 'metadata[archive_consent]': String(archiveConsent) });
        if (config.taxEnabled) {
            form.set('automatic_tax[enabled]', 'true');
            form.set('customer_creation', 'always');
            form.set('billing_address_collection', 'required');
        }
        try {
            const session = await stripe(form, idempotencyKey);
            await updateOrder(order.id, { status: 'pending', stripe_session_id: session.id, checkout_url: session.url });
            return json({ checkoutUrl: session.url, orderId: order.id });
        } catch (error) {
            await updateOrder(order.id, { status: 'failed' }).catch(() => undefined);
            throw error;
        }
    }

    async function webhook(request: Request) {
        if (!secureConfig) throw Object.assign(new Error('Stripe test webhooks are disabled until test credentials are configured.'), { status: 503 });
        const payload = await request.text();
        const signature = request.headers.get('stripe-signature') ?? '';
        if (!verifyStripeSignature(payload, signature, config.webhookSecret, Math.floor(now() / 1000))) return json({ error: 'Invalid webhook signature.' }, 400);
        let event: { id?: string; type?: string; data?: { object?: { id?: string; payment_status?: string; amount_total?: number; currency?: string; metadata?: { order_id?: string; basket?: string }; total_details?: { amount_tax?: number } } } };
        try { event = JSON.parse(payload); } catch { return json({ error: 'Invalid webhook payload.' }, 400); }
        if (!event.id || !event.type) return json({ error: 'Invalid webhook event.' }, 400);
        const object = event.data?.object;
        const orderId = object?.metadata?.order_id;
        const basketEvent = object?.metadata?.basket === 'true';
        // The legacy event table references objects_test_orders. Basket orders
        // have their own table, so keep the event idempotency record detached
        // from the legacy foreign key while retaining the basket metadata ID.
        if (!(await recordWebhookEvent({ id: event.id, type: event.type, orderId: basketEvent ? undefined : orderId }))) return json({ received: true, duplicate: true });
        if (!orderId || !object?.id) return json({ received: true });
        if (object.metadata?.basket === 'true') {
            const basketResponse = await supabase(`/rest/v1/objects_test_basket_orders?select=id,status,total_amount_cents,currency&id=eq.${encodeURIComponent(orderId)}&limit=1`);
            if (!basketResponse.ok) throw Object.assign(new Error('Private basket order storage is unavailable.'), { status: 503 });
            const basket = (await basketResponse.json() as Array<{ id: string; status: string; total_amount_cents: number; currency: string }>)[0];
            const paid = event.type === 'checkout.session.completed' && object.payment_status === 'paid' && object.amount_total === basket?.total_amount_cents && object.currency === 'mxn' && basket.currency === 'MXN';
            const status = paid ? 'paid' : event.type === 'checkout.session.expired' || event.type === 'checkout.session.async_payment_failed' ? 'failed' : null;
            if (basket && status) await updateBasketOrder(orderId, { status, stripe_session_id: object.id, paid_at: paid ? new Date(now()).toISOString() : null });
            return json({ received: true });
        }
        const status = event.type === 'checkout.session.completed' && object.payment_status === 'paid' ? 'paid'
            : event.type === 'checkout.session.async_payment_succeeded' ? 'paid'
                : event.type === 'checkout.session.expired' || event.type === 'checkout.session.async_payment_failed' ? 'failed' : null;
        if (status) await updateOrder(orderId, {
            status, stripe_session_id: object.id, paid_at: status === 'paid' ? new Date(now()).toISOString() : null,
            ...(Number.isInteger(object.amount_total) ? { total_amount_cents: object.amount_total } : {}),
            ...(Number.isInteger(object.total_details?.amount_tax) ? { tax_amount_cents: object.total_details?.amount_tax } : {}),
        });
        return json({ received: true });
    }

    async function checkoutStatus(request: Request) {
        if (!secureConfig) throw Object.assign(new Error('Stripe test checkout is disabled until test credentials are configured.'), { status: 503 });
        const params = new URL(request.url).searchParams;
        const basketOrderId = params.get('basket_order_id');
        const orderId = basketOrderId ?? params.get('order_id') ?? '';
        if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(orderId)) return json({ confirmed: false, status: 'invalid' }, 400);
        const table = basketOrderId ? 'objects_test_basket_orders' : 'objects_test_orders';
        const orderResponse = await supabase(`/rest/v1/${table}?select=id,status,stripe_session_id,total_amount_cents,currency&id=eq.${encodeURIComponent(orderId)}&limit=1`);
        if (!orderResponse.ok) throw Object.assign(new Error('Private test-order storage is unavailable.'), { status: 503 });
        const orders = await orderResponse.json() as Array<{ id: string; status: string; stripe_session_id: string | null; total_amount_cents: number; currency: string }>;
        const order = orders[0];
        if (!order?.stripe_session_id) return json({ confirmed: false, status: order?.status ?? 'missing' });
        const response = await requestFetch(`${STRIPE_API}/${encodeURIComponent(order.stripe_session_id)}`, { headers: { Authorization: `Bearer ${config.secretKey}` }, cache: 'no-store', redirect: 'error' });
        if (!response.ok) throw Object.assign(new Error('Stripe test checkout status could not be verified.'), { status: 503 });
        const session = await response.json() as { status?: string; payment_status?: string; amount_total?: number; currency?: string; metadata?: { order_id?: string; archive_consent?: string } };
        const confirmed = order.status === 'paid'
            && session.status === 'complete'
            && session.payment_status === 'paid'
            && session.amount_total === order.total_amount_cents
            && session.currency === 'mxn'
            && session.metadata?.order_id === order.id;
        return json({ confirmed, status: confirmed ? 'paid' : order.status, archiveConsent: session.metadata?.archive_consent === 'true' });
    }

    return { createSession, webhook, checkoutStatus };
}

export const stripeCheckoutHandlers = createStripeCheckoutHandlers({
    secretKey: process.env.STRIPE_SECRET_KEY ?? '',
    webhookSecret: process.env.STRIPE_WEBHOOK_SECRET ?? '',
    supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL ?? '',
    supabaseSecretKey: process.env.SUPABASE_SECRET_KEY ?? '',
    origin: process.env.OBJECTS_APP_ORIGIN ?? '',
    taxEnabled: process.env.STRIPE_TAX_ENABLED === 'true',
});

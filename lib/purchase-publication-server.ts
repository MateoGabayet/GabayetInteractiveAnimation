import { publicationId, PUBLIC_SELECT } from './collective-server.ts';
import { publicationSnapshot, readPublicEntry, PUBLIC_ID } from '../app/objects/design.ts';

type PurchaseConfig = { stripeSecretKey: string; supabaseUrl: string; supabaseSecretKey: string; origin: string };
type Dependencies = { assets: Set<string>; fetch?: typeof fetch };

class RequestError extends Error {
    status: number;
    constructor(status: number, message: string) { super(message); this.status = status; }
}

function canonical(value: unknown): string {
    if (value === null || typeof value !== 'object') return JSON.stringify(value);
    if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
    return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${canonical((value as Record<string, unknown>)[key])}`).join(',')}}`;
}

export function createPurchasePublicationHandlers(config: PurchaseConfig, dependencies: Dependencies) {
    const requestFetch = dependencies.fetch ?? fetch;
    const configured = /^sk_test_[A-Za-z0-9_]+$/.test(config.stripeSecretKey)
        && /^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(config.supabaseUrl)
        && /^sb_secret_[A-Za-z0-9_-]+$/.test(config.supabaseSecretKey)
        && /^(https:\/\/[^/?#]+|http:\/\/(localhost|127\.0\.0\.1)(:\d+)?)$/.test(config.origin);
    const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
    const supabase = async (path: string, init: RequestInit = {}) => {
        const headers = new Headers(init.headers);
        headers.set('apikey', config.supabaseSecretKey);
        headers.set('Authorization', `Bearer ${config.supabaseSecretKey}`);
        if (init.body) headers.set('Content-Type', 'application/json');
        try { return await requestFetch(new URL(path, config.supabaseUrl), { ...init, headers, cache: 'no-store', redirect: 'error' }); }
        catch { throw new RequestError(503, 'The private purchase record could not be checked.'); }
    };
    const protect = (action: (request: Request) => Promise<Response>) => async (request: Request) => {
        try { return await action(request); }
        catch (error) { return error instanceof RequestError ? json({ error: error.message }, error.status) : json({ error: 'Purchase publication could not be completed.' }, 503); }
    };

    return {
        publish: protect(async request => {
            if (!configured) throw new RequestError(503, 'Purchase publication is disabled until test credentials are configured.');
            if (request.headers.get('origin') !== config.origin || request.headers.get('sec-fetch-site') === 'cross-site') throw new RequestError(403, 'Open this page on the configured application address and try again.');
            if (request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') throw new RequestError(415, 'A JSON request is required.');
            const input = await request.json() as { orderId?: unknown; consent?: unknown; composition?: unknown };
            if (input.consent !== true) throw new RequestError(422, 'Explicit publication consent is required.');
            if (typeof input.orderId !== 'string' || !PUBLIC_ID.test(input.orderId)) throw new RequestError(422, 'A valid paid test order is required.');
            if (!input.composition || typeof input.composition !== 'object' || Array.isArray(input.composition)) throw new RequestError(422, 'A valid composition is required.');

            const orderResponse = await supabase(`/rest/v1/objects_test_orders?select=id,status,stripe_session_id,composition,total_amount_cents,currency&id=eq.${encodeURIComponent(input.orderId)}&limit=1`);
            if (!orderResponse.ok) throw new RequestError(503, 'The private purchase record could not be checked.');
            const orders = await orderResponse.json() as Array<{ id: string; status: string; stripe_session_id: string | null; composition: unknown; total_amount_cents: number; currency: string }>;
            const order = orders[0];
            if (!order || order.status !== 'paid' || !order.stripe_session_id) throw new RequestError(403, 'Only a verified paid test order can be published.');
            if (canonical(order.composition) !== canonical(input.composition)) throw new RequestError(403, 'The composition does not belong to this paid order.');

            const stripeResponse = await requestFetch(`https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(order.stripe_session_id)}`, { headers: { Authorization: `Bearer ${config.stripeSecretKey}` }, cache: 'no-store', redirect: 'error' });
            if (!stripeResponse.ok) throw new RequestError(503, 'The test payment could not be reverified.');
            const session = await stripeResponse.json() as { status?: string; payment_status?: string; amount_total?: number; currency?: string; metadata?: { order_id?: string } };
            if (session.status !== 'complete' || session.payment_status !== 'paid' || session.amount_total !== order.total_amount_cents || session.currency !== 'mxn' || session.metadata?.order_id !== order.id) {
                throw new RequestError(403, 'Only a verified paid test order can be published.');
            }

            let snapshot: ReturnType<typeof publicationSnapshot>;
            try { snapshot = publicationSnapshot(input.composition, dependencies.assets); }
            catch { throw new RequestError(422, 'This composition is invalid or contains unsupported stencils.'); }
            if (snapshot.remixOf) {
                const source = await supabase(`/rest/v1/collective_designs?select=id&id=eq.${snapshot.remixOf}&status=eq.published&limit=1`);
                if (!source.ok || (await source.json()).length !== 1) throw new RequestError(422, 'The remix source is no longer public.');
            }
            const id = publicationId(`order:${order.id}`, order.id, snapshot);
            const timestamp = new Date().toISOString();
            const row = { id, composition: snapshot.composition, schema_version: 1, remix_of: snapshot.remixOf, status: 'published', publication_basis: 'order', consent_at: timestamp, published_at: timestamp };
            const response = await supabase(`/rest/v1/collective_designs?select=${PUBLIC_SELECT}`, { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify(row) });
            if (response.status === 409) {
                const existing = await supabase(`/rest/v1/collective_designs?select=${PUBLIC_SELECT}&id=eq.${id}&status=eq.published&limit=1`);
                if (!existing.ok) throw new RequestError(503, 'Publication could not be checked safely.');
                const rows = await existing.json();
                if (rows.length !== 1) throw new RequestError(409, 'This purchase publication is no longer public.');
                return json({ entry: readPublicEntry(rows[0], dependencies.assets), alreadyPublished: true });
            }
            if (!response.ok) throw new RequestError(503, 'Publication could not be confirmed safely.');
            const rows = await response.json();
            return json({ entry: readPublicEntry(rows[0], dependencies.assets), alreadyPublished: false }, 201);
        }),
    };
}

export const purchasePublicationHandlers = createPurchasePublicationHandlers({
    stripeSecretKey: process.env.STRIPE_SECRET_KEY ?? '',
    supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL ?? '',
    supabaseSecretKey: process.env.SUPABASE_SECRET_KEY ?? '',
    origin: process.env.OBJECTS_APP_ORIGIN ?? '',
}, { assets: new Set() });

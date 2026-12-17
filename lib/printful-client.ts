const PRINTFUL_API_ORIGIN = 'https://api.printful.com';

export type PrintfulFetch = typeof fetch;
export type PrintfulClientOptions = { fetchImpl?: PrintfulFetch; token?: string };

export class PrintfulApiError extends Error {
    readonly status: number;
    readonly code: number | null;
    constructor(message: string, status: number, code: number | null) { super(message); this.name = 'PrintfulApiError'; this.status = status; this.code = code; }
}

function configuredToken(token?: string) {
    const value = token ?? process.env.PRINTFUL_API_TOKEN;
    if (!value) throw new Error('Printful integration is not configured.');
    return value;
}

export function createPrintfulClient(options: PrintfulClientOptions = {}) {
    const fetchImpl = options.fetchImpl ?? fetch;
    const token = configuredToken(options.token);
    function errorMessage(value: unknown): string {
        const fields = value && typeof value === 'object' ? value as Record<string, unknown> : {};
        const detail = typeof value === 'string' ? value
            : [fields.message, fields.reason, fields.description].find((item): item is string => typeof item === 'string' && item.trim().length > 0);
        return (detail || 'Printful request failed.')
            .replaceAll(token, '[redacted]')
            .replace(/https?:\/\/[^\s"'<>]+/gi, '[redacted URL]')
            .replace(/Bearer\s+[^\s,;]+/gi, 'Bearer [redacted]')
            .replace(/\b(?:sb_secret_|eyJ)[A-Za-z0-9_.-]+/g, '[redacted]')
            .slice(0, 400);
    }
    async function get<T>(path: string): Promise<T> {
        const response = await fetchImpl(`${PRINTFUL_API_ORIGIN}${path}`, { method: 'GET', headers: { Accept: 'application/json', Authorization: `Bearer ${token}` }, cache: 'no-store' });
        const payload = await response.json() as { code?: number; result?: T; error?: unknown };
        if (!response.ok || payload.result === undefined) throw new PrintfulApiError(errorMessage(payload.error), response.status, payload.code ?? null);
        return payload.result;
    }
    async function post<T>(path: string, body: unknown): Promise<T> {
        const response = await fetchImpl(`${PRINTFUL_API_ORIGIN}${path}`, {
            method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
            body: JSON.stringify(body), cache: 'no-store',
        });
        const payload = await response.json() as { code?: number; result?: T; error?: unknown };
        if (!response.ok || payload.result === undefined) throw new PrintfulApiError(errorMessage(payload.error), response.status, payload.code ?? null);
        return payload.result;
    }

    return {
        get,
        getStores: () => get<PrintfulStore[]>('/stores'),
        getCatalogProducts: (search?: string) => get<PrintfulCatalogProduct[]>(search ? `/products?search=${encodeURIComponent(search)}` : '/products'),
        getCatalogProduct: async (productId: number): Promise<PrintfulCatalogProduct> => {
            const result = await get<{ product: PrintfulCatalogProduct; variants: PrintfulCatalogVariant[] }>(`/products/${productId}`);
            if (result?.product?.id !== productId || !Array.isArray(result.variants)) {
                throw new Error('Unexpected Printful product response.');
            }
            return { ...result.product, variants: result.variants };
        },
        getPrintfiles: (productId: number, technique?: string) => get<PrintfulPrintfileInfo>(`/mockup-generator/printfiles/${productId}${technique ? `?technique=${encodeURIComponent(technique)}` : ''}`),
        getTemplates: (productId: number, technique?: string) => get<PrintfulTemplateInfo>(`/mockup-generator/templates/${productId}${technique ? `?technique=${encodeURIComponent(technique)}` : ''}`),
        getVariantPrices: (variantId: number, currency?: string) => get<PrintfulVariantPrice>(`/v2/catalog-variants/${variantId}/prices${currency ? `?currency=${encodeURIComponent(currency)}` : ''}`),
        calculateShippingRates: (request: PrintfulShippingRequest) => post<PrintfulShippingRate[]>('/shipping/rates', request),
        createMockupTask: (productId: number, request: PrintfulMockupTaskRequest) => post<PrintfulMockupTask>(`/mockup-generator/create-task/${productId}`, {
            ...request,
            // The v1 mockup API uses placement and image_url, not order-file keys.
            files: request.files.map(file => ({ placement: file.type, image_url: file.url, position: file.position })),
        }),
        getMockupTask: (taskKey: string) => get<PrintfulMockupTask>(`/mockup-generator/task?task_key=${encodeURIComponent(taskKey)}`),
        getCountries: () => get<PrintfulCountry[]>('/countries'),
    };
}

export type PrintfulStore = { id: number; type: string; name: string };
export type PrintfulCatalogVariant = { id: number; name: string; size: string; color: string; color_code?: string; price: string; availability_status?: Array<{ region: string; status: string }>; availability_regions?: Record<string, string> };
export type PrintfulCatalogProduct = { id: number; type: string; title: string; brand?: string | null; model?: string | null; variants?: PrintfulCatalogVariant[] };
export type PrintfulPrintfileInfo = { product_id: number; available_placements: Record<string, string>; printfiles: Array<{ printfile_id: number; width: number; height: number; dpi: number; fill_mode: string; can_rotate: boolean }>; variant_printfiles: Array<{ variant_id: number; placements: Record<string, number> }>; option_groups?: string[]; options?: string[] };
export type PrintfulTemplateInfo = { version: number; min_dpi: number; variant_mapping: Array<{ variant_id: number; templates: Array<{ placement: string; template_id: number }> }>; templates: Array<{ template_id: number; image_url: string; template_width: number; template_height: number; print_area_width: number; print_area_height: number; print_area_top: number; print_area_left: number; is_template_on_front: boolean; orientation: string }>; conflicting_placements?: Array<{ placement: string; conflicts: string[] }> };
export type PrintfulCountry = { code: string; name: string; states?: Array<{ code: string; name: string }> | null; region?: string };
export type PrintfulVariantPrice = { currency: string; product: unknown; variant: unknown; discount_tiers?: unknown[] };
export type PrintfulShippingRequest = { recipient: { country_code: string; state_code?: string; city?: string; postal_code?: string }; items: Array<{ variant_id: number; quantity: number }> };
export type PrintfulShippingRate = { id: string; name: string; rate: string; currency: string; minDeliveryDays?: number; maxDeliveryDays?: number; minDeliveryDate?: string; maxDeliveryDate?: string };
export type PrintfulMockupPosition = { area_width: number; area_height: number; width: number; height: number; top: number; left: number };
export type PrintfulMockupTaskRequest = { variant_ids: number[]; format: 'png' | 'jpg'; width: number; option_groups?: string[]; options?: string[]; files: Array<{ type: string; url: string; position: PrintfulMockupPosition }> };
export type PrintfulMockupExtra = { title?: string; option?: string; option_group?: string; url: string };
export type PrintfulMockupTask = { task_key: string; status: 'pending' | 'completed' | 'failed'; error?: string; mockups?: Array<{ placement: string; variant_ids: number[]; mockup_url: string; extra?: PrintfulMockupExtra[] }>; printfiles?: Array<{ placement: string; variant_ids: number[]; url: string }> };

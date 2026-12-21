import 'server-only';
import { createPrintfulClient, type PrintfulCatalogProduct, type PrintfulPrintfileInfo, type PrintfulShippingRate } from './printful-server';
import { LAUNCH_CURRENCY, launchRetailPrice, checkoutTotalCents } from './checkout-pricing';
import { normalizeCountries, validateCheckoutDestination, type CheckoutCountry } from './checkout-destination';
import { sizeChartForProduct } from './checkout-size-charts';

const CHECKOUT_PRODUCTS = [733, 1414] as const;
const CATALOG_CURRENCY = LAUNCH_CURRENCY;

export type CheckoutVariant = {
    id: number;
    name: string;
    size: string;
    color: string;
    colorCode: string | null;
    manufacturingPrice: string;
    retailPrice: string;
    currency: string;
    availabilityRegions: string[];
};

export type CheckoutProduct = { id: number; title: string; brand: string | null; model: string | null; variants: CheckoutVariant[]; sizeChart: ReturnType<typeof sizeChartForProduct>; mockupOptions: { optionGroups: string[]; options: string[] } };

function availabilityRegions(variant: NonNullable<PrintfulCatalogProduct['variants']>[number]) {
    if (variant.availability_regions) return Object.keys(variant.availability_regions).filter(region => variant.availability_regions?.[region] !== 'discontinued');
    return variant.availability_status?.filter(entry => entry.status !== 'discontinued').map(entry => entry.region) ?? [];
}

function normalizeProduct(product: PrintfulCatalogProduct, printfiles: PrintfulPrintfileInfo): CheckoutProduct {
    const retail = launchRetailPrice(product.id === 1414 ? 'all-over' : 'standard', product.id);
    return {
        id: product.id,
        title: product.title,
        brand: product.brand ?? null,
        model: product.model ?? null,
        sizeChart: sizeChartForProduct(product.id),
        mockupOptions: { optionGroups: printfiles.option_groups ?? [], options: printfiles.options ?? [] },
        variants: (product.variants ?? []).filter(variant => Number.isInteger(variant.id) && variant.price !== undefined).map(variant => ({
            id: variant.id,
            name: variant.name,
            size: variant.size,
            color: variant.color,
            colorCode: variant.color_code ?? null,
            manufacturingPrice: Number(variant.price).toFixed(2),
            retailPrice: retail,
            currency: CATALOG_CURRENCY,
            availabilityRegions: availabilityRegions(variant),
        })),
    };
}

export async function getCheckoutCatalog() {
    const client = createPrintfulClient();
    const products = await Promise.all(CHECKOUT_PRODUCTS.map(async productId => ({
        product: await client.getCatalogProduct(productId),
        printfiles: await client.getPrintfiles(productId),
    })));
    const normalized = products.map(({ product, printfiles }) => normalizeProduct(product, printfiles));
    if (normalized.some(product => !product.variants.length)) throw Error('No priced Printful variants returned.');
    return { currency: CATALOG_CURRENCY, products: normalized, retailPrices: { standard: launchRetailPrice('standard', 733), oversized: launchRetailPrice('oversized', 733), 'all-over': launchRetailPrice('all-over', 1414) } };
}

export async function getCheckoutCountries(): Promise<CheckoutCountry[]> {
    return normalizeCountries(await createPrintfulClient().getCountries());
}

export type ShippingDestination = { countryCode: string; stateCode?: string; city: string; postalCode: string };

async function validateDestination(destination: ShippingDestination) {
    const countries = await getCheckoutCountries();
    const country = countries.find(entry => entry.code === destination.countryCode);
    const error = validateCheckoutDestination(destination, country);
    if (error) throw Error(error);
}

export async function getShippingQuote(productId: number, variantId: number, destination: ShippingDestination): Promise<PrintfulShippingRate[]> {
    return getShippingQuoteForItems([{ productId, variantId, quantity: 1 }], destination);
}

export async function getShippingQuoteForItems(items: Array<{ productId: number; variantId: number; quantity: number }>, destination: ShippingDestination): Promise<PrintfulShippingRate[]> {
    await validateDestination(destination);
    const catalog = await getCheckoutCatalog();
    if (!items.length) throw Error('Select at least one product.');
    for (const item of items) {
        const product = catalog.products.find(entry => entry.id === item.productId);
        if (!product || !product.variants.some(variant => variant.id === item.variantId) || !Number.isInteger(item.quantity) || item.quantity < 1) throw Error('Select an available T-shirt variant.');
    }
    const client = createPrintfulClient();
    const rates = await client.calculateShippingRates({
        recipient: { country_code: destination.countryCode, state_code: destination.stateCode || undefined, city: destination.city, postal_code: destination.postalCode },
        items: items.map(item => ({ variant_id: item.variantId, quantity: item.quantity })),
    });
    // Never add a foreign-currency or malformed shipping amount to an MXN price.
    return rates.filter(rate => {
        try { checkoutTotalCents('0', rate.rate, rate.currency); return true; } catch { return false; }
    });
}

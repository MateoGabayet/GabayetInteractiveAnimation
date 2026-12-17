'use client';

import { useEffect, useMemo, useState } from 'react';
import { getCoverage } from './design';
import type { Draft } from './design';
import SavedDesignThumbnail from './saved-design-thumbnail';
import styles from './studio.module.css';

type Variant = { id: number; name: string; size: string; color: string; colorCode: string | null; manufacturingPrice: string; retailPrice: string; currency: string; availabilityRegions: string[] };
type Product = { id: number; title: string; brand: string | null; model: string | null; variants: Variant[] };
type Catalog = { currency: string; products: Product[] };
type Rate = { id: string; name: string; rate: string; currency: string; minDeliveryDays?: number; maxDeliveryDays?: number };
type Destination = { countryCode: string; city: string; postalCode: string; stateCode: string };

const DESTINATIONS: Record<string, Destination> = {
    mx: { countryCode: 'MX', city: 'Mexico City', postalCode: '06000', stateCode: 'CMX' },
    us: { countryCode: 'US', city: 'New York', postalCode: '10001', stateCode: 'NY' },
    fr: { countryCode: 'FR', city: 'Paris', postalCode: '75001', stateCode: '' },
    de: { countryCode: 'DE', city: 'Berlin', postalCode: '10115', stateCode: '' },
};

function money(amount: string | number, currency: string) {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(Number(amount));
}

export default function Checkout({ draft, onClose }: { draft: Draft; onClose: () => void }) {
    const [catalog, setCatalog] = useState<Catalog | null>(null);
    const [productId, setProductId] = useState(733);
    const [size, setSize] = useState('');
    const [color, setColor] = useState('');
    const [destinationKey, setDestinationKey] = useState('mx');
    const [destination, setDestination] = useState(DESTINATIONS.mx);
    const [rates, setRates] = useState<Rate[]>([]);
    const [selectedRateId, setSelectedRateId] = useState('');
    const [consent, setConsent] = useState(false);
    const [loading, setLoading] = useState(true);
    const [shippingLoading, setShippingLoading] = useState(false);
    const [error, setError] = useState('');

    useEffect(() => {
        let current = true;
        fetch('/api/objects/checkout/catalog', { cache: 'no-store' }).then(async response => {
            const result = await response.json();
            if (!response.ok) throw Error(result.error);
            if (current) setCatalog(result);
        }).catch(error => { if (current) setError(error instanceof Error ? error.message : 'Catalog unavailable.'); })
            .finally(() => { if (current) setLoading(false); });
        return () => { current = false; };
    }, []);

    const product = catalog?.products.find(entry => entry.id === productId);
    const sizes = useMemo(() => [...new Set(product?.variants.map(variant => variant.size) ?? [])], [product]);
    const colors = useMemo(() => [...new Set(product?.variants.map(variant => variant.color) ?? [])], [product]);
    const variant = product?.variants.find(entry => entry.size === size && entry.color === color) ?? product?.variants[0];
    const currency = catalog?.currency ?? variant?.currency ?? 'MXN';
    const selectedRate = rates.find(rate => rate.id === selectedRateId) ?? rates[0];
    const total = variant && selectedRate ? Number(variant.retailPrice) + Number(selectedRate.rate) : null;
    const allOver = getCoverage(draft, 'shirt', 'front') === 'all-over' || getCoverage(draft, 'shirt', 'back') === 'all-over';

    useEffect(() => {
        const first = catalog?.products[0];
        if (first) {
            setProductId(first.id);
            setSize(first.variants[0]?.size ?? '');
            setColor(first.variants[0]?.color ?? '');
        }
    }, [catalog]);

    useEffect(() => {
        if (!product || !size || !color) return;
        const selected = product.variants.find(entry => entry.size === size && entry.color === color) ?? product.variants[0];
        if (selected && (selected.size !== size || selected.color !== color)) {
            setSize(selected.size);
            setColor(selected.color);
        }
    }, [product, size, color]);

    useEffect(() => {
        if (!variant) return;
        const controller = new AbortController();
        setShippingLoading(true);
        setRates([]);
        setSelectedRateId('');
        fetch('/api/objects/checkout/shipping', {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: controller.signal,
            body: JSON.stringify({ productId, variantId: variant.id, destination }),
        }).then(async response => {
            const result = await response.json();
            if (!response.ok) throw Error(result.error);
            if (!controller.signal.aborted) {
                setRates(result.rates ?? []);
                setSelectedRateId(result.rates?.[0]?.id ?? '');
            }
        }).catch(error => { if (!controller.signal.aborted) setError(error instanceof Error ? error.message : 'Shipping unavailable.'); })
            .finally(() => { if (!controller.signal.aborted) setShippingLoading(false); });
        return () => controller.abort();
    }, [productId, variant?.id, destination]);

    function changeProduct(nextId: number) {
        const next = catalog?.products.find(entry => entry.id === nextId);
        setProductId(nextId);
        setSize(next?.variants[0]?.size ?? '');
        setColor(next?.variants[0]?.color ?? '');
        setError('');
    }

    function changeDestination(key: string) {
        setDestinationKey(key);
        setDestination({ ...DESTINATIONS[key] });
        setError('');
    }

    return <div className={styles.modalBackdrop} role="presentation">
        <section className={styles.checkoutModal} role="dialog" aria-modal="true" aria-labelledby="checkout-heading">
            <button className={styles.modalClose} aria-label="Close order review" onClick={onClose}>×</button>
            <span className={styles.eyebrow}>Development checkout · no payment or order submitted</span>
            <h2 id="checkout-heading">Order this T-shirt</h2>
            <p className={styles.note}>Choose a live Printful variant and destination to review an estimated retail price. This prototype does not collect payment or create a manufacturing order.</p>
            {loading && <p role="status">Loading current Printful variants…</p>}
            {error && <p className={styles.checkoutError} role="alert">{error}</p>}
            {!loading && catalog && <div className={styles.checkoutLayout}>
                <section className={styles.checkoutOptions} aria-label="Product selection">
                    <label>Product<select value={productId} onChange={event => changeProduct(Number(event.target.value))}>{catalog.products.map(entry => <option key={entry.id} value={entry.id}>{entry.title}</option>)}</select></label>
                    <div className={styles.checkoutTwoColumn}>
                        <label>Size<select value={size} onChange={event => setSize(event.target.value)}>{sizes.map(option => <option key={option}>{option}</option>)}</select></label>
                        <label>Colour<select value={color} onChange={event => setColor(event.target.value)}>{colors.map(option => <option key={option}>{option}</option>)}</select></label>
                    </div>
                    {variant && <p className={styles.variantMeta}>{variant.name}<br />Printful production cost: {money(variant.manufacturingPrice, variant.currency)} · Live availability: {variant.availabilityRegions.length ? variant.availabilityRegions.join(', ') : 'confirmed by quotation'}</p>}
                    <details className={styles.sizeGuide}><summary>Size guide</summary><p>Choose the size and colour labels currently available for this product. For a reliable fit, compare the selected size with a favourite T-shirt; product-specific garment measurements will be added when the manufacturer chart is connected.</p><p>Available sizes: {sizes.join(', ') || 'Loading…'}</p></details>
                    <label>Delivery destination<select value={destinationKey} onChange={event => changeDestination(event.target.value)}><option value="mx">Mexico City, Mexico</option><option value="us">New York, United States</option><option value="fr">Paris, France</option><option value="de">Berlin, Germany</option></select></label>
                    <div className={styles.checkoutTwoColumn}>
                        <label>City<input value={destination.city} onChange={event => setDestination(previous => ({ ...previous, city: event.target.value }))} /></label>
                        <label>Postal code<input value={destination.postalCode} onChange={event => setDestination(previous => ({ ...previous, postalCode: event.target.value }))} /></label>
                    </div>
                    {shippingLoading && <p role="status">Requesting a live shipping quotation…</p>}
                    {!shippingLoading && rates.length > 0 && <fieldset className={styles.rateList}><legend>Delivery options</legend>{rates.map(rate => <label key={rate.id}><input type="radio" name="shipping-rate" checked={selectedRate?.id === rate.id} onChange={() => setSelectedRateId(rate.id)} /><span>{rate.name}<small>{rate.minDeliveryDays && rate.maxDeliveryDays ? `${rate.minDeliveryDays}–${rate.maxDeliveryDays} days` : 'Estimated delivery'} · {money(rate.rate, rate.currency)}</small></span></label>)}</fieldset>}
                    {!shippingLoading && !rates.length && variant && <p className={styles.note}>No delivery option is currently returned for this destination.</p>}
                </section>
                <section className={styles.orderReview} aria-label="Order review">
                    <h3>Your composition</h3>
                    <SavedDesignThumbnail draft={draft} />
                    <p className={styles.note}>Your private composition is used for this local review only.</p>
                    {allOver && <p className={styles.checkoutWarning}>All-over manufacturing remains non-certified pending physical sample validation. This checkout prototype does not approve production.</p>}
                    <dl className={styles.priceList}>
                        <div><dt>Manufacturing reference</dt><dd>{variant ? money(variant.manufacturingPrice, variant.currency) : '—'}</dd></div>
                        <div><dt>Estimated retail price</dt><dd>{variant ? money(variant.retailPrice, variant.currency) : '—'}</dd></div>
                        <div><dt>Delivery</dt><dd>{selectedRate ? money(selectedRate.rate, selectedRate.currency) : '—'}</dd></div>
                        <div className={styles.total}><dt>Estimated total</dt><dd>{total === null ? '—' : money(total, currency)}</dd></div>
                    </dl>
                    <label className={styles.consent}><input type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)} />
                        I would like to be asked for consent to publish this purchased composition in the Collective Archive.</label>
                    <button className={styles.primary} disabled={!variant || !selectedRate || allOver}>Continue to checkout (disabled in development)</button>
                    <p className={styles.note}>Archive publication will require explicit consent and a verified purchase; this development screen does not record either.</p>
                </section>
            </div>}
        </section>
    </div>;
}

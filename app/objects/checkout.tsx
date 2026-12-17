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
    const allOver = getCoverage(draft, 'shirt', 'front') === 'all-over' || getCoverage(draft, 'shirt', 'back') === 'all-over';
    const productId = allOver ? 1414 : 733;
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
    const [catalogAttempt, setCatalogAttempt] = useState(0);

    useEffect(() => {
        let current = true;
        setLoading(true);
        setError('');
        fetch('/api/objects/checkout/catalog', { cache: 'no-store' }).then(async response => {
            const result = await response.json();
            if (!response.ok) throw Error(result.error);
            if (current) setCatalog(result);
        }).catch(error => { if (current) setError(error instanceof Error ? error.message : 'Catalog unavailable.'); })
            .finally(() => { if (current) setLoading(false); });
        return () => { current = false; };
    }, [catalogAttempt]);

    const product = catalog?.products.find(entry => entry.id === productId);
    const sizes = useMemo(() => [...new Set(product?.variants.map(variant => variant.size) ?? [])], [product]);
    const colors = useMemo(() => [...new Set(product?.variants.filter(variant => variant.size === size).map(variant => variant.color) ?? [])], [product, size]);
    const variant = product?.variants.find(entry => entry.size === size && entry.color === color);
    const currency = catalog?.currency ?? variant?.currency ?? 'MXN';
    const selectedRate = rates.find(rate => rate.id === selectedRateId) ?? rates[0];
    const total = variant && selectedRate ? Number(variant.retailPrice) + Number(selectedRate.rate) : null;
    useEffect(() => {
        const preferred = product?.variants.find(entry => entry.size === 'M' && (allOver || entry.color.toLowerCase() === 'black'))
            ?? product?.variants.find(entry => entry.size === 'M') ?? product?.variants[0];
        if (preferred) {
            setSize(preferred.size);
            setColor(preferred.color);
        }
    }, [product, allOver]);

    useEffect(() => {
        if (!product || !size || !color) return;
        const selected = product.variants.find(entry => entry.size === size && entry.color === color) ?? product.variants.find(entry => entry.size === size);
        if (selected && (selected.size !== size || selected.color !== color)) {
            setSize(selected.size);
            setColor(selected.color);
        }
    }, [product, size, color]);

    useEffect(() => {
        if (!variant) return;
        const controller = new AbortController();
        setShippingLoading(true);
        setError('');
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

    function changeDestination(key: string) {
        setDestinationKey(key);
        setDestination({ ...DESTINATIONS[key] });
        setError('');
    }

    return <div className={`${styles.modalBackdrop} ${styles.checkoutBackdrop}`} role="presentation">
        <section className={styles.checkoutModal} role="dialog" aria-modal="true" aria-labelledby="checkout-heading">
            <header className={styles.checkoutHeader}>
                <div>
                    <span className={styles.eyebrow}>Development checkout · no payment or order submitted</span>
                    <h2 id="checkout-heading">Order this T-shirt</h2>
                    <p className={styles.note}>Select your size and delivery destination to review your estimated total.</p>
                </div>
                <button type="button" className={styles.checkoutClose} aria-label="Close order review" onClick={onClose}>×</button>
            </header>
            {loading && <p role="status">Loading current Printful variants…</p>}
            {error && <p className={styles.checkoutError} role="alert">{error}</p>}
            {!loading && !catalog && <button type="button" onClick={() => setCatalogAttempt(attempt => attempt + 1)}>Retry product catalog</button>}
            {!loading && catalog && <div className={styles.checkoutLayout}>
                <section className={styles.checkoutOptions} aria-label="Product selection">
                    <label>Product<input readOnly value={product?.title ?? 'Product unavailable'} /></label>
                    <div className={styles.checkoutTwoColumn}>
                        <label>Size<select value={size} onChange={event => setSize(event.target.value)}>{sizes.map(option => <option key={option}>{option}</option>)}</select></label>
                        <label>Colour<select value={color} onChange={event => setColor(event.target.value)}>{colors.map(option => <option key={option}>{option}</option>)}</select></label>
                    </div>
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
                    <div className={styles.checkoutPreviewRow}>
                        <SavedDesignThumbnail draft={draft} />
                        <div className={styles.checkoutPreviewNotes}>
                            <p className={styles.note}>Your composition stays private in this local review.</p>
                            {allOver && <p className={styles.checkoutWarning}>All-over printing is pending physical sample approval. Production remains disabled.</p>}
                        </div>
                    </div>
                    <dl className={styles.priceList}>
                        <div><dt>Estimated retail price</dt><dd>{variant ? money(variant.retailPrice, variant.currency) : '—'}</dd></div>
                        <div><dt>Delivery</dt><dd>{selectedRate ? money(selectedRate.rate, selectedRate.currency) : '—'}</dd></div>
                        <div className={styles.total}><dt>Estimated total</dt><dd>{total === null ? '—' : money(total, currency)}</dd></div>
                    </dl>
                    <label className={styles.consent}><input type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)} />
                        I would like to be asked for consent to publish this purchased composition in the Collective Archive.</label>
                    <button className={styles.primary} disabled>Continue to checkout (disabled in development)</button>
                    <p className={styles.note}>Publication requires explicit consent and a verified purchase. Neither is recorded in this test.</p>
                </section>
            </div>}
        </section>
    </div>;
}

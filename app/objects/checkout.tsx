'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { getCoverage } from './design';
import type { Draft } from './design';
import { validateCheckoutDestination, type CheckoutCountry } from '../../lib/checkout-destination';
import { launchCoverage, checkoutTotalCents, type LaunchCoverage } from '../../lib/checkout-pricing';
import { createManufacturingFiles } from './manufacturing';
import { uniqueMockupViews } from '../../lib/printful-mockup-views';
import type { PublicEntry } from './design';
import styles from './studio.module.css';

const GarmentPreview = dynamic(() => import('./garment-preview'), { ssr: false, loading: () => <p role="status">Loading garment preview…</p> });

type Variant = { id: number; name: string; size: string; color: string; colorCode: string | null; retailPrice: string; currency: string; availabilityRegions: string[] };
type Product = { id: number; title: string; brand: string | null; model: string | null; variants: Variant[]; sizeChart: { measurements: Array<{ size: string; chestWidthCm: number; bodyLengthCm: number }>; source: string; note: string } | null };
type Catalog = { currency: string; products: Product[]; retailPrices: Record<LaunchCoverage, string> };
type Rate = { id: string; name: string; rate: string; currency: string; minDeliveryDays?: number; maxDeliveryDays?: number };
type Destination = { countryCode: string; city: string; postalCode: string; stateCode: string };
type Mockup = { placement: string; variant_ids: number[]; mockup_url: string; extra?: Array<{ title?: string; option?: string; option_group?: string; url: string }> };
type MockupTask = { task_key: string; status: 'pending' | 'completed' | 'failed'; error?: string; mockups?: Mockup[] };
type CheckoutResult = 'success' | 'cancelled';
type PaymentCheck = 'checking' | 'confirmed' | 'pending' | 'unavailable';

function money(amount: string | number, currency: string) {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(Number(amount));
}

export default function Checkout({ draft, onClose, result, orderId, basketOrder = false, onPaymentConfirmed }: { draft: Draft; onClose: () => void; result?: CheckoutResult | null; orderId?: string | null; basketOrder?: boolean; onPaymentConfirmed?: () => void }) {
    const [catalog, setCatalog] = useState<Catalog | null>(null);
    const printCoverage = launchCoverage(getCoverage(draft, 'shirt', 'front'), getCoverage(draft, 'shirt', 'back'));
    const allOver = printCoverage === 'all-over';
    const productId = allOver ? 1414 : 733;
    const [size, setSize] = useState('');
    const [color, setColor] = useState('');
    const [countries, setCountries] = useState<CheckoutCountry[]>([]);
    const [destination, setDestination] = useState<Destination>({ countryCode: 'MX', city: '', postalCode: '', stateCode: '' });
    const [previewSide, setPreviewSide] = useState<'front' | 'back'>(draft.side === 'back' ? 'back' : 'front');
    const [rates, setRates] = useState<Rate[]>([]);
    const [selectedRateId, setSelectedRateId] = useState('');
    const [consent, setConsent] = useState(false);
    const [previewAuthorized, setPreviewAuthorized] = useState(false);
    const [previewBusy, setPreviewBusy] = useState(false);
    const [previewTask, setPreviewTask] = useState<MockupTask | null>(null);
    const [previewViewIndex, setPreviewViewIndex] = useState(0);
    const [previewError, setPreviewError] = useState('');
    const [loading, setLoading] = useState(true);
    const [shippingLoading, setShippingLoading] = useState(false);
    const [error, setError] = useState('');
    const [catalogAttempt, setCatalogAttempt] = useState(0);
    const [sandboxReady, setSandboxReady] = useState(false);
    const [checkoutBusy, setCheckoutBusy] = useState(false);
    const [checkoutError, setCheckoutError] = useState('');
    const checkoutInFlight = useRef(false);
    const checkoutIdempotencyKey = useRef('');
    const [paymentCheck, setPaymentCheck] = useState<PaymentCheck>('checking');
    const [publicationConsent, setPublicationConsent] = useState(false);
    const [publicationBusy, setPublicationBusy] = useState(false);
    const [publicationError, setPublicationError] = useState('');
    const [publishedEntry, setPublishedEntry] = useState<PublicEntry | null>(null);
    const [publicationDeclined, setPublicationDeclined] = useState(false);
    const basketCleared = useRef(false);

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

    useEffect(() => {
        let current = true;
        fetch('/api/objects/checkout/status', { cache: 'no-store' }).then(async response => {
            const status = await response.json() as { enabled?: boolean };
            if (current) setSandboxReady(response.ok && status.enabled === true);
        }).catch(() => { if (current) setSandboxReady(false); });
        return () => { current = false; };
    }, []);

    useEffect(() => {
        let current = true;
        fetch('/api/objects/checkout/countries', { cache: 'no-store' }).then(async response => {
            const result = await response.json();
            if (!response.ok) throw Error(result.error);
            if (current) setCountries(result.countries ?? []);
        }).catch(error => { if (current) setError(error instanceof Error ? error.message : 'Delivery countries unavailable.'); });
        return () => { current = false; };
    }, []);

    const product = catalog?.products.find(entry => entry.id === productId);
    const sizes = useMemo(() => [...new Set(product?.variants.map(variant => variant.size) ?? [])], [product]);
    const colors = useMemo(() => [...new Set(product?.variants.filter(variant => variant.size === size).map(variant => variant.color) ?? [])], [product, size]);
    const variant = product?.variants.find(entry => entry.size === size && entry.color === color);
    const currency = catalog?.currency ?? variant?.currency ?? 'MXN';
    const selectedRate = rates.find(rate => rate.id === selectedRateId) ?? rates[0];
    const retailPrice = variant && catalog?.retailPrices[printCoverage];
    const total = retailPrice && selectedRate ? checkoutTotalCents(retailPrice, selectedRate.rate, selectedRate.currency) / 100 : null;
    const selectedCountry = countries.find(country => country.code === destination.countryCode);
    const hasDeliveryInput = Boolean(destination.city.trim() || destination.postalCode.trim() || destination.stateCode.trim());
    const destinationError = hasDeliveryInput ? validateCheckoutDestination(destination, selectedCountry) : '';
    const destinationReady = Boolean(destination.countryCode && destination.city.trim() && destination.postalCode.trim() && (!selectedCountry?.states.length || destination.stateCode.trim()));
    const previewViews = useMemo(() => uniqueMockupViews(previewTask?.mockups ?? []), [previewTask]);
    const selectedMockup = previewViews[previewViewIndex] ?? previewViews[0];
    const compositionKey = useMemo(() => JSON.stringify(draft), [draft]);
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
        if (!variant || !destinationReady || destinationError) {
            setRates([]);
            setShippingLoading(false);
            return;
        }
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
    }, [productId, variant?.id, destination, destinationError, destinationReady]);

    useEffect(() => {
        setPreviewTask(null);
        setPreviewViewIndex(0);
        setPreviewError('');
        checkoutIdempotencyKey.current = '';
        setCheckoutError('');
    }, [productId, variant?.id, compositionKey]);

    useEffect(() => {
        if (result !== 'success' || !orderId) {
            setPaymentCheck(result === 'success' ? 'unavailable' : 'checking');
            return;
        }
        let current = true;
        setPaymentCheck('checking');
        setPublicationConsent(false);
        setPublicationError('');
        setPublishedEntry(null);
        setPublicationDeclined(false);
        const parameter = basketOrder ? 'basket_order_id' : 'order_id';
        fetch(`/api/objects/checkout/result?${parameter}=${encodeURIComponent(orderId)}`, { cache: 'no-store' }).then(async response => {
            const payload = await response.json() as { confirmed?: boolean };
            if (current) {
                const confirmed = response.ok && payload.confirmed === true;
                setPaymentCheck(confirmed ? 'confirmed' : 'pending');
                if (confirmed && basketOrder && !basketCleared.current) {
                    basketCleared.current = true;
                    onPaymentConfirmed?.();
                }
            }
        }).catch(() => { if (current) setPaymentCheck('unavailable'); });
        return () => { current = false; };
    }, [basketOrder, onPaymentConfirmed, result, orderId]);

    async function publishPurchasedComposition() {
        if (!orderId || paymentCheck !== 'confirmed' || !publicationConsent || publicationBusy || publishedEntry) return;
        setPublicationBusy(true);
        setPublicationError('');
        try {
            const response = await fetch('/api/objects/checkout/publish', {
                method: 'POST', headers: { 'Content-Type': 'application/json', Origin: window.location.origin },
                body: JSON.stringify({ orderId, consent: true, composition: draft }),
            });
            const payload = await response.json() as { entry?: PublicEntry; error?: string };
            if (!response.ok || !payload.entry) throw Error(payload.error ?? 'Publication could not be confirmed.');
            setPublishedEntry(payload.entry);
            setPublicationConsent(false);
        } catch (failure) { setPublicationError(failure instanceof Error ? failure.message : 'Publication could not be confirmed.'); }
        finally { setPublicationBusy(false); }
    }

    const checkoutReady = sandboxReady && Boolean(variant && selectedRate && destinationReady && !destinationError && !shippingLoading && !checkoutBusy);

    async function continueToCheckout() {
        if (!checkoutReady || !variant || !selectedRate || checkoutInFlight.current) return;
        checkoutInFlight.current = true;
        setCheckoutBusy(true);
        setCheckoutError('');
        if (!checkoutIdempotencyKey.current) checkoutIdempotencyKey.current = `objects-${crypto.randomUUID().replaceAll('-', '')}`;
        try {
            const response = await fetch('/api/objects/checkout/session', {
                method: 'POST', headers: { 'Content-Type': 'application/json', Origin: window.location.origin },
                body: JSON.stringify({ idempotencyKey: checkoutIdempotencyKey.current, productId, variantId: variant.id, coverage: printCoverage, destination, shippingRateId: selectedRate.id, composition: draft, archiveConsent: consent }),
            });
            const payload = await response.json() as { checkoutUrl?: string; error?: string };
            if (!response.ok || !payload.checkoutUrl || !/^https:\/\//.test(payload.checkoutUrl)) throw Error(payload.error ?? 'Test checkout is unavailable.');
            window.location.assign(payload.checkoutUrl);
        } catch (checkoutFailure) {
            checkoutInFlight.current = false;
            setCheckoutBusy(false);
            setCheckoutError(checkoutFailure instanceof Error ? checkoutFailure.message : 'Test checkout is unavailable.');
        }
    }

    if (result) return <div className={`${styles.modalBackdrop} ${styles.checkoutBackdrop}`} role="presentation">
        <section className={styles.checkoutModal} role="dialog" aria-modal="true" aria-labelledby="checkout-result-heading">
            <header className={styles.checkoutHeader}><div><span className={styles.eyebrow}>Stripe test checkout</span><h2 id="checkout-result-heading">{result === 'success' && paymentCheck === 'confirmed' ? 'Test checkout complete' : result === 'cancelled' ? 'Checkout cancelled' : 'Confirming test payment'}</h2></div><button type="button" className={styles.checkoutClose} aria-label="Close checkout result" onClick={onClose}>×</button></header>
            <p className={styles.note}>{result === 'cancelled' ? 'No payment was taken. Your composition remains private and unchanged.' : paymentCheck === 'confirmed' ? 'Stripe and the private order record confirm the paid sandbox transaction. No live payment or manufacturing order was created.' : paymentCheck === 'unavailable' ? 'The payment return was received, but the private server could not confirm the test payment yet.' : 'The payment return was received. The server is confirming Stripe payment status before marking checkout complete.'}</p>
            {result === 'success' && paymentCheck === 'confirmed' && !basketOrder && !publicationDeclined && <section aria-label="Optional Collective Archive publication" className={styles.publicationReview}>
                <h3>{publishedEntry ? `Published as OBJECT No. ${publishedEntry.number.padStart(6, '0')}` : 'Share this composition?'}</h3>
                {!publishedEntry && <><div className={styles.checkoutGarmentPreview}><GarmentPreview compact draft={{ ...draft, side: previewSide }} selected={undefined} onSelect={() => undefined} onChange={() => undefined} onSide={setPreviewSide} /></div><label className={styles.consent}><input type="checkbox" checked={publicationConsent} disabled={publicationBusy} onChange={event => setPublicationConsent(event.target.checked)} />I explicitly consent to publish this purchased composition in the Collective Archive and allow visitors to remix a copy.</label><button type="button" className={styles.primary} disabled={!publicationConsent || publicationBusy} onClick={publishPurchasedComposition}>{publicationBusy ? 'Publishing…' : 'Publish to the Collective Archive'}</button><button type="button" onClick={() => setPublicationDeclined(true)} disabled={publicationBusy}>Keep private</button></>}
                {publishedEntry && <Link href="/objects/archive">View it in the Collective Archive ↗</Link>}
                {publicationError && <p className={styles.checkoutError} role="alert">{publicationError}</p>}
            </section>}
            {result === 'success' && paymentCheck === 'confirmed' && !basketOrder && publicationDeclined && <p className={styles.note} role="status">Kept private. This composition was not added to the Collective Archive.</p>}
            <button type="button" className={styles.primary} onClick={onClose}>{result === 'cancelled' ? 'Back to order review' : paymentCheck === 'confirmed' ? 'Return to studio' : 'Return to studio'}</button>
        </section>
    </div>;

    function changeCountry(countryCode: string) {
        setDestination(previous => ({ ...previous, countryCode, stateCode: '' }));
        setError('');
    }

    async function previewProduct() {
        if (!variant || !previewAuthorized || previewBusy) return;
        setPreviewBusy(true);
        setPreviewError('');
        setPreviewTask(null);
        setPreviewViewIndex(0);
        try {
            const manufacturing = await createManufacturingFiles(draft);
            if (!manufacturing.profile || manufacturing.profile.productId !== productId || manufacturing.files.length === 0) {
                throw Error('Verified manufacturing artwork is not available for this product.');
            }
            const form = new FormData();
            form.set('productId', String(productId));
            form.set('variantId', String(variant.id));
            form.set('authorized', 'true');
            form.set('placements', JSON.stringify(manufacturing.files.map(file => file.placement.key)));
            manufacturing.files.forEach(file => form.append('artwork', file.blob, `${file.placement.key}.png`));
            const response = await fetch('/api/objects/checkout/mockup', { method: 'POST', body: form });
            const result = await response.json() as { task?: MockupTask; error?: string };
            if (!response.ok || !result.task) throw Error(result.error ?? 'Manufacturer preview could not be started.');
            let task = result.task;
            for (let attempt = 0; attempt < 20 && task.status === 'pending'; attempt += 1) {
                // Printful recommends waiting at least ten seconds before the first poll.
                await new Promise(resolve => window.setTimeout(resolve, attempt === 0 ? 10000 : 5000));
                const taskResponse = await fetch(`/api/objects/checkout/mockup?taskKey=${encodeURIComponent(task.task_key)}`, { cache: 'no-store' });
                const next = await taskResponse.json() as MockupTask & { error?: string };
                if (!taskResponse.ok) throw Error(next.error ?? 'Manufacturer preview status could not be read.');
                task = next;
            }
            if (task.status === 'failed') throw Error(typeof task.error === 'string' ? task.error : 'Printful could not generate this preview.');
            if (task.status !== 'completed') throw Error('Printful preview is still processing. Please try again shortly.');
            setPreviewTask(task);
        } catch (previewFailure) {
            setPreviewError(previewFailure instanceof Error ? previewFailure.message : 'Manufacturer preview unavailable.');
        } finally {
            setPreviewBusy(false);
        }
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
                    <details className={styles.sizeGuide}><summary>Size guide</summary>{product?.sizeChart ? <><p>{product.sizeChart.note}</p><table><thead><tr><th>Size</th><th>Chest width</th><th>Body length</th></tr></thead><tbody>{product.sizeChart.measurements.filter(measurement => sizes.includes(measurement.size)).map(measurement => <tr key={measurement.size}><th>{measurement.size}</th><td>{measurement.chestWidthCm} cm / {(measurement.chestWidthCm / 2.54).toFixed(1)} in</td><td>{measurement.bodyLengthCm} cm / {(measurement.bodyLengthCm / 2.54).toFixed(1)} in</td></tr>)}</tbody></table><a href={product.sizeChart.source} target="_blank" rel="noreferrer">Manufacturer size chart</a></> : <p>Manufacturer measurements are not available for this product.</p>}</details>
                    <label>Country<select value={destination.countryCode} onChange={event => changeCountry(event.target.value)}><option value="">Choose a country</option>{countries.map(country => <option key={country.code} value={country.code}>{country.name}</option>)}</select></label>
                    <div className={styles.checkoutThreeColumn}>
                        <label>City<input value={destination.city} onChange={event => setDestination(previous => ({ ...previous, city: event.target.value }))} placeholder="City" /></label>
                        <label>{selectedCountry?.states.length ? 'State / province' : 'State / province (optional)'}<input value={destination.stateCode} onChange={event => setDestination(previous => ({ ...previous, stateCode: event.target.value }))} placeholder="Province or region" /></label>
                        <label>Postal code<input value={destination.postalCode} onChange={event => setDestination(previous => ({ ...previous, postalCode: event.target.value }))} placeholder={destination.countryCode === 'MX' ? '00000' : destination.countryCode === 'US' ? '10001' : 'Postal code'} /></label>
                    </div>
                    {destinationError && <p className={styles.checkoutError} role="alert">{destinationError}</p>}
                    {shippingLoading && <p role="status">Requesting a live shipping quotation…</p>}
                    {!shippingLoading && rates.length > 0 && <fieldset className={styles.rateList}><legend>Delivery options</legend>{rates.map(rate => <label key={rate.id}><input type="radio" name="shipping-rate" checked={selectedRate?.id === rate.id} onChange={() => setSelectedRateId(rate.id)} /><span>{rate.name}<small>{rate.minDeliveryDays && rate.maxDeliveryDays ? `${rate.minDeliveryDays}–${rate.maxDeliveryDays} days` : 'Estimated delivery'} · {money(rate.rate, rate.currency)}</small></span></label>)}</fieldset>}
                    {!shippingLoading && !rates.length && variant && destinationReady && <p className={styles.note}>No delivery option is currently returned for this destination.</p>}
                    <div className={styles.checkoutPurchaseSummary} aria-label="Purchase summary">
                        <dl className={styles.priceList}>
                            <div><dt>Retail price · {printCoverage === 'oversized' ? 'Large print' : printCoverage === 'all-over' ? 'All-over print' : 'Standard print'}</dt><dd>{retailPrice ? money(retailPrice, currency) : '—'}</dd></div>
                            <div><dt>Delivery</dt><dd>{selectedRate ? money(selectedRate.rate, selectedRate.currency) : '—'}</dd></div>
                            <div className={styles.total}><dt>Estimated total</dt><dd>{total === null ? '—' : money(total, currency)}</dd></div>
                        </dl>
                        <label className={styles.consent}><input type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)} />
                            Ask me before publishing this composition to the Collective Archive.</label>
                        {checkoutError && <p className={styles.checkoutError} role="alert">{checkoutError}</p>}
                        <button className={styles.primary} disabled={!checkoutReady} onClick={continueToCheckout}>{checkoutBusy ? 'Opening secure checkout…' : sandboxReady ? 'Continue to checkout' : 'Checkout unavailable in this environment'}</button>
                        <p className={styles.note}>Development prices in MXN. Taxes and final production costs pending review. Publication requires explicit consent and a verified purchase.</p>
                    </div>
                </section>
                <section className={styles.orderReview} aria-label="Product preview">
                    <h3>{selectedMockup ? 'Product preview' : 'Your composition'}</h3>
                    <div className={styles.checkoutPreviewRow}>
                        {selectedMockup ? <div className={styles.officialMockup} aria-label="Official Printful product preview">
                            <div className={styles.checkoutPreviewToolbar} role="group" aria-label="Official mockup viewing angle">
                                {previewViews.map((view, index) => <button key={`${view.url}-${index}`} type="button" aria-pressed={previewViewIndex === index} onClick={() => setPreviewViewIndex(index)}>{view.label}</button>)}
                            </div>
                            <figure><img src={selectedMockup.url} alt={`Printful ${selectedMockup.label} product mockup`} /><figcaption>{selectedMockup.label}</figcaption></figure>
                        </div> : <div className={styles.checkoutGarmentPreview} aria-label="Garment composition preview">
                            <div className={styles.checkoutPreviewToolbar} role="group" aria-label="Garment view"><button type="button" aria-pressed={previewSide === 'front'} onClick={() => setPreviewSide('front')}>Front</button><button type="button" aria-pressed={previewSide === 'back'} onClick={() => setPreviewSide('back')}>Back</button></div>
                            <GarmentPreview compact draft={{ ...draft, side: previewSide }} selected={undefined} onSelect={() => undefined} onChange={() => undefined} onSide={setPreviewSide} />
                        </div>}
                        <div className={styles.checkoutPreviewNotes}>
                            
                            {allOver && <p className={styles.checkoutWarning}>All-over printing is pending physical sample approval. Production remains disabled.</p>}
                            <label className={styles.consent}><input type="checkbox" checked={previewAuthorized} onChange={event => {
                                setPreviewAuthorized(event.target.checked);
                                if (!event.target.checked) { setPreviewTask(null); setPreviewError(''); }
                            }} />
                                Allow temporary artwork upload to Printful for this preview only.</label>
                            <button type="button" className={styles.previewProductButton} disabled={!variant || !previewAuthorized || previewBusy} onClick={previewProduct}>
                                {previewBusy ? 'Generating Printful preview…' : selectedMockup ? 'Regenerate preview' : 'Preview product'}
                            </button>
                            <p className={styles.note}>Temporary artwork is removed after completion.</p>
                            {previewError && <p className={styles.checkoutError} role="alert">{previewError}</p>}
                        </div>
                    </div>
                </section>
            </div>}
        </section>
    </div>;
}

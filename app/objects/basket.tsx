'use client';

import { createContext, useContext, useEffect, useMemo, useReducer, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { basketQuantity, basketReducer, basketSubtotalCents, BASKET_STORAGE_KEY, createBasketItem, EMPTY_BASKET, readBasket, snapshotComposition } from '../../lib/basket';
import type { BasketItem, BasketSource, BasketState } from '../../lib/basket';
import { getCoverage, PRODUCTS } from './design';
import type { Draft } from './design';
import { createShareCard } from './share-card';
import { normalizeCountries, validateCheckoutDestination, type CheckoutCountry } from '../../lib/checkout-destination';
import styles from './studio.module.css';

type CatalogVariant = { id: number; name: string; size: string; color: string; colorCode: string | null; retailPrice: string; currency: string };
type CatalogProduct = { id: number; title: string; variants: CatalogVariant[] };
type Catalog = { currency: string; products: CatalogProduct[] };
type BasketContextValue = { state: BasketState; quantity: number; subtotalCents: number; open: boolean; setOpen: (open: boolean) => void; configure: (draft: Draft, source?: BasketSource, archiveNumber?: string) => void; add: (item: BasketItem) => void; update: (id: string, changes: Partial<Pick<BasketItem, 'quantity' | 'variantId' | 'size' | 'color' | 'unitPrice' | 'shippingEstimate'>>) => void; remove: (id: string) => void; duplicate: (id: string) => void; clear: () => void };
const BasketContext = createContext<BasketContextValue | null>(null);
const sizes = ['XS', 'S', 'M', 'L', 'XL', '2XL'];
const fallbackColours = ['White', 'Black', 'Stone'];

export function useBasket() { const value = useContext(BasketContext); if (!value) throw Error('BasketProvider is required'); return value; }

export function BasketProvider({ children }: { children: ReactNode }) {
    const [state, dispatch] = useReducer(basketReducer, EMPTY_BASKET);
    const [open, setOpen] = useState(false);
    const [ready, setReady] = useState(false);
    const [configuration, setConfiguration] = useState<{ draft: Draft; source: BasketSource; archiveNumber?: string } | null>(null);
    useEffect(() => {
        try { dispatch({ type: 'restore', state: readBasket(window.localStorage.getItem(BASKET_STORAGE_KEY)) }); } catch { window.localStorage.removeItem(BASKET_STORAGE_KEY); }
        setReady(true);
        const sync = (event: StorageEvent) => { if (event.key !== BASKET_STORAGE_KEY) return; try { dispatch({ type: 'restore', state: readBasket(event.newValue) }); } catch { /* Ignore invalid cross-tab state. */ } };
        window.addEventListener('storage', sync); return () => window.removeEventListener('storage', sync);
    }, []);
    useEffect(() => { if (ready) window.localStorage.setItem(BASKET_STORAGE_KEY, JSON.stringify(state)); }, [ready, state]);
    const value = useMemo<BasketContextValue>(() => ({
        state, quantity: basketQuantity(state), subtotalCents: basketSubtotalCents(state), open, setOpen,
        configure: (draft, source = 'original', archiveNumber) => { setConfiguration({ draft: snapshotComposition(draft), source, archiveNumber }); setOpen(true); },
        add: item => { dispatch({ type: 'add', item }); setConfiguration(null); setOpen(true); },
        update: (id, changes) => dispatch({ type: 'update', id, changes }), remove: id => dispatch({ type: 'remove', id }),
        duplicate: id => dispatch({ type: 'duplicate', id, newId: `basket-${Date.now()}-${Math.random().toString(36).slice(2)}` }),
        clear: () => dispatch({ type: 'clear' }),
    }), [open, ready, state]);
    return <BasketContext.Provider value={value}>{children}<BasketDrawer configuration={configuration} clearConfiguration={() => setConfiguration(null)} /></BasketContext.Provider>;
}

export function BasketButton() {
    const { quantity, setOpen } = useBasket();
    return <button type="button" className={styles.basketButton} onClick={() => setOpen(true)} aria-label={`Shopping bag${quantity ? `, ${quantity} item${quantity === 1 ? '' : 's'}` : ''}`} title="Shopping bag"><svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 8h14l-1 13H6L5 8ZM9 8V6a3 3 0 0 1 6 0v2" /></svg>{quantity > 0 && <span className={styles.basketCount}>{quantity}</span>}</button>;
}

export function AddToBagButton({ draft, source = 'original', archiveNumber }: { draft: Draft; source?: BasketSource; archiveNumber?: string }) {
    const { configure } = useBasket();
    const disabled = Object.values(draft.designs).every(layers => !layers?.length) && !Object.values(draft.wraps ?? {}).some(layers => layers?.length);
    return <button type="button" className={styles.orderButton} disabled={disabled} onClick={() => configure(draft, source, archiveNumber)}>Add to bag</button>;
}

function BasketDrawer({ configuration, clearConfiguration }: { configuration: { draft: Draft; source: BasketSource; archiveNumber?: string } | null; clearConfiguration: () => void }) {
    const { state, open, setOpen, update, remove, duplicate, subtotalCents } = useBasket();
    const [checkout, setCheckout] = useState(false);
    const [previewItem, setPreviewItem] = useState<BasketItem | null>(null);
    useEffect(() => { if (!open) setPreviewItem(null); }, [open]);
    if (!open) return null;
    return <div className={styles.basketOverlay} role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setOpen(false); }}><aside className={styles.basketDrawer} role="dialog" aria-modal="true" aria-labelledby="basket-title"><header className={styles.basketHeader}><div><span className={styles.eyebrow}>GABAYET OBJECTS</span><h2 id="basket-title">{checkout ? 'Delivery' : 'Your bag'}</h2></div><button type="button" onClick={() => setOpen(false)} aria-label="Close shopping bag">×</button></header>{configuration && <BasketConfigurator {...configuration} onDone={clearConfiguration} />}{!configuration && state.items.length === 0 && <div className={styles.basketEmpty}><p>Your bag is empty.</p><button type="button" onClick={() => setOpen(false)}>Continue designing</button></div>}{!configuration && state.items.length > 0 && !checkout && <><div className={styles.basketItems}>{state.items.map(item => <BasketLine key={item.id} item={item} update={update} remove={remove} duplicate={duplicate} onPreview={() => setPreviewItem(item)} />)}</div><div className={styles.basketTotals}><span>Subtotal</span><strong>{subtotalCents ? money(subtotalCents / 100, state.items[0].currency) : 'Price at checkout'}</strong><small>Shipping, taxes and any supplier-separated shipments are calculated from a fresh destination quotation.</small></div><div className={styles.basketActions}><button type="button" onClick={() => setOpen(false)}>Continue designing</button><button type="button" className={styles.primary} onClick={() => setCheckout(true)}>Proceed to checkout</button></div></>}{!configuration && state.items.length > 0 && checkout && <BasketCheckout onBack={() => setCheckout(false)} />}{previewItem && <div className={styles.basketPreviewModal} role="dialog" aria-modal="true" aria-label="Garment preview"><button type="button" className={styles.basketPreviewClose} onClick={() => setPreviewItem(null)} aria-label="Close garment preview">×</button><BasketPreview item={previewItem} large /></div>}</aside></div>;
}

function BasketCheckout({ onBack }: { onBack: () => void }) {
    const { state } = useBasket();
    type DeliveryCountry = CheckoutCountry & { stateNames: Record<string, string> };
    const [countries, setCountries] = useState<DeliveryCountry[]>([]); const [countryCode, setCountryCode] = useState('MX'); const [stateCode, setStateCode] = useState(''); const [city, setCity] = useState(''); const [postalCode, setPostalCode] = useState(''); const [error, setError] = useState(''); const [loading, setLoading] = useState(false); const [attempted, setAttempted] = useState(false);
    useEffect(() => { fetch('/api/objects/checkout/countries', { cache: 'no-store' }).then(response => response.ok ? response.json() : Promise.reject(Error('Country list unavailable.'))).then(value => { const raw = Array.isArray(value?.countries) ? value.countries : []; const normalized = normalizeCountries(raw); setCountries(normalized.map(country => ({ ...country, stateNames: Object.fromEntries((raw.find((entry: { code: string }) => entry.code === country.code)?.states ?? []).map((entry: { code: string; name: string }) => [entry.code, entry.name])) }))); }).catch(caught => setError(caught instanceof Error ? caught.message : 'Country list unavailable.')); }, []);
    const selectedCountry = countries.find(country => country.code === countryCode); const stateOptions = selectedCountry?.states ?? []; const postalPlaceholder = countryCode === 'MX' ? '00000' : countryCode === 'US' ? '10001' : countryCode === 'GB' ? 'SW1A 1AA' : 'Postal code';
    function changeCountry(value: string) { setCountryCode(value); setStateCode(''); setError(''); }
    function destinationError() { return validateCheckoutDestination({ countryCode, stateCode, city, postalCode }, selectedCountry); }
    async function submit(event: FormEvent) { event.preventDefault(); setAttempted(true); const validationError = destinationError(); if (validationError) { setError(validationError); return; } setError(''); setLoading(true); try { const payload = { idempotencyKey: `basket-${crypto.randomUUID()}`, destination: { countryCode, stateCode, city, postalCode }, items: state.items.map(item => ({ id: item.id, provider: item.provider, productId: item.productId, variantId: item.variantId, coverage: item.coverage, quantity: item.quantity, composition: item.composition })) }; const quote = await fetch('/api/objects/checkout/basket-quote', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) }); const result = await quote.json(); if (!quote.ok) throw Error(result.error ?? 'Delivery quotation unavailable.'); const selected = Object.fromEntries((result.lines as Array<{ id: string; shipping: Array<{ id: string }> }>).map(line => [line.id, line.shipping[0]?.id]).filter(([, id]) => id)); const session = await fetch('/api/objects/checkout/basket-session', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...payload, items: payload.items.map(item => ({ ...item, shippingRateId: selected[item.id] })) }) }); const sessionResult = await session.json(); if (!session.ok) throw Error(sessionResult.error ?? 'Checkout is unavailable in this environment.'); window.location.assign(sessionResult.checkoutUrl); } catch (caught) { setError(caught instanceof Error ? caught.message : 'Checkout is unavailable in this environment.'); } finally { setLoading(false); } }
    return <form className={styles.basketConfigurator} onSubmit={submit}><p className={styles.eyebrow}>Secure test checkout</p><p className={styles.note}>Your bag is preserved if checkout is cancelled. Compatible products share one provider quotation; prices are validated on the server.</p><label>Country<select value={countryCode} onChange={event => changeCountry(event.target.value)} required><option value="">Choose a country</option>{countries.map(country => <option key={country.code} value={country.code}>{country.name}</option>)}</select></label>{stateOptions.length ? <label>State / region<select value={stateCode} onChange={event => { setStateCode(event.target.value); setError(''); }} required><option value="">Choose a region</option>{stateOptions.map(code => <option key={code} value={code}>{selectedCountry?.stateNames[code] ?? code}</option>)}</select></label> : <label>State / region<input value={stateCode} onChange={event => { setStateCode(event.target.value); setError(''); }} placeholder="Province or region (optional)" /></label>}<label>City<input value={city} onChange={event => { setCity(event.target.value); setError(''); }} placeholder="City" required /></label><label>Postal code<input value={postalCode} onChange={event => { setPostalCode(event.target.value); setError(''); }} placeholder={postalPlaceholder} autoCapitalize="characters" required /></label>{attempted && error && <p className={styles.checkoutError} role="alert">{error}</p>}<div className={styles.basketActions}><button type="button" onClick={onBack}>Back to bag</button><button type="submit" className={styles.primary} disabled={loading}>{loading ? 'Checking delivery…' : 'Get shipping & checkout'}</button></div></form>;
}

function BasketConfigurator({ draft, source, archiveNumber, onDone }: { draft: Draft; source: BasketSource; archiveNumber?: string; onDone: () => void }) {
    const { add } = useBasket();
    const productId = getCoverage(draft, 'shirt', 'front') === 'all-over' ? 1414 : 733;
    const [catalog, setCatalog] = useState<Catalog | null>(null); const [size, setSize] = useState('M'); const [color, setColor] = useState(fallbackColours[0]); const [variantId, setVariantId] = useState(0); const [quantity, setQuantity] = useState(1); const [error, setError] = useState('');
    useEffect(() => { fetch('/api/objects/checkout/catalog', { cache: 'no-store' }).then(response => response.ok ? response.json() : null).then(value => setCatalog(value)).catch(() => undefined); }, []);
    const product = catalog?.products.find(entry => entry.id === productId); const variants = product?.variants ?? []; const availableSizes = variants.length ? [...new Set(variants.map(variant => variant.size))] : sizes; const availableColours = variants.length ? [...new Set(variants.map(variant => variant.color))] : fallbackColours; const selected = variants.find(variant => variant.id === variantId) ?? variants.find(variant => variant.size === size && variant.color === color); const actualSize = selected?.size ?? size; const actualColor = selected?.color ?? color;
    function chooseSize(value: string) { setSize(value); const variant = variants.find(entry => entry.size === value && entry.color === color) ?? variants.find(entry => entry.size === value); if (variant) setVariantId(variant.id); }
    function chooseColor(value: string) { setColor(value); const variant = variants.find(entry => entry.size === size && entry.color === value) ?? variants.find(entry => entry.color === value); if (variant) setVariantId(variant.id); }
    function addItem() { if (variants.length && !selected) { setError('Select an available size and colour.'); return; } add(createBasketItem({ provider: 'printful', source, archiveNumber, composition: snapshotComposition(draft), productId, productTitle: product?.title ?? PRODUCTS.shirt.label, variantId: selected?.id ?? variantId, size: actualSize, color: actualColor, coverage: getCoverage(draft, 'shirt', 'front'), quantity, unitPrice: selected?.retailPrice ?? null, currency: catalog?.currency ?? 'MXN' })); }
    return <section className={styles.basketConfigurator} aria-label="Choose product options"><p className={styles.eyebrow}>Add a snapshot to your bag</p><h3>{product?.title ?? PRODUCTS.shirt.label}</h3><label>Size<select value={actualSize} onChange={event => chooseSize(event.target.value)}>{availableSizes.map(value => <option key={value}>{value}</option>)}</select></label><label>Colour<select value={actualColor} onChange={event => chooseColor(event.target.value)}>{availableColours.map(value => <option key={value}>{value}</option>)}</select></label><label>Quantity<input type="number" min="1" max="20" value={quantity} onChange={event => setQuantity(Math.max(1, Math.min(20, Number(event.target.value) || 1)))} /></label><p className={styles.note}>{selected ? `${money(selected.retailPrice, selected.currency)} each` : 'Price and variant confirmation will be performed securely at checkout.'}</p>{error && <p className={styles.checkoutError} role="alert">{error}</p>}<div className={styles.basketActions}><button type="button" onClick={onDone}>Cancel</button><button type="button" className={styles.primary} onClick={addItem}>Add to bag</button></div></section>;
}

function BasketPreview({ item, large = false }: { item: BasketItem; large?: boolean }) {
    const [src, setSrc] = useState(''); const [error, setError] = useState(false); const [revision, setRevision] = useState(0);
    useEffect(() => { let active = true; let objectUrl = ''; setSrc(''); setError(false); createShareCard(item.composition).then(blob => { if (!active) return; objectUrl = URL.createObjectURL(blob); setSrc(objectUrl); }).catch(() => { if (active) setError(true); }); return () => { active = false; if (objectUrl) URL.revokeObjectURL(objectUrl); }; }, [item.composition, revision]);
    return <div className={`${styles.basketPreviewWrap} ${large ? styles.basketPreviewLarge : ''}`}><div className={styles.basketLinePreview}>{src ? <img src={src} alt={`Front and back preview of ${item.productTitle}`} /> : <span>{error ? 'Preview unavailable' : 'Preparing preview…'}</span>}</div>{!large && <button type="button" className={styles.basketRegenerate} onClick={event => { event.stopPropagation(); setRevision(value => value + 1); }}>Regenerate preview</button>}</div>;
}

function BasketLine({ item, update, remove, duplicate, onPreview }: { item: BasketItem; update: BasketContextValue['update']; remove: BasketContextValue['remove']; duplicate: BasketContextValue['duplicate']; onPreview: () => void }) {
    return <article className={styles.basketLine}><div className={styles.basketPreviewButton} role="button" tabIndex={0} onClick={onPreview} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onPreview(); } }} aria-label={`Open preview for ${item.productTitle}`}><BasketPreview item={item} /></div><div className={styles.basketLineBody}><strong>{item.archiveNumber ? `OBJECT No. ${item.archiveNumber.padStart(6, '0')}` : 'Private composition'}</strong><span>{item.productTitle} · {item.coverage}</span><span>{item.size} · {item.color}</span><div className={styles.basketLineMeta}>{item.unitPrice ? money(item.unitPrice, item.currency) : 'Price pending'}<label>Qty <input aria-label={`Quantity for ${item.productTitle}`} type="number" min="1" max="20" value={item.quantity} onChange={event => update(item.id, { quantity: Number(event.target.value) || 1 })} /></label></div><div className={styles.basketLineActions}><button type="button" onClick={() => duplicate(item.id)}>Duplicate</button><button type="button" onClick={() => remove(item.id)}>Remove</button></div></div></article>;
}

function money(amount: string | number, currency: string) { return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(Number(amount)); }

import type { Draft } from '../app/objects/design';

export const BASKET_STORAGE_KEY = 'gabayet-objects-basket-v1';
export const BASKET_VERSION = 1;
export const MAX_BASKET_ITEMS = 50;
export const MAX_ITEM_QUANTITY = 20;

export type BasketSource = 'original' | 'remix' | 'archive';
export type BasketProvider = 'printful' | 'mexican-manufacturer' | 'artist-produced';

export type BasketItem = {
    id: string;
    version: 1;
    provider: BasketProvider;
    source: BasketSource;
    archiveNumber?: string;
    composition: Draft;
    productId: number;
    productTitle: string;
    variantId: number;
    size: string;
    color: string;
    coverage: 'standard' | 'oversized' | 'all-over';
    quantity: number;
    unitPrice: string | null;
    currency: string;
    shippingEstimate?: { amount: string; currency: string; minDays?: number; maxDays?: number };
    addedAt: string;
};

export type BasketState = { version: 1; items: BasketItem[] };

export type BasketAction =
    | { type: 'add'; item: BasketItem }
    | { type: 'update'; id: string; changes: Partial<Pick<BasketItem, 'quantity' | 'variantId' | 'size' | 'color' | 'unitPrice' | 'shippingEstimate'>> }
    | { type: 'remove'; id: string }
    | { type: 'duplicate'; id: string; newId: string }
    | { type: 'replace'; item: BasketItem }
    | { type: 'clear' }
    | { type: 'restore'; state: BasketState };

export const EMPTY_BASKET: BasketState = { version: BASKET_VERSION, items: [] };

function finiteString(value: unknown, maximum = 200) {
    return typeof value === 'string' && value.length > 0 && value.length <= maximum;
}

function validItem(value: unknown): value is BasketItem {
    if (!value || typeof value !== 'object') return false;
    const item = value as Partial<BasketItem>;
    const quantity = item.quantity;
    return item.version === 1 && finiteString(item.id, 100) && finiteString(item.provider, 40)
        && finiteString(item.source, 20) && item.composition !== undefined
        && Number.isInteger(item.productId) && Number.isInteger(item.variantId)
        && finiteString(item.productTitle) && finiteString(item.size, 40) && finiteString(item.color, 80)
        && ['standard', 'oversized', 'all-over'].includes(item.coverage ?? '')
        && typeof quantity === 'number' && Number.isInteger(quantity) && quantity >= 1 && quantity <= MAX_ITEM_QUANTITY
        && (item.unitPrice === null || finiteString(item.unitPrice, 30)) && finiteString(item.currency, 8)
        && finiteString(item.addedAt, 40);
}

export function readBasket(raw: string | null): BasketState {
    if (!raw) return EMPTY_BASKET;
    const parsed = JSON.parse(raw) as Partial<BasketState>;
    if (parsed.version !== BASKET_VERSION || !Array.isArray(parsed.items) || parsed.items.length > MAX_BASKET_ITEMS) throw Error('Invalid basket');
    const ids = new Set<string>();
    const items = parsed.items.map(item => {
        if (!validItem(item) || ids.has(item.id)) throw Error('Invalid basket item');
        ids.add(item.id);
        return item;
    });
    return { version: BASKET_VERSION, items };
}

export function basketReducer(state: BasketState, action: BasketAction): BasketState {
    if (action.type === 'restore') return readBasket(JSON.stringify(action.state));
    if (action.type === 'clear') return EMPTY_BASKET;
    if (action.type === 'add') {
        if (state.items.length >= MAX_BASKET_ITEMS || !validItem(action.item)) return state;
        return { ...state, items: [...state.items, structuredItem(action.item)] };
    }
    if (action.type === 'remove') return { ...state, items: state.items.filter(item => item.id !== action.id) };
    if (action.type === 'duplicate') {
        const item = state.items.find(entry => entry.id === action.id);
        if (!item || state.items.length >= MAX_BASKET_ITEMS || !finiteString(action.newId, 100)) return state;
        return { ...state, items: [...state.items, { ...structuredItem(item), id: action.newId, addedAt: new Date().toISOString() }] };
    }
    if (action.type === 'replace') return { ...state, items: state.items.map(item => item.id === action.item.id && validItem(action.item) ? structuredItem(action.item) : item) };
    return {
        ...state,
        items: state.items.map(item => item.id !== action.id ? item : {
            ...item,
            ...action.changes,
            quantity: Math.max(1, Math.min(MAX_ITEM_QUANTITY, Math.trunc(action.changes.quantity ?? item.quantity))),
        }),
    };
}

function structuredItem<T>(value: T): T {
    return JSON.parse(JSON.stringify(value)) as T;
}

export function createBasketItem(input: Omit<BasketItem, 'id' | 'version' | 'addedAt'> & { id?: string }): BasketItem {
    const id = input.id ?? (globalThis.crypto?.randomUUID?.() ?? `basket-${Date.now()}-${Math.random().toString(36).slice(2)}`);
    return { ...structuredItem(input), id, version: 1, addedAt: new Date().toISOString() };
}

export function basketQuantity(state: BasketState) {
    return state.items.reduce((total, item) => total + item.quantity, 0);
}

export function basketSubtotalCents(state: BasketState) {
    return state.items.reduce((total, item) => total + (item.unitPrice && /^\d+(?:\.\d{1,2})?$/.test(item.unitPrice) ? Math.round(Number(item.unitPrice) * 100) * item.quantity : 0), 0);
}

export function snapshotComposition(draft: Draft): Draft {
    return structuredItem(draft);
}

export const DEFAULT_RETAIL_MARKUP_BPS = 3000;

export function parseRetailMarkupBps(raw: string | undefined) {
    if (raw === undefined || raw.trim() === '') return DEFAULT_RETAIL_MARKUP_BPS;
    const value = Number(raw);
    if (!Number.isInteger(value) || value < 0 || value > 100000) throw Error('Invalid retail pricing configuration.');
    return value;
}

export function calculateRetailPrice(manufacturingPrice: string | number, markupBps: number) {
    const amount = typeof manufacturingPrice === 'number' ? manufacturingPrice : Number(manufacturingPrice);
    if (!Number.isFinite(amount) || amount < 0 || !Number.isInteger(markupBps) || markupBps < 0) throw Error('Invalid price.');
    const cents = Math.round(amount * 100);
    return (Math.ceil(cents * (10000 + markupBps) / 10000) / 100).toFixed(2);
}

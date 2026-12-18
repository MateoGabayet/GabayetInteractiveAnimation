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

// Provisional single-item launch prices, in integer Mexican centavos.
// These are development prices; live sales require tax and production-cost approval.
export const LAUNCH_CURRENCY = 'MXN';
export const LAUNCH_RETAIL_CENTS = { standard: 89900, oversized: 99900, 'all-over': 129900 } as const;
export type LaunchCoverage = keyof typeof LAUNCH_RETAIL_CENTS;

export function launchCoverage(front: LaunchCoverage, back: LaunchCoverage): LaunchCoverage {
    if (front === 'all-over' || back === 'all-over') return 'all-over';
    return front === 'oversized' || back === 'oversized' ? 'oversized' : 'standard';
}

export function launchRetailPrice(coverage: LaunchCoverage, productId: number): string {
    if (!Object.hasOwn(LAUNCH_RETAIL_CENTS, coverage) || productId !== (coverage === 'all-over' ? 1414 : 733)) throw Error('Invalid launch product or print coverage.');
    return (LAUNCH_RETAIL_CENTS[coverage] / 100).toFixed(2);
}

export function checkoutTotalCents(retail: string, shipping: string, shippingCurrency: string): number {
    if (shippingCurrency !== LAUNCH_CURRENCY) throw Error('Shipping currency does not match checkout currency.');
    function cents(amount: string) {
        if (!/^\d{1,8}(?:\.\d{1,2})?$/.test(amount)) throw Error('Invalid checkout amount.');
        return Math.round(Number(amount) * 100);
    }
    return cents(retail) + cents(shipping);
}

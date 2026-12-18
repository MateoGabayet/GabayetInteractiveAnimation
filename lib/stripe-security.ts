import { createHmac, timingSafeEqual } from 'node:crypto';

const WEBHOOK_TOLERANCE_SECONDS = 300;

export type StripeMode = 'test' | 'live' | 'unconfigured' | 'invalid';

export function stripeMode(secretKey: string | undefined): StripeMode {
    if (!secretKey) return 'unconfigured';
    if (secretKey.startsWith('sk_test_')) return 'test';
    if (secretKey.startsWith('sk_live_')) return 'live';
    return 'invalid';
}

export function verifyStripeSignature(payload: string, signature: string, secret: string, nowSeconds = Math.floor(Date.now() / 1000)) {
    const values = new Map<string, string[]>();
    for (const part of signature.split(',')) {
        const [key, value] = part.split('=', 2);
        if (key && value) values.set(key, [...(values.get(key) ?? []), value]);
    }
    const timestamp = Number(values.get('t')?.[0]);
    const signatures = values.get('v1') ?? [];
    if (!Number.isInteger(timestamp) || Math.abs(nowSeconds - timestamp) > WEBHOOK_TOLERANCE_SECONDS || !signatures.length) return false;
    const expected = createHmac('sha256', secret).update(`${timestamp}.${payload}`).digest('hex');
    return signatures.some(candidate => {
        if (!/^[a-f0-9]{64}$/.test(candidate)) return false;
        return timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(candidate, 'hex'));
    });
}

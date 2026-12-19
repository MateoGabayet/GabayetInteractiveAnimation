import { objectsPreviewOnly } from '../../../../../lib/objects-release-mode';
import { stripeCheckoutConfigured } from '../../../../../lib/stripe-checkout-server';

export const runtime = 'nodejs';

export function GET() {
    if (objectsPreviewOnly()) return Response.json({ enabled: false }, { headers: { 'Cache-Control': 'no-store' } });
    return Response.json({ enabled: stripeCheckoutConfigured({
        secretKey: process.env.STRIPE_SECRET_KEY ?? '',
        webhookSecret: process.env.STRIPE_WEBHOOK_SECRET ?? '',
        supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL ?? '',
        supabaseSecretKey: process.env.SUPABASE_SECRET_KEY ?? '',
        origin: process.env.OBJECTS_APP_ORIGIN ?? '',
        taxEnabled: process.env.STRIPE_TAX_ENABLED === 'true',
    }) }, { headers: { 'Cache-Control': 'no-store' } });
}

import { ASSET_IDS } from '../../../../../lib/assets';
import { createPurchasePublicationHandlers } from '../../../../../lib/purchase-publication-server';
import { objectsPreviewOnly, previewDisabledResponse } from '../../../../../lib/objects-release-mode';

export const runtime = 'nodejs';

const handlers = createPurchasePublicationHandlers({
    stripeSecretKey: process.env.STRIPE_SECRET_KEY ?? '',
    supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL ?? '',
    supabaseSecretKey: process.env.SUPABASE_SECRET_KEY ?? '',
    origin: process.env.OBJECTS_APP_ORIGIN ?? '',
}, { assets: ASSET_IDS });

export const POST = (request: Request) => objectsPreviewOnly() ? previewDisabledResponse() : handlers.publish(request);

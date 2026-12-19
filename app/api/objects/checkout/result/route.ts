import { stripeCheckoutHandlers } from '../../../../../lib/stripe-checkout-server';
import { objectsPreviewOnly, previewDisabledResponse } from '../../../../../lib/objects-release-mode';

export const runtime = 'nodejs';

export const GET = async (request: Request) => {
    if (objectsPreviewOnly()) return previewDisabledResponse();
    try { return await stripeCheckoutHandlers.checkoutStatus(request); }
    catch { return Response.json({ error: 'The test checkout status could not be verified.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } }); }
};

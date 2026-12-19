import { stripeCheckoutHandlers } from '../../../../../lib/stripe-checkout-server';
import { objectsPreviewOnly, previewDisabledResponse } from '../../../../../lib/objects-release-mode';

export const runtime = 'nodejs';
export const POST = async (request: Request) => {
    if (objectsPreviewOnly()) return previewDisabledResponse();
    try { return await stripeCheckoutHandlers.webhook(request); }
    catch { return Response.json({ error: 'The payment webhook could not be processed.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } }); }
};

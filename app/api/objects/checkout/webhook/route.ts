import { stripeCheckoutHandlers } from '../../../../../lib/stripe-checkout-server';

export const runtime = 'nodejs';
export const POST = async (request: Request) => {
    try { return await stripeCheckoutHandlers.webhook(request); }
    catch { return Response.json({ error: 'The payment webhook could not be processed.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } }); }
};

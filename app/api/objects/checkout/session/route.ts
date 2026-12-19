import { objectsPreviewOnly, previewDisabledResponse } from '../../../../../lib/objects-release-mode';
import { stripeCheckoutHandlers } from '../../../../../lib/stripe-checkout-server';

export const runtime = 'nodejs';
export const POST = async (request: Request) => {
    if (objectsPreviewOnly()) return previewDisabledResponse();
    try { return await stripeCheckoutHandlers.createSession(request); }
    catch (error) { const status = error instanceof Error && 'status' in error && typeof (error as { status?: unknown }).status === 'number' ? (error as { status: number }).status : 503; return Response.json({ error: error instanceof Error ? error.message : 'The test checkout could not be created.' }, { status, headers: { 'Cache-Control': 'no-store' } }); }
};

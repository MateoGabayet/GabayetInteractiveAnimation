import { basketCheckoutHandler } from '../../../../../lib/basket-checkout-server';
import { objectsPreviewOnly, previewDisabledResponse } from '../../../../../lib/objects-release-mode';
export const runtime = 'nodejs';
export async function POST(request: Request) { if (objectsPreviewOnly()) return previewDisabledResponse(); try { return await basketCheckoutHandler.session(request); } catch (error) { const status = error instanceof Error && 'status' in error && typeof (error as { status?: unknown }).status === 'number' ? (error as { status: number }).status : 503; return Response.json({ error: error instanceof Error ? error.message : 'The basket checkout could not be created.' }, { status, headers: { 'Cache-Control': 'no-store' } }); } }

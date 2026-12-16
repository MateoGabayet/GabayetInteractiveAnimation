import { founderHandlers } from '../../../../lib/objects-server';

export const runtime = 'nodejs';
export const GET = founderHandlers.session;
export const POST = founderHandlers.signIn;
export const DELETE = founderHandlers.signOut;

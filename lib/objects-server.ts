import 'server-only';
import { ASSET_IDS } from './assets';
import { PUBLIC_ID, readPublicEntry } from '../app/objects/design';
import { createFounderHandlers, PUBLIC_SELECT } from './collective-server';

export const founderHandlers = createFounderHandlers({
    url: process.env.NEXT_PUBLIC_SUPABASE_URL ?? '',
    publicKey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '',
    secretKey: process.env.SUPABASE_SECRET_KEY ?? '',
    founderId: process.env.OBJECTS_FOUNDER_USER_ID ?? '',
    founderEmail: process.env.OBJECTS_FOUNDER_EMAIL ?? '',
    origin: process.env.OBJECTS_APP_ORIGIN ?? '',
}, { assets: ASSET_IDS });

export async function getPublicComposition(id: string) {
    if (!PUBLIC_ID.test(id)) return null;
    const projectUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const publicKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    if (!projectUrl || !publicKey) throw Error('Archive not configured');
    const url = new URL('/rest/v1/collective_designs', projectUrl);
    url.search = new URLSearchParams({ select: PUBLIC_SELECT, id: `eq.${id}`, status: 'eq.published', limit: '1' }).toString();
    const response = await fetch(url, { headers: { apikey: publicKey }, cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw Error('Archive unavailable');
    const rows: unknown = await response.json();
    if (!Array.isArray(rows)) throw Error('Invalid archive response');
    return rows.length ? readPublicEntry(rows[0], ASSET_IDS) : null;
}

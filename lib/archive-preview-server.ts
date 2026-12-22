import { ARCHIVE_ASSET_IDS } from './archive-preview-assets.ts';
import { readDraft } from '../app/objects/design.ts';
import type { Draft } from '../app/objects/design.ts';
import { renderArchivePreview } from './archive-preview-renderer.ts';
import { archivePreviewPath, signArchivePreview, storeArchivePreview } from './archive-preview-storage.ts';

type ArchiveRow = {
    id: string;
    object_number: string;
    composition: unknown;
    preview_status: 'pending' | 'processing' | 'ready' | 'failed';
    preview_attempts: number;
    front_preview_path: string | null;
    back_preview_path: string | null;
    preview_generated_at: string | null;
};

type ArchivePageRow = ArchiveRow & { front_preview_url: string | null; back_preview_url: string | null };
type Job = { id: string; draft: Draft; resolve: (value: boolean) => void };

const jobs: Job[] = [];
const queued = new Map<string, Promise<boolean>>();
let running = false;

function config() {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, '');
    const secret = process.env.SUPABASE_SECRET_KEY;
    if (!url || !secret) throw Error('Archive service is not configured.');
    return { url, secret };
}

async function supabase(path: string, init: RequestInit = {}) {
    const { url, secret } = config();
    const headers = new Headers(init.headers);
    headers.set('apikey', secret);
    headers.set('Authorization', `Bearer ${secret}`);
    if (init.body) headers.set('Content-Type', 'application/json');
    return fetch(`${url}${path}`, { ...init, headers, cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(30000) });
}

async function publishedRow(id: string) {
    const response = await supabase(`/rest/v1/collective_designs?select=id,object_number::text,composition,preview_status,preview_attempts,front_preview_path,back_preview_path,preview_generated_at&id=eq.${encodeURIComponent(id)}&status=eq.published&limit=1`);
    if (!response.ok) throw Error('Archive lookup failed.');
    const rows = await response.json() as ArchiveRow[];
    return rows[0] ?? null;
}

async function updatePreview(id: string, values: Record<string, unknown>) {
    const response = await supabase(`/rest/v1/collective_designs?id=eq.${encodeURIComponent(id)}&status=eq.published`, {
        method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(values),
    });
    if (!response.ok) throw Error('Archive preview status update failed.');
}

async function processJob(job: Job) {
    const row = await publishedRow(job.id);
    if (!row) return false;
    for (let attempt = Math.max(1, row.preview_attempts + 1); attempt <= 3; attempt += 1) {
        try {
            await updatePreview(job.id, { preview_status: 'processing', preview_attempts: attempt });
            const front = await renderArchivePreview(job.draft, 'front');
            const frontPath = await storeArchivePreview(job.id, 'front', front);
            const back = await renderArchivePreview(job.draft, 'back');
            const backPath = await storeArchivePreview(job.id, 'back', back);
            await updatePreview(job.id, {
                preview_status: 'ready', preview_attempts: attempt,
                front_preview_path: frontPath, back_preview_path: backPath,
                preview_generated_at: new Date().toISOString(),
            });
            return true;
        } catch {
            if (attempt === 3) {
                await updatePreview(job.id, { preview_status: 'failed', preview_attempts: attempt });
                return false;
            }
        }
    }
    return false;
}

async function pump() {
    if (running) return;
    running = true;
    try {
        while (jobs.length) {
            const job = jobs.shift()!;
            try { job.resolve(await processJob(job)); }
            catch { job.resolve(false); }
            queued.delete(job.id);
        }
    } finally {
        running = false;
    }
}

export function enqueueArchivePreview(id: string, draft: Draft) {
    const existing = queued.get(id);
    if (existing) return existing;
    const promise = new Promise<boolean>(resolve => jobs.push({ id, draft, resolve }));
    queued.set(id, promise);
    void pump();
    return promise;
}

export async function backfillArchivePreviews(forceReady = false) {
    const statusFilter = forceReady ? '' : '&preview_status=neq.ready';
    const response = await supabase(`/rest/v1/collective_designs?select=id,composition,preview_status,preview_attempts&status=eq.published${statusFilter}&order=object_number.asc&limit=100`);
    if (!response.ok) throw Error('Archive backfill lookup failed.');
    const rows = await response.json() as Array<{ id: string; composition: unknown }>;
    let completed = 0;
    for (const row of rows) {
        const draft = readDraft(JSON.stringify(row.composition), ARCHIVE_ASSET_IDS);
        if (await enqueueArchivePreview(row.id, draft)) completed += 1;
    }
    return { queued: rows.length, completed };
}

export async function archivePage(offset: number, limit: number) {
    const safeOffset = Math.max(0, Math.min(10000, Math.floor(offset)));
    const safeLimit = Math.max(1, Math.min(24, Math.floor(limit)));
    const response = await supabase(`/rest/v1/collective_designs?select=id,object_number::text,composition,preview_status,preview_attempts,front_preview_path,back_preview_path,preview_generated_at&status=eq.published&order=object_number.desc&offset=${safeOffset}&limit=${safeLimit + 1}`, {
        headers: { Prefer: 'count=exact' },
    });
    if (!response.ok) throw Error('Archive lookup failed.');
    const rows = await response.json() as ArchiveRow[];
    const hasMore = rows.length > safeLimit;
    const entries: ArchivePageRow[] = [];
    for (const row of rows.slice(0, safeLimit)) {
        const validPaths = row.preview_status === 'ready'
            && row.front_preview_path === archivePreviewPath(row.id, 'front')
            && row.back_preview_path === archivePreviewPath(row.id, 'back');
        entries.push({
            ...row,
            front_preview_url: validPaths ? await signArchivePreview(row.front_preview_path!) : null,
            back_preview_url: validPaths ? await signArchivePreview(row.back_preview_path!) : null,
        });
    }
    const totalValue = response.headers.get('content-range')?.split('/').at(-1);
    const total = totalValue && totalValue !== '*' ? Number(totalValue) : undefined;
    return { entries, hasMore, total: Number.isFinite(total) ? total : undefined };
}

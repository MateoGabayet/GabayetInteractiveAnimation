import 'server-only';
import { createHash, randomUUID } from 'node:crypto';
import { createPrintfulClient, type PrintfulMockupTask, type PrintfulMockupTaskRequest } from './printful-server';
import { validateMockupFiles as validateTemporaryFiles, validatePreviewAuthorization, validatePreviewPlacements, type MockupArtworkFile } from './printful-mockup-validation';
import { removeTemporaryPreview, signedTemporaryPreview, storeTemporaryPreview } from './printful-preview-storage';
import { getManufacturingProfile } from './printful-profiles';

type PreviewInput = { productId: number; variantId: number; files: MockupArtworkFile[]; authorized: boolean; artworkKey?: string };
type PreviewResult = { task: PrintfulMockupTask; cached: boolean };
type ArtworkUpload = { type: string; bytes: ArrayBuffer };

const taskCache = new Map<string, { task: PrintfulMockupTask; expiresAt: number }>();
const taskFiles = new Map<string, string[]>();
const requestTimes: number[] = [];
const CACHE_MS = 72 * 60 * 60 * 1000;
const WINDOW_MS = 60 * 1000;
const TEMPORARY_FILE_MS = 20 * 60 * 1000;

function cacheKey(input: PreviewInput) {
    return createHash('sha256').update(JSON.stringify([input.productId, input.variantId, input.artworkKey ?? input.files])).digest('hex');
}

async function cleanup(paths: string[]) {
    await Promise.allSettled(paths.map(path => removeTemporaryPreview(path)));
}

function scheduleCleanup(taskKey: string, paths: string[]) {
    taskFiles.set(taskKey, paths);
    const timer = setTimeout(() => {
        const pending = taskFiles.get(taskKey);
        if (!pending) return;
        taskFiles.delete(taskKey);
        void cleanup(pending);
    }, TEMPORARY_FILE_MS);
    timer.unref?.();
}

function rateLimit() {
    const now = Date.now();
    while (requestTimes[0] !== undefined && now - requestTimes[0] >= WINDOW_MS) requestTimes.shift();
    if (requestTimes.length >= 2) throw Error('Manufacturer preview rate limit reached. Try again later.');
    requestTimes.push(now);
}

function printfulPosition(productId: number, variantId: number, placement: string) {
    const profile = getManufacturingProfile(productId, variantId);
    const panel = profile?.placements.find(item => item.key === placement);
    if (!panel) throw Error(`No verified Printful printfile profile for ${placement}.`);
    return {
        area_width: panel.width,
        area_height: panel.height,
        width: panel.width,
        height: panel.height,
        top: 0,
        left: 0,
    };
}

function printfulPlacement(productId: number, placement: string) {
    if (productId !== 1414) return placement;
    return `${placement}_dtfabric`;
}

function mockupSelections(info: { option_groups?: string[]; options?: string[] }) {
    const options = (info.options ?? []).filter(option => option === 'Front' || option === 'Back');
    const groups = (info.option_groups ?? []).filter(group => group === 'Flat' || /^(men's|men\b)/i.test(group)).slice(0, 2);
    return { option_groups: groups, options };
}

export async function createDevelopmentMockupPreview(input: PreviewInput): Promise<PreviewResult> {
    validatePreviewAuthorization(input.authorized);
    if (![733, 1414].includes(input.productId) || !Number.isInteger(input.variantId)) throw Error('Unsupported Printful preview variant.');
    validateTemporaryFiles(input.files);
    const key = cacheKey(input);
    const cached = taskCache.get(key);
    if (cached && cached.expiresAt > Date.now()) return { task: cached.task, cached: true };
    rateLimit();
    const client = createPrintfulClient();
    const product = await client.getCatalogProduct(input.productId);
    if (!product.variants?.some(variant => variant.id === input.variantId)) throw Error('Select an available Printful variant.');
    const selections = mockupSelections(await client.getPrintfiles(input.productId));
    const request: PrintfulMockupTaskRequest = {
        variant_ids: [input.variantId],
        format: 'png',
        width: 1200,
        ...selections,
        files: input.files.map(file => ({
            ...file,
            type: printfulPlacement(input.productId, file.type),
            position: printfulPosition(input.productId, input.variantId, file.type),
        })),
    };
    const task = await client.createMockupTask(input.productId, request);
    taskCache.set(key, { task, expiresAt: Date.now() + CACHE_MS });
    return { task, cached: false };
}

export async function readDevelopmentMockupTask(taskKey: string) {
    if (!/^[A-Za-z0-9-]{4,120}$/.test(taskKey)) throw Error('Invalid manufacturer preview task.');
    const task = await createPrintfulClient().getMockupTask(taskKey);
    if (task.status === 'completed' || task.status === 'failed') {
        const paths = taskFiles.get(taskKey);
        if (paths) {
            taskFiles.delete(taskKey);
            await cleanup(paths);
        }
    }
    return task;
}

export function validateMockupFiles(files: PreviewInput['files']) {
    return validateTemporaryFiles(files);
}

export async function createStoredDevelopmentMockupPreview(input: {
    productId: number;
    variantId: number;
    uploads: ArtworkUpload[];
    authorized: boolean;
}): Promise<PreviewResult> {
    validatePreviewAuthorization(input.authorized);
    if (![733, 1414].includes(input.productId) || !Number.isInteger(input.variantId)) throw Error('Unsupported Printful preview variant.');
    validatePreviewPlacements(input.productId, input.uploads.map(upload => upload.type));
    if (input.uploads.some(upload => upload.bytes.byteLength < 1 || upload.bytes.byteLength > 15 * 1024 * 1024)) {
        throw Error('Manufacturing artwork files must be between 1 byte and 15 MB.');
    }

    const requestId = randomUUID();
    const paths = input.uploads.map(upload => `checkout/${requestId}/${upload.type}.png`);
    const artworkKey = createHash('sha256').update(Buffer.concat(input.uploads.map(upload => Buffer.from(upload.bytes)))).digest('hex');
    try {
        await Promise.all(input.uploads.map((upload, index) => storeTemporaryPreview(paths[index], upload.bytes)));
        const files = await Promise.all(paths.map(async (path, index) => ({
            type: input.uploads[index].type,
            url: await signedTemporaryPreview(path, 900),
        })));
        const result = await createDevelopmentMockupPreview({
            productId: input.productId, variantId: input.variantId, files, authorized: true, artworkKey,
        });
        if (result.cached) await cleanup(paths);
        else if (result.task.task_key) scheduleCleanup(result.task.task_key, paths);
        else await cleanup(paths);
        return result;
    } catch (error) {
        await cleanup(paths);
        throw error;
    }
}

import 'server-only';
import { createHash } from 'node:crypto';
import { createPrintfulClient, type PrintfulMockupTask, type PrintfulMockupTaskRequest } from './printful-server';
import { validateMockupFiles as validateTemporaryFiles, type MockupArtworkFile } from './printful-mockup-validation';

type PreviewInput = { productId: number; variantId: number; files: MockupArtworkFile[]; authorized: boolean };
type PreviewResult = { task: PrintfulMockupTask; cached: boolean };

const taskCache = new Map<string, { task: PrintfulMockupTask; expiresAt: number }>();
const requestTimes: number[] = [];
const CACHE_MS = 72 * 60 * 60 * 1000;
const WINDOW_MS = 60 * 1000;

function cacheKey(input: PreviewInput) {
    return createHash('sha256').update(JSON.stringify([input.productId, input.variantId, input.files])).digest('hex');
}

function rateLimit() {
    const now = Date.now();
    while (requestTimes[0] !== undefined && now - requestTimes[0] >= WINDOW_MS) requestTimes.shift();
    if (requestTimes.length >= 2) throw Error('Manufacturer preview rate limit reached. Try again later.');
    requestTimes.push(now);
}

export async function createDevelopmentMockupPreview(input: PreviewInput): Promise<PreviewResult> {
    if (input.authorized !== true) throw Error('Explicit artwork authorization is required.');
    if (![733, 1414].includes(input.productId) || !Number.isInteger(input.variantId)) throw Error('Unsupported Printful preview variant.');
    validateTemporaryFiles(input.files);
    const key = cacheKey(input);
    const cached = taskCache.get(key);
    if (cached && cached.expiresAt > Date.now()) return { task: cached.task, cached: true };
    rateLimit();
    const client = createPrintfulClient();
    const product = await client.getCatalogProduct(input.productId);
    if (!product.variants?.some(variant => variant.id === input.variantId)) throw Error('Select an available Printful variant.');
    const request: PrintfulMockupTaskRequest = { variant_ids: [input.variantId], format: 'png', width: 1200, files: input.files };
    const task = await client.createMockupTask(input.productId, request);
    taskCache.set(key, { task, expiresAt: Date.now() + CACHE_MS });
    return { task, cached: false };
}

export async function readDevelopmentMockupTask(taskKey: string) {
    if (!/^[A-Za-z0-9-]{4,120}$/.test(taskKey)) throw Error('Invalid manufacturer preview task.');
    return createPrintfulClient().getMockupTask(taskKey);
}

export function validateMockupFiles(files: PreviewInput['files']) {
    return validateTemporaryFiles(files);
}

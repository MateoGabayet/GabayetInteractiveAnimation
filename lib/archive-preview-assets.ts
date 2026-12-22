import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const entries = JSON.parse(readFileSync(join(process.cwd(), 'lib', 'stencils.json'), 'utf8')) as Array<{ id: string }>;
export const ARCHIVE_ASSET_IDS = new Set(entries.map(entry => entry.id));

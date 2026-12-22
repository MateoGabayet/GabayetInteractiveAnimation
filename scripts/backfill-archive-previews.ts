import { backfillArchivePreviews } from '../lib/archive-preview-server.ts';

try {
    const result = await backfillArchivePreviews(process.argv.includes('--force'));
    process.stdout.write(`Archive previews completed: ${result.completed}/${result.queued}\n`);
} catch {
    process.stderr.write('Archive preview backfill failed.\n');
    process.exitCode = 1;
}

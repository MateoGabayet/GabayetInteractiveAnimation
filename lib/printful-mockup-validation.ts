export type MockupArtworkFile = { type: string; url: string };

export function validateMockupFiles(files: MockupArtworkFile[]) {
    if (!files.length || files.length > 4) throw Error('A verified manufacturing file set is required.');
    if (files.some(file => !file.type || !/^https:\/\//.test(file.url) || file.url.length > 2048)) {
        throw Error('Manufacturer previews require temporary HTTPS artwork URLs.');
    }
    return true;
}

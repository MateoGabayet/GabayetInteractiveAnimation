export type MockupArtworkFile = { type: string; url: string };

export function validatePreviewAuthorization(authorized: boolean) {
    if (authorized !== true) throw Error('Explicit artwork authorization is required.');
    return true;
}

export function validatePreviewPlacements(productId: number, placements: string[]) {
    const expected = productId === 1414 ? ['front', 'back', 'sleeve_left', 'sleeve_right'] : ['front', 'back'];
    if (![733, 1414].includes(productId) || placements.length !== expected.length || placements.some(placement => !expected.includes(placement))) {
        throw Error('The selected variant requires its complete manufacturing artwork set.');
    }
    if (new Set(placements).size !== placements.length) throw Error('Each manufacturing placement must be supplied once.');
    return true;
}

export function validateMockupFiles(files: MockupArtworkFile[]) {
    if (!files.length || files.length > 4) throw Error('A verified manufacturing file set is required.');
    if (files.some(file => !file.type || !/^https:\/\//.test(file.url) || file.url.length > 2048)) {
        throw Error('Manufacturer previews require temporary HTTPS artwork URLs.');
    }
    return true;
}

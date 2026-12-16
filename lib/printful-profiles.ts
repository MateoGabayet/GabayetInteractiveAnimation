import { PRINTFUL_1414_MAPPING, type CompositionSegment } from './printful-1414-mapping.ts';

export const PRINTFUL_PROFILE_VERSION = '1.1.0';

export type ManufacturingPlacement = {
    key: string;
    printfileId: number;
    width: number;
    height: number;
    dpi: number;
    fillMode: 'fit' | 'cover';
    templateId: number;
    templateWidth: number;
    templateHeight: number;
    printAreaWidth: number;
    printAreaHeight: number;
    printAreaLeft: number;
    printAreaTop: number;
    mapping: 'verified' | 'unverified';
    templateImageUrl: string;
    compositionViewport: { x: number; y: number; width: number; height: number; flipX?: boolean };
    compositionSegments?: readonly CompositionSegment[];
};

export type ManufacturingProfile = {
    version: string;
    productId: 733 | 1414;
    productName: string;
    variantId: number;
    variantName: string;
    currency: 'MXN';
    placements: ManufacturingPlacement[];
    bleed: null;
    certificationBlockers: string[];
};

const premium733: ManufacturingProfile = {
    version: PRINTFUL_PROFILE_VERSION,
    productId: 733,
    productName: 'Unisex Premium T-Shirt | AS Colour 5001T',
    variantId: 18773,
    variantName: 'AS Colour 5001T (Black / M)',
    currency: 'MXN',
    bleed: null,
    certificationBlockers: ['Printful does not expose a separate bleed specification.'],
    placements: [
        { key: 'front', printfileId: 1, width: 1800, height: 2400, dpi: 150, fillMode: 'fit', templateId: 265541, templateWidth: 3000, templateHeight: 3000, printAreaWidth: 1019, printAreaHeight: 1359, printAreaLeft: 990, printAreaTop: 451, mapping: 'verified', templateImageUrl: '', compositionViewport: { x: 0, y: 0, width: 100, height: 100 } },
        { key: 'back', printfileId: 1, width: 1800, height: 2400, dpi: 150, fillMode: 'fit', templateId: 265596, templateWidth: 3000, templateHeight: 3000, printAreaWidth: 1019, printAreaHeight: 1359, printAreaLeft: 990, printAreaTop: 233, mapping: 'verified', templateImageUrl: '', compositionViewport: { x: 0, y: 0, width: 100, height: 100 } },
    ],
};

const allOver1414: ManufacturingProfile = {
    version: PRINTFUL_PROFILE_VERSION,
    productId: 1414,
    productName: 'All-Over Print Men’s Cotton Crew Neck T-Shirt',
    variantId: 33939,
    variantName: 'All-Over Print Men’s Cotton Crew Neck T-Shirt (White / M)',
    currency: 'MXN',
    bleed: null,
    certificationBlockers: [
        'Printful does not expose a separate bleed specification.',
        'The editor-to-cut-and-sew panel artwork mapping is not verified for sleeve continuity.',
        'The exact sleeve segment width and UV scale are not verified by the Printful template API.',
    ],
    placements: [
        { key: 'front', printfileId: 1340, width: 4200, height: 5400, dpi: 150, fillMode: 'cover', templateId: 1011155, templateWidth: 3000, templateHeight: 3000, printAreaWidth: 2332, printAreaHeight: 3000, printAreaLeft: 334, printAreaTop: 0, mapping: 'verified', templateImageUrl: 'https://files.cdn.printful.com/o/upload/api-template/40/40266c534a50fa05160b3337c4967360?v=1759152001', compositionViewport: { x: 0, y: 0, width: 100, height: 100 }, compositionSegments: PRINTFUL_1414_MAPPING.front },
        { key: 'back', printfileId: 1340, width: 4200, height: 5400, dpi: 150, fillMode: 'cover', templateId: 1011154, templateWidth: 3000, templateHeight: 3000, printAreaWidth: 2332, printAreaHeight: 3000, printAreaLeft: 334, printAreaTop: 0, mapping: 'verified', templateImageUrl: 'https://files.cdn.printful.com/o/upload/api-template/d6/d607d0757bd20a82539f22e590a7178e?v=1759151969', compositionViewport: { x: 100, y: 0, width: 100, height: 100 }, compositionSegments: PRINTFUL_1414_MAPPING.back },
        { key: 'sleeve_left', printfileId: 1341, width: 3000, height: 1800, dpi: 150, fillMode: 'cover', templateId: 1011156, templateWidth: 3000, templateHeight: 3000, printAreaWidth: 2971, printAreaHeight: 1788, printAreaLeft: 16, printAreaTop: 605, mapping: 'unverified', templateImageUrl: 'https://files.cdn.printful.com/o/upload/api-template/79/79cc2de406c78b361e58b861dfd39bb8?v=1759152047', compositionViewport: { x: 0, y: 0, width: 200, height: 100 }, compositionSegments: PRINTFUL_1414_MAPPING.sleeve_left },
        { key: 'sleeve_right', printfileId: 1341, width: 3000, height: 1800, dpi: 150, fillMode: 'cover', templateId: 1011157, templateWidth: 3000, templateHeight: 3000, printAreaWidth: 2971, printAreaHeight: 1788, printAreaLeft: 16, printAreaTop: 605, mapping: 'unverified', templateImageUrl: 'https://files.cdn.printful.com/o/upload/api-template/e2/e2690956d0269594b0a13826fc577877?v=1759152096', compositionViewport: { x: 0, y: 0, width: 200, height: 100 }, compositionSegments: PRINTFUL_1414_MAPPING.sleeve_right },
    ],
};

export const PRINTFUL_MANUFACTURING_PROFILES = { 733: premium733, 1414: allOver1414 } as const;

export function getManufacturingProfile(productId: number, variantId: number) {
    const profile = PRINTFUL_MANUFACTURING_PROFILES[productId as keyof typeof PRINTFUL_MANUFACTURING_PROFILES];
    if (!profile || profile.variantId !== variantId) return null;
    return profile;
}

export function certificationBlockers(profile: ManufacturingProfile | null) {
    if (!profile) return ['No exact Printful variant profile is available.'];
    return [...new Set(profile.certificationBlockers.concat(profile.placements.filter(placement => placement.mapping !== 'verified').map(placement => `${placement.key} panel mapping is not verified.`)))];
}

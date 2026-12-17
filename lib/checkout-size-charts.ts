export type SizeMeasurement = { size: string; chestWidthCm: number; bodyLengthCm: number };
export type CheckoutSizeChart = { measurements: SizeMeasurement[]; source: string; note: string };

const inches = (centimetres: number) => Number((centimetres / 2.54).toFixed(1));

export const CHECKOUT_SIZE_CHARTS: Record<number, CheckoutSizeChart> = {
    733: {
        source: 'https://www.ascolour.com.au/mens-staple-tee-5001/',
        note: 'Garment laid flat. Chest is pit-to-pit; body length is shoulder-to-hem. Measurements are manufacturer specifications.',
        measurements: [
            ['XS', 47, 68], ['S', 50, 71], ['M', 53.5, 75], ['L', 56.5, 78.5], ['XL', 60.5, 82], ['2XL', 64.5, 83.5], ['3XL', 68.5, 85],
        ].map(([size, chestWidthCm, bodyLengthCm]) => ({ size: String(size), chestWidthCm: Number(chestWidthCm), bodyLengthCm: Number(bodyLengthCm) })),
    },
    1414: {
        source: 'https://www.printful.com/custom/mens/all/all-over-print-mens-cotton-crew-neck-t-shirt',
        note: 'Garment laid flat. Chest is pit-to-pit; body length is shoulder-to-hem. Printful may allow a production tolerance of up to 5 cm.',
        measurements: [
            ['XS', 50.8, 69.9], ['S', 53.3, 72.4], ['M', 55.9, 74.9], ['L', 58.4, 77.5], ['XL', 61, 80], ['2XL', 63.5, 82.6],
        ].map(([size, chestWidthCm, bodyLengthCm]) => ({ size: String(size), chestWidthCm: Number(chestWidthCm), bodyLengthCm: Number(bodyLengthCm) })),
    },
};

export function sizeChartForProduct(productId: number) {
    return CHECKOUT_SIZE_CHARTS[productId] ?? null;
}

export function inchesForMeasurement(value: number) {
    return inches(value);
}

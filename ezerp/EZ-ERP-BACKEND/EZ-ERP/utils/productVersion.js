export const DEFAULT_PRODUCT_VERSION = 'V1';

export function normalizeProductVersion(value) {
    const raw = String(value ?? '').trim();
    if (!raw) return DEFAULT_PRODUCT_VERSION;
    const match = raw.match(/^v?\s*(\d+)$/i);
    if (match) {
        const number = Math.max(1, parseInt(match[1], 10) || 1);
        return `V${number}`;
    }
    return raw.toUpperCase();
}

export function versionQuery(value) {
    const version = normalizeProductVersion(value);
    if (version === DEFAULT_PRODUCT_VERSION) {
        return {
            $or: [
                { version },
                { version: { $exists: false } },
                { version: null },
                { version: '' }
            ]
        };
    }
    return { version };
}

export function productKey(designNumber, version) {
    return `${String(designNumber || '').trim()}::${normalizeProductVersion(version)}`;
}

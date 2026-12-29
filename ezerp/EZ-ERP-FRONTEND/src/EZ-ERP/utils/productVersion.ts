// Same rules as EZ-ERP-BACKEND/EZ-ERP/utils/productVersion.js, including legacy versions.
export function normalizeVersion(value?: string | null) {
    const raw = String(value ?? '').trim();
    if (!raw) return 'V1';
    const numeric = raw.match(/^v?\s*(\d+)$/i);
    return numeric ? 'V' + Math.max(1, parseInt(numeric[1], 10) || 1) : raw.toUpperCase();
}

export function compareVersions(a?: string, b?: string) {
    return normalizeVersion(a).localeCompare(normalizeVersion(b), 'zh-CN', { numeric: true });
}

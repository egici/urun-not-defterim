// page-key.js - shared by content script, popup and background service worker.
//
// Every note/alarm is stored under a "page key":
//   * Amazon / Keepa product pages -> the product ASIN (e.g. "B0ABCDE123").
//     The same product on different Amazon marketplaces intentionally shares
//     its notes, and imported spreadsheets are matched by ASIN, so the ASIN
//     alone (without the hostname) is the key. This is unchanged since 2.7.
//   * Any other page -> "url:" + origin + pathname of the full URL
//     (query string and #fragment are ignored), e.g. "url:https://example.com/a/b".
//
// Versions 2.7-2.8 used the first 10 characters of base64(URL) for non-Amazon
// pages. That prefix is the same for every https URL ("aHR0cHM6Ly"), so notes
// leaked across sites. Those old keys are migrated by background.js
// (see migrateLegacyKeys) into the "legacy" bucket.

/* exported UND_getPageKey, UND_isLegacyBase64Key, UND_LEGACY_KEY, UND_describeKey */

const UND_LEGACY_KEY = 'legacy';

function UND_getPageKey(urlString) {
    let u;
    try {
        u = new URL(urlString);
    } catch (e) {
        return null;
    }
    if (u.protocol !== 'http:' && u.protocol !== 'https:') {
        return null;
    }
    const host = u.hostname.toLowerCase();
    const pathAndQuery = u.pathname + u.search;

    // Amazon-style product URLs (same patterns as 2.7/2.8, so ASIN keys stay identical).
    const asinPatterns = [
        /\/dp\/([A-Z0-9]{10})/i,
        /\/gp\/product\/([A-Z0-9]{10})/i,
        /\/ASIN\/([A-Z0-9]{10})/i,
        /[?&]asin=([A-Z0-9]{10})/i
    ];
    for (const pattern of asinPatterns) {
        const m = pathAndQuery.match(pattern);
        if (m) {
            const asin = m[1].toUpperCase();
            if (/^[A-Z][A-Z0-9]{9}$/.test(asin)) {
                return asin;
            }
        }
    }

    // Keepa: keepa.com/#!product/6-B0ABCDE123
    if (host === 'keepa.com' || host.endsWith('.keepa.com')) {
        const m = (u.pathname + u.hash).match(/product\/\d+-([A-Z0-9]{10})/i);
        if (m && /^[A-Z][A-Z0-9]{9}$/.test(m[1].toUpperCase())) {
            return m[1].toUpperCase();
        }
    }

    let path = u.pathname || '/';
    if (path.length > 1 && path.endsWith('/')) {
        path = path.replace(/\/+$/, '') || '/';
    }
    return 'url:' + u.protocol + '//' + u.host.toLowerCase() + path;
}

// Old (2.7/2.8) non-ASIN keys: 10 base64 characters with at least one lowercase
// letter. Real ASIN keys are always upper-case, so they never match.
function UND_isLegacyBase64Key(key) {
    return typeof key === 'string' && /^[A-Za-z0-9]{10}$/.test(key) && /[a-z]/.test(key);
}

// Human readable description of a page key (for lists and alarm windows).
function UND_describeKey(key) {
    if (!key) return { kind: 'unknown', label: 'Bilinmiyor', openUrl: null };
    if (key === UND_LEGACY_KEY) {
        return { kind: 'legacy', label: 'Eski sürümden taşınan (sayfası bilinmiyor)', openUrl: null };
    }
    if (key.startsWith('url:')) {
        const url = key.slice(4);
        return { kind: 'url', label: url, openUrl: /^https?:\/\//.test(url) ? url : null };
    }
    if (/^[A-Z0-9]{10}$/.test(key)) {
        return { kind: 'asin', label: key, openUrl: 'https://www.amazon.ca/dp/' + key };
    }
    return { kind: 'other', label: key, openUrl: null };
}

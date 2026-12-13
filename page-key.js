// page-key.js - shared by content script, popup and background service worker.
//
// Every note/alarm is stored under a "page key":
//   * Amazon / Keepa product pages -> the product ASIN (e.g. "B0ABCDE123").
//     Only on Amazon marketplace hosts (UND_AMAZON_TLDS) and keepa.com; a
//     /dp/<ASIN> URL on any other site is keyed like a normal page.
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

/* exported UND_getPageKey, UND_isLegacyBase64Key, UND_LEGACY_KEY, UND_describeKey, UND_isAmazonHost, UND_normalizeAsin */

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

    // ASIN keys only on real Amazon / Keepa hosts. Any other site with a
    // "/dp/XXXXXXXXXX"-looking URL gets its own url: key, so it can neither
    // show nor probe an Amazon product's notes.
    if (UND_isAmazonHost(host)) {
        const pathAndQuery = u.pathname + u.search;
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

// Amazon marketplaces (and their subdomains such as www., smile.).
const UND_AMAZON_TLDS = [
    'com', 'ca', 'com.mx', 'com.br', 'co.uk', 'de', 'fr', 'it', 'es', 'nl', 'se',
    'pl', 'com.tr', 'com.be', 'ie', 'ae', 'sa', 'eg', 'in', 'co.jp', 'sg',
    'com.au', 'cn', 'co.za'
];

function UND_isAmazonHost(host) {
    host = String(host || '').toLowerCase().replace(/\.$/, '');
    return UND_AMAZON_TLDS.some(tld => {
        const domain = 'amazon.' + tld;
        return host === domain || host.endsWith('.' + domain);
    });
}

// Old (2.7/2.8) non-ASIN keys were btoa(url).replace(/[^a-zA-Z0-9]/g, '').substring(0, 10).
// Such a key always starts with the base64 of the URL scheme, e.g. "aHR0cHM6Ly"
// (https://) or "aHR0cDovL" (http://). Only keys that decode to such a URL-scheme
// prefix are treated as legacy; any other key (e.g. a lower-case ASIN imported
// from a spreadsheet) is left alone.
const UND_LEGACY_SCHEMES = ['https://', 'http://', 'file://', 'chrome://', 'chrome-extension://', 'edge://', 'about:'];

function UND_legacyPrefixes() {
    return UND_LEGACY_SCHEMES.map(scheme => {
        // Characters fully determined by the scheme bytes alone.
        const fixed = Math.floor(scheme.length * 8 / 6);
        const b64 = btoa(scheme).slice(0, fixed);
        const cut = b64.search(/[^A-Za-z0-9]/);
        return (cut === -1 ? b64 : b64.slice(0, cut)).slice(0, 10);
    });
}

function UND_isLegacyBase64Key(key) {
    if (typeof key !== 'string' || !/^[A-Za-z0-9]{10}$/.test(key)) return false;
    return UND_legacyPrefixes().some(prefix => prefix.length >= 6 && key.startsWith(prefix));
}

// Normalise an ASIN-like value from a spreadsheet: trimmed, upper-case when it
// looks like an ASIN/ISBN-10 so it matches the key used on Amazon pages.
function UND_normalizeAsin(value) {
    const text = String(value == null ? '' : value).trim();
    return /^[A-Za-z0-9]{10}$/.test(text) ? text.toUpperCase() : text;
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

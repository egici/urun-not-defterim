"""End-to-end tests for Ürün Not Defterim (see tests/README.md).

Loads the extension into Playwright's Chromium, first as the original release
(root commit, 2.8) with seeded old-format data, then upgrades it in place to the
working tree and checks migration, page keys, the on-page panel, CSV/Excel
import/export, storage-error handling and alarms.
"""
import json, os, shutil, subprocess, sys, tempfile, threading, time, tarfile, io
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from playwright.sync_api import sync_playwright

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BASE = os.environ.get('UND_TEST_WORKDIR') or tempfile.mkdtemp(prefix='und-test-')
os.makedirs(BASE, exist_ok=True)
EXT = os.path.join(BASE, 'ext')
PROFILE = os.path.join(BASE, 'profile')
CHROMIUM = os.environ.get('CHROMIUM_PATH') or None   # default: Playwright's bundled Chromium
OLD_REF = os.environ.get('UND_OLD_REF') or subprocess.run(
    ['git', '-C', REPO, 'rev-list', '--max-parents=0', 'HEAD'], capture_output=True, text=True, check=True).stdout.split()[0]
results = {}
print('workdir', BASE, 'old ref', OLD_REF)

def check(name, ok, detail=''):
    results[name] = {'ok': bool(ok), 'detail': detail}
    print(('PASS ' if ok else 'FAIL ') + name + ' :: ' + str(detail)[:400], flush=True)

PAGE = """<!doctype html><html><head><meta charset=utf-8><title>Test %s</title></head>
<body><h1>Test page %s</h1><p>Hello</p>
<script>
window.spy = function() {
  const host = document.querySelector('[data-urun-not-defterim]');
  return {
    hasHost: !!host,
    shadowRootVisible: host ? host.shadowRoot !== null : null,
    bodyText: document.body.innerText,
    html: document.documentElement.outerHTML
  };
};
window.alerted = false; window.alert = function(){ window.alerted = true; };
</script></body></html>"""

class H(BaseHTTPRequestHandler):
    def do_GET(self):
        body = (PAGE % (self.path, self.path)).encode('utf-8')
        self.send_response(200)
        self.send_header('Content-Type', 'text/html; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)
    def log_message(self, *a):
        pass

srv = ThreadingHTTPServer(('127.0.0.1', 0), H)
PORT = srv.server_address[1]
threading.Thread(target=srv.serve_forever, daemon=True).start()
ORIGIN = 'http://127.0.0.1:%d' % PORT

def copy_tree_from_git(ref_tar):
    if os.path.exists(EXT):
        shutil.rmtree(EXT)
    os.makedirs(EXT)
    tarfile.open(fileobj=io.BytesIO(ref_tar)).extractall(EXT)

def copy_working_tree():
    for name in os.listdir(EXT):
        pth = os.path.join(EXT, name)
        shutil.rmtree(pth) if os.path.isdir(pth) else os.remove(pth)
    files = subprocess.run(['git', '-C', REPO, 'ls-files', '-co', '--exclude-standard'],
                           capture_output=True, text=True, check=True).stdout.split()
    for f in files:
        if f.startswith('tests/'):
            continue
        src = os.path.join(REPO, f)
        if not os.path.exists(src):
            continue
        dst = os.path.join(EXT, f)
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        shutil.copy2(src, dst)

def pierce_texts(page):
    """All text in the page INCLUDING closed shadow roots (CDP pierce)."""
    cdp = page.context.new_cdp_session(page)
    doc = cdp.send('DOM.getDocument', {'depth': -1, 'pierce': True})
    texts, tags = [], []
    def walk(n, in_shadow=False):
        if n.get('nodeType') == 3:
            texts.append((in_shadow, n.get('nodeValue', '')))
        if n.get('nodeType') == 1:
            tags.append((in_shadow, n.get('nodeName'), n.get('attributes', [])))
        for c in n.get('children', []) or []:
            walk(c, in_shadow)
        for s in n.get('shadowRoots', []) or []:
            walk(s, True)
    walk(doc['root'])
    cdp.detach()
    return texts, tags

def wait_status(page, timeout=10):
    end = time.time() + timeout
    while time.time() < end:
        if page.evaluate("() => document.getElementById('file-status').className") in ('success', 'error'):
            return
        time.sleep(0.2)
    raise RuntimeError('file-status timeout: ' + page.inner_text('#file-status'))

def get_sw(ctx, timeout=15):
    end = time.time() + timeout
    while time.time() < end:
        for w in ctx.service_workers:
            if w.url.startswith('chrome-extension://') and w.url.endswith('background.js'):
                return w
        time.sleep(0.2)
    return ctx.wait_for_event('serviceworker', timeout=10000)

old_tar = subprocess.run(['git', '-C', REPO, 'archive', '--format=tar', OLD_REF], capture_output=True, check=True).stdout
copy_tree_from_git(old_tar)
if os.path.exists(PROFILE):
    shutil.rmtree(PROFILE)

with sync_playwright() as p:
    ctx = p.chromium.launch_persistent_context(PROFILE, executable_path=CHROMIUM, channel=None if CHROMIUM else "chromium", headless=True, args=[
        '--disable-extensions-except=' + EXT, '--load-extension=' + EXT])
    sw = get_sw(ctx)
    ext_id = sw.url.split('/')[2]
    v_old = sw.evaluate('chrome.runtime.getManifest().version')
    print('ext id', ext_id, 'installed version', v_old)

    # ---------- (c) seed 2.8-format data under OLD keys, then upgrade to 2.9 ----------
    seed = {
        'records-aHR0cHM6Ly': [
            {'type': 'note', 'content': 'ESKI-HTTPS-NOTU (site bilinmiyor)', 'date': '2026-11-01T10:00:00.000Z', 'displayDate': '01.11.2026 13:00:00', 'id': 111},
            {'type': 'note', 'content': 'ESKI-IKINCI-NOT', 'date': '2026-11-02T10:00:00.000Z', 'displayDate': '02.11.2026 13:00:00', 'id': 112}],
        'note-aHR0cDovL3': [{'not': 'COK-ESKI-NOT', 'tarih': '01.01.2025 10:00:00', 'id': 5}],
        # same id (111) as a record under another old key -> must get a unique id
        'records-aHR0cDovL3': [{'type': 'note', 'content': 'ESKI-HTTP-AYNI-ID', 'date': '2026-11-04T10:00:00.000Z', 'displayDate': '04.11.2026 13:00:00', 'id': 111}],
        'alarm-aHR0cHM6Ly': {'asin': 'aHR0cHM6Ly', 'productTitle': 'Eski alarm', 'scheduledTime': 4102444800000, 'note': 'eski alarm notu'},
        'records-B0OLDASIN1': [{'type': 'note', 'content': 'ASIN-NOTU-KORUNMALI', 'date': '2026-11-03T10:00:00.000Z', 'id': 113}],
        # imported earlier with a lower-case ASIN: looks like base64 but is not a URL prefix -> must stay
        'records-b0lowasin1': [{'type': 'file', 'content': 'Fiyat: 9 | KUCUK-HARF-ASIN', 'date': '2026-11-03T10:00:00.000Z', 'id': 114}],
        'userName': 'Tester'
    }
    sw.evaluate('d => chrome.storage.local.set(d)', seed)
    before = sw.evaluate('chrome.storage.local.get(null)')
    check('c0_seeded_on_2.8', v_old == '2.8' and 'records-aHR0cHM6Ly' in before, 'version=%s keys=%s' % (v_old, sorted(before)))

    copy_working_tree()   # same folder -> same extension id; version 2.8 -> 2.9
    # Same as pressing "Reload" on chrome://extensions after the files changed:
    # Chrome sees version 2.8 -> 2.9 and fires runtime.onInstalled(reason='update').
    waker = ctx.new_page()
    waker.goto('chrome://extensions')
    waker.evaluate('() => new Promise(r => chrome.developerPrivate.updateProfileConfiguration({inDeveloperMode: true}, r))')
    time.sleep(1)
    waker.evaluate('id => new Promise(r => chrome.developerPrivate.reload(id, {failQuietly: false}, () => r(chrome.runtime.lastError && chrome.runtime.lastError.message)))', ext_id)
    time.sleep(2)
    info = waker.evaluate('id => new Promise(r => chrome.developerPrivate.getExtensionInfo(id, i => r({state: i.state, version: i.version, rt: i.runtimeErrors, mf: i.manifestErrors})))', ext_id)
    print('after reload:', info)
    print('SWs now:', [w.url for w in ctx.service_workers])
    # Extension page = same storage/privileges; use it as the "SW" handle for storage checks.
    class PageAsSW:
        def __init__(self, page): self.page = page
        def evaluate(self, expr, arg=None):
            if expr.strip().startswith(('d =>', '([', '(')) and '=>' in expr.split('\n')[0]:
                return self.page.evaluate(expr, arg)
            return self.page.evaluate('async () => (' + expr + ')')
    extpage = ctx.new_page()
    extpage.goto('chrome-extension://%s/welcome.html' % ext_id)
    time.sleep(1.5)
    sw = PageAsSW(extpage)
    v_new = sw.evaluate('chrome.runtime.getManifest().version')
    time.sleep(1)
    after = sw.evaluate('chrome.storage.local.get(null)')
    legacy = after.get('records-legacy', [])
    contents = sorted(r.get('content') for r in legacy)
    check('c1_upgraded_to_2.9', v_new == '2.9', v_new)
    check('c2_migration_moved_old_records_to_legacy',
          contents == sorted(['ESKI-HTTPS-NOTU (site bilinmiyor)', 'ESKI-IKINCI-NOT', 'COK-ESKI-NOT', 'ESKI-HTTP-AYNI-ID'])
          and 'records-aHR0cHM6Ly' not in after and 'note-aHR0cDovL3' not in after and 'records-aHR0cDovL3' not in after,
          {'legacy': contents, 'flag': after.get('migration-2.9-done')})
    check('c3_backup_and_untouched_data',
          after.get('backup-pre-2.9', {}).get('records-aHR0cHM6Ly') == seed['records-aHR0cHM6Ly']
          and after.get('records-B0OLDASIN1') == seed['records-B0OLDASIN1']
          and after.get('alarm-aHR0cHM6Ly') == seed['alarm-aHR0cHM6Ly'],
          'backup keys=%s' % sorted(after.get('backup-pre-2.9', {})))
    check('c6_lowercase_non_base64_key_untouched',
          after.get('records-b0lowasin1') == seed['records-b0lowasin1']
          and 'records-b0lowasin1' not in after.get('backup-pre-2.9', {})
          and not any('KUCUK-HARF-ASIN' in str(r.get('content')) for r in legacy),
          {'kept': after.get('records-b0lowasin1'), 'flag': after.get('migration-2.9-done')})
    legacy_ids = [str(r.get('id')) for r in legacy]
    by_content = {r.get('content'): r for r in legacy}
    check('c8_migration_assigns_unique_ids',
          len(legacy_ids) == 4 and len(set(legacy_ids)) == 4
          and by_content['ESKI-HTTPS-NOTU (site bilinmiyor)'].get('originalId') == 111
          and by_content['ESKI-HTTP-AYNI-ID'].get('originalId') == 111
          and by_content['ESKI-HTTPS-NOTU (site bilinmiyor)']['id'] != by_content['ESKI-HTTP-AYNI-ID']['id'],
          legacy_ids)
    ver_text = extpage.inner_text('#extVersion') if extpage.query_selector('#extVersion') else None
    check('w1_welcome_shows_manifest_version', ver_text == v_new, ver_text)
    # idempotent: run again
    # idempotency: a second update event must not duplicate data (re-trigger reload)
    waker.evaluate('id => new Promise(r => chrome.developerPrivate.reload(id, {failQuietly: false}, () => r(1)))', ext_id)
    time.sleep(2)
    extpage = ctx.new_page(); extpage.goto('chrome-extension://%s/welcome.html' % ext_id); time.sleep(1); sw = PageAsSW(extpage)
    again = sw.evaluate("chrome.storage.local.get('records-legacy')")
    check('c4_migration_idempotent', len(again['records-legacy']) == 4, len(again['records-legacy']))

    # Data migrated by an earlier 2.9 build kept duplicate ids: the one-time
    # id pass must make them unique without dropping anything.
    dup_legacy = again['records-legacy'] + [dict(again['records-legacy'][0], content='KOPYA-AYNI-ID'),
                                             dict(again['records-legacy'][0], content='KOPYA-AYNI-ID-2')]
    sw.evaluate('d => chrome.storage.local.set(d)', {'records-legacy': dup_legacy})
    sw.evaluate("chrome.storage.local.remove('legacy-ids-unique-2.9-done')")
    waker.evaluate('id => new Promise(r => chrome.developerPrivate.reload(id, {failQuietly: false}, () => r(1)))', ext_id)
    time.sleep(2)
    extpage = ctx.new_page(); extpage.goto('chrome-extension://%s/welcome.html' % ext_id); time.sleep(1); sw = PageAsSW(extpage)
    dd = sw.evaluate("chrome.storage.local.get(['records-legacy', 'legacy-ids-unique-2.9-done'])")
    dd_ids = [str(r['id']) for r in dd['records-legacy']]
    check('c9_existing_duplicate_ids_made_unique_no_data_lost',
          len(dd_ids) == 6 and len(set(dd_ids)) == 6
          and sorted(r['content'] for r in dd['records-legacy']) == sorted(r['content'] for r in dup_legacy)
          and (dd.get('legacy-ids-unique-2.9-done') or {}).get('changed') == 2,
          {'ids': dd_ids, 'flag': dd.get('legacy-ids-unique-2.9-done')})
    # restore the 4 migrated records for the following tests
    sw.evaluate('d => chrome.storage.local.set(d)', {'records-legacy': again['records-legacy']})

    pages = []
    popup = ctx.new_page(); pages.append(popup)
    errors = []
    popup.on('pageerror', lambda e: errors.append(str(e)))
    popup.goto('chrome-extension://%s/popup.html' % ext_id)
    popup.wait_for_timeout(800)
    legacy_visible = popup.evaluate("getComputedStyle(document.getElementById('legacy-section')).display")
    legacy_text = popup.inner_text('#legacyList')
    check('c5_legacy_visible_in_popup', legacy_visible == 'block' and 'COK-ESKI-NOT' in legacy_text and 'ESKI-HTTPS-NOTU' in legacy_text, legacy_text.replace('\n', ' | '))

    # ---------- (b) key derivation ----------
    keys = popup.evaluate("""() => ({
      amazon: UND_getPageKey('https://www.amazon.ca/Some-Product/dp/B0TEST1234/ref=sr_1_1?keywords=x'),
      amazonGp: UND_getPageKey('https://www.amazon.com/gp/product/b0test1234?th=1'),
      keepa: UND_getPageKey('https://keepa.com/#!product/6-B0TEST1234'),
      a: UND_getPageKey('https://example.com/path/a?x=1#h'),
      a2: UND_getPageKey('https://EXAMPLE.com/path/a/'),
      b: UND_getPageKey('https://another-site.org/path/a'),
      chrome: UND_getPageKey('chrome://extensions'),
      info: getPageInfoFromUrl('https://www.amazon.ca/dp/B0TEST1234', 'T'),
      tr: UND_getPageKey('https://www.amazon.com.tr/Urun/dp/B0TEST1234?th=1'),
      uk: UND_getPageKey('https://www.amazon.co.uk/gp/product/B0TEST1234'),
      smile: UND_getPageKey('https://smile.amazon.com/dp/B0TEST1234'),
      evilDp: UND_getPageKey('https://evil.example/shop/dp/B0TEST1234?x=1'),
      evilAsinQ: UND_getPageKey('https://evil.example/?asin=B0TEST1234'),
      lookalike: UND_getPageKey('https://amazon.com.evil.org/dp/B0TEST1234'),
      notamazon: UND_getPageKey('https://notamazon.com/dp/B0TEST1234'),
      legacy: ['aHR0cHM6Ly', 'aHR0cDovL3', 'Y2hyb21lOi', 'b0lowasin1', 'B0TEST1234', 'abcdefghij'].map(k => UND_isLegacyBase64Key(k)),
      norm: UND_normalizeAsin(' b0abcdefgh ')
    })""")
    check('b1_amazon_asin_key', keys['amazon'] == 'B0TEST1234' and keys['amazonGp'] == 'B0TEST1234' and keys['keepa'] == 'B0TEST1234' and keys['info']['type'] == 'amazon', keys)
    check('b4_amazon_tr_uk_asin_keys', keys['tr'] == 'B0TEST1234' and keys['uk'] == 'B0TEST1234' and keys['smile'] == 'B0TEST1234', keys)
    check('b5_non_amazon_dp_gets_url_key',
          keys['evilDp'] == 'url:https://evil.example/shop/dp/B0TEST1234' and keys['evilAsinQ'] == 'url:https://evil.example/'
          and keys['lookalike'] == 'url:https://amazon.com.evil.org/dp/B0TEST1234' and keys['notamazon'] == 'url:https://notamazon.com/dp/B0TEST1234', keys)
    check('c7_legacy_detector_only_url_prefixes', keys['legacy'] == [True, True, True, False, False, False] and keys['norm'] == 'B0ABCDEFGH',
          {'legacy': keys['legacy'], 'norm': keys['norm']})
    check('b2_generic_keys_distinct', keys['a'] == 'url:https://example.com/path/a' and keys['a2'] == keys['a'] and keys['b'] != keys['a'] and keys['chrome'] is None, keys)

    # ---------- (a)(d)(e) on-page panel ----------
    URL_A = ORIGIN + '/site-a/page.html'
    URL_B = ORIGIN + '/site-b/page.html'
    URL_AMZ = ORIGIN + '/Widget-Name/dp/B0TEST1234?ref=x'
    key_a = popup.evaluate('u => UND_getPageKey(u)', URL_A)
    xss = '<img src=x onerror=alert(1)>GIZLI-NOT-A'
    sw.evaluate("""([ka]) => chrome.storage.local.set({
        ['records-' + ka]: [{type:'note', content: %s, date: new Date().toISOString(), displayDate:'x', id: 1}],
        'records-B0TEST1234': [{type:'note', content:'AMAZON-ASIN-NOTU', date: new Date().toISOString(), displayDate:'y', id: 2}]
    })""" % json.dumps(xss), [key_a])

    pb = ctx.new_page(); pages.append(pb)
    pb.goto(URL_B); pb.wait_for_timeout(1200)
    tb, _ = pierce_texts(pb)
    spy_b = pb.evaluate('spy()')
    check('a1_note_A_not_on_page_B', not spy_b['hasHost'] and not any('GIZLI-NOT-A' in t for _, t in tb), spy_b['hasHost'])

    pa = ctx.new_page(); pages.append(pa)
    pa.goto(URL_A); pa.wait_for_timeout(1200)
    texts, tags = pierce_texts(pa)
    spy_collapsed = pa.evaluate('spy()')
    shadow_texts = [t for s, t in texts if s]
    check('a2_badge_on_page_A_without_note_text',
          spy_collapsed['hasHost'] and any('1 kayıt' in t for t in shadow_texts) and not any('GIZLI-NOT-A' in t for t in shadow_texts),
          shadow_texts)
    pa.screenshot(path=os.path.join(BASE, 'page_a_badge.png'))
    vp = pa.viewport_size
    pa.mouse.click(vp['width'] - 60, vp['height'] - 30)   # click the badge (bottom-right)
    pa.wait_for_timeout(600)
    pa.screenshot(path=os.path.join(BASE, 'page_a_open.png'))
    texts, tags = pierce_texts(pa)
    shadow_texts = [t for s, t in texts if s]
    shadow_imgs = [t for s, n, t in tags if s and n == 'IMG']
    check('d1_xss_rendered_as_text', any(xss in t for t in shadow_texts) and not shadow_imgs and not pa.evaluate('window.alerted'),
          {'text': [t for t in shadow_texts if 'GIZLI' in t], 'imgs': shadow_imgs})
    spy = pa.evaluate('spy()')
    check('e1_page_script_cannot_read_note',
          spy['hasHost'] and spy['shadowRootVisible'] is False and 'GIZLI-NOT-A' not in spy['bodyText'] and 'GIZLI-NOT-A' not in spy['html'],
          {'shadowRoot!==null': spy['shadowRootVisible'], 'innerText': spy['bodyText'][:80]})

    # A non-Amazon site with a /dp/<ASIN> URL must NOT see (or probe) the Amazon note.
    pz = ctx.new_page(); pages.append(pz)
    pz.goto(URL_AMZ); pz.wait_for_timeout(1200)
    tz = [t for s, t in pierce_texts(pz)[0] if s]
    spy_z = pz.evaluate('spy()')
    check('b3_non_amazon_dp_page_no_asin_note_or_badge', not spy_z['hasHost'] and not any('AMAZON-ASIN-NOTU' in t for t in tz), {'hasHost': spy_z['hasHost'], 'texts': tz})

    # The same note IS shown on a real Amazon marketplace host (request served locally via route).
    def amazon_route(route):
        route.fulfill(status=200, content_type='text/html; charset=utf-8', body=PAGE % ('amazon', 'amazon'))
    ctx.route('https://www.amazon.com.tr/**', amazon_route)
    pt = ctx.new_page(); pages.append(pt)
    pt.goto('https://www.amazon.com.tr/Widget/dp/B0TEST1234?th=1'); pt.wait_for_timeout(1200)
    pt.mouse.click(vp['width'] - 60, vp['height'] - 30); pt.wait_for_timeout(600)
    tt = [t for s, t in pierce_texts(pt)[0] if s]
    check('b6_asin_note_shown_on_amazon_com_tr', any('AMAZON-ASIN-NOTU' in t for t in tt) and not any('GIZLI-NOT-A' in t for t in tt), [t for t in tt if 'NOTU' in t])

    # ---------- (f) CSV export formula escaping ----------
    ROUNDTRIP = [
        {'type': 'note', 'content': 'Fiyat: 25', 'date': '2026-12-01T10:00:00.000Z', 'displayDate': 'r1', 'id': 21},
        {'type': 'note', 'content': 'Satır 1, "alıntı" var\nSatır 2: değer | Not: x', 'date': '2026-12-01T10:00:01.000Z', 'displayDate': 'r2', 'id': 22},
        {'type': 'file', 'content': 'Fiyat: 10 | Yorum: ilk satir', 'date': '2026-12-01T10:00:02.000Z', 'displayDate': 'r3', 'id': 23},
        # a note that itself starts with the guard quote must survive the round trip
        {'type': 'note', 'content': "'=ABC", 'date': '2026-12-01T10:00:03.000Z', 'displayDate': 'r4', 'id': 24},
        {'type': 'note', 'content': '=ABC', 'date': '2026-12-01T10:00:04.000Z', 'displayDate': 'r5', 'id': 25},
        {'type': 'note', 'content': "'normal", 'date': '2026-12-01T10:00:05.000Z', 'displayDate': 'r6', 'id': 26},
        {'type': 'note', 'content': "'çok satırlı, \"tırnak\"\n'=ikinci satır", 'date': '2026-12-01T10:00:06.000Z', 'displayDate': "'r7", 'id': 27}]
    sw.evaluate("""chrome.storage.local.set({'records-B0FORMULA1': [
        {type:'note', content:'=HYPERLINK("http://evil","x")', date:new Date().toISOString(), displayDate:'d1', id: 10},
        {type:'note', content:'+cmd', date:new Date().toISOString(), displayDate:'d2', id: 11},
        {type:'note', content:'@SUM(A1)', date:new Date().toISOString(), displayDate:'d3', id: 12},
        {type:'note', content:'-2+3', date:new Date().toISOString(), displayDate:'d4', id: 13},
        {type:'note', content:'normal note', date:new Date().toISOString(), displayDate:'d5', id: 14}],
        'records-B0ROUNDTR1': %s,
        userName: '=evilname'})""" % json.dumps(ROUNDTRIP))
    popup.reload(); popup.wait_for_timeout(600)
    popup.evaluate("""() => { window.__blobs = []; const orig = URL.createObjectURL;
        URL.createObjectURL = function(b){ window.__blobs.push(b); return orig.call(URL, b); }; }""")
    popup.click('#downloadNotesButton'); popup.wait_for_timeout(1200)
    csv = popup.evaluate('async () => window.__blobs.length ? await window.__blobs[0].text() : null')
    lines = [l for l in (csv or '').splitlines() if 'B0FORMULA1' in l]
    ok = (csv is not None and any('"\'=HYPERLINK(""http://evil"",""x"")"' in l for l in lines)
          and any('"\'+cmd"' in l for l in lines) and any('"\'@SUM(A1)"' in l for l in lines)
          and any('"\'-2+3"' in l for l in lines) and any('"normal note"' in l for l in lines)
          and all(l.startswith('"\'=evilname"') for l in lines) and 'ESKI-HTTPS-NOTU' in csv)
    check('f1_csv_export_formula_escaped', ok, lines)
    export_path = os.path.join(BASE, 'export.csv')
    with open(export_path, 'w', encoding='utf-8', newline='') as fh:
        fh.write(csv or '')
    parsed = list(__import__('csv').DictReader(io.StringIO((csv or '').lstrip('\ufeff'))))
    exported_rt = sorted(r['Not'] for r in parsed if r['ASIN'] == 'B0ROUNDTR1')
    import re as _re
    guarded = lambda c: "'" + c if _re.match(r"^[=+\-@\t\r']", c) else c
    check('f3_csv_export_full_note_text', exported_rt == sorted(guarded(r['content']) for r in ROUNDTRIP), exported_rt)
    rt_lines = [l for l in (csv or '').splitlines() if 'B0ROUNDTR1' in l]
    check('f5_csv_export_guards_leading_apostrophe',
          any(l.endswith('"\'\'=ABC"') for l in rt_lines) and any(l.endswith('"\'=ABC"') for l in rt_lines)
          and any(l.endswith('"\'\'normal"') for l in rt_lines) and any(l.endswith('"Fiyat: 25"') for l in rt_lines),
          rt_lines)

    # ---------- (f) import duplicate ASIN ----------
    dup_csv = os.path.join(BASE, 'dup.csv')
    with open(dup_csv, 'w', encoding='utf-8', newline='') as fh:
        fh.write('ASIN,Fiyat,Yorum\nB0DUPASIN1,10,ilk satir\nB0DUPASIN1,12,ikinci satir\nB0OTHER001,5,baska\n,7,asinsiz\n')
    popup.set_input_files('#fileInput', dup_csv)
    wait_status(popup)
    msg = popup.inner_text('#file-status')
    st = sw.evaluate("chrome.storage.local.get(['records-B0DUPASIN1','records-B0OTHER001'])")
    dup = st.get('records-B0DUPASIN1', [])
    check('f2_import_duplicate_asin_keeps_both',
          len(dup) == 2 and {'Fiyat: 10 | Yorum: ilk satir', 'Fiyat: 12 | Yorum: ikinci satir'} == {r['content'] for r in dup}
          and len(st.get('records-B0OTHER001', [])) == 1 and '3 satır kaydedildi (2 farklı' in msg and '1 satır' in msg,
          {'msg': msg, 'dup': [r['content'] for r in dup]})

    # ---------- (g) xlsx import (file generated with openpyxl, read by SheetJS 0.20.3) ----------
    import openpyxl
    wb = openpyxl.Workbook(); ws = wb.active
    ws.append(['ASIN', 'Marka', 'Fiyat']); ws.append(['B0XLSX0001', 'Acme', 19.99]); ws.append(['B0XLSX0001', 'Acme2', 21]); ws.append(['B0XLSX0002', 'Beta', 5])
    xlsx_path = os.path.join(BASE, 'test.xlsx'); wb.save(xlsx_path)
    popup.reload(); popup.wait_for_timeout(500)
    xv = popup.evaluate('XLSX.version')
    popup.set_input_files('#fileInput', xlsx_path)
    wait_status(popup)
    msg = popup.inner_text('#file-status')
    st = sw.evaluate("chrome.storage.local.get(['records-B0XLSX0001','records-B0XLSX0002'])")
    check('g1_xlsx_import_sheetjs', xv == '0.20.3' and len(st.get('records-B0XLSX0001', [])) == 2 and len(st.get('records-B0XLSX0002', [])) == 1 and '3 satır' in msg,
          {'XLSX.version': xv, 'msg': msg, 'r1': [r['content'] for r in st.get('records-B0XLSX0001', [])]})

    # ---------- showStatus global (was ReferenceError) ----------
    popup.evaluate("() => { document.getElementById('saveUserNameButton').textContent = 'Kaydet'; document.querySelector('.user-input-group').style.display='flex'; document.getElementById('userNameInput').value = 'Yeni Ad'; }")
    popup.click('#saveUserNameButton'); popup.wait_for_timeout(500)
    status = popup.inner_text('#file-status')
    check('h1_showStatus_global_no_error', 'İsminiz kaydedildi' in status and not [e for e in errors if 'showStatus' in e], {'status': status, 'errors': errors})
    check('h2_no_popup_page_errors', not errors, errors)

    # ---------- CSV round trip: import the exported file back ----------
    sw.evaluate("chrome.storage.local.remove(['records-B0ROUNDTR1', 'records-B0FORMULA1'])")
    popup.reload(); popup.wait_for_timeout(500)
    popup.set_input_files('#fileInput', export_path)
    wait_status(popup)
    msg = popup.inner_text('#file-status')
    st = sw.evaluate("chrome.storage.local.get(['records-B0ROUNDTR1', 'records-B0FORMULA1'])")
    got_rt = sorted(r['content'] for r in st.get('records-B0ROUNDTR1', []))
    got_f = sorted(r['content'] for r in st.get('records-B0FORMULA1', []))
    want_f = sorted(['=HYPERLINK("http://evil","x")', '+cmd', '@SUM(A1)', '-2+3', 'normal note'])
    got_dates = sorted(r['displayDate'] for r in st.get('records-B0ROUNDTR1', []))
    check('f4_csv_round_trip_exact', got_rt == sorted(r['content'] for r in ROUNDTRIP) and got_f == want_f
          and got_dates == sorted(r['displayDate'] for r in ROUNDTRIP),
          {'msg': msg, 'rt': got_rt, 'formula': got_f, 'dates': got_dates})

    # Files NOT in the extension's own export format are taken as they are:
    # a leading apostrophe is data there, not our guard.
    foreign_csv = os.path.join(BASE, 'foreign.csv')
    with open(foreign_csv, 'w', encoding='utf-8', newline='') as fh:
        fh.write("ASIN,Yorum\nB0FOREIGN1,'=X\n")
    popup.reload(); popup.wait_for_timeout(500)
    popup.set_input_files('#fileInput', foreign_csv)
    wait_status(popup)
    fr = sw.evaluate("chrome.storage.local.get('records-B0FOREIGN1')").get('records-B0FOREIGN1', [])
    check('f6_foreign_file_apostrophe_kept', [r['content'] for r in fr] == ["Yorum: '=X"], [r['content'] for r in fr])

    # ---------- popup bound to a fake current tab (storage errors, delete buttons) ----------
    FAKE_URL = 'https://shop.example/item/1'
    fake_key = 'url:' + FAKE_URL
    p2 = ctx.new_page(); pages.append(p2)
    p2_errors, dialogs = [], []
    p2.on('pageerror', lambda e: p2_errors.append(str(e)))
    p2.on('dialog', lambda d: (dialogs.append(d.message), d.accept()))
    p2.add_init_script("""(() => {
        if (!location.pathname.endsWith('/popup.html') || !window.chrome || !chrome.tabs) return;
        const url = new URLSearchParams(location.search).get('fake');
        if (!url) return;
        chrome.tabs.query = function(info, cb) {
            const tabs = [{ url: url, title: 'Sahte sekme', windowId: 1 }];
            if (cb) { cb(tabs); return undefined; }
            return Promise.resolve(tabs);
        };
    })()""")
    p2.goto('chrome-extension://%s/popup.html?fake=%s' % (ext_id, FAKE_URL))
    p2.wait_for_timeout(800)
    patched = p2.evaluate("""() => {
        window.__origSet = chrome.storage.local.set;
        chrome.storage.local.set = function(items, cb) {
            if (Object.keys(items).some(k => k.startsWith('records-'))) {
                return Promise.reject(new Error('Resource::kQuotaBytes quota exceeded'));
            }
            return window.__origSet.call(chrome.storage.local, items, cb);
        };
        return chrome.storage.local.set !== window.__origSet;
    }""")
    p2.fill('#noteInput', 'KAYDEDILMEMELI')
    p2.click('#saveNoteButton'); p2.wait_for_timeout(600)
    smsg = p2.inner_text('#status-message'); scls = p2.get_attribute('#status-message', 'class')
    stored = sw.evaluate('d => chrome.storage.local.get(d)', 'records-' + fake_key)
    check('s1_storage_failure_note_shows_error',
          patched and scls == 'error' and 'kaydedilemedi' in smsg and 'başarıyla' not in smsg
          and not stored and p2.input_value('#noteInput') == 'KAYDEDILMEMELI',
          {'patched': patched, 'msg': smsg, 'class': scls, 'stored': stored})
    fail_csv = os.path.join(BASE, 'fail.csv')
    with open(fail_csv, 'w', encoding='utf-8', newline='') as fh:
        fh.write('ASIN,Fiyat\nB0FAILIMP1,1\nB0FAILIMP2,2\n')
    p2.set_input_files('#fileInput', fail_csv)
    wait_status(p2)
    fmsg = p2.inner_text('#file-status'); fcls = p2.get_attribute('#file-status', 'class')
    fst = sw.evaluate("chrome.storage.local.get(['records-B0FAILIMP1', 'records-B0FAILIMP2'])")
    check('s2_storage_failure_import_counts_only_saved',
          fcls == 'error' and '0 satır kaydedildi' in fmsg and '2 satır KAYDEDİLEMEDİ' in fmsg and not fst,
          {'msg': fmsg, 'class': fcls, 'stored': fst})
    p2.evaluate('() => { chrome.storage.local.set = window.__origSet; }')
    p2.click('#saveNoteButton'); p2.wait_for_timeout(600)
    smsg = p2.inner_text('#status-message')
    stored = sw.evaluate('d => chrome.storage.local.get(d)', 'records-' + fake_key).get('records-' + fake_key, [])
    check('s3_save_works_after_restore', 'başarıyla' in smsg and [r['content'] for r in stored] == ['KAYDEDILMEMELI'], {'msg': smsg})

    # ---------- delete buttons: one confirm each ----------
    p2.wait_for_timeout(300)
    legacy_before = len(sw.evaluate("chrome.storage.local.get('records-legacy')").get('records-legacy', []))
    dialogs.clear()
    p2.click('#legacyList .delete-note-btn'); p2.wait_for_timeout(700)
    legacy_after = len(sw.evaluate("chrome.storage.local.get('records-legacy')").get('records-legacy', []))
    page_left = sw.evaluate('d => chrome.storage.local.get(d)', 'records-' + fake_key).get('records-' + fake_key, [])
    check('l1_legacy_delete_single_confirm', len(dialogs) == 1 and legacy_after == legacy_before - 1 and len(page_left) == 1 and not p2_errors,
          {'dialogs': dialogs, 'before': legacy_before, 'after': legacy_after, 'errors': p2_errors})
    dialogs.clear()
    p2.click('#noteHistory .delete-note-btn'); p2.wait_for_timeout(700)
    page_left = sw.evaluate('d => chrome.storage.local.get(d)', 'records-' + fake_key).get('records-' + fake_key, [])
    legacy_after2 = len(sw.evaluate("chrome.storage.local.get('records-legacy')").get('records-legacy', []))
    check('l2_page_note_delete_single_confirm', len(dialogs) == 1 and page_left == [] and legacy_after2 == legacy_after,
          {'dialogs': dialogs, 'left': page_left})

    # ---------- duplicate ids: delete removes exactly the clicked record ----------
    legacy_now = sw.evaluate("chrome.storage.local.get('records-legacy')").get('records-legacy', [])
    sw.evaluate('d => chrome.storage.local.set(d)', {
        'records-legacy': legacy_now + [
            {'type': 'note', 'content': 'AYNI-ID-1', 'date': '2026-11-05T10:00:00.000Z', 'id': 'ayni'},
            {'type': 'note', 'content': 'AYNI-ID-2', 'date': '2026-11-05T10:00:00.000Z', 'id': 'ayni'}],
        'records-' + fake_key: [
            {'type': 'note', 'content': 'SAYFA-AYNI-1', 'date': '2026-12-02T10:00:00.000Z', 'displayDate': 's1', 'id': 555},
            {'type': 'note', 'content': 'SAYFA-AYNI-2', 'date': '2026-12-02T10:00:01.000Z', 'displayDate': 's2', 'id': 555}]})
    p2.reload(); p2.wait_for_timeout(800)
    dialogs.clear()
    p2.locator('#legacyList li', has_text='AYNI-ID-2').locator('.delete-note-btn').click(); p2.wait_for_timeout(700)
    lg = [r['content'] for r in sw.evaluate("chrome.storage.local.get('records-legacy')").get('records-legacy', [])]
    p2.locator('#noteHistory li', has_text='SAYFA-AYNI-1').locator('.delete-note-btn').click(); p2.wait_for_timeout(700)
    pg = [r['content'] for r in sw.evaluate('d => chrome.storage.local.get(d)', 'records-' + fake_key).get('records-' + fake_key, [])]
    check('l3_duplicate_id_delete_removes_only_clicked',
          'AYNI-ID-1' in lg and 'AYNI-ID-2' not in lg and len(lg) == len(legacy_now) + 1 and pg == ['SAYFA-AYNI-2'] and len(dialogs) == 2,
          {'legacy': lg, 'page': pg, 'dialogs': dialogs})

    # ---------- deleting an OLD alarm record must not cancel the current alarm ----------
    T_OLD = int(time.time() * 1000) + 3600 * 1000
    T_NEW = int(time.time() * 1000) + 7200 * 1000
    def setup_alarms(alarm_data, recs):
        sw.evaluate("""([k, a, recs, when]) => (async () => {
            await chrome.storage.local.set({['alarm-' + k]: a, ['records-' + k]: recs});
            await chrome.alarms.create('product-reminder-' + k, {when});
            return 1; })()""", [fake_key, alarm_data, recs, T_NEW])
        p2.reload(); p2.wait_for_timeout(800)
    def alarm_state():
        return sw.evaluate("""([k]) => (async () => ({
            alarm: !!(await chrome.alarms.get('product-reminder-' + k)),
            data: (await chrome.storage.local.get('alarm-' + k))['alarm-' + k] || null,
            recs: ((await chrome.storage.local.get('records-' + k))['records-' + k] || []).map(r => r.content) }))()""", [fake_key])
    old_rec = {'type': 'alarm', 'content': 'ESKI-ALARM-KAYDI', 'note': 'ESKI-ALARM-KAYDI', 'date': '2026-12-03T10:00:00.000Z', 'scheduledTime': T_OLD, 'id': 7001}
    new_rec = {'type': 'alarm', 'content': 'YENI-ALARM-KAYDI', 'note': 'YENI-ALARM-KAYDI', 'date': '2026-12-03T11:00:00.000Z', 'scheduledTime': T_NEW, 'id': 7002}
    setup_alarms({'asin': fake_key, 'productTitle': 'P', 'scheduledTime': T_NEW, 'note': 'YENI-ALARM-KAYDI', 'recordId': 7002}, [new_rec, old_rec])
    p2.locator('#noteHistory li', has_text='ESKI-ALARM-KAYDI').locator('.delete-note-btn[data-type="alarm"]').click(); p2.wait_for_timeout(800)
    st1 = alarm_state()
    # content-script path: the service worker gets the deleted record and must refuse too
    msg_resp = sw.evaluate("([k]) => chrome.runtime.sendMessage({action: 'clearAlarmForRecord', asin: k, record: {id: 7001, scheduledTime: %d}})" % T_OLD, [fake_key])
    st1b = alarm_state()
    check('a5_old_alarm_record_delete_keeps_current_alarm',
          st1['alarm'] and st1['data'] and st1['data'].get('recordId') == 7002 and st1['recs'] == ['YENI-ALARM-KAYDI']
          and msg_resp == {'cleared': False} and st1b['alarm'] and st1b['data'],
          {'popup': st1, 'sw_msg': msg_resp, 'after_msg': st1b})
    p2.locator('#noteHistory li', has_text='YENI-ALARM-KAYDI').locator('.delete-note-btn[data-type="alarm"]').click(); p2.wait_for_timeout(800)
    st2 = alarm_state()
    check('a6_own_alarm_record_delete_cancels_alarm', not st2['alarm'] and st2['data'] is None and st2['recs'] == [], st2)
    # alarms created before 2.9 have no recordId: matched by exact scheduled time
    setup_alarms({'asin': fake_key, 'productTitle': 'P', 'scheduledTime': T_NEW, 'note': 'eski bicim'}, [dict(new_rec), dict(old_rec)])
    p2.locator('#noteHistory li', has_text='ESKI-ALARM-KAYDI').locator('.delete-note-btn[data-type="alarm"]').click(); p2.wait_for_timeout(800)
    st3 = alarm_state()
    msg_resp2 = sw.evaluate("([k]) => chrome.runtime.sendMessage({action: 'clearAlarmForRecord', asin: k, record: {id: 7002, scheduledTime: %d}})" % T_NEW, [fake_key])
    st4 = alarm_state()
    check('a7_legacy_alarm_without_record_id_matched_by_time',
          st3['alarm'] and st3['data'] and msg_resp2 == {'cleared': True} and not st4['alarm'] and st4['data'] is None,
          {'after_old_delete': st3, 'msg': msg_resp2, 'after_msg': st4})
    # a new alarm set from the popup stores its record id
    p2.evaluate("""() => { const d = new Date(Date.now() + 2 * 864e5);
        document.getElementById('alarmDate').value = d.toISOString().slice(0, 10);
        document.getElementById('alarmTime').value = '10:30';
        document.getElementById('alarmNote').value = 'POPUP-ALARM'; }""")
    p2.click('#setAlarmButton'); p2.wait_for_timeout(800)
    st5 = sw.evaluate("""([k]) => (async () => ({
        data: (await chrome.storage.local.get('alarm-' + k))['alarm-' + k] || null,
        recs: ((await chrome.storage.local.get('records-' + k))['records-' + k] || []) }))()""", [fake_key])
    rec_ids = [r['id'] for r in st5['recs'] if r.get('content') == 'POPUP-ALARM']
    check('a8_new_alarm_stores_record_id', st5['data'] and rec_ids and st5['data'].get('recordId') == rec_ids[0], {'data_recordId': (st5['data'] or {}).get('recordId'), 'rec_ids': rec_ids})
    sw.evaluate("([k]) => (async () => { await chrome.alarms.clear('product-reminder-' + k); await chrome.storage.local.remove(['alarm-' + k, 'records-' + k]); return 1; })()", [fake_key])

    # ---------- one-time alarm fires -> stays in history; alarm ids escaped ----------
    sw.evaluate("""(async () => {
        const when = Date.now() + 2500;
        await chrome.storage.local.set({'alarm-B0FIRED001': {asin: 'B0FIRED001', productTitle: 'CALAN-ALARM', scheduledTime: when, note: 'tek seferlik', repeat: false}});
        await chrome.alarms.create('product-reminder-B0FIRED001', {when});
        const evil = 'q"><img id=pwn src=x>';
        await chrome.storage.local.set({['alarm-' + evil]: {asin: evil, productTitle: 'KOTU-ID', scheduledTime: Date.now() + 864e5, note: 'n'}});
        await chrome.alarms.create('product-reminder-' + evil, {when: Date.now() + 864e5});
        return 1;
    })()""")
    fired = None
    end = time.time() + 20
    while time.time() < end:
        fired = sw.evaluate("chrome.storage.local.get('alarm-B0FIRED001')").get('alarm-B0FIRED001')
        if fired and fired.get('fired'):
            break
        time.sleep(0.5)
    popup.reload(); popup.wait_for_timeout(800)
    popup.click('#pastAlarmsTab'); popup.wait_for_timeout(500)
    past_text = popup.inner_text('#pastAlarmsList')
    active_html = popup.evaluate("document.getElementById('globalActiveAlarmsList').innerHTML")
    check('a3_fired_one_time_alarm_stays_in_history', bool(fired and fired.get('fired')) and 'CALAN-ALARM' in past_text and 'CALAN-ALARM' not in active_html,
          {'stored': fired, 'past': past_text[:200]})
    btns = popup.evaluate("""() => [...document.querySelectorAll('#globalActiveAlarmsList .delete-alarm-btn')]
        .map(b => ({ id: b.dataset.alarmId, attrs: b.getAttributeNames() }))""")
    check('a4_alarm_id_attribute_escaped', 'KOTU-ID' in active_html and popup.query_selector('#pwn') is None
          and any(b['id'] == 'q"><img id=pwn src=x>' for b in btns) and all(sorted(b['attrs']) == ['class', 'data-alarm-id'] for b in btns),
          btns)
    sw.evaluate("""(async () => { await chrome.alarms.clear('product-reminder-q"><img id=pwn src=x>'); return 1; })()""")
    check('h3_no_page_errors_fake_tab_popup', not p2_errors and not errors, {'p2': p2_errors, 'popup': errors})

    ctx.close()
srv.shutdown()
with open(os.path.join(BASE, 'results.json'), 'w', encoding='utf-8') as fh:
    json.dump(results, fh, ensure_ascii=False, indent=1)
print('SUMMARY', sum(r['ok'] for r in results.values()), '/', len(results))
sys.exit(0 if results and all(r['ok'] for r in results.values()) else 1)

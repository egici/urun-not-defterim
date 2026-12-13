// content.js - on-page notes panel.
//
// Privacy design (2.9):
//  * The panel lives inside a CLOSED shadow root, so the page's own scripts
//    cannot reach it through document.body.innerText, querySelector(...) or
//    element.shadowRoot.
//  * When a page has records, only a small collapsed badge is shown. The note
//    text is rendered only after the user clicks the badge, and it is removed
//    again when the panel is closed.
//  * The script does not read page content or links. It only reads the page
//    URL (to compute the page key, see page-key.js) and the extension's own
//    chrome.storage.local.
//  * All text is inserted with textContent (never innerHTML).

/* global UND_getPageKey */

(() => {
    'use strict';

    if (window.__urunNotDefterimLoaded) return;
    window.__urunNotDefterimLoaded = true;

    let host = null;      // element attached to the page
    let shadow = null;    // closed shadow root (kept only in this closure)
    let currentKey = null;
    let lastUrl = null;

    function contextAlive() {
        try {
            return !!(chrome && chrome.runtime && chrome.runtime.id && chrome.storage);
        } catch (e) {
            return false;
        }
    }

    async function loadPageData(key) {
        const recordKey = 'records-' + key;
        const noteKey = 'note-' + key;
        const alarmKey = 'alarm-' + key;
        const res = await chrome.storage.local.get([recordKey, noteKey, alarmKey, 'uploadedFileData']);
        const records = Array.isArray(res[recordKey]) ? res[recordKey] : [];
        const legacyNotes = Array.isArray(res[noteKey]) ? res[noteKey] : [];
        const alarmData = res[alarmKey] || null;
        const fileData = res.uploadedFileData;
        let uploadedRow = null;
        if (fileData && Array.isArray(fileData.data) && fileData.asinColumn) {
            uploadedRow = fileData.data.find(row =>
                row[fileData.asinColumn] && row[fileData.asinColumn].toString().trim() === key
            ) || null;
        }
        return { records, legacyNotes, alarmData, uploadedRow, fileData };
    }

    // Notun tam metnini göster. Yalnızca 2.8 öncesi dışa-aktar/içe-aktar ile
    // oluşmuş "Kullanıcı: .. | Tarih: .. | Not: .." dosya kayıtlarında not kısmı alınır.
    function cleanRecordContent(content, type) {
        content = String(content || '');
        const m = type === 'file' && content.match(/^Kullanıcı: [^|]*\| Tarih: [^|]*\| Not: ([\s\S]*)$/);
        return m ? m[1] : content;
    }

    function buildItems(key, data) {
        const items = [];
        const seen = new Set();
        const push = (item) => {
            const uniq = item.type + '|' + item.id + '|' + item.text.trim();
            if (seen.has(uniq)) return;
            seen.add(uniq);
            items.push(item);
        };
        data.records.forEach((record, index) => {
            let icon = '📄', title = 'Kayıt';
            let date = new Date(record.date);
            if (record.type === 'note') { icon = '📝'; title = 'Not'; }
            if (record.type === 'alarm') {
                icon = '🔔'; title = 'Alarm';
                date = new Date(record.scheduledTime || record.date);
            }
            if (record.type === 'file') { icon = '📋'; title = 'Dosya Verisi'; }
            push({
                type: record.type || 'record',
                id: record.id,
                index,
                date,
                heading: icon + ' ' + title + ' - ' + (record.displayDate || date.toLocaleString('tr-TR')),
                text: cleanRecordContent(record.content, record.type)
            });
        });
        data.legacyNotes.forEach((note, index) => {
            push({
                type: 'legacy-note',
                id: note.id || index,
                date: new Date(note.tarih),
                heading: '📝 Not - ' + (note.tarih || ''),
                text: String(note.not || '')
            });
        });
        if (data.alarmData) {
            const d = new Date(data.alarmData.scheduledTime);
            push({
                type: 'legacy-alarm',
                id: 'alarm-' + key,
                date: d,
                heading: '🔔 Alarm - ' + d.toLocaleString('tr-TR'),
                text: String(data.alarmData.note || 'Alarm')
            });
        }
        if (data.uploadedRow && data.fileData && Array.isArray(data.fileData.displayColumns)) {
            const text = data.fileData.displayColumns
                .map(col => col + ': ' + (data.uploadedRow[col] == null ? '' : data.uploadedRow[col]))
                .join('\n');
            if (text.trim()) {
                push({ type: 'legacy-file', id: 'file-' + key, date: new Date(), heading: '📋 Dosya Bilgileri', text });
            }
        }
        items.sort((a, b) => (b.date || 0) - (a.date || 0));
        return items;
    }

    const STYLE = `
        :host { all: initial; }
        .badge { position: fixed; right: 16px; bottom: 16px; z-index: 2147483647;
            background: #007bff; color: #fff; border: none; border-radius: 20px;
            padding: 8px 14px; font: 600 13px/1.2 Arial, sans-serif; cursor: pointer;
            box-shadow: 0 4px 14px rgba(0,0,0,.3); }
        .overlay { position: fixed; inset: 0; background: rgba(0,0,0,.6); z-index: 2147483646; }
        .modal { position: fixed; top: 50%; left: 50%; transform: translate(-50%,-50%);
            background: #fff; color: #333; padding: 22px 28px; border-radius: 12px;
            box-shadow: 0 20px 50px rgba(0,0,0,.3); z-index: 2147483647; width: 90%;
            max-width: 550px; max-height: 80vh; overflow-y: auto; box-sizing: border-box;
            font: 14px/1.4 Arial, sans-serif; }
        h3 { margin: 0 0 16px; font-size: 20px; text-align: center;
            border-bottom: 1px solid #eee; padding-bottom: 12px; }
        .item { background: #f8f9fa; padding: 12px 40px 12px 12px; margin-bottom: 8px;
            border-radius: 8px; border-left: 4px solid #007bff; position: relative; }
        .item-head { font-weight: bold; margin-bottom: 6px; }
        .item-text { color: #555; white-space: pre-wrap; word-break: break-word; }
        .del { position: absolute; top: 8px; right: 8px; background: #dc3545; color: #fff;
            border: none; border-radius: 4px; padding: 4px 8px; cursor: pointer; font-size: 12px; }
        .close { display: block; margin: 16px auto 0; background: #6c757d; color: #fff;
            border: none; padding: 9px 20px; border-radius: 6px; cursor: pointer; font-size: 14px; }
        .empty { color: #666; text-align: center; font-style: italic; }
    `;

    function ensureHost() {
        if (host && host.isConnected) return;
        host = document.createElement('div');
        host.setAttribute('data-urun-not-defterim', '');
        shadow = host.attachShadow({ mode: 'closed' });
        (document.body || document.documentElement).appendChild(host);
    }

    function removeHost() {
        if (host) host.remove();
        host = null;
        shadow = null;
    }

    function el(tag, className, text) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined) node.textContent = text;
        return node;
    }

    function styleNode() {
        const style = el('style');
        style.textContent = STYLE;
        return style;
    }

    // Collapsed state: only a count, no note text.
    function renderBadge(count) {
        ensureHost();
        shadow.replaceChildren();
        const badge = el('button', 'badge', '📝 ' + count + ' kayıt');
        badge.title = 'Ürün Not Defterim - kayıtları göster';
        badge.addEventListener('click', (e) => {
            e.stopPropagation();
            openPanel();
        });
        shadow.append(styleNode(), badge);
    }

    async function openPanel() {
        if (!contextAlive() || !currentKey) return;
        const key = currentKey;
        const items = buildItems(key, await loadPageData(key));
        ensureHost();
        shadow.replaceChildren();
        const overlay = el('div', 'overlay');
        const modal = el('div', 'modal');
        modal.setAttribute('role', 'dialog');
        modal.appendChild(el('h3', null, 'Kayıtlarınız'));
        if (items.length === 0) {
            modal.appendChild(el('p', 'empty', 'Bu sayfa için kayıt bulunamadı.'));
        }
        items.forEach(item => {
            const box = el('div', 'item');
            box.appendChild(el('div', 'item-head', item.heading));
            box.appendChild(el('div', 'item-text', item.text));
            const del = el('button', 'del', '🗑️');
            del.title = 'Sil';
            del.addEventListener('click', (e) => {
                e.stopPropagation();
                deleteRecord(item.id, item.type, key, item.index);
            });
            box.appendChild(del);
            modal.appendChild(box);
        });
        const close = el('button', 'close', 'Kapat');
        close.addEventListener('click', () => refresh(true));
        overlay.addEventListener('click', () => refresh(true));
        modal.appendChild(close);
        shadow.append(styleNode(), overlay, modal);
    }

    async function deleteRecord(recordId, recordType, key, recordIndex) {
        const typeNames = {
            note: 'notu', alarm: 'alarmı', file: 'dosya verisini',
            'legacy-note': 'notu', 'legacy-file': 'dosya verisini', 'legacy-alarm': 'alarmı'
        };
        if (!confirm('Bu ' + (typeNames[recordType] || 'kaydı') + ' silmek istediğinizden emin misiniz?')) return;
        if (!contextAlive()) return;

        if (recordType === 'legacy-note') {
            const noteKey = 'note-' + key;
            const res = await chrome.storage.local.get([noteKey]);
            const notes = (res[noteKey] || []).filter((note, index) => String(note.id || index) !== String(recordId));
            await chrome.storage.local.set({ [noteKey]: notes });
        } else if (recordType === 'legacy-file') {
            const res = await chrome.storage.local.get(['uploadedFileData']);
            const fileData = res.uploadedFileData;
            if (fileData && Array.isArray(fileData.data)) {
                fileData.data = fileData.data.filter(row =>
                    !row[fileData.asinColumn] || row[fileData.asinColumn].toString().trim() !== key
                );
                await chrome.storage.local.set({ uploadedFileData: fileData });
            }
        } else if (recordType === 'legacy-alarm') {
            chrome.runtime.sendMessage({ action: 'clearProductAlarm', asin: key }, () => void chrome.runtime.lastError);
            await chrome.storage.local.remove('alarm-' + key);
        } else {
            // Remove exactly one record (old data may hold several with the same id).
            const recordKey = 'records-' + key;
            const res = await chrome.storage.local.get([recordKey]);
            const { records, removed } = UND_removeOneRecord(res[recordKey] || [], recordId, recordIndex);
            if (!removed) return openPanel();
            await chrome.storage.local.set({ [recordKey]: records });
            if (recordType === 'alarm') {
                // The service worker cancels the page's alarm only if it was
                // created for THIS record (not for a newer alarm on the page).
                await new Promise(resolve => chrome.runtime.sendMessage(
                    { action: 'clearAlarmForRecord', asin: key, record: { id: removed.id, scheduledTime: removed.scheduledTime } },
                    () => { void chrome.runtime.lastError; resolve(); }));
            }
        }
        await openPanel();
    }

    // Re-check the current URL; show the collapsed badge if the page has records.
    async function refresh(force) {
        if (!contextAlive()) return;
        const url = window.location.href;
        if (!force && url === lastUrl) return;
        lastUrl = url;
        currentKey = UND_getPageKey(url);
        if (!currentKey) {
            removeHost();
            return;
        }
        try {
            const items = buildItems(currentKey, await loadPageData(currentKey));
            if (items.length > 0) {
                renderBadge(items.length);
            } else {
                removeHost();
            }
        } catch (error) {
            console.warn('Ürün Not Defterim:', error);
        }
    }

    function start() {
        refresh(true);
        // Single-page sites (Amazon, Keepa) change the URL without reloading:
        // poll location.href (cheap string compare; no page content is read).
        setInterval(() => refresh(false), 700);
        window.addEventListener('popstate', () => refresh(false));
        window.addEventListener('hashchange', () => refresh(false));
        // Records changed in the popup -> update the badge on this page.
        chrome.storage.onChanged.addListener((changes, area) => {
            if (area !== 'local' || !currentKey) return;
            const relevant = ['records-', 'note-', 'alarm-'].some(p => (p + currentKey) in changes) ||
                'uploadedFileData' in changes;
            if (relevant && !(shadow && shadow.querySelector('.modal'))) refresh(true);
        });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', start, { once: true });
    } else {
        start();
    }
})();

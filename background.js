// background.js - Alarm ve bildirim yönetimi

// Shared page-key helpers (UND_getPageKey, UND_isLegacyBase64Key, UND_describeKey, UND_LEGACY_KEY).
importScripts('page-key.js');

// Message handler - extension context kontrolü için
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.test) {
        sendResponse({status: 'ok'});
        return false;
    }
    // Content scripts cannot use chrome.alarms; they ask the service worker instead.
    if (message.action === 'clearProductAlarm' && typeof message.asin === 'string') {
        chrome.alarms.clear('product-reminder-' + message.asin, (wasCleared) => {
            sendResponse({ cleared: !!wasCleared });
        });
        return true;
    }
    // A record was deleted: cancel the page's alarm ONLY if it belongs to
    // that record (an older alarm record must not cancel the current alarm).
    if (message.action === 'clearAlarmForRecord' && typeof message.asin === 'string' && message.record) {
        clearAlarmForRecord(message.asin, message.record).then(
            cleared => sendResponse({ cleared }),
            error => sendResponse({ cleared: false, error: String(error && error.message || error) }));
        return true;
    }
    return false;
});

async function clearAlarmForRecord(key, record) {
    const alarmKey = 'alarm-' + key;
    const res = await chrome.storage.local.get([alarmKey]);
    if (!UND_alarmBelongsToRecord(res[alarmKey], record)) return false;
    await chrome.alarms.clear('product-reminder-' + key);
    await chrome.storage.local.remove(alarmKey);
    return true;
}

// Alarm tetiklendiğinde çalışır
chrome.alarms.onAlarm.addListener(async (alarm) => {
    if (alarm.name.startsWith('product-reminder-')) {
        const asin = alarm.name.replace('product-reminder-', '');
        
        // Alarm bilgilerini storage'dan al
        const alarmKey = `alarm-${asin}`;
        const result = await chrome.storage.local.get([alarmKey]);
        const alarmData = result[alarmKey];
        
        if (alarmData) {
            // Yüklenen dosya verilerini kontrol et
            let additionalInfo = '';
            const fileDataResult = await chrome.storage.local.get(['uploadedFileData']);
            const fileData = fileDataResult.uploadedFileData;
            
            if (fileData && fileData.data) {
                const matchingRow = fileData.data.find(row => 
                    row[fileData.asinColumn] && row[fileData.asinColumn].toString().trim() === asin.trim()
                );
                
                if (matchingRow) {
                    const displayInfo = [];
                    fileData.displayColumns.forEach(column => {
                        if (matchingRow[column] !== undefined && matchingRow[column] !== null) {
                            displayInfo.push(`• ${column}: ${matchingRow[column]}`);
                        }
                    });
                    if (displayInfo.length > 0) {
                        additionalInfo = '\n\n📦 Ürün Bilgileri:\n' + displayInfo.join('\n');
                    }
                }
            }
            
            // Detaylı bildirim oluştur
            const notificationId = `alarm-${asin}-${Date.now()}`;
            const baseMessage = `${alarmData.productTitle || 'Ürün'} için alarm zamanı geldi!`;
            const contextNote = alarmData.note ? `Not: ${alarmData.note}` : `ASIN: ${asin}`;
            
            // Bildirim gösterilemese bile (ör. bildirimler kapalı) alarm kaydı
            // aşağıda güncellenir, böylece geçmişte görünür.
            try {
                await chrome.notifications.create(notificationId, {
                    type: 'basic',
                    iconUrl: 'images/icon48.png',
                    title: '🔔 Ürün Hatırlatıcısı',
                    message: baseMessage + additionalInfo,
                    contextMessage: contextNote,
                    priority: 2
                });
            
                // Alarm verilerini notification ID ile birlikte sakla
                await chrome.storage.local.set({
                    [`notification-${notificationId}`]: {
                        asin: asin,
                        alarmData: alarmData,
                        timestamp: Date.now()
                    }
                });
            
            } catch (error) {
                console.error('Bildirim gösterilemedi:', error);
            }
            
            // İsteğe bağlı: Alarm'ı tekrar kur (tekrarlanan alarmlar için)
            if (alarmData.repeat) {
                const nextAlarmTime = new Date(alarmData.scheduledTime);
                nextAlarmTime.setDate(nextAlarmTime.getDate() + (alarmData.repeatDays || 1));
                
                chrome.alarms.create(`product-reminder-${asin}`, {
                    when: nextAlarmTime.getTime()
                });
                
                // Yeni alarm zamanını kaydet
                alarmData.scheduledTime = nextAlarmTime.getTime();
                await chrome.storage.local.set({ [alarmKey]: alarmData });
            } else {
                // Tek seferlik alarm: kaydı silme, "çaldı" olarak işaretle ki
                // alarm geçmişinde kalsın (2.8'de siliniyordu, geçmişten kayboluyordu).
                alarmData.fired = true;
                alarmData.firedAt = Date.now();
                await chrome.storage.local.set({ [alarmKey]: alarmData });
            }
        }
    }
});

// Bildirime tıklandığında çalışır
chrome.notifications.onClicked.addListener(async (notificationId) => {
    // Bildirimi kapat
    chrome.notifications.clear(notificationId);
    
    // Notification verilerini al
    const notificationKey = `notification-${notificationId}`;
    const result = await chrome.storage.local.get([notificationKey]);
    const notificationData = result[notificationKey];
    
    if (notificationData) {
        const { asin, alarmData } = notificationData;
        
        try {
            // Detay popup'ını göster
            await showAlarmDetailsPopup(alarmData);
        } catch (error) {
            console.error('Detay popup hatası:', error);
            // Hata durumunda kaydın sayfasını aç (ASIN -> amazon.ca, url: -> o adres)
            const target = UND_describeKey(asin).openUrl;
            if (target) {
                chrome.tabs.create({ url: target });
            }
        }
        
        // Notification verisini temizle
        chrome.storage.local.remove([notificationKey]);
    }
});

// Bildirim butonlarını kaldırdık, sadece tıklama ile çalışacak

// Alarm detayları popup'ını gösteren fonksiyon
async function showAlarmDetailsPopup(alarmData) {
    try {
        // Yeni popup penceresi oluştur
        const newWindow = await chrome.windows.create({
            url: chrome.runtime.getURL('alarm-details.html'),
            type: 'popup',
            width: 420,
            height: 650,
            focused: true
        });
        
        // Popup'a veri gönder
        setTimeout(() => {
            chrome.runtime.sendMessage({
                action: 'setAlarmDetailsData',
                data: alarmData
            }).catch(error => {
                console.log('Mesaj gönderme hatası (normal):', error);
            });
        }, 1500);
        
    } catch (error) {
        console.error('Popup penceresi oluşturma hatası:', error);
        // Alternatif olarak yeni tab aç
        chrome.tabs.create({
            url: chrome.runtime.getURL('alarm-details.html')
        });
    }
}

// Extension yüklendiğinde mevcut alarmları kontrol et
chrome.runtime.onStartup.addListener(async () => {
    console.log('Extension başlatıldı, alarmlar kontrol ediliyor...');
    await runDataMigrations();
    
    // Eski notification verilerini temizle (24 saat öncesinden)
    const items = await chrome.storage.local.get();
    const now = Date.now();
    const oneDayAgo = now - (24 * 60 * 60 * 1000);
    
    for (const key in items) {
        if (key.startsWith('notification-')) {
            const data = items[key];
            if (data && data.timestamp && data.timestamp < oneDayAgo) {
                chrome.storage.local.remove([key]);
            }
        }
    }
});

// ---------------------------------------------------------------------------
// One-time data migration for users upgrading from 2.7 / 2.8.
//
// 2.7-2.8 stored notes for non-Amazon pages under the first 10 characters of
// base64(URL) (e.g. "records-aHR0cHM6Ly"), which is the same for every https
// page. The original page cannot be recovered from that key, and the records
// themselves do not contain the page URL, so they are moved - never deleted -
// into the "legacy" bucket ("records-legacy"), which the popup lists under
// "Eski sürümden taşınan kayıtlar". A full copy of every moved key is kept in
// "backup-pre-2.9" as an extra safety net. Alarms ("alarm-<oldKey>") are left
// in place so scheduled reminders keep firing and stay in the alarm history.
// ASIN-keyed data (Amazon/Keepa) needs no migration: its keys are unchanged.
// ---------------------------------------------------------------------------
const MIGRATION_FLAG = 'migration-2.9-done';

async function migrateLegacyKeys() {
    const items = await chrome.storage.local.get(null);
    if (items[MIGRATION_FLAG]) {
        return { skipped: true };
    }
    const legacyRecordKey = 'records-' + UND_LEGACY_KEY;
    const legacyRecords = Array.isArray(items[legacyRecordKey]) ? items[legacyRecordKey].slice() : [];
    // Records from different old keys can carry the same id (e.g. 111 under
    // two keys). Ids in the legacy bucket must be unique, otherwise deleting
    // one record would delete every record with that id.
    const usedIds = new Set(legacyRecords.map(r => r && String(r.id)));
    const uniqueId = (originalId, oldKey, index) => {
        const base = (originalId !== undefined && originalId !== null && originalId !== '' ? String(originalId) : 'r' + index) +
            '-' + UND_shortHash(oldKey);
        let id = base, n = 1;
        while (usedIds.has(id)) id = base + '-' + (n++);
        usedIds.add(id);
        return id;
    };
    const backup = Object.assign({}, items['backup-pre-2.9'] || {});
    const keysToRemove = [];
    const migratedAt = new Date().toISOString();
    let moved = 0;

    for (const key of Object.keys(items)) {
        let prefix = null;
        if (key.startsWith('records-')) prefix = 'records-';
        else if (key.startsWith('note-')) prefix = 'note-';
        if (!prefix) continue;
        const oldId = key.slice(prefix.length);
        if (!UND_isLegacyBase64Key(oldId)) continue;
        const value = items[key];
        backup[key] = value;
        if (Array.isArray(value)) {
            value.forEach((entry, index) => {
                if (!entry || typeof entry !== 'object') return;
                if (prefix === 'records-') {
                    legacyRecords.push(Object.assign({}, entry, {
                        id: uniqueId(entry.id, key, index), originalId: entry.id === undefined ? null : entry.id,
                        legacyKey: oldId, migratedAt
                    }));
                } else {
                    // 2.6-style note: { not, tarih, id }
                    const parsed = new Date(entry.tarih);
                    legacyRecords.push({
                        type: 'note',
                        content: String(entry.not || ''),
                        date: isNaN(parsed.getTime()) ? migratedAt : parsed.toISOString(),
                        displayDate: entry.tarih || '',
                        id: uniqueId(entry.id, key, index),
                        originalId: entry.id === undefined ? null : entry.id,
                        legacyKey: oldId,
                        migratedAt
                    });
                }
                moved++;
            });
        }
        keysToRemove.push(key);
    }

    const update = { [MIGRATION_FLAG]: { at: migratedAt, movedRecords: moved, movedKeys: keysToRemove } };
    if (keysToRemove.length > 0) {
        update[legacyRecordKey] = legacyRecords;
        update['backup-pre-2.9'] = backup;
    }
    // Write the new data (legacy bucket + backup + done-flag) in ONE set() call
    // first; old keys are removed only after that write succeeded. If the write
    // fails (e.g. the backup would exceed the storage quota) it throws, nothing
    // is deleted, the flag is not set and the migration is retried on the next
    // start. Keys are only ever matched by UND_isLegacyBase64Key (base64 of a
    // URL scheme), so lower-case ASIN keys from old imports are never touched.
    await chrome.storage.local.set(update);
    if (keysToRemove.length > 0) {
        await chrome.storage.local.remove(keysToRemove);
    }
    console.log('Ürün Not Defterim: migration done, moved', moved, 'records from', keysToRemove);
    return { moved, keys: keysToRemove };
}

// One-time pass for data migrated by an earlier 2.9 build, which kept the old
// ids: give duplicate ids in the legacy bucket unique ids. Never deletes data;
// if the write fails the flag stays unset and the pass is retried next start.
const LEGACY_ID_DEDUPE_FLAG = 'legacy-ids-unique-2.9-done';

async function dedupeLegacyIds() {
    const legacyRecordKey = 'records-' + UND_LEGACY_KEY;
    const items = await chrome.storage.local.get([LEGACY_ID_DEDUPE_FLAG, legacyRecordKey]);
    if (items[LEGACY_ID_DEDUPE_FLAG]) return { skipped: true };
    const update = { [LEGACY_ID_DEDUPE_FLAG]: { at: new Date().toISOString(), changed: 0 } };
    if (Array.isArray(items[legacyRecordKey])) {
        const { records, changed } = UND_uniqueRecordIds(items[legacyRecordKey], 'u');
        update[LEGACY_ID_DEDUPE_FLAG].changed = changed;
        if (changed > 0) update[legacyRecordKey] = records;
    }
    await chrome.storage.local.set(update);
    return update[LEGACY_ID_DEDUPE_FLAG];
}

async function runDataMigrations() {
    try {
        await migrateLegacyKeys();
    } catch (error) {
        console.error('Migration error (old data left untouched):', error);
    }
    try {
        await dedupeLegacyIds();
    } catch (error) {
        console.error('Legacy id pass error (data left untouched):', error);
    }
}

chrome.runtime.onInstalled.addListener(async (details) => {
    await runDataMigrations();
    if (details.reason === 'install' || details.reason === 'update') {
        console.log('Extension kuruldu/güncellendi');
        
        // İlk kurulumda izinleri iste
        if (details.reason === 'install') {
            chrome.tabs.create({
                url: chrome.runtime.getURL('welcome.html')
            });
        }
    }
});
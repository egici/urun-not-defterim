// background.js - Alarm ve bildirim yönetimi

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
    return false;
});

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
                        additionalInfo = '\n\n� Ürün Bilgileri:\n' + displayInfo.join('\n');
                    }
                }
            }
            
            // Detaylı bildirim oluştur
            const notificationId = `alarm-${asin}-${Date.now()}`;
            const baseMessage = `${alarmData.productTitle || 'Ürün'} için alarm zamanı geldi!`;
            const contextNote = alarmData.note ? `Not: ${alarmData.note}` : `ASIN: ${asin}`;
            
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
                // Tek seferlik alarm ise sil
                await chrome.storage.local.remove([alarmKey]);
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
            // Hata durumunda sadece Amazon.ca sayfasını aç
            chrome.tabs.create({ 
                url: `https://www.amazon.ca/dp/${asin}` 
            });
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

chrome.runtime.onInstalled.addListener(async (details) => {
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
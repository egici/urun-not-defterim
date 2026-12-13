document.addEventListener('DOMContentLoaded', () => {
    const noteSection = document.getElementById('note-section');
    const infoSection = document.getElementById('info-section');
    const asinDisplay = document.getElementById('asin-display');
    const noteInput = document.getElementById('noteInput');
    const saveNoteButton = document.getElementById('saveNoteButton');
    const statusMessage = document.getElementById('status-message');
    const noteHistory = document.getElementById('noteHistory');
    const downloadNotesButton = document.getElementById('downloadNotesButton');
    
    // Kullanıcı adı elementleri artık global ve fonksiyonlarda tanımlanıyor
    
    // Alarm elementleri
    const alarmDate = document.getElementById('alarmDate');
    const alarmTime = document.getElementById('alarmTime');
    const alarmNote = document.getElementById('alarmNote');
    const alarmRepeat = document.getElementById('alarmRepeat');
    const captureScreen = document.getElementById('captureScreen');
    const setAlarmButton = document.getElementById('setAlarmButton');
    const alarmList = document.getElementById('alarmList');
    
    // Alarm geçmişi elementleri
    const activeAlarmsTab = document.getElementById('activeAlarmsTab');
    const pastAlarmsTab = document.getElementById('pastAlarmsTab');
    const activeAlarmsContent = document.getElementById('activeAlarmsContent');
    const pastAlarmsContent = document.getElementById('pastAlarmsContent');
    const globalActiveAlarmsList = document.getElementById('globalActiveAlarmsList');
    const pastAlarmsList = document.getElementById('pastAlarmsList');
    const clearPastAlarmsBtn = document.getElementById('clearPastAlarmsBtn');

    let currentAsin = null;
    let currentProductTitle = null;

    // Kullanıcı adını yükle
    loadUserName();

    // Aktif sekmeyi kontrol et ve sayfa bilgilerini al
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        const tab = tabs[0];
        if (tab && tab.url) {
            // Doğrudan tab bilgilerinden sayfa bilgilerini al
            const pageInfo = getPageInfoFromUrl(tab.url, tab.title);
            currentAsin = pageInfo.identifier;
            currentProductTitle = pageInfo.title;
            const siteName = pageInfo.site || 'Web Sitesi';
            
            if (currentAsin) {
                // Amazon ürünleri için ASIN, diğer sayfalar için sayfa tanımlayıcısı göster
                const identifierType = (pageInfo.type === 'amazon' || pageInfo.type === 'keepa') ? 'ASIN' : 'Sayfa';
                asinDisplay.textContent = `[${siteName}] ${currentProductTitle || 'Sayfa'} (${identifierType}: ${currentAsin})`;
                noteSection.style.display = 'block';
                infoSection.style.display = 'none';
                loadNoteHistory(currentAsin);
                loadActiveAlarms(currentAsin);
                setMinDateTime();
            } else {
                infoSection.textContent = 'Bu sayfa için benzersiz bir tanımlayıcı oluşturulamadı.';
                infoSection.style.display = 'block';
                noteSection.style.display = 'none';
            }
        } else {
            infoSection.innerHTML = `
                <p>Herhangi bir web sayfasında not ve alarm oluşturabilirsiniz!</p>
                <p>Önerilen siteler:</p>
                <ul style="text-align: left; padding-left: 20px;">
                    <li>🛒 Amazon (tüm ülkeler - amazon.ca dahil)</li>
                    <li>📊 Keepa.com</li>
                    <li>🌐 Herhangi bir web sitesi</li>
                </ul>
            `;
            infoSection.style.display = 'block';
            noteSection.style.display = 'none';
        }
    });

    // Kullanıcı adı kaydet butonu - setTimeout ile biraz bekle
    setTimeout(() => {
        const saveBtn = document.getElementById('saveUserNameButton');
        if (saveBtn) {
            saveBtn.addEventListener('click', () => {
                // Elementleri yeniden al
                const userInput = document.getElementById('userNameInput');
                const userDisplay = document.getElementById('current-user');
                const userSpan = document.getElementById('user-display');
                
                if (saveBtn.textContent === 'Değiştir') {
                    // Değiştir moduna geç - input kutularını göster
                    if (userDisplay) userDisplay.style.display = 'none';
                    
                    const userInputGroup = document.querySelector('.user-input-group');
                    if (userInputGroup) {
                        userInputGroup.style.display = 'flex';
                    }
                    
                    if (userInput && userSpan) {
                        userInput.style.display = 'inline-block';
                        userInput.value = userSpan.textContent;
                    }
                    saveBtn.textContent = 'Kaydet';
                } else {
                    // Kaydet
                    saveUserName();
                }
            });
        } else {
            console.error('saveUserNameButton bulunamadı!');
        }
    }, 100);

    // Notu kaydetme butonu
    saveNoteButton.addEventListener('click', () => {
        const noteText = noteInput.value.trim();
        if (!noteText) {
            showStatus('Lütfen bir not girin.', 'error');
            return;
        }

        if (currentAsin) {
            const newRecord = {
                type: 'note',
                content: noteText,
                date: new Date().toISOString(),
                displayDate: new Date().toLocaleString('tr-TR', { dateStyle: 'short', timeStyle: 'medium' }),
                id: Date.now()
            };
            
            addRecordToUnifiedStorage(currentAsin, newRecord).then(() => {
                showStatus('Not başarıyla kaydedildi!', 'success');
                noteInput.value = '';
                loadNoteHistory(currentAsin);
            }).catch((error) => {
                console.error('Not kaydedilemedi:', error);
                // Not metni kutuda kalır, kullanıcı tekrar deneyebilir.
                showStatus(storageErrorMessage('Not kaydedilemedi', error), 'error');
            });
        }
    });

    // Alarm kurma butonu
    setAlarmButton.addEventListener('click', async () => {
        if (!currentAsin) {
            showStatus('Sayfa tanımlayıcısı bulunamadı!', 'error');
            return;
        }

        const dateValue = alarmDate.value;
        const timeValue = alarmTime.value;

        if (!dateValue || !timeValue) {
            showStatus('Lütfen tarih ve saat seçin!', 'error');
            return;
        }

        const alarmDateTime = new Date(`${dateValue}T${timeValue}`);
        const now = new Date();

        if (alarmDateTime <= now) {
            showStatus('Alarm zamanı şu anki zamandan sonra olmalı!', 'error');
            return;
        }

        try {
            let screenshot = null;
            if (captureScreen.checked) {
                screenshot = await captureScreenshot();
            }

            const recordId = Date.now();
            const alarmData = {
                asin: currentAsin, // Artık bu herhangi bir sayfa tanımlayıcısı olabilir
                recordId: recordId, // Bu alarmı oluşturan kayıt (kayıt silinince yalnızca kendi alarmı iptal edilir)
                productTitle: currentProductTitle,
                scheduledTime: alarmDateTime.getTime(),
                note: alarmNote.value.trim(),
                repeat: alarmRepeat.checked,
                screenshot: screenshot,
                createdAt: new Date().toISOString(),
                pageType: 'web-page' // Web sayfası olduğunu belirt
            };

            // Alarm bilgilerini unified storage'a kaydet
            const alarmRecord = {
                type: 'alarm',
                content: alarmNote.value.trim() || 'Alarm',
                note: alarmNote.value.trim(),
                date: new Date().toISOString(),
                scheduledTime: alarmDateTime.getTime(),
                productTitle: currentProductTitle,
                repeat: alarmRepeat.checked,
                screenshot: screenshot,
                pageType: 'web-page',
                id: recordId
            };
            
            await addRecordToUnifiedStorage(currentAsin, alarmRecord);
            
            // Geriye uyumluluk için eski alarm storage'ını da kaydet
            const alarmKey = `alarm-${currentAsin}`;
            await storageSet({ [alarmKey]: alarmData });

            // Alarmı ancak veriler kaydedildikten sonra kur (naming scheme değişmedi).
            await chrome.alarms.create(`product-reminder-${currentAsin}`, {
                when: alarmDateTime.getTime()
            });

            showStatus('Alarm başarıyla kuruldu!', 'success');
            
            // Form temizle
            alarmDate.value = '';
            alarmTime.value = '';
            alarmNote.value = '';
            alarmRepeat.checked = false;
            captureScreen.checked = false;
            
            // Alarm listesini güncelle
            loadActiveAlarms(currentAsin);

        } catch (error) {
            console.error('Alarm kurulurken hata:', error);
            showStatus(storageErrorMessage('Alarm kurulamadı', error), 'error');
        }
    });

    // Minimum tarih/saat ayarla
    function setMinDateTime() {
        const now = new Date();
        const tomorrow = new Date(now);
        tomorrow.setDate(tomorrow.getDate() + 1);
        
        alarmDate.min = now.toISOString().split('T')[0];
        
        // Bugün seçildiyse minimum saati şu anki saat yap
        alarmDate.addEventListener('change', () => {
            if (alarmDate.value === now.toISOString().split('T')[0]) {
                const currentTime = now.toTimeString().slice(0, 5);
                alarmTime.min = currentTime;
            } else {
                alarmTime.min = '';
            }
        });
    }

    // Birleşik veri depolama fonksiyonları dosyanın sonunda (global) tanımlı.

    // Tüm verileri (notlar + dosya bilgileri + alarmlar) yükle
    function loadNoteHistory(asin) {
        // Birleşik sistemden ve eski sistemden tüm verileri al
        Promise.all([
            getUnifiedRecords(asin),
            new Promise(resolve => chrome.storage.local.get([`note-${asin}`], resolve)),
            new Promise(resolve => chrome.storage.local.get([`alarm-${asin}`], resolve)),
            new Promise(resolve => chrome.storage.local.get(['uploadedFileData'], resolve))
        ]).then(([unifiedRecords, noteResult, alarmResult, fileResult]) => {
            noteHistory.innerHTML = '';
            let allItems = [];
            
            // Birleşik sistemden kayıtları ekle
            if (unifiedRecords && unifiedRecords.length > 0) {
                unifiedRecords.forEach((record, recordIndex) => {
                    let icon, content;
                    switch (record.type) {
                        case 'note':
                            icon = '📝';
                            content = `${record.displayDate}: ${record.content}`;
                            break;
                        case 'alarm':
                            icon = '🔔';
                            const alarmDate = new Date(record.scheduledTime || record.date);
                            content = `${alarmDate.toLocaleString('tr-TR')}: ${record.content || record.note || 'Alarm'}`;
                            break;
                        case 'file':
                            icon = '📋';
                            content = `Dosya: ${record.content}`;
                            break;
                        default:
                            icon = '📄';
                            content = record.content;
                    }
                    
                    allItems.push({
                        type: record.type,
                        id: record.id,
                        date: new Date(record.date),
                        html: `
                            <div class="note-content">
                                ${escapeHTML(`${icon} ${content}`)}
                            </div>
                            <button class="delete-note-btn" data-record-id="${escapeAttr(record.id)}" data-record-index="${recordIndex}" data-type="${escapeAttr(record.type)}">🗑️</button>
                        `
                    });
                });
            }
            
            // Eski manuel notları ekle (geriye uyumluluk)
            const legacyNotes = noteResult[`note-${asin}`];
            if (legacyNotes && legacyNotes.length > 0) {
                legacyNotes.forEach((note, index) => {
                    allItems.push({
                        type: 'legacy-note',
                        id: note.id || index,
                        date: new Date(note.tarih),
                        html: `
                            <div class="note-content">
                                ${escapeHTML(`📝 ${note.tarih}: ${note.not}`)}
                            </div>
                            <button class="delete-note-btn" data-record-id="${escapeAttr(note.id || index)}" data-type="legacy-note">🗑️</button>
                        `
                    });
                });
            }
            
            // Eski alarm verilerini ekle (geriye uyumluluk)
            const alarmData = alarmResult[`alarm-${asin}`];
            if (alarmData) {
                const alarmDate = new Date(alarmData.scheduledTime);
                allItems.push({
                    type: 'legacy-alarm',
                    id: 'legacy-alarm',
                    date: alarmDate,
                    html: `
                        <div class="note-content">
                            ${escapeHTML(`🔔 ${alarmDate.toLocaleString('tr-TR')}: ${alarmData.note || 'Alarm'}`)}
                        </div>
                        <button class="delete-note-btn" data-record-id="legacy-alarm" data-type="legacy-alarm">🗑️</button>
                    `
                });
            }
            
            // Eski dosya verilerini ekle (geriye uyumluluk)
            const fileData = fileResult.uploadedFileData;
            if (fileData && fileData.data) {
                const matchingRow = fileData.data.find(row => 
                    row[fileData.asinColumn] && row[fileData.asinColumn].toString().trim() === asin.trim()
                );
                if (matchingRow) {
                    const dataItems = fileData.displayColumns.map(col => 
                        `${col}: ${matchingRow[col] || ''}`
                    ).join(' | ');
                    allItems.push({
                        type: 'legacy-file',
                        id: 'legacy-file',
                        date: new Date(),
                        html: `
                            <div class="note-content">
                                ${escapeHTML(`📋 Dosya: ${dataItems}`)}
                            </div>
                            <button class="delete-note-btn" data-record-id="legacy-file" data-type="legacy-file">🗑️</button>
                        `
                    });
                }
            }
            
            if (allItems.length > 0) {
                // Tarihe göre sırala (en yeni önce)
                allItems.sort((a, b) => b.date - a.date);
                
                allItems.forEach(item => {
                    const li = document.createElement('li');
                    li.className = 'note-item';
                    li.innerHTML = item.html;
                    noteHistory.appendChild(li);
                });

                // Kayıt silme butonları: yalnızca bu listedeki butonlar (eski
                // sürümden taşınan kayıtlar listesinin kendi dinleyicisi var).
                noteHistory.querySelectorAll('.delete-note-btn').forEach(btn => {
                    btn.addEventListener('click', (e) => {
                        const raw = e.currentTarget.dataset.recordId;
                        const recordId = /^\d+$/.test(raw) ? Number(raw) : raw;
                        const recordType = e.currentTarget.dataset.type;
                        const rawIndex = e.currentTarget.dataset.recordIndex;
                        const recordIndex = rawIndex === undefined ? undefined : Number(rawIndex);
                        deleteRecord(recordId, recordType, asin, recordIndex);
                    });
                });
            } else {
                noteHistory.innerHTML = '<li>Bu sayfa için kayıtlı veri bulunamadı.</li>';
            }
        });
    }

    // Kayıt silme fonksiyonu
    function deleteRecord(recordId, recordType, asin, recordIndex) {
        const typeNames = {
            'note': 'notu',
            'alarm': 'alarmı',
            'file': 'dosya verisini',
            'legacy-note': 'notu',
            'legacy-alarm': 'alarmı',
            'legacy-file': 'dosya verisini'
        };
        
        const typeName = typeNames[recordType] || 'kaydı';
        
        if (confirm(`Bu ${typeName} silmek istediğinizden emin misiniz?`)) {
            if (recordType === 'legacy-note') {
                // Eski not sisteminden sil
                const noteKey = `note-${asin}`;
                chrome.storage.local.get([noteKey], (result) => {
                    const notes = result[noteKey] || [];
                    const updatedNotes = notes.filter((note, index) => {
                        return (note.id || index) != recordId;
                    });
                    storageSet({ [noteKey]: updatedNotes }).then(() => {
                        showStatus(`${typeName.charAt(0).toUpperCase() + typeName.slice(1)} silindi!`, 'success');
                        loadNoteHistory(asin);
                    }).catch(error => showStatus(storageErrorMessage('Silinemedi', error), 'error'));
                });
            } else if (recordType === 'legacy-alarm') {
                // Eski alarm sisteminden sil
                chrome.alarms.clear(`product-reminder-${asin}`);
                storageRemove(`alarm-${asin}`).then(() => {
                    showStatus(`${typeName.charAt(0).toUpperCase() + typeName.slice(1)} silindi!`, 'success');
                    loadNoteHistory(asin);
                    loadActiveAlarms(asin);
                }).catch(error => showStatus(storageErrorMessage('Silinemedi', error), 'error'));
            } else if (recordType === 'legacy-file') {
                // Eski dosya verisini sil (uploadedFileData'dan)
                chrome.storage.local.get(['uploadedFileData'], (result) => {
                    const fileData = result.uploadedFileData;
                    if (fileData && fileData.data) {
                        const updatedData = fileData.data.filter(row => 
                            !row[fileData.asinColumn] || row[fileData.asinColumn].toString().trim() !== asin.trim()
                        );
                        fileData.data = updatedData;
                        storageSet({ 'uploadedFileData': fileData }).then(() => {
                            showStatus(`${typeName.charAt(0).toUpperCase() + typeName.slice(1)} silindi!`, 'success');
                            loadNoteHistory(asin);
                        }).catch(error => showStatus(storageErrorMessage('Silinemedi', error), 'error'));
                    }
                });
            } else {
                // Birleşik sistemden sil. Alarm kaydı silinirse sayfanın kurulu
                // alarmı yalnızca bu kayda aitse iptal edilir: aynı sayfada eski
                // bir alarm kaydını silmek güncel alarmı iptal etmemeli.
                deleteRecordFromUnifiedStorage(asin, recordId, recordIndex).then(async (removed) => {
                    if (recordType === 'alarm' && removed) {
                        await clearAlarmForRecord(asin, removed);
                    }
                    showStatus(`${typeName.charAt(0).toUpperCase() + typeName.slice(1)} silindi!`, 'success');
                    loadNoteHistory(asin);
                    if (recordType === 'alarm') {
                        loadActiveAlarms(asin);
                    }
                }).catch(error => showStatus(storageErrorMessage('Silinemedi', error), 'error'));
            }
        }
    }

    // Aktif alarmları yükle
    function loadActiveAlarms(asin) {
        const alarmKey = `alarm-${asin}`;
        chrome.storage.local.get([alarmKey], (result) => {
            alarmList.innerHTML = '';
            const alarmData = result[alarmKey];
            
            // Çalmış tek seferlik alarmlar yalnızca geçmişte görünür.
            if (alarmData && !alarmData.fired) {
                const alarmDate = new Date(alarmData.scheduledTime);
                const li = document.createElement('li');
                li.className = 'alarm-item';
                li.innerHTML = `
                    <div class="alarm-content">
                        <strong>${alarmDate.toLocaleString('tr-TR')}</strong>
                        <br>${escapeHTML(alarmData.note || 'Not yok')}
                        ${alarmData.repeat ? ' (Tekrarlanacak)' : ' (Tek seferlik)'}
                    </div>
                    <button class="delete-alarm-btn" data-asin="${escapeAttr(asin)}">❌</button>
                `;
                alarmList.appendChild(li);

                // Alarm silme butonu
                li.querySelector('.delete-alarm-btn').addEventListener('click', () => {
                    deleteAlarm(asin);
                });
            } else {
                alarmList.innerHTML = '<li>Bu ürün için aktif alarm bulunamadı.</li>';
            }
        });
    }

    // Alarm silme fonksiyonu
    function deleteAlarm(asin) {
        if (confirm('Bu alarmı iptal etmek istediğinizden emin misiniz?')) {
            chrome.alarms.clear(`product-reminder-${asin}`);
            const alarmKey = `alarm-${asin}`;
            storageRemove([alarmKey]).then(() => {
                showStatus('Alarm iptal edildi!', 'success');
                loadActiveAlarms(asin);
            }).catch(error => showStatus(storageErrorMessage('Alarm iptal edilemedi', error), 'error'));
        }
    }

    // Ekran görüntüsü alma fonksiyonu
    async function captureScreenshot() {
        try {
            const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
            const dataUrl = await chrome.tabs.captureVisibleTab(tabs[0].windowId, { format: 'png' });
            return dataUrl;
        } catch (error) {
            console.error('Ekran görüntüsü alınırken hata:', error);
            return null;
        }
    }

    // Standart CSV formatında indir (Kullanıcı, ASIN, Tarih, Not) - Duplicate elimination ile
    downloadNotesButton.addEventListener('click', async () => {
        const currentUserName = await getUserName();
        chrome.storage.local.get(null, (items) => {
            let csvContent = "Kullanıcı,ASIN,Tarih,Not\n";
            let hasData = false;
            
            // Duplicate elimination için Set kullan (ASIN + Not kombinasyonu)
            const uniqueRecords = new Set();
            const csvRows = [];

            // Birleşik kayıtları topla
            for (const key in items) {
                if (key.startsWith('records-')) {
                    const asin = key.substring(8); // 'records-' prefix'ini çıkar
                    const records = items[key];
                    
                    if (Array.isArray(records) && records.length > 0) {
                        hasData = true;
                        records.forEach(record => {
                            let content = record.content || '';
                            let date = '';
                            
                            // Notun tam metni dışa aktarılır. (2.9 öncesi "Fiyat: 25" gibi
                            // notları ":" işaretinden bölüp yalnızca "25" yazıyordu.)
                            const cleanNote = String(content);
                            
                            // Duplicate check için unique key oluştur
                            const uniqueKey = `${asin}|${record.id}|${cleanNote.trim()}`;
                            
                            if (!uniqueRecords.has(uniqueKey) && cleanNote.trim()) {
                                uniqueRecords.add(uniqueKey);
                                
                                // Tarih formatı
                                if (record.displayDate) {
                                    date = record.displayDate;
                                } else if (record.date) {
                                    date = new Date(record.date).toLocaleString('tr-TR');
                                } else if (record.scheduledTime) {
                                    date = new Date(record.scheduledTime).toLocaleString('tr-TR');
                                }
                                
                                csvRows.push({
                                    user: currentUserName,
                                    asin: asin,
                                    date: date,
                                    note: cleanNote,
                                    timestamp: new Date(record.date || record.scheduledTime || Date.now())
                                });
                            }
                        });
                    }
                }
            }

            // Geriye uyumluluk için eski formattaki notları da ekle
            for (const key in items) {
                if (key.startsWith('note-')) {
                    const asin = key.substring(5);
                    const notes = items[key];
                    if (Array.isArray(notes)) {
                        const validNotes = notes.filter(note => 
                            note && note.not && note.not.trim() !== '' && note.tarih && asin && asin.trim() !== ''
                        );
                        
                        if (validNotes.length > 0) {
                            hasData = true;
                            validNotes.forEach(note => {
                                // Duplicate check için unique key oluştur
                                const uniqueKey = `${asin}|${note.not.trim()}`;
                                
                                if (!uniqueRecords.has(uniqueKey)) {
                                    uniqueRecords.add(uniqueKey);
                                    
                                    csvRows.push({
                                        user: currentUserName,
                                        asin: asin,
                                        date: note.tarih,
                                        note: note.not,
                                        timestamp: new Date(note.tarih)
                                    });
                                }
                            });
                        }
                    }
                }
            }

            // csvRows'ları tarihe göre sırala ve CSV content oluştur
            if (csvRows.length === 0) {
                showStatus("İndirilecek veri bulunamadı.", 'error');
                return;
            }
            
            hasData = true;
            
            // Tarihe göre sırala (en yeni önce)
            csvRows.sort((a, b) => b.timestamp - a.timestamp);
            
            // CSV content oluştur
            csvRows.forEach(row => {
                const csvRow = [
                    csvSafeCell(row.user),
                    csvSafeCell(row.asin),
                    csvSafeCell(row.date),
                    csvSafeCell(row.note)
                ].join(',');
                csvContent += csvRow + "\n";
            });

            const blob = new Blob([`\uFEFF${csvContent}`], { type: 'text/csv;charset=utf-8;' });
            const url = URL.createObjectURL(blob);
            const filename = 'notlarim.csv';
            chrome.downloads.download({
                url: url,
                filename: filename
            });
        });
    });

    // Alarm geçmişi sekmesi olayları
    if (activeAlarmsTab) {
        activeAlarmsTab.addEventListener('click', () => showAlarmTab('active'));
    }
    if (pastAlarmsTab) {
        pastAlarmsTab.addEventListener('click', () => showAlarmTab('past'));
    }
    if (clearPastAlarmsBtn) {
        clearPastAlarmsBtn.addEventListener('click', clearPastAlarms);
    }

    // Sayfa yüklendiğinde alarm geçmişini yükle
    loadAlarmHistory();

    // HTML'i güvenli hale getirme fonksiyonu
    function escapeHTML(str) {
        const p = document.createElement('p');
        p.appendChild(document.createTextNode(str));
        return p.innerHTML;
    }
});

// Bu fonksiyon, URL ve title'dan sayfa bilgilerini alır.
// Sayfa anahtarı page-key.js içindeki UND_getPageKey ile hesaplanır:
// Amazon/Keepa ürün sayfalarında ASIN, diğer sayfalarda "url:" + origin + yol.
function getPageInfoFromUrl(url, title) {
    let hostname = '';
    try {
        hostname = new URL(url).hostname;
    } catch (e) {
        hostname = '';
    }
    const identifier = UND_getPageKey(url);
    let type = 'url-based';
    let siteName = hostname;
    if (identifier && !identifier.startsWith('url:')) {
        if (hostname.includes('keepa.com')) {
            type = 'keepa';
            siteName = 'Keepa';
        } else {
            type = 'amazon';
            siteName = 'Amazon';
        }
    }
    
    // Sayfa başlığını kullan
    let pageTitle = title;
    
    // Başlığı temizle (fazla boşluklar, özel karakterler vb.)
    if (pageTitle) {
        pageTitle = pageTitle.replace(/\s+/g, ' ').trim();
        // Çok uzunsa kısalt
        if (pageTitle.length > 100) {
            pageTitle = pageTitle.substring(0, 97) + '...';
        }
    }
    
    return {
        identifier: identifier,
        title: pageTitle || url,
        site: siteName,
        type: type,
        url: url
    };
}

// Alarm geçmişi fonksiyonları
function showAlarmTab(tabType) {
    // Sekme butonlarını güncelle
    if (activeAlarmsTab && pastAlarmsTab) {
        activeAlarmsTab.classList.toggle('active', tabType === 'active');
        pastAlarmsTab.classList.toggle('active', tabType === 'past');
    }
    
    // İçerik alanlarını güncelle
    if (activeAlarmsContent && pastAlarmsContent) {
        activeAlarmsContent.style.display = tabType === 'active' ? 'block' : 'none';
        pastAlarmsContent.style.display = tabType === 'past' ? 'block' : 'none';
    }
    
    // İlgili alarmları yükle
    loadAlarmHistory();
}

function loadAlarmHistory() {
    // Tüm alarmları al
    chrome.storage.local.get(null, (items) => {
        const now = new Date().getTime();
        const activeAlarms = [];
        const pastAlarms = [];
        
        // Aktif alarmları chrome.alarms API'den al
        chrome.alarms.getAll((alarms) => {
            const alarmIds = alarms.map(alarm => alarm.name.replace('product-reminder-', ''));
            
            // Storage'dan alarm verilerini topla
            for (const key in items) {
                if (key.startsWith('alarm-')) {
                    const alarmId = key.replace('alarm-', '');
                    const alarmData = items[key];
                    
                    if (alarmData && alarmData.scheduledTime) {
                        if (!alarmData.fired && alarmIds.includes(alarmId) && alarmData.scheduledTime > now) {
                            // Aktif alarm
                            activeAlarms.push({ id: alarmId, ...alarmData });
                        } else {
                            // Geçmiş alarm
                            pastAlarms.push({ id: alarmId, ...alarmData });
                        }
                    }
                }
            }
            
            // Alarmları tarihe göre sırala
            activeAlarms.sort((a, b) => a.scheduledTime - b.scheduledTime);
            pastAlarms.sort((a, b) => b.scheduledTime - a.scheduledTime);
            
            // Listeleri güncelle
            updateAlarmList(globalActiveAlarmsList, activeAlarms, 'active');
            updateAlarmList(pastAlarmsList, pastAlarms, 'past');
        });
    });
}

function updateAlarmList(container, alarms, type) {
    if (!container) return;
    
    container.innerHTML = '';
    
    if (alarms.length === 0) {
        const emptyMsg = document.createElement('div');
        emptyMsg.className = 'alarm-empty';
        emptyMsg.textContent = type === 'active' ? 'Aktif alarm bulunmuyor' : 'Geçmiş alarm bulunmuyor';
        container.appendChild(emptyMsg);
        return;
    }
    
    alarms.forEach(alarm => {
        const alarmItem = document.createElement('div');
        alarmItem.className = 'alarm-history-item';
        
        const date = new Date(alarm.scheduledTime);
        const formattedDate = date.toLocaleDateString('tr-TR');
        const formattedTime = date.toLocaleTimeString('tr-TR', { 
            hour: '2-digit', 
            minute: '2-digit' 
        });
        
        const title = (alarm.productTitle || `ASIN: ${alarm.asin}`) + (alarm.fired ? ' (çaldı)' : '');
        const truncatedTitle = title.length > 50 ? title.substring(0, 47) + '...' : title;
        
        alarmItem.innerHTML = `
            <div class="alarm-info">
                <div class="alarm-title">${escapeHtml(truncatedTitle)}</div>
                <div class="alarm-meta">
                    <span class="alarm-time">${formattedDate} ${formattedTime}</span>
                    ${alarm.note ? `<span class="alarm-note-preview">${escapeHtml(alarm.note.substring(0, 30))}${alarm.note.length > 30 ? '...' : ''}</span>` : ''}
                </div>
            </div>
            <div class="alarm-actions">
                ${type === 'active' ? `<button class="delete-alarm-btn" data-alarm-id="${escapeAttr(alarm.id)}">🗑️</button>` : ''}
            </div>
        `;
        
        // Tıklama olayı - alarm detayını göster
        alarmItem.addEventListener('click', (e) => {
            if (!e.target.classList.contains('delete-alarm-btn')) {
                showAlarmDetails(alarm);
            }
        });
        
        // Silme butonu olayı (sadece aktif alarmlar için)
        if (type === 'active') {
            const deleteBtn = alarmItem.querySelector('.delete-alarm-btn');
            if (deleteBtn) {
                deleteBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    deleteAlarmFromHistory(alarm.id);
                });
            }
        }
        
        container.appendChild(alarmItem);
    });
}

function showAlarmDetails(alarm) {
    // Mevcut alarm detay gösterme fonksiyonunu kullan
    const alarmData = {
        asin: alarm.asin,
        productTitle: alarm.productTitle,
        scheduledTime: alarm.scheduledTime,
        note: alarm.note,
        screenshot: alarm.screenshot,
        repeat: alarm.repeat
    };
    
    // Doğrudan yeni popup açalım (content script gerektirmez)
    openAlarmDetailsPopup(alarmData);
}

function openAlarmDetailsPopup(alarmData) {
    // Alarm detayları için popup URL'si oluştur
    const popupUrl = chrome.runtime.getURL('alarm-details.html');
    
    // Alarm verilerini geçici olarak storage'a kaydet
    chrome.storage.local.set({
        'temp-alarm-details': alarmData
    }, () => {
        if (chrome.runtime.lastError) {
            console.error('Storage error:', chrome.runtime.lastError);
            showStatus('Alarm detayları kaydedilemedi!', 'error');
            return;
        }
        
        // Yeni popup penceresi aç
        try {
            chrome.windows.create({
                url: popupUrl,
                type: 'popup',
                width: 500,
                height: 600,
                focused: true
            }, (window) => {
                if (chrome.runtime.lastError) {
                    console.error('Window creation error:', chrome.runtime.lastError);
                    showStatus('Alarm detay penceresi açılamadı!', 'error');
                }
            });
        } catch (error) {
            console.error('Error opening alarm details:', error);
            showStatus('Alarm detayları gösterilemiyor!', 'error');
        }
    });
}

function deleteAlarmFromHistory(alarmId) {
    if (confirm('Bu alarmı silmek istediğinizden emin misiniz?')) {
        // Chrome alarm'ını sil (doğru alarm adı formatını kullan)
        chrome.alarms.clear(`product-reminder-${alarmId}`);
        
        // Storage'dan sil
        storageRemove(`alarm-${alarmId}`).then(() => {
            // Listeyi yenile
            loadAlarmHistory();
            showStatus('Alarm başarıyla silindi!', 'success');
        }).catch(error => showStatus(storageErrorMessage('Alarm silinemedi', error), 'error'));
    }
}

function clearPastAlarms() {
    if (confirm('Tüm geçmiş alarmları silmek istediğinizden emin misiniz?')) {
        chrome.storage.local.get(null, (items) => {
            const now = new Date().getTime();
            const keysToRemove = [];
            
            // Geçmiş alarm anahtarlarını bul
            for (const key in items) {
                if (key.startsWith('alarm-')) {
                    const alarmData = items[key];
                    if (alarmData && alarmData.scheduledTime && alarmData.scheduledTime <= now) {
                        keysToRemove.push(key);
                    }
                }
            }
            
            if (keysToRemove.length === 0) {
                showStatus('Silinecek geçmiş alarm bulunamadı!', 'error');
                return;
            }
            
            // Geçmiş alarmları sil
            storageRemove(keysToRemove).then(() => {
                loadAlarmHistory();
                showStatus(`${keysToRemove.length} geçmiş alarm silindi!`, 'success');
            }).catch(error => showStatus(storageErrorMessage('Alarmlar silinemedi', error), 'error'));
        });
    }
}

// Attribute values: escape quotes too (textContent->innerHTML does not).
function escapeAttr(value) {
    return String(value == null ? '' : value)
        .replace(/&/g, '&amp;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
}

function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

// Dosya yükleme işlevselliği
let uploadedFileData = null;
let fileColumns = [];

document.addEventListener('DOMContentLoaded', function() {
    const fileInput = document.getElementById('fileInput');
    const fileInfo = document.getElementById('file-info');
    const asinColumnSelect = document.getElementById('asinColumn');
    const displayColumnsDiv = document.getElementById('displayColumns');
    const processFileButton = document.getElementById('processFileButton');
    const fileStatus = document.getElementById('file-status');

    if (fileInput) {
        fileInput.addEventListener('change', handleFileUpload);
    }
    
    if (processFileButton) {
        processFileButton.addEventListener('click', processFile);
    }
});

function handleFileUpload(event) {
    const file = event.target.files[0];
    if (!file) return;

    const fileStatus = document.getElementById('file-status');
    const fileInfo = document.getElementById('file-info');
    
    fileStatus.textContent = 'Dosya okunuyor...';
    fileStatus.className = 'info';

    if (file.name.endsWith('.csv')) {
        // CSV dosyası için Papa Parse kullan
        Papa.parse(file, {
            header: true,
            skipEmptyLines: true,
            complete: function(results) {
                if (results.errors.length > 0) {
                    fileStatus.textContent = 'CSV dosyası okunurken hata oluştu!';
                    fileStatus.className = 'error';
                    return;
                }
                
                uploadedFileData = results.data;
                fileColumns = results.meta.fields || [];
                
                // ASIN sütununu otomatik tespit et
                let asinColumn = null;
                const possibleAsinColumns = ['ASIN', 'asin', 'Asin', 'ASIN Sütunu', 'Product ID', 'ProductID'];
                
                for (const column of possibleAsinColumns) {
                    if (fileColumns.includes(column)) {
                        asinColumn = column;
                        break;
                    }
                }
                
                if (!asinColumn) {
                    // İlk sütunu ASIN olarak kabul et
                    asinColumn = fileColumns[0];
                }
                
                if (asinColumn) {
                    fileStatus.textContent = `${uploadedFileData.length} satır okundu. ASIN sütunu tespit edildi: ${asinColumn}. İşleniyor...`;
                    fileStatus.className = 'info';
                    
                    // Otomatik işleme başlat
                    setTimeout(() => {
                        autoProcessFile(asinColumn);
                    }, 500);
                } else {
                    fileStatus.textContent = 'ASIN sütunu tespit edilemedi!';
                    fileStatus.className = 'error';
                }
            },
            error: function(error) {
                fileStatus.textContent = 'CSV dosyası okunurken hata oluştu: ' + error.message;
                fileStatus.className = 'error';
            }
        });
    } else if (file.name.endsWith('.xlsx') || file.name.endsWith('.xls')) {
        // Excel dosyası için SheetJS kullan
        const reader = new FileReader();
        reader.onload = function(e) {
            try {
                const data = new Uint8Array(e.target.result);
                const workbook = XLSX.read(data, { type: 'array' });
                
                // İlk sayfayı al
                const firstSheetName = workbook.SheetNames[0];
                const worksheet = workbook.Sheets[firstSheetName];
                
                // JSON'a çevir
                const jsonData = XLSX.utils.sheet_to_json(worksheet);
                
                if (jsonData.length === 0) {
                    fileStatus.textContent = 'Excel dosyası boş!';
                    fileStatus.className = 'error';
                    return;
                }
                
                uploadedFileData = jsonData;
                fileColumns = Object.keys(jsonData[0] || {});
                
                // ASIN sütununu otomatik tespit et
                let asinColumn = null;
                const possibleAsinColumns = ['ASIN', 'asin', 'Asin', 'ASIN Sütunu', 'Product ID', 'ProductID'];
                
                for (const column of possibleAsinColumns) {
                    if (fileColumns.includes(column)) {
                        asinColumn = column;
                        break;
                    }
                }
                
                if (!asinColumn) {
                    // İlk sütunu ASIN olarak kabul et
                    asinColumn = fileColumns[0];
                }
                
                if (asinColumn) {
                    fileStatus.textContent = `${uploadedFileData.length} satır okundu. ASIN sütunu tespit edildi: ${asinColumn}. İşleniyor...`;
                    fileStatus.className = 'info';
                    
                    // Otomatik işleme başlat
                    setTimeout(() => {
                        autoProcessFile(asinColumn);
                    }, 500);
                } else {
                    fileStatus.textContent = 'ASIN sütunu tespit edilemedi!';
                    fileStatus.className = 'error';
                }
                
            } catch (error) {
                fileStatus.textContent = 'Excel dosyası okunurken hata oluştu: ' + error.message;
                fileStatus.className = 'error';
            }
        };
        reader.readAsArrayBuffer(file);
    } else {
        fileStatus.textContent = 'Desteklenen dosya formatları: .csv, .xlsx, .xls';
        fileStatus.className = 'error';
    }
}

function setupColumnSelection() {
    const asinColumnSelect = document.getElementById('asinColumn');
    const displayColumnsDiv = document.getElementById('displayColumns');
    
    // ASIN sütunu seçimi
    asinColumnSelect.innerHTML = '<option value="">Seçiniz...</option>';
    fileColumns.forEach(column => {
        const option = document.createElement('option');
        option.value = column;
        option.textContent = column;
        asinColumnSelect.appendChild(option);
    });
    
    // Standart CSV format bilgisi
    displayColumnsDiv.innerHTML = `
        <div style="background-color: #e8f4fd; padding: 15px; border-radius: 8px; border: 2px solid #007bff;">
            <h4 style="margin: 0 0 10px 0; color: #007bff;">📋 Standart CSV Formatı</h4>
            <p style="margin: 0; color: #333; line-height: 1.5;">
                Tüm veriler standart 4 sütunlu CSV formatında işlenecek:
            </p>
            <ul style="margin: 10px 0 0 20px; color: #666;">
                <li><strong>Kullanıcı</strong> - İsminiz</li>
                <li><strong>ASIN</strong> - Seçtiğiniz sütun</li>
                <li><strong>Tarih</strong> - İşlem tarihi</li>
                <li><strong>Not</strong> - Diğer sütun verileri birleştirilecek</li>
            </ul>
            <p style="margin: 10px 0 0 0; font-size: 14px; color: #666; font-style: italic;">
                Bu format hem upload hem download için aynı olacak.
            </p>
        </div>
    `;
}

// Dosya satırlarını kayıtlara çevir ve kaydet.
// Aynı ASIN'den birden fazla satır varsa hepsi saklanır (aynı ürüne eklenir).
// 2.8'de satırlar paralel get/set ile yazılıyordu: aynı ASIN'li satırlardan
// yalnızca biri kalıyor ama mesaj hepsini sayıyordu.
//
// Eklentinin kendi dışa aktarma dosyası (Kullanıcı, ASIN, Tarih, Not) geri
// yüklenirken "Not" sütunu not metni olarak AYNEN geri yüklenir.
// Sayımlar yalnızca gerçekten kaydedilen satırları içerir.
const EXPORT_HEADERS = ['Kullanıcı', 'ASIN', 'Tarih', 'Not'];

function normalizeHeader(name) {
    return String(name == null ? '' : name).replace(/^\uFEFF/, '').trim();
}

function isOwnExportFormat(rows) {
    if (!rows.length) return false;
    const headers = Object.keys(rows[0]).map(normalizeHeader);
    return EXPORT_HEADERS.every(h => headers.includes(h)) && headers.length === EXPORT_HEADERS.length;
}

async function importFileRows(rows, asinColumn) {
    // BOM / boşluk içeren başlıkları normalize et.
    rows = rows.map(row => {
        const out = {};
        for (const key in row) out[normalizeHeader(key)] = row[key];
        return out;
    });
    asinColumn = normalizeHeader(asinColumn);
    const ownExport = isOwnExportFormat(rows);
    if (ownExport) asinColumn = 'ASIN';
    const validRows = rows.filter(row => {
        const asinValue = row[asinColumn];
        return asinValue !== undefined && asinValue !== null && stripCsvGuard(asinValue, ownExport).trim();
    });
    const groups = new Map();
    const baseId = Date.now();
    validRows.forEach((row, index) => {
        const asin = UND_normalizeAsin(stripCsvGuard(row[asinColumn], ownExport));
        const now = new Date();
        let record;
        if (ownExport) {
            const dateText = stripCsvGuard(row['Tarih'], true);
            record = {
                type: 'note',
                content: stripCsvGuard(row['Not'], true),
                date: now.toISOString(),
                displayDate: dateText || now.toLocaleString('tr-TR', { dateStyle: 'short', timeStyle: 'medium' }),
                id: baseId + index,
                importedFrom: 'csv-export'
            };
        } else {
            let noteContent = '';
            for (const key in row) {
                if (key !== asinColumn && row[key] !== undefined && row[key] !== null && row[key].toString().trim()) {
                    noteContent += `${key}: ${row[key]} | `;
                }
            }
            noteContent = noteContent.replace(/ \| $/, '');
            record = {
                type: 'file',
                content: noteContent || 'Dosya verisi',
                date: now.toISOString(),
                displayDate: now.toLocaleString('tr-TR', { dateStyle: 'short', timeStyle: 'medium' }),
                id: baseId + index,
                asin: asin
            };
        }
        if (!record.content) return;
        if (!groups.has(asin)) groups.set(asin, []);
        groups.get(asin).push(record);
    });
    // Her anahtar için tek okuma/yazma, sırayla. Yazılamayan ürünler sayılmaz.
    let savedRows = 0, savedProducts = 0, failedRows = 0;
    let lastError = null;
    for (const [asin, records] of groups) {
        try {
            await addRecordsToUnifiedStorage(asin, records);
            savedRows += records.length;
            savedProducts++;
        } catch (error) {
            console.error('İçe aktarma: kaydedilemedi', asin, error);
            failedRows += records.length;
            lastError = error;
        }
    }
    return {
        rows: savedRows,
        products: savedProducts,
        skipped: rows.length - validRows.length,
        failed: failedRows,
        error: lastError
    };
}

function importResultMessage(result) {
    let msg = `${result.rows} satır kaydedildi (${result.products} farklı ürün/sayfa).`;
    if (result.skipped > 0) {
        msg += ` ${result.skipped} satır ASIN boş olduğu için atlandı.`;
    }
    if (result.failed > 0) {
        msg += ' ' + storageErrorMessage(`${result.failed} satır KAYDEDİLEMEDİ`, result.error);
    }
    return msg;
}

function resetFileForm() {
    const input = document.getElementById('fileInput');
    if (input) input.value = '';
    const info = document.getElementById('file-info');
    if (info) info.style.display = 'none';
    uploadedFileData = null;
    fileColumns = [];
}

// Otomatik dosya işleme fonksiyonu
async function autoProcessFile(asinColumn) {
    const fileStatus = document.getElementById('file-status');
    
    if (!asinColumn) {
        fileStatus.textContent = 'ASIN sütunu tespit edilemedi!';
        fileStatus.className = 'error';
        return;
    }
    
    fileStatus.textContent = 'Dosya verileri işleniyor...';
    fileStatus.className = 'info';
    
    try {
        const result = await importFileRows(uploadedFileData || [], asinColumn);
        if (result.failed > 0) {
            fileStatus.textContent = '❌ ' + importResultMessage(result);
            fileStatus.className = 'error';
            resetFileForm();
            return;
        }
        if (result.rows === 0) {
            fileStatus.textContent = 'Dosyada geçerli ASIN bulunamadı!';
            fileStatus.className = 'error';
            resetFileForm();
            return;
        }
        fileStatus.textContent = '✅ Dosya işlendi! ' + importResultMessage(result);
        fileStatus.className = 'success';
        resetFileForm();
    } catch (error) {
        console.error('Otomatik dosya işleme hatası:', error);
        fileStatus.textContent = 'Dosya işlenirken hata oluştu: ' + error.message;
        fileStatus.className = 'error';
        resetFileForm();
    }
}

// Elle sütun seçimiyle işleme (popup.html'de şu an seçim arayüzü yok; dosya
// otomatik işlenir. Fonksiyon, arayüz geri eklenirse diye korunuyor.)
async function processFile() {
    const select = document.getElementById('asinColumn');
    const asinColumn = select ? select.value : '';
    const fileStatus = document.getElementById('file-status');
    if (!asinColumn) {
        fileStatus.textContent = 'Lütfen ASIN sütununu seçin!';
        fileStatus.className = 'error';
        return;
    }
    await autoProcessFile(asinColumn);
}

// Yüklenen dosya verilerini alarm gösteriminde kullanma
function getUploadedDataForAsin(asin) {
    return new Promise((resolve) => {
        chrome.storage.local.get(['uploadedFileData'], (result) => {
            const fileData = result.uploadedFileData;
            if (!fileData || !fileData.data) {
                resolve(null);
                return;
            }
            
            // ASIN'e göre veriyi bul
            const matchingRow = fileData.data.find(row => 
                row[fileData.asinColumn] && row[fileData.asinColumn].toString().trim() === asin.trim()
            );
            
            if (matchingRow) {
                const displayData = {};
                fileData.displayColumns.forEach(column => {
                    if (matchingRow[column] !== undefined && matchingRow[column] !== null) {
                        displayData[column] = matchingRow[column];
                    }
                });
                resolve(displayData);
            } else {
                resolve(null);
            }
        });
    });
}

// Global elementler
let userNameInput, saveUserNameButton, currentUserDisplay, userDisplaySpan;

// Kullanıcı adı fonksiyonları
function loadUserName() {
    // Elementleri yeniden bul
    userNameInput = document.getElementById('userNameInput');
    saveUserNameButton = document.getElementById('saveUserNameButton');
    currentUserDisplay = document.getElementById('current-user');
    userDisplaySpan = document.getElementById('user-display');
    
    if (!userDisplaySpan || !currentUserDisplay || !saveUserNameButton || !userNameInput) {
        console.error('loadUserName: Gerekli elementler bulunamadı');
        return;
    }
    
    chrome.storage.local.get(['userName'], (result) => {
        const userName = result.userName;
        if (userName && userName.trim()) {
            // Kullanıcı adı var - göster
            userDisplaySpan.textContent = userName;
            currentUserDisplay.style.display = 'block';
            
            // Input kutusunu gizle
            const userInputGroup = document.querySelector('.user-input-group');
            if (userInputGroup) {
                userInputGroup.style.display = 'none';
            }
            
            saveUserNameButton.textContent = 'Değiştir';
            saveUserNameButton.style.display = 'inline-block';
        } else {
            // Kullanıcı adı yok - input göster
            currentUserDisplay.style.display = 'none';
            
            const userInputGroup = document.querySelector('.user-input-group');
            if (userInputGroup) {
                userInputGroup.style.display = 'flex';
            }
            
            userNameInput.style.display = 'inline-block';
            saveUserNameButton.textContent = 'Kaydet';
        }
    });
}

function saveUserName() {
    // Elementleri yeniden bul
    userNameInput = document.getElementById('userNameInput');
    
    if (!userNameInput) {
        console.error('saveUserName: userNameInput bulunamadı');
        return;
    }
    
    const userName = userNameInput.value.trim();
    if (!userName) {
        showStatus('Lütfen isminizi giriniz!', 'error');
        return;
    }
    
    storageSet({ userName: userName }).then(() => {
        showStatus('İsminiz kaydedildi!', 'success');
        loadUserName();
        // Input'u temizleme, loadUserName() zaten gizleyecek
    }).catch(error => showStatus(storageErrorMessage('İsim kaydedilemedi', error), 'error'));
}

function getUserName() {
    return new Promise((resolve) => {
        chrome.storage.local.get(['userName'], (result) => {
            resolve(result.userName || 'Bilinmeyen Kullanıcı');
        });
    });
}

// chrome.storage yazma/silme: hata olursa (ör. depolama kotası doldu) Promise
// reddedilir; çağıran yer başarı yerine hata mesajı gösterir.
function storageSet(items) {
    return new Promise((resolve, reject) => {
        let result;
        try {
            result = chrome.storage.local.set(items);
        } catch (error) {
            reject(error);
            return;
        }
        if (result && typeof result.then === 'function') {
            result.then(() => {
                if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message));
                else resolve();
            }, reject);
        } else {
            resolve();
        }
    });
}

function storageRemove(keys) {
    return Promise.resolve().then(() => chrome.storage.local.remove(keys));
}

function storageErrorMessage(prefix, error) {
    const detail = error && error.message ? error.message : String(error || '');
    if (/quota/i.test(detail)) {
        return `${prefix}: tarayıcı depolama alanı dolu. Bazı eski kayıtları silip tekrar deneyin.`;
    }
    return `${prefix}: ${detail || 'bilinmeyen hata'}`;
}

// Global utility fonksiyonlar - Scope sorunu çözümü
function addRecordToUnifiedStorage(asin, record) {
    return addRecordsToUnifiedStorage(asin, [record]);
}

function getUnifiedRecords(asin) {
    return new Promise((resolve) => {
        const recordKey = `records-${asin}`;
        chrome.storage.local.get([recordKey], (result) => {
            resolve(Array.isArray(result[recordKey]) ? result[recordKey] : []);
        });
    });
}

// Yalnızca TEK kaydı siler (eski verilerde aynı id'li birden fazla kayıt
// olabilir; hepsi silinmemeli). Silinen kaydı döndürür.
async function deleteRecordFromUnifiedStorage(asin, recordId, preferIndex) {
    const recordKey = `records-${asin}`;
    const records = await getUnifiedRecords(asin);
    const result = UND_removeOneRecord(records, recordId, preferIndex);
    if (!result.removed) return null;
    await storageSet({ [recordKey]: result.records });
    return result.removed;
}

// Sayfanın kurulu alarmını yalnızca silinen kayda aitse iptal et.
async function clearAlarmForRecord(asin, record) {
    const alarmKey = `alarm-${asin}`;
    const res = await chrome.storage.local.get([alarmKey]);
    if (!UND_alarmBelongsToRecord(res[alarmKey], record)) return false;
    await chrome.alarms.clear(`product-reminder-${asin}`);
    await storageRemove([alarmKey]);
    return true;
}


// Durum mesajı gösterme fonksiyonu (global: DOMContentLoaded dışındaki
// fonksiyonlar da kullanıyor; 2.8'de yalnızca closure içindeydi -> ReferenceError).
function showStatus(message, type) {
    // Not bölümü gizliyse (ör. chrome:// sayfası) dosya durum alanını kullan.
    const noteSection = document.getElementById('note-section');
    let target = document.getElementById('status-message');
    if (!target || (noteSection && noteSection.style.display === 'none')) {
        target = document.getElementById('file-status') || target;
    }
    if (!target) {
        console.log(`Status: ${message} (${type})`);
        return;
    }
    target.textContent = message;
    target.className = type;
    clearTimeout(showStatus._timer);
    showStatus._timer = setTimeout(() => {
        target.textContent = '';
        target.className = '';
    }, 3000);
}

// CSV/Excel formül enjeksiyonunu engelle: = + - @ TAB CR ile başlayan
// hücrelerin başına tek tırnak ekle (OWASP önerisi). Zaten tek tırnakla
// başlayan hücreye de bir koruma tırnağı eklenir; böylece içe aktarmada baştaki
// TEK tırnağı her zaman silmek metni birebir geri verir ("'=ABC" -> "''=ABC"
// -> "'=ABC"). Önceden "'=ABC" değişmeden yazılıp "=ABC" olarak dönüyordu.
function csvSafeCell(value) {
    let text = value === undefined || value === null ? '' : String(value);
    if (/^[=+\-@\t\r']/.test(text)) {
        text = "'" + text;
    }
    return '"' + text.replace(/"/g, '""') + '"';
}

// İçe aktarmada, dışa aktarırken eklenen koruma tırnağını geri al: yalnızca
// eklentinin kendi dışa aktarma dosyasında (Kullanıcı, ASIN, Tarih, Not) ve
// baştaki tam olarak BİR tırnak. Başka dosyalardaki hücreler aynen alınır.
function stripCsvGuard(value, ownExport) {
    const text = value === undefined || value === null ? '' : String(value);
    return ownExport && text.startsWith("'") ? text.slice(1) : text;
}

// Birden fazla kaydı aynı anahtara tek okuma/yazma ile ekle (yarış koşulu yok).
// En yenisi başta. Yazma başarısız olursa Promise reddedilir.
async function addRecordsToUnifiedStorage(asin, newRecords) {
    const recordKey = `records-${asin}`;
    const records = await getUnifiedRecords(asin);
    const merged = newRecords.slice().reverse().concat(records);
    await storageSet({ [recordKey]: merged });
}

// Eski sürümden taşınan ("records-legacy") kayıtları listele.
function loadLegacyRecords() {
    const section = document.getElementById('legacy-section');
    const list = document.getElementById('legacyList');
    if (!section || !list) return;
    const recordKey = 'records-' + UND_LEGACY_KEY;
    chrome.storage.local.get([recordKey], (result) => {
        const records = Array.isArray(result[recordKey]) ? result[recordKey] : [];
        list.replaceChildren();
        if (records.length === 0) {
            section.style.display = 'none';
            return;
        }
        section.style.display = 'block';
        records.forEach((record, index) => {
            const li = document.createElement('li');
            li.className = 'note-item';
            const text = document.createElement('div');
            text.className = 'note-content';
            const icon = record.type === 'alarm' ? '🔔' : (record.type === 'file' ? '📋' : '📝');
            const when = record.displayDate || (record.date ? new Date(record.date).toLocaleString('tr-TR') : '');
            text.textContent = `${icon} ${when}: ${record.content || record.note || ''}`;
            const del = document.createElement('button');
            del.className = 'delete-note-btn';
            del.textContent = '🗑️';
            del.addEventListener('click', () => {
                if (!confirm('Bu kaydı silmek istediğinizden emin misiniz?')) return;
                chrome.storage.local.get([recordKey], (res) => {
                    // Yalnızca tıklanan kaydı sil (aynı id'li başka kayıtlar kalır).
                    const left = UND_removeOneRecord(res[recordKey] || [], record.id, index).records;
                    storageSet({ [recordKey]: left }).then(() => {
                        showStatus('Kayıt silindi!', 'success');
                        loadLegacyRecords();
                    }).catch(error => showStatus(storageErrorMessage('Kayıt silinemedi', error), 'error'));
                });
            });
            li.append(text, del);
            list.appendChild(li);
        });
    });
}

document.addEventListener('DOMContentLoaded', loadLegacyRecords);

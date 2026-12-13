// content.js - Fixed Version

// URL cache sistemi
let urlCache = {
    lastUrl: '',
    lastIdentifier: '',
    cacheTime: 0
};

function getPageIdentifier() {
    const url = window.location.href;
    const now = Date.now();
    
    // Cache kontrolü (1 saniye geçerli) - ultra responsive
    if (urlCache.lastUrl === url && (now - urlCache.cacheTime) < 1000) {
        return urlCache.lastIdentifier;
    }
    
    // Amazon ASIN patterns - öncelikli
    const asinPatterns = [
        /\/dp\/([A-Z0-9]{10})/i,
        /\/gp\/product\/([A-Z0-9]{10})/i,
        /\/ASIN\/([A-Z0-9]{10})/i,
        /[?&]asin=([A-Z0-9]{10})/i,
        /#!product\/\d+-([A-Z0-9]{10})/i,
        /product\/\d+-([A-Z0-9]{10})/i,
        /\/B[A-Z0-9]{9}/i // Direkt B ile başlayan ASIN
    ];
    
    let identifier = null;
    
    // ASIN arama
    for (const pattern of asinPatterns) {
        const match = url.match(pattern);
        if (match && match[1] && match[1].length === 10) {
            const asin = match[1].toUpperCase();
            if (/^[A-Z][A-Z0-9]{9}$/.test(asin)) {
                identifier = asin;
                break;
            }
        }
    }
    
    // ASIN bulunamadıysa URL hash kullan
    if (!identifier) {
        const cleanUrl = url.split('?')[0].split('#')[0];
        identifier = btoa(cleanUrl).replace(/[^a-zA-Z0-9]/g, '').substring(0, 10);
    }
    
    // Cache güncelle
    urlCache = {
        lastUrl: url,
        lastIdentifier: identifier,
        cacheTime: now
    };
    
    return identifier;
}

async function loadUnifiedRecordsForPage(asin) {
    if (!asin) return null;
    const recordKey = 'records-' + asin;
    try {
        const result = await chrome.storage.local.get([recordKey]);
        const records = result[recordKey];
        if (Array.isArray(records) && records.length > 0) {
            return records;
        }
        return null;
    } catch (error) {
        console.error('Record loading error:', error);
        return null;
    }
}

function runImmediately() {
    // Güçlendirilmiş extension context kontrolü
    try {
        if (!chrome || !chrome.storage || !chrome.runtime || !chrome.runtime.id) {
            console.warn('Chrome extension context is not available or invalidated');
            return;
        }
        
        // Runtime connection test
        chrome.runtime.sendMessage({test: true}, function(response) {
            if (chrome.runtime.lastError) {
                console.warn('Extension context is invalidated, reloading...');
                return;
            }
        });
        
    } catch (error) {
        console.warn('Extension context check failed:', error);
        return;
    }
    
    const asin = getPageIdentifier();
    if (asin) {
        
        // Check if data is preloaded (instant access)
        const preloadedData = preloadedModalData.get(asin);
        if (preloadedData && (Date.now() - preloadedData.timestamp) < 10000) { // 10 second cache
            console.log('Using preloaded data for instant modal:', asin);
            
            const { unifiedRecords, legacyNotes, alarmData, uploadedData, fileData } = preloadedData;
            
            // Instant data availability check
            const hasAnyData = (unifiedRecords && unifiedRecords.length > 0) ||
                              (legacyNotes && legacyNotes.length > 0) ||
                              alarmData ||
                              uploadedData;
            
            if (hasAnyData) {
                const existingModal = document.querySelector('.extension-modal-overlay');
                if (!existingModal) {
                    console.log('Instant modal display with preloaded data');
                    showModal(unifiedRecords, legacyNotes, alarmData, uploadedData, fileData);
                }
            }
            return;
        }
        
        // Fallback to normal loading if no preloaded data
        const dataKeys = [`records-${asin}`, `note-${asin}`, `alarm-${asin}`, 'uploadedFileData'];
        
        Promise.all([
            loadUnifiedRecordsForPage(asin),
            chrome.storage.local.get(dataKeys.slice(1)) // Batch get remaining keys
        ]).then(([unifiedRecords, batchResult]) => {
            const noteResult = { [`note-${asin}`]: batchResult[`note-${asin}`] };
            const alarmResult = { [`alarm-${asin}`]: batchResult[`alarm-${asin}`] };
            const fileResult = { uploadedFileData: batchResult.uploadedFileData };
            
            // Hızlı veri kontrolü
            let hasAnyData = false;
            let uploadedData = null;
            
            // Unified records kontrolü
            if (unifiedRecords && unifiedRecords.length > 0) {
                hasAnyData = true;
            }
            
            // Legacy notes kontrolü
            const legacyNotes = noteResult['note-' + asin];
            if (legacyNotes && legacyNotes.length > 0) {
                hasAnyData = true;
            }
            
            // Alarm kontrolü
            const alarmData = alarmResult['alarm-' + asin];
            if (alarmData) {
                hasAnyData = true;
            }
            
            // File data kontrolü
            const fileData = fileResult.uploadedFileData;
            if (fileData && fileData.data && fileData.asinColumn) {
                const matchingRow = fileData.data.find(row => 
                    row[fileData.asinColumn] && row[fileData.asinColumn].toString().trim() === asin.trim()
                );
                if (matchingRow) {
                    uploadedData = matchingRow;
                    hasAnyData = true;
                }
            }
            
            // Sadece veri varsa modal göster
            if (hasAnyData) {
                // Mevcut modal'ı kontrol et
                const existingModal = document.querySelector('.extension-modal-overlay');
                if (existingModal) {
                    console.log('Modal already exists, skipping');
                    return;
                }
                
                console.log('Data found for ASIN:', asin, 'showing modal');
                showModal(unifiedRecords, legacyNotes, alarmData, uploadedData, fileData);
            } else {
                console.log('No data found for ASIN:', asin);
                // Veri yoksa mevcut modal'ı kapat
                const existingModal = document.querySelector('.extension-modal-overlay');
                if (existingModal) {
                    existingModal.remove();
                }
            }
        }).catch(error => {
            console.error('Data loading error:', error);
        });
    }
}

// Escape user/file data before it is placed into the host page's DOM via innerHTML.
function epEscape(value) {
    return String(value === undefined || value === null ? '' : value)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function showModal(unifiedRecords, legacyNotes, alarmData, uploadedData, fileData) {
    const asin = getPageIdentifier(); // ASIN'i modal içinde kullanmak için
    const overlay = document.createElement('div');
    overlay.style.cssText = 'position: fixed; top: 0; left: 0; width: 100vw; height: 100vh; background-color: rgba(0, 0, 0, 0.7); z-index: 2147483647; backdrop-filter: blur(4px); pointer-events: auto;';
    
    const modal = document.createElement('div');
    modal.style.cssText = 'position: fixed; top: 50%; left: 50%; transform: translate(-50%, -50%); background-color: #ffffff; padding: 25px 35px; border-radius: 12px; box-shadow: 0 20px 50px rgba(0, 0, 0, 0.3); z-index: 2147483647; width: 90%; max-width: 550px; max-height: 80vh; overflow-y: auto; box-sizing: border-box; pointer-events: auto;';
    
    let content = '<h3 style="margin-top: 0; margin-bottom: 20px; font-size: 22px; color: #333; text-align: center; border-bottom: 1px solid #eee; padding-bottom: 15px;">Kayitlariniz</h3>';
    
    let allItems = [];
    // Duplicate elimination için Set kullan (content-based)
    const uniqueContents = new Set();
    
    if (unifiedRecords && unifiedRecords.length > 0) {
        unifiedRecords.forEach(record => {
            let icon = '📄', title = 'Kayit', recordContent = record.content;
            let recordDate = new Date(record.date);
            
            // Clean content for duplicate detection
            let cleanContent = recordContent;
            if (recordContent.includes('| Not: ')) {
                const notParts = recordContent.split('| Not: ');
                if (notParts.length > 1) {
                    cleanContent = notParts[notParts.length - 1];
                }
            } else if (recordContent.includes(': ')) {
                const parts = recordContent.split(' | ');
                const contentParts = [];
                parts.forEach(part => {
                    if (part.includes(': ')) {
                        const [key, value] = part.split(': ', 2);
                        if (value && value.trim()) {
                            contentParts.push(value.trim());
                        }
                    }
                });
                cleanContent = contentParts.join(' ') || recordContent;
            }
            
            // Duplicate check
            const uniqueKey = record.type + '|' + cleanContent.trim();
            if (uniqueContents.has(uniqueKey)) {
                return; // Skip duplicate
            }
            uniqueContents.add(uniqueKey);
            
            switch (record.type) {
                case 'note':
                    icon = '📝';
                    title = 'Not';
                    break;
                case 'alarm':
                    icon = '��';
                    title = 'Alarm';
                    recordDate = new Date(record.scheduledTime || record.date);
                    break;
                case 'file':
                    icon = '📋';
                    title = 'Dosya Verisi';
                    break;
            }
            
            allItems.push({
                date: recordDate,
                type: record.type,
                id: record.id,
                html: '<div style="background-color: #f8f9fa; padding: 12px; margin-bottom: 8px; border-radius: 8px; border-left: 4px solid #007bff; position: relative;"><div style="font-weight: bold; margin-bottom: 8px; color: #333;">' + icon + ' ' + title + ' - ' + epEscape(record.displayDate || recordDate.toLocaleString('tr-TR')) + '</div><div style="color: #555; line-height: 1.4;">' + epEscape(cleanContent) + '</div><button class="delete-record-btn" data-record-id="' + epEscape(record.id) + '" data-type="' + epEscape(record.type) + '" style="position: absolute; top: 8px; right: 8px; background: #dc3545; color: white; border: none; border-radius: 4px; padding: 4px 8px; cursor: pointer; font-size: 12px;">🗑️</button></div>'
            });
        });
    }
    
    if (legacyNotes && legacyNotes.length > 0) {
        legacyNotes.forEach((note, index) => {
            // Duplicate check
            const uniqueKey = 'legacy-note|' + note.not.trim();
            if (uniqueContents.has(uniqueKey)) {
                return; // Skip duplicate
            }
            uniqueContents.add(uniqueKey);
            
            allItems.push({
                date: new Date(note.tarih),
                type: 'legacy-note',
                id: note.id || index,
                html: '<div style="background-color: #ffffff; padding: 12px; margin-bottom: 8px; border-radius: 8px; border-left: 4px solid #007bff; position: relative;"><div style="font-weight: bold; margin-bottom: 8px; color: #333;">📝 Not - ' + epEscape(note.tarih) + '</div><div style="color: #555; line-height: 1.4;">' + epEscape(note.not) + '</div><button class="delete-record-btn" data-record-id="' + epEscape(note.id || index) + '" data-type="legacy-note" style="position: absolute; top: 8px; right: 8px; background: #dc3545; color: white; border: none; border-radius: 4px; padding: 4px 8px; cursor: pointer; font-size: 12px;">🗑️</button></div>'
            });
        });
    }
    
    if (alarmData) {
        const alarmDate = new Date(alarmData.scheduledTime);
        const alarmContent = alarmData.note || 'Alarm';
        
        // Duplicate check
        const uniqueKey = 'legacy-alarm|' + alarmContent.trim();
        if (!uniqueContents.has(uniqueKey)) {
            uniqueContents.add(uniqueKey);
            
            allItems.push({
                date: alarmDate,
                type: 'legacy-alarm',
                id: 'alarm-' + asin,
                html: '<div style="background-color: #f8f9fa; padding: 12px; margin-bottom: 8px; border-radius: 8px; border-left: 4px solid #007bff; position: relative;"><div style="font-weight: bold; margin-bottom: 8px; color: #333;">🔔 Alarm - ' + alarmDate.toLocaleString('tr-TR') + '</div><div style="color: #555; line-height: 1.4;">' + epEscape(alarmContent) + '</div><button class="delete-record-btn" data-record-id="alarm-' + epEscape(asin) + '" data-type="legacy-alarm" style="position: absolute; top: 8px; right: 8px; background: #dc3545; color: white; border: none; border-radius: 4px; padding: 4px 8px; cursor: pointer; font-size: 12px;">🗑️</button></div>'
            });
        }
    }
    
    if (uploadedData && fileData) {
        const dataItems = fileData.displayColumns.map(col => 
            '<strong>' + epEscape(col) + ':</strong> ' + epEscape(uploadedData[col] || '')
        ).join('<br>');
        
        // Clean content for duplicate detection
        const cleanFileContent = fileData.displayColumns.map(col => uploadedData[col] || '').join(' ').trim();
        
        // Duplicate check
        const uniqueKey = 'legacy-file|' + cleanFileContent;
        if (!uniqueContents.has(uniqueKey) && cleanFileContent) {
            uniqueContents.add(uniqueKey);
            
            allItems.push({
                date: new Date(),
                type: 'legacy-file',
                id: 'file-' + asin, // ASIN'i ID olarak kullan
                html: '<div style="background-color: #ffffff; padding: 12px; margin-bottom: 8px; border-radius: 8px; border-left: 4px solid #007bff; position: relative;"><div style="font-weight: bold; margin-bottom: 8px; color: #333;">📋 Dosya Bilgileri</div><div style="color: #555; line-height: 1.4;">' + dataItems + '</div><button class="delete-record-btn" data-record-id="file-' + epEscape(asin) + '" data-type="legacy-file" style="position: absolute; top: 8px; right: 8px; background: #dc3545; color: white; border: none; border-radius: 4px; padding: 4px 8px; cursor: pointer; font-size: 12px;">🗑️</button></div>'
            });
        }
    }
    
    if (allItems.length > 0) {
        allItems.sort((a, b) => new Date(b.date) - new Date(a.date));
        content += '<div style="max-height: 400px; overflow-y: auto;">';
        allItems.forEach(item => {
            content += item.html;
        });
        content += '</div>';
    } else {
        content += '<p style="color: #666; text-align: center; font-style: italic;">Bu sayfa icin kayit bulunamadi.</p>';
    }
    
    content += '<div style="margin-top: 20px; text-align: center;"><button id="close-modal-btn" style="background-color: #6c757d; color: white; border: none; padding: 10px 20px; border-radius: 6px; cursor: pointer; font-size: 14px;">Kapat</button></div>';
    
    modal.innerHTML = content;
    
    function closeModal() {
        try {
            if (overlay && overlay.parentNode) {
                overlay.remove();
            }
            if (modal && modal.parentNode) {
                modal.remove();
            }
        } catch (e) {
            console.log('Modal close error:', e);
        }
    }
    
    const closeBtn = modal.querySelector('#close-modal-btn');
    if (closeBtn) {
        closeBtn.onclick = closeModal;
    }
    overlay.onclick = closeModal;
    
    // Silme butonları için event listener ekle
    const deleteButtons = modal.querySelectorAll('.delete-record-btn');
    deleteButtons.forEach(btn => {
        btn.onclick = function(e) {
            e.stopPropagation();
            const recordId = btn.getAttribute('data-record-id');
            const recordType = btn.getAttribute('data-type');
            deleteRecord(recordId, recordType, asin);
        };
    });
    
    // CSS override ekle (sadece bir kez)
    if (!document.getElementById('extension-modal-styles')) {
        const style = document.createElement('style');
        style.id = 'extension-modal-styles';
        style.textContent = `
            .extension-modal-overlay {
                position: fixed !important;
                top: 0 !important;
                left: 0 !important;
                width: 100vw !important;
                height: 100vh !important;
                z-index: 2147483647 !important;
                pointer-events: auto !important;
            }
            .extension-modal {
                position: fixed !important;
                z-index: 2147483647 !important;
                pointer-events: auto !important;
            }
        `;
        (document.head || document.documentElement).appendChild(style);
    }
    
    // CSS class'ları ekle
    overlay.className = 'extension-modal-overlay';
    modal.className = 'extension-modal';
    
    // Ultra-fast DOM insertion
    const targetElement = document.body || document.documentElement || document;
    
    try {
        // Fragment kullanarak tek seferde ekle (daha hızlı)
        const fragment = document.createDocumentFragment();
        fragment.appendChild(overlay);
        fragment.appendChild(modal);
        targetElement.appendChild(fragment);
    } catch (error) {
        console.error('Modal ekleme hatasi:', error);
        // Fallback - tek tek ekle
        try {
            targetElement.appendChild(overlay);
            targetElement.appendChild(modal);
        } catch (e) {
            console.error('Final modal ekleme hatasi:', e);
        }
    }
}

// Kayıt silme fonksiyonu
function deleteRecord(recordId, recordType, asin) {
    // Extension context kontrolü
    if (!chrome || !chrome.storage || !chrome.runtime) {
        console.warn('Chrome extension context is not available for deletion');
        return;
    }
    
    try {
        const id = chrome.runtime.id;
        if (!id) {
            console.warn('Extension context is invalidated for deletion');
            return;
        }
    } catch (error) {
        console.warn('Extension context check failed for deletion:', error);
        return;
    }
    
    const typeNames = {
        'note': 'notu',
        'alarm': 'alarmı',
        'file': 'dosya verisini',
        'legacy-note': 'notu',
        'legacy-file': 'dosya verisini',
        'legacy-alarm': 'alarmı'
    };
    
    const typeName = typeNames[recordType] || 'kaydı';
    
    if (confirm('Bu ' + typeName + ' silmek istediğinizden emin misiniz?')) {
        if (recordType === 'legacy-note') {
            // Eski not sisteminden sil
            const noteKey = 'note-' + asin;
            chrome.storage.local.get([noteKey], (result) => {
                const notes = result[noteKey] || [];
                const updatedNotes = notes.filter((note, index) => {
                    return (note.id || index) != recordId;
                });
                chrome.storage.local.set({ [noteKey]: updatedNotes }, () => {
                    location.reload(); // Sayfayı yenile
                });
            });
        } else if (recordType === 'legacy-file') {
            // Dosya verisini sil (uploadedFileData'dan bu ASIN'i kaldır)
            chrome.storage.local.get(['uploadedFileData'], (result) => {
                const fileData = result.uploadedFileData;
                if (fileData && fileData.data) {
                    const updatedData = fileData.data.filter(row => 
                        !row[fileData.asinColumn] || row[fileData.asinColumn].toString().trim() !== asin.trim()
                    );
                    fileData.data = updatedData;
                    chrome.storage.local.set({ 'uploadedFileData': fileData }, () => {
                        location.reload(); // Sayfayı yenile
                    });
                }
            });
        } else if (recordType === 'legacy-alarm') {
            // Eski alarm sisteminden sil
            chrome.runtime.sendMessage({ action: 'clearProductAlarm', asin: asin }, () => void chrome.runtime.lastError);
            chrome.storage.local.remove('alarm-' + asin, () => {
                location.reload(); // Sayfayı yenile
            });
        } else {
            // Unified sistemden sil
            const recordKey = 'records-' + asin;
            chrome.storage.local.get([recordKey], (result) => {
                const records = result[recordKey] || [];
                const updatedRecords = records.filter(r => r.id != recordId);
                chrome.storage.local.set({ [recordKey]: updatedRecords }, () => {
                    // Alarm siliniyorsa chrome.alarms'dan da sil
                    if (recordType === 'alarm') {
                        chrome.runtime.sendMessage({ action: 'clearProductAlarm', asin: asin }, () => void chrome.runtime.lastError);
                        chrome.storage.local.remove('alarm-' + asin);
                    }
                    location.reload(); // Sayfayı yenile
                });
            });
        }
    }
}

// Basit ve stabil initialization sistemi
let extensionInitialized = false;
let currentModalAsin = null;
let modalTimeout = null;

function initializeExtension() {
    if (extensionInitialized) return;
    extensionInitialized = true;
    
    console.log('Extension initialized for URL:', window.location.href);
    
    // Sayfa yüklendiği anda modal kontrol et (anlık görünüm)
    safeRunImmediately();
    
    // Link click event'lerini dinle
    setupClickListeners();
}

// Pre-emptive modal preparation cache
let preloadedModalData = new Map();
let preloadTimeout = null;

// Modal veri ön yükleme fonksiyonu
async function preloadModalData(asin) {
    if (!asin || preloadedModalData.has(asin)) return;
    
    try {
        // Extension context kontrolü
        if (!chrome || !chrome.storage || !chrome.runtime || !chrome.runtime.id) {
            return;
        }
        
        const dataKeys = [`records-${asin}`, `note-${asin}`, `alarm-${asin}`, 'uploadedFileData'];
        
        const [unifiedRecords, batchResult] = await Promise.all([
            loadUnifiedRecordsForPage(asin),
            chrome.storage.local.get(dataKeys.slice(1))
        ]);
        
        const legacyNotes = batchResult[`note-${asin}`];
        const alarmData = batchResult[`alarm-${asin}`];
        const fileData = batchResult.uploadedFileData;
        
        let uploadedData = null;
        if (fileData && fileData.data && fileData.asinColumn) {
            const matchingRow = fileData.data.find(row => 
                row[fileData.asinColumn] && row[fileData.asinColumn].toString().trim() === asin.trim()
            );
            if (matchingRow) {
                uploadedData = matchingRow;
            }
        }
        
        // Veri varsa cache'e kaydet
        const hasData = (unifiedRecords && unifiedRecords.length > 0) ||
                       (legacyNotes && legacyNotes.length > 0) ||
                       alarmData ||
                       uploadedData;
        
        if (hasData) {
            preloadedModalData.set(asin, {
                unifiedRecords,
                legacyNotes,
                alarmData,
                uploadedData,
                fileData,
                timestamp: Date.now()
            });
            console.log('Preloaded modal data for ASIN:', asin);
        }
        
    } catch (error) {
        console.error('Preload error:', error);
    }
}

function setupClickListeners() {
    // Pre-emptive modal preparation - hover ile veri yükle
    document.addEventListener('mouseover', function(event) {
        const link = event.target.closest('a[href]');
        if (link && link.href) {
            const href = link.href;
            
            // Amazon ürün link'i mi kontrol et
            const asinPatterns = [
                /\/dp\/([A-Z0-9]{10})/i,
                /\/gp\/product\/([A-Z0-9]{10})/i,
                /\/ASIN\/([A-Z0-9]{10})/i,
                /[?&]asin=([A-Z0-9]{10})/i,
                /\/B[A-Z0-9]{9}/i
            ];
            
            let isProductLink = false;
            let detectedAsin = null;
            
            for (const pattern of asinPatterns) {
                const match = href.match(pattern);
                if (match) {
                    isProductLink = true;
                    if (match[1] && match[1].length === 10) {
                        detectedAsin = match[1].toUpperCase();
                    }
                    break;
                }
            }
            
            if (isProductLink && detectedAsin && !preloadedModalData.has(detectedAsin)) {
                // Clear previous preload timeout
                if (preloadTimeout) {
                    clearTimeout(preloadTimeout);
                }
                
                // Preload data after short hover (200ms)
                preloadTimeout = setTimeout(() => {
                    preloadModalData(detectedAsin);
                }, 200);
            }
        }
    }, true);
    
    // Tüm link'leri dinle
    document.addEventListener('click', function(event) {
        const link = event.target.closest('a[href]');
        if (link && link.href) {
            const href = link.href;
            
            // Amazon ürün link'i mi kontrol et
            const asinPatterns = [
                /\/dp\/([A-Z0-9]{10})/i,
                /\/gp\/product\/([A-Z0-9]{10})/i,
                /\/ASIN\/([A-Z0-9]{10})/i,
                /[?&]asin=([A-Z0-9]{10})/i,
                /\/B[A-Z0-9]{9}/i
            ];
            
            let isProductLink = false;
            for (const pattern of asinPatterns) {
                if (pattern.test(href)) {
                    isProductLink = true;
                    break;
                }
            }
            
            if (isProductLink) {
                console.log('Product link clicked:', href);
                
                // Link'e tıklandığında hemen modal hazırla
                const targetUrl = href.split('?')[0].split('#')[0];
                
                // İlk olarak hemen kontrol et
                safeRunImmediately();
                
                // URL değişimini izle - anında detection
                let checkCount = 0;
                const checkInterval = setInterval(() => {
                    const currentUrl = window.location.href.split('?')[0].split('#')[0];
                    
                    if (currentUrl === targetUrl || checkCount > 100) {
                        clearInterval(checkInterval);
                        if (currentUrl === targetUrl) {
                            console.log('URL matched after click:', currentUrl);
                            safeRunImmediately();
                        }
                    }
                    checkCount++;
                }, 3); // Her 3ms kontrol et - ultra-maximum hız
            }
        }
    }, true); // Capture phase'de dinle
    
    // History API değişikliklerini de dinle (SPA için)
    const originalPushState = history.pushState;
    const originalReplaceState = history.replaceState;
    
    history.pushState = function(...args) {
        originalPushState.apply(history, args);
        safeRunImmediately();
    };
    
    history.replaceState = function(...args) {
        originalReplaceState.apply(history, args);
        safeRunImmediately();
    };
    
    // Browser back/forward için
    window.addEventListener('popstate', () => {
        safeRunImmediately();
    });
    
    // DOM değişikliklerini izle (AJAX navigation için)
    let lastUrl = window.location.href;
    const urlObserver = new MutationObserver(() => {
        if (window.location.href !== lastUrl) {
            console.log('URL changed via DOM mutation:', window.location.href);
            lastUrl = window.location.href;
            safeRunImmediately();
        }
    });
    
    // URL değişikliklerini yakalayabilecek DOM değişikliklerini izle
    urlObserver.observe(document.documentElement, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['href']
    });
}

// Modal gösterme ile çakışmayı önle
function safeRunImmediately() {
    const asin = getPageIdentifier();
    
    // Aynı ASIN için modal zaten açıksa skip et
    if (currentModalAsin === asin) {
        return;
    }
    
    // Önceki timeout'u iptal et
    if (modalTimeout) {
        clearTimeout(modalTimeout);
    }
    
    // Önceki modal'ları temizle
    const existingOverlays = document.querySelectorAll('.extension-modal-overlay');
    existingOverlays.forEach(overlay => overlay.remove());
    
    currentModalAsin = asin;
    
    // Ultra-instant modal göster (0ms delay)
    modalTimeout = setTimeout(() => {
        runImmediately();
    }, 0);
}

// Memory optimization - cache cleanup
setInterval(() => {
    const now = Date.now();
    const maxCacheAge = 30000; // 30 seconds
    
    for (const [asin, data] of preloadedModalData.entries()) {
        if (now - data.timestamp > maxCacheAge) {
            preloadedModalData.delete(asin);
        }
    }
    
    // Keep cache size reasonable
    if (preloadedModalData.size > 10) {
        const entries = Array.from(preloadedModalData.entries());
        entries.sort((a, b) => a[1].timestamp - b[1].timestamp);
        // Remove oldest half
        const toRemove = entries.slice(0, Math.floor(entries.length / 2));
        toRemove.forEach(([asin]) => preloadedModalData.delete(asin));
    }
}, 15000); // Cleanup every 15 seconds

// Ultra-fast initialization - hemen başlat
initializeExtension();

// Sayfa tamamen yüklendiğinde bir kez daha kontrol et
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
        setTimeout(safeRunImmediately, 0);
    });
} else {
    // DOM zaten hazır - hemen kontrol et
    setTimeout(safeRunImmediately, 0);
}

// Sayfa tamamen yüklendiğinde son kontrol
window.addEventListener('load', () => {
    setTimeout(safeRunImmediately, 0);
});

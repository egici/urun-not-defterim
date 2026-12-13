// alarm-details.js

function escapeHtmlText(value) {
    return String(value === undefined || value === null ? '' : value)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
document.addEventListener('DOMContentLoaded', () => {
    const loadingDiv = document.getElementById('loading');
    const contentDiv = document.getElementById('content');
    const alarmTimeEl = document.getElementById('alarmTime');
    const productTitleEl = document.getElementById('productTitle');
    const productAsinEl = document.getElementById('productAsin');
    const alarmNoteSection = document.getElementById('alarmNoteSection');
    const alarmNoteText = document.getElementById('alarmNoteText');
    const screenshotContainer = document.getElementById('screenshotContainer');
    const openProductBtn = document.getElementById('openProductBtn');
    const closeBtn = document.getElementById('closeBtn');
    
    // Modal elementleri
    const imageModal = document.getElementById('imageModal');
    const modalImage = document.getElementById('modalImage');
    const closeModal = document.getElementById('closeModal');

    let currentAlarmData = null;

    // Background script'ten mesaj dinle
    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
        if (message.action === 'setAlarmDetailsData') {
            currentAlarmData = message.data;
            displayAlarmData(currentAlarmData);
            sendResponse({success: true});
        }
        return true; // Asenkron yanıt için gerekli
    });

    // Geçici storage'dan alarm verilerini al
    chrome.storage.local.get(['temp-alarm-details'], (result) => {
        const alarmData = result['temp-alarm-details'];
        
        if (alarmData) {
            // Geçici veriyi temizle
            chrome.storage.local.remove(['temp-alarm-details']);
            
            // Alarm detaylarını göster
            currentAlarmData = alarmData;
            displayAlarmData(currentAlarmData);
        }
    });

    // Sayfa yüklendiğinde veri varsa göster
    setTimeout(() => {
        if (!currentAlarmData) {
            // Eğer veri gelmemişse storage'dan almaya çalış
            loadAlarmDataFromStorage();
        }
    }, 3000); // Süreyi 3 saniyeye çıkardık

    // Storage'dan alarm verilerini yükle
    function loadAlarmDataFromStorage() {
        chrome.storage.local.get(null, (items) => {
            // En son alarm verilerini bul
            let latestAlarmData = null;
            let latestTime = 0;

            for (const key in items) {
                if (key.startsWith('notification-')) {
                    const data = items[key];
                    if (data && data.timestamp && data.timestamp > latestTime) {
                        latestTime = data.timestamp;
                        latestAlarmData = data.alarmData;
                    }
                }
            }

            if (latestAlarmData) {
                displayAlarmData(latestAlarmData);
            } else {
                showError('Alarm verileri bulunamadı.');
            }
        });
    }

    // Alarm verilerini göster
    function displayAlarmData(alarmData) {
        if (!alarmData) {
            showError('Geçersiz alarm verisi.');
            return;
        }

        loadingDiv.style.display = 'none';
        contentDiv.style.display = 'block';

        // Alarm zamanını göster
        const alarmTime = new Date(alarmData.scheduledTime);
        alarmTimeEl.textContent = alarmTime.toLocaleString('tr-TR', {
            year: 'numeric',
            month: 'long',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        });

        // Ürün bilgilerini göster
        productTitleEl.textContent = alarmData.productTitle || 'Bilinmiyor';
        productAsinEl.textContent = alarmData.asin || 'Bilinmiyor';

        // Alarm notunu göster
        if (alarmData.note && alarmData.note.trim()) {
            alarmNoteText.textContent = alarmData.note;
            alarmNoteSection.style.display = 'block';
        } else {
            alarmNoteSection.style.display = 'none';
        }

        // Yüklenen dosya verilerini göster
        displayUploadedData(alarmData.asin);

        // Ekran görüntüsünü göster
        if (alarmData.screenshot) {
            const img = document.createElement('img');
            img.src = alarmData.screenshot;
            img.className = 'screenshot';
            img.alt = 'Alarm kurulurken alınan ekran görüntüsü';
            img.onclick = () => showImageModal(alarmData.screenshot);
            
            screenshotContainer.innerHTML = '';
            screenshotContainer.appendChild(img);
        } else {
            screenshotContainer.innerHTML = '<div class="no-screenshot">Ekran görüntüsü alınmamış</div>';
        }

        // Yüklenen dosya verilerini kontrol et ve göster
        if (alarmData.asin) {
            checkAndDisplayUploadedData(alarmData.asin);
            const target = UND_describeKey(alarmData.asin).openUrl;
            if (target) {
                openProductBtn.href = target;
            } else {
                openProductBtn.style.display = 'none';
            }
        } else {
            openProductBtn.style.display = 'none';
        }
    }

    // Yüklenen dosya verilerini göster
    function displayUploadedData(asin) {
        const uploadedDataSection = document.getElementById('uploadedDataSection');
        const uploadedDataContent = document.getElementById('uploadedDataContent');
        
        if (!asin) {
            uploadedDataSection.style.display = 'none';
            return;
        }

        chrome.storage.local.get(['uploadedFileData'], (result) => {
            const fileData = result.uploadedFileData;
            if (!fileData || !fileData.data) {
                uploadedDataSection.style.display = 'none';
                return;
            }
            
            // ASIN'e göre veriyi bul
            const matchingRow = fileData.data.find(row => 
                row[fileData.asinColumn] && row[fileData.asinColumn].toString().trim() === asin.trim()
            );
            
            if (matchingRow) {
                let html = '<ul style="margin: 0; padding-left: 20px; line-height: 1.6;">';
                fileData.displayColumns.forEach(column => {
                    if (matchingRow[column] !== undefined && matchingRow[column] !== null) {
                        html += `<li><strong>${escapeHtmlText(column)}:</strong> ${escapeHtmlText(matchingRow[column])}</li>`;
                    }
                });
                html += '</ul>';
                
                uploadedDataContent.innerHTML = html;
                uploadedDataSection.style.display = 'block';
            } else {
                uploadedDataSection.style.display = 'none';
            }
        });
    }

    // Hata göster
    function showError(message) {
        loadingDiv.innerHTML = `<div style="color: #dc3545; font-weight: bold;">❌ ${message}</div>`;
    }

    // Resim modalını göster
    function showImageModal(imageSrc) {
        modalImage.src = imageSrc;
        imageModal.style.display = 'block';
    }

    // Modal kapatma events
    closeModal.onclick = () => {
        imageModal.style.display = 'none';
    };

    imageModal.onclick = (e) => {
        if (e.target === imageModal) {
            imageModal.style.display = 'none';
        }
    };

    // Kapat butonu
    closeBtn.onclick = () => {
        window.close();
    };

    // Klavye kısayolları
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            if (imageModal.style.display === 'block') {
                imageModal.style.display = 'none';
            } else {
                window.close();
            }
        }
    });
});

// Yüklenen dosya verilerini kontrol et ve göster
async function checkAndDisplayUploadedData(asin) {
    try {
        const result = await chrome.storage.local.get(['uploadedFileData']);
        const fileData = result.uploadedFileData;
        
        if (!fileData || !fileData.data) {
            return;
        }
        
        // ASIN'e göre veriyi bul
        const matchingRow = fileData.data.find(row => 
            row[fileData.asinColumn] && row[fileData.asinColumn].toString().trim() === asin.trim()
        );
        
        if (matchingRow) {
            const uploadedDataSection = document.getElementById('uploadedDataSection');
            const uploadedDataContent = document.getElementById('uploadedDataContent');
            
            if (uploadedDataSection && uploadedDataContent) {
                let displayHtml = '';
                fileData.displayColumns.forEach(column => {
                    if (matchingRow[column] !== undefined && matchingRow[column] !== null) {
                        displayHtml += `<p><strong>${escapeHtmlText(column)}:</strong> ${escapeHtmlText(matchingRow[column])}</p>`;
                    }
                });
                
                if (displayHtml) {
                    uploadedDataContent.innerHTML = displayHtml;
                    uploadedDataSection.style.display = 'block';
                }
            }
        }
    } catch (error) {
        console.error('Yüklenen dosya verileri gösterilirken hata:', error);
    }
}

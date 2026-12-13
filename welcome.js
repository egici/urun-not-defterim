// welcome.js
document.addEventListener('DOMContentLoaded', () => {
    // Sürüm numarası manifest'ten okunur (sabit yazılmaz).
    const versionEl = document.getElementById('extVersion');
    if (versionEl) {
        versionEl.textContent = chrome.runtime.getManifest().version;
    }

    const testAlarmButton = document.getElementById('testAlarm');
    
    if (testAlarmButton) {
        testAlarmButton.addEventListener('click', async (e) => {
            e.preventDefault();
            
            try {
                // 1 dakika sonrası için test alarmı kur
                const testTime = new Date();
                testTime.setMinutes(testTime.getMinutes() + 1);
                
                const testAlarmData = {
                    asin: 'TEST123',
                    productTitle: 'Test Ürünü - Alarm Deneme',
                    scheduledTime: testTime.getTime(),
                    note: 'Bu bir test alarmıdır. Uzantı düzgün çalışıyor!',
                    repeat: false,
                    screenshot: null,
                    createdAt: new Date().toISOString()
                };

                // Test alarmını kur
                await chrome.alarms.create('product-reminder-TEST123', {
                    when: testTime.getTime()
                });

                // Test alarm verilerini kaydet
                await chrome.storage.local.set({
                    'alarm-TEST123': testAlarmData
                });

                alert(`Test alarmı kuruldu! ${testTime.toLocaleTimeString('tr-TR')} saatinde bildirim alacaksınız.`);
                
            } catch (error) {
                console.error('Test alarm hatası:', error);
                alert('Test alarmı kurulurken hata oluştu: ' + error.message);
            }
        });
    }
});
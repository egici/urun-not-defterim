# Ürün Not Defterim

Herhangi bir web sayfasına **kişisel notlar ve hatırlatıcılar** eklemeni sağlayan bir Chrome (Manifest V3) uzantısı. Amazon ürün araştırması için yapıldı, her sitede çalışır.

[English README](README.md) · [Gizlilik](PRIVACY.md)

## Özellikler

- **Sayfa başına notlar** – Amazon sayfalarında kayıtlar ürünün ASIN'ine bağlanır (farklı Amazon ülkelerinde aynı ürün aynı notları paylaşır); diğer sitelerde URL'den türetilen kısa bir kimliğe.
- **Notların sayfada görünür** – kaydı olan bir sayfaya döndüğünde notların bir panelde gösterilir (silme düğmeleriyle).
- **Hatırlatıcılar (alarm)** – tarih/saat seç, istersen tekrarla, istersen sekmenin ekran görüntüsünü ekle. Zamanı gelince masaüstü bildirimi çıkar; tıklayınca ayrıntı penceresi açılır.
- **CSV / Excel içe aktarma** – tablonu yükle, ASIN sütununu seç; diğer sütunlar eşleşen ürünlerde gösterilir.
- **Dışa aktarma** – tüm notları CSV olarak indir (`Kullanıcı, ASIN, Tarih, Not`).
- **Yalnızca yerel** – hesap yok, sunucu yok, izleme yok. Bkz. [PRIVACY.md](PRIVACY.md).

## Kurulum

**Sürüm zip'inden (geliştirici modu):**
1. **Releases** sayfasından `urun-not-defterim-<sürüm>.zip` dosyasını indir ve bir klasöre aç.
2. `chrome://extensions` adresini aç, **Geliştirici modu**nu aç, **Paketlenmemiş öğe yükle**'ye tıkla ve klasörü seç.

**Kaynaktan:** depoyu klonla ve klasörü **Paketlenmemiş öğe yükle** ile yükle.

Manifest V3 destekleyen Chromium tarayıcılarda (Chrome, Edge, Brave) çalışır.

## İzinler

`storage`, `activeTab`, `alarms`, `notifications`, `downloads` ve notlarını sayfada göstermek için `http(s)://*/*` üzerinde bir içerik betiği. Her birinin gerekçesi [PRIVACY.md](PRIVACY.md#permissions-and-why-they-are-needed) içinde.

## Geliştirme

Derleme adımı yok: klasörün kendisi uzantıdır. Dosyaları düzenle, `chrome://extensions` sayfasında **Yeniden yükle**'ye bas.

Hızlı sözdizimi denetimi (Node.js): `for f in *.js; do node --check "$f"; done`

## Bilinen sınırlamalar

- Hatırlatıcılar yalnızca Chrome çalışırken (ya da arka planda çalışmasına izin verildiyse) tetiklenir.
- Ekran görüntüleri `chrome.storage.local` içinde saklanır; çok sayıda görüntü depolama kotasına yaklaşabilir.
- Hatırlatıcılardaki "Amazon'da aç" bağlantıları `amazon.ca` adresine gider.

## Katkı, güvenlik, lisans

- [CONTRIBUTING.md](CONTRIBUTING.md) · [SECURITY.md](SECURITY.md) · [CHANGELOG.md](CHANGELOG.md)
- Lisans: [MIT](LICENSE) © 2026 Yunus Emre Ekinci. Paketlenen kütüphaneler kendi lisanslarını korur (MIT, Apache-2.0) — bkz. [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

# Gizlilik politikası

Yürürlük tarihi: 29 Kasım 2026 · Repo Manager 0.4.0 ve sonrası için geçerlidir

[English](PRIVACY.md)

## Kısaca

Repo Manager sizinle ilgili hiçbir veri toplamaz. Telemetri, analiz, çökme raporu, reklam ya da hesap yoktur; verileriniz geliştiriciye hiçbir zaman gönderilmez. Uygulamanın bildiği her şey bilgisayarınızda kalır.

## Bilgisayarınızda tutulanlar

- **Ayar dosyası:** `%APPDATA%\dev.repomanager.app\config.json`; eklediğiniz klasörleri, en son açtığınız klasörü, sabitlenen ve gizlenen depoları ve ayarlarınızı tutar.
- **Pencere konumu:** `%APPDATA%\dev.repomanager.app\.window-state.json`, pencerenin boyutunu ve yerini hatırlar.
- **WebView2 önbelleği:** `%LOCALAPPDATA%\dev.repomanager.app`, arayüzü çizen Windows web görünümü tarafından kullanılır.
- **Windows ile başlat:** açtığınızda uygulama, kullanıcı hesabınızın başlangıç listesine bir kayıt ekler. Kapattığınızda kayıt silinir.

Depolarınız yalnızca durumlarını, dallarını, son commit'lerini, değişen dosyalarını ve README'lerini göstermek için okunur. İçlerinden hiçbir şey kopyalanmaz.

Etkinlik günlüğü yalnızca o oturum boyunca bellekte durur, diske yazılmaz.

## Ağ bağlantıları

Repo Manager internete yalnızca şu durumlarda bağlanır:

1. **Sizin başlattığınız ya da zamanladığınız git işlemleri:** pull, fetch, klonlama ve arka plan fetch'i, sizin `git` kurulumunuzu deponuzun uzak sunucularına karşı, kendi git ayarlarınız ve kimlik bilgisi yöneticinizle çalıştırır. Repo Manager parolalarınızı, token'larınızı ya da SSH anahtarlarınızı görmez, istemez, saklamaz.
2. **Güncelleme denetimi:** "Otomatik denetle" açıkken (varsayılan), uygulama açılışta ve 12 saatte bir `https://github.com/zearkreast/repo-manager/releases/latest/download/latest.json` dosyasını indirir. Güncelle'ye tıkladığınızda kurulum dosyası aynı GitHub sürümünden indirilir. GitHub, [GitHub gizlilik bildiriminde](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement) anlatıldığı gibi IP adresinizi ve standart istek bilgilerini görür. Denetimi Ayarlar > Güncellemeler'den kapatabilirsiniz.
3. **Açtığınız bağlantılar:** "Uzak depoyu tarayıcıda aç", pull request ve issue sayfaları, kaynak kodu bağlantısı ve README içindeki bağlantılar varsayılan tarayıcınızda açılır.

## Pano

"Panodan klon adresi öner" açıkken (varsayılan), uygulama penceresi odaklandığında panoyu okur. Yalnızca git adresine benzeyen metin size öneri olarak gösterilir; başka her şey hemen bırakılır. Pano içeriği hiçbir yerde saklanmaz ve hiçbir yere gönderilmez. Bunu Ayarlar > Araçlar'dan kapatabilirsiniz.

## Bildirimler

Yeni commit bildirimleri yerel Windows bildirimleridir, hiçbir sunucudan geçmez. Ayarlar > Genel'den kapatabilirsiniz.

## Üçüncü taraflar

İşin içindeki üçüncü taraflar yalnızca GitHub (güncelleme denetimi ve indirme) ve depolarınızın kullandığı git sunucularıdır. Repo Manager başka hiç kimseyle hiçbir şey paylaşmaz.

## Verilerinizi silmek

Repo Manager'ı kaldırın, ardından `%APPDATA%\dev.repomanager.app` ve `%LOCALAPPDATA%\dev.repomanager.app` klasörlerini silin. Depolarınıza dokunulmaz.

## Çocuklar

Repo Manager, çocuklar dahil kimseden kişisel veri toplamaz.

## Değişiklikler

Bu politikadaki değişiklikler yeni sürümlerle gelir ve bu dosyanın GitHub'daki geçmişinde görünür. Metin değiştiğinde üstteki yürürlük tarihi güncellenir.

## İletişim

Soru ve görüşleriniz için <https://github.com/zearkreast/repo-manager/issues> adresinde bir issue açın.

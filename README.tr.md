<p align="center">
  <img src="src/logo.svg" width="96" alt="Repo Manager logosu">
</p>

<h1 align="center">Repo Manager</h1>

<p align="center">
  Bir klasördeki bütün git depolarını tek pencereden güncel tutan hafif Windows uygulaması.<br>
  <sub><a href="README.md">English</a> · <b>Türkçe</b></sub>
</p>

<p align="center">
  <a href="https://github.com/zearkreast/repo-manager/releases/latest"><img alt="Son sürüm" src="https://img.shields.io/github/v/release/zearkreast/repo-manager?style=flat-square&color=3D8BFF"></a>
  <img alt="Windows 10/11" src="https://img.shields.io/badge/Windows-10%20%2F%2011-0078D4?style=flat-square&logo=windows&logoColor=white">
  <img alt="Tauri 2" src="https://img.shields.io/badge/Tauri-2-24C8DB?style=flat-square&logo=tauri&logoColor=white">
  <a href="LICENSE"><img alt="Lisans: GPL-3.0" src="https://img.shields.io/badge/lisans-GPL--3.0-F9A825?style=flat-square"></a>
</p>

<p align="center">
  <a href="https://github.com/zearkreast/repo-manager/releases/latest"><img alt="Kurulum dosyasını indir" src="https://img.shields.io/badge/Kurulum-%C4%B0ndir-0078D4?style=for-the-badge&logo=windows&logoColor=white"></a>
  <a href="https://github.com/zearkreast/repo-manager/releases/latest/download/RepoManager_x64-portable.exe"><img alt="Taşınabilir exe'yi indir" src="https://img.shields.io/badge/Ta%C5%9F%C4%B1nabilir-%C4%B0ndir-5C6BC0?style=for-the-badge&logo=files&logoColor=white"></a>
</p>

<p align="center">
  <img src="docs/screens/main-tr.png" width="860" alt="Repo Manager ana penceresi, bir klasörün depolarını listeliyor">
</p>

Repo Manager'a projelerinizin bulunduğu klasörü (ör. `Source Codes`) gösterin; içindeki her git deposunu branch'i, kaç commit geride ya da ileride olduğu ve neyin değiştiğiyle birlikte listeler. Tek tıkla bir depoyu, **Hepsini çek** ile hepsini çekersiniz. Klasörün kendisi de bir depo olabilir; listede **kök** etiketiyle görünür.

```
Source Codes (git)      ← "kök" etiketiyle listelenir
├── proje-a
├── proje-b
└── araclar
    └── yardimci        ← tarama derinliği 2 iken araclar/yardimci olarak listelenir
```

## Özellikler

- **Güvenli çekme:** her çekme `git pull --ff-only` ile yapılır; yerel çalışmanız asla birleştirme ya da rebase ile değişmez. Sık görülen hatalar (upstream yok, dallar ayrışmış, yerel değişiklik var, erişim yok, bilinmeyen SSH sunucusu) anlaşılır biçimde yazılır.
- **Hepsini çek:** aynı anda 8 depoya kadar çeker (varsayılan 4); her satırda ilerleme canlı görünür, listenin üstünde ilerleme çizgisi akar. Arama ya da filtre açıkken yalnız görünenleri çeker.
- **Bir bakışta:** her satırda branch, ↓ geride ve ↑ ileride commit sayısı, değişmiş dosyalar ve son commit'in yaşı. Kenar çubuğundaki her klasör, kaç deposunda yeni commit olduğunu gösterir.
- **Süz ve sırala:** durum çipleri (Hepsi, Geride, Değişmiş, İleride, Hata) ve ada, son commit'e ya da en geride olana göre sıralama. Sabitlenen depolar üstte kalır.
- **Çoklu seçim:** Ctrl+tık, Shift+tık ya da onay kutusuyla depo seçin; çıkan çubuk hepsini çeker, fetch eder ya da terminalde açar.
- **Ayrıntılar:** çift tık, çekince gelecek commit'leri, değişen dosyalarınızı ve README'nin tamamını gösterir.
- **Komut paleti:** `Ctrl+K` ile bir depoya ya da klasöre atlayın, işlemleri klavyeden çalıştırın.
- **Branch menüsü:** fetch, yerel branch'e geçiş ya da uzak branch'i takip eden yeni bir yerel branch olarak alma (birden fazla uzak depoda da).
- **Dışarıda aç:** Windows Terminal, PowerShell ya da Komut İstemi; VS Code, Cursor, VSCodium, Zed ya da herhangi bir editör komutu (argümanlarıyla); uzak depo, pull/merge request'leri ya da issue'ları tarayıcıda; klasör Gezgin'de. Aynı menüden depoyu sabitleyebilir ya da listeden gizleyebilirsiniz.
- **Klonlama:** **ekle:** alanına git adresini yapıştırın; isterseniz klasör adını, dalı ya da sığ klonu seçin, ilerleme çubuğundan izleyin. Klonlama iptal edilebilir. Panoda bir git adresi varsa pencere odaklanınca önerilir.
- **Sürükle-bırak:** bir klasörü pencereye bırakarak ekleyin.
- **Arka planda fetch:** isterseniz uzak depoları 5 ile 60 dakika arasında bir denetler, hangi depolarda yeni commit olduğunu söyler ve pencere arka plandaysa Windows bildirimi gösterir.
- **Tepsi ve başlangıç:** pencere kapatılınca sistem tepsisinde çalışmaya devam edebilir, Windows ile başlayabilir. Pencere boyutunu ve yerini hatırlar.
- **Takılmaz:** yanıt vermeyi bırakan bir git komutu (gizli bir SSH sorusu, takılan bir bağlantı) 90 saniye sessizlikten sonra durdurulur; aynı depodaki git komutları birbirini bekler.
- **Etkinlik günlüğü:** oturumdaki her çekme, fetch, klonlama ve dal değişimi tek listede.
- **Otomatik güncelleme:** kurulu uygulama GitHub'da yeni sürüm arar, imzasını doğruladıktan sonra kurar.
- **Türkçe ve İngilizce:** Windows'un görüntü dilini izler; Ayarlar'dan birini seçebilirsiniz.
- **Küçük ve gizliliğe saygılı:** birkaç megabaytlık tek bir exe; bilgisayarınızdaki `git`'i kullanır ve hiçbir veri toplamaz. Bkz. [gizlilik politikası](PRIVACY.tr.md).

Kısayollar: `Ctrl+K` komut paleti · `/` arama · `Ctrl+R` fetch ve yenile · `F5` yeniden tara · `Ctrl+A` görünenlerin hepsini seç · `Ctrl+,` ayarlar · `Esc` kapat ya da seçimi temizle.

<p align="center">
  <img src="docs/screens/settings-tr.png" width="720" alt="Ayarlar penceresi, Genel sayfası">
</p>

## Ayarlar

| Bölüm | Seçenekler |
|---|---|
| Genel | Dil (Sistem, Türkçe, English) · Animasyonlar (Sistem, Tam, Azaltılmış) · Kapatınca tepside çalış · Windows ile başlat · Bildirimler |
| Git | Aynı anda çekilen depo (1–8) · Arka planda fetch (kapalı, 5, 15, 30, 60 dk) · Açılışta fetch · Tarama derinliği (1 ya da 2 seviye) · Gizlenen klasörler |
| Araçlar | Terminal (Otomatik, Windows Terminal, PowerShell 7, Windows PowerShell, Komut İstemi) · Editör (VS Code, Cursor, VSCodium, Zed ya da özel komut) · Panodan klon adresi öner |
| Güncellemeler | Otomatik denetle · Şimdi denetle |
| Hakkında | Sürüm, derleme, lisans, kaynak kodu ve gizlilik politikası |

Ayarlar ve klasör listesi `%APPDATA%\dev.repomanager.app\config.json` dosyasında tutulur. Dosya yarım kalmayacak şekilde yazılır; okunamazsa `config.json.corrupt-<zaman>` olarak saklanır ve uygulama haber verir.

## Kurulum

Gereksinimler: Windows 10 ya da 11 (WebView2 Windows ile gelir) ve PATH'te `git`.

- **Kurulum dosyası** (`Repo.Manager_<sürüm>_x64-setup.exe`): kullanıcınız için kurar ve kendini günceller.
- **Taşınabilir** (`RepoManager_x64-portable.exe`): tek exe, kurulum yok. Yeni sürüm çıkınca haber verir ve indirme sayfasını açar. Projelerinizin klasörüne koyarsanız ilk açılışta o klasör eklenir.

Exe kod imzalı değildir; Windows SmartScreen ilk çalıştırmada uyarı gösterebilir.

## Derleme

Rust, Node.js ve Visual Studio C++ derleme araçları gerekir.

```powershell
npx @tauri-apps/cli@2 build
```

Çıktı `src-tauri\target\release\repo-manager.exe` ve `src-tauri\target\release\bundle\nsis\` altındaki kurulum dosyasıdır. Güncelleme imza anahtarı olmadan yerel derleme için `--config '{"bundle":{"createUpdaterArtifacts":false}}'` ekleyin.

Birim testleri: `cargo test --manifest-path src-tauri/Cargo.toml`.

Arayüz `src/` içinde saf HTML, CSS ve JavaScript'tir. Klasörü bir sunucuyla açarsanız (ör. `python -m http.server -d src`) tarayıcıda örnek verilerle görünür; `?lang=tr` ya da `?lang=en` dili seçer.

Uygulama içinde gösterilen gizlilik politikası `src/privacy.en.md` ve `src/privacy.tr.md` dosyalarındadır; bunları `PRIVACY.md` ve `PRIVACY.tr.md` ile aynı tutun.

### Sürüm yayınlama

`src-tauri/tauri.conf.json` içindeki sürümle eşleşen bir `v*` etiketi push edilince Release iş akışı çalışır. Kurulum dosyasını ve taşınabilir exe'yi derler, güncellemeyi imzalar ve kurulu kopyaların kendini güncellemek için okuduğu `latest.json` ile birlikte sürümü yayınlar. İş akışı `TAURI_SIGNING_PRIVATE_KEY` depo sırrını ister.

## Gizlilik

Repo Manager'da telemetri ya da hesap yoktur. Yalnız git uzak sunucularınızla ve güncellemeler için GitHub ile konuşur. Ayrıntılar: [PRIVACY.tr.md](PRIVACY.tr.md).

## Lisans

[GPL-3.0](LICENSE)

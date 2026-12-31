# mycv

İsmail Karaca'nın özgeçmiş sayfası. Adres: https://karacaismail.github.io/mycv/

Sayfa düz HTML ve tek CSS dosyasıdır. Derleme adımı ve bağımlılık yoktur. GitHub Pages `main` dalının kökünü yayınlar.

## Dosyalar

- `index.html`: Türkçe sayfa.
- `en/index.html`: İngilizce sayfa.
- `styles.css`: Ekran ve baskı stilleri. Değerler `:root` içindeki tokenlardan gelir. İki istisna vardır: `@page` kenar boşluğu ve medya sorgusu eşikleri. Bu iki kural CSS değişkeni okumaz.
- `cv.js`: E-posta adresini kopyalama düğmesi. Betik çalışmazsa düğme gizli kalır ve sayfa eksiksiz okunur.
- `fonts/`: Outfit yazı tipi dosyaları ve lisansı (SIL OFL 1.1).
- `ismail-karaca-cv-tr.pdf`, `ismail-karaca-cv-en.pdf`: Sayfanın baskı stilinden üretilen PDF dosyaları.
- `scripts/pdf-uret.mjs`: PDF dosyalarını üretir.
- `scripts/sunucu.mjs`: Test ve PDF için yerel sunucu. Sayfayı `/mycv/` alt yolunda sunar.
- `tests/check.mjs`: Doğrulama betiği.

## PDF üretimi

Sayfa metnini değiştirdiyseniz `node scripts/pdf-uret.mjs` komutunu çalıştırın. Komut iki PDF dosyasını headless Chromium ile yeniden yazar.

Betik Chromium'u `~/.cache/ms-playwright` altında arar. Başka bir yol için `CHROME` ortam değişkenini verin.

## Doğrulama

Komut: `node tests/check.mjs`

Betik Playwright ile Chromium ve WebKit'te çalışır. Yeni paket kurmaz. Playwright'ı komşu `../karacaismail.com/node_modules/@playwright/test` dizininden yükler.

- Playwright başka yerdeyse `PLAYWRIGHT_YOLU` değişkenine paket dizinini yazın.
- Kaynak özgeçmiş dosyaları başka yerdeyse `CV_KAYNAK_DIZINI` değişkenini verin. Varsayılan dizin `../plan` dizinidir.
- Ekran görüntüsü için `GORUNTU_DIZINI` değişkenine bir dizin yazın.

Betik hata bulursa kalan denetimleri listeler ve 1 koduyla çıkar.

## Yerleşim

- Dar ekranda bölüm adı içeriğin üstündedir. 62 rem ve üstünde bölüm adı solda, içerik sağdadır.
- İş deneyiminde tarih 40 rem ve üstünde kurum satırının sağındadır. Dar ekranda kurumun altına iner.
- Eşikler rem ile yazılıdır. Yazı büyüyünce sayfa dar düzene döner.
- PDF aynı düzeni A4 için kullanır. Bölüm adı solda dar bir sütundadır. Bir görev ve bir madde sayfa sonunda bölünmez.
- PDF en çok 2 sayfadır. Metin eklerseniz `node scripts/pdf-uret.mjs` ve `node tests/check.mjs` komutlarını yeniden çalıştırın.

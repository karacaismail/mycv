/* Özgeçmiş sayfasının küçük davranışları. Betik çalışmazsa sayfa eksiksiz okunur. */
(function () {
  'use strict';

  /* E-posta adresini panoya kopyalar. Pano yoksa düğme gizli kalır. */
  var dugme = document.querySelector('button[data-kopya]');
  var durum = document.getElementById('kopya-durum');
  if (!dugme || !durum || !navigator.clipboard || !navigator.clipboard.writeText) return;

  var GORUNME_SURESI = 4000;
  var sayac = 0;
  var asilAd = dugme.getAttribute('aria-label') || '';

  function bildir(sonuc) {
    dugme.setAttribute('data-durum', sonuc);
    /* Görünen durum yazısı düğme adının başına eklenir. Sesle komut veren kişi görünen sözcüğü söyler. */
    var yazi = dugme.querySelector('.kopya-' + sonuc);
    dugme.setAttribute('aria-label', (yazi ? yazi.textContent + '. ' : '') + asilAd);
    /* Hata iletisi gören kullanıcıya da açılır. Başarı düğmenin üstünde zaten yazar. */
    durum.classList.toggle('gizli', sonuc !== 'hata');
    /* Aynı ileti art arda gelirse ekran okuyucu yine okusun diye bölge önce boşaltılır. */
    durum.textContent = '';
    requestAnimationFrame(function () {
      durum.textContent = dugme.getAttribute('data-ileti-' + sonuc) || '';
    });
    clearTimeout(sayac);
    /* Düğme eski yazısına döner. Hata açıklaması yeni denemeye kadar ekranda kalır. */
    sayac = setTimeout(function () {
      dugme.removeAttribute('data-durum');
      dugme.setAttribute('aria-label', asilAd);
      if (sonuc === 'hata') return;
      durum.textContent = '';
      durum.classList.add('gizli');
    }, GORUNME_SURESI);
  }

  dugme.addEventListener('click', function () {
    navigator.clipboard.writeText(dugme.getAttribute('data-kopya')).then(
      function () { bildir('tamam'); },
      function () { bildir('hata'); }
    );
  });

  dugme.hidden = false;
})();

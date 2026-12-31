// Özgeçmiş sayfası doğrulaması. Chromium ve WebKit'te çalışır. Firefox çalıştırılmaz.
// Çalıştırma README dosyasında yazılıdır. Yeni paket kurulmaz.
import { createRequire } from 'node:module';
import { readFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { sunucuAc } from '../scripts/sunucu.mjs';

const DEPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PLAYWRIGHT =
  process.env.PLAYWRIGHT_YOLU ||
  path.resolve(DEPO, '../karacaismail.com/node_modules/@playwright/test');
const KAYNAK_DIZINI = process.env.CV_KAYNAK_DIZINI || path.resolve(DEPO, '../plan');
const GORUNTU_DIZINI = process.env.GORUNTU_DIZINI || '';

const { chromium, webkit } = createRequire(import.meta.url)(PLAYWRIGHT);

const DILLER = [
  {
    kod: 'tr',
    yol: '',
    kaynak: 'ismail-karaca-cv-yeni.md',
    pdf: 'ismail-karaca-cv-tr.pdf',
    pdfMetni: 'PDF indirin',
    oburDil: 'en',
  },
  {
    kod: 'en',
    yol: 'en/',
    kaynak: 'ismail-karaca-cv-en.md',
    pdf: 'ismail-karaca-cv-en.pdf',
    pdfMetni: 'Download PDF',
    oburDil: 'tr',
  },
];

const TELEFON = '+90 (0532) 295 10 80';
const EPOSTA = 'ismail@karacaismail.com';
const LINKEDIN = 'https://www.linkedin.com/in/karacaismailofficial/';
const ESKI_IZLER = ['Intellience', '2020 - 2023', 'Cover', 'Uzman', 'cdn.', 'ismailkaracaofficial', '1000+', '3000+', 'Japonca', 'Japanese'];
const YASAK_IFADELER = ['Fikir babası', 'Frappe', 'ERPNext', 'Keycloak', 'CronHR', 'titanlar.com', 'cronbi.com', 'merhaba@karacaismail.com', 'yandex.com', 'hissedar', 'girişimim', 'tailwind', 'feather'];
const GENISLIKLER = [320, 360, 375, 390, 768, 1366];
// Unvan satırı PDF metin katmanında sözcük boşluklarıyla aranır.
const UNVAN = { tr: 'Yönetici, Danışman ve Kurucu', en: 'Executive, Consultant & Founder' };
// Özet sayılar. Değerler kaynak metinden gelir, yeni bilgi değildir.
const SAYILAR = {
  tr: ['4,2 milyon avro', '1,8 milyon avro', '120+', '%34'],
  en: ['EUR 4.2 million', 'EUR 1.8 million', '120+', '34%'],
};
// Boşluk glifinin ilerlemesi yazı boyutunun bu oranından dar olamaz.
// Ölçüm: harf çifti sıkıştırması açıkken 0,1875 em, kapalıyken 0,2675 em.
const EN_DAR_BOSLUK = 0.22;

let gecen = 0;
let kalan = 0;
const kalanlar = [];
const atlananlar = [];

function denetle(ad, kosul, ayrinti = '') {
  if (kosul) {
    gecen += 1;
  } else {
    kalan += 1;
    kalanlar.push(ayrinti ? `${ad} (${ayrinti})` : ad);
    console.log(`  KALDI  ${ad}${ayrinti ? ` (${ayrinti})` : ''}`);
  }
}

const duzle = (metin) => metin.normalize('NFC').replace(/\s+/g, ' ').trim();
const sikistir = (metin) => metin.normalize('NFC').replace(/\s+/g, '');

// Kaynak özgeçmiş dosyasını okur. Görev başlıklarını, tarihleri ve bütün metin parçalarını çıkarır.
async function kaynakOku(dosya) {
  const ham = await readFile(path.join(KAYNAK_DIZINI, dosya), 'utf8');
  const satirlar = ham.split('\n').map((s) => s.trim());
  const gorevler = [];
  const parcalar = [];
  for (let i = 0; i < satirlar.length; i += 1) {
    const satir = satirlar[i];
    if (!satir) continue;
    if (satir.startsWith('### ')) {
      const baslik = satir.slice(4).split(' | ').map(duzle);
      let j = i + 1;
      while (j < satirlar.length && !satirlar[j]) j += 1;
      const ust = satirlar[j].split(' | ').map(duzle);
      gorevler.push({ baslik, tarih: ust[0], ust });
      continue;
    }
    const temiz = satir.replace(/^#+\s+/, '').replace(/^- /, '').replace(/\*\*/g, '');
    for (const parca of temiz.split(' | ')) parcalar.push(duzle(parca));
  }
  return { gorevler, parcalar };
}

// PDF dosyasını bağımlılık olmadan inceler. Sayfa sayısını, gömülü yazı tipini ve metni çıkarır.
function pdfIncele(tampon) {
  const ham = tampon.toString('latin1');
  const nesneler = new Map();
  const nesneDeseni = /(\d+) 0 obj\b([\s\S]*?)endobj/g;
  let e;
  while ((e = nesneDeseni.exec(ham))) {
    const no = Number(e[1]);
    let govde = e[2];
    let akis = null;
    const a = govde.indexOf('stream');
    if (a !== -1) {
      const sozluk = govde.slice(0, a);
      let bas = a + 'stream'.length;
      if (govde[bas] === '\r') bas += 1;
      if (govde[bas] === '\n') bas += 1;
      const son = govde.lastIndexOf('endstream');
      const veri = Buffer.from(govde.slice(bas, son), 'latin1');
      if (/\/FlateDecode/.test(sozluk)) {
        try {
          akis = zlib.inflateSync(veri).toString('latin1');
        } catch {
          akis = null;
        }
      } else {
        akis = veri.toString('latin1');
      }
      govde = sozluk;
    }
    nesneler.set(no, { sozluk: govde, akis });
  }

  let sayfa = 0;
  let gomuluYaziTipi = false;
  const yaziTipiHaritasi = new Map(); // nesne no -> Map(glif -> metin)
  const adlar = new Map(); // /F12 -> nesne no
  for (const [, n] of nesneler) {
    if (/\/Type\s*\/Page(?![a-zA-Z])/.test(n.sozluk)) sayfa += 1;
    if (/\/FontFile[23]?\b/.test(n.sozluk) || /\/Subtype\s*\/Type3/.test(n.sozluk)) gomuluYaziTipi = true;
    const adDeseni = /\/(F\d+)\s+(\d+) 0 R/g;
    let ad;
    while ((ad = adDeseni.exec(n.sozluk))) adlar.set(ad[1], Number(ad[2]));
  }
  for (const [no, n] of nesneler) {
    const tu = /\/ToUnicode\s+(\d+) 0 R/.exec(n.sozluk);
    if (!tu) continue;
    const cmap = nesneler.get(Number(tu[1]))?.akis;
    if (!cmap) continue;
    const harita = new Map();
    // Kod genişliği yazı tipine göre değişir. Type3 tek bayt, Type0 iki bayt kullanır.
    const ilkKod = /begin(?:bfchar|bfrange)\s*<([0-9A-Fa-f]+)>/.exec(cmap);
    harita.kodBoyu = ilkKod ? ilkKod[1].length : 4;
    const coz = (onaltilik) => {
      let s = '';
      for (let i = 0; i + 4 <= onaltilik.length; i += 4) s += String.fromCharCode(parseInt(onaltilik.slice(i, i + 4), 16));
      return s;
    };
    for (const blok of cmap.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) {
      for (const m of blok[1].matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g)) harita.set(parseInt(m[1], 16), coz(m[2]));
    }
    for (const blok of cmap.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
      for (const m of blok[1].matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g)) {
        const bas = parseInt(m[1], 16);
        const son = parseInt(m[2], 16);
        const ilk = parseInt(m[3], 16);
        for (let g = bas; g <= son; g += 1) harita.set(g, String.fromCodePoint(ilk + (g - bas)));
      }
    }
    yaziTipiHaritasi.set(no, harita);
  }

  // Her glif metniyle, yazı boyutuyla ve bir sonraki glife kadar yatay ilerlemesiyle tutulur.
  // Chromium her glifi ayrı yazar: "<kod> Tj", ardından "ilerleme 0 Td".
  const glifler = [];
  for (const [, n] of nesneler) {
    if (!n.akis || !/\bTf\b/.test(n.akis)) continue;
    let harita = null;
    let boyut = 0;
    let onceki = null;
    const islem = /\bBT\b|\/(F\d+)\s+([\d.]+)\s+Tf|(-?[\d.]+)\s+(-?[\d.]+)\s+Td|<([0-9A-Fa-f]+)>\s*Tj|\[((?:[^\]])*)\]\s*TJ/g;
    let m;
    const yaz = (onaltilik) => {
      if (!harita) return;
      const boy = harita.kodBoyu;
      for (let i = 0; i + boy <= onaltilik.length; i += boy) {
        onceki = { metin: harita.get(parseInt(onaltilik.slice(i, i + boy), 16)) ?? '', boyut, ilerleme: null };
        glifler.push(onceki);
      }
    };
    while ((m = islem.exec(n.akis))) {
      if (m[0] === 'BT') onceki = null;
      else if (m[1]) {
        harita = yaziTipiHaritasi.get(adlar.get(m[1])) || null;
        boyut = Number(m[2]);
      } else if (m[3] !== undefined) {
        if (onceki && Number(m[4]) === 0) onceki.ilerleme = Number(m[3]);
        onceki = null;
      } else if (m[5]) yaz(m[5]);
      else if (m[6]) {
        for (const p of m[6].matchAll(/<([0-9A-Fa-f]+)>/g)) yaz(p[1]);
        onceki = null;
      }
    }
  }
  const metin = glifler.map((g) => g.metin).join('');
  return { sayfa, gomuluYaziTipi, metin: metin.normalize('NFC'), glifler };
}

// Verilen ifadenin PDF'teki boşluk gliflerini ölçer. En dar boşluğun yazı boyutuna oranını döner.
// İfade bulunamazsa ya da ilerleme okunamazsa null döner. O zaman denetim kalır, uydurma sonuç üretmez.
function pdfBoslukOrani(p, ifade) {
  let ham = '';
  const bas = [];
  for (let i = 0; i < p.glifler.length; i += 1) {
    for (let k = 0; k < p.glifler[i].metin.length; k += 1) bas.push(i);
    ham += p.glifler[i].metin;
  }
  const yer = ham.indexOf(ifade);
  if (yer === -1) return null;
  let enDar = Infinity;
  for (let k = yer; k < yer + ifade.length; k += 1) {
    if (ham[k] !== ' ') continue;
    const g = p.glifler[bas[k]];
    if (g.ilerleme === null || !g.boyut) return null;
    enDar = Math.min(enDar, g.ilerleme / g.boyut);
  }
  return Number.isFinite(enDar) ? enDar : null;
}

async function sayfaDenetle(tarayiciAdi, tarayici, sunucu, dil, kaynak) {
  const on = `[${tarayiciAdi}/${dil.kod}]`;
  const adres = sunucu.url + dil.yol;

  // 1. Yapı, içerik ve ağ.
  const baglam = await tarayici.newContext({ viewport: { width: 1366, height: 800 } });
  const sayfa = await baglam.newPage();
  const disIstekler = [];
  const hataliYanitlar = [];
  sayfa.on('request', (r) => {
    const u = r.url();
    if (!u.startsWith(sunucu.kok) && !u.startsWith('data:') && !u.startsWith('about:')) disIstekler.push(u);
  });
  sayfa.on('response', (r) => {
    if (r.status() >= 400) hataliYanitlar.push(`${r.status()} ${r.url()}`);
  });
  const yanit = await sayfa.goto(adres, { waitUntil: 'load' });
  denetle(`${on} sayfa 200 döner`, yanit && yanit.status() === 200);
  await sayfa.evaluate(() => document.fonts.ready);

  const html = await sayfa.content();
  const metin = duzle(await sayfa.evaluate(() => document.body.textContent));
  const anaMetin = duzle(await sayfa.evaluate(() => document.querySelector('main')?.textContent || ''));

  denetle(`${on} html lang doğru`, (await sayfa.getAttribute('html', 'lang')) === dil.kod);
  denetle(`${on} tek h1`, (await sayfa.locator('h1').count()) === 1);
  denetle(`${on} h1 addır`, duzle((await sayfa.locator('h1').first().textContent().catch(() => '')) || '') === 'İsmail Karaca');
  denetle(`${on} main bölgesi var`, (await sayfa.locator('main').count()) === 1);
  denetle(`${on} bölümler h2`, (await sayfa.locator('main h2').count()) >= 8);
  denetle(`${on} başlık sırası atlamıyor`, await sayfa.evaluate(() => {
    let onceki = 0;
    for (const b of document.querySelectorAll('h1,h2,h3,h4,h5,h6')) {
      const d = Number(b.tagName[1]);
      if (d > onceki + 1) return false;
      onceki = d;
    }
    return true;
  }));
  denetle(`${on} atlama bağlantısı main bölgesine gider`, await sayfa.evaluate(() => {
    const ilk = document.querySelector('a[href^="#"]');
    const hedef = ilk && document.getElementById(ilk.getAttribute('href').slice(1));
    return !!hedef && (hedef.tagName === 'MAIN' || !!hedef.closest('main'));
  }));
  denetle(`${on} title dolu`, (await sayfa.title()).includes('İsmail Karaca'));
  const aciklama = await sayfa.locator('meta[name="description"]').getAttribute('content').catch(() => null);
  denetle(`${on} meta description dolu`, !!aciklama && aciklama.length >= 50);
  for (const h of ['tr', 'en']) {
    denetle(`${on} hreflang ${h} var`, (await sayfa.locator(`link[rel="alternate"][hreflang="${h}"]`).count()) === 1);
  }

  // İletişim.
  denetle(`${on} telefon bağlantısı`, (await sayfa.locator('a[href="tel:+905322951080"]').count()) >= 1);
  denetle(`${on} telefon metni açık`, metin.includes(TELEFON));
  denetle(`${on} WhatsApp bağlantısı`, (await sayfa.locator('a[href="https://wa.me/905322951080"]').count()) >= 1);
  denetle(`${on} e-posta bağlantısı`, (await sayfa.locator(`a[href="mailto:${EPOSTA}"]`).count()) >= 1);
  denetle(`${on} e-posta metni açık`, metin.includes(EPOSTA));
  denetle(`${on} LinkedIn bağlantısı doğru`, (await sayfa.locator(`a[href="${LINKEDIN}"]`).count()) >= 1);
  for (const b of ['https://karacaismail.com', 'https://github.com/karacaismail', 'https://www.behance.net/karacaismail']) {
    denetle(`${on} bağlantı ${b}`, (await sayfa.locator(`a[href="${b}"], a[href="${b}/"]`).count()) >= 1);
  }
  denetle(`${on} konum yazılı`, metin.includes(dil.kod === 'tr' ? 'İstanbul, Türkiye' : 'Istanbul, Türkiye'));

  // Bölüm gezinmesi. Bağlantılar sayfadaki başlıklara gider.
  const gezinme = await sayfa.evaluate(() => {
    const kap = document.querySelector('main nav');
    const baglar = kap ? [...kap.querySelectorAll('a[href^="#"]')] : [];
    return {
      adli: !!kap && (kap.hasAttribute('aria-label') || !!document.getElementById(kap.getAttribute('aria-labelledby') || '')),
      adet: baglar.length,
      kirik: baglar.filter((a) => !document.querySelector(`main h2[id="${a.getAttribute('href').slice(1)}"]`)).map((a) => a.getAttribute('href')),
    };
  });
  denetle(`${on} bölüm gezinmesi adlı bir nav öğesidir`, gezinme.adli);
  denetle(`${on} bölüm gezinmesinde en az 5 bağlantı`, gezinme.adet >= 5, `${gezinme.adet}`);
  denetle(`${on} bölüm bağlantıları başlıklara gider`, gezinme.adet > 0 && gezinme.kirik.length === 0, gezinme.kirik.join(' '));
  // Gezinme, iletişim dışındaki bütün bölümleri gösterir. Okur hiçbir bölümü kaçırmaz.
  const eksikBolum = await sayfa.evaluate(() => {
    const hedefler = new Set([...document.querySelectorAll('main nav a[href^="#"]')].map((a) => a.getAttribute('href').slice(1)));
    return [...document.querySelectorAll('main section > h2[id]')].map((h) => h.id).filter((k) => k !== 'iletisim' && !hedefler.has(k));
  });
  denetle(`${on} bölüm gezinmesi bütün bölümleri içerir`, eksikBolum.length === 0, eksikBolum.join(' '));
  if (dil.kod === 'tr') denetle(`${on} güncelleme tarihi gün adıyla yazılı`, metin.includes('31 Aralık 2026 Perşembe günü'));
  denetle(`${on} başa dönüş bağlantısı var`, await sayfa.evaluate(() => {
    const b = document.querySelector('footer a[href^="#"]');
    return !!b && !!document.getElementById(b.getAttribute('href').slice(1));
  }));

  // Özet sayılar. Dört değer ayrı ayrı taranır.
  const sayilar = (await sayfa.locator('main .sayilar li').allTextContents()).map(duzle);
  denetle(`${on} özet sayılar dört maddedir`, sayilar.length === 4, `${sayilar.length}`);
  for (const d of SAYILAR[dil.kod]) denetle(`${on} özet sayı: ${d}`, sayilar.filter((m) => m.startsWith(d)).length === 1);

  // Geniş ekran yerleşimi. Bölüm adı solda, içerik sağda. Tarih kurum satırında sağdadır.
  const genis = await sayfa.evaluate(() => {
    const k = (o) => o.getBoundingClientRect();
    const bolumler = [...document.querySelectorAll('main section')];
    const yanyana = bolumler.filter((b) => {
      const h = b.querySelector('h2');
      return h && h.nextElementSibling && k(h).right <= k(h.nextElementSibling).left + 0.5;
    }).length;
    const gorevler = [...document.querySelectorAll('.gorev')];
    const tarihSagda = gorevler.filter((g) => {
      const h = g.querySelector('h3');
      const t = g.querySelector('.tarih');
      return h && t && k(t).top < k(h).bottom && k(t).right > k(h).left + k(h).width / 2 && Math.abs(k(t).right - k(g).right) < 1;
    }).length;
    const ikiSatir = [...document.querySelectorAll('.iletisim a')].filter((a) => k(a).height > 50).map((a) => a.textContent.trim());
    const gruplar = [...document.querySelectorAll('.iletisim dl')].map((d) => Math.round(k(d).top));
    return { bolum: bolumler.length, yanyana, gorev: gorevler.length, tarihSagda, ikiSatir, gruplar };
  });
  denetle(`${on} 1366 px bölüm adı içeriğin solunda`, genis.bolum >= 8 && genis.yanyana === genis.bolum, `${genis.yanyana}/${genis.bolum}`);
  denetle(`${on} 1366 px tarih kurum satırında sağda`, genis.gorev >= 8 && genis.tarihSagda === genis.gorev, `${genis.tarihSagda}/${genis.gorev}`);
  denetle(`${on} 1366 px iletişim iki grup yan yana`, genis.gruplar.length === 2 && genis.gruplar[0] === genis.gruplar[1], genis.gruplar.join(' '));
  denetle(`${on} 1366 px iletişim bağlantıları tek satır`, genis.ikiSatir.length === 0, genis.ikiSatir.join(', '));

  // Eski içerik ve yasak ifadeler.
  for (const iz of ESKI_IZLER) denetle(`${on} eski iz yok: ${iz}`, !html.includes(iz));
  for (const y of YASAK_IFADELER) denetle(`${on} yasak ifade yok: ${y}`, !html.toLowerCase().includes(y.toLowerCase()));
  denetle(`${on} emoji yok`, !/\p{Extended_Pictographic}/u.test(html.replace(/[©®™]/g, '')));
  denetle(`${on} img, select ve iframe yok`, (await sayfa.locator('img, select, iframe').count()) === 0);
  // Betik dosyası yalnız depodaki cv.js olabilir. Dış betik yoktur.
  const betikler = await sayfa.evaluate(() => [...document.scripts].filter((b) => b.src).map((b) => b.src));
  denetle(`${on} betik dosyası yalnız depodaki cv.js`, betikler.length === 1 && betikler[0] === `${sunucu.url}cv.js`, betikler.join(' '));
  denetle(`${on} Turksab unvanı kısaltmasız`, anaMetin.includes('Chief Philosophy Officer') && !/\bCPO\b/.test(anaMetin));

  // Kaynak özgeçmişle birebir içerik.
  const h3ler = (await sayfa.locator('main h3').allTextContents()).map(duzle);
  for (const g of kaynak.gorevler) {
    denetle(`${on} görev başlığı h3: ${g.baslik.join(' | ')}`, h3ler.some((h) => g.baslik.every((p) => h.includes(p))));
    denetle(`${on} tarih: ${g.tarih}`, anaMetin.includes(g.tarih));
    for (const p of g.ust.slice(1)) denetle(`${on} görev notu: ${p}`, anaMetin.includes(p));
  }
  let eksik = 0;
  for (const p of kaynak.parcalar) {
    if (!metin.includes(p)) {
      eksik += 1;
      denetle(`${on} kaynak metni sayfada`, false, p.slice(0, 70));
    }
  }
  denetle(`${on} kaynak metninin tamamı sayfada (${kaynak.parcalar.length} parça)`, eksik === 0);
  denetle(`${on} time öğesi var`, (await sayfa.locator('main time[datetime]').count()) >= 5);
  denetle(`${on} güncel görevde bitiş tarihi yok`, await sayfa.evaluate(() => {
    const ilk = document.querySelector('main h3');
    const kutu = ilk && ilk.parentElement;
    return !!kutu && kutu.querySelectorAll('time').length === 1;
  }));

  // JSON-LD.
  const jsonld = await sayfa.locator('script[type="application/ld+json"]').first().textContent().catch(() => null);
  let kisi = null;
  try {
    kisi = JSON.parse(jsonld);
  } catch {
    kisi = null;
  }
  denetle(`${on} JSON-LD Person`, !!kisi && kisi['@type'] === 'Person' && kisi.name === 'İsmail Karaca' && kisi.url === 'https://karacaismail.com');
  denetle(`${on} JSON-LD jobTitle dolu`, !!kisi && typeof kisi.jobTitle === 'string' && kisi.jobTitle.length > 5);
  if (dil.kod === 'tr') denetle(`${on} JSON-LD jobTitle`, !!kisi && kisi.jobTitle === 'Yönetici, danışman ve kurucu');
  denetle(`${on} JSON-LD sameAs üç profil`, !!kisi && Array.isArray(kisi.sameAs) && kisi.sameAs.length === 3 && kisi.sameAs.includes(LINKEDIN));

  // Yazı tipi ve boyut.
  const yazi = await sayfa.evaluate(() => {
    const govde = getComputedStyle(document.body);
    let enKucuk = Infinity;
    let enKucukOge = '';
    const ilkAileler = new Set();
    for (const oge of document.body.querySelectorAll('*')) {
      if (['SCRIPT', 'STYLE'].includes(oge.tagName)) continue;
      const kendiMetni = [...oge.childNodes].some((d) => d.nodeType === 3 && d.textContent.trim());
      if (!kendiMetni) continue;
      const s = getComputedStyle(oge);
      ilkAileler.add(s.fontFamily.split(',')[0].trim().replace(/["']/g, ''));
      const b = parseFloat(s.fontSize);
      if (b < enKucuk) {
        enKucuk = b;
        enKucukOge = `${oge.tagName}.${oge.className}`;
      }
    }
    return {
      govdeBoyut: parseFloat(govde.fontSize),
      kokBoyut: parseFloat(getComputedStyle(document.documentElement).fontSize),
      ilkAile: govde.fontFamily.split(',')[0].trim().replace(/["']/g, ''),
      ilkAileler: [...ilkAileler],
      enKucuk,
      enKucukOge,
      yuklu: document.fonts.check('400 16px Outfit', 'İsmail Karaca ğüşöçı') && document.fonts.check('600 16px Outfit', 'İŞĞ'),
      yukluYuz: [...document.fonts].filter((f) => f.status === 'loaded' && /Outfit/.test(f.family)).length,
    };
  });
  denetle(`${on} gövde en az 16 px`, yazi.govdeBoyut >= 16, `${yazi.govdeBoyut}`);
  denetle(`${on} html yazı boyutu küçültülmemiş`, yazi.kokBoyut >= 16, `${yazi.kokBoyut}`);
  denetle(`${on} en küçük yazı en az 14 px`, yazi.enKucuk >= 14, `${yazi.enKucuk} ${yazi.enKucukOge}`);
  denetle(`${on} ilk font-family Outfit`, yazi.ilkAile === 'Outfit', yazi.ilkAile);
  denetle(`${on} bütün metinlerde ilk aile Outfit`, yazi.ilkAileler.every((a) => a === 'Outfit'), yazi.ilkAileler.join(','));
  denetle(`${on} Outfit gerçekten yüklü`, yazi.yuklu && yazi.yukluYuz >= 2, `yüklü yüz: ${yazi.yukluYuz}`);

  // PDF bağlantısı.
  const pdfBag = sayfa.locator(`a[download][href$="${dil.pdf}"]`);
  denetle(`${on} PDF bağlantısı var ve download taşır`, (await pdfBag.count()) === 1);
  if ((await pdfBag.count()) === 1) {
    denetle(`${on} PDF düğme metni dosya türünü söyler`, duzle(await pdfBag.textContent()).includes('PDF'));
    const kutu = await pdfBag.boundingBox();
    denetle(`${on} PDF düğmesi ilk ekranda`, !!kutu && kutu.y + kutu.height <= 800 && kutu.y >= 0);
    const pdfAdres = await pdfBag.evaluate((a) => a.href);
    const pdfYanit = await baglam.request.get(pdfAdres);
    denetle(`${on} PDF 200 döner`, pdfYanit.status() === 200, `${pdfYanit.status()}`);
    denetle(`${on} PDF türü application/pdf`, (pdfYanit.headers()['content-type'] || '').startsWith('application/pdf'));
    if (pdfYanit.status() === 200) {
      const tampon = await pdfYanit.body();
      denetle(`${on} PDF imzası`, tampon.subarray(0, 5).toString('latin1') === '%PDF-');
      const p = pdfIncele(tampon);
      denetle(`${on} PDF en çok 2 sayfa`, p.sayfa >= 1 && p.sayfa <= 2, `${p.sayfa} sayfa`);
      denetle(`${on} PDF gömülü yazı tipi taşır`, p.gomuluYaziTipi);
      const s = sikistir(p.metin);
      // Ad boşluğuyla aranır. Boşluk silinirse bitişik yazılmış ad fark edilmez.
      denetle(`${on} PDF metni seçilebilir, ad boşluğuyla geçer`, p.metin.includes('İsmail Karaca'), `çözülen metin ${s.length} karakter`);
      denetle(`${on} PDF içinde telefon ve e-posta`, s.includes(sikistir(TELEFON)) && s.includes(EPOSTA));
      denetle(`${on} PDF içinde düğme metni yok`, !s.includes(sikistir(dil.pdfMetni)));
      // Unvan satırı boşluklarıyla aranır. Glif akışı boşluğu her durumda taşır.
      // Asıl hatayı boşluğun genişliği gösterir. Dar boşlukta metin okuyucular sözcükleri birleştirir.
      denetle(`${on} PDF metninde unvan satırı boşluklarıyla geçer`, p.metin.includes(UNVAN[dil.kod]));
      const oran = pdfBoslukOrani(p, UNVAN[dil.kod]);
      denetle(`${on} PDF unvan satırında sözcük boşluğu dar değil`, oran !== null && oran >= EN_DAR_BOSLUK, `en dar boşluk ${oran === null ? 'ölçülemedi' : oran.toFixed(4)} em`);
      for (const d of SAYILAR[dil.kod]) denetle(`${on} PDF özet sayı: ${d}`, s.includes(sikistir(d)));
      const son = kaynak.gorevler.at(-1);
      denetle(`${on} PDF son görevi içerir`, son.baslik.every((b) => s.includes(sikistir(b))));
      if (!sayfaDenetle.pdfBilgi) sayfaDenetle.pdfBilgi = {};
      sayfaDenetle.pdfBilgi[dil.kod] = p.sayfa;
    }
  }

  // Dil bağlantısı. Düz bağlantıdır ve öbür sayfa açılır.
  const dilBag = sayfa.locator(`a[hreflang="${dil.oburDil}"]`).first();
  denetle(`${on} öbür dile bağlantı var`, (await dilBag.count()) === 1);
  if ((await dilBag.count()) === 1) {
    const hedef = await dilBag.evaluate((a) => a.href);
    const beklenen = sunucu.url + (dil.oburDil === 'en' ? 'en/' : '');
    denetle(`${on} dil bağlantısı göreli ve doğru`, hedef === beklenen, hedef);
  }

  // Dokunma alanı. Bütün bağlantılar en az 44 px yüksektir.
  const kucukHedef = await sayfa.evaluate(() =>
    [...document.querySelectorAll('a')]
      .filter((a) => a.getClientRects().length && getComputedStyle(a).position !== 'absolute')
      .filter((a) => a.getBoundingClientRect().height < 44)
      .map((a) => `${a.textContent.trim()}:${Math.round(a.getBoundingClientRect().height)}`),
  );
  denetle(`${on} dokunma alanı en az 44 px`, kucukHedef.length === 0, kucukHedef.join(', '));

  // Hareket kuralları.
  const hareket = await sayfa.evaluate(() => {
    const sorun = [];
    for (const oge of document.querySelectorAll('*')) {
      const s = getComputedStyle(oge);
      if (s.transitionDuration.split(',').every((d) => parseFloat(d) === 0)) continue;
      if (s.transitionProperty.split(',').some((p) => p.trim() === 'all')) sorun.push(`all:${oge.tagName}`);
      for (const f of s.transitionTimingFunction.match(/cubic-bezier\([^)]*\)|[a-z-]+(\([^)]*\))?/g) || []) {
        if (f.replace(/\s/g, '') !== 'cubic-bezier(0.65,0,0.35,1)') sorun.push(`${f}:${oge.tagName}`);
      }
    }
    return sorun;
  });
  denetle(`${on} geçiş eğrisi ve transition kuralı`, hareket.length === 0, hareket.slice(0, 3).join(' '));

  denetle(`${on} dış alan adına istek yok`, disIstekler.length === 0, disIstekler.slice(0, 3).join(' '));
  denetle(`${on} hatalı yanıt yok`, hataliYanitlar.length === 0, hataliYanitlar.slice(0, 3).join(' '));

  // Baskı görünümü.
  await sayfa.emulateMedia({ media: 'print' });
  const baski = await sayfa.evaluate(() => {
    const gizli = (s) => [...document.querySelectorAll(s)].every((o) => !o.getClientRects().length);
    return {
      dugmeGizli: gizli('a[download]'),
      dilGizli: gizli('a[hreflang]'),
      atlaGizli: gizli('a[href^="#"]'),
      telefonGorunur: !!document.querySelector('a[href^="tel:"]').getClientRects().length,
      unvanSikistirma: getComputedStyle(document.querySelector('.unvan')).fontKerning,
      unvanSozcuk: parseFloat(getComputedStyle(document.querySelector('.unvan')).wordSpacing),
      gezinmeGizli: gizli('main nav'),
      kopyaGizli: gizli('button'),
      bolunmez: [...document.querySelectorAll('.bolunmez')].every((o) => getComputedStyle(o).whiteSpace === 'nowrap'),
    };
  });
  denetle(`${on} baskıda düğme ve dil bağlantısı gizli`, baski.dugmeGizli && baski.dilGizli && baski.atlaGizli);
  denetle(`${on} baskıda iletişim görünür`, baski.telefonGorunur);
  denetle(`${on} baskıda gezinme ve kopyalama düğmesi gizli`, baski.gezinmeGizli && baski.kopyaGizli);
  denetle(`${on} baskıda bölünmez terim satır sonunda bölünmez`, baski.bolunmez);
  // Harf çifti sıkıştırması PDF metin katmanında unvan satırının sözcük boşluğunu yutar.
  denetle(`${on} baskıda unvan satırı sözcük boşluğunu korur`, baski.unvanSikistirma === 'none' && baski.unvanSozcuk > 0, `${baski.unvanSikistirma} ${baski.unvanSozcuk}`);
  await sayfa.emulateMedia({ media: 'screen' });
  await baglam.close();

  // 2. Genişlikler ve metin büyütme.
  for (const genislik of GENISLIKLER) {
    const b = await tarayici.newContext({ viewport: { width: genislik, height: 800 } });
    const s = await b.newPage();
    await s.goto(adres, { waitUntil: 'load' });
    await s.evaluate(() => document.fonts.ready);
    const o = await s.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
    denetle(`${on} ${genislik} px yatay taşma yok`, o.sw <= o.iw, `${o.sw} > ${o.iw}`);
    if (genislik === 320) {
      const dar = await s.evaluate(() => {
        const tasan = [...document.querySelectorAll('body *')]
          .filter((e) => e.getClientRects().length && getComputedStyle(e).position !== 'absolute')
          .filter((e) => e.getBoundingClientRect().right > window.innerWidth + 0.5)
          .map((e) => e.tagName);
        const kucuk = [...document.querySelectorAll('a')]
          .filter((a) => a.getClientRects().length && getComputedStyle(a).position !== 'absolute')
          .filter((a) => a.getBoundingClientRect().height < 44).length;
        return { tasan, kucuk };
      });
      denetle(`${on} 320 px hiçbir öğe sağdan taşmıyor`, dar.tasan.length === 0, dar.tasan.slice(0, 4).join(','));
      denetle(`${on} 320 px dokunma alanı en az 44 px`, dar.kucuk === 0);
      const altAlta = await s.evaluate(() => {
        const k = (o) => o.getBoundingClientRect();
        const g = document.querySelector('.gorev');
        const h2 = document.querySelector('main section h2');
        return {
          tarih: k(g.querySelector('.tarih')).top >= k(g.querySelector('h3')).bottom - 0.5,
          baslik: k(h2).bottom <= k(h2.nextElementSibling).top + 0.5,
        };
      });
      denetle(`${on} 320 px tarih kurumun altında, bölüm adı içeriğin üstünde`, altAlta.tarih && altAlta.baslik, JSON.stringify(altAlta));
      await s.addStyleTag({ content: 'html{font-size:200% !important}' });
      const o2 = await s.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth, b: parseFloat(getComputedStyle(document.body).fontSize) }));
      denetle(`${on} 320 px + %200 yazı gerçekten büyüdü`, o2.b >= 32, `${o2.b}`);
      denetle(`${on} 320 px + %200 yazı yatay taşma yok`, o2.sw <= o2.iw, `${o2.sw} > ${o2.iw}`);
    }
    if (GORUNTU_DIZINI && tarayiciAdi === 'chromium' && (genislik === 320 || genislik === 1366)) {
      await s.reload({ waitUntil: 'load' });
      await s.evaluate(() => document.fonts.ready);
      await s.screenshot({ path: path.join(GORUNTU_DIZINI, `mycv-${dil.kod}-${genislik}.png`), fullPage: true });
      if (dil.kod === 'tr') {
        await s.setViewportSize(genislik === 320 ? { width: 320, height: 700 } : { width: 1366, height: 800 });
        await s.screenshot({ path: path.join(GORUNTU_DIZINI, `mycv-tr-ilk-ekran-${genislik}.png`) });
      }
    }
    await b.close();
  }

  // 3. Odak göstergesi ve klavye modu.
  const ob = await tarayici.newContext({ viewport: { width: 1366, height: 800 } });
  const os = await ob.newPage();
  await os.goto(adres, { waitUntil: 'load' });
  denetle(`${on} klavye modu kapalı başlar`, !(await os.evaluate(() => document.documentElement.hasAttribute('data-klavye'))));
  const odakBilgisi = () =>
    os.evaluate(() => {
      const o = document.activeElement;
      const s = getComputedStyle(o);
      return {
        etiket: o.tagName,
        metin: o.textContent.trim().slice(0, 30),
        outline: s.outlineStyle,
        golge: s.boxShadow,
        cizgi: s.textDecorationLine,
        kalinlik: s.textDecorationThickness,
        mod: document.documentElement.hasAttribute('data-klavye'),
      };
    });
  let sekme = 'Tab';
  await os.keyboard.press(sekme);
  let odak = await odakBilgisi();
  if (odak.etiket === 'BODY') {
    // Bazı WebKit kurulumları bağlantılara yalnız Alt+Tab ile gider.
    sekme = 'Alt+Tab';
    await os.keyboard.press(sekme);
    odak = await odakBilgisi();
  }
  denetle(`${on} ilk Tab atlama bağlantısına gider`, odak.etiket === 'A', odak.etiket);
  denetle(`${on} Tab klavye modunu açar`, odak.mod);
  denetle(`${on} atlama bağlantısı odakta görünür`, await os.evaluate(() => {
    const k = document.activeElement.getBoundingClientRect();
    return k.width > 40 && k.height >= 44 && k.top >= 0 && k.left >= 0;
  }));
  for (let i = 0; i < 4; i += 1) {
    if (i > 0) {
      await os.keyboard.press(sekme);
      odak = await odakBilgisi();
    }
    denetle(`${on} odak ${i + 1} (${odak.metin}): outline yok`, odak.outline === 'none', odak.outline);
    denetle(`${on} odak ${i + 1}: çevreyi saran gölge yok`, odak.golge === 'none', odak.golge);
    denetle(`${on} odak ${i + 1}: alt çizgi göstergesi 3 px`, odak.cizgi.includes('underline') && odak.kalinlik === '3px', `${odak.cizgi} ${odak.kalinlik}`);
  }
  await os.keyboard.press(`Shift+${sekme}`);
  denetle(`${on} Shift+Tab modu korur`, (await odakBilgisi()).mod);

  // İşaretçi modu kapatır. Tıklanan bağlantıda gösterge çıkmaz.
  await os.evaluate(() => document.addEventListener('click', (e) => e.preventDefault(), true));
  const tel = os.locator('a[href^="tel:"]').first();
  await tel.click();
  const tik = await tel.evaluate((a) => {
    const s = getComputedStyle(a);
    return { kalinlik: s.textDecorationThickness, outline: s.outlineStyle, golge: s.boxShadow, mod: document.documentElement.hasAttribute('data-klavye') };
  });
  denetle(`${on} fare klavye modunu kapatır`, !tik.mod);
  denetle(`${on} fareyle tıklayınca gösterge yok`, tik.kalinlik !== '3px' && tik.outline === 'none' && tik.golge === 'none', JSON.stringify(tik));

  // Kopyalama düğmesi. Klavye modunda koddan taşınan odak göstergeyi korur.
  await os.keyboard.press(sekme);
  const kopyaOdak = await os.evaluate(() => {
    const d = document.querySelector('button[data-kopya]');
    if (!d) return null;
    d.focus();
    const s = getComputedStyle(d);
    const y = getComputedStyle(d.querySelector('.kopya-ad'));
    return { mod: document.documentElement.hasAttribute('data-klavye'), outline: s.outlineStyle, golge: s.boxShadow, cizgi: y.textDecorationLine, kalinlik: y.textDecorationThickness };
  });
  denetle(`${on} kopyalama düğmesi odakta halkasız, 3 px alt çizgili`, !!kopyaOdak && kopyaOdak.mod && kopyaOdak.outline === 'none' && kopyaOdak.golge === 'none' && kopyaOdak.cizgi.includes('underline') && kopyaOdak.kalinlik === '3px', JSON.stringify(kopyaOdak));
  await ob.close();

  // E-posta adresini kopyalama. Pano izni yalnız Chromium'da verilebilir.
  const kb = await tarayici.newContext({ viewport: { width: 390, height: 800 }, ...(tarayiciAdi === 'chromium' ? { permissions: ['clipboard-read', 'clipboard-write'] } : {}) });
  const ks = await kb.newPage();
  await ks.goto(adres, { waitUntil: 'load' });
  const kopya = ks.locator('button[data-kopya]');
  denetle(`${on} kopyalama düğmesi görünür ve adlı`, (await kopya.count()) === 1 && (await kopya.isVisible()) && ((await kopya.getAttribute('aria-label')) || '').length > 5);
  if ((await kopya.count()) === 1 && (await kopya.isVisible())) {
    const once = await kopya.boundingBox();
    denetle(`${on} kopyalama düğmesi dokunma alanı en az 44 px`, !!once && once.height >= 44, `${once && once.height}`);
    denetle(`${on} kopyalama öncesi durum bölgesi boş`, duzle(await ks.locator('[role="status"]').first().textContent()) === '');
    await kopya.click();
    // Durum iletisi bir sonraki karede yazılır. Denetim iletiyi bekler.
    await ks.waitForFunction(() => document.querySelector('button[data-kopya]').hasAttribute('data-durum') && document.querySelector('[role="status"]').textContent.trim() !== '', null, { timeout: 5000 }).catch(() => {});
    const durum = await kopya.getAttribute('data-durum');
    const ileti = duzle(await ks.locator('[role="status"]').first().textContent());
    denetle(`${on} kopyalama sonucu bildirilir`, (durum === 'tamam' || durum === 'hata') && ileti.length > 5, `${durum} "${ileti}"`);
    const sonra = await kopya.boundingBox();
    denetle(`${on} kopyalama düğmesinin kutusu oynamaz`, !!sonra && Math.abs(sonra.width - once.width) < 0.5 && Math.abs(sonra.height - once.height) < 0.5 && Math.abs(sonra.x - once.x) < 0.5);
    if (tarayiciAdi === 'chromium') {
      denetle(`${on} kopyalama başarılı`, durum === 'tamam', `${durum}`);
      denetle(`${on} panoda e-posta adresi var`, (await ks.evaluate(() => navigator.clipboard.readText())) === EPOSTA);
    } else {
      atlananlar.push(`${on} pano içeriği okunmadı. Pano izni yalnız Chromium'da verilebiliyor.`);
    }
  }
  await kb.close();

  // Kopyalama başarısız olursa gören kullanıcı da ne yapacağını okur.
  const hb = await tarayici.newContext({ viewport: { width: 320, height: 800 } });
  await hb.addInitScript(() => {
    let sayi = 0;
    const sahte = { writeText: () => (sayi++ === 0 ? Promise.reject(new Error('izin yok')) : Promise.resolve()) };
    Object.defineProperty(Navigator.prototype, 'clipboard', { configurable: true, get: () => sahte });
  });
  const hs = await hb.newPage();
  await hs.goto(adres, { waitUntil: 'load' });
  const hk = hs.locator('button[data-kopya]');
  if ((await hk.count()) === 1 && (await hk.isVisible())) {
    await hk.click();
    await hs.waitForFunction(() => document.querySelector('[role="status"]').textContent.trim() !== '', null, { timeout: 5000 }).catch(() => {});
    const hata = await hs.evaluate(() => {
      const d = document.querySelector('[role="status"]');
      const k = d.getBoundingClientRect();
      const s = getComputedStyle(d);
      return { durum: document.querySelector('button[data-kopya]').getAttribute('data-durum'), metin: d.textContent.trim(), en: k.width, boy: k.height, yazi: parseFloat(s.fontSize), kirpma: s.clipPath, sw: document.documentElement.scrollWidth, iw: window.innerWidth };
    });
    denetle(`${on} kopyalama hatası görünür metinle açıklanır`, hata.durum === 'hata' && hata.metin.length > 20 && hata.en > 100 && hata.boy >= 14 && hata.kirpma === 'none' && hata.yazi >= 14, JSON.stringify(hata));
    denetle(`${on} kopyalama hatasında 320 px yatay taşma yok`, hata.sw <= hata.iw, `${hata.sw} > ${hata.iw}`);
    // Durum yazısı görünürken de görünen yazı erişilebilir adın içinde geçer (WCAG 2.5.3).
    const adOlc = async (s) => s.evaluate(() => {
      const d = document.querySelector('button[data-kopya]');
      const g = [...d.querySelectorAll('.kopya-yuz > span')].filter((e) => getComputedStyle(e).visibility !== 'hidden' && getComputedStyle(e).opacity !== '0' && e.getClientRects().length).map((e) => e.textContent.trim());
      return { gorunen: g, ad: d.getAttribute('aria-label') || '', durum: d.getAttribute('data-durum') };
    });
    const hataAd = await adOlc(hs);
    denetle(`${on} hata yazısı görünürken düğme adı o yazıyı içerir`, hataAd.durum === 'hata' && hataAd.gorunen.length === 1 && hataAd.ad.includes(hataAd.gorunen[0]), JSON.stringify(hataAd));
    // Hata açıklaması kendiliğinden kaybolmaz. Yavaş okuyan kişi de bitirir.
    const ilkUst = await hs.evaluate(() => document.querySelector('main nav').getBoundingClientRect().top + window.scrollY);
    await hs.waitForTimeout(6000);
    const kalici = await hs.evaluate(() => {
      const d = document.querySelector('[role="status"]');
      const g = [...document.querySelectorAll('button[data-kopya] .kopya-yuz > span')].filter((s) => getComputedStyle(s).visibility !== 'hidden' && getComputedStyle(s).opacity !== '0' && s.getClientRects().length).map((s) => s.textContent.trim());
      return { gorunen: g, ad: document.querySelector('button[data-kopya]').getAttribute('aria-label'), durum: document.querySelector('button[data-kopya]').getAttribute('data-durum'), metin: d.textContent.trim(), boy: d.getBoundingClientRect().height, ust: document.querySelector('main nav').getBoundingClientRect().top + window.scrollY };
    });
    denetle(`${on} kopyalama hatası açıklaması 6 saniye sonra da görünür`, kalici.metin.length > 20 && kalici.boy >= 14, JSON.stringify(kalici));
    // Düğme eski yazısına döner. Görünen yazı erişilebilir adın içinde geçer.
    denetle(`${on} hata sonrası düğme yeniden deneme yazısına döner`, kalici.durum === null && kalici.gorunen.length === 1 && kalici.ad.toLocaleLowerCase(dil.kod).includes(kalici.gorunen[0].toLocaleLowerCase(dil.kod)), JSON.stringify(kalici));
    // Yeni deneme başarılı olunca hata açıklaması kalkar.
    await hk.click();
    await hs.waitForFunction(() => document.querySelector('button[data-kopya]').getAttribute('data-durum') === 'tamam', null, { timeout: 5000 }).catch(() => {});
    const tekrar = await hs.evaluate(() => { const d = document.querySelector('[role="status"]'); return { durum: document.querySelector('button[data-kopya]').getAttribute('data-durum'), boy: d.getBoundingClientRect().height, sinif: d.className }; });
    const tamamAd = await adOlc(hs);
    denetle(`${on} başarı yazısı görünürken düğme adı o yazıyı içerir`, tamamAd.durum === 'tamam' && tamamAd.gorunen.length === 1 && tamamAd.ad.includes(tamamAd.gorunen[0]), JSON.stringify(tamamAd));
    denetle(`${on} başarılı yeni deneme hata açıklamasını kaldırır`, tekrar.durum === 'tamam' && tekrar.boy <= 1 && tekrar.sinif.includes('gizli'), JSON.stringify(tekrar));
    denetle(`${on} hata açıklaması altındaki içeriği ikinci kez kaydırmaz`, Math.abs(kalici.ust - ilkUst) < 0.5, `${ilkUst} ${kalici.ust}`);
  } else {
    denetle(`${on} kopyalama hatası sınanabildi`, false, 'düğme görünmedi');
  }
  await hb.close();

  // 4. Zorlanmış renkler. Yalnız destekleyen tarayıcıda denenir.
  try {
    const fb = await tarayici.newContext({ viewport: { width: 1366, height: 800 }, forcedColors: 'active' });
    const fs = await fb.newPage();
    await fs.goto(adres, { waitUntil: 'load' });
    const etkin = await fs.evaluate(() => matchMedia('(forced-colors: active)').matches);
    if (etkin) {
      await fs.keyboard.press('Tab');
      await fs.keyboard.press('Tab');
      const f = await fs.evaluate(() => {
        const s = getComputedStyle(document.activeElement);
        return `${s.outlineStyle} ${s.outlineWidth}`;
      });
      denetle(`${on} forced-colors odakta 2 px outline`, f === 'solid 2px', f);
    } else {
      atlananlar.push(`${on} forced-colors öykünmesi desteklenmiyor`);
    }
    await fb.close();
  } catch {
    atlananlar.push(`${on} forced-colors öykünmesi desteklenmiyor`);
  }

  // 5. JS kapalı.
  const jb = await tarayici.newContext({ viewport: { width: 390, height: 800 }, javaScriptEnabled: false });
  const js = await jb.newPage();
  await js.goto(adres, { waitUntil: 'load' });
  denetle(`${on} JS kapalı: ad görünür`, await js.locator('h1').isVisible());
  denetle(`${on} JS kapalı: telefon görünür`, await js.locator('a[href^="tel:"]').first().isVisible());
  denetle(`${on} JS kapalı: son görev görünür`, await js.locator('main h3').last().isVisible());
  denetle(`${on} JS kapalı: PDF bağlantısı görünür`, await js.locator('a[download]').first().isVisible());
  denetle(`${on} JS kapalı: çalışmayan kopyalama düğmesi görünmez`, !(await js.locator('button').first().isVisible().catch(() => false)));
  denetle(`${on} JS kapalı: bölüm gezinmesi görünür`, await js.locator('main nav a').first().isVisible().catch(() => false));
  await js.keyboard.press(sekme);
  const jsOdak = await js.locator('a').first().evaluate((a) => {
    const s = getComputedStyle(a);
    return { odakta: document.activeElement === a, kalinlik: s.textDecorationThickness, outline: s.outlineStyle };
  }).catch(() => null);
  denetle(`${on} JS kapalı: klavye odağı yine görünür`, !!jsOdak && jsOdak.odakta && jsOdak.kalinlik === '3px' && jsOdak.outline === 'none', JSON.stringify(jsOdak));
  await jb.close();
}

async function calistir() {
  if (GORUNTU_DIZINI) await mkdir(GORUNTU_DIZINI, { recursive: true });
  const sunucu = await sunucuAc(DEPO);
  const kaynaklar = {};
  for (const dil of DILLER) kaynaklar[dil.kod] = await kaynakOku(dil.kaynak);

  // Depo düzeyi denetimler.
  for (const d of ['fonts/outfit-latin-wght-normal.woff2', 'fonts/outfit-latin-ext-wght-normal.woff2', 'fonts/LICENSE', 'scripts/pdf-uret.mjs', 'en/index.html', 'cv.js']) {
    denetle(`[depo] ${d} var`, existsSync(path.join(DEPO, d)));
  }
  const cssYolu = path.join(DEPO, 'styles.css');
  denetle('[depo] styles.css var', existsSync(cssYolu));
  if (existsSync(cssYolu)) {
    const css = await readFile(cssYolu, 'utf8');
    const yorumsuz = css.replace(/\/\*[\s\S]*?\*\//g, '');
    denetle('[css] transition: all yok', !/transition(-property)?\s*:[^;]*\ball\b/.test(yorumsuz));
    denetle('[css] yasak eğri yok', !/\b(linear|ease-in|ease-out|ease-in-out|steps\()/.test(yorumsuz.replace(/linear-gradient/g, '')));
    denetle('[css] dış adres yok', !/url\(\s*['"]?(https?:)?\/\//.test(yorumsuz));
    denetle('[css] unicode-range iki yüzde de var', (yorumsuz.match(/unicode-range/g) || []).length === 2);
    denetle('[css] @media print ve A4', /@media print/.test(yorumsuz) && /@page\s*{[^}]*A4/.test(yorumsuz));
    denetle('[css] forced-colors istisnası', /forced-colors:\s*active/.test(yorumsuz) && /outline:\s*2px solid CanvasText/.test(yorumsuz));
    denetle('[css] prefers-reduced-motion', /prefers-reduced-motion:\s*reduce/.test(yorumsuz));
    denetle('[css] renk geçişi yalnız odak çizgisinde', (yorumsuz.match(/gradient\(/g) || []).length <= 1);
    denetle('[css] baskıda bölünmez kuralı', /\.bolunmez\s*{[^}]*white-space:\s*nowrap/.test(yorumsuz));
    denetle('[css] odakta halka yok', !/focus[^{]*{[^}]*(outline:\s*(?!none)[^;]*solid|box-shadow:\s*0 0 0)/.test(yorumsuz.replace(/@media \(forced-colors: active\)\s*{[\s\S]*?}\s*}/g, '')));
    denetle('[css] ilk sütunu bölen kural yok', !/word-break:\s*break-all/.test(yorumsuz));
  }

  for (const [ad, tur] of [['chromium', chromium], ['webkit', webkit]]) {
    const tarayici = await tur.launch();
    for (const dil of DILLER) {
      console.log(`${ad} / ${dil.kod}`);
      try {
        await sayfaDenetle(ad, tarayici, sunucu, dil, kaynaklar[dil.kod]);
      } catch (hata) {
        denetle(`[${ad}/${dil.kod}] denetim tamamlandı`, false, String(hata.message).split('\n')[0]);
      }
    }
    await tarayici.close();
  }
  await sunucu.kapat();

  console.log('');
  if (sayfaDenetle.pdfBilgi) console.log(`PDF sayfa sayıları: ${JSON.stringify(sayfaDenetle.pdfBilgi)}`);
  for (const a of atlananlar) console.log(`not_run: ${a}`);
  console.log(`Geçen: ${gecen}  Kalan: ${kalan}`);
  if (kalan) {
    console.log('Kalan denetimler:');
    for (const k of kalanlar) console.log(`  - ${k}`);
    process.exitCode = 1;
  }
}

calistir();

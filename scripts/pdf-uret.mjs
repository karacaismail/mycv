// PDF dosyalarını sayfanın baskı stilinden üretir. Bağımlılık yoktur.
// Kullanım: node scripts/pdf-uret.mjs
// Chromium yolu CHROME ortam değişkeniyle verilebilir.
import { execFile } from 'node:child_process';
import { readdirSync, existsSync, statSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sunucuAc } from './sunucu.mjs';

const DEPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CIKTILAR = [
  { yol: '', dosya: 'ismail-karaca-cv-tr.pdf' },
  { yol: 'en/', dosya: 'ismail-karaca-cv-en.pdf' },
];

function chromeBul() {
  if (process.env.CHROME) return process.env.CHROME;
  const onbellek = path.join(os.homedir(), '.cache', 'ms-playwright');
  if (existsSync(onbellek)) {
    const surumler = readdirSync(onbellek).filter((d) => d.startsWith('chromium_headless_shell-')).sort().reverse();
    for (const surum of surumler) {
      for (const alt of readdirSync(path.join(onbellek, surum))) {
        const aday = path.join(onbellek, surum, alt, 'chrome-headless-shell');
        if (existsSync(aday)) return aday;
      }
    }
  }
  throw new Error('Chromium bulunamadı. CHROME ortam değişkenine yolunu yazın.');
}

function yazdir(chrome, adres, hedef) {
  const secenekler = [
    '--headless',
    '--no-sandbox',
    '--disable-gpu',
    '--no-pdf-header-footer',
    '--virtual-time-budget=10000',
    `--print-to-pdf=${hedef}`,
    adres,
  ];
  return new Promise((coz, reddet) => {
    execFile(chrome, secenekler, { timeout: 120000 }, (hata) => (hata ? reddet(hata) : coz()));
  });
}

const chrome = chromeBul();
const sunucu = await sunucuAc(DEPO);
try {
  for (const c of CIKTILAR) {
    const hedef = path.join(DEPO, c.dosya);
    await yazdir(chrome, sunucu.url + c.yol, hedef);
    console.log(`${c.dosya} yazıldı (${statSync(hedef).size} bayt)`);
  }
} finally {
  await sunucu.kapat();
}

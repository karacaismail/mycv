// Yerel statik sunucu. Depoyu GitHub Pages gibi /mycv/ alt yolunda sunar.
// Bağımlılık yoktur. Yalnız test ve PDF üretimi için kullanılır.
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';

const TURLER = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.woff2': 'font/woff2',
  '.pdf': 'application/pdf',
  '.md': 'text/markdown; charset=utf-8',
};

export function sunucuAc(kok, taban = '/mycv/') {
  const kokTam = path.resolve(kok);
  const sunucu = http.createServer(async (istek, yanit) => {
    try {
      const yol = decodeURIComponent(new URL(istek.url, 'http://x').pathname);
      if (yol === taban.slice(0, -1)) {
        yanit.writeHead(301, { Location: taban });
        return yanit.end();
      }
      if (!yol.startsWith(taban)) {
        yanit.writeHead(404);
        return yanit.end('Bulunamadı');
      }
      let dosya = path.resolve(kokTam, yol.slice(taban.length));
      const goreli = path.relative(kokTam, dosya);
      if (goreli.startsWith('..') || goreli.split(path.sep)[0] === '.git') {
        yanit.writeHead(404);
        return yanit.end('Bulunamadı');
      }
      const bilgi = await stat(dosya);
      if (bilgi.isDirectory()) {
        if (!yol.endsWith('/')) {
          yanit.writeHead(301, { Location: yol + '/' });
          return yanit.end();
        }
        dosya = path.join(dosya, 'index.html');
      }
      const govde = await readFile(dosya);
      yanit.writeHead(200, {
        'Content-Type': TURLER[path.extname(dosya)] || 'application/octet-stream',
        'Content-Length': govde.length,
        'Cache-Control': 'no-store',
      });
      yanit.end(govde);
    } catch {
      yanit.writeHead(404);
      yanit.end('Bulunamadı');
    }
  });
  return new Promise((coz) => {
    sunucu.listen(0, '127.0.0.1', () => {
      const { port } = sunucu.address();
      coz({
        kok: `http://127.0.0.1:${port}`,
        url: `http://127.0.0.1:${port}${taban}`,
        kapat: () => new Promise((b) => sunucu.close(b)),
      });
    });
  });
}

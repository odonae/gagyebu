// 앱 파일을 휴대폰에 저장해 인터넷 없이도 열리게 한다. VERSION은 build.js가 채운다.
const PRE = 'gagyebu-', CACHE = PRE + '0f96e6fd2fb1';
// 글자 인식 파일은 커서, 사진 입력을 처음 쓸 때만 받아 따로 보관한다. 파일을 바꾸면 이름도 바꾼다.
const OCR = PRE + 'ocr-1', isOcr = (u) => /\/(?:ocr-[a-z-]+\.js|(?:kor|eng)\.traineddata\.gz)$/.test(u);
const FILES = ['./', 'index.html', 'parse.js', 'pwa.js', 'pwa.css', 'receipt.js', 'scan.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'icon-180.png', 'icon-mask-512.png'];
self.addEventListener('install', (e) => e.waitUntil(
  caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith(PRE) && k !== CACHE && k !== OCR) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  if (isOcr(new URL(e.request.url).pathname)) {
    e.respondWith(caches.open(OCR).then(async (c) => {
      const hit = await c.match(e.request.url); if (hit) return hit;
      const r = await fetch(e.request); if (r.status === 200) await c.put(e.request.url, r.clone()).catch(() => {}); return r;
    }));
    return;
  }
  e.respondWith(caches.open(CACHE).then(async (c) => (await c.match(e.request, { ignoreSearch: true })) || fetch(e.request)));
});

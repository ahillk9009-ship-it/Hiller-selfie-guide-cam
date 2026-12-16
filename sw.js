/* 셀카 가이드 카메라 · Service Worker
   앱 셸을 캐시해 오프라인에서도 열리고, 업데이트는 다음 실행에 반영됩니다.
   얼굴 인식(MediaPipe) CDN 파일은 한 번 받으면 따로 캐시해 두어,
   다음부터는 오프라인에서도 얼굴 라인 보정이 돕니다. */

const VERSION = 'v2.1.0';
const CACHE = `selfie-guide-${VERSION}`;
const FACE_CACHE = 'face-assets-v1';   // 버전이 올라가도 지우지 않는다(모델 3.7MB 재다운로드 방지)
const FACE_HOSTS = [
  /^https:\/\/cdn\.jsdelivr\.net\/npm\/@mediapipe\/tasks-vision@/,
  /^https:\/\/storage\.googleapis\.com\/mediapipe-models\//
];

const ASSETS = [
  './',
  './index.html',
  './styles.css?v=2.0.0',
  './app.js?v=2.0.0',
  './manifest.webmanifest',
  './icon.svg',
  './og-cover.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
  './assets/splash-lens-bg.webp',
  './samples/m-front.jpg',
  './samples/m-side.jpg',
  './samples/m-low.jpg',
  './samples/m-angle45.jpg',
  './samples/m-mirror.jpg',
  './samples/m-cafe.jpg',
  './samples/w-high.jpg',
  './samples/w-tilt.jpg',
  './samples/w-closeup.jpg',
  './samples/w-angle45.jpg',
  './samples/w-mirror.jpg',
  './samples/w-side.jpg',
  './samples/rear-full.jpg',
  './samples/rear-half.jpg',
  './samples/rear-walk.jpg',
  './samples/rear-food45.jpg',
  './samples/rear-topview.jpg',
  './samples/rear-land.jpg',
  './samples/r-eyelevel.jpg',
  './samples/r-table.jpg',
  './samples/r-night.jpg',
  './samples/m-air.jpg',
  './samples/m-car.jpg',
  './samples/w-air.jpg',
  './samples/w-car.jpg',
  './samples/r-couple.jpg',
  './samples/r-group.jpg',
  './samples/r-travel.jpg',
  './samples/r-cafe-back.jpg',
  './samples/r-sit.jpg',
  './samples/r-elevator.jpg'
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    /* v1.5.4 — cache.addAll()은 브라우저 HTTP 캐시(max-age 600s)의 옛 사본을 담을 수 있다.
       배포 직후 새 빌드가 확실히 들어가도록 revalidate 요청으로 받는다. */
    const reqs = ASSETS.map((u) => new Request(u, { cache: 'reload' }));
    await cache.addAll(reqs).catch(() => {});
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k.startsWith('selfie-guide-') && k !== CACHE).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) {
    /* 얼굴 인식 모델·wasm — 캐시 우선(한 번 받으면 오프라인도 OK) */
    if (FACE_HOSTS.some((re) => re.test(url.href))) {
      event.respondWith((async () => {
        const cache = await caches.open(FACE_CACHE);
        const hit = await cache.match(req);
        if (hit) return hit;
        try {
          const res = await fetch(req);
          if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone()).catch(() => {});
          return res;
        } catch (e) {
          return Response.error();
        }
      })());
    }
    return;
  }

  // HTML/JS/CSS: 네트워크 우선(업데이트 즉시 반영), 오프라인 시 캐시
  // v1.5.4 — fetch()가 브라우저 HTTP 캐시(최대 10분)의 옛 사본을 돌려주던 문제: no-cache로 재검증한다
  if (req.mode === 'navigate' || url.pathname.endsWith('.js') || url.pathname.endsWith('.css')) {
    event.respondWith((async () => {
      try {
        const fresh = await fetch(req, { cache: 'no-cache' });
        if (fresh && fresh.ok) {
          const cache = await caches.open(CACHE);
          cache.put(req, fresh.clone()).catch(() => {});
        }
        return fresh;
      } catch (e) {
        const cache = await caches.open(CACHE);
        return (await cache.match(req)) || (await cache.match('./index.html')) || Response.error();
      }
    })());
    return;
  }

  // 이미지 등 정적 자산: 캐시 우선 + 백그라운드 갱신
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(req);
    const network = fetch(req).then((res) => {
      if (res && res.ok) cache.put(req, res.clone()).catch(() => {});
      return res;
    }).catch(() => null);
    return hit || (await network) || Response.error();
  })());
});

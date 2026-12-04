// 앱 설치용 서비스 워커 (아주 가볍게)
// - 화면 파일을 저장해 두지 않아요 → 새 버전이 올라가면 다음에 열 때 바로 반영돼요.
// - 인터넷이 끊겼을 때만 안내 화면을 보여 줘요.
// - Supabase(재고 데이터) 요청은 건드리지 않아요.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

const OFFLINE_HTML = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>와인 재고</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0f0d10;color:#f3eeeb;font-family:system-ui,'Apple SD Gothic Neo','Malgun Gothic',sans-serif;text-align:center}
button{margin-top:16px;padding:12px 22px;border:0;border-radius:12px;background:#c0364f;color:#fff;font-size:16px}</style></head>
<body><div><div style="font-size:48px">🍷</div><p>인터넷에 연결되어 있지 않아요.<br>연결을 확인한 뒤 다시 열어 주세요.</p><button onclick="location.reload()">다시 시도</button></div></body></html>`;

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || req.mode !== 'navigate') return;
  event.respondWith(fetch(req).catch(() => new Response(OFFLINE_HTML, { headers: { 'Content-Type': 'text/html; charset=utf-8' } })));
});

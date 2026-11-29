// ── 快取命名：<app 前綴>:<scope 的路徑>:<版本> ───────────────────────
// 例：gymreco:/gymreco/:v2.4.0_gs、gymreco:/gymsuite/gymreco/:v2.4.0_gs
// - 同一個來源（rubychenhaii.github.io）上的 GymReco、GymStats、GymSuite 共用同一個 Cache Storage，
//   所以名稱必須帶 app 前綴與 scope 路徑，清快取時才只會清到自己的。
// - CACHE_VERSION 這一行只在本機開發時有意義：正式 build 時會被 scripts/sync-sw-version.js 覆寫成 `v${APP_VERSION}`
//   （⚠️ 腳本靠這一行的寫法比對，修改格式時請同步修改腳本）
const APP_PREFIX    = 'gymreco';
const CACHE_VERSION = 'v2.4.0_gs1';
const SCOPE_PATH    = new URL(self.registration.scope).pathname;   // 例：/gymreco/、/gymsuite/gymreco/
const CACHE_PREFIX  = `${APP_PREFIX}:${SCOPE_PATH}:`;             // 結尾的 ":" 讓 /gymreco/ 不會誤配到 /gymreco/xxx/
const CACHE_NAME    = `${CACHE_PREFIX}${CACHE_VERSION}`;
const LEGACY_PREFIX = 'gymreco-v';                                 // 舊命名（gymreco-v2.x.x），遇到就刪

const STATIC_ASSETS = [
  './logo192.png',
  './logo512.png',
  './favicon.ico',
  './manifest.json',
  './apple-touch-icon.png'
];

const NETWORK_TIMEOUT_MS = 3000; // 弱網路容忍時間：超過此時間網路還沒回應，就先用快取墊著；如需調整靈敏度，改這個數字即可

// 只處理自己 scope 底下的請求（scope 是完整網址，含來源，所以也一併排除了跨來源請求）
const isInScope=(url)=>url.startsWith(self.registration.scope);
const isStaticAsset=(url)=>/\.(png|ico|jpg|svg)$/.test(new URL(url).pathname);
const isHTML=(url)=>{
  const p=new URL(url).pathname;
  return p.endsWith('/')||p.endsWith('.html');
};
const isJS=(url)=>/\.js$/.test(new URL(url).pathname);
const isCSS=(url)=>/\.css$/.test(new URL(url).pathname);

// 只查自己的快取（caches.match 會搜尋整個來源的所有快取，可能拿到別的 App 的內容）
const matchOwnCache=(request)=>caches.open(CACHE_NAME).then(c=>c.match(request));

self.addEventListener('install',event=>{
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache=>cache.addAll(STATIC_ASSETS))
      .then(()=>self.skipWaiting())
  );
});

// 清快取規則：
// 1. 自己前綴＋自己 scope 開頭、但不是目前版本 → 刪
// 2. 舊命名（gymreco-v 開頭）→ 刪
// 其他（GymStats、GymSuite 外殼、另一個 scope 的 GymReco）一律不碰
self.addEventListener('activate',event=>{
  event.waitUntil(
    caches.keys()
      .then(names=>Promise.all(
        names
          .filter(n=>(n.startsWith(CACHE_PREFIX)&&n!==CACHE_NAME)||n.startsWith(LEGACY_PREFIX))
          .map(n=>caches.delete(n))
      ))
      .then(()=>self.clients.claim())
  );
});

// network-first + 逾時 fallback：優先用網路拿最新內容，
// 但網路太慢（尚未完全斷線）時不再無限期等待，逾時後先用快取墊著；
// 背景的網路請求仍會繼續進行，若之後成功，照樣把最新內容寫入快取供下次使用
function networkFirstWithTimeout(request) {
  const fetchPromise = fetch(request)
    .then(response => {
      if (response && response.status === 200) {
        const clone = response.clone();
        caches.open(CACHE_NAME).then(c => c.put(request, clone));
      }
      return response;
    })
    .catch(() => undefined);

  const timeoutPromise = new Promise(resolve => setTimeout(() => resolve(undefined), NETWORK_TIMEOUT_MS));

  return Promise.race([fetchPromise, timeoutPromise]).then(response => {
    if (response) return response;
    // 逾時或網路失敗：改用快取墊著；連快取都沒有的話，才退回等待原本的網路請求結果
    return matchOwnCache(request).then(cached => cached || fetchPromise);
  });
}

self.addEventListener('fetch',event=>{
  if(event.request.method!=='GET') return;
  if(!isInScope(event.request.url)) return;

  const url=event.request.url;

  // HTML、JS 和 CSS：網路優先，但加上逾時保護，避免弱網路時卡住
  if(isHTML(url)||isJS(url)||isCSS(url)){
    event.respondWith(networkFirstWithTimeout(event.request));
    return;
  }

  // 靜態資源（圖示等）：快取優先，本來就不會有卡住問題，維持原樣
  if(isStaticAsset(url)){
    event.respondWith(
      matchOwnCache(event.request)
        .then(cached=>cached||fetch(event.request)
          .then(response=>{
            const clone=response.clone();
            caches.open(CACHE_NAME).then(c=>c.put(event.request,clone));
            return response;
          })
        )
    );
    return;
  }
});

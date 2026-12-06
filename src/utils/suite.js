// suite.js：判斷自己是否在 GymSuite 裡，以及回到 GymSuite。
// GymSuite 的 build 會設定環境變數 REACT_APP_SUITE_URL（例如 "/gymsuite/"）；
// 一般的 build（npm run build／npm start）沒有這個變數 → SUITE_URL 為空字串、IN_SUITE 為 false。
// 這個檔案不依賴其他檔案，GymReco 可以原樣複製使用。
// 本機測試 GymSuite 模式：REACT_APP_SUITE_URL=/ npm start

export const SUITE_URL = process.env.REACT_APP_SUITE_URL || "";
export const IN_SUITE = SUITE_URL !== "";

// 用 location.replace：不留上一頁紀錄，左邊緣右滑不會在子 App 與 GymSuite 之間來回。
export const goToSuite = () => {
  if (IN_SUITE) window.location.replace(SUITE_URL);
};

// GymSuite 的語言偏好（GymSuite 入口頁寫入，子 App 在 GymSuite 版啟動時讀取）。
// 沒存過或格式不認得就回傳 null，由呼叫端退回瀏覽器語言。
export const SUITE_LANG_KEY = "gymsuite_lang";
export const readSuiteLang = () => {
  try {
    const raw = localStorage.getItem(SUITE_LANG_KEY);
    if (raw === null) return null;
    let v = raw;
    try { v = JSON.parse(raw); } catch { /* 不是 JSON 字串就當原始值 */ }
    return v === "zh" || v === "en" ? v : null;
  } catch { return null; }
};

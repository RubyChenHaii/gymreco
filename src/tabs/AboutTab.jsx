import { fs } from "../theme.js";
import { useState, useRef } from "react";
import { useLang, T } from "../data/i18n.js";
import { useC } from "../theme.js";
import { Card, SLabel } from "../components/ui.jsx";
import { todayStr } from "../utils/date.js";
import { exportMDByScope } from "../utils/exportUtils.js";
import { SCHEMA_VERSION } from "../data/constants.js";
import { BottomSheet } from "../components/BottomSheet.jsx";
import { ConfirmDialog } from "../components/ConfirmDialog.jsx";
import { SegmentedControl } from "../components/SelectionControls.jsx";
import { Button } from "../components/Button.jsx";

// ── 版本號：每次發布只需改這一行 ──────────────────────────────
const APP_VERSION = "2.4.0_gs";

// 「標題＋副標題在左、箭頭在右」的整列按鈕共用版型（匯出/匯入/重設/清除）
const rowStyle = { marginBottom:10, textAlign:"left", display:"flex", justifyContent:"space-between", alignItems:"center" };

// 剪貼簿備援：不支援 navigator.clipboard（或被拒絕）時，用隱藏的 textarea + execCommand("copy")
// - iOS 需要 setSelectionRange 才選得到全文；readonly 避免叫出鍵盤；font-size 16px 避免聚焦放大
const copyViaExecCommand = (text) => {
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.setAttribute("readonly", "");
  ta.style.cssText = "position:fixed;top:0;left:0;width:1px;height:1px;padding:0;border:0;opacity:0;font-size:16px;";
  document.body.appendChild(ta);
  ta.select();
  ta.setSelectionRange(0, text.length);
  let ok = false;
  try { ok = document.execCommand("copy"); } catch (e) { ok = false; }
  document.body.removeChild(ta);
  window.getSelection()?.removeAllRanges();
  return ok;
};

export function AboutTab({ workouts, library, routines, onImport, onReset, onClear, showToast, calendarGradientMode, setCalendarGradientMode, calendarGradientStyle, setCalendarGradientStyle }) {
  const lang = useLang(); const t = T[lang]; const C = useC();
  const isZh = lang === "zh";
  const [importConfirm,  setImportConfirm]  = useState(null);
  const [importError,    setImportError]    = useState(null);
  const [resetConfirm,   setResetConfirm]   = useState(false);
  const [clearConfirm,   setClearConfirm]   = useState(false);
  const [showMDSheet,    setShowMDSheet]    = useState(false);
  const fileInputRef = useRef(null);

  // ── Markdown Bottom Sheet 匯出 ────────────────────────────
  const today = todayStr();

  // 與 HistoryTab 一致的年度顏色
  const YEAR_COLORS = ["#007AFF","#34C759","#FF9500","#AF52DE","#FF3B30","#5AC8FA","#FF2D55","#5856D6"];

  // 從 workouts 產生年/月結構供選單使用
  const mdScopes = (() => {
    const byYear = {};
    workouts.forEach(w => {
      const yr = w.date.slice(0, 4);
      const mo = w.date.slice(0, 7);
      if (!byYear[yr]) byYear[yr] = new Set();
      byYear[yr].add(mo);
    });
    return Object.entries(byYear)
      .sort(([a], [b]) => b.localeCompare(a))
      .map(([yr, moSet]) => ({
        yr,
        yearColor: YEAR_COLORS[parseInt(yr) % YEAR_COLORS.length],
        months: [...moSet].sort((a, b) => b.localeCompare(a)),
      }));
  })();

  const doExport = (scope) => {
    exportMDByScope({ scope, workouts, library, isZh, todayStr: today });
    setShowMDSheet(false);
  };

  // 備份 JSON：「匯出備份」與「傳送到 GymStats」共用同一份內容（GymStats 依此格式讀取，兩邊不可分岔）
  const buildBackup = () => ({ version: APP_VERSION, schemaVersion: SCHEMA_VERSION, exportedAt: new Date().toISOString(), workouts, library, routines });

  const exportJSON = () => {
    const data = buildBackup();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type:"application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a"); a.href = url;
    a.download = `gymreco-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click(); URL.revokeObjectURL(url);
  };

  // ── 傳送到 GymStats（剪貼簿）─────────────────────────────
  // iPhone 上各主畫面 App 與 Safari 的 localStorage 互不相通，改用剪貼簿傳遞完整備份 JSON。
  // ⚠️ iOS 只允許在使用者點擊的當下寫剪貼簿：JSON 必須在 handler 裡同步組好，
  //    呼叫 writeText 之前不可有 await 或任何非同步步驟。
  const sendToGymStats = () => {
    const text = JSON.stringify(buildBackup());
    const notify = (ok) => showToast?.(ok
      ? (isZh ? "✅ 已複製，請打開 GymStats 貼上" : "✅ Copied! Open GymStats and paste")
      : (isZh ? "⚠️ 複製失敗，請改用匯出備份檔案" : "⚠️ Copy failed. Please use Export Backup instead"));

    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).then(
        () => notify(true),
        () => notify(copyViaExecCommand(text)),   // 被拒絕時再試舊方法（此時已離開點擊當下，iOS 上多半仍會失敗）
      );
    } else {
      notify(copyViaExecCommand(text));           // 沒有 Clipboard API：仍在點擊當下，同步執行
    }
  };

  const handleFileSelect = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    setImportError(null);
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const parsed = JSON.parse(ev.target.result);

        // schemaVersion（選填）：沒有＝舊版備份，載入時會由 migrateData 轉換；比目前 App 認得的更新，就無法保證讀得正確，直接拒絕
        if (parsed.schemaVersion !== undefined) {
          if (!Number.isInteger(parsed.schemaVersion) || parsed.schemaVersion < 1) throw new Error("invalid");
          if (parsed.schemaVersion > SCHEMA_VERSION) {
            setImportError(isZh ? "此備份由較新版本的 GymReco 匯出，請先更新 App 再匯入。" : "This backup was exported by a newer version of GymReco. Please update the app before importing.");
            return;
          }
        }

        // 第一層：基本結構檢查
        if (!parsed.workouts || !parsed.library ||
            !Array.isArray(parsed.workouts) || !Array.isArray(parsed.library)) {
          throw new Error("invalid");
        }

        // 第二層：每筆 workout 必須有合法欄位
        for (const w of parsed.workouts) {
          if (typeof w.id !== "string" && typeof w.id !== "number") throw new Error("invalid");
          if (typeof w.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(w.date)) throw new Error("invalid");
          if (!Array.isArray(w.exercises)) throw new Error("invalid");
          if (!Array.isArray(w.muscleGroups)) throw new Error("invalid");
        }

        // 第三層：每筆 library item 必須有合法欄位
        for (const l of parsed.library) {
          if (typeof l.id !== "string" && typeof l.id !== "number") throw new Error("invalid");
          if (typeof l.name !== "string") throw new Error("invalid");
          // library[].history 已不再使用（訓練歷史由 workouts 現算）；舊備份帶有此欄位時，載入時會由 migrateData 丟棄
        }

        // 第四層：routines 為選填欄位（舊版備份沒有這個欄位時，向下相容，預設空陣列，不可讓匯入失敗）
        // 但若欄位存在，仍需檢查基本結構是否合法，避免匯入壞資料
        let routines = [];
        if (parsed.routines !== undefined) {
          if (!Array.isArray(parsed.routines)) throw new Error("invalid");
          for (const r of parsed.routines) {
            if (typeof r.id !== "string" && typeof r.id !== "number") throw new Error("invalid");
            if (r.period !== "week" && r.period !== "month") throw new Error("invalid");
            if (!["exercise", "color", "muscleGroup"].includes(r.matchType)) throw new Error("invalid");
            if (typeof r.targetCount !== "number") throw new Error("invalid");
          }
          routines = parsed.routines;
        }

        setImportConfirm({ ...parsed, routines });
      } catch(err) {
        setImportError(isZh ? "檔案格式不正確，請選擇 GymReco 匯出的 JSON 檔案。" : "Invalid file format. Please select a JSON file exported from GymReco.");
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  };

  const confirmImport = () => { onImport(importConfirm.workouts, importConfirm.library, importConfirm.routines); setImportConfirm(null); };

  return (
    <div style={{ flex:1, overflowY:"auto", background:C.bg }}>

      {/* ── MD 匯出 Bottom Sheet ─────────────────────────────── */}
      <BottomSheet open={showMDSheet} onClose={() => setShowMDSheet(false)} title={t.mdSheetTitle}>
        <div style={{ padding:"0px 20px 10px" }}>
         <div style={{ fontSize:fs(12), color:C.label, marginTop:-23 }}>{t.mdSheetSub}</div>
        </div>
            {/* 選項列表 */}
            <div style={{ overflowY:"auto", padding:"10px 16px 32px" }}>
              {/* 全部 */}
              <button onClick={() => doExport("all")}
                style={{ width:"100%", padding:"14px 16px", background:`${C.blue}10`, border:`1px solid ${C.blue}30`, borderRadius:12, cursor:"pointer",
                  display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:16 }}>
                <div style={{ textAlign:"left" }}>
                  <div style={{ fontSize:fs(14), fontWeight:600, color:C.blue }}>{t.mdScopeAll}</div>
                  <div style={{ fontSize:fs(11), color:C.label, marginTop:2 }}>{t.mdScopeAllSub}</div>
                </div>
                <span style={{ fontSize:fs(16), color:C.blue }}>↓</span>
              </button>
              {/* 年/月 */}
              {mdScopes.length === 0 && (
                <div style={{ textAlign:"center", padding:"20px", color:C.label, fontSize:fs(13) }}>
                  {isZh ? "尚無訓練紀錄" : "No workout records yet"}
                </div>
              )}
              {mdScopes.map(({ yr, yearColor, months }) => (
                <div key={yr} style={{ marginBottom:12 }}>
                  {/* 年度列 */}
                  <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", padding:"8px 4px 6px" }}>
                    <span style={{ fontSize:fs(14), fontWeight:700, color:C.text }}>
                      {isZh ? `${yr} 年` : yr}
                    </span>
                    <button onClick={() => doExport(yr)}
                      style={{ background:C.f5, border:`1px solid ${C.sep}`, borderRadius:8, padding:"4px 12px", fontSize:fs(12), fontWeight:500, color:C.sub, cursor:"pointer" }}>
                      {t.mdExportYear}
                    </button>
                  </div>
                  {/* 月份列 */}
                  {months.map(mo => {
                    const [, m] = mo.split("-");
                    const mLabel = isZh ? `${parseInt(m)} 月` : new Date(parseInt(yr), parseInt(m)-1).toLocaleString("en", { month:"long" });
                    return (
                      <div key={mo} style={{ display:"flex", alignItems:"center", justifyContent:"space-between",
                        padding:"7px 4px 7px 16px", borderLeft:`2px solid ${yearColor}60`, marginLeft:8, marginBottom:2 }}>
                        <span style={{ fontSize:fs(13), color:C.sub }}>{mLabel}</span>
                        <button onClick={() => doExport(mo)}
                          style={{ background:"none", border:"none", padding:"4px 8px", cursor:"pointer", color:C.label,
                            display:"flex", alignItems:"center", borderRadius:6 }}
                          title={t.mdExportMonth}>
                          <svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M10 3v9M6 8l4 4 4-4"/>
                            <path d="M4 15h12"/>
                          </svg>
                        </button>
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
      </BottomSheet>

      <ConfirmDialog
        open={!!importConfirm}
        onClose={() => setImportConfirm(null)}
        onConfirm={confirmImport}
        title={isZh ? "確認匯入" : "Confirm Import"}
        message={importConfirm ? (isZh
          ? `找到 ${importConfirm.workouts.length} 筆訓練紀錄、${importConfirm.library.length} 個動作、${importConfirm.routines.length} 條規則。`
          : `Found ${importConfirm.workouts.length} workouts, ${importConfirm.library.length} exercises, and ${importConfirm.routines.length} routines.`) : ""}
        warning={isZh ? "⚠️ 這將覆蓋你目前所有的資料，此動作無法復原。" : "⚠️ This will overwrite all your current data. This cannot be undone."}
        cancelLabel={isZh ? "取消" : "Cancel"}
        confirmLabel={isZh ? "確認匯入" : "Import"}
        confirmVariant="primary"
      />

      <div style={{ padding:"8px 20px 16px", background:C.card, borderBottom:`1px solid ${C.sep}` }}>
        <div style={{ fontSize:fs(13), color:C.label, marginBottom:2 }}>{isZh ? "關於" : "About"}</div>
        <div style={{ fontSize:fs(28), fontWeight:700, color:C.text, letterSpacing:-0.5 }}>GymReco</div>
      </div>
      <div style={{ padding:"16px" }}>
        <Card style={{ marginBottom:16 }}>
          <div style={{ padding:"28px 16px", display:"flex", flexDirection:"column", alignItems:"center", gap:10 }}>
            <img src={process.env.PUBLIC_URL + "/logo192.png"} alt="GymReco"
              style={{ width:72, height:72, borderRadius:18, boxShadow:"0 4px 16px rgba(0,0,0,0.15)", objectFit:"cover" }} />
            <div style={{ fontSize:fs(20), fontWeight:700, color:C.text }}>GymReco</div>
            <div style={{ fontSize:fs(13), color:C.label }}>Version {APP_VERSION}</div>
          </div>
        </Card>

        <SLabel>{isZh ? "簡介" : "Description"}</SLabel>
        <Card style={{ marginBottom:16 }}>
          <div style={{ padding:"14px 16px", fontSize:fs(14), color:C.sub, lineHeight:1.8, whiteSpace:"pre-line" }}>
            {isZh
              ? "GymReco 是一款手機優先的健身日誌 App，讓你在重訓時快速記錄動作、重量與組次。\n 支援個人動作庫管理、知識筆記累積，以及訓練日曆總覽。所有資料存於本機，不需要帳號。"
              : "GymReco is a mobile-first PWA workout tracker / journal. Quickly log exercises, weights, and sets during your training. \n Features a personal exercise library with knowledge notes and a training calendar. All data is stored locally — no account required."}
          </div>
        </Card>

        <SLabel>{isZh ? "作者" : "Author"}</SLabel>
        <Card style={{ marginBottom:16 }}>
          <div style={{ padding:"14px 16px", display:"flex", alignItems:"center", gap:12 }}>
            <div style={{ width:40, height:40, borderRadius:"50%", background:`linear-gradient(135deg,${C.blue},${C.indigo})`, display:"flex", alignItems:"center", justifyContent:"center", color:"#fff", fontSize:fs(18), fontWeight:700, flexShrink:0 }}>R</div>
            <div>
              <div style={{ fontSize:fs(15), fontWeight:600, color:C.text }}>Ruby Chen</div>
              <div style={{ fontSize:fs(12), color:C.label, marginTop:2 }}>@rubychenhaii</div>
            </div>
          </div>
        </Card>

        <SLabel>{isZh ? "連結" : "Links"}</SLabel>
        <Card style={{ marginBottom:16 }}>
          <a href="https://github.com/rubychenhaii/gymreco" target="_blank" rel="noopener noreferrer"
            style={{ display:"flex", alignItems:"center", gap:12, padding:"14px 16px", borderBottom:`1px solid ${C.sep}`, textDecoration:"none" }}>
            <div style={{ width:32, height:32, display:"flex", alignItems:"center", justifyContent:"center", flexShrink:0 }}>
              <img src={process.env.PUBLIC_URL + "/github_128.jpg"} alt="github"
              style={{ width:32, height:32, borderRadius:8, objectFit:"cover" }} />
            </div>
            <div style={{ flex:1 }}>
              <div style={{ fontSize:fs(14), fontWeight:600, color:C.text }}>GitHub</div>
              <div style={{ fontSize:fs(12), color:C.label }}>rubychenhaii/gymreco</div>
            </div>
            {/* 下方為箭頭圖示 */}
            <svg viewBox="0 0 24 24" fill={C.sep} width="14" height="14"><path d="M10 6l6 6-6 6V6z"/></svg>
          </a>
          {/* 測試用：同視窗開啟 GymStats（新視窗版本已移除） */}
          <a href="https://rubychenhaii.github.io/gymstats/#/about"
            style={{ display:"flex", alignItems:"center", gap:12, padding:"14px 16px", borderBottom:`1px solid ${C.sep}`, textDecoration:"none" }}>
            <div style={{ width:32, height:32, display:"flex", alignItems:"center", justifyContent:"center", flexShrink:0 }}>
              <img src={process.env.PUBLIC_URL + "/gymstats_192.png"} alt="GymStats"
              style={{ width:32, height:32, borderRadius:8, objectFit:"cover" }} />
            </div>
            <div style={{ flex:1 }}>
              <div style={{ fontSize:fs(14), fontWeight:600, color:C.text }}>GymStats</div>
              <div style={{ fontSize:fs(12), color:C.label }}>開啟 GymStats（同視窗）</div>
            </div>
            {/* 下方為箭頭圖示 */}
            <svg viewBox="0 0 24 24" fill={C.sep} width="14" height="14"><path d="M10 6l6 6-6 6V6z"/></svg>
          </a>
          <a href="https://music.apple.com/tw/playlist/gymreco-essentials/pl.u-76oNP2NtWM7dkYP" target="_blank" rel="noopener noreferrer"
            style={{ display:"flex", alignItems:"center", gap:12, padding:"14px 16px", textDecoration:"none" }}>
            <div style={{ width:32, height:32, display:"flex", alignItems:"center", justifyContent:"center", flexShrink:0 }}>
              <img src={process.env.PUBLIC_URL + "/playlist_192.png"} alt="playlist"
              style={{ width:32, height:32, borderRadius:8, objectFit:"cover" }} />
            </div>
            <div style={{ flex:1 }}>
              <div style={{ fontSize:fs(14), fontWeight:600, color:C.text }}>GymReco Essentials - Playlist</div>
              <div style={{ fontSize:fs(12), color:C.label }}>music.apple.com/tw/playlist/</div>
            </div>
            {/* 下方為箭頭圖示 */}
            <svg viewBox="0 0 24 24" fill={C.sep} width="14" height="14"><path d="M10 6l6 6-6 6V6z"/></svg>
          </a>
        </Card>

        <Card style={{ marginBottom:16 }}>
          <div style={{ padding:"14px 16px", display:"flex", justifyContent:"space-between", alignItems:"center" }}>
            <span style={{ fontSize:fs(14), color:C.text }}>{isZh ? "授權" : "License"}</span>
            <span style={{ fontSize:fs(14), color:C.label }}>MIT © 2026 Ruby Chen</span>
          </div>
        </Card>

        <SLabel>{t.calGradientSectionTitle}</SLabel>
        <Card style={{ marginBottom:16 }}>
          <div style={{ padding:"14px 16px", borderBottom:`1px solid ${C.sep}` }}>
            <SegmentedControl
              options={[["animated",t.calGradientAnimated],["static",t.calGradientStatic],["off",t.calGradientOff]].map(([v,l])=>({value:v,label:l}))}
              value={calendarGradientMode} onChange={setCalendarGradientMode} />
          </div>
          <div style={{ padding:"14px 16px" }}>
            <SegmentedControl
              options={[["linear",t.calGradientLinear],["conic",t.calGradientConic]].map(([v,l])=>({value:v,label:l}))}
              value={calendarGradientStyle} onChange={setCalendarGradientStyle} disabled={calendarGradientMode==="off"} />
          </div>
        </Card>

        <SLabel>{t.exportTitle}</SLabel>
        <Card style={{ marginBottom:16 }}>
          <div style={{ padding:"14px 16px 6px" }}>
            <div style={{ fontSize:fs(12), color:C.label, marginBottom:12 }}>{t.exportSub}</div>
              <Button variant="primary" size="md" onClick={exportJSON} style={rowStyle}>
              <div>
                <div>{t.exportJSON}</div>
                <div style={{ fontSize:fs(11), fontWeight:400, opacity:0.8, marginTop:2 }}>{t.exportJSONSub}</div>
              </div>
              <span style={{ fontSize:fs(18) }}>↓</span>
            </Button>
              {/* 傳送到 GymStats：與匯出備份相同的 JSON，改寫入剪貼簿 */}
              <Button variant="ghost" size="md" onClick={sendToGymStats} style={{ ...rowStyle, color:C.text, border:`1px solid ${C.sep}` }}>
              <div>
                <div>{isZh ? "傳送到 GymStats" : "Send to GymStats"}</div>
                <div style={{ fontSize:fs(11), fontWeight:400, color:C.label, marginTop:2 }}>{isZh ? "複製全部資料，到 GymStats 貼上即可" : "Copies all data — paste it in GymStats"}</div>
              </div>
              <span style={{ fontSize:fs(18), color:C.label }}>⧉</span>
            </Button>
              <Button variant="ghost" size="md" onClick={() => setShowMDSheet(true)} style={{ ...rowStyle, color:C.text, border:`1px solid ${C.sep}` }}>
              <div>
                <div>{t.exportMD}</div>
                <div style={{ fontSize:fs(11), fontWeight:400, color:C.label, marginTop:2 }}>{t.exportMDSub}</div>
              </div>
              <span style={{ fontSize:fs(18), color:C.label }}>›</span>
            </Button>
            <input ref={fileInputRef} type="file" accept=".json" onChange={handleFileSelect} style={{ display:"none" }} />
            <Button variant="ghost" size="md" onClick={() => fileInputRef.current.click()} style={{ ...rowStyle, marginBottom:4, border:`1.5px dashed ${C.sub}26` }}>
              <div>
                <div>{isZh ? "匯入 JSON（還原備份）" : "Import JSON (Restore Backup)"}</div>
                <div style={{ fontSize:fs(11), fontWeight:400, color:C.label, marginTop:2 }}>{isZh ? "將覆蓋目前所有資料" : "Will overwrite all current data"}</div>
              </div>
              <span style={{ fontSize:fs(18), color:C.label }}>↑</span>
            </Button>
            {importError && <div style={{ fontSize:fs(12), color:C.red, marginTop:6, paddingLeft:4 }}>{importError}</div>}
          </div>
        </Card>

        <SLabel>{t.maintenanceTitle}</SLabel>
        <Card style={{ marginBottom:32 }}>
          <div style={{ padding:"14px 16px" }}>
            {/* Reset */}
              <Button variant="ghost" size="md" onClick={() => setResetConfirm(true)} style={{ ...rowStyle, color:C.text, border:`1px solid ${C.sep}` }}>
              <div>
                <div>{t.resetBtn}</div>
                <div style={{ fontSize:fs(11), fontWeight:400, color:C.label, marginTop:2 }}>{t.resetSub}</div>
              </div>
              <span style={{ fontSize:fs(16) }}>↺</span>
            </Button>
            {/* Clear */}
              <Button variant="tinted" size="md" onClick={() => setClearConfirm(true)} style={{ ...rowStyle, marginBottom:0, background:`${C.blue}15`, border:`1.5px solid ${C.blue}` }}>
              <div>
                <div>{t.clearBtn}</div>
                <div style={{ fontSize:fs(11), fontWeight:400, color:`${C.blue}99`, marginTop:2 }}>{t.clearSub}</div>
              </div>
              <span style={{ fontSize:fs(16) }}>✕</span>
            </Button>
          </div>
        </Card>

        {/* Reset 確認對話框 */}
       <ConfirmDialog
          open={resetConfirm}
          onClose={() => setResetConfirm(false)}
          onConfirm={() => { onReset(); setResetConfirm(false); }}
          title={t.resetConfirmTitle}
          message={t.resetConfirmMsg}
          cancelLabel={t.confirmCancel}
          confirmLabel={t.confirmProceed}
          confirmVariant="primary"
        />

        {/* Clear 確認對話框 */}
        <ConfirmDialog
          open={clearConfirm}
          onClose={() => setClearConfirm(false)}
          onConfirm={() => { onClear(); setClearConfirm(false); }}
          title={t.clearConfirmTitle}
          titleColor={C.blue}
          message={t.clearConfirmMsg}
          cancelLabel={t.confirmCancel}
          confirmLabel={t.confirmProceed}
          confirmVariant="primary"
        />
      </div>
    </div>
  );
}

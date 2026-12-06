import { fs } from "../theme.js";
import { Button } from "../components/Button.jsx";
import { useCalendarGradient } from "../theme.js";
import { useLang, T, MG_EN } from "../data/i18n.js";
import { MONTHS_EN, WEEKDAYS, WEEKDAY_CN } from "../data/constants.js";
import { useC, withAlpha, CALENDAR_GRADIENT_ALPHA } from "../theme.js";
import { todayStr, localDate, fmtDate } from "../utils/date.js";
import { Div, Card, SLabel } from "../components/ui.jsx";
import { isRoutineComplete } from "../utils/routineUtils.js";
import { useState } from "react";
import { hasLogDraft } from "../utils/logDraft.js";
import { BottomSheet } from "../components/BottomSheet.jsx";
import { SegmentedControl } from "../components/SelectionControls.jsx";
import { IN_SUITE } from "../utils/suite.js";

function Calendar({ workouts, library, onDayClick, gradientMode, gradientStyle }) {
  const lang = useLang(); const t = T[lang]; const C = useC();
  const { topColors, colorTotal, viewDate, setViewDate } = useCalendarGradient();
  const yr = viewDate.getFullYear(), mo = viewDate.getMonth();
  const firstDay = new Date(yr, mo, 1).getDay();
  const dim = new Date(yr, mo + 1, 0).getDate();
  const todStr = todayStr();

  const byDate = {};
  [...workouts].reverse().forEach(w => {
    if (!byDate[w.date]) byDate[w.date] = { date: w.date, exercises: [] };
    byDate[w.date].exercises.push(...w.exercises);
  });

  let gradientImage = null;
  if (gradientMode !== "off" && colorTotal > 0) {
    let cum = 0;
    if (gradientStyle === "conic") {
      const stops = topColors.map(([color, count]) => {
        const frac = count / colorTotal;
        const posDeg = ((cum + frac / 2) * 360).toFixed(1);
        cum += frac;
        return `${withAlpha(color, CALENDAR_GRADIENT_ALPHA)} ${posDeg}deg`;
      });
      stops.push(`${withAlpha(topColors[0][0], CALENDAR_GRADIENT_ALPHA)} 360deg`);
      gradientImage = `conic-gradient(from var(--gymreco-cal-angle, 0deg), ${stops.join(", ")})`;
    } else {
      const stops = topColors.map(([color, count]) => {
        const frac = count / colorTotal;
        const pos = ((cum + frac / 2) * 100).toFixed(1);
        cum += frac;
        return `${withAlpha(color, CALENDAR_GRADIENT_ALPHA)} ${pos}%`;
      });
      gradientImage = `linear-gradient(135deg, ${stops.join(", ")})`;
    }
  }

  const cells = [];
  for (let i = 0; i < firstDay; i++) cells.push(null);
  for (let d = 1; d <= dim; d++) cells.push(d);

  return (
    <Card style={{ marginBottom:16, position:"relative" }}>
      {gradientImage && (
      <div
        key={`${yr}-${mo}-${gradientStyle}`}
        style={{
          position:"absolute", inset:0, zIndex:0,
          pointerEvents:"none",
          backgroundImage: gradientImage,
          backgroundSize: gradientStyle === "linear" ? (gradientMode === "animated" ? "200% 200%" : "100% 100%") : "100% 100%",
          animation: gradientMode === "animated"
            ? (gradientStyle === "linear"
              ? "gymreco-cal-flow 12s ease infinite, gymreco-cal-fadein 0.6s ease"
              : "gymreco-cal-conic-spin 18s linear infinite, gymreco-cal-fadein 0.6s ease")
            : "gymreco-cal-fadein 0.6s ease",
        }}
      />
      )}
        <div style={{ position:"relative", zIndex:1 }}>
          <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", padding:"14px 16px 10px" }}>
            {/* 月份切換列 */}
            <button onClick={() => setViewDate(new Date(yr, mo - 1, 1))} style={{ background:"none", border:"none", cursor:"pointer", fontSize:fs(20), color:C.blue, padding:"0 4px", lineHeight:1 }}>‹</button>
            <span style={{ fontSize:fs(15), fontWeight:700, color:C.text }}>
              {lang === "zh" ? `${yr} 年 ${mo + 1} 月` : `${MONTHS_EN[mo]} ${yr}`}
            </span>
            <button onClick={() => setViewDate(new Date(yr, mo + 1, 1))} style={{ background:"none", border:"none", cursor:"pointer", fontSize:fs(20), color:C.blue, padding:"0 4px", lineHeight:1 }}>›</button>
          </div>
          <div style={{ display:"grid", gridTemplateColumns:"repeat(7,1fr)", padding:"0 10px 6px" }}>
            {/* 星期列 */}
            {t.weekdays.map((d, i) => (
              <div key={d} style={{ textAlign:"center", fontSize:fs(11), fontWeight:600, color:i===0?C.red:i===6?`${C.blue}99`:C.label, padding:"2px 0" }}>{d}</div>
            ))}
          </div>
          <div style={{ display:"grid", gridTemplateColumns:"repeat(7,1fr)", padding:"0 10px 14px", gap:"2px 0" }}>
            {/* 日期格 */}
            {cells.map((day, idx) => {
              if (!day) return <div key={`_${idx}`} />;
              const ds = `${yr}-${String(mo + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
              const w = byDate[ds];
              const isToday = ds === todStr;
              const dow = (firstDay + day - 1) % 7;
              return (
                <div key={day} onClick={() => w && onDayClick(ds)}
                  style={{ display:"flex", flexDirection:"column", alignItems:"center", gap:3, padding:"4px 2px", cursor:w?"pointer":"default", borderRadius:10 }}>
                  <span style={{ fontSize:fs(13), fontWeight:isToday?700:400, width:26, height:26, display:"flex", alignItems:"center", justifyContent:"center", borderRadius:"50%",
                    background:isToday?C.blue:"transparent",
                    color:isToday?"#fff":dow===0?C.red:dow===6?`${C.blue}99`:C.text }}>
                    {day}
                  </span>
                  {w && (
                    <div style={{ display:"flex", gap:2, justifyContent:"center", flexWrap:"wrap", maxWidth:28 }}>
                      {(() => {
                        const seen = new Set();
                        const dots = [];
                        for (const ex of w.exercises) {
                          const it = library.find(l => l.id === ex.libId);
                          if (!it || seen.has(it.color)) continue;
                          seen.add(it.color);
                          dots.push(it);
                          if (dots.length === 3) break;
                        }
                        return dots.map((it, i) => (
                          <div key={i} style={{ width:5, height:5, borderRadius:"50%", background:it.color }} />
                        ));
                      })()}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
    </Card>
  );
}

export function HomeTab({ workouts, library, routines, homeStatPeriod, setTab, lang, setLang, darkMode, setDarkMode, openDayDetail, calendarGradientMode, calendarGradientStyle, fontScaleKey, setFontScaleKey }) {
  const t = T[lang]; const C = useC();
  // 掛載時讀一次即可：每次從別的分頁回到首頁，HomeTab 都會重新掛載
  const [hasDraft] = useState(() => hasLogDraft(library));
  const [showFontSheet, setShowFontSheet] = useState(false);
  const now = new Date();
  const thisMonthDays = new Set(
    workouts
      .filter(w => {
        const d = localDate(w.date);
        return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
      })
      .map(w => w.date)
  ).size;

  // 已完成目標數：依 homeStatPeriod（在 RoutineTab 設定、App 層級持久化）篩選對應週期的規則
  const goalsMet = routines
    .filter(r => r.period === homeStatPeriod)
    .filter(r => isRoutineComplete(r, workouts, library).complete)
    .length;

  // 最近紀錄：以日為單位，去除同日重複，取最近 3 天
  const recentDates = [...new Set(
    [...workouts].sort((a, b) => localDate(b.date) - localDate(a.date)).map(w => w.date)
  )].slice(0, 3);
  const recentByDate = recentDates.map(date => {
    const dayWorkouts = workouts.filter(w => w.date === date);
    const allMGs = [...new Set(dayWorkouts.flatMap(w => w.muscleGroups))];
    const allExercises = [...dayWorkouts].reverse().flatMap(w => w.exercises);
    const weekday = dayWorkouts[0].weekday;
    return { date, weekday, allMGs, allExercises };
  });

  return (
    <div style={{ flex:1, overflowY:"auto", background:C.bg }}>
      <div style={{ padding:"8px 20px 16px", background:C.card, borderBottom:`1px solid ${C.sep}`, display:"flex", justifyContent:"space-between", alignItems:"flex-end" }}>
        <div>
          <div style={{ fontSize:fs(13), color:C.label, marginBottom:2 }}>{t.homeSubtitle}</div>
          <div style={{ fontSize:fs(28), fontWeight:700, color:C.text, letterSpacing:-0.5 }}>{t.homeTitle}</div>
        </div>
        <div style={{ display:"flex", gap:8, marginBottom:4 }}>
          <button onClick={() => setDarkMode(d => !d)}
            style={{ background:C.f5, border:`1px solid ${C.sep}`, borderRadius:20, padding:"5px 12px", fontSize:fs(15), cursor:"pointer" }}>
            {darkMode ? "☀️" : "🌙"}
          </button>
          <button onClick={() => setShowFontSheet(true)} aria-label={t.fontSizeTitle}
            style={{ background:C.f5, border:`1px solid ${C.sep}`, borderRadius:20, padding:"5px 12px", fontSize:fs(13), fontWeight:700, color:C.sub, cursor:"pointer" }}>
            Aa
          </button>
          {!IN_SUITE && (
            <button onClick={() => setLang(l => l === "zh" ? "en" : "zh")}
              style={{ background:C.f5, border:`1px solid ${C.sep}`, borderRadius:20, padding:"5px 14px", fontSize:fs(13), fontWeight:600, color:C.sub, cursor:"pointer", letterSpacing:0.3 }}>
              {t.langBtn}
            </button>
          )}
        </div>
      </div>
      <div style={{ padding:"16px" }}>
        <BottomSheet open={showFontSheet} onClose={() => setShowFontSheet(false)} title={t.fontSizeTitle}>
          <div style={{ padding:"16px 20px 32px" }}>
            <SegmentedControl
              options={[["normal",t.fontSizeNormal],["large",t.fontSizeLarge],["xlarge",t.fontSizeXLarge]].map(([v,l])=>({value:v,label:l}))}
              value={fontScaleKey} onChange={setFontScaleKey} />
            <div style={{ fontSize:fs(11), fontWeight:600, color:C.label, letterSpacing:0.4, margin:"18px 0 8px" }}>{t.fontSizePreview}</div>
            <div style={{ fontSize:fs(13), lineHeight:1.7, color:C.sub, background:C.f3, border:`1px solid ${C.sep}`, borderRadius:10, padding:"10px 12px" }}>
              {t.fontSizeSample}
            </div>
          </div>
        </BottomSheet>
        <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:10, marginBottom:16 }}>
          <Card onClick={() => setTab("history")} style={{ padding:"14px 16px", cursor:"pointer" }}>
            <div style={{ fontSize:fs(26), fontWeight:700, color:C.text }}>{thisMonthDays}<span style={{ fontSize:fs(13), fontWeight:500, color:C.label }}> {t.days}</span></div>
            <div style={{ fontSize:fs(12), color:C.label, marginTop:2 }}>{t.statMonthDays}</div>
          </Card>
          <Card onClick={() => setTab("routine")} style={{ padding:"14px 16px", cursor:"pointer" }}>
            <div style={{ fontSize:fs(26), fontWeight:700, color:C.text }}>{goalsMet}<span style={{ fontSize:fs(13), fontWeight:500, color:C.label }}> {t.pieces}</span></div>
            <div style={{ fontSize:fs(12), color:C.label, marginTop:2 }}>{homeStatPeriod==="week" ? t.statWeeklyGoals : t.statMonthlyGoals}</div>
          </Card>
        </div>
        <SLabel>{t.sectionCalendar}</SLabel>
        <Calendar workouts={workouts} library={library} onDayClick={date => openDayDetail(date)} gradientMode={calendarGradientMode} gradientStyle={calendarGradientStyle} />
        <SLabel>{t.sectionRecent}</SLabel>
        <Card style={{ marginBottom:16 }}>
          {recentByDate.length === 0 && <div style={{ padding:"32px", textAlign:"center", color:C.label, fontSize:fs(14) }}>{t.emptyRecent}</div>}
          {recentByDate.map((day, i) => (
            <div key={day.date}>
              {i > 0 && <Div left={20} />}
              <div onClick={() => openDayDetail(day.date)} style={{ padding:"14px 16px", cursor:"pointer", display:"flex", alignItems:"center", gap:12 }}>
                <div style={{ flexShrink:0 }}>
                  <div style={{ fontSize:fs(11), fontWeight:600, color:C.blue, background:`${C.blue}15`, borderRadius:6, padding:"2px 8px" }}>
                    {lang === "zh" ? WEEKDAY_CN[WEEKDAYS.indexOf(day.weekday)] : day.weekday.slice(0, 3)}
                  </div>
                </div>
                <div style={{ flex:1, minWidth:0 }}>
                  <div style={{ display:"flex", justifyContent:"space-between", marginBottom:3 }}>
                    <span style={{ fontSize:fs(15), fontWeight:600, color:C.text }}>
                      {lang === "zh" ? day.allMGs.join("・") : day.allMGs.map(mg => MG_EN[mg] || mg).join(" · ")}
                    </span>
                    <span style={{ fontSize:fs(12), color:C.label }}>{fmtDate(day.date, lang)}</span>
                  </div>
                  <div style={{ fontSize:fs(12), color:C.label }}>
                    {day.allExercises.map(ex => { const it = library.find(l => l.id === ex.libId); return it ? it.name : (lang === "en" ? "(Deleted)" : "(已刪除)"); }).join(lang === "zh" ? "、" : ", ")}
                  </div>
                </div>
                <svg viewBox="0 0 24 24" fill={C.sep} width="14" height="14"><path d="M10 6l6 6-6 6V6z"/></svg>
              </div>
            </div>
          ))}
        </Card>
        <Button variant="tinted" onClick={() => setTab("log")}
          style={hasDraft
            ? { marginTop:2, fontWeight:750, color:C.sub, background:`${C.yellow}26`, border:`1px solid ${C.yellow}8C`, boxShadow:`0 2px 10px ${C.sub}59` }
            : { marginTop:2, fontWeight:750, boxShadow:`0 2px 10px ${C.Bshadow}` }}>
          {hasDraft ? t.btnContinueWorkout : t.btnStartToday}
        </Button>
      </div>
    </div>
  );
}

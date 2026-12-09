/* Peak30 – Version 1
   Daten liegen nur lokal auf dem Gerät (localStorage). Backup über "Mehr". */
(function(){
"use strict";

const KEY = "peak30-vorschau";
const NATIVE = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
const LN = NATIVE && window.Capacitor.Plugins ? window.Capacitor.Plugins.LocalNotifications : null;
const STEPS = !NATIVE ? null : ((window.Capacitor.Plugins && window.Capacitor.Plugins.Steps)
  || (typeof window.Capacitor.registerPlugin === "function" ? window.Capacitor.registerPlugin("Steps") : null));
const DAY_SHIFT_H = 4; // Tageswechsel um 4 Uhr nachts
const SCAN_LIB = NATIVE ? "lib/html5-qrcode.min.js" : "https://cdn.jsdelivr.net/npm/html5-qrcode@2.3.8/html5-qrcode.min.js";
const CAT = { m:{n:"Mahlzeit",c:"var(--acc2)"}, s:{n:"Snack",c:"var(--snack)"}, z:{n:"Süßes",c:"var(--sweet)"} };

// ---------- Speicher ----------
function defaults(){
  return {
    v:1,
    settings:{ kcal:1900, kcalSun:2500, protein:150, water:2000, snack:400, sweet:150, steps:4000,
               close:"23:00", birthday:"", startWeight:80, goalWeight:75, glass:250, neckSafe:false, neckUntil:"", trainPause:"", rest:75 },
    rem:{ on:false, water:"10:00,12:00,14:00,16:00,18:00,20:00", closeWarn:true, weigh:"07:30", sundayWaist:true, creatine:"10:00" },
    days:{}, weights:{}, waists:{}, myFoods:{}, uses:{},
    stats:{ scans:0, lastBackup:null, created:new Date().toISOString() },
    xpSeen:0, lvlSeen:1
  };
}
let S;
try { S = JSON.parse(localStorage.getItem(KEY)) || defaults(); } catch(e){ S = defaults(); }
const D0 = defaults();
S.settings = Object.assign({}, D0.settings, S.settings||{});
for (const k of ["days","weights","waists","myFoods","uses","inj","fridge","offers","units","lastAmt"]) S[k] = S[k] || {};
S.meals = S.meals || [];
S.shop = S.shop || [];
S.workouts = S.workouts || [];
S.stats = Object.assign({}, D0.stats, S.stats||{});
S.rem = Object.assign({}, D0.rem, S.rem||{});
// Vorschau: Beispieldaten, damit man direkt etwas sieht (nur beim allerersten Öffnen)
if (!localStorage.getItem(KEY)){
  const F = n => { const f = P30_FOODS.find(x => x[0].startsWith(n)) || P30_FOODS[0]; return { name:f[0], kcal100:f[1], p100:f[2], portion:f[3], portionG:f[4], cat:f[5], src:"Basis" }; };
  const plan = { f:[["Haferflocken", 60, "08:10"], ["Skyr", 250, "08:10"]], m:[["Hähnchenbrust gegart", 150, "13:00"], ["Reis gekocht", 200, "13:00"]],
    a:[["Vollkornbrot", 100, "19:00"], ["Gouda", 50, "19:00"]], s:[["Banane", 120, "16:00"]] };
  const today = new Date(); today.setHours(12);
  for (let i = 6; i >= 1; i--){ const dt = new Date(today); dt.setDate(dt.getDate() - i); const k = dt.getFullYear() + "-" + String(dt.getMonth()+1).padStart(2,"0") + "-" + String(dt.getDate()).padStart(2,"0");
    const d = S.days[k] = { e:[], w:1500 + (i % 3) * 400, st:5000 + i * 900, sp:{ kreatin:i % 3 !== 0 } };
    for (const [sl, arr] of Object.entries(plan)) for (const [n, g, t] of arr){ const it = F(n);
      d.e.push({ id:"d" + i + sl + n.slice(0,3), name:it.name, cat:it.cat, t, slot:sl, g, kcal:Math.round(it.kcal100*g/100), p:Math.round(it.p100*g/10)/10 });
      const u = S.uses[it.name] || (S.uses[it.name] = { n:0, it:Object.assign({}, it, { src:"Favorit" }) }); u.n++; S.lastAmt[it.name] = { mode:"g", g }; }
    S.weights[k] = Math.round((82.4 - (6 - i) * 0.15) * 10) / 10; }
  S.supps = [{ id:"kreatin", name:"Kreatin", dose:"5 g", time:"10:00" }];
  S.stats.welcomeOk = true; S.profileSkipped = true; S.stats.lastBackup = new Date().toISOString();
  S.settings.startWeight = 83; S.settings.goalWeight = 76;
  localStorage.setItem(KEY, JSON.stringify(S));
}
// Supplements: wer schon Daten hat (Alexander), behält Kreatin; neue Nutzer starten ohne
if (!S.supps){
  S.supps = Object.keys(S.days).length ? [{ id:"kreatin", name:"Kreatin", dose:"5 g", time:S.rem.creatine || "" }] : [];
  save();
}
function save(){ try { localStorage.setItem(KEY, JSON.stringify(S)); } catch(e){ toast("Speichern fehlgeschlagen!"); } }
const SUPP_PRESETS = [
  { id:"kreatin", name:"Kreatin", dose:"5 g", e:"💪" }, { id:"vitd", name:"Vitamin D3", dose:"1 Kapsel", e:"☀️" },
  { id:"omega3", name:"Omega-3", dose:"1–2 Kapseln", e:"🐟" }, { id:"magnesium", name:"Magnesium", dose:"1 Tablette", e:"🌙" },
  { id:"zink", name:"Zink", dose:"1 Tablette", e:"🛡️" }, { id:"multi", name:"Multivitamin", dose:"1 Tablette", e:"💊" },
  { id:"eisen", name:"Eisen", dose:"1 Tablette", e:"🩸" }, { id:"b12", name:"Vitamin B12", dose:"1 Tablette", e:"🔋" },
  { id:"ashwa", name:"Ashwagandha", dose:"1 Kapsel", e:"🌿" } ];
const suppEmoji = id => (SUPP_PRESETS.find(p => p.id === id) || {}).e || "💊";
const suppTaken = (d, id) => !!((d.sp && d.sp[id]) || (id === "kreatin" && d.kr));
const allSupps = d => S.supps.length > 0 && S.supps.every(x => suppTaken(d, x.id));
const anySupp = d => !!(d.kr || (d.sp && Object.values(d.sp).some(Boolean)));
// Mahlzeiten-Slots: automatisch über die Uhrzeit, per Eintrag änderbar
const SLOTS = [["f","🍳","Frühstück"],["m","🍽️","Mittag"],["a","🌆","Abend"],["s","🍿","Snacks"]];
function slotOf(e){
  if (e.slot) return e.slot;
  const [h, m] = String(e.t || "12:00").split(":").map(Number), mm = h*60 + (m||0);
  if (mm >= DAY_SHIFT_H*60 && mm < 11*60) return "f";
  if (mm >= 11*60 && mm < 15*60) return "m";
  if (mm >= 17*60 && mm < 22*60) return "a";
  return "s";
}
const slotName = id => (SLOTS.find(x => x[0] === id) || SLOTS[3])[2];
const clockHM = () => new Date().toLocaleTimeString("de-DE",{hour:"2-digit",minute:"2-digit"});
const cloneEntry = (e, slot) => { const c = Object.assign({}, e, { id:uid(), t:clockHM() }); if (slot) c.slot = slot; return c; };
// Bilder (Gemini-Raster, zugeschnitten als WebP in img/)
const ic = (n, sz) => `<img class="ic" src="img/ic-${n}.webp" alt="" width="${sz||22}" height="${sz||22}">`;
// Maskottchen „Peaky“: Pose = Datei in img/mascot/, Animation per CSS-Klasse a-<pose>
const peaky = (pose, sz, cls) => `<img class="peaky a-${pose} ${cls||""}" src="img/mascot/${pose}.webp" alt="" width="${sz||104}" height="${sz||104}">`;
const EMPTY_POSE = { food:"eat", fridge:"shop", shop:"shop", pause:"rest", welcome:"wave" };
const emptyImg = (n, text) => `<div class="emptyImg">${peaky(EMPTY_POSE[n] || "think", 120)}<div>${text}</div></div>`;
function confetti(){ const C = ["#58cc02","#1cb0f6","#ff4b4b","#ffc800","#ce82ff"];
  for (let i = 0; i < 60; i++){ const d = document.createElement("div"); d.className = "conf"; d.style.left = Math.random()*100 + "vw";
    d.style.background = C[i % 5]; d.style.animationDelay = Math.random()*.4 + "s"; document.body.appendChild(d); setTimeout(() => d.remove(), 2300); } }
const sexOf = () => (S.profile && S.profile.sex === "w") ? "w" : "m";
const ACH_IMG = ["first-entry","first-scan","scan-pro","water7","protein7","goal7","streak7","streak30","streak100","supps30","steps10k","first-weigh","waist","1kg","3kg","5kg","goal-weight","photos4","first-train","train10","train-week","backup","kitchen7"];
const rankOf = L => { let r = P30_TITLES[0][0]; for (const [l] of P30_TITLES) if (L >= l) r = l; return r; };
const rankImg = (L, sz) => `<img src="img/rank-${rankOf(L)}.webp" alt="" width="${sz}" height="${sz}">`;
function toggleSupp(d, id, val){
  d.sp = d.sp || {}; const v = val == null ? !suppTaken(d, id) : val;
  if (v) d.sp[id] = true; else { delete d.sp[id]; if (id === "kreatin") d.kr = false; }
}

// ---------- Helfer ----------
const $ = s => document.querySelector(s);
const esc = s => String(s==null?"":s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const r0 = n => Math.round(n||0);
const r1 = n => Math.round((n||0)*10)/10;
const fmt = n => r0(n).toLocaleString("de-DE");
const pad = n => String(n).padStart(2,"0");
function keyOf(d){ return d.getFullYear()+"-"+pad(d.getMonth()+1)+"-"+pad(d.getDate()); }
function dayKey(t){ const d = new Date((t||Date.now()) - DAY_SHIFT_H*3600e3); return keyOf(d); }
function calKey(){ return keyOf(new Date()); }
function parseKey(k){ const [y,m,d] = k.split("-").map(Number); return new Date(y, m-1, d); }
function addDays(k, n){ const d = parseKey(k); d.setDate(d.getDate()+n); return keyOf(d); }
let viewDay = null;
const curDay = () => viewDay || dayKey();
function addWater(ml){ const d = day(curDay()); ml = Math.round(ml); if (!ml) return; d.w = Math.max(0, d.w + ml); (d.wl || (d.wl = [])).push(ml); }
function undoWater(){ const d = day(curDay()); const last = (d.wl && d.wl.length) ? d.wl.pop() : S.settings.glass; d.w = Math.max(0, d.w - last); }
function day(k){ return S.days[k] || (S.days[k] = { e:[], w:0, st:0 }); }
function peekDay(k){ return S.days[k] || { e:[], w:0, st:0 }; }
function baseKcal(k){ return parseKey(k).getDay() === 0 ? S.settings.kcalSun : S.settings.kcal; }
// Bewegung zurückbuchen: nur über der Grundbewegung, nur zur Hälfte, max. 500 kcal
function earned(k){
  if (S.settings.earn === false) return { steps:0, train:0, total:0 };
  const d = peekDay(k), w = S.settings.startWeight || 83;
  const steps = Math.max(0, (d.st || 0) - 3000) * 0.0005 * w * 0.5;
  const train = (S.workouts || []).filter(x => x.date === k && x.type !== "W").reduce((a, x) => a + (x.min || 0) * 5 * 0.5, 0);
  const total = Math.min(500, Math.round(steps + train));
  return { steps:Math.round(steps), train:Math.round(train), total };
}
function goalKcal(k){ return baseKcal(k) + earned(k).total; }
function totals(k){
  const d = peekDay(k); const t = { kcal:0, p:0, s:0, z:0, n:d.e.length };
  for (const e of d.e){ t.kcal += e.kcal; t.p += e.p; if (e.cat==="s") t.s += e.kcal; if (e.cat==="z") t.z += e.kcal; }
  return t;
}
function uid(){ return Date.now().toString(36)+Math.random().toString(36).slice(2,6); }
function nowHM(){ const d = new Date(); return d.getHours()*60+d.getMinutes(); }
function hmToMin(s){ const [h,m] = (s||"23:00").split(":").map(Number); return h*60+(m||0); }
function defaultCat(){ const h = new Date().getHours(); return (h>=17 || h<4) ? "s" : "m"; }
// Kategorie-Vorschlag: Süßes bleibt Süßes, Leichtes (Gemüse) nie Snack, tagsüber alles Mahlzeit
function catFor(it){
  if (it.cat === "z") return "z";
  if (!it.dish && it.kcal100 != null && it.kcal100 < 60) return "m";
  // Eiweiß-Snacks (ab 35 % der Kalorien aus Eiweiß) belasten nie das Snack-Budget
  const kc = it.dish ? it.kcal : it.kcal100, pr = it.dish ? it.p : it.p100;
  if (kc > 0 && pr * 4 / kc >= 0.35) return "m";
  const h = new Date().getHours();
  if (h >= 4 && h < 17) return "m";
  return it.cat || "s";
}

// ---------- XP, Level, Serie ----------
function dayXP(k){
  const d = peekDay(k), t = totals(k), g = goalKcal(k); let x = 0;
  if (t.n > 0) x += 10;
  if (t.n > 0 && t.kcal >= g*0.5 && t.kcal <= g+50) x += 40;
  if (t.p >= S.settings.protein) x += 30;
  if (d.w >= S.settings.water) x += 20;
  if (d.st >= S.settings.steps) x += 20;
  if (allSupps(d)) x += 10;
  return x;
}
function streakInfo(){
  const keys = Object.keys(S.days).filter(k => S.days[k].e.length).sort();
  const today = dayKey();
  if (!keys.length) return { len:0, best:0 };
  let k = keys[0], bad = 0, len = 0, best = 0;
  while (k <= today){
    const t = totals(k), good = t.n > 0 && t.kcal <= goalKcal(k)+100;
    if (k === today && !good){ break; }
    if (good){ bad = 0; len++; }
    else { bad++; if (bad >= 2){ len = 0; bad = 0; } else len++; }
    best = Math.max(best, len);
    k = addDays(k, 1);
  }
  return { len, best };
}
function weekAvg(endKey){
  const vals = [];
  for (let i=0;i<7;i++){ const v = S.weights[addDays(endKey,-i)]; if (v) vals.push(v); }
  return vals.length ? vals.reduce((a,b)=>a+b,0)/vals.length : null;
}
function latestAvg(){ const ks = Object.keys(S.weights).sort(); return ks.length ? weekAvg(ks[ks.length-1]) : null; }

// Minus-XP für abgeschlossene Tage (ab Einführung der Regel, nicht rückwirkend)
function dayPenalty(k){
  const d = peekDay(k), t = totals(k), g = goalKcal(k), out = [];
  if (!t.n) out.push(["Nichts eingetragen", 30]);
  else if (t.kcal > g + 100) out.push(["Kalorien über dem Ziel", 20]);
  if (d.w < S.settings.water) out.push(["Wasserziel verpasst", 10]);
  if (S.supps.length && !allSupps(d)) out.push([S.supps.length === 1 ? S.supps[0].name + " vergessen" : "Supplements vergessen", 5]);
  return out;
}
function penaltyKeys(){
  const out = [], y = addDays(dayKey(), -1);
  if (!S.stats.penaltyFrom) return out;
  for (let k = S.stats.penaltyFrom; k <= y; k = addDays(k, 1)) out.push(k);
  return out;
}
function trainPenaltyWeeks(){
  const out = []; if (!S.stats.trainFrom) return out;
  const from = [S.stats.trainFrom, S.settings.trainPause || ""].sort().pop();
  let mon = parseKey(from); mon.setDate(mon.getDate() + ((8 - (mon.getDay() || 7)) % 7 || 7)); // nächster Montag
  const today = parseKey(dayKey());
  while (true){ const end = new Date(mon); end.setDate(end.getDate() + 7); if (end > today) break;
    const wk = weekKey(keyOf(mon)), n = S.workouts.filter(w => weekKey(w.date) === wk).length;
    if (n < 3) out.push([wk, (3 - n) * 15, n]); mon = end; }
  return out;
}
function totalPenalty(){ let x = 0; for (const k of penaltyKeys()) for (const p of dayPenalty(k)) x += p[1]; for (const w of trainPenaltyWeeks()) x += w[1]; return x; }
function sumP(list){ return list.reduce((a, p) => a + p[1], 0); }

const ACH = [
  ["🍽️","Erster Eintrag", () => Object.values(S.days).some(d => d.e.length)],
  ["📷","Erster Scan", () => S.stats.scans >= 1],
  ["🔎","Scanner-Profi (25 Scans)", () => S.stats.scans >= 25],
  ["💧","Wasser 7 Tage", () => Object.values(S.days).filter(d => d.w >= S.settings.water).length >= 7],
  ["🥩","Eiweiß 7 Tage", () => Object.keys(S.days).filter(k => totals(k).p >= S.settings.protein).length >= 7],
  ["🎯","Ziel 7 Tage", () => Object.keys(S.days).filter(k => { const t = totals(k), g = goalKcal(k); return t.n && t.kcal>=g*0.5 && t.kcal<=g+50; }).length >= 7],
  ["🔥","Serie 7", () => streakInfo().best >= 7],
  ["☄️","Serie 30", () => streakInfo().best >= 30],
  ["👑","Serie 100", () => streakInfo().best >= 100],
  ["💊","Supplements 30 Tage", () => Object.values(S.days).filter(anySupp).length >= 30],
  ["🚶","10.000 Schritte", () => Object.values(S.days).some(d => d.st >= 10000)],
  ["⚖️","Erstes Wiegen", () => Object.keys(S.weights).length >= 1],
  ["📏","Bauch gemessen", () => Object.keys(S.waists).length >= 1],
  ["🥉","−1 kg", () => { const a = latestAvg(); return a && S.settings.startWeight - a >= 1; }],
  ["🥈","−3 kg", () => { const a = latestAvg(); return a && S.settings.startWeight - a >= 3; }],
  ["🥇","−5 kg", () => { const a = latestAvg(); return a && S.settings.startWeight - a >= 5; }],
  ["🏁","Zielgewicht", () => { const a = latestAvg(); return a && a <= S.settings.goalWeight; }],
  ["📸","Fotos 4 Wochen", () => Object.keys(S.photoWeeks||{}).length >= 4],
  ["🏋️","Erstes Training", () => S.workouts.length >= 1],
  ["💪","10 Trainings", () => S.workouts.length >= 10],
  ["🗓️","3 Trainings in einer Woche", () => { const c = {}; S.workouts.forEach(w => c[weekKey(w.date)] = (c[weekKey(w.date)]||0) + 1); return Object.values(c).some(n => n >= 3); }],
  ["💾","Backup gemacht", () => !!S.stats.lastBackup],
  ["🌙","Küche zu (7 Tage)", () => (S.stats.closedDays||0) >= 7]
];
function achGot(){ return ACH.filter(a => { try { return a[2](); } catch(e){ return false; } }); }

function totalXP(){
  let x = 0;
  for (const k of Object.keys(S.days)) x += dayXP(k);
  x += Object.keys(S.weights).length * 10;
  x += Object.keys(S.waists).length * 15;
  x += achGot().length * 50;
  x += Object.keys(S.photoWeeks || {}).length * 20;
  x += S.workouts.length * 50;
  x -= totalPenalty();
  return Math.max(0, x);
}
const lvlNeed = L => 50*L*(L-1);
function levelOf(xp){ let L = 1; while (xp >= lvlNeed(L+1)) L++; return L; }
function titleOf(L){ let t = P30_TITLES[0][1]; for (const [l,n] of P30_TITLES) if (L >= l) t = n; return t; }

// ---------- UI-Grundgerüst ----------
let tab = "heute";
function toast(msg, cls){
  const el = document.createElement("div"); el.className = "toast "+(cls||""); el.textContent = msg;
  $("#toasts").appendChild(el); setTimeout(() => el.remove(), cls==="lvlup" ? 3200 : 2000);
}
function header(){
  const xp = totalXP(), L = levelOf(xp), a = lvlNeed(L), b = lvlNeed(L+1);
  $("#hdrLvl").textContent = "Lv " + L;
  $("#hdrXp").style.width = Math.min(100, (xp-a)/(b-a)*100) + "%";
  $("#hdrStreak").textContent = "🔥 " + streakInfo().len;
  return { xp, L };
}
function commit(){
  save(); if (typeof rescheduleSoon === "function") rescheduleSoon();
  const { xp, L } = header();
  if (xp > S.xpSeen) toast("+" + (xp - S.xpSeen) + " XP");
  else if (xp < S.xpSeen) toast("−" + (S.xpSeen - xp) + " XP", "minus");
  if (L > S.lvlSeen) setTimeout(() => {
    const newRank = rankOf(L) > rankOf(S.lvlSeen || 1) || L === 1;
    confetti();
    openSheet(`<div class="lvlSheet">${newRank ? `<img src="img/rank-${rankOf(L)}.webp" alt="">` : peaky("champ", 180)}
      <div class="mut small">LEVEL UP</div><div class="big">Level ${L}</div><div style="font-weight:800;font-size:20px">${titleOf(L)}</div>
      ${newRank ? `<div class="mut" style="margin-top:6px">Neuer Rang freigeschaltet!</div>` : ""}
      <button class="btn full" id="lvOk" style="margin-top:16px">Weiter so 💪</button></div>`);
    $("#lvOk").onclick = closeSheet; }, 300);
  S.xpSeen = xp; S.lvlSeen = Math.max(S.lvlSeen, L); save();
  render();
}
function go(t){
  if (t === "level"){ koerperMode = "level"; t = "koerper"; }
  tab = t;
  document.querySelectorAll(".tabs button").forEach(b => b.classList.toggle("on", b.dataset.tab === (t === "mehr" || t === "erinnerungen" ? "koerper" : t)));
  window.scrollTo(0,0); render();
}
function render(){ ({ heute:vHeute, essen:vEssen, training:vTraining, koerper:vKoerper, level:() => { koerperMode = "level"; vKoerper(); }, mehr:vMehr, erinnerungen:vErinnerungen })[tab](); }
function openSheet(html){ $("#sheetIn").innerHTML = `<button class="sheetX" id="sheetX" aria-label="Schließen">✕</button>` + html; $("#sheet").classList.remove("hidden"); $("#sheetX").onclick = closeSheet; $("#sheetIn").scrollTop = 0; }
let addSlot = null;
function undoBar(msg, undo){
  const old = $("#undoBar"); if (old) old.remove();
  const el = document.createElement("div"); el.id = "undoBar"; el.innerHTML = `<span>${msg}</span><button>Rückgängig</button>`;
  document.body.appendChild(el); el.querySelector("button").onclick = () => { undo(); el.remove(); };
  setTimeout(() => el.remove(), 4500);
}
function closeSheet(){ fromFridge = false; addSlot = null; stopScan(); $("#sheet").classList.add("hidden"); $("#sheetIn").innerHTML = ""; }
$("#sheet").addEventListener("click", e => { if (e.target.id === "sheet") closeSheet(); });
document.querySelectorAll(".tabs button").forEach(b => b.addEventListener("click", () => { if (b.dataset.tab === "heute") viewDay = null; if (b.dataset.tab === "koerper") koerperMode = "koerper"; go(b.dataset.tab); }));
$("#hdrLvl").addEventListener("click", () => { koerperMode = "level"; go("koerper"); });

function ring(val, max, color){
  const R = 64, C = 2*Math.PI*R, f = Math.max(0, Math.min(1, max ? val/max : 0));
  return `<svg width="150" height="150" viewBox="0 0 150 150"><circle cx="75" cy="75" r="${R}" fill="none" stroke="var(--card2)" stroke-width="12"/>
    <circle cx="75" cy="75" r="${R}" fill="none" stroke="${color}" stroke-width="12" stroke-linecap="round" stroke-dasharray="${C}" stroke-dashoffset="${C*(1-f)}"/></svg>`;
}
// Drei Ringe ineinander wie bei Apple Fitness. rings: [{v, max, c}]
function peakyMood(k, t, d, g, closed, past){
  const st = S.settings, h = new Date().getHours(), left = g - t.kcal, pLeft = st.protein - t.p;
  if (past) return { pose:"think", text:"Du schaust dir einen vergangenen Tag an." };
  if (closed) return { pose:"sleep", text:"Küche ist zu. Zähne putzen, Wasser trinken, ab ins Bett. 💤" };
  const yk = addDays(k, -1);
  if (h < 12 && S.stats.penaltyFrom && yk >= S.stats.penaltyFrom && dayPenalty(yk).length >= 2) return { pose:"sad", text:"Gestern lief's nicht so. Egal – heute holen wir uns die XP zurück!" };
  if (t.n && left >= -100 && left <= g*0.25 && pLeft <= 0 && d.w >= st.water) return { pose:"cheer", text:"Alle Ziele geschafft! Du bist ein Gipfelstürmer. 🎉" };
  if (trainToday().length) return { pose:"flex", text:"Training erledigt! Deine Muskeln sagen danke. 💪" };
  const should = st.water * Math.min(1, Math.max(0, (h - 8) / 14));
  if (h >= 10 && d.w + 250 < should) return { pose:"drink", text:`Zeit für Wasser! Du hängst ${fmt(should - d.w)} ml hinterher.` };
  if (!t.n && h < 12) return { pose:"wave", text:"Guten Morgen! Was gibt's zum Frühstück?" };
  if (h >= 18 && left > 100) return { pose:"think", text:`Noch ${fmt(left)} kcal frei. Schau unten, was noch passt.` };
  if (h >= 14 && pLeft > 30) return { pose:"eat", text:`Noch ${r0(pLeft)} g Eiweiß offen. Skyr oder ein Shake?` };
  if (left < -100) return { pose:"sad", text:"Etwas drüber heute. Kein Drama – morgen ist ein neuer Tag." };
  if (!t.n) return { pose:"wave", text:"Hey! Trag dein erstes Essen ein, dann geht's los." };
  return { pose:"thumbs", text:`Läuft! Noch ${fmt(Math.max(0, left))} kcal übrig.` };
}
function rings3(rs){
  const S0 = 170, W = 17, gap = 3; let out = "";
  rs.forEach((r, i) => {
    const R = S0/2 - W/2 - i*(W+gap), C = 2*Math.PI*R, f = Math.max(0, r.max ? r.v/r.max : 0), shown = Math.min(1, f);
    out += `<circle cx="${S0/2}" cy="${S0/2}" r="${R}" fill="none" stroke="${r.c}" stroke-opacity=".22" stroke-width="${W}"/>
      <circle class="rg" cx="${S0/2}" cy="${S0/2}" r="${R}" fill="none" stroke="${r.c}" stroke-width="${W}" stroke-linecap="round"
        stroke-dasharray="${C}" stroke-dashoffset="${C*(1-shown)}" style="--from:${C}"/>`;
  });
  return `<svg width="${S0}" height="${S0}" viewBox="0 0 ${S0} ${S0}" style="transform:rotate(-90deg)">${out}</svg>`;
}
function bar(val, max, color, goodOver){
  const f = Math.max(0, Math.min(1, max ? val/max : 0));
  return `<div class="bar"><div style="width:${f*100}%;background:${val>max && !goodOver ? "var(--bad)" : color}"></div></div>`;
}

// ---------- Heute ----------
// Peaky sagt immer nur das Wichtigste (ersetzt die Hinweis-Banner)
function peakyMsg(k, t, d, g, closed, past){
  const st = S.settings, now = nowHM(), close = hmToMin(st.close), h = new Date().getHours(), yk = addDays(k, -1);
  if (past) return { pose:"think", text:"Du schaust dir <b>" + parseKey(k).toLocaleDateString("de-DE",{weekday:"long",day:"2-digit",month:"2-digit"}) + "</b> an. Neue Einträge landen an diesem Tag." };
  if (closed) return { pose:"sleep", text:"Küche ist zu. Zähne putzen, Wasser trinken, ab ins Bett. 💤" };
  const toClose = (close - now + 1440) % 1440;
  if (toClose <= 60) return { pose:"think", text:`Küche schließt in ${toClose} Min. Letzter Snack jetzt?` };
  if (h < 12 && !S.weights[calKey()]) return { pose:"wave", weigh:true, text:"Guten Morgen! Schon gewogen? Nach dem Klo, vor dem Frühstück." };
  if (h < 14 && S.stats.penaltyFrom && yk >= S.stats.penaltyFrom){ const pen = dayPenalty(yk);
    if (pen.length >= 2) return { pose:"sad", text:`Gestern −${sumP(pen)} XP (${pen.map(p => p[0]).join(", ")}). Heute holen wir sie zurück!` }; }
  if (parseKey(k).getDay() === 0 && !(S.photoWeeks||{})[weekKey(calKey())]) return { pose:"cheer", text:"Sonntag = Fotowoche! Mach dein Fortschrittsfoto unter „Ich“ (+20 XP).", go:"koerper" };
  const bk = S.stats.lastBackup ? (Date.now()-new Date(S.stats.lastBackup))/864e5 : 99;
  if (bk > 7 && Object.keys(S.days).length > 2) return { pose:"think", text:"Zeit für ein Backup, damit nichts verloren geht.", go:"mehr" };
  return peakyMood(k, t, d, g, closed, past);
}
function trainRow(){
  if (trainPaused()) return `<div class="card qrow"><span class="lbl">${ic("training", 26)} Training pausiert bis ${pauseDate()}</span></div>`;
  const wc = weekCount(), done = trainToday().length;
  return `<div class="card qrow"><span class="lbl">${ic("training", 26)} <span><b>Training</b><br><span class="mut small">${wc}/3 diese Woche</span></span></span>
    ${done ? `<span class="okTag">✓ heute</span>` : `<button class="btn" id="goTrain" style="padding:9px 16px">Start</button>`}</div>`;
}
function vHeute(){
  if (viewDay === dayKey()) viewDay = null;
  const k = curDay(), d = peekDay(k), t = totals(k), g = goalKcal(k), st = S.settings;
  const left = g - t.kcal, over = left < 0;
  const now = nowHM(), close = hmToMin(st.close), afterMid = close < DAY_SHIFT_H*60;
  const closed = afterMid ? (now >= close && now < DAY_SHIFT_H*60) : (now >= close || now < DAY_SHIFT_H*60);
  const past = !!viewDay, gs = st.glass || 320, ea = earned(k);
  const m = peakyMsg(k, t, d, g, closed, past);
  const entryRow = e => `
    <div class="entry tap" data-edit="${e.id}"><div class="nm"><div>${esc(e.name)}</div><div class="mut small">${e.g ? r0(e.g) + " g · " : ""}${r0(e.p)} g Eiweiß</div></div>
      <div class="kc">${fmt(e.kcal)}</div><button class="del" data-del="${e.id}">✕</button></div>`;
  const slots = SLOTS.map(([sid, icn, nm]) => {
    const es = d.e.filter(e => slotOf(e) === sid).sort((a, b) => (a.t||"").localeCompare(b.t||""));
    const kc = es.reduce((a, e) => a + e.kcal, 0);
    return `<div class="card slotCard"><div class="row between slotHd"><div class="lbl"><span style="font-size:20px">${icn}</span><b>${nm}</b>${es.length ? `<span class="mut small">${fmt(kc)} kcal</span>` : ""}</div>
      <div class="row" style="gap:6px">${es.length ? `<button class="lnk" data-msave="${sid}">Merken</button>` : ""}<button class="plus" data-add="${sid}" aria-label="${nm} hinzufügen">+</button></div></div>
      ${es.length ? es.map(entryRow).join("") : `<div class="mut small" style="padding:6px 0 2px">Noch nichts. Tipp auf +</div>`}</div>`;
  }).join("");
  const yd = peekDay(addDays(k, -1));

  $("#view").innerHTML = `
    <div class="daynav"><button class="btn sec" id="dPrev">‹</button>
      <div><b>${past ? parseKey(k).toLocaleDateString("de-DE",{weekday:"short",day:"2-digit",month:"2-digit"}) : "Heute"}</b>${past ? `<br><a href="#" id="dToday" class="small">zurück zu heute</a>` : ""}</div>
      <button class="btn sec" id="dNext" ${past ? "" : "disabled style='opacity:.3'"}>›</button></div>
    <div class="hero">${peaky(m.pose)}<div class="bubble">${m.text}
      ${m.weigh ? `<div class="row" style="margin-top:8px;gap:6px"><input id="qW" type="number" inputmode="decimal" placeholder="kg" style="padding:9px"><button class="btn" id="qWok" style="padding:9px 14px">✓</button></div>` : ""}
      ${m.go ? `<div style="margin-top:6px"><a href="#" id="pGo">Los →</a></div>` : ""}</div></div>
    <div class="card stats">
      <div class="stat"><div class="row"><span class="lab">🔥 Kalorien</span><span class="val">${fmt(t.kcal)} <span>/ ${fmt(g)}</span></span></div>${bar(t.kcal, g, t.kcal > g + 100 ? "var(--bad)" : "var(--r1)")}
        <div class="sub"><span class="${over ? "badT" : "okT"}">${over ? fmt(-left) + " drüber" : "noch " + fmt(left)}</span>${ea.total ? ` · +${fmt(ea.total)} Bewegung` : ""} · Snacks ${fmt(t.s)}/${st.snack} · Süßes ${fmt(t.z)}/${st.sweet}${parseKey(k).getDay() === 0 ? " · 🍕 Bestelltag" : ""}</div></div>
      <div class="stat"><div class="row"><span class="lab">🥩 Eiweiß</span><span class="val">${r0(t.p)} <span>/ ${st.protein} g</span></span></div>${bar(t.p, st.protein, "var(--r2)", true)}</div>
      <div class="stat"><div class="row"><span class="lab">💧 Wasser</span><span class="val">${fmt(d.w)} <span>/ ${fmt(st.water)} ml</span></span></div>${bar(d.w, st.water, "var(--r3)", true)}
        <div class="row" style="gap:8px;margin-top:10px"><button class="btn blue" id="wGlass" style="flex:2">🥛 +${gs} ml</button><button class="btn blue" id="w500" style="flex:1">+500</button><button class="btn sec" id="wMore" style="width:52px">⋯</button></div></div>
    </div>
    <div class="chipsRow">
      <button class="qchip" id="stEdit">${ic("steps", 22)} ${fmt(d.st)}<span>/${fmt(st.steps)}</span></button>
      ${S.supps.map(x => `<button class="qchip ${suppTaken(d, x.id) ? "on" : ""}" data-supp="${esc(x.id)}">${suppTaken(d, x.id) ? "✓" : suppEmoji(x.id)} ${esc(x.name)}</button>`).join("")}
      ${S.supps.length ? "" : `<button class="qchip ghost" id="goRem">${ic("supps", 22)} Supplements?</button>`}
    </div>
    ${trainRow()}
    ${slots}
    <div class="row" style="justify-content:center;gap:18px;margin:4px 0 10px">
      ${yd.e.length ? `<a href="#" id="copyY">📋 Von gestern übernehmen</a>` : ""}<a href="#" id="shareDay">📤 Tag teilen</a></div>`;

  $("#dPrev").onclick = () => { viewDay = addDays(k, -1); render(); window.scrollTo(0,0); };
  if (past) $("#dNext").onclick = () => { viewDay = addDays(k, 1); render(); window.scrollTo(0,0); };
  const dt = $("#dToday"); if (dt) dt.onclick = e => { e.preventDefault(); viewDay = null; render(); };
  const pg = $("#pGo"); if (pg) pg.onclick = e => { e.preventDefault(); if (m.go === "koerper") koerperMode = "koerper"; go(m.go); };
  const qw = $("#qWok"); if (qw) qw.onclick = () => { const v = parseFloat(String($("#qW").value).replace(",", ".")); if (!(v > 30 && v < 300)) return toast("Gewicht prüfen");
    S.weights[calKey()] = r1(v); toast("⚖️ " + String(r1(v)).replace(".", ",") + " kg gespeichert"); commit(); };
  const tg = $("#goTrain"); if (tg) tg.onclick = () => go("training");
  $("#wGlass").onclick = () => { addWater(gs); commit(); };
  $("#w500").onclick = () => { addWater(500); commit(); };
  $("#wMore").onclick = () => { openSheet(`<h2>💧 Wasser</h2><button class="btn full" id="wc">✏️ Eigene Menge eingeben</button><button class="btn sec full" id="wu" style="margin-top:10px">↩︎ Letzten Eintrag zurücknehmen</button>`);
    $("#wc").onclick = () => numberSheet("Wasser in ml", "", v => { if (v > 0 && v < 5000){ addWater(v); commit(); } });
    $("#wu").onclick = () => { undoWater(); closeSheet(); commit(); }; };
  document.querySelectorAll("[data-supp]").forEach(b => b.onclick = () => { toggleSupp(day(k), b.dataset.supp); commit(); });
  const gr = $("#goRem"); if (gr) gr.onclick = () => go("erinnerungen");
  $("#stEdit").onclick = () => STEPS ? syncSteps(true) : numberSheet("Schritte heute", d.st || "", v => { day(k).st = r0(v); commit(); });
  document.querySelectorAll("[data-add]").forEach(b => b.onclick = () => quickAdd(b.dataset.add));
  document.querySelectorAll("[data-del]").forEach(b => b.onclick = ev => { ev.stopPropagation(); const dd = day(k), e = dd.e.find(x => x.id === b.dataset.del);
    dd.e = dd.e.filter(x => x !== e); commit(); undoBar("Gelöscht: " + esc(e.name.slice(0, 24)), () => { day(k).e.push(e); commit(); }); });
  document.querySelectorAll("[data-edit]").forEach(el => el.onclick = () => editEntry(k, el.dataset.edit));
  document.querySelectorAll("[data-msave]").forEach(b => b.onclick = ev => { ev.stopPropagation(); saveMeal(k, b.dataset.msave); });
  const cy = $("#copyY"); if (cy) cy.onclick = e => { e.preventDefault(); copyDaySheet(addDays(k, -1), k); };
  $("#shareDay").onclick = e => { e.preventDefault(); shareDay(k); };
}

// ---------- Schnell-Eintragen pro Mahlzeit ----------
// Vorschläge: was du in dieser Mahlzeit sonst isst (letzte 30 Tage), max. 5 – die Liste wächst nie
function slotSuggestions(slot){
  const cnt = {}, today = dayKey();
  for (let i = 0; i < 30; i++){ const dd = S.days[addDays(today, -i)]; if (!dd) continue;
    for (const e of dd.e){ if (slotOf(e) !== slot) continue; const n = String(e.name).split(" · ")[0].split(" + ")[0]; cnt[n] = (cnt[n] || 0) + 1 + (i < 7 ? 1 : 0); } }
  const out = [];
  for (const m of S.meals.filter(m => m.slot === slot)) out.push({ meal:m, name:m.name, kcal:m.items.reduce((a, i) => a + i.kcal, 0), sc:99 });
  Object.entries(cnt).sort((a, b) => b[1] - a[1]).forEach(([n, c]) => { const u = S.uses[n]; if (u && u.it) out.push({ it:u.it, name:n, sc:c }); });
  if (!out.length) Object.values(S.uses).sort((a, b) => b.n - a.n).forEach(u => { if (u.it && !out.some(o => o.name === u.it.name) && catFor(u.it) === (slot === "s" ? "s" : catFor(u.it))) out.push({ it:u.it, name:u.it.name, sc:0 }); });
  return out.slice(0, 5).map(o => {
    if (o.meal) return o;
    const it = o.it, la = S.lastAmt[it.name] || {}, un = S.units[it.name] || {};
    if (it.dish) return Object.assign(o, { amt:1, kcal:it.kcal, info:"1 Portion" });
    const ug = un.unitG || it.unitG || it.portionG || 100, g = la.mode === "unit" ? (la.n || 1) * ug : (la.g || ug);
    return Object.assign(o, { amt:g, kcal:it.kcal100 * g / 100, info:(la.mode === "unit" ? (la.n || 1) + "× " + (un.unitName || it.unitName || it.portion || "Stück") : r0(g) + " g") });
  });
}
function quickAdd(slot){
  const [, icn, nm] = SLOTS.find(x => x[0] === slot);
  const sug = slotSuggestions(slot);
  const h = new Date().getHours(), eve = (slot === "a" || slot === "s") && h >= 17 ? eveningIdeas(curDay(), slot === "s" ? "s" : "m").list.filter(o => !o.meal && !sug.some(s => s.name === o.name)).slice(0, 3) : [];
  const row = (o, i, kind) => `<div class="entry tap" data-q="${kind}${i}"><div class="nm"><div>${esc(o.name)}</div><div class="mut small">${o.meal ? o.meal.items.length + " Teile" : esc(o.info || (o.grams ? o.grams + " g" : "1 Portion"))}</div></div>
    <div class="kc">${fmt(o.kcal)}</div>${o.meal ? "" : `<button class="del" data-qe="${kind}${i}" aria-label="Menge ändern">✎</button>`}</div>`;
  openSheet(`<h2>${icn} ${nm}</h2>
    <div class="row" style="gap:8px"><input id="qs" type="search" placeholder="Suchen: Skyr, Döner …" autocomplete="off"><button class="btn sec" id="qScan" style="padding:12px 14px">📷</button></div>
    <div id="qRes">
      ${sug.length ? `<h3 style="margin-top:14px">Sonst bei dir</h3><div class="card" style="padding:4px 14px">${sug.map((o, i) => row(o, i, "s")).join("")}</div>` : `<div class="mut small" style="margin:14px 2px">Noch keine Vorschläge. Was du einträgst, merkt sich die App für die nächsten Male.</div>`}
      ${eve.length ? `<h3>Passt noch ins Budget</h3><div class="card" style="padding:4px 14px">${eve.map((o, i) => row(o, i, "e")).join("")}</div>` : ""}
      <button class="btn sec full" id="qQuick" style="margin-top:6px">✏️ Selbst eintragen</button>
    </div>`);
  addSlot = slot;
  const pick = key => (key[0] === "s" ? sug : eve)[+key.slice(1)];
  document.querySelectorAll("[data-q]").forEach(el => el.onclick = () => { const o = pick(el.dataset.q);
    if (o.meal){ const dd = day(curDay()), added = o.meal.items.map(x => cloneEntry(x, slot)); added.forEach(x => dd.e.push(x)); closeSheet();
      undoBar("✓ " + esc(o.name), () => { const d2 = day(curDay()); d2.e = d2.e.filter(x => !added.includes(x)); commit(); }); commit(); return; }
    logEntry(o.it.dish ? o.it : o.it, o.it.dish ? 1 : (o.amt || o.grams || 100)); });
  document.querySelectorAll("[data-qe]").forEach(b => b.onclick = ev => { ev.stopPropagation(); const o = pick(b.dataset.qe); const s0 = addSlot; addSheet(Object.assign({}, o.it, o.it.dish ? {} : { presetG:o.amt || o.grams })); addSlot = s0; });
  $("#qScan").onclick = () => { const s0 = addSlot; scanSheet(); addSlot = s0; };
  $("#qQuick").onclick = () => { const s0 = addSlot; quickSheet($("#qs").value.trim()); addSlot = s0; };
  const qs = $("#qs");
  qs.oninput = () => { const q = norm(qs.value.trim()); if (!q){ return; }
    const words = q.split(/\s+/), res = allItems().filter(it => { const n = norm(it.name); return words.every(w => n.includes(w)); }).slice(0, 15);
    $("#qRes").innerHTML = (res.length ? `<div class="card" style="padding:4px 14px;margin-top:12px">${res.map((it, i) => `<div class="entry tap" data-r="${i}"><div class="nm"><div>${esc(it.name)}</div><div class="mut small">${it.dish ? fmt(it.kcal) + " kcal pro Portion" : fmt(it.kcal100) + " kcal / 100 g"}</div></div></div>`).join("")}</div>` : `<div class="mut small" style="margin:12px 2px">Nichts in deiner Liste.</div>`)
      + (q.length >= 3 ? `<button class="btn sec full" id="qOff" style="margin-top:6px">🌍 Online suchen</button>` : "")
      + `<button class="btn sec full" id="qQ2" style="margin-top:8px">✏️ „${esc(qs.value.trim())}“ selbst eintragen</button>`;
    document.querySelectorAll("[data-r]").forEach(el => el.onclick = () => { const s0 = addSlot; addSheet(res[+el.dataset.r]); addSlot = s0; });
    const qo = $("#qOff"); if (qo) qo.onclick = () => { const s0 = addSlot, term = qs.value.trim(); closeSheet(); addSlot = s0; tab = "essen"; essenMode = "add"; query = term; render(); offSearch(term); };
    $("#qQ2").onclick = () => { const s0 = addSlot; quickSheet(qs.value.trim()); addSlot = s0; };
  };
  setTimeout(() => qs.focus(), 80);
}

// Tagesbericht als Text (zum Teilen: Coach, Freund, KI-Chat, Notizen)
async function shareDay(k){
  const d = peekDay(k), t = totals(k), g = goalKcal(k), ea = earned(k);
  const lines = d.e.slice().sort((a, b) => (a.t||"").localeCompare(b.t||"")).map(e => `- ${e.t||"?"} ${e.name}${e.g ? " (" + r0(e.g) + " g)" : ""}: ${r0(e.kcal)} kcal, ${r0(e.p)} g Eiweiß [${CAT[e.cat].n}]`);
  const txt = `Peak30 – mein Tag ${parseKey(k).toLocaleDateString("de-DE",{weekday:"long",day:"2-digit",month:"2-digit"})}
Kalorien: ${fmt(t.kcal)} / ${fmt(g)} kcal${ea.total ? " (inkl. +" + ea.total + " Bewegung)" : ""}
Eiweiß: ${r0(t.p)} / ${S.settings.protein} g
Wasser: ${fmt(d.w)} / ${fmt(S.settings.water)} ml · Schritte: ${fmt(d.st)} ${S.supps.length ? " · Supplements: " + S.supps.map(x => x.name + (suppTaken(d, x.id) ? " ✓" : " ✗")).join(", ") : ""}
Snack: ${fmt(t.s)} / ${S.settings.snack} · Süßes: ${fmt(t.z)} / ${S.settings.sweet}
Gegessen:
${lines.join("\n") || "- nichts eingetragen"}`;
  try { if (navigator.share){ await navigator.share({ text:txt }); return; } } catch(e){ if (e && e.name === "AbortError") return; }
  try { await navigator.clipboard.writeText(txt); toast("📋 Kopiert – einfügen, wo du willst"); }
  catch(e){ openSheet(`<h2>Tag kopieren</h2><div class="mut small">Text markieren und kopieren:</div><textarea style="width:100%;height:300px;background:#f2f3f0;color:#3c3c3c;border:2px solid #e5e5e5;border-radius:14px;padding:10px;font-size:14px">${esc(txt)}</textarea>`); }
}

// Eintrag bearbeiten: Menge skaliert kcal/Eiweiß mit, oder Werte direkt ändern
function editEntry(k, id){
  const d = day(k), e = d.e.find(x => x.id === id); if (!e) return;
  let cat = e.cat;
  const base = { g:e.g || 0, portions:e.portions || 0, kcal:e.kcal, p:e.p };
  const hasG = base.g > 0, hasP = !hasG && base.portions > 0;
  openSheet(`<h2>Eintrag bearbeiten</h2>
    <label>Name</label><input id="eName" value="${esc(e.name)}">
    ${hasG ? `<label>Menge (g) – kcal und Eiweiß rechnen sich mit</label><input id="eAmt" type="number" inputmode="decimal" value="${r0(base.g)}">`
      : hasP ? `<label>Portionen – kcal und Eiweiß rechnen sich mit</label><input id="eAmt" type="number" inputmode="decimal" step="0.5" value="${base.portions}">` : ""}
    <div class="grid2"><div><label>kcal</label><input id="eK" type="number" inputmode="numeric" value="${r0(e.kcal)}"></div>
      <div><label>Eiweiß (g)</label><input id="eP" type="number" inputmode="decimal" value="${r1(e.p)}"></div></div>
    <label>Uhrzeit</label><input id="eT" type="time" value="${esc(e.t || "")}">
    <label>Mahlzeit</label><div class="seg" id="eSlot">${SLOTS.map(([id, ic, nm]) => `<button data-s="${id}" class="${slotOf(e) === id ? "on" : ""}">${ic} ${nm}</button>`).join("")}</div>
    <label>Kategorie</label>${catSeg("ecs", cat)}
    <button class="btn full" id="eSave" style="margin-top:14px">Speichern</button>
    <div class="row" style="margin-top:8px"><button class="btn sec" id="eAgain" style="flex:1">🔁 Nochmal essen</button><button class="btn bad" id="eDel" style="flex:1">Löschen</button></div>`);
  bindSeg("ecs", c => cat = c);
  let slot = e.slot || null;
  document.querySelectorAll("#eSlot button").forEach(b => b.onclick = () => { document.querySelectorAll("#eSlot button").forEach(x => x.classList.remove("on")); b.classList.add("on"); slot = b.dataset.s; });
  const num = id => parseFloat(String($(id).value).replace(",", "."));
  const amt = $("#eAmt");
  const exK = e.exK || 0, exP = e.exP || 0;
  if (amt) amt.oninput = () => { const v = num("#eAmt"), b = hasG ? base.g : base.portions; if (v > 0 && b > 0){ $("#eK").value = r0((base.kcal - exK) * v / b + exK); $("#eP").value = r1((base.p - exP) * v / b + exP); } };
  $("#eSave").onclick = () => {
    const kc = num("#eK"); if (!(kc >= 0)) return toast("Bitte kcal eingeben");
    e.name = $("#eName").value.trim() || e.name; e.kcal = r0(kc); e.p = r1(num("#eP") || 0); e.cat = cat; e.t = $("#eT").value || e.t; if (slot) e.slot = slot;
    if (amt){ const v = num("#eAmt"); if (v > 0){ if (hasG) e.g = v; else e.portions = v; } }
    closeSheet(); toast("✓ Gespeichert"); commit();
  };
  $("#eDel").onclick = () => { d.e = d.e.filter(x => x.id !== id); closeSheet(); commit(); };
  $("#eAgain").onclick = () => {
    const c = Object.assign({}, e, { id:uid(), t:new Date().toLocaleTimeString("de-DE",{hour:"2-digit",minute:"2-digit"}) });
    day(dayKey()).e.push(c); closeSheet(); toast("✓ Nochmal eingetragen"); commit();
  };
}

function numberSheet(title, val, cb){
  openSheet(`<h2>${esc(title)}</h2><input id="numIn" type="number" inputmode="decimal" value="${esc(val)}">
    <div class="row" style="margin-top:14px"><button class="btn sec" id="nCancel" style="flex:1">Abbrechen</button><button class="btn" id="nOk" style="flex:2">Speichern</button></div>`);
  const i = $("#numIn"); setTimeout(() => i.focus(), 50);
  $("#nCancel").onclick = closeSheet;
  $("#nOk").onclick = () => { const v = parseFloat(String(i.value).replace(",", ".")); if (!isNaN(v)){ closeSheet(); cb(v); } };
}

// ---------- Essen ----------
let curCat = null, query = "";
function allItems(){
  const a = [];
  for (const f of Object.values(S.myFoods)) a.push(Object.assign({ src:"Eigene" }, f));
  for (const [name, kcal100, p100, portion, portionG, cat] of P30_FOODS) a.push({ name, kcal100, p100, portion, portionG, cat, src:"Basis" });
  for (const [name, kcal, p, cat, hint] of P30_DISHES) a.push({ name, dish:true, kcal, p, cat, src:hint });
  return a;
}
function norm(s){ return s.toLowerCase().replace(/ä/g,"a").replace(/ö/g,"o").replace(/ü/g,"u").replace(/ß/g,"ss"); }
function itemLine(it, i){
  const info = it.dish ? `${fmt(it.kcal)} kcal · ${r0(it.p)} g Eiweiß pro ${it.perLabel || "Portion"}` : `${fmt(it.kcal100)} kcal · ${r1(it.p100)} g Eiweiß / 100 g`;
  return `<div class="list-item" data-it="${i}"><span class="dot" style="background:${CAT[it.cat||"m"].c}"></span>
    <div class="nm"><div>${esc(it.name)}</div><div class="mut small">${info}</div></div><span class="chip">${esc(it.src||"")}</span></div>`;
}
let shownItems = [];
let essenMode = "add";
function essenSeg(){
  const nShop = S.shop.filter(x => !x.done).length;
  if (essenMode !== "add") return `<div class="row" style="margin-bottom:12px"><button class="btn sec" data-em="add" id="essenSeg" style="padding:9px 14px">‹ Zurück</button></div>`;
  return `<div class="row" id="essenSegW" style="gap:10px;margin-bottom:14px">
    <button class="btn sec" data-em="fridge" style="flex:1;padding:11px 8px">🍳 Was koche ich?</button>
    <button class="btn sec" data-em="shop" style="flex:1;padding:11px 8px">🛒 Einkaufsliste${nShop ? " (" + nShop + ")" : ""}</button></div>`;
}
function bindEssenSeg(){ document.querySelectorAll("[data-em]").forEach(b => b.onclick = () => { essenMode = b.dataset.em; window.scrollTo(0,0); render(); }); }
// ---------- Abend-Vorschläge: was passt noch in die Rest-Kalorien? ----------
// [Name, kcal, Eiweiß, Kategorie m/s/z, Kühlschrank-Zutat (optional)] – fertige Ideen pro Portion
const EVENING = [
  ["Skyr natur 250 g mit 100 g Beeren", 200, 28, "m", "skyr,beeren"], ["Magerquark 250 g mit Zimt und Süßstoff", 170, 30, "m", "quark"],
  ["Hüttenkäse 200 g mit Gurke und Pfeffer", 190, 24, "m", "huettenkaese,gurke"], ["2 Eier gekocht + Gurke", 170, 13, "m", "eier,gurke"],
  ["Rührei aus 3 Eiern + Tomate", 260, 20, "m", "eier,tomaten"], ["Thunfisch (1 Dose) mit Gurke und Zwiebel", 140, 30, "m", "thunfisch,gurke,zwiebel"],
  ["Putenschinken-Wrap (1 Wrap, Salat, Skyr-Dip)", 300, 24, "m", "wraps,putenschinken,salat,skyr"], ["Hähnchen-Salat mit 150 g Hähnchen", 300, 45, "m", "haehnchen,salat"],
  ["Vollkornbrot (1 Scheibe) mit Putenschinken", 160, 14, "m", "vkbrot,putenschinken"], ["2 Scheiben Vollkornbrot mit Frischkäse light + Putenschinken", 330, 26, "m", "vkbrot,frischkaese|frischkaesen,putenschinken"],
  ["Gemüsepfanne mit 150 g Hähnchen", 320, 40, "m", "haehnchen,paprika|karotten"], ["Omelett aus 3 Eiern mit Gemüse", 280, 21, "m", "eier,paprika|tomaten"],
  ["Linsensuppe (1 Teller)", 300, 18, "m", "linsen"], ["Ofenkartoffel 250 g mit Kräuterquark", 320, 18, "m", "kartoffeln,quark|skyr"],
  ["Toast (2 Scheiben) mit Light-Käse überbacken", 260, 16, "m", "toast,kaeselight|kaese"],
  ["Protein-Pudding (1 Becher)", 150, 20, "z", "pudding"], ["Whey-Shake mit Wasser", 115, 23, "s", "whey"],
  ["Skyr mit Zero-Sirup (250 g)", 160, 28, "s", "skyr"], ["Gemüsesticks + Skyr-Knoblauch-Dip", 130, 16, "s", "karotten|paprika|gurke,skyr"],
  ["Gurke + Tomaten (große Schüssel)", 60, 3, "s", "gurke|tomaten"], ["Salzstangen 30 g", 105, 3, "s", "salzstangen"], ["Popcorn selbst gemacht (30 g Mais)", 140, 4, "s", "popcorn"],
  ["Beef Jerky 25 g", 80, 13, "s", "jerky"], ["Edamame 150 g (TK, gesalzen)", 180, 17, "s", "edamame"], ["Reiswaffeln (3 Stück)", 110, 2, "s", "reiswaffeln"],
  ["Laugenbrezel klein", 160, 5, "s", "brezel"], ["Saure Gurken (2 Stück)", 20, 1, "s", "gewuerzgurken"],
  ["Wrap-Nachos light (1 Wrap + 30 g Light-Käse)", 300, 15, "s", "wraps,kaeselight|kaese"], ["Chips 25 g", 135, 1, "s", "chips"],
  ["Apfel", 80, 0, "z", "apfel"], ["Banane", 105, 1, "z", "banane"], ["Mandarinen (3 Stück)", 90, 1, "z", "mandarinen"], ["Weintrauben 150 g", 105, 1, "z", "trauben"],
  ["Schokolade 2 Stück (20 g)", 110, 2, "z", "schoko"], ["Proteinriegel", 200, 20, "z", "proteinriegel"], ["Gummibärchen 25 g", 85, 2, "z", "gummi"],
  ["Eis am Stiel (Wassereis)", 60, 0, "z", "eis"], ["Magnum Mini", 160, 2, "z", "eis"], ["Kekse 2 Stück (Butterkeks)", 90, 2, "z", "kekse"],
  ["Skyr mit Kakao + Süßstoff", 180, 28, "z", "skyr,kakao"], ["TK-Beeren mit Skyr (\"Frozen Joghurt\")", 170, 22, "z", "beeren,skyr"],
  ["Kakao mit Milch 1,5 % (250 ml)", 150, 9, "z", "milch|milchn,kakao"]
];
const WHOLE_RE = /pizza|doner|box|burger|menu|baguette|sandwich|bowl|teller|lasagne|gericht|fertig|auflauf|durum|wrap|kebab|bagel|brotchen|schnitzel|currywurst|nudel|reis|suppe/;
function eveningIdeas(k, tab){
  const st = S.settings, t = totals(k), g = goalKcal(k), left = g - t.kcal, pLeft = st.protein - t.p;
  const limit = Math.min(left, tab === "s" ? st.snack - t.s : tab === "z" ? st.sweet - t.z : left);
  if (limit < 40) return { limit, list:[] };
  const out = [], seen = new Set();
  const score = (kcal, p, bonus) => (pLeft > 10 ? (p*4/Math.max(kcal, 1))*3 : 0) + (kcal/limit) + (bonus||0);
  const add = (o) => { if (seen.has(o.name)) return; seen.add(o.name); out.push(o); };
  // gespeicherte Mahlzeiten (nur Tab Mahlzeit)
  if (tab === "m") for (const m of S.meals){ const kc = m.items.reduce((a, i) => a + i.kcal, 0), pp = m.items.reduce((a, i) => a + i.p, 0);
    if (kc <= limit) add({ name:m.name, kcal:kc, p:pp, meal:m, tag:"Deine Mahlzeit", sc:score(kc, pp, 1.5) }); }
  // Favoriten
  for (const [name, u] of Object.entries(S.uses)){ const it = u.it; if (!it) continue; const c = catFor(it); if (c !== tab) continue;
    if (it.dish){ if (it.kcal <= limit) add({ name, kcal:it.kcal, p:it.p, it, tag:"Favorit", sc:score(it.kcal, it.p, 1 + Math.min(u.n, 10)/10) }); continue; }
    // übliche Menge: so viel, wie du sonst davon isst
    const la = S.lastAmt[name] || {}, un = S.units[name] || {}, unitG = un.unitG || it.unitG || it.portionG || 100;
    const usual = la.mode === "unit" ? (la.n || 1) * unitG : (la.g || unitG);
    const cap = tab === "m" ? limit : Math.min(limit, 200);
    let gr = usual;
    if (it.kcal100*gr/100 > cap){
      // Ganze Sachen (Pizza, Döner-Box, Burger …) nie halbieren, nur Portionierbares wie Chips, Nüsse, Schokolade
      if (tab === "m" || WHOLE_RE.test(norm(name))) continue;
      gr = Math.floor(cap/it.kcal100*100/5)*5; if (gr < 15) continue;
    }
    const kc = it.kcal100*gr/100, pp = it.p100*gr/100;
    add({ name, kcal:kc, p:pp, it:Object.assign({}, it, { presetG:gr }), grams:gr, tag:"Favorit", sc:score(kc, pp, 1 + Math.min(u.n, 10)/10) }); }
  // feste Ideen
  // Ideen: wenn du deinen Kühlschrank pflegst, nur was du wirklich da hast
  const useFridge = Object.keys(S.fridge).length > 0;
  for (const [name, kc, pp, c, need] of EVENING){ if (c !== tab || kc > limit) continue;
    const have = need.split(",").every(g => g.split("|").some(id => S.fridge[id]));
    if (useFridge && !have) continue;
    add({ name, kcal:kc, p:pp, it:{ name, dish:true, kcal:kc, p:pp, cat:c }, tag:useFridge ? "Hast du da" : "", sc:score(kc, pp, 0) }); }
  // Plan-Snacks/Shakes aus der Datenbank
  for (const [name, kc, pp, c, src] of P30_DISHES){ if (c !== tab || kc > limit || !/Snack|Shake/.test(src||"")) continue;
    const nd = (window.P30_NEEDS || {})[name]; if (useFridge && (!nd || !nd.every(g => g.split("|").some(id => S.fridge[id])))) continue;
    add({ name, kcal:kc, p:pp, it:{ name, dish:true, kcal:kc, p:pp, cat:c }, tag:"", sc:score(kc, pp, 0) }); }
  out.sort((a, b) => b.sc - a.sc);
  return { limit, list:out.slice(0, 8) };
}
let eveTab = null;
function eveningCard(k){
  const st = S.settings, t = totals(k), left = goalKcal(k) - t.kcal, pLeft = st.protein - t.p;
  if (left < 100) return `<div class="card eve"><div class="lbl" style="font-weight:800">🍽️ Was passt noch?</div><div class="mut small" style="margin-top:4px">Dein Kalorienziel ist für heute erreicht. Hunger? Wasser, Tee oder ein Zero-Getränk, und morgen geht's weiter. 💪</div></div>`;
  const tabs = [["m", "Mahlzeit"], ["s", "Snack"], ["z", "Süßes"]];
  if (!eveTab) eveTab = pLeft > 15 ? "m" : "s";
  const { limit, list } = eveningIdeas(k, eveTab);
  const rows = list.map((o, i) => `<div class="entry tap" data-eve="${i}"><div class="nm"><div>${esc(o.name)}</div>
      <div class="mut small">${o.grams ? o.grams + " g · " : ""}${r0(o.p)} g Eiweiß${o.tag ? ` · <span style="color:var(--r2)">${o.tag}</span>` : ""}</div></div><div class="kc">${fmt(o.kcal)}</div></div>`).join("");
  return `<div class="card eve">
    <div class="row between"><div class="lbl" style="font-weight:800">🍽️ Was passt noch?</div><div class="mut small">${fmt(left)} kcal übrig${pLeft > 5 ? " · " + r0(pLeft) + " g Eiweiß offen" : ""}</div></div>
    <div class="seg" id="eveSeg" style="margin:10px 0 4px">${tabs.map(([id, n]) => `<button data-et="${id}" class="${eveTab === id ? "on" : ""}">${n}</button>`).join("")}</div>
    ${eveTab !== "m" && limit < left ? `<div class="mut small" style="margin:4px 2px">Im ${eveTab === "s" ? "Snack" : "Süß"}-Budget sind noch ${fmt(Math.max(0, limit))} kcal frei.</div>` : ""}
    ${rows || `<div class="empty">${limit < 40 ? "Budget dafür ist heute aufgebraucht." : Object.keys(S.fridge).length ? "Nichts Passendes im Kühlschrank. Hak unter Essen → Kühlschrank an, was du da hast." : "Keine passende Idee mehr, schau in den anderen Reitern."}</div>`}
    ${Object.keys(S.fridge).length ? `<div class="mut small" style="margin-top:6px">Ideen nur mit dem, was in deinem Kühlschrank angehakt ist.</div>` : ""}
    <div class="mut small" style="margin-top:8px;text-align:center">Kein Hunger? Dann ist der Rest dein Bonus fürs Abnehmen. 💪</div>
  </div>`;
}
function bindEvening(k){
  document.querySelectorAll("#eveSeg button").forEach(b => b.onclick = () => { eveTab = b.dataset.et; const y = window.scrollY; render(); window.scrollTo(0, y); });
  const { list } = eveningIdeas(k, eveTab || "m");
  document.querySelectorAll("[data-eve]").forEach(el => el.onclick = () => { const o = list[+el.dataset.eve]; if (!o) return;
    if (o.meal) logMeal(o.meal); else { viewDay = null; addSheet(o.it); } });
}

// ---------- Gespeicherte Mahlzeiten & Tag kopieren ----------
function saveMeal(k, sid){
  const es = peekDay(k).e.filter(e => slotOf(e) === sid); if (!es.length) return;
  const def = "Mein " + slotName(sid) + (S.meals.some(m => m.name === "Mein " + slotName(sid)) ? " " + (S.meals.length + 1) : "");
  openSheet(`<h2>💾 Als Mahlzeit merken</h2>
    <div class="mut small">${es.map(e => esc(e.name)).join(", ")} · ${fmt(es.reduce((a, e) => a + e.kcal, 0))} kcal</div>
    <label>Name</label><input id="mName" value="${esc(def)}">
    <button class="btn full" id="mOk" style="margin-top:14px">Speichern</button>
    <div class="mut small" style="margin-top:8px">Findest du dann unter „Essen“ ganz oben und trägst alles mit einem Tipp ein.</div>`);
  $("#mOk").onclick = () => {
    const name = $("#mName").value.trim() || def;
    S.meals.push({ id:uid(), name:name.slice(0, 40), slot:sid, items:es.map(e => { const c = Object.assign({}, e); delete c.id; delete c.t; delete c.slot; return c; }) });
    save(); closeSheet(); toast("💾 „" + name.slice(0, 24) + "“ gemerkt");
  };
}
function logMeal(m){
  const d = day(curDay()); m.items.forEach(it => d.e.push(cloneEntry(it, m.slot)));
  m.n = (m.n || 0) + 1; toast("✓ " + m.name.slice(0, 28)); commit();
}
function copyDaySheet(from, to){
  const es = peekDay(from).e.slice().sort((a, b) => (a.t||"").localeCompare(b.t||""));
  const sel = new Set(es.map(e => e.id));
  const draw = () => {
    openSheet(`<h2>📋 Von gestern übernehmen</h2>
      <div class="mut small">Antippen zum Ab- oder Anwählen. Landet ${to === dayKey() ? "heute" : "am " + parseKey(to).toLocaleDateString("de-DE")}.</div>
      ${SLOTS.map(([sid, ic, nm]) => { const g = es.filter(e => slotOf(e) === sid); return g.length ? `<h3>${ic} ${nm}</h3>` + g.map(e => `
        <div class="entry tap" data-cp="${e.id}"><span>${sel.has(e.id) ? "✅" : "⬜️"}</span><div class="nm"><div>${esc(e.name)}</div><div class="mut small">${r0(e.p)} g Eiweiß</div></div><div class="kc">${fmt(e.kcal)}</div></div>`).join("") : ""; }).join("")}
      <button class="btn full" id="cpOk" style="margin-top:14px">${sel.size} übernehmen · ${fmt(es.filter(e => sel.has(e.id)).reduce((a, e) => a + e.kcal, 0))} kcal</button>`);
    document.querySelectorAll("[data-cp]").forEach(el => el.onclick = () => { const id = el.dataset.cp; sel.has(id) ? sel.delete(id) : sel.add(id); const y = $("#sheetIn").scrollTop; draw(); $("#sheetIn").scrollTop = y; });
    $("#cpOk").onclick = () => { if (!sel.size) return toast("Nichts ausgewählt");
      const d = day(to); es.filter(e => sel.has(e.id)).forEach(e => d.e.push(cloneEntry(e, slotOf(e))));
      closeSheet(); toast("✓ " + sel.size + " übernommen"); commit(); };
  };
  draw();
}

// ---------- Eigene Lebensmittel & Favoriten verwalten ----------
function foodManager(){
  const own = Object.entries(S.myFoods).sort((a, b) => a[1].name.localeCompare(b[1].name));
  const favs = Object.entries(S.uses).filter(([, u]) => u.it).sort((a, b) => b[1].n - a[1].n);
  openSheet(`<h2>✏️ Lebensmittel verwalten</h2>
    <button class="btn full" id="fmNew">➕ Neues Lebensmittel anlegen</button>
    <h3>Eigene & gescannte (${own.length})</h3>
    ${own.length ? own.map(([key, f]) => `<div class="entry tap" data-fedit="${esc(key)}"><span class="dot" style="background:${CAT[f.cat||"m"].c}"></span>
      <div class="nm"><div>${esc(f.name)}</div><div class="mut small">${f.dish ? fmt(f.kcal) + " kcal · " + r1(f.p) + " g Eiweiß pro " + (f.perLabel || "Portion") : fmt(f.kcal100) + " kcal · " + r1(f.p100) + " g Eiweiß / 100 g"}${f.barcode ? " · 🏷️" : ""}</div></div><div class="kc">✏️</div></div>`).join("")
      : `<div class="empty">Noch keine. Gescannte Produkte landen automatisch hier.</div>`}
    <h3>Favoriten (${favs.length})</h3>
    <div class="mut small" style="margin-bottom:6px">Erscheinen oben unter „Essen“. ✕ nimmt sie aus der Liste, deine Einträge bleiben.</div>
    ${favs.map(([name, u]) => `<div class="entry"><div class="nm"><div>${esc(name)}</div><div class="mut small">${u.n}× gegessen</div></div><button class="del" data-fdel="${esc(name)}">✕</button></div>`).join("") || `<div class="empty">Noch keine Favoriten.</div>`}`);
  $("#fmNew").onclick = () => foodEdit(null);
  document.querySelectorAll("[data-fedit]").forEach(el => el.onclick = () => foodEdit(el.dataset.fedit));
  document.querySelectorAll("[data-fdel]").forEach(b => b.onclick = () => { delete S.uses[b.dataset.fdel]; save(); foodManager(); if (tab === "essen") results(); });
}
function dishEdit(key){
  const f = S.myFoods[key], w = f.perLabel || "Portion"; let cat = f.cat || "m";
  openSheet(`<h2>Bearbeiten</h2>
    <label>Name</label><input id="fN" value="${esc(f.name)}">
    <div class="grid2"><div><label>kcal pro ${w}</label><input id="fK" type="number" inputmode="decimal" value="${esc(f.kcal)}"></div>
      <div><label>Eiweiß pro ${w}</label><input id="fP" type="number" inputmode="decimal" value="${esc(f.p)}"></div></div>
    <label>Kategorie</label>${catSeg("fcs", cat)}
    <button class="btn full" id="fSave" style="margin-top:14px">Speichern</button>
    <div class="row" style="margin-top:8px"><button class="btn sec" id="fBack" style="flex:1">← Zurück</button><button class="btn bad" id="fDel" style="flex:1">Löschen</button></div>`);
  bindSeg("fcs", c => cat = c);
  const num = id => parseFloat(String($(id).value).replace(",", "."));
  $("#fBack").onclick = foodManager;
  $("#fSave").onclick = () => { const name = $("#fN").value.trim(), k = num("#fK"); if (!name || !(k >= 0)) return toast("Name und kcal prüfen");
    const nf = Object.assign({}, f, { name, kcal:r0(k), p:r1(num("#fP") || 0), cat });
    if (f.name !== name && S.uses[f.name]){ S.uses[name] = S.uses[f.name]; delete S.uses[f.name]; }
    if (S.uses[name]) S.uses[name].it = Object.assign({}, nf, { src:"Favorit" });
    S.myFoods[key] = nf; save(); toast("✓ Gespeichert"); foodManager(); if (tab === "essen") results(); };
  $("#fDel").onclick = () => { if (confirm("„" + f.name + "“ löschen? Deine Einträge bleiben.")){ delete S.myFoods[key]; save(); foodManager(); if (tab === "essen") results(); } };
}
function foodEdit(key){
  if (key && S.myFoods[key].dish) return dishEdit(key);
  const f = key ? S.myFoods[key] : { name:"", kcal100:"", p100:"", portion:"Portion", portionG:100, cat:curCat || "m" };
  let cat = f.cat || "m";
  openSheet(`<h2>${key ? "Lebensmittel bearbeiten" : "Neues Lebensmittel"}</h2>
    <label>Name</label><input id="fN" value="${esc(f.name)}" placeholder="z. B. Omas Frikadelle">
    <div class="grid2"><div><label>kcal pro 100 g</label><input id="fK" type="number" inputmode="decimal" value="${esc(f.kcal100)}"></div>
      <div><label>Eiweiß pro 100 g</label><input id="fP" type="number" inputmode="decimal" value="${esc(f.p100)}"></div></div>
    <div class="grid2"><div><label>Portion heißt</label><input id="fU" value="${esc(f.unitName || f.portion || "Portion")}"></div>
      <div><label>Portion wiegt (g)</label><input id="fG" type="number" inputmode="decimal" value="${esc(f.unitG || f.portionG || 100)}"></div></div>
    <label>Kategorie</label>${catSeg("fcs", cat)}
    ${f.barcode ? `<div class="mut small" style="margin-top:8px">🏷️ Barcode ${esc(f.barcode)}: beim nächsten Scan gelten deine Werte.</div>` : ""}
    <button class="btn full" id="fSave" style="margin-top:14px">Speichern</button>
    <div class="row" style="margin-top:8px"><button class="btn sec" id="fBack" style="flex:1">← Zurück</button>${key ? `<button class="btn bad" id="fDel" style="flex:1">Löschen</button>` : ""}</div>`);
  bindSeg("fcs", c => cat = c);
  const num = id => parseFloat(String($(id).value).replace(",", "."));
  $("#fBack").onclick = foodManager;
  $("#fSave").onclick = () => {
    const name = $("#fN").value.trim(), k = num("#fK"), pp = num("#fP") || 0, g = num("#fG") || 100, u = $("#fU").value.trim() || "Portion";
    if (!name) return toast("Bitte einen Namen eingeben"); if (!(k >= 0 && k < 1000)) return toast("kcal pro 100 g prüfen");
    if (pp > 100) return toast("Eiweiß pro 100 g prüfen");
    const nf = Object.assign({}, f, { name, kcal100:r1(k), p100:r1(pp), portion:u, portionG:g, unitName:u, unitG:g, cat, src:"Eigene" });
    const kk = key || ("n" + uid()); S.myFoods[kk] = nf;
    if (key && f.name !== name && S.uses[f.name]){ S.uses[name] = S.uses[f.name]; delete S.uses[f.name]; }
    if (S.uses[name] && S.uses[name].it && !S.uses[name].it.dish) Object.assign(S.uses[name].it, { name, kcal100:nf.kcal100, p100:nf.p100, cat });
    save(); toast("✓ Gespeichert"); foodManager(); if (tab === "essen") results();
  };
  const fd = $("#fDel"); if (fd) fd.onclick = () => { if (confirm("„" + f.name + "“ löschen? Deine Einträge bleiben.")){ delete S.myFoods[key]; save(); foodManager(); if (tab === "essen") results(); } };
}

function vEssen(){
  if (essenMode === "fridge") return vFridge();
  if (essenMode === "shop") return vShop();
  if (!curCat) curCat = defaultCat();
  $("#view").innerHTML = `
    ${essenSeg()}
    <h2>Essen eintragen</h2>
    ${viewDay ? `<div class="banner warn">📅 Einträge landen am ${parseKey(viewDay).toLocaleDateString("de-DE",{weekday:"long",day:"2-digit",month:"2-digit"})}. <a href="#" id="eToday">Lieber heute</a></div>` : ""}
    <div class="grid2" style="margin-bottom:12px">
      <button class="btn" id="scanBtn" style="padding:18px">📷 Scannen</button>
      <button class="btn sec" id="quickBtn" style="padding:18px">✏️ Eigenes</button>
    </div>
    <input id="q" type="search" placeholder="Suchen: Hähnchen, Döner, Skyr …" value="${esc(query)}" autocomplete="off">
    <div id="results" style="margin-top:12px"></div>`;
  bindEssenSeg();
  const et = $("#eToday"); if (et) et.onclick = e => { e.preventDefault(); viewDay = null; render(); };
  $("#scanBtn").onclick = () => scanSheet();
  $("#quickBtn").onclick = () => quickSheet();
  const q = $("#q");
  q.oninput = () => { query = q.value; results(); };
  results();
}
function results(){
  const box = $("#results"); const qq = norm(query.trim());
  if (!qq){
    const favs = Object.values(S.uses).sort((a,b) => b.n - a.n).slice(0, 12).map(u => u.it);
    shownItems = favs;
    const tips = P30_DISHES.filter(d => d[4]==="Rezept" || d[4]==="Snack" || d[4]==="Shake").map(([name,kcal,p,cat,src]) => ({name,dish:true,kcal,p,cat,src}));
    const off = favs.length;
    shownItems = favs.concat(tips);
    const meals = S.meals.slice().sort((a, b) => (b.n||0) - (a.n||0));
    box.innerHTML = (meals.length ? `<h3>🍱 Deine Mahlzeiten</h3>` + meals.map(m => `<div class="entry tap" data-meal="${m.id}"><span>${(SLOTS.find(x => x[0] === m.slot) || SLOTS[3])[1]}</span>
        <div class="nm"><div>${esc(m.name)}</div><div class="mut small">${m.items.map(i => esc(i.name)).join(", ")}</div></div>
        <div class="kc">${fmt(m.items.reduce((a, i) => a + i.kcal, 0))}</div><button class="del" data-mdel="${m.id}">✕</button></div>`).join("") : "")
      + (favs.length ? `<h3>⭐ Deine Favoriten</h3>` + favs.map(itemLine).join("") : "")
      + `<button class="btn sec full" id="manFoods" style="margin:10px 0 2px">✏️ Eigene Lebensmittel & Favoriten verwalten</button>`
      + `<h3>Deine Plan-Rezepte & Snacks</h3>` + tips.map((it,i) => itemLine(it, i+off)).join("");
  } else {
    const words = qq.split(/\s+/);
    shownItems = allItems().filter(it => { const n = norm(it.name); return words.every(w => n.includes(w)); }).slice(0, 40);
    const mm = S.meals.filter(m => words.every(w => norm(m.name + " " + m.items.map(i => i.name).join(" ")).includes(w)));
    box.innerHTML = (mm.length ? `<h3>🍱 Deine Mahlzeiten</h3>` + mm.map(m => `<div class="entry tap" data-meal="${m.id}"><span>${(SLOTS.find(x => x[0] === m.slot) || SLOTS[3])[1]}</span>
        <div class="nm"><div>${esc(m.name)}</div><div class="mut small">${m.items.map(i => esc(i.name)).join(", ")}</div></div>
        <div class="kc">${fmt(m.items.reduce((a, i) => a + i.kcal, 0))}</div></div>`).join("") + (shownItems.length ? `<h3>Lebensmittel</h3>` : "") : "")
      + (shownItems.length ? shownItems.map(itemLine).join("") : (mm.length ? "" : `<div class="empty">Nichts in deiner Liste gefunden.</div>`))
      + (qq.length >= 3 ? `<button class="btn sec full" id="offSearch" style="margin-top:8px">🌍 In Open Food Facts suchen</button>` : "")
      + `<button class="btn sec full" id="qAsQuick" style="margin-top:8px">✏️ „${esc(query.trim())}“ selbst eintragen</button>`;
    const os = $("#offSearch"); if (os) os.onclick = () => offSearch(query.trim());
    $("#qAsQuick").onclick = () => quickSheet(query.trim());
  }
  box.querySelectorAll("[data-it]").forEach(el => el.onclick = () => addSheet(shownItems[+el.dataset.it]));
  const mf = $("#manFoods"); if (mf) mf.onclick = () => foodManager();
  box.querySelectorAll("[data-meal]").forEach(el => el.onclick = () => { const m = S.meals.find(x => x.id === el.dataset.meal); if (m) logMeal(m); });
  box.querySelectorAll("[data-mdel]").forEach(b => b.onclick = ev => { ev.stopPropagation(); const m = S.meals.find(x => x.id === b.dataset.mdel);
    if (m && confirm("Mahlzeit „" + m.name + "“ löschen? Deine Einträge bleiben.")){ S.meals = S.meals.filter(x => x !== m); save(); results(); } });
}

function catSeg(id, sel){
  return `<div class="seg" id="${id}">${Object.entries(CAT).map(([k,v]) => `<button data-c="${k}" class="${k===sel?"on":""}">${v.n}</button>`).join("")}</div>`;
}
function bindSeg(id, cb){
  document.querySelectorAll("#"+id+" button").forEach(b => b.onclick = () => {
    document.querySelectorAll("#"+id+" button").forEach(x => x.classList.remove("on")); b.classList.add("on"); cb(b.dataset.c);
  });
}

// Extras zum Draufschmieren/Dazugeben: [Name, kcal, Eiweiß]
const EXTRAS = [
  ["Rama dünn (5 g)", 27, 0], ["Rama normal (10 g)", 53, 0], ["Butter (10 g)", 74, 0],
  ["Frischkäse (20 g)", 50, 1.2], ["Frischkäse light (20 g)", 24, 1.8], ["Nutella (15 g)", 81, 1],
  ["Marmelade (20 g)", 50, 0], ["Honig (10 g)", 31, 0], ["Käsescheibe (25 g)", 90, 6],
  ["Ketchup (15 g)", 16, 0], ["Mayo (15 g)", 102, 0], ["Burgersoße (15 g)", 50, 0],
  ["Skyr-Dip (50 g)", 35, 5], ["Öl (1 TL)", 45, 0]
];
function extrasHtml(){
  return `<label>Extras (tippen = +1, lange drücken = weg)</label>
    <div class="extras" id="exBox">${EXTRAS.map((x,i) => `<button data-ex="${i}">${esc(x[0])}<b></b></button>`).join("")}</div>`;
}
function bindExtras(onChange){
  const cnt = {};
  document.querySelectorAll("#exBox button").forEach(b => {
    const i = +b.dataset.ex, show = () => { b.classList.toggle("on", !!cnt[i]); b.querySelector("b").textContent = cnt[i] ? " ×" + cnt[i] : ""; onChange(); };
    let t = null, long = false;
    b.addEventListener("touchstart", () => { long = false; t = setTimeout(() => { long = true; cnt[i] = 0; show(); }, 550); }, { passive:true });
    b.addEventListener("touchend", () => clearTimeout(t));
    b.addEventListener("contextmenu", e => { e.preventDefault(); cnt[i] = 0; show(); });
    b.onclick = () => { if (long){ long = false; return; } cnt[i] = (cnt[i]||0) + 1; show(); };
  });
  return () => { let k = 0, p = 0; const lab = [];
    for (const [i, n] of Object.entries(cnt)) if (n){ const x = EXTRAS[i]; k += x[1]*n; p += x[2]*n; lab.push(x[0].replace(/ \(.*\)/, "") + (n > 1 ? " ×" + n : "")); }
    return { kcal:k, p, label:lab.join(", ") }; };
}

function logEntry(it, amount, extra, label){
  const e = { id:uid(), name:it.name, cat:it.cat||curCat||"m", t:new Date().toLocaleTimeString("de-DE",{hour:"2-digit",minute:"2-digit"}) };
  if (it.dish){ e.kcal = it.kcal*amount; e.p = it.p*amount; e.portions = amount; }
  else { e.kcal = it.kcal100*amount/100; e.p = it.p100*amount/100; e.g = amount; }
  if (label) e.name += " · " + label;
  if (extra && extra.kcal){ e.kcal += extra.kcal; e.p += extra.p; e.name += " + " + extra.label; e.exK = r0(extra.kcal); e.exP = r1(extra.p); }
  e.kcal = r0(e.kcal); e.p = r1(e.p);
  if (addSlot) e.slot = addSlot;
  const dk = curDay(); day(dk).e.push(e);
  const u = S.uses[it.name] || (S.uses[it.name] = { n:0, it:null });
  u.n++; u.it = Object.assign({}, it, { src:"Favorit" }); delete u.it.barcodeNew;
  const fromHeute = !!addSlot; closeSheet(); if (fromHeute && tab !== "heute") tab = "heute";
  undoBar("✓ " + esc(it.name.slice(0, 26)), () => { const dd = day(dk); dd.e = dd.e.filter(x => x.id !== e.id); commit(); });
  commit();
}

// Typische Stückgewichte, wenn ein gescanntes Produkt keine Angabe hat
function guessUnit(it){
  const n = norm(it.name);
  const g = [[/salami|chorizo|pfefferbeisser/, "Scheibe", 10], [/schinken|aufschnitt|putenbrust|hahnchenbrust.*scheib|mortadella|lyoner|fleischwurst/, "Scheibe", 20],
    [/scheiblette|kase|gouda|edamer|cheddar|butterkase|tilsiter/, "Scheibe", 25], [/toast/, "Scheibe", 25], [/brot\b|vollkornbrot|mischbrot/, "Scheibe", 50],
    [/brotchen|semmel|schrippe|aufback/, "Brötchen", 60], [/wiener|wurstchen|frankfurter/, "Würstchen", 50], [/ei\b|eier/, "Ei", 58],
    [/riegel|bar\b/, "Riegel", 50], [/keks|cookie/, "Keks", 10], [/wrap|tortilla/, "Wrap", 62], [/nugget/, "Nugget", 18]];
  for (const [re, name, gr] of g) if (re.test(n)) return { name, g:gr };
  return null;
}

function addSheet(it){
  let cat = catFor(it);
  if (it.dish){
    let n = 1;
    const vars = (window.P30_VARS || {})[it.name] || [];
    // Vorauswahl: Light/mager, außer im Kühlschrank ist nur eine andere Variante
    const sel = vars.map(v => { const o = P30_VARTYPES[v[0]].o; if (S.fridge[o[0][3]]) return 0; const i = o.findIndex(x => S.fridge[x[3]]); return i > 0 ? i : 0; });
    const hasRec = !!(window.P30_RECIPES && P30_RECIPES[it.name]);
    openSheet(`<h2>${esc(it.name)}</h2><div class="mut">${fmt(it.kcal)} kcal · ${r0(it.p)} g Eiweiß pro ${it.perLabel || "Portion"}</div>
      ${hasRec ? `<button class="btn sec full" id="recBtn" style="margin-top:12px">📖 Rezept ansehen</button>` : ""}
      <label>${it.perLabel ? "Anzahl" : "Portionen"}</label><div class="seg" id="por">${(it.perLabel ? [1,2,3,4,6] : [0.5,1,1.5,2,3]).map(v => `<button data-v="${v}" class="${v===1?"on":""}">${String(v).replace(".",",")}</button>`).join("")}</div>
      ${vars.map((v, vi) => { const T = P30_VARTYPES[v[0]]; return `<label>${T.l}</label><div class="seg" data-vseg="${vi}">${T.o.map((o, oi) =>
        `<button data-vo="${oi}" class="${sel[vi]===oi?"on":""}">${o[0]}${(S.fridgeProd||{})[o[3]] ? " ✓" : (o[1] ? " +" + fmt(o[1]*v[1]) : "")}</button>`).join("")}</div>
        ${T.o.some(o => (S.fridgeProd||{})[o[3]]) ? `<div class="mut small">✓ = dein gescanntes Produkt: ${T.o.filter(o => (S.fridgeProd||{})[o[3]]).map(o => esc(S.fridgeProd[o[3]].name) + " (" + fmt(S.fridgeProd[o[3]].kcal100) + " kcal/100 g)").join(", ")}</div>` : ""}`; }).join("")}
      ${vars.some(v => v[0] === "hack") ? `<div class="mut small" id="hackTip" style="${vars.some((v, vi) => v[0]==="hack" && sel[vi]>0) ? "" : "display:none"}">Tipp: Fett nach dem Anbraten abgießen, das spart etwas.</div>` : ""}
      <details class="more"><summary>Extras & Kategorie</summary>${extrasHtml()}
      <label>Kategorie</label>${catSeg("cs", cat)}</details>
      <div class="card" style="margin-top:12px"><div class="big" id="sumK"></div><div class="mut" id="sumP"></div></div>
      <button class="btn full" id="addOk">Hinzufügen</button>`);
    let getEx = () => ({ kcal:0, p:0 });
    // Aufschlag je Gramm: echtes Produkt (falls gescannt) gegenüber der Standard-Variante, sonst Tabellenwert
    const dK = (v, vi) => { const T = P30_VARTYPES[v[0]], o = T.o[sel[vi]], pr = (S.fridgeProd||{})[o[3]], b0 = P30_BASE[T.o[0][3]];
      return pr && b0 ? (pr.kcal100 - b0[0])/100 : o[1]; };
    const dP = (v, vi) => { const T = P30_VARTYPES[v[0]], o = T.o[sel[vi]], pr = (S.fridgeProd||{})[o[3]], b0 = P30_BASE[T.o[0][3]];
      return pr && b0 ? (pr.p100 - b0[1])/100 : o[2]; };
    const hk = () => vars.reduce((a, v, vi) => a + dK(v, vi)*v[1], 0);
    const hp = () => vars.reduce((a, v, vi) => a + dP(v, vi)*v[1], 0);
    const vLabel = () => vars.map((v, vi) => sel[vi] ? P30_VARTYPES[v[0]].l + " " + P30_VARTYPES[v[0]].o[sel[vi]][0].toLowerCase() : "").filter(Boolean).join(", ");
    const upd = () => { const x = getEx(); $("#sumK").textContent = fmt((it.kcal + hk())*n + x.kcal); $("#sumP").textContent = `kcal · ${r0((it.p + hp())*n + x.p)} g Eiweiß`; };
    document.querySelectorAll("[data-vseg]").forEach(seg => seg.querySelectorAll("button").forEach(b => b.onclick = () => {
      sel[+seg.dataset.vseg] = +b.dataset.vo; seg.querySelectorAll("button").forEach(x => x.classList.toggle("on", x === b));
      const ht = $("#hackTip"); if (ht) ht.style.display = vars.some((v, vi) => v[0]==="hack" && sel[vi]>0) ? "" : "none"; upd(); }));
    getEx = bindExtras(upd); upd();
    if (hasRec) $("#recBtn").onclick = () => recipeSheet(it);
    document.querySelectorAll("#por button").forEach(b => b.onclick = () => {
      document.querySelectorAll("#por button").forEach(x => x.classList.remove("on")); b.classList.add("on"); n = +b.dataset.v; upd();
    });
    bindSeg("cs", c => cat = c);
    $("#addOk").onclick = () => logEntry(Object.assign({}, it, { cat, kcal:it.kcal + hk(), p:it.p + hp() }), n, getEx(), vLabel());
    return;
  }
  // Stück-Definition: gespeichert > Basis-Portion > Schätzung
  const generic = !it.portion || /^(Portion|Packung)$/.test(it.portion);
  const guess = generic ? guessUnit(it) : null;
  const saved = S.units[it.name] || {}, last = it.presetG ? { mode:"g", g:it.presetG } : (S.lastAmt[it.name] || {});
  let unitName = saved.unitName || it.unitName || (guess ? guess.name : (it.portion || "Stück"));
  let unitG = saved.unitG || it.unitG || (guess ? guess.g : (it.portionG || 100));
  let mode = last.mode || ((saved.unitName || it.unitName || guess || !generic) ? "unit" : "g");
  let n = last.n || 1;
  openSheet(`<h2>${esc(it.name)}</h2><div class="mut">${fmt(it.kcal100)} kcal · ${r1(it.p100)} g Eiweiß pro 100 g</div>
    <div class="seg" id="modeSeg"><button data-m="unit">Stück / Scheiben</button><button data-m="g">Gramm</button></div>
    <div id="unitBox">
      <div class="row" style="justify-content:center;gap:18px;margin:8px 0">
        <button class="btn sec" id="nMinus" style="width:56px;font-size:22px">−</button>
        <div style="text-align:center;min-width:90px"><div class="big" id="nVal">1</div><div class="mut small" id="nLab"></div></div>
        <button class="btn sec" id="nPlus" style="width:56px;font-size:22px">+</button></div>
      <details class="more"><summary>Stück: ${esc(unitName)} = ${unitG} g · ändern</summary>
      <div class="grid2"><div><label>Einheit</label><input id="uName" value="${esc(unitName)}"></div>
        <div><label>Gramm pro Stück</label><input id="uG" type="number" inputmode="decimal" value="${unitG}"></div></div>
      <div class="mut small" style="margin-top:6px">Wird gespeichert. Einmal wiegen, nie wieder.</div></details>
    </div>
    <div id="gBox"><label>Menge in Gramm</label><input id="gIn" type="number" inputmode="decimal" value="${last.g || it.portionG || 100}">
      <div class="seg" id="gq"><button data-g="50">50 g</button><button data-g="100">100 g</button><button data-g="150">150 g</button><button data-g="200">200 g</button></div></div>
    <details class="more"><summary>Extras & Kategorie</summary>${extrasHtml()}
    <label>Kategorie</label>${catSeg("cs", cat)}</details>
    <div class="card" style="margin-top:12px"><div class="big" id="sumK"></div><div class="mut" id="sumP"></div></div>
    <button class="btn full" id="addOk">Hinzufügen</button>`);
  const gi = $("#gIn"), un = $("#uName"), ug = $("#uG");
  let getEx = () => ({ kcal:0, p:0 });
  const grams = () => mode === "unit" ? n * (parseFloat(String(ug.value).replace(",", ".")) || 0) : (parseFloat(String(gi.value).replace(",", ".")) || 0);
  const upd = () => {
    $("#unitBox").style.display = mode === "unit" ? "" : "none"; $("#gBox").style.display = mode === "g" ? "" : "none";
    document.querySelectorAll("#modeSeg button").forEach(b => b.classList.toggle("on", b.dataset.m === mode));
    $("#nVal").textContent = String(n).replace(".", ","); $("#nLab").textContent = (un.value || "Stück") + " · " + fmt(grams()) + " g";
    const g = grams(), x = getEx();
    $("#sumK").textContent = fmt(it.kcal100*g/100 + x.kcal); $("#sumP").textContent = `kcal · ${r1(it.p100*g/100 + x.p)} g Eiweiß`;
  };
  getEx = bindExtras(upd);
  document.querySelectorAll("#modeSeg button").forEach(b => b.onclick = () => { mode = b.dataset.m; upd(); });
  $("#nMinus").onclick = () => { n = Math.max(0.5, n - (n <= 1 ? 0.5 : 1)); upd(); };
  $("#nPlus").onclick = () => { n = n < 1 ? 1 : n + 1; upd(); };
  gi.oninput = upd; un.oninput = upd; ug.oninput = upd;
  document.querySelectorAll("#gq button").forEach(b => b.onclick = () => { gi.value = b.dataset.g; upd(); });
  bindSeg("cs", c => cat = c);
  upd();
  $("#addOk").onclick = () => {
    const g = grams(); if (!(g > 0)) return toast("Bitte Menge eingeben");
    let label = "";
    if (mode === "unit"){
      const uName = un.value.trim() || "Stück", uGr = parseFloat(String(ug.value).replace(",", ".")) || unitG;
      label = String(n).replace(".", ",") + " " + uName;
      it = Object.assign({}, it, { unitName:uName, unitG:uGr });
      S.units[it.name] = { unitName:uName, unitG:uGr };
      if (it.barcode && S.myFoods["b"+it.barcode]) Object.assign(S.myFoods["b"+it.barcode], { unitName:uName, unitG:uGr });
    }
    S.lastAmt[it.name] = mode === "unit" ? { mode, n } : { mode, g };
    logEntry(Object.assign({}, it, { cat }), g, getEx(), label);
  };
}

function recipeSheet(it){
  let r = P30_RECIPES[it.name], extra = "";
  if (r && r.ref){ extra = r.tipp; r = P30_RECIPES[r.ref]; }
  if (!r) return;
  openSheet(`<h2>${esc(it.name)}</h2>
    <div class="mut">⏱ ${esc(r.zeit||"")} · Deine Portion: ${fmt(it.kcal)} kcal · ${r0(it.p)} g Eiweiß</div>
    ${extra ? `<div class="banner ok" style="margin-top:12px">${esc(extra)}</div>` : ""}
    <h3>Zutaten (Familie)</h3><div class="card"><ul class="rlist">${r.zutaten.map(z => `<li>${esc(z)}</li>`).join("")}</ul></div>
    <h3>So geht's</h3><div class="card"><ol class="rlist">${r.schritte.map(z => `<li>${esc(z)}</li>`).join("")}</ol></div>
    ${r.tipp && !extra ? `<div class="banner ok">💡 ${esc(r.tipp)}</div>` : ""}
    ${(() => { const m = missingFor(it.name); return m.length ? `<div class="banner warn">Fehlt laut Kühlschrank: ${m.map(g => esc(ingrName(g))).join(", ")}</div>
      <button class="btn sec full" id="recShop">🛒 Fehlende auf die Einkaufsliste</button>` : (P30_NEEDS[it.name] && Object.keys(S.fridge).length ? `<div class="banner ok">✅ Laut Kühlschrank ist alles da.</div>` : ""); })()}
    <div class="row" style="margin-top:12px"><button class="btn sec" id="recBack" style="flex:1">Zurück</button><button class="btn" id="recAdd" style="flex:2">Gegessen – eintragen</button></div>`);
  $("#recBack").onclick = () => fromFridge ? (closeSheet()) : addSheet(it);
  $("#recAdd").onclick = () => addSheet(it);
  const rs = $("#recShop"); if (rs) rs.onclick = () => { const n = addMissingToShop(it.name); toast("🛒 " + n + " auf die Einkaufsliste"); closeSheet(); render(); };
}

// Selbst eintragen: wird immer als eigenes Lebensmittel gespeichert und ist danach in der Suche
function quickSheet(name){
  let cat = curCat || defaultCat(), per = "p";
  const known = Object.entries(S.myFoods).find(([, f]) => name && norm(f.name) === norm(name));
  if (known){ addSheet(known[1]); return; }
  openSheet(`<h2>✏️ Selbst eintragen</h2>
    <label>Was?</label><input id="qn" value="${esc(name||"")}" placeholder="z. B. Taco-Schale, Essen bei Oma">
    <label>Werte stehen pro …</label>
    <div class="seg" id="qper"><button data-c="p" class="on">Portion</button><button data-c="g">100 g</button><button data-c="u">Stück</button></div>
    <div class="grid2"><div><label id="qkL">kcal pro Portion</label><input id="qk" type="number" inputmode="decimal" placeholder="500"></div>
    <div><label id="qpL">Eiweiß pro Portion</label><input id="qp" type="number" inputmode="decimal" placeholder="optional"></div></div>
    <div id="quW" style="display:none"><label>1 Stück wiegt (g)</label><input id="qug" type="number" inputmode="decimal" placeholder="optional, z. B. 12"></div>
    <label id="qaL">Wie viele Portionen?</label><input id="qa" type="number" inputmode="decimal" value="1">
    <label>Kategorie</label>${catSeg("cs", cat)}
    <div class="card" style="margin-top:12px;padding:12px 16px"><b id="qSum">–</b></div>
    <button class="btn full" id="qOk">Hinzufügen</button>
    <div class="mut small" style="margin-top:8px">Wird gespeichert. Nächstes Mal einfach suchen.</div>`);
  const num = id => parseFloat(String($(id).value).replace(",", "."));
  const calc = () => { const k = num("#qk"), p = num("#qp") || 0, a = num("#qa");
    if (!(k >= 0) || !(a > 0)) { $("#qSum").textContent = "–"; return null; }
    const f = per === "g" ? a / 100 : a; $("#qSum").textContent = fmt(k * f) + " kcal · " + String(r1(p * f)).replace(".", ",") + " g Eiweiß"; return { k, p, a }; };
  bindSeg("cs", c => cat = c);
  document.querySelectorAll("#qper button").forEach(b => b.onclick = () => {
    document.querySelectorAll("#qper button").forEach(x => x.classList.remove("on")); b.classList.add("on"); per = b.dataset.c;
    const w = { p:"Portion", g:"100 g", u:"Stück" }[per];
    $("#qkL").textContent = "kcal pro " + w; $("#qpL").textContent = "Eiweiß pro " + w;
    $("#quW").style.display = per === "u" ? "" : "none";
    $("#qaL").textContent = per === "g" ? "Wie viel gegessen (g)?" : per === "u" ? "Wie viele Stück?" : "Wie viele Portionen?";
    $("#qa").value = per === "g" ? 100 : 1; calc(); });
  ["#qk", "#qp", "#qa"].forEach(id => $(id).oninput = calc);
  setTimeout(() => (name ? $("#qk") : $("#qn")).focus(), 50);
  $("#qOk").onclick = () => {
    const v = calc(); if (!v) return toast("Bitte kcal und Menge eingeben");
    const nm = $("#qn").value.trim() || "Eigener Eintrag", ug = num("#qug");
    let it, amt;
    if (per === "g"){ if (v.k > 1000) return toast("kcal pro 100 g prüfen");
      it = { name:nm, kcal100:r1(v.k), p100:r1(v.p), portion:"Portion", portionG:100, cat, src:"Eigene" }; amt = v.a;
      S.lastAmt[nm] = { mode:"g", g:v.a }; }
    else if (per === "u" && ug > 0){
      it = { name:nm, kcal100:r1(v.k / ug * 100), p100:r1(v.p / ug * 100), portion:"Stück", portionG:ug, unitName:"Stück", unitG:ug, cat, src:"Eigene" }; amt = v.a * ug;
      S.units[nm] = { unitName:"Stück", unitG:ug }; S.lastAmt[nm] = { mode:"unit", n:v.a }; }
    else { it = { name:nm, dish:true, kcal:r0(v.k), p:r1(v.p), cat, src:"Eigene" }; if (per === "u") it.perLabel = "Stück"; amt = v.a; }
    const old = Object.keys(S.myFoods).find(kk => norm(S.myFoods[kk].name) === norm(nm));
    S.myFoods[old || ("n" + uid())] = it;
    logEntry(it, amt);
  };
}

// ---------- Open Food Facts ----------
function fromOFF(p, code){
  const n = p.nutriments || {};
  let kcal = n["energy-kcal_100g"];
  if (kcal == null && n["energy_100g"] != null) kcal = n["energy_100g"]/4.184;
  if (kcal == null) return null;
  const name = [p.product_name_de || p.product_name, p.brands ? p.brands.split(",")[0] : ""].filter(Boolean).join(" – ") || ("Produkt " + code);
  const sq = parseFloat(p.serving_quantity);
  return { name, kcal100:r1(+kcal), p100:r1(+(n.proteins_100g||0)), portion:sq ? "Portion" : "Packung",
           portionG: sq || parseFloat(p.product_quantity) || 100, cat:curCat||defaultCat(), barcode:code, src:"Scan" };
}
async function lookupBarcode(code){
  code = String(code).trim();
  if (S.myFoods["b"+code]){ addSheet(S.myFoods["b"+code]); return; }
  openSheet(`<h2>Suche ${esc(code)} …</h2><div class="empty">Frage Open Food Facts</div>`);
  try {
    const r = await fetch(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json?fields=product_name,product_name_de,brands,nutriments,serving_quantity,product_quantity`);
    const j = await r.json();
    const it = j && j.status === 1 && j.product ? fromOFF(j.product, code) : null;
    if (it){ S.myFoods["b"+code] = it; S.stats.scans++; save(); addSheet(it); }
    else unknownProduct(code);
  } catch(e){ unknownProduct(code, true); }
}
function unknownProduct(code, offline){
  openSheet(`<h2>Produkt nicht gefunden</h2>
    <div class="mut">${offline ? "Keine Verbindung zu Open Food Facts." : "Barcode " + esc(code) + " ist nicht in der Datenbank."} Trag die Werte von der Packung ein, dann kennt die App das Produkt beim nächsten Scan.</div>
    <label>Name</label><input id="un" placeholder="z. B. Skyr Vanille">
    <div class="grid2"><div><label>kcal pro 100 g</label><input id="uk" type="number" inputmode="decimal"></div>
    <div><label>Eiweiß pro 100 g</label><input id="up" type="number" inputmode="decimal"></div></div>
    <label>Packung/Portion in g</label><input id="ug" type="number" inputmode="decimal" value="100">
    <button class="btn full" id="uOk" style="margin-top:12px">Speichern & weiter</button>`);
  $("#uOk").onclick = () => {
    const k = parseFloat(String($("#uk").value).replace(",", ".")); if (!(k >= 0)) return toast("Bitte kcal eingeben");
    const it = { name:$("#un").value.trim() || ("Produkt " + code), kcal100:k, p100:parseFloat(String($("#up").value).replace(",", "."))||0,
                 portion:"Packung", portionG:parseFloat($("#ug").value)||100, cat:curCat||defaultCat(), barcode:code, src:"Eigene" };
    S.myFoods["b"+code] = it; S.stats.scans++; save(); addSheet(it);
  };
}
async function offSearch(q){
  const box = $("#results"); box.innerHTML = `<div class="empty">Suche „${esc(q)}“ bei Open Food Facts …</div>`;
  try {
    const r = await fetch(`https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(q)}&search_simple=1&action=process&json=1&page_size=20&countries_tags_en=germany&fields=code,product_name,product_name_de,brands,nutriments,serving_quantity,product_quantity`);
    const j = await r.json();
    shownItems = (j.products || []).map(p => fromOFF(p, p.code)).filter(Boolean).map(it => Object.assign(it, { src:"Online" }));
    box.innerHTML = shownItems.length ? shownItems.map(itemLine).join("") : `<div class="empty">Online nichts gefunden.</div>`;
    box.querySelectorAll("[data-it]").forEach(el => el.onclick = () => {
      const it = shownItems[+el.dataset.it]; if (it.barcode) S.myFoods["b"+it.barcode] = Object.assign({}, it, { src:"Eigene" }); save(); addSheet(it);
    });
  } catch(e){ box.innerHTML = `<div class="empty">Keine Verbindung. Versuch es gleich nochmal.</div>`; }
}

// ---------- Scanner ----------
let scanner = null;
function loadScanLib(){
  if (window.Html5Qrcode) return Promise.resolve();
  return new Promise((res, rej) => { const s = document.createElement("script"); s.src = SCAN_LIB; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
}
function stopScan(){ if (scanner){ const s = scanner; scanner = null; s.stop().catch(()=>{}).finally(() => { try { s.clear(); } catch(e){} }); } }
const NSCAN = NATIVE && window.Capacitor.Plugins ? window.Capacitor.Plugins.Scanner : null;
async function scanSheet(onCode, title){
  onCode = typeof onCode === "function" ? onCode : lookupBarcode;
  if (NSCAN){
    try {
      const r = await NSCAN.scan();
      if (r && r.code) onCode(r.code);
      return;
    } catch(e){ toast("Scanner: " + (e && e.message || e)); /* Fallback: manuelle Eingabe */ }
  }
  openSheet(`<h2>📷 ${esc(title || "Barcode scannen")}</h2><div id="scanBox"></div>
    <div class="mut small" style="margin:10px 2px">Barcode ruhig ins Bild halten. Klappt die Kamera nicht, Nummer eintippen:</div>
    <div class="row"><input id="codeIn" type="number" inputmode="numeric" placeholder="4001234567890"><button class="btn" id="codeOk">OK</button></div>
    <button class="btn sec full" id="scanX" style="margin-top:12px">Schließen</button>`);
  $("#scanX").onclick = closeSheet;
  $("#codeOk").onclick = () => { const c = $("#codeIn").value; if (c){ stopScan(); onCode(c); } };
  try {
    await loadScanLib();
    if (!$("#scanBox")) return;
    const F = window.Html5QrcodeSupportedFormats;
    scanner = new Html5Qrcode("scanBox", { formatsToSupport:[F.EAN_13, F.EAN_8, F.UPC_A, F.UPC_E], verbose:false });
    await scanner.start({ facingMode:"environment" }, { fps:10, qrbox:{ width:260, height:140 } }, code => {
      if (navigator.vibrate) navigator.vibrate(60);
      stopScan(); onCode(code);
    }, () => {});
  } catch(e){
    const b = $("#scanBox"); if (b) b.innerHTML = `<div class="empty">Kamera nicht verfügbar. Erlaube den Kamerazugriff oder tipp die Nummer ein.</div>`;
  }
}

// ---------- Fotos (lokal in IndexedDB) ----------
function weekKey(k){ const d = parseKey(k); const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const dn = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - dn); const y = new Date(Date.UTC(t.getUTCFullYear(),0,1));
  return t.getUTCFullYear() + "-W" + pad(Math.ceil(((t - y)/864e5 + 1)/7)); }
const PDB = {
  db:null,
  open(){ if (this.db) return Promise.resolve(this.db);
    return new Promise((res, rej) => { const r = indexedDB.open("peak30-photos", 1);
      r.onupgradeneeded = () => r.result.createObjectStore("photos", { keyPath:"id" });
      r.onsuccess = () => { this.db = r.result; res(this.db); }; r.onerror = () => rej(r.error); }); },
  async tx(mode, fn){ const db = await this.open(); return new Promise((res, rej) => { const t = db.transaction("photos", mode); const st = t.objectStore("photos");
    const out = fn(st); t.oncomplete = () => res(out && out.result !== undefined ? out.result : out); t.onerror = () => rej(t.error); }); },
  put(rec){ return this.tx("readwrite", st => st.put(rec)); },
  del(id){ return this.tx("readwrite", st => st.delete(id)); },
  all(){ return this.tx("readonly", st => st.getAll()); }
};
function shrinkImage(file, maxW){
  return new Promise((res, rej) => { const img = new Image(); const url = URL.createObjectURL(file);
    img.onload = () => { const sc = Math.min(1, maxW / img.width); const c = document.createElement("canvas");
      c.width = Math.round(img.width*sc); c.height = Math.round(img.height*sc); c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url); c.toBlob(b => b ? res(b) : rej(new Error("Bild")), "image/jpeg", 0.82); };
    img.onerror = () => rej(new Error("Bild konnte nicht gelesen werden")); img.src = url; });
}
let photoPose = "Vorne", photoUrls = [];
async function renderPhotos(){
  const box = $("#photoBox"); if (!box) return;
  photoUrls.forEach(u => URL.revokeObjectURL(u)); photoUrls = [];
  let list = []; try { list = await PDB.all(); } catch(e){ box.innerHTML = `<div class="empty">Fotos sind hier nicht verfügbar.</div>`; return; }
  if (!list.length){ box.innerHTML = `<div class="empty">Noch keine Fotos. Jeden Sonntag: vorne, seitlich, hinten. Gleiches Licht, gleiche Stelle.</div>`; return; }
  list.sort((a,b) => b.date.localeCompare(a.date) || a.pose.localeCompare(b.pose));
  const byDate = {}; for (const p of list) (byDate[p.date] = byDate[p.date] || []).push(p);
  const first = {}; for (const p of list.slice().reverse()) if (!first[p.pose]) first[p.pose] = p;
  const u = b => { const x = URL.createObjectURL(b); photoUrls.push(x); return x; };
  box.innerHTML = Object.entries(byDate).map(([dt, ps]) => `<div class="mut small" style="margin:10px 2px 6px">${parseKey(dt).toLocaleDateString("de-DE",{weekday:"short",day:"2-digit",month:"2-digit",year:"numeric"})}</div>
    <div class="grid3">${ps.map(p => `<div class="ph" data-ph="${p.id}"><img src="${u(p.blob)}" alt=""><span>${esc(p.pose)}</span></div>`).join("")}</div>`).join("");
  box.querySelectorAll("[data-ph]").forEach(el => el.onclick = () => {
    const p = list.find(x => x.id === el.dataset.ph), f = first[p.pose];
    openSheet(`<h2>${esc(p.pose)} · ${parseKey(p.date).toLocaleDateString("de-DE")}</h2>
      ${f && f.id !== p.id ? `<div class="grid2"><div><div class="mut small">Start ${parseKey(f.date).toLocaleDateString("de-DE")}</div><img class="phbig" src="${u(f.blob)}"></div><div><div class="mut small">Jetzt</div><img class="phbig" src="${u(p.blob)}"></div></div>` : `<img class="phbig" src="${u(p.blob)}">`}
      <div class="row" style="margin-top:12px"><button class="btn sec" id="phClose" style="flex:2">Schließen</button><button class="btn bad" id="phDel" style="flex:1">Löschen</button></div>`);
    $("#phClose").onclick = closeSheet;
    $("#phDel").onclick = async () => { if (!confirm("Foto löschen?")) return; await PDB.del(p.id);
      const rest = (await PDB.all()).filter(x => weekKey(x.date) === weekKey(p.date));
      if (!rest.length && S.photoWeeks) delete S.photoWeeks[weekKey(p.date)];
      closeSheet(); commit(); };
  });
}
async function addPhoto(file){
  try {
    const blob = await shrinkImage(file, 1080), date = calKey();
    await PDB.put({ id:uid(), date, pose:photoPose, blob });
    (S.photoWeeks || (S.photoWeeks = {}))[weekKey(date)] = true;
    toast("📸 Foto gespeichert"); commit();
  } catch(e){ toast("Foto fehlgeschlagen: " + (e && e.message || e)); }
}

// ---------- Körper ----------
let koerperMode = "koerper", calMonth = null, calWeek = null;
function koerperSeg(){ return `<div class="row between" style="margin:2px 2px 8px"><h2 style="margin:0">Ich</h2><button class="btn sec" id="kSet" style="padding:8px 12px">⚙︎ Einstellungen</button></div>
  <div class="seg" id="kSeg" style="margin-bottom:14px"><button data-km="koerper" class="${koerperMode==="koerper"?"on":""}">Körper</button><button data-km="level" class="${koerperMode==="level"?"on":""}">Level</button><button data-km="verlauf" class="${koerperMode==="verlauf"?"on":""}">Verlauf</button></div>`; }
function bindKSeg(){ document.querySelectorAll("#kSeg button").forEach(b => b.onclick = () => { koerperMode = b.dataset.km; window.scrollTo(0,0); render(); });
  const ks = $("#kSet"); if (ks) ks.onclick = () => go("mehr"); }
function dayStatus(k){
  const t = totals(k), g = goalKcal(k), today = dayKey();
  if (k > today) return "future";
  if (!t.n) return "none";
  if (t.kcal > g + 100) return "over";
  if (k < today && t.kcal < g * 0.5) return "low";
  return "ok";
}
function mondayOf(k){ const d = parseKey(k); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return keyOf(d); }
function weekStats(mon){
  const today = dayKey(), ks = Array.from({ length:7 }, (_, i) => addDays(mon, i)), done = ks.filter(k => k <= today);
  const logged = done.filter(k => totals(k).n);
  const avg = f => logged.length ? logged.reduce((a, k) => a + f(k), 0) / logged.length : 0;
  const stepDays = done.filter(k => peekDay(k).st > 0);
  const sun = addDays(mon, 6);
  const wAvg = from => { const v = Array.from({ length:7 }, (_, i) => S.weights[addDays(from, i)]).filter(Boolean); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
  const wNow = wAvg(mon), wPrev = wAvg(addDays(mon, -7));
  return { ks, done, logged:logged.length,
    kcal:avg(k => totals(k).kcal), p:avg(k => totals(k).p),
    inGoal:logged.filter(k => dayStatus(k) === "ok").length,
    pGoal:logged.filter(k => totals(k).p >= S.settings.protein).length,
    wGoal:done.filter(k => peekDay(k).w >= S.settings.water).length,
    steps:stepDays.length ? stepDays.reduce((a, k) => a + peekDay(k).st, 0) / stepDays.length : 0,
    kr:done.filter(k => allSupps(peekDay(k))).length,
    train:S.workouts.filter(w => w.date >= mon && w.date <= sun).length,
    wNow, wPrev };
}
function vVerlauf(){
  const today = dayKey();
  if (!calMonth) calMonth = today.slice(0, 7);
  if (!calWeek) calWeek = mondayOf(today);
  const [y, m] = calMonth.split("-").map(Number), first = new Date(y, m-1, 1), days = new Date(y, m, 0).getDate(), lead = (first.getDay() + 6) % 7;
  const cells = [];
  for (let i = 0; i < lead; i++) cells.push(`<div></div>`);
  for (let dd = 1; dd <= days; dd++){
    const k = calMonth + "-" + pad(dd), st = dayStatus(k);
    cells.push(`<button class="cday ${st} ${k === today ? "today" : ""} ${mondayOf(k) === calWeek ? "inweek" : ""}" data-cd="${k}"><span>${dd}</span><i></i></button>`);
  }
  const ws = weekStats(calWeek), sun = addDays(calWeek, 6);
  const f1 = n => r1(n).toLocaleString("de-DE");
  const wDiff = ws.wNow && ws.wPrev ? ws.wNow - ws.wPrev : null;
  $("#view").innerHTML = `
    ${koerperSeg()}
    <div class="card">
      <div class="row between"><button class="btn sec" id="mPrev">‹</button>
        <div style="font-weight:700">${first.toLocaleDateString("de-DE",{month:"long",year:"numeric"})}</div>
        <button class="btn sec" id="mNext">›</button></div>
      <div class="cal">${["Mo","Di","Mi","Do","Fr","Sa","So"].map(x => `<div class="mut small" style="text-align:center">${x}</div>`).join("")}${cells.join("")}</div>
      <div class="mut small" style="margin-top:8px">🟢 im Ziel · 🔴 drüber · 🟠 unvollständig · Tag antippen zum Ansehen/Nachtragen</div>
    </div>
    <div class="row between" style="margin-top:6px"><button class="btn sec" id="wPrev">‹</button>
      <h3 style="margin:0">Woche ${weekKey(calWeek).split("-W")[1]} · ${parseKey(calWeek).toLocaleDateString("de-DE",{day:"2-digit",month:"2-digit"})}–${parseKey(sun).toLocaleDateString("de-DE",{day:"2-digit",month:"2-digit"})}</h3>
      <button class="btn sec" id="wNext" ${calWeek >= mondayOf(today) ? "disabled style='opacity:.3'" : ""}>›</button></div>
    <div class="card wstats">
      <div><b>${ws.logged}/${ws.done.length}</b><span>Tage eingetragen</span></div>
      <div><b>${fmt(ws.kcal)}</b><span>Ø kcal</span></div>
      <div><b style="color:var(--r2)">${r0(ws.p)} g</b><span>Ø Eiweiß</span></div>
      <div><b>${ws.inGoal}</b><span>Tage im Kalorienziel</span></div>
      <div><b>${ws.pGoal}</b><span>Tage Eiweiß geschafft</span></div>
      <div><b style="color:var(--r3)">${ws.wGoal}</b><span>Tage Wasser geschafft</span></div>
      <div><b>${fmt(ws.steps)}</b><span>Ø Schritte</span></div>
      ${S.supps.length ? `<div><b>${ws.kr}</b><span>Tage Supplements</span></div>` : ""}
      <div><b style="color:${wDiff == null ? "var(--txt)" : wDiff <= 0 ? "var(--r2)" : "var(--bad)"}">${wDiff == null ? (ws.wNow ? f1(ws.wNow) + " kg" : "–") : (wDiff > 0 ? "+" : "") + f1(wDiff) + " kg"}</b><span>${wDiff == null ? "Gewicht Ø" : "Gewicht zur Vorwoche"}</span></div>
    </div>
    <button class="btn sec full" id="shareWeek">📤 Woche teilen</button>`;
  bindKSeg();
  const mv = n => { const d = new Date(y, m - 1 + n, 1); calMonth = d.getFullYear() + "-" + pad(d.getMonth() + 1); render(); };
  $("#mPrev").onclick = () => mv(-1); $("#mNext").onclick = () => mv(1);
  $("#wPrev").onclick = () => { calWeek = addDays(calWeek, -7); calMonth = calWeek.slice(0, 7); render(); };
  if (calWeek < mondayOf(today)) $("#wNext").onclick = () => { calWeek = addDays(calWeek, 7); calMonth = calWeek.slice(0, 7); render(); };
  document.querySelectorAll("[data-cd]").forEach(b => b.onclick = () => { const k = b.dataset.cd; if (k > today) return;
    if (mondayOf(k) !== calWeek){ calWeek = mondayOf(k); render(); return; }
    viewDay = k === today ? null : k; go("heute"); });
  $("#shareWeek").onclick = () => shareWeek(calWeek);
}
async function shareWeek(mon){
  const ws = weekStats(mon), sun = addDays(mon, 6), f1 = n => r1(n).toLocaleString("de-DE");
  const lines = ws.done.map(k => { const t = totals(k), d = peekDay(k);
    return `- ${parseKey(k).toLocaleDateString("de-DE",{weekday:"short",day:"2-digit",month:"2-digit"})}: ${t.n ? fmt(t.kcal) + "/" + fmt(goalKcal(k)) + " kcal, " + r0(t.p) + " g Eiweiß" : "nichts eingetragen"}, Wasser ${fmt(d.w)} ml, ${fmt(d.st)} Schritte${S.weights[k] ? ", " + f1(S.weights[k]) + " kg" : ""}${anySupp(d) ? ", Supplements" : ""}`; });
  const txt = `Peak30 – Wochen-Check-in KW ${weekKey(mon).split("-W")[1]} (${parseKey(mon).toLocaleDateString("de-DE")}–${parseKey(sun).toLocaleDateString("de-DE")})
Ziel: ${fmt(S.settings.kcal)} kcal (So ${fmt(S.settings.kcalSun)}), ${S.settings.protein} g Eiweiß
Eingetragen: ${ws.logged}/${ws.done.length} Tage · Ø ${fmt(ws.kcal)} kcal · Ø ${r0(ws.p)} g Eiweiß
Im Kalorienziel: ${ws.inGoal} Tage · Eiweiß geschafft: ${ws.pGoal} · Wasser: ${ws.wGoal} ${S.supps.length ? " · Supplements komplett: " + ws.kr : ""}
Ø Schritte: ${fmt(ws.steps)} · Trainings: ${ws.train}
Gewicht Ø: ${ws.wNow ? f1(ws.wNow) + " kg" : "–"}${ws.wPrev ? " (Vorwoche " + f1(ws.wPrev) + " kg)" : ""}${Object.keys(S.waists).length ? " · Bauch: " + S.waists[Object.keys(S.waists).sort().pop()] + " cm" : ""}
Tage:
${lines.join("\n")}`;
  try { if (navigator.share){ await navigator.share({ text:txt }); return; } } catch(e){ if (e && e.name === "AbortError") return; }
  try { await navigator.clipboard.writeText(txt); toast("📋 Kopiert – einfügen, wo du willst"); }
  catch(e){ openSheet(`<h2>Woche kopieren</h2><textarea style="width:100%;height:300px;background:#f2f3f0;color:#3c3c3c;border:2px solid #e5e5e5;border-radius:14px;padding:10px;font-size:14px">${esc(txt)}</textarea>`); }
}
function vKoerper(){
  if (koerperMode === "verlauf") return vVerlauf();
  if (koerperMode === "level"){ vLevel(); $("#view").insertAdjacentHTML("afterbegin", koerperSeg()); bindKSeg(); return; }
  const st = S.settings, wk = Object.keys(S.weights).sort(), ck = Object.keys(S.waists).sort();
  const cur = latestAvg(), diff = cur ? cur - st.startWeight : 0;
  const toGoal = cur ? cur - st.goalWeight : st.startWeight - st.goalWeight;
  const prog = Math.max(0, Math.min(1, (st.startWeight - (cur||st.startWeight)) / Math.max(0.1, st.startWeight - st.goalWeight)));
  const today = calKey();
  $("#view").innerHTML = `
    ${koerperSeg()}
    <h2>Körper</h2>
    <div class="grid2">
      <button class="btn btnIc" id="wAdd" style="padding:12px">${ic("scale", 30)} Gewicht</button>
      <button class="btn sec btnIc" id="cAdd" style="padding:12px">${ic("waist", 30)} Bauch</button>
    </div>
    <div class="card" style="margin-top:12px">
      <div class="row between"><div><div class="mut small">Wochenschnitt</div><div class="big">${cur ? r1(cur).toLocaleString("de-DE") : "–"}<span class="mut small"> kg</span></div></div>
      <div style="text-align:right"><div class="mut small">seit Start</div><div style="font-weight:800;font-size:20px;color:${diff<=0?"var(--acc)":"var(--bad)"}">${cur ? (diff>0?"+":"") + r1(diff).toLocaleString("de-DE") + " kg" : "–"}</div></div></div>
      <div class="mut small" style="margin-top:12px">Start ${st.startWeight} kg → Ziel ${st.goalWeight} kg · noch ${r1(Math.max(0,toGoal)).toLocaleString("de-DE")} kg</div>
      ${bar(prog, 1, "var(--acc)")}
    </div>
    <div class="card">${chartWeight(wk)}</div>
    <div class="card"><div class="mut small lbl">${ic("waist")} Bauchumfang (jeden Sonntag)</div>
      ${ck.length ? `<div style="font-weight:800;font-size:22px">${S.waists[ck[ck.length-1]]} cm</div>
        <div class="mut small">${ck.length>1 ? "Erste Messung: " + S.waists[ck[0]] + " cm · " + r1(S.waists[ck[ck.length-1]]-S.waists[ck[0]]).toLocaleString("de-DE") + " cm" : "Erste Messung gespeichert"}</div>` : `<div class="empty">Noch keine Messung. Maßband auf Nabelhöhe, morgens.</div>`}
    </div>
    <h3 class="lbl">${ic("photo", 26)} Fortschrittsfotos (1× pro Woche)</h3>
    <div class="card">
      <div class="seg" id="poseSeg">${["Vorne","Seite","Hinten"].map(x => `<button class="${x===photoPose?"on":""}" data-pose="${x}">${x}</button>`).join("")}</div>
      <button class="btn full" id="phAdd">📷 Foto aufnehmen / auswählen</button>
      <input type="file" id="phFile" accept="image/*" style="display:none">
      <div class="mut small" style="margin-top:8px">${(S.photoWeeks||{})[weekKey(calKey())] ? "✅ Diese Woche erledigt." : "Diese Woche noch kein Foto (+20 XP)."} Fotos bleiben nur auf diesem Gerät.</div>
      <div id="photoBox"></div>
    </div>
    <h3>Letzte Einträge</h3>
    <div class="card">${wk.slice(-10).reverse().map(k => `<div class="entry"><div class="nm">${parseKey(k).toLocaleDateString("de-DE",{weekday:"short",day:"2-digit",month:"2-digit"})}</div>
      <div class="kc">${String(S.weights[k]).replace(".",",")} kg</div><button class="del" data-dw="${k}">✕</button></div>`).join("") || `<div class="empty">Wieg dich morgens nach dem Klo.</div>`}</div>`;
  bindKSeg();
  $("#wAdd").onclick = () => numberSheet("Gewicht heute (kg)", S.weights[today] || "", v => { if (v>30 && v<250){ S.weights[today] = r1(v); commit(); } });
  $("#cAdd").onclick = () => numberSheet("Bauchumfang (cm)", S.waists[today] || "", v => { if (v>40 && v<200){ S.waists[today] = r1(v); commit(); } });
  document.querySelectorAll("#poseSeg button").forEach(b => b.onclick = () => { photoPose = b.dataset.pose; document.querySelectorAll("#poseSeg button").forEach(x => x.classList.toggle("on", x === b)); });
  $("#phAdd").onclick = () => $("#phFile").click();
  $("#phFile").onchange = e => { const f = e.target.files[0]; if (f) addPhoto(f); e.target.value = ""; };
  renderPhotos();
  document.querySelectorAll("[data-dw]").forEach(b => b.onclick = () => { delete S.weights[b.dataset.dw]; commit(); });
}
function chartWeight(keys){
  if (keys.length < 2) return `<div class="empty">Die Kurve erscheint ab 2 Messungen.</div>`;
  const last = keys[keys.length-1]; let first = addDays(last, -59); if (first < keys[0]) first = keys[0];
  const ks = []; for (let k = first; k <= last; k = addDays(k,1)) ks.push(k);
  const pts = ks.map((k,i) => ({ i, v:S.weights[k], a:weekAvg(k) }));
  const vals = pts.flatMap(p => [p.v, p.a]).filter(Boolean).concat([S.settings.goalWeight]);
  let lo = Math.floor(Math.min(...vals) - 0.5), hi = Math.ceil(Math.max(...vals) + 0.5);
  const W = 340, H = 180, L = 30, R = 8, T = 10, B = 22;
  const x = i => L + (ks.length>1 ? i/(ks.length-1) : 0)*(W-L-R), y = v => T + (hi - v)/(hi - lo)*(H-T-B);
  const avgPath = pts.filter(p => p.a).map((p,j) => (j?"L":"M") + x(p.i).toFixed(1) + " " + y(p.a).toFixed(1)).join(" ");
  const dots = pts.filter(p => p.v).map(p => `<circle cx="${x(p.i).toFixed(1)}" cy="${y(p.v).toFixed(1)}" r="2.5" fill="var(--mut)"/>`).join("");
  const grid = []; const step = (hi-lo) > 6 ? 2 : 1;
  for (let v = lo; v <= hi; v += step) grid.push(`<line x1="${L}" x2="${W-R}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)"/><text x="${L-6}" y="${y(v)+4}" fill="var(--mut)" font-size="10" text-anchor="end">${v}</text>`);
  const gy = y(S.settings.goalWeight);
  const lab = k => parseKey(k).toLocaleDateString("de-DE",{day:"2-digit",month:"2-digit"});
  return `<div class="row between"><div class="mut small">Gewicht (Punkte) & Wochenschnitt (Linie)</div></div>
  <svg class="chart" viewBox="0 0 ${W} ${H}">${grid.join("")}
    <line x1="${L}" x2="${W-R}" y1="${gy}" y2="${gy}" stroke="var(--acc)" stroke-dasharray="4 4" opacity=".6"/>
    ${dots}<path d="${avgPath}" fill="none" stroke="var(--acc2)" stroke-width="2.5" stroke-linejoin="round"/>
    <text x="${L}" y="${H-6}" fill="var(--mut)" font-size="10">${lab(first)}</text><text x="${W-R}" y="${H-6}" fill="var(--mut)" font-size="10" text-anchor="end">${lab(last)}</text></svg>`;
}

// ---------- Level ----------
function vLevel(){
  const xp = totalXP(), L = levelOf(xp), a = lvlNeed(L), b = lvlNeed(L+1), s = streakInfo(), got = achGot();
  const next = P30_TITLES.find(t => t[0] > L);
  let cd = "";
  const st0 = S.settings, cdCard = (label, to) => { const days = Math.ceil((to - new Date())/864e5);
    return `<div class="card" style="text-align:center"><div class="mut small">⏳ ${label}</div><div class="big">${fmt(days)}</div><div class="mut small">Tage · ca. ${Math.round(days/7)} Wochen</div></div>`; };
  const bd = st0.birthday ? new Date(st0.birthday) : null, t30 = bd ? new Date(bd.getFullYear()+30, bd.getMonth(), bd.getDate()) : null;
  const gd = st0.goalDate ? parseKey(st0.goalDate) : null;
  if (gd && gd > new Date() && !(t30 && Math.abs(gd - t30) < 864e5*3)) cd = cdCard("Bis zu deinem Zieldatum (" + gd.toLocaleDateString("de-DE") + ")", gd);
  else if (t30 && t30 > new Date()) cd = cdCard("Bis zum 30.", t30);
  else if (!gd) cd = `<div class="banner warn">Setz dir unter „Mehr“ → „Profil & Ziele“ ein Zieldatum, dann läuft hier dein Countdown.</div>`;
  const tk = dayKey(), tx = dayXP(tk), t = totals(tk), d = peekDay(tk), g = goalKcal(tk);
  const quest = (ok, txt, x) => `<div class="entry"><span>${ok?"✅":"⬜"}</span><div class="nm">${txt}</div><div class="kc" style="color:var(--acc)">+${x}</div></div>`;
  $("#view").innerHTML = `
    <div class="card" style="text-align:center">
      <div class="mut small">LEVEL</div><div style="font-size:60px;font-weight:900;color:var(--acc);line-height:1.1">${L}</div>
      <div class="rankImg">${rankImg(L, 120)}</div>
      <div style="font-weight:800;font-size:20px">${titleOf(L)}</div>
      ${bar(xp-a, b-a, "var(--acc2)")}<div class="mut small" style="margin-top:6px">${fmt(xp)} XP · noch ${fmt(b-xp)} bis Level ${L+1}${next ? " · „" + next[1] + "“ ab Level " + next[0] : ""}</div>
    </div>
    <div class="grid2">
      <div class="card" style="text-align:center"><div class="mut small">🔥 Serie</div><div class="big">${s.len}</div><div class="mut small">Rekord ${s.best}</div></div>
      <div class="card" style="text-align:center"><div class="mut small">⭐ Heute</div><div class="big">${tx}</div><div class="mut small">von ${S.supps.length ? 130 : 120} XP</div></div>
    </div>
    <h3>Tagesquests</h3>
    <div class="card">
      ${quest(t.n>0, "Essen eintragen", 10)}
      ${quest(t.n>0 && t.kcal>=g*0.5 && t.kcal<=g+50, "Im Kalorienziel bleiben", 40)}
      ${quest(t.p>=S.settings.protein, "Eiweiß " + S.settings.protein + " g", 30)}
      ${quest(d.w>=S.settings.water, "Wasser " + fmt(S.settings.water) + " ml", 20)}
      ${quest(d.st>=S.settings.steps, fmt(S.settings.steps) + " Schritte", 20)}
      ${S.supps.length ? quest(allSupps(d), "Supplements genommen", 10) : ""}
      <div class="mut small" style="margin-top:8px">Bonus: Training +50 · Wiegen +10 · Bauch +15 · Wochenfoto +20 · Erfolg +50</div>
    </div>
    <h3>Minus-XP (wird nachts abgerechnet)</h3>
    <div class="card">
      ${S.stats.penaltyFrom > dayKey() ? `<div class="banner ok" style="margin-bottom:8px">🌱 Eingewöhnung: Minus-XP gibt es erst ab ${parseKey(S.stats.penaltyFrom).toLocaleDateString("de-DE",{weekday:"long",day:"2-digit",month:"2-digit"})}</div>` : ""}
      <div class="entry"><span>📭</span><div class="nm">Nichts eingetragen</div><div class="kc" style="color:var(--bad)">−30</div></div>
      <div class="entry"><span>🍔</span><div class="nm">Über dem Kalorienziel (+100 kcal Puffer)</div><div class="kc" style="color:var(--bad)">−20</div></div>
      <div class="entry"><span>💧</span><div class="nm">Wasserziel verpasst</div><div class="kc" style="color:var(--bad)">−10</div></div>
      ${S.supps.length ? `<div class="entry"><span>💊</span><div class="nm">Supplements vergessen</div><div class="kc" style="color:var(--bad)">−5</div></div>` : ""}
      <div class="entry"><span>🏋️</span><div class="nm">Pro fehlendem Training (Ziel 3/Woche${trainPaused() ? ", pausiert bis " + pauseDate() : ""})</div><div class="kc" style="color:var(--bad)">−15</div></div>
      <div class="mut small" style="margin-top:8px">Bisher insgesamt: −${fmt(totalPenalty())} XP. Dein Level kann dadurch auch sinken.</div>
    </div>
    <div class="card mut small">Die Serie reißt nur, wenn du <b>zwei Tage hintereinander</b> über dem Ziel liegst oder nichts einträgst. Ein Ausrutscher ist erlaubt.</div>
    ${cd}
    <h3>Erfolge ${got.length}/${ACH.length}</h3>
    <div class="ach">${ACH.map((x, i) => `<div class="${got.includes(x)?"got":""}"><img src="img/ach-${ACH_IMG[i]}.webp" alt="" loading="lazy">${x[1]}</div>`).join("")}</div>`;
}

// ---------- Profil & automatische Ziele ----------
const BODY_NOW = [
  ["duenn","🦴","Sehr schlank / dünn",[9,17]], ["schlank","🧍","Schlank",[12,20]], ["normal","🙂","Normal",[18,26]],
  ["skinnyfat","🫤","Dünne Arme, Bauch",[22,30]], ["bauch","🍔","Etwas mehr drauf",[26,34]], ["viel","🛋️","Deutlich übergewichtig",[32,40]],
  ["sport","💪","Sportlich",[14,22]], ["kraeftig","🐻","Kräftig, Muskeln + Bauch",[24,32]]
];
const BODY_WISH = [
  ["definiert","✨","Schlank & definiert",[12,20],0], ["athletisch","🏃","Athletisch",[14,22],1.5],
  ["muskulos","🏋️","Muskulös",[15,23],4], ["fitter","❤️","Einfach fitter & gesünder",[18,26],0]
];
const ACT = [["sit","🪑","Sitzend","Büro, Homeoffice, Zocken",1.2,5000],["light","🚶","Leicht aktiv","viel auf den Beinen, Einkaufen, Kinder",1.35,7000],
  ["active","🔨","Aktiv","körperliche Arbeit, Schichtdienst",1.5,8000],["very","🏗️","Sehr aktiv","Bau, Lager, viel Sport",1.7,9000]];
const r50 = n => Math.round(n/50)*50, r5 = n => Math.round(n/5)*5;
function ageOf(bd){ if (!bd) return null; const b = new Date(bd), n = new Date(); let a = n.getFullYear() - b.getFullYear(); if (n < new Date(n.getFullYear(), b.getMonth(), b.getDate())) a--; return a; }
function healthyRange(h){ const m = (h/100)**2; return [Math.ceil(18.5*m), Math.floor(25*m)]; }
function goalFor(P, wishId){ return suggestGoalWeight(Object.assign({}, P, { wish:wishId })); }
function suggestGoalWeight(P){
  const sex = P.sex === "w" ? 1 : 0, now = BODY_NOW.find(b => b[0] === P.now), wish = BODY_WISH.find(b => b[0] === P.wish);
  if (!now || !wish || !P.weight) return P.weight;
  const lean = P.weight * (1 - now[3][sex]/100) + wish[4] * (P.sex === "w" ? 0.6 : 1);
  let g = Math.round(lean / (1 - wish[3][sex]/100) * 2) / 2;
  if (P.height) g = Math.max(g, healthyRange(P.height)[0]);
  return g;
}
function calcGoals(P){
  const age = ageOf(P.birthday) || 30, w = P.weight, h = P.height, female = P.sex === "w";
  const bmr = 10*w + 6.25*h - 5*age + (female ? -161 : 5);
  const act = ACT.find(a => a[0] === P.act) || ACT[0], tdee = bmr * act[4];
  const floor = female ? 1200 : 1500;
  const days = Math.max(14, (parseKey(P.goalDate) - parseKey(dayKey())) / 864e5), weeks = days / 7;
  const diff = P.goalWeight - w;
  let kcal, rate = 0, mode, realistic = null, note = "";
  if (age < 18){ kcal = tdee; mode = "halten"; note = "Unter 18 berechnet Peak30 kein Kaloriendefizit. Sprich mit Eltern oder Ärztin/Arzt, wenn du abnehmen möchtest."; }
  else if (diff < -0.5){
    mode = "abnehmen"; const want = -diff / weeks, maxR = w * 0.0075;
    rate = Math.min(want, maxR); kcal = tdee - rate * 7700 / 7;
    if (kcal < floor){ kcal = floor; rate = Math.max(0, (tdee - floor) * 7 / 7700); }
    if (want > rate + 0.01){ const wk = rate > 0 ? -diff / rate : 999; const d = parseKey(dayKey()); d.setDate(d.getDate() + Math.ceil(wk * 7)); realistic = keyOf(d); }
  } else if (diff > 0.5){
    mode = "aufbauen"; const want = diff / weeks, maxR = w * 0.0025;
    rate = Math.min(want, maxR); kcal = tdee + Math.min(350, rate * 7700 / 7);
    if (want > rate + 0.01){ const d = parseKey(dayKey()); d.setDate(d.getDate() + Math.ceil(diff / rate * 7)); realistic = keyOf(d); }
  } else { mode = "formen"; kcal = tdee - 150; }
  kcal = Math.max(floor, r50(kcal));
  let mon = kcal, sun = kcal;
  if (P.sunday && mode !== "aufbauen" && age >= 18){ sun = r50(kcal + 400); mon = Math.max(floor, r50(kcal - 400/6)); }
  const protein = Math.min(220, r5(Math.max(1.6 * w, (mode === "aufbauen" ? 1.8 : 2.0) * P.goalWeight)));
  const water = Math.min(3500, Math.max(1800, Math.round(w * 33 / 100) * 100));
  return { bmr:Math.round(bmr), tdee:Math.round(tdee), kcal:mon, kcalSun:sun, protein, water, steps:act[5],
    snack:r50(mon * 0.15), sweet:Math.round(mon * 0.07 / 25) * 25, rate, mode, realistic, note, floorHit: kcal === floor && mode === "abnehmen" };
}
const minToHM = m => { m = ((Math.round(m) % 1440) + 1440) % 1440; return pad(Math.floor(m/60)) + ":" + pad(m % 60); };
function sleepPlan(P){
  const wake = hmToMin(P.wake || "07:00"); let bed = hmToMin(P.bed || "23:00"); if (bed <= wake) bed += 1440;
  const close = Math.round((bed - 120) / 30) * 30;
  const from = wake + 90, to = close - 30, n = Math.max(3, Math.min(7, Math.round((to - from) / 150) + 1));
  const water = Array.from({ length:n }, (_, i) => minToHM(Math.round((from + (to - from) * i / (n - 1)) / 15) * 15));
  return { close:minToHM(close), weigh:minToHM(wake + 15), creatine:minToHM(wake + 60), water:water.join(",") };
}
let wiz = null;
function profileWizard(first){
  const P0 = S.profile || {};
  const def = new Date(); def.setMonth(def.getMonth() + 6);
  wiz = { step:0, first, P:Object.assign({ sex:"m", birthday:S.settings.birthday || "", height:"", weight:latestAvg() ? r1(latestAvg()) : "", act:"sit", wake:"07:00", bed:"23:00", now:"", wish:"", goalWeight:"", goalDate:keyOf(def), sunday:true }, P0) };
  wizStep();
}
function wizStep(){
  const P = wiz.P, st = wiz.step, total = 6;
  const bodyImg = id => `<img class="bodyImg" src="img/body-${P.sex === "w" ? "w" : "m"}-${id}.webp" alt="" loading="lazy">`;
  const tiles = (arr, key, sub, body) => `<div class="tiles">${arr.map(a => `<button class="tile ${body ? "bodyTile " : ""}${P[key]===a[0]?"on":""}" data-t="${a[0]}">${body ? bodyImg(a[0]) : `<span>${a[1]}</span>`}<b>${a[2]}</b>${sub ? `<small>${a[3]}</small>` : ""}</button>`).join("")}</div>`;
  const head = `<div class="mut small">Schritt ${st+1} von ${total}</div><div class="bar" style="margin:6px 0 14px"><div style="width:${(st+1)/total*100}%;background:var(--r2)"></div></div>`;
  let html = "";
  if (st === 0) html = `<h2>${wiz.first ? "Willkommen bei Peak30 👋" : "Profil & Ziele"}</h2>
    <div class="mut">Ein paar Fragen, dann berechnet die App deine Kalorien, dein Eiweiß, Wasser und Schritte automatisch.</div>
    <label>Geschlecht (für die Berechnung)</label><div class="seg" id="sexSeg"><button data-v="m" class="${P.sex==="m"?"on":""}">Männlich</button><button data-v="w" class="${P.sex==="w"?"on":""}">Weiblich</button></div>
    <label>Geburtstag</label><input id="wBd" type="date" value="${esc(P.birthday)}">`;
  if (st === 1) html = `<h2>Größe & Gewicht</h2>
    <div class="grid2"><div><label>Größe (cm)</label><input id="wH" type="number" inputmode="numeric" value="${esc(P.height)}" placeholder="180"></div>
    <div><label>Gewicht (kg)</label><input id="wW" type="number" inputmode="decimal" value="${esc(P.weight)}" placeholder="80"></div></div>
    <div class="mut small" style="margin-top:8px">Am besten morgens nüchtern gewogen.</div>`;
  if (st === 2) html = `<h2>Wie sieht dein Alltag aus?</h2><div class="mut small">Ohne Sport, der wird extra über Schritte und Training angerechnet.</div>${tiles(ACT, "act", true)}
    <h3>Schlaf</h3><div class="grid2"><div><label>☀️ Aufstehen</label><input id="wWake" type="time" value="${esc(P.wake)}"></div>
    <div><label>🌙 Schlafen gehen</label><input id="wBed" type="time" value="${esc(P.bed)}"></div></div>
    <div class="mut small" style="margin-top:6px">Daraus stellt die App „Küche zu“ und deine Erinnerungen ein.</div>`;
  if (st === 3) html = `<h2>Dein Körper jetzt</h2><div class="mut small">Ehrlich sein, das bleibt auf deinem Handy.</div>${tiles(BODY_NOW, "now", false, true)}`;
  if (st === 4){ const hr = healthyRange(P.height);
    html = `<h2>Wo willst du hin?</h2><div class="mut small">Gewichte geschätzt für ${P.height} cm und deinen Körperbau (±2–3 kg).</div>
    <div class="tiles">${BODY_WISH.map(a => `<button class="tile bodyTile ${P.wish===a[0]?"on":""}" data-t="${a[0]}">${bodyImg(a[0])}<b>${a[2]}</b><small>für dich ca. <b style="color:var(--r2)">${String(goalFor(P, a[0])).replace(".", ",")} kg</b></small></button>`).join("")}</div>
    <div class="mut small" style="margin-top:10px">Gesunder Bereich für ${P.height} cm: ${hr[0]}–${hr[1]} kg. Du wiegst ${String(P.weight).replace(".", ",")} kg.</div>`; }
  if (st === 5){
    if (!P.goalWeight) P.goalWeight = suggestGoalWeight(P);
    html = `<h2>Ziel</h2>
      <div class="grid2"><div><label>Zielgewicht (kg)</label><input id="wGW" type="number" inputmode="decimal" value="${esc(P.goalWeight)}"></div>
      <div><label>Bis wann?</label><input id="wGD" type="date" value="${esc(P.goalDate)}"></div></div>
      <div class="mut small" style="margin-top:6px">Vorschlag für „${(BODY_WISH.find(b => b[0] === P.wish) || [,,""])[2]}“: ${String(suggestGoalWeight(P)).replace(".", ",")} kg · gesunder Bereich für ${P.height} cm: ${healthyRange(P.height).join("–")} kg.</div>
      <div class="row between" style="margin-top:14px"><div><div>🍕 Lockerer Sonntag</div><div class="mut small">Sonntags +400 kcal, dafür Mo–Sa etwas weniger</div></div>
        <button class="btn ${P.sunday?"":"sec"}" id="wSun" type="button">${P.sunday?"An":"Aus"}</button></div>
      <div id="wRes"></div>`;
  }
  openSheet(head + html + `<div class="row" style="margin-top:16px">${st > 0 ? `<button class="btn sec" id="wBack" style="flex:1">Zurück</button>` : (wiz.first ? `<button class="btn sec" id="wSkip" style="flex:1">Später</button>` : "")}
    <button class="btn" id="wNext" style="flex:2">${st === total - 1 ? "Ziele übernehmen" : "Weiter"}</button></div>`);
  document.querySelectorAll("#sexSeg button").forEach(b => b.onclick = () => { P.sex = b.dataset.v; wizStep(); });
  document.querySelectorAll(".tile").forEach(b => b.onclick = () => { if (st === 2) readInputs(); const key = st === 2 ? "act" : st === 3 ? "now" : "wish"; P[key] = b.dataset.t; if (st >= 3) P.goalWeight = ""; wizStep(); });
  const num = id => parseFloat(String(($(id)||{}).value||"").replace(",", "."));
  const readInputs = () => {
    if (st === 0) P.birthday = $("#wBd").value;
    if (st === 1){ P.height = num("#wH"); P.weight = num("#wW"); P.goalWeight = ""; }
    if (st === 2){ P.wake = $("#wWake").value || P.wake; P.bed = $("#wBed").value || P.bed; }
    if (st === 5){ P.goalWeight = num("#wGW"); P.goalDate = $("#wGD").value; }
  };
  const showRes = () => {
    readInputs(); const box = $("#wRes"); if (!box) return;
    if (!(P.goalWeight > 30) || !P.goalDate){ box.innerHTML = ""; return; }
    if (P.goalWeight < healthyRange(P.height)[0]){ box.innerHTML = `<div class="banner bad" style="margin-top:12px">${String(P.goalWeight).replace(".", ",")} kg liegt unter dem gesunden Bereich für ${P.height} cm (ab ${healthyRange(P.height)[0]} kg). Bitte ein höheres Ziel wählen.</div>`; return; }
    const G = calcGoals(P), age = ageOf(P.birthday);
    const pace = G.mode === "abnehmen" ? `ca. ${r1(G.rate).toLocaleString("de-DE")} kg pro Woche abnehmen` : G.mode === "aufbauen" ? `ca. ${r1(G.rate).toLocaleString("de-DE")} kg pro Woche zunehmen (Muskelaufbau)` : "Gewicht halten, Körper formen";
    box.innerHTML = `<h3>Deine Ziele</h3>
      <div class="card wstats" style="margin-bottom:8px">
        <div><b>${fmt(G.kcal)}</b><span>kcal ${P.sunday && G.kcalSun !== G.kcal ? "Mo–Sa" : "pro Tag"}</span></div>
        <div><b style="color:var(--r2)">${G.protein} g</b><span>Eiweiß</span></div>
        <div><b style="color:var(--r3)">${fmt(G.water)}</b><span>ml Wasser</span></div>
        <div><b>${fmt(G.steps)}</b><span>Schritte</span></div>
        ${G.kcalSun !== G.kcal ? `<div><b>${fmt(G.kcalSun)}</b><span>kcal Sonntag</span></div>` : ""}
        <div><b>${fmt(G.snack)}</b><span>Snack-Budget</span></div>
      </div>
      <div class="mut small">Grundumsatz ${fmt(G.bmr)} kcal · Verbrauch im Alltag ca. ${fmt(G.tdee)} kcal → ${pace}.</div>
      ${(() => { const sp = sleepPlan(P); return `<div class="mut small" style="margin-top:6px">🌙 Küche zu ${sp.close} · ⚖️ Wiegen ${sp.weigh} · ${S.supps.length ? "💊 Supplements " + sp.creatine + " · " : ""}💧 Wasser ${sp.water.split(",").join(", ")}</div>`; })()}
      ${G.note ? `<div class="banner warn" style="margin-top:10px">${esc(G.note)}</div>` : ""}
      ${G.realistic ? `<div class="banner warn" style="margin-top:10px">Bis ${parseKey(P.goalDate).toLocaleDateString("de-DE")} wäre das zu schnell für gesundes ${G.mode === "aufbauen" ? "Aufbauen" : "Abnehmen"}. Realistisch: ca. <b>${parseKey(G.realistic).toLocaleDateString("de-DE",{month:"long",year:"numeric"})}</b>.</div>` : ""}
      ${G.floorHit ? `<div class="banner warn" style="margin-top:10px">Peak30 geht nicht unter ${P.sex === "w" ? "1.200" : "1.500"} kcal. Weniger zu essen wird ohne ärztliche Begleitung nicht empfohlen.</div>` : ""}
      <div class="mut small" style="margin-top:8px">Richtwerte, kein medizinischer Rat. Bei Vorerkrankungen oder in der Schwangerschaft bitte ärztlich abklären.</div>`;
  };
  if (st === 5){ ["#wGW", "#wGD"].forEach(id => $(id).oninput = showRes); $("#wSun").onclick = () => { readInputs(); P.sunday = !P.sunday; wizStep(); }; showRes(); }
  const bk = $("#wBack"); if (bk) bk.onclick = () => { readInputs(); wiz.step--; wizStep(); };
  const sk = $("#wSkip"); if (sk) sk.onclick = () => { S.profileSkipped = true; save(); closeSheet(); };
  $("#wNext").onclick = () => {
    readInputs();
    if (st === 0 && !P.birthday) return toast("Bitte Geburtstag eintragen");
    if (st === 1 && !(P.height > 100 && P.height < 250 && P.weight > 30 && P.weight < 300)) return toast("Bitte Größe und Gewicht prüfen");
    if (st === 3 && !P.now) return toast("Bitte eins auswählen");
    if (st === 4 && !P.wish) return toast("Bitte eins auswählen");
    if (st < total - 1){ wiz.step++; wizStep(); return; }
    if (!(P.goalWeight > 30) || !P.goalDate) return toast("Bitte Zielgewicht und Datum eintragen");
    if (P.goalWeight < healthyRange(P.height)[0]) return toast("Ziel liegt unter dem gesunden Bereich");
    const G = calcGoals(P), so = S.settings;
    Object.assign(so, { kcal:G.kcal, kcalSun:G.kcalSun, protein:G.protein, water:G.water, steps:G.steps, snack:G.snack, sweet:G.sweet,
      startWeight:P.weight, goalWeight:P.goalWeight, birthday:P.birthday, goalDate:P.goalDate });
    so.kcalPlan = [];
    if (!S.weights[calKey()]) S.weights[calKey()] = P.weight;
    const sp = sleepPlan(P);
    so.close = sp.close; Object.assign(S.rem, { weigh:sp.weigh, creatine:sp.creatine, water:sp.water });
    S.supps.forEach(x => { if (!x.time) x.time = sp.creatine; });
    S.profile = P; closeSheet(); toast("🎯 Deine Ziele sind eingestellt"); commit();
    if (typeof scheduleReminders === "function") scheduleReminders(false);
  };
}

// ---------- Mehr ----------
function vMehr(){
  const st = S.settings;
  const f = (id, label, val, type) => `<div><label>${label}</label><input id="s_${id}" type="${type||"number"}" inputmode="decimal" value="${esc(val)}"></div>`;
  const base = location.href.split("?")[0].split("#")[0];
  $("#view").innerHTML = `
    <div class="row" style="margin-bottom:8px"><button class="btn sec" id="mBack" style="padding:9px 14px">‹ Zurück</button></div>
    <h2>Einstellungen</h2>
    <button class="btn full" id="profBtn" style="padding:15px;margin-bottom:12px">👤 Profil & Ziele automatisch berechnen</button>
    <button class="btn sec full" id="remBtn" style="padding:12px;margin-bottom:12px"><span class="lbl" style="justify-content:center">${ic("bell", 26)} Erinnerungen & Supplements</span></button>
    <div class="card">
      <div class="lbl" style="font-weight:800;margin-bottom:4px">${ic("backup", 26)} Backup</div>
      <div class="mut small">Deine Daten liegen nur auf diesem Handy (Fotos sind nicht im Backup). Sichere sie jede Woche in „Dateien“/iCloud. Letztes Backup: ${S.stats.lastBackup ? new Date(S.stats.lastBackup).toLocaleDateString("de-DE") : "noch nie"}.</div>
      <div class="grid2" style="margin-top:12px"><button class="btn" id="bkOut">Sichern</button><button class="btn sec" id="bkIn">Wiederherstellen</button></div>
      <input type="file" id="bkFile" accept="application/json,.json" style="display:none">
    </div>
    <details class="card more"><summary style="font-weight:800">🎯 Ziele selbst anpassen</summary>
      <div class="mut small" style="margin:6px 0 10px">Normalerweise rechnet das Profil alles aus. Nur ändern, wenn du genau weißt, was du willst.</div>
      <div class="grid2">
        ${f("kcal","kcal Mo–Sa" + ((st.kcalPlan||[])[0] ? " (ab " + parseKey(st.kcalPlan[0].from).toLocaleDateString("de-DE",{day:"2-digit",month:"2-digit"}) + ": " + st.kcalPlan[0].kcal + ")" : ""),st.kcal)}${f("kcalSun","kcal Sonntag",st.kcalSun)}
        ${f("protein","Eiweiß (g)",st.protein)}${f("water","Wasser (ml)",st.water)}
        ${f("snack","Snack-Budget (kcal)",st.snack)}${f("sweet","Süß-Budget (kcal)",st.sweet)}
        ${f("steps","Schritte",st.steps)}${f("close","Küche zu um",st.close,"time")}
        ${f("glass","Glasgröße (ml)",st.glass)}
        ${f("startWeight","Startgewicht (kg)",st.startWeight)}${f("goalWeight","Zielgewicht (kg)",st.goalWeight)}
      </div>
      <div class="row between" style="margin-top:14px"><div><div>🏃 Bewegung zurückbuchen</div><div class="mut small">Schritte über 3.000 + Training, zur Hälfte, max. +500 kcal</div></div>
        <button class="btn ${st.earn === false ? "sec" : ""}" id="earnT" type="button">${st.earn === false ? "Aus" : "An"}</button></div>
      ${f("birthday","Geburtstag (für den Countdown)",st.birthday,"date")}
      <button class="btn full" id="setSave" style="margin-top:14px">Speichern</button>
    </details>
${NATIVE ? "" : `    <div class="card">
      <div style="font-weight:800;margin-bottom:4px">🚶 Schritte automatisch (Kurzbefehl)</div>
      <div class="mut small">Kurzbefehle-App → neuer Kurzbefehl:<br>
        1. „Gesundheitsstichproben suchen“: Schritte, heute, gruppiert nach Tag<br>
        2. „Statistik berechnen“: Summe<br>
        3. „URL öffnen“: <code style="word-break:break-all">${esc(base)}?steps=</code> + Ergebnis<br>
        Den Kurzbefehl auf den Homescreen legen oder als Automation abends laufen lassen.</div>
    </div>`}
    <div class="card"><button class="btn bad full" id="reset">Alle Daten löschen</button></div>
    <div class="card">
      <div style="font-weight:800;margin-bottom:4px">ℹ️ Wichtig</div>
      <div class="mut small">Peak30 gibt Richtwerte und ersetzt keinen ärztlichen Rat. Bei Vorerkrankungen, in der Schwangerschaft oder bei Essstörungen bitte vorher ärztlich abklären. Nicht für Personen unter 18.</div>
      <div class="grid2" style="margin-top:10px"><a class="btn sec" href="https://voltrungames.github.io/peak30/datenschutz.html" target="_blank" rel="noopener">Datenschutz</a><a class="btn sec" href="https://voltrungames.github.io/peak30/datenschutz.html#impressum" target="_blank" rel="noopener">Impressum</a></div>
    </div>
    <div class="mut small" style="text-align:center;margin:10px 0 20px">Peak30 v1 · Nährwerte: <a href="https://world.openfoodfacts.org" target="_blank" rel="noopener">Open Food Facts</a> (ODbL)</div>`;
  $("#profBtn").onclick = () => profileWizard(false);
  $("#mBack").onclick = () => go("koerper");
  $("#earnT").onclick = () => { st.earn = st.earn === false; save(); render(); };
  $("#setSave").onclick = () => {
    for (const k of Object.keys(st)){
      const el = $("#s_"+k); if (!el) continue;
      if (k === "close" || k === "birthday") st[k] = el.value;
      else { const v = parseFloat(String(el.value).replace(",", ".")); if (!isNaN(v)) st[k] = v; }
    }
    toast("Gespeichert"); commit();
  };
  $("#remBtn").onclick = () => go("erinnerungen");
  $("#bkOut").onclick = backupOut;
  $("#bkIn").onclick = () => $("#bkFile").click();
  $("#bkFile").onchange = e => {
    const file = e.target.files[0]; if (!file) return;
    file.text().then(txt => {
      const d = JSON.parse(txt);
      if (!d || !d.settings || !d.days) throw new Error();
      if (confirm("Backup vom Gerät übernehmen? Die aktuellen Daten werden ersetzt.")){ S = d; save(); location.reload(); }
    }).catch(() => toast("Das ist keine gültige Peak30-Datei"));
  };
  $("#reset").onclick = () => { if (confirm("Wirklich ALLE Daten löschen?") && confirm("Sicher? Das kann man nicht rückgängig machen.")){ localStorage.removeItem(KEY); location.reload(); } };
}
function vErinnerungen(){
  const R = S.rem, has = id => S.supps.some(x => x.id === id);
  const presets = SUPP_PRESETS.filter(p => !has(p.id));
  const custom = S.supps.filter(x => !SUPP_PRESETS.some(p => p.id === x.id));
  $("#view").innerHTML = `
    <div class="row between"><h2>Erinnerungen</h2><button class="btn sec" id="remBack">← Mehr</button></div>
    ${NATIVE ? `<div class="card row between"><div><div class="lbl" style="font-weight:800">${ic("bell", 26)} Mitteilungen</div><div class="mut small">${R.on ? "Peak30 erinnert dich zu den Zeiten unten" : "Aus: keine Erinnerungen"}</div></div>
      <button class="btn ${R.on ? "" : "sec"}" id="remOn">${R.on ? "An" : "Aus"}</button></div>`
      : `<div class="card mut small">🔔 In der Web-Version kommen keine Mitteilungen. Nutze dafür die Erinnerungen-App deines Handys. In der App kommen sie direkt aus Peak30.</div>`}
    <div class="card">
      <div class="lbl" style="font-weight:800;margin-bottom:4px">${ic("water", 26)} Wasser</div>
      <div class="mut small" style="margin-top:6px">🧠 Trinkzeit ${minToHM(waterWindow().from)}–${minToHM(waterWindow().to)} Uhr, abgeleitet aus deinen Schlafzeiten im Profil. Peak30 meldet sich nur, wenn du hinter deinem Tempo liegst.</div>
      <label>⚖️ Wiegen um (leer = aus)</label><input id="r_weigh" type="time" value="${esc(R.weigh)}">
      <div class="seg" style="margin-top:12px"><button id="r_close" class="${R.closeWarn ? "on" : ""}">🌙 Küche zu −15 Min.</button><button id="r_waist" class="${R.sundayWaist ? "on" : ""}">📏 Bauch + Foto (So)</button></div>
    </div>
    <h3 class="lbl">${ic("supps", 26)} Supplements</h3>
    <div class="mut small" style="margin:-4px 2px 8px">Ankreuzen, was du nimmst. Es erscheint auf „Heute“ zum Abhaken (+10 XP, wenn alles genommen). Schon abgehakt? Dann kommt an dem Tag keine Erinnerung mehr.</div>
    <div class="card">
      ${S.supps.length ? S.supps.map(x => `<div class="suppEdit">
        <div class="row between"><div style="font-weight:700">${suppEmoji(x.id)} ${esc(x.name)}</div><button class="del" data-srm="${esc(x.id)}" title="Entfernen">✕</button></div>
        <div class="grid2"><div><label>Menge</label><input data-sdose="${esc(x.id)}" value="${esc(x.dose || "")}" placeholder="z. B. 5 g"></div>
        <div><label>Erinnern um</label><input data-stime="${esc(x.id)}" type="time" value="${esc(x.time || "")}"></div></div></div>`).join("")
        : `<div class="empty">Noch keine Supplements. Tipp unten antippen zum Hinzufügen.</div>`}
    </div>
    <div class="chips" style="display:flex;flex-wrap:wrap;gap:8px;margin:4px 0 10px">
      ${presets.map(p => `<button class="chip" data-sadd="${p.id}">+ ${p.e} ${esc(p.name)}</button>`).join("")}
      <button class="chip" id="sCustom">+ Eigenes</button>
    </div>
    <button class="btn full" id="remSave" style="margin-top:6px;padding:15px">Speichern</button>
    ${NATIVE ? `<div class="mut small" style="margin-top:10px">Tipp: Mitteilung lange drücken. „+1 Glas“ trägt Wasser ein, „Genommen“ hakt das Supplement ab, ohne die App zu öffnen.</div>` : ""}`;
  const readForm = () => {
    R.weigh = $("#r_weigh").value; R.waterMode = "smart";
    R.closeWarn = $("#r_close").classList.contains("on"); R.sundayWaist = $("#r_waist").classList.contains("on");
    S.supps.forEach(x => { const d = document.querySelector(`[data-sdose="${x.id}"]`), t = document.querySelector(`[data-stime="${x.id}"]`);
      if (d) x.dose = d.value.trim(); if (t) x.time = t.value; });
    const kr = S.supps.find(x => x.id === "kreatin"); R.creatine = kr ? kr.time : "";
  };
  const reload = () => { const y = window.scrollY; save(); render(); window.scrollTo(0, y); };
  $("#remBack").onclick = () => go("mehr");
  $("#r_close").onclick = e => e.target.classList.toggle("on");
  $("#r_waist").onclick = e => e.target.classList.toggle("on");
  document.querySelectorAll("[data-sadd]").forEach(b => b.onclick = () => {
    readForm(); const p = SUPP_PRESETS.find(x => x.id === b.dataset.sadd);
    S.supps.push({ id:p.id, name:p.name, dose:p.dose, time:(S.supps[0] && S.supps[0].time) || "" }); reload();
  });
  document.querySelectorAll("[data-srm]").forEach(b => b.onclick = () => { readForm(); S.supps = S.supps.filter(x => x.id !== b.dataset.srm); reload(); });
  $("#sCustom").onclick = () => { readForm(); const n = (prompt("Name des Supplements (z. B. Kollagen)") || "").trim(); if (!n) return;
    S.supps.push({ id:"c" + Date.now().toString(36), name:n.slice(0, 30), dose:"", time:"" }); reload(); };
  if (NATIVE) $("#remOn").onclick = async () => { readForm(); R.on = !R.on; save(); await scheduleReminders(true); render(); };
  $("#remSave").onclick = async () => { readForm(); if (NATIVE) R.on = true; save(); if (NATIVE) await scheduleReminders(true); else toast("Gespeichert"); commit(); };
}
async function backupOut(){
  S.stats.lastBackup = new Date().toISOString(); save();
  const name = "peak30-backup-" + calKey() + ".json";
  const blob = new Blob([JSON.stringify(S)], { type:"application/json" });
  try {
    const file = new File([blob], name, { type:"application/json" });
    if (navigator.canShare && navigator.canShare({ files:[file] })){ await navigator.share({ files:[file], title:"Peak30 Backup" }); commit(); return; }
  } catch(e){ if (e && e.name === "AbortError") return; }
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove();
  commit();
}

// ---------- Erinnerungen (nur iPhone-App) ----------
function parseTimes(s){
  return String(s||"").split(/[,;\s]+/).map(t => t.trim()).filter(t => /^\d{1,2}:\d{2}$/.test(t))
    .map(t => { const [h,m] = t.split(":").map(Number); return { h, m }; }).filter(t => t.h < 24 && t.m < 60);
}
// Erinnerungen werden für heute + 2 Tage als feste Termine geplant und bei jeder Änderung neu berechnet:
// - Supplements, Wiegen: heute nur, wenn noch nicht erledigt
// - Wasser (smart): nur an Kontrollpunkten, an denen du hinter deinem Tempo liegst
const REM_DAYS = 3, KEEP_IDS = [300]; // 300 = Satzpausen-Timer, nie anfassen
// Trinkzeit aus deinen Schlafzeiten: 30 Min. nach dem Aufstehen bis 90 Min. vor dem Schlafen
function sleepTimes(){
  const P = S.profile || {};
  const wake = P.wake ? hmToMin(P.wake) : (parseTimes(S.rem.weigh)[0] ? hmToMin(S.rem.weigh) - 15 : 7*60);
  const bed = P.bed ? hmToMin(P.bed) : hmToMin(S.settings.close) + 120;
  return { wake:((wake % 1440) + 1440) % 1440, bed:((bed % 1440) + 1440) % 1440 };
}
function waterWindow(){
  const { wake, bed } = sleepTimes();
  let to = bed - 90; if (to <= wake) to += 1440; // Schlafen nach Mitternacht
  return { from:wake + 30, to };
}
// Kontrollpunkte (Minuten), an denen mit dem aktuellen Stand gemahnt werden muss
function waterPlan(dayOffset, drank){
  const goal = S.settings.water, gs = S.settings.glass || 250, { from, to } = waterWindow(), out = [];
  if (to <= from + 60) return out;
  const nowM = dayOffset === 0 ? new Date().getHours()*60 + new Date().getMinutes() : -1;
  for (let t = from + 90; t <= to; t += 90){
    if (t <= nowM + 5) continue;
    const should = goal * (t - from) / (to - from), gap = should - drank;
    if (gap < gs * 0.75) continue; // im Plan: keine Meldung
    const glasses = Math.max(1, Math.round(gap / gs));
    const left = goal - drank, slots = Math.max(1, Math.round((to - t) / 90) + 1);
    out.push({ t, gap:Math.round(gap), glasses, perSlot:Math.ceil(left / slots / 50) * 50 });
  }
  return out;
}
let remTimer = null;
function rescheduleSoon(){ if (!LN || !S.rem.on) return; clearTimeout(remTimer); remTimer = setTimeout(() => scheduleReminders(false), 1500); }
async function scheduleReminders(loud){
  if (!LN) return;
  try {
    const pend = await LN.getPending();
    const old = (pend.notifications || []).filter(n => !KEEP_IDS.includes(+n.id));
    if (old.length) await LN.cancel({ notifications:old.map(n => ({ id:n.id })) });
    if (!S.rem.on){ if (loud) toast("Erinnerungen aus"); return; }
    let perm = await LN.checkPermissions();
    if (perm.display !== "granted") perm = await LN.requestPermissions();
    if (perm.display !== "granted"){ toast("Mitteilungen in den iPhone-Einstellungen erlauben"); return; }
    const gs = S.settings.glass || 320, now = new Date(), list = [];
    await LN.registerActionTypes({ types:[
      { id:"WATER", actions:[{ id:"wglass", title:"+1 Glas (" + gs + " ml)" }, { id:"w500", title:"+500 ml" }] },
      { id:"CREATINE", actions:[{ id:"krdone", title:"Genommen ✓" }] },
      { id:"SUPP", actions:[{ id:"spdone", title:"Genommen ✓" }] } ] });
    const at = (dOff, min) => { const d = parseKey(addDays(dayKey(), dOff)); d.setHours(Math.floor(min/60), min % 60, 0, 0); if (min < DAY_SHIFT_H*60) d.setDate(d.getDate() + 1); return d; };
    const future = d => d > new Date(now.getTime() + 30000);
    for (let dOff = 0; dOff < REM_DAYS; dOff++){
      const k = addDays(dayKey(), dOff), d = dOff === 0 ? peekDay(k) : { w:0, sp:{}, kr:false };
      // Wasser
      if (S.rem.waterMode === "fixed"){
        parseTimes(S.rem.water).forEach((t, i) => { const when = at(dOff, t.h*60 + t.m);
          if (future(when) && d.w < S.settings.water) list.push({ id:1000 + dOff*30 + i, title:"💧 Zeit für Wasser", body:"Ein Glas jetzt. Lange drücken → „+1 Glas“.", actionTypeId:"WATER", extra:{ type:"water" }, schedule:{ at:when, allowWhileIdle:true } }); });
      } else if (d.w < S.settings.water){
        waterPlan(dOff, d.w).slice(0, 8).forEach((c, i) => { const when = at(dOff, c.t); if (!future(when)) return;
          list.push({ id:1000 + dOff*30 + i, title:dOff === 0 ? "💧 Du hängst " + fmt(c.gap) + " ml hinterher" : "💧 Zeit für Wasser",
            body:dOff === 0 ? (c.glasses > 1 ? c.glasses + " Gläser" : "1 Glas") + " jetzt, dann bist du wieder im Plan. Lange drücken → „+1 Glas“." : "Ein Glas jetzt hält dich im Plan. Lange drücken → „+1 Glas“.",
            actionTypeId:"WATER", extra:{ type:"water" }, schedule:{ at:when, allowWhileIdle:true } }); });
      }
      // Supplements: nur was heute noch fehlt
      const byTime = {};
      S.supps.forEach(x => { const t = parseTimes(x.time)[0]; if (!t || (dOff === 0 && suppTaken(d, x.id))) return; (byTime[x.time] = byTime[x.time] || { t, xs:[] }).xs.push(x); });
      Object.values(byTime).slice(0, 6).forEach((g, i) => { const when = at(dOff, g.t.h*60 + g.t.m); if (!future(when)) return;
        list.push({ id:1100 + dOff*10 + i, title:"💊 " + g.xs.map(x => x.name).join(" + "), body:g.xs.map(x => x.name + (x.dose ? " " + x.dose : "")).join(", ") + ". Lange drücken → „Genommen“.",
          actionTypeId:"SUPP", extra:{ type:"supp", ids:g.xs.map(x => x.id) }, schedule:{ at:when, allowWhileIdle:true } }); });
      // Wiegen: nur wenn heute noch nicht gewogen
      const w = parseTimes(S.rem.weigh)[0];
      if (w && !(dOff === 0 && S.weights[calKey()])){ const when = at(dOff, w.h*60 + w.m);
        if (future(when)) list.push({ id:1200 + dOff, title:"⚖️ Wiegen", body:"Nach dem Klo, vor dem Frühstück. +10 XP", extra:{ type:"weigh" }, schedule:{ at:when, allowWhileIdle:true } }); }
      // Küche zu
      if (S.rem.closeWarn){ const when = at(dOff, ((hmToMin(S.settings.close) - 15) % 1440 + 1440) % 1440);
        if (future(when)) list.push({ id:1210 + dOff, title:"🌙 Küche zu in 15 Minuten", body:"Letzter Snack jetzt, danach Zähne putzen.", schedule:{ at:when, allowWhileIdle:true } }); }
    }
    // Comeback: wer die App ein paar Tage nicht öffnet, bekommt Motivation (wird bei jedem Öffnen nach hinten geschoben)
    const lw = latestAvg(), toGo = lw && S.settings.goalWeight ? r1(lw - S.settings.goalWeight) : null;
    const COME = [
      ["🏔️ Du kommst jeden Tag etwas näher", "Bleib jetzt dran! Ein Eintrag reicht schon, um wieder im Spiel zu sein."],
      ["🔥 Dein Gipfel wartet", toGo > 0 ? "Noch " + String(toGo).replace(".", ",") + " kg bis zu deinem Ziel. Jeder Tag zählt, auch heute." : "Kleine Schritte, großer Unterschied. Trag heute einfach eine Mahlzeit ein."],
      ["💪 Nicht aufgeben", "Ein schlechter Tag macht nichts kaputt. Aufhören schon. Komm zurück, dein Level wartet."]
    ];
    [3, 5, 8].forEach((dOff, i) => { const d = parseKey(addDays(dayKey(), dOff)); d.setHours(18, 30, 0, 0);
      list.push({ id:1300 + i, title:COME[i][0], body:COME[i][1], schedule:{ at:d, allowWhileIdle:true } }); });
    (S.settings.kcalPlan || []).forEach((p, i) => { const d = parseKey(p.from); d.setHours(9, 0, 0, 0);
      if (d > new Date()) list.push({ id:220 + i, title:"🎯 Neue Phase ab heute", body:"Dein Ziel ist jetzt " + fmt(p.kcal) + " kcal (Mo–Sa). Die App hat schon umgestellt. Du schaffst das!", schedule:{ at:d, allowWhileIdle:true } }); });
    if (S.rem.sundayWaist) list.push({ id:202, title:"📏📸 Sonntag: Bauch messen + Wochenfoto", body:"Maßband auf Nabelhöhe, dann 3 Fotos unter „Körper“. +35 XP", extra:{ type:"waist" }, schedule:{ on:{ weekday:1, hour:10, minute:0 }, allowWhileIdle:true } });
    if (list.length) await LN.schedule({ notifications:list });
    if (loud) toast("🔔 " + list.length + " Erinnerungen geplant");
  } catch(e){ if (loud) toast("Erinnerungen fehlgeschlagen: " + (e && e.message || e)); }
}
if (LN){
  LN.addListener("localNotificationActionPerformed", a => {
    const ex = (a.notification && a.notification.extra) || {};
    if (ex.type === "water" && (a.actionId === "w500" || a.actionId === "wglass")){
      addWater(a.actionId === "w500" ? 500 : (S.settings.glass || 320)); commit();
    } else if (ex.type === "creatine" && a.actionId === "krdone"){ toggleSupp(day(dayKey()), "kreatin", true); commit(); }
    else if (ex.type === "supp" && a.actionId === "spdone"){ const dd = day(dayKey()); (ex.ids || []).forEach(id => toggleSupp(dd, id, true)); commit(); } else if (ex.type === "weigh" || ex.type === "waist") go("koerper");
  });
}

// ---------- Apple Health: Schritte (nur iPhone-App) ----------
let stepsBusy = false;
async function syncSteps(loud){
  if (!STEPS || stepsBusy) return; stepsBusy = true;
  try {
    if (!S.stats.healthAsked){ await STEPS.requestAuth(); S.stats.healthAsked = true; save(); }
    const r = await STEPS.range({ days:7 });
    let changed = false;
    for (const [k, v] of Object.entries((r && r.days) || {})){
      if (!(v > 0) && !S.days[k]) continue;
      const d = day(k); if (d.st !== v){ d.st = v; changed = true; }
    }
    if (changed) commit();
    if (loud) toast(changed ? "🚶 Schritte aus Apple Health übernommen" : "🚶 Schritte sind aktuell");
  } catch(e){ if (loud) toast("Apple Health: " + (e && e.message || e)); }
  stepsBusy = false;
}
if (STEPS){
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible"){ syncSteps(false); rescheduleSoon(); } });
  setInterval(() => syncSteps(false), 5*60*1000);
}

// ---------- Training ----------
const EX = {
  gs:   { n:"Goblet Squat", s:3, lo:8, hi:12, w:true, tip:"Hantel senkrecht vor der Brust, Füße schulterbreit, tief runter, Knie nach außen, Rücken gerade." },
  gsl:  { n:"Goblet Squat (leicht)", s:3, lo:10, hi:15, w:true, tip:"Leichtes Gewicht, sauber und langsam. Kopf neutral, nicht nach oben schauen." },
  kbd:  { n:"Kurzhantel-Bankdrücken", s:3, lo:8, hi:12, w:true, tip:"Schulterblätter zusammen, Hanteln kontrolliert bis Brusthöhe, Ellbogen ca. 45° vom Körper." },
  sbd:  { n:"Schrägbankdrücken", s:3, lo:8, hi:12, w:true, tip:"Bank auf 30–45°. Nach oben drücken, unten kurz Dehnung in der Brust spüren." },
  row:  { n:"Einarmiges Rudern", s:3, lo:10, hi:12, w:true, side:true, tip:"Knie und Hand auf der Bank, Hantel zur Hüfte ziehen, nicht zur Schulter. Pro Arm." },
  lat:  { n:"Seitheben", s:3, lo:12, hi:15, w:true, tip:"Leicht! Arme leicht gebeugt, bis Schulterhöhe, kein Schwung. Macht die Schultern breit." },
  sp:   { n:"Schulterdrücken sitzend", s:3, lo:8, hi:12, w:true, tip:"Bank fast senkrecht, Rücken anlehnen, Hanteln über den Kopf drücken, nicht ins Hohlkreuz." },
  rdl:  { n:"Rumänisches Kreuzheben", s:3, lo:8, hi:12, w:true, tip:"Rücken gerade, Hüfte nach hinten schieben, Hanteln an den Beinen entlang bis kurz unter die Knie. Leicht starten!" },
  neg:  { n:"Klimmzug-Negative", s:3, lo:3, hi:5, w:false, tip:"Mit Hocker nach oben, dann 4–5 Sekunden langsam runterlassen. Ziel: 1 echter Klimmzug mehr." },
  curl: { n:"Bizepscurls", s:2, lo:10, hi:12, w:true, tip:"Ellbogen bleiben am Körper, oben kurz anspannen, langsam runter." },
  hcurl:{ n:"Hammer Curls", s:2, lo:10, hi:12, w:true, tip:"Daumen zeigen nach oben. Macht den Unterarm und die Arme dicker." },
  tri:  { n:"Trizeps über Kopf", s:2, lo:10, hi:12, w:true, tip:"Eine Hantel mit beiden Händen hinter dem Kopf, Ellbogen zeigen nach vorne." },
  dip:  { n:"Dips an der Bank", s:2, lo:8, hi:12, w:false, tip:"Hände hinter dir auf der Bank, Ellbogen nach hinten beugen, nicht zu tief." },
  lunge:{ n:"Ausfallschritte", s:2, lo:8, hi:10, w:true, side:true, tip:"Großer Schritt, hinteres Knie fast zum Boden, Oberkörper aufrecht. Pro Bein." },
  hip:  { n:"Hip Thrust (Bank)", s:3, lo:10, hi:15, w:true, tip:"Schultern an der Bank, Hantel auf der Hüfte, Po hochdrücken und oben 1 Sek. halten." },
  pu:   { n:"Liegestütze", s:3, lo:8, hi:12, w:false, tip:"Körper wie ein Brett, Brust bis knapp über den Boden. Zu schwer? Auf den Knien." },
  plank:{ n:"Plank", s:3, lo:30, hi:45, w:false, sec:true, tip:"Unterarme unter den Schultern, Po nicht hoch, Bauch fest. Nacken lang lassen." },
  bsq:  { n:"Kniebeugen ohne Gewicht", s:3, lo:12, hi:20, w:false, tip:"Arme locker nach vorne, Po nach hinten, so tief es bequem geht. Blick geradeaus, Nacken entspannt. Zu leicht? Langsamer runter (3 Sek.)." },
  blunge:{ n:"Ausfallschritte ohne Gewicht", s:3, lo:8, hi:12, w:false, side:true, tip:"Hände an die Hüfte, großer Schritt, hinteres Knie fast zum Boden. Pro Bein. Keine Hanteln, die ziehen am Nacken." },
  gb:   { n:"Glute Bridge (am Boden)", s:3, lo:12, hi:20, w:false, tip:"Rückenlage, Kopf liegt entspannt auf, Füße aufgestellt. Po hochdrücken, oben 2 Sek. halten. Kein Kissen-Wechsel, Kopf bleibt liegen." },
  calf: { n:"Wadenheben", s:3, lo:15, hi:25, w:false, tip:"An der Wand oder Tür festhalten, langsam auf die Zehenspitzen und wieder runter." },
  wall: { n:"Wandsitzen", s:3, lo:30, hi:60, w:false, sec:true, tip:"Rücken an die Wand, runterrutschen bis die Knie fast 90° haben, halten. Hinterkopf nicht gegen die Wand drücken." },
  splank:{ n:"Seitstütz", s:2, lo:20, hi:30, w:false, sec:true, side:true, tip:"Auf dem Unterarm, Hüfte oben halten. Pro Seite." }
};
const PLANS = {
  W: { n:"Laufband 30 Min.", d:"", ex:[] },
  A: { n:"Training A", d:"Ganzkörper · ca. 40 Min.", ex:["gs","kbd","row","lat","curl","tri","plank"] },
  B: { n:"Training B", d:"Ganzkörper · ca. 40 Min.", ex:["rdl","sbd","neg","sp","hcurl","dip","lunge","splank"] },
  N: { n:"Nacken-Schonplan", d:"Nur Beine, ohne Hanteln · ca. 20 Min.", ex:["bsq","blunge","gb","calf","wall"] },
  NM:{ n:"Mini-Workout (Nacken-schonend)", d:"10 Minuten für Faul-Tage", ex:["bsq","blunge","calf"], mini:true },
  M: { n:"Mini-Workout", d:"10 Minuten für Faul-Tage", ex:["pu","gs","row"], mini:true }
};
const trainPaused = () => !!S.settings.trainPause && dayKey() < S.settings.trainPause;
const pauseDate = () => parseKey(S.settings.trainPause).toLocaleDateString("de-DE", { day:"2-digit", month:"2-digit" });
const trainToday = () => S.workouts.filter(w => w.date === dayKey());
const weekCount = () => { const wk = weekKey(dayKey()); return S.workouts.filter(w => weekKey(w.date) === wk).length; };
function nextPlan(){
  if (S.settings.neckSafe) return "N";
  const last = S.workouts.slice().reverse().find(w => w.type === "A" || w.type === "B");
  return last && last.type === "A" ? "B" : "A";
}
function lastSets(id){
  for (let i = S.workouts.length - 1; i >= 0; i--){ const w = S.workouts[i]; if (w.sets && w.sets[id] && w.sets[id].length) return w.sets[id]; }
  return null;
}
function upHint(id){
  const e = EX[id], l = lastSets(id); if (!l || l.length < (PLANS.M && 1)) return "";
  if (l.length >= e.s && l.every(x => x.r >= e.hi)) return e.w ? "⬆️ Letztes Mal alles geschafft: heute +1–2 kg" : (e.sec ? "⬆️ Heute 5–10 Sek. länger" : "⬆️ Heute 1–2 Wdh. mehr");
  return "";
}
function trainCard(){
  if (trainPaused()) return `<div class="card row between"><div><div class="mut small lbl">${ic("training")} Training pausiert bis ${pauseDate()}</div><div style="font-weight:700">Fokus jetzt: Essen 🍽️</div></div></div>`;
  if (S.inj[dayKey()]) return `<div class="card row between"><div><div class="mut small lbl">${ic("training")} Training</div><div style="font-weight:700">🛌 Ruhetag: heute nur locker gehen</div></div></div>`;
  const done = trainToday().length, wc = weekCount(), p = PLANS[nextPlan()];
  return `<div class="card row between"><div><div class="mut small lbl">${ic("training")} Training · Woche ${wc}/3</div>
    <div style="font-weight:700">${done ? "Heute erledigt ✓" : (S.sess ? "Läuft gerade …" : "Nächstes: " + p.n)}</div></div>
    <button class="btn ${done ? "sec" : ""}" id="goTrain">${S.sess ? "Weiter" : (done ? "Ansehen" : "Start")}</button></div>`;
}
let restEnd = 0, restTimer = null;
function startRest(sec){
  restEnd = Date.now() + sec*1000; showRest();
  if (LN){ LN.cancel({ notifications:[{ id:300 }] }).catch(()=>{}).finally(() =>
    LN.schedule({ notifications:[{ id:300, title:"⏱ Pause vorbei", body:"Nächster Satz!", schedule:{ at:new Date(restEnd), allowWhileIdle:true } }] }).catch(()=>{})); }
}
function stopRest(){ restEnd = 0; const b = $("#restBar"); if (b) b.remove(); clearInterval(restTimer); restTimer = null; if (LN) LN.cancel({ notifications:[{ id:300 }] }).catch(()=>{}); }
function showRest(){
  let b = $("#restBar"); if (!b){ b = document.createElement("div"); b.id = "restBar"; document.body.appendChild(b); }
  const tick = () => { const left = Math.ceil((restEnd - Date.now())/1000);
    if (left <= 0){ b.className = "done"; b.innerHTML = `💪 Pause vorbei, nächster Satz! <button id="rbX">OK</button>`; $("#rbX").onclick = stopRest; clearInterval(restTimer); restTimer = null; return; }
    b.className = ""; b.innerHTML = `⏱ Pause <b>${Math.floor(left/60)}:${pad(left%60)}</b> <button id="rb15">+15 s</button><button id="rbX">Weiter</button>`;
    $("#rb15").onclick = () => { restEnd += 15000; if (LN) startRest(Math.ceil((restEnd-Date.now())/1000)); tick(); };
    $("#rbX").onclick = stopRest; };
  tick(); clearInterval(restTimer); restTimer = setInterval(tick, 500);
}
function startSession(type){
  if (S.inj[dayKey()] && !confirm("Heute ist Ruhetag. Wirklich trainieren? Empfohlen ist nur lockeres Gehen.")) return;
  const pl = PLANS[type], data = {};
  for (const id of pl.ex){ const e = EX[id], l = lastSets(id) || [];
    const sets = pl.mini ? 3 : e.s;
    data[id] = Array.from({ length:sets }, (_, i) => ({ w: e.w ? ((l[i] || l[l.length-1] || {}).w || "") : "", r: (l[i] || {}).r || (pl.mini ? (id === "gs" ? 15 : 10) : e.lo), done:false })); }
  S.sess = { type, start:Date.now(), data }; save(); render(); window.scrollTo(0,0);
}
function finishSession(){
  const ss = S.sess, sets = {}; let n = 0;
  for (const [id, arr] of Object.entries(ss.data)){ const d = arr.filter(x => x.done).map(x => ({ w:parseFloat(String(x.w).replace(",", ".")) || 0, r:parseFloat(x.r) || 0 })); if (d.length){ sets[id] = d; n += d.length; } }
  if (!n){ if (confirm("Noch kein Satz abgehakt. Training verwerfen?")){ S.sess = null; stopRest(); commit(); } return; }
  S.workouts.push({ id:uid(), date:dayKey(), type:ss.type, sets, min:Math.round((Date.now() - ss.start)/60000) });
  S.sess = null; stopRest(); toast("💪 Training gespeichert"); commit();
}
function vTraining(){
  if (!S.stats.trainFrom){ S.stats.trainFrom = dayKey(); save(); }
  if (S.sess) return vSession();
  if (trainPaused()){
    $("#view").innerHTML = `<h2>Training</h2>
      <div class="card" style="text-align:center;padding:28px 18px">
        ${peaky("rest", 150)}
        <div style="font-size:22px;font-weight:700;margin:8px 0">Pausiert bis ${pauseDate()}</div>
        <div class="mut">Erholung geht vor. Bis dahin zählt nur das Essen, und dein Kaloriendefizit macht trotzdem Fortschritt.<br><br>Keine Minus-XP fürs Training während der Pause.</div>
      </div>
      <div class="card mut small">Bei einer Verletzung: Gehen nur, wenn es nicht wehtut. Werden Schmerzen schlimmer, strahlen sie aus oder wird etwas taub, nicht abwarten, sondern ärztlich abklären lassen.</div>
      <button class="btn sec full" id="unpause">Pause jetzt beenden</button>`;
    $("#unpause").onclick = () => { if (confirm("Training wieder starten?")){ S.settings.trainPause = ""; S.stats.trainFrom = dayKey(); save(); render(); } };
    return;
  }
  const np = nextPlan(), wc = weekCount(), inj = !!S.inj[dayKey()], today = trainToday();
  const hist = S.workouts.slice(-8).reverse().map(w => `<div class="entry"><div class="nm"><div>${PLANS[w.type] ? PLANS[w.type].n : w.type}</div>
    <div class="mut small">${parseKey(w.date).toLocaleDateString("de-DE",{weekday:"short",day:"2-digit",month:"2-digit"})}${w.type === "W" ? "" : " · " + Object.values(w.sets).reduce((a,x)=>a+x.length,0) + " Sätze"} · ${w.min} Min.</div></div>
    <button class="del" data-dwo="${w.id}">✕</button></div>`).join("");
  $("#view").innerHTML = `
    <h2>Training</h2>
    ${S.settings.neckSafe ? (dayKey() >= (S.settings.neckUntil || "9999")
      ? `<div class="banner ok">🩺 Dein Arzttermin war am ${parseKey(S.settings.neckUntil).toLocaleDateString("de-DE")}. Grünes Licht? Dann schalte den Schonmodus unten aus.</div>`
      : `<div class="banner warn">🦴 Schonmodus (Nacken/Rücken)${S.settings.neckUntil ? " bis zum Arzttermin am " + parseKey(S.settings.neckUntil).toLocaleDateString("de-DE") : ""}: nur Beine, keine Hanteln, keine Planks. Werden die Schmerzen schlimmer oder strahlen in den Arm aus, nicht bis dahin warten.</div>`) : ""}
    ${inj ? `<div class="banner bad">🛌 Heute Ruhetag: kein Krafttraining, nur locker gehen.</div>` : ""}
    <div class="card"><div class="row between"><div><div class="mut small">Diese Woche</div><div class="big" style="font-size:34px">${wc}<span class="mut" style="font-size:18px"> / 3</span></div></div>
      <div style="text-align:right" class="mut small">Ziel: 3 Trainings pro Woche<br>fehlendes Training: −15 XP</div></div>${bar(wc, 3, "var(--r2)")}</div>
    <div class="card">
      <div class="mut small">${today.length ? "Heute schon trainiert ✓" : "Heute dran"}</div>
      <div style="font-size:22px;font-weight:700;margin:2px 0">${PLANS[np].n}</div>
      <div class="mut small" style="margin-bottom:12px">${PLANS[np].d} · ${PLANS[np].ex.map(id => EX[id].n).join(", ")}</div>
      <button class="btn full" data-start="${np}" style="padding:15px">▶︎ ${PLANS[np].n} starten</button>
    </div>
    <div class="grid2">
      <button class="btn sec stack" data-start="${S.settings.neckSafe ? "NM" : "M"}">⚡ Mini-Workout<br><span class="small mut">10 Min., für Faul-Tage</span></button>
      ${S.settings.neckSafe ? `<button class="btn sec stack" id="walkBtn">🚶 Laufband<br><span class="small mut">30 Min. gehen zählt auch</span></button>`
        : `<button class="btn sec stack" data-start="${np === "A" ? "B" : "A"}">🔁 ${np === "A" ? "Lieber B" : "Lieber A"}<br><span class="small mut">anderen Plan nehmen</span></button>`}
    </div>
    <div class="card" style="margin-top:12px">
      <div class="row between"><div>🦴 Schonmodus (Nacken/Rücken)<div class="mut small">Nur Beine und Gehen</div></div><button class="btn ${S.settings.neckSafe ? "" : "sec"}" id="neckT">${S.settings.neckSafe ? "An" : "Aus"}</button></div>
      <div class="row between" style="margin-top:10px"><div>🛌 Heute Ruhetag<div class="mut small">z. B. Spritze, krank, Muskelkater</div></div><button class="btn ${inj ? "" : "sec"}" id="injT">${inj ? "Ja" : "Nein"}</button></div>
      <div class="row between" style="margin-top:10px"><div>⏸️ Trainingspause<div class="mut small">Verletzung, Krankheit, Urlaub: keine Minus-XP</div></div><button class="btn sec" id="pauseT">Einlegen</button></div>
      <div class="row between" style="margin-top:10px"><div>⏱ Satzpause</div><div class="seg" id="restSeg" style="margin:0">${[60,75,90,120].map(v => `<button data-r="${v}" class="${(S.settings.rest||75)===v?"on":""}">${v}s</button>`).join("")}</div></div>
    </div>
    <h3>Letzte Trainings</h3>
    <div class="card">${hist || `<div class="empty">Noch kein Training. Das erste bringt +50 XP und einen Erfolg.</div>`}</div>`;
  document.querySelectorAll("[data-start]").forEach(b => b.onclick = () => startSession(b.dataset.start));
  const wb = $("#walkBtn"); if (wb) wb.onclick = () => { if (confirm("30 Minuten auf dem Laufband gegangen? Das zählt als Training.")){ S.workouts.push({ id:uid(), date:dayKey(), type:"W", sets:{}, min:30 }); toast("🚶 Laufband als Training gespeichert"); commit(); } };
  $("#neckT").onclick = () => { S.settings.neckSafe = !S.settings.neckSafe; save(); render(); };
  $("#pauseT").onclick = () => {
    const def = addDays(dayKey(), 14);
    openSheet(`<h2>⏸️ Trainingspause</h2>
      <div class="mut">Bis wann? In der Zeit zeigt die App kein Training an und zieht keine XP für fehlende Trainings ab. Essen und Wasser laufen normal weiter.</div>
      <label>Training geht wieder los am</label><input id="pDate" type="date" value="${def}" min="${addDays(dayKey(), 1)}">
      <div class="seg" style="margin-top:10px">${[7,14,28].map(n => `<button data-pd="${n}">${n} Tage</button>`).join("")}</div>
      <button class="btn full" id="pOk" style="margin-top:14px">Pause starten</button>`);
    document.querySelectorAll("[data-pd]").forEach(x => x.onclick = () => { $("#pDate").value = addDays(dayKey(), +x.dataset.pd); });
    $("#pOk").onclick = () => { const v = $("#pDate").value; if (!v || v <= dayKey()) return toast("Bitte ein Datum in der Zukunft wählen");
      S.settings.trainPause = v; save(); closeSheet(); toast("⏸️ Pause bis " + parseKey(v).toLocaleDateString("de-DE")); render(); };
  };
  $("#injT").onclick = () => { const k = dayKey(); if (S.inj[k]) delete S.inj[k]; else S.inj[k] = true; save(); render(); };
  document.querySelectorAll("#restSeg button").forEach(b => b.onclick = () => { S.settings.rest = +b.dataset.r; save(); render(); });
  document.querySelectorAll("[data-dwo]").forEach(b => b.onclick = () => { if (confirm("Training löschen?")){ S.workouts = S.workouts.filter(w => w.id !== b.dataset.dwo); commit(); } });
}
function vSession(){
  const ss = S.sess, pl = PLANS[ss.type];
  const total = Object.values(ss.data).reduce((a, x) => a + x.length, 0), done = Object.values(ss.data).reduce((a, x) => a + x.filter(y => y.done).length, 0);
  $("#view").innerHTML = `
    <div class="row between"><h2 style="margin-bottom:4px">${pl.n}</h2><div class="mut small">${Math.round((Date.now()-ss.start)/60000)} Min.</div></div>
    <div class="mut small" style="margin:0 2px 8px">${done} von ${total} Sätzen</div>${bar(done, total, "var(--r2)")}
    <div style="height:12px"></div>
    ${pl.ex.map(id => { const e = EX[id], h = upHint(id), l = lastSets(id);
      return `<div class="card">
        <img class="exImg" src="img/ex-${sexOf()}-${id}.webp" alt="" loading="lazy">
        <div class="row between"><div style="font-weight:700;font-size:18px">${e.n}</div><button class="infoBtn" data-tip="${id}">i</button></div>
        <div class="mut small">${pl.mini ? "3 Runden" : e.s + " Sätze"} · ${e.lo}–${e.hi} ${e.sec ? "Sek." : "Wdh."}${e.side ? " pro Seite" : ""}${l ? " · letztes Mal: " + l.map(x => (e.w ? String(x.w).replace(".", ",") + "×" : "") + x.r).join(", ") : ""}</div>
        ${h ? `<div class="hint">${h}</div>` : ""}
        <div class="tip hidden" id="tip_${id}">${esc(e.tip)}</div>
        <div class="sets">${ss.data[id].map((x, i) => `<div class="setrow ${x.done ? "done" : ""}">
          <span class="sn">${i+1}</span>
          ${e.w ? `<input type="number" inputmode="decimal" data-w="${id}:${i}" value="${esc(x.w)}" placeholder="kg"><span class="u">kg</span>` : `<span class="u" style="flex:1">Körpergewicht</span>`}
          <input type="number" inputmode="numeric" data-r="${id}:${i}" value="${esc(x.r)}"><span class="u">${e.sec ? "Sek." : "Wdh."}</span>
          <button class="ck" data-ck="${id}:${i}">${x.done ? "✓" : ""}</button></div>`).join("")}</div>
      </div>`; }).join("")}
    <button class="btn full" id="finish" style="padding:16px;font-size:17px">✅ Training beenden</button>
    <button class="btn sec full" id="abort" style="margin-top:8px">Abbrechen</button>`;
  const upd = (sel, key) => document.querySelectorAll(sel).forEach(inp => inp.oninput = () => { const [id, i] = inp.dataset[key].split(":"); ss.data[id][+i][key] = inp.value; save(); });
  upd("[data-w]", "w"); upd("[data-r]", "r");
  document.querySelectorAll("[data-ck]").forEach(b => b.onclick = () => {
    const [id, i] = b.dataset.ck.split(":"), x = ss.data[id][+i]; x.done = !x.done;
    if (x.done && EX[id].w && x.w !== "") for (let j = +i + 1; j < ss.data[id].length; j++) if (!ss.data[id][j].done && !ss.data[id][j].w) ss.data[id][j].w = x.w;
    save(); if (x.done) startRest(S.settings.rest || 75); const y = window.scrollY; render(); window.scrollTo(0, y);
  });
  document.querySelectorAll("[data-tip]").forEach(b => b.onclick = () => $("#tip_" + b.dataset.tip).classList.toggle("hidden"));
  $("#finish").onclick = finishSession;
  $("#abort").onclick = () => { if (confirm("Training abbrechen? Die Sätze gehen verloren.")){ S.sess = null; stopRest(); save(); render(); } };
}

// ---------- Küche: Kühlschrank, Rezepte, Einkaufsliste ----------
// Produktname -> Zutat (Reihenfolge wichtig: Spezielles zuerst)
const INGR_RULES = [
  [/kartoffelchips|chips|crunchy|schoko|ritter sport|milka|chocolate|praline|keks|riegel/, null],
  [/gemischt.*hack|hack.*gemischt|schwein.*rind|rind.*schwein/, "gemhack"],
  [/rinderhack|hackfleisch.*rind|rind.*hackfleisch|rind.*hack/, n => /\b5 ?%|mager|fettarm|light/.test(n) ? "rindhack" : "rindhackn"],
  [/hahnchenschenkel|hahnchenkeule|schenkel|keule/, "schenkel"],
  [/hahnchen.*brat?wurst|gefl.*bratwurst|puten.*bratwurst|gefl.*rostbratwurst/, "gefwurst"],
  [/currywurst|bratwurst|rostbratwurst|grillwurst|krakauer/, n => /gefl|puten|hahnchen|chicken/.test(n) ? "gefwurst" : "bratwurst"],
  [/gefl.*wurstchen|gefl.*wiener|puten.*wiener|hahnchen.*wiener|gefl.*frankfurter/, "gefwuerstchen"],
  [/wiener|wurstchen|frankfurter|bockwurst/, "wuerstchen"],
  [/putenbrust|putenschinken|hahnchenbrust.*aufschnitt|kochschinken|hinterschinken|schinken/, "putenschinken"],
  [/hahnchenbrust|hahnchen.*filet|hahnchen.*geschnetzel|chicken breast|hahnchen.*innenfilet|hahnchen/, "haehnchen"],
  [/mozzarella/, n => /light|leicht|fettarm|minus/.test(n) ? "mozza" : "mozzan"],
  [/frischkase|philadelphia|frischcreme/, n => /light|leicht|fettarm|balance|0,?2|halbfett/.test(n) ? "frischkaese" : "frischkaesen"],
  [/skyr/, "skyr"],
  [/kokosmilch|coconut milk/, n => /light|leicht|fettarm/.test(n) ? "kokos" : "kokosn"],
  [/buttermilch|milchschoko|milchreis|milchbrot/, null],
  [/milch/, n => /1[,.]5|fettarm/.test(n) ? "milch" : "milchn"],
  [/joghurt|yogurt/, "joghurt"],
  [/gouda|edamer|emmentaler|cheddar|butterkase|tilsiter|leerdammer|maasdamer|scheiblette|reibekase|kase|cheese/, n => /light|leicht|fettarm|16 ?%|minus|balance|30 ?%/.test(n) ? "kaeselight" : "kaese"],
  [/butter|margarine|rama|halbfett/, "butter"],
  [/\beier\b|\beier |freiland.*eier|bodenhaltung|\bei\b/, "eier"],
  [/wrap|tortilla/, "wraps"], [/fladenbrot|pide/, "fladenbrot"], [/burger.*(brot|bun)|brioche.*bun|\bbuns?\b/, "burgerbr"], [/toast/, "toast"],
  [/haferflocken|oats|porridge/, "haferflocken"],
  [/passiert|passata/, "passiert"], [/tomatenmark/, "tomatenmark"], [/tomatensauce|tomatensosse|pastasauce|pasta sauce|sugo|arrabbiata|napoletana|bolognese.*sauce/, "tomatensosse"],
  [/kidney|chili ?bohnen/, "bohnen"], [/(^|[ -])(gold|gemuse|zucker)?mais\b/, "mais"],
  [/paniermehl|semmelbrosel|cornflakes|panko/, "paniermehl"], [/soja.*so[sß]e|sojasauce|soy sauce|\bsoja\b/, "sojasosse"],
  [/ketchup/, "ketchup"], [/gewurzgurk|cornichon|gurken.*glas|essiggurk/, "gewuerzgurken"], [/popcorn/, "popcorn"],
  [/whey|protein.*pulver|eiwei.*pulver/, "whey"],
  [/basmati|jasmin.*reis|langkorn|\breis\b|parboiled/, "reis"],
  [/nudeln|penne|spaghetti|fusilli|farfalle|makkaroni|maccheroni|rigatoni|tagliatelle|pasta/, "nudeln"],
  [/beeren|himbeer|heidelbeer|erdbeer|blaubeer/, "beeren"], [/banane/, "banane"],
  [/kartoffel/, "kartoffeln"], [/paprika/, "paprika"], [/zwiebel/, "zwiebel"], [/knoblauch/, "knoblauch"],
  [/tomate/, "tomaten"], [/gurke/, "gurke"], [/eisberg|salat/, "salat"], [/karotte|mohre/, "karotten"]
];
function guessIngr(name){
  const n = norm(String(name||"")).replace(/ß/g, "ss");
  for (const [re, t] of INGR_RULES) if (re.test(n)) return typeof t === "function" ? t(n) : t;
  return null;
}
async function fridgeScan(code){
  code = String(code).trim(); S.barIngr = S.barIngr || {};
  const done = (id, label) => {
    S.fridge[id] = true; S.barIngr[code] = id;
    const pr = S.myFoods["b"+code];
    if (pr && pr.kcal100 != null){ S.fridgeProd = S.fridgeProd || {}; S.fridgeProd[id] = { name:pr.name, kcal100:pr.kcal100, p100:pr.p100, code }; }
    save(); fridgeEdit = false; render();
    openSheet(`<h2>🧊 Im Kühlschrank</h2>
      <div style="font-weight:700;font-size:18px">${esc(pr ? pr.name : (label || "Produkt"))}</div>
      <div class="mut">→ ${esc(P30_INGR[id][0])}</div>
      ${pr ? `<div class="card" style="margin-top:12px"><div class="big">${fmt(pr.kcal100)}</div><div class="mut">kcal pro 100 g · ${r1(pr.p100)} g Eiweiß · echte Werte aus Open Food Facts</div></div>
        <div class="mut small">Rezepte mit dieser Zutat rechnen jetzt mit diesen Werten.</div>` : `<div class="mut small" style="margin-top:10px">Keine Nährwerte gefunden. Für Rezepte wird ein Durchschnittswert genommen.</div>`}
      <div class="row" style="margin-top:12px">${pr ? `<button class="btn sec" id="fsEat" style="flex:1">Jetzt essen</button>` : ""}<button class="btn" id="fsMore" style="flex:1">📷 Nächstes scannen</button></div>`);
    const fe = $("#fsEat"); if (fe) fe.onclick = () => addSheet(pr);
    $("#fsMore").onclick = () => scanSheet(fridgeScan, "In den Kühlschrank scannen");
  };
  if (S.barIngr[code]) return done(S.barIngr[code]);
  openSheet(`<h2>Suche ${esc(code)} …</h2><div class="empty">Frage Open Food Facts</div>`);
  let name = S.myFoods["b"+code] ? S.myFoods["b"+code].name : "", cats = "";
  if (!name) try {
    const r = await fetch(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json?fields=product_name,product_name_de,brands,categories,nutriments,serving_quantity,product_quantity`);
    const j = await r.json();
    if (j && j.status === 1 && j.product){ cats = j.product.categories || ""; const it = fromOFF(j.product, code); if (it){ S.myFoods["b"+code] = it; name = it.name; save(); } else name = j.product.product_name || ""; }
  } catch(e){}
  const id = guessIngr(name) || guessIngr(cats);
  if (id) return done(id, name);
  // Nicht erkannt: einmal fragen, dann merken
  openSheet(`<h2>Was ist das?</h2><div class="mut">${name ? esc(name) : "Produkt " + esc(code) + " nicht gefunden"}</div>
    <div class="mut small" style="margin:6px 0 10px">Tipp an, was es ist. Die App merkt sich diesen Barcode.</div>
    ${P30_SECTIONS.map(sec => { const ids = Object.keys(P30_INGR).filter(k => P30_INGR[k][1] === sec); return ids.length ? `<div class="mut small" style="margin:10px 2px 6px">${sec}</div><div class="extras">${ids.map(k => `<button data-pick="${k}">${esc(P30_INGR[k][0])}</button>`).join("")}</div>` : ""; }).join("")}
    <div class="mut small" style="margin-top:12px">Nichts davon? Dann ist es keine Rezept-Zutat und muss nicht in den Kühlschrank.</div>`);
  document.querySelectorAll("[data-pick]").forEach(b => b.onclick = () => done(b.dataset.pick, name));
}
let fromFridge = false, fridgeEdit = null;
const ingrName = g => g.split("|").map(id => (P30_INGR[id] || [id])[0]).join(" oder ");
const have = id => !!S.fridge[id];
const offerFor = id => S.offers[id];
function missingFor(name){
  const need = P30_NEEDS[name]; if (!need) return [];
  return need.filter(g => !g.split("|").some(have));
}
function dishItem(name){ const d = P30_DISHES.find(x => x[0] === name); return d ? { name:d[0], dish:true, kcal:d[1], p:d[2], cat:d[3], src:d[4] } : null; }
function addMissingToShop(name){
  let n = 0;
  for (const g of missingFor(name)){ const id = g.split("|")[0];
    if (!S.shop.some(x => x.ingr === id && !x.done)){ S.shop.push({ id:uid(), ingr:id, name:P30_INGR[id][0], sec:P30_INGR[id][1], done:false }); n++; } }
  save(); return n;
}
function vFridge(){
  const names = Object.keys(P30_NEEDS);
  const list = names.map(n => { const miss = missingFor(n), it = dishItem(n);
      const offers = P30_NEEDS[n].flatMap(g => g.split("|")).filter(id => offerFor(id));
      return { n, miss, it, offers }; })
    .filter(x => x.it)
    .sort((a, b) => a.miss.length - b.miss.length || b.offers.length - a.offers.length || a.it.kcal - b.it.kcal);
  const nHave = Object.keys(S.fridge).length;
  const edit = fridgeEdit === null ? nHave === 0 : fridgeEdit;
  const secs = P30_SECTIONS.map(sec => { const ids = Object.keys(P30_INGR).filter(id => P30_INGR[id][1] === sec); if (!ids.length) return "";
    return `<div class="mut small" style="margin:12px 2px 6px">${sec}</div><div class="extras">${ids.map(id =>
      `<button data-fr="${id}" class="${have(id) ? "on2" : ""}">${have(id) ? "✓ " : ""}${esc(P30_INGR[id][0])}${offerFor(id) ? " 🏷️" : ""}</button>`).join("")}</div>`; }).join("");
  const row = x => `<div class="list-item" data-rec="${esc(x.n)}">
      <div class="nm"><div>${esc(x.n)}</div>
      <div class="mut small">${fmt(x.it.kcal)} kcal · ${r0(x.it.p)} g Eiweiß${x.offers.length ? " · 🏷️ " + x.offers.map(id => esc(P30_INGR[id][0])).join(", ") + " im Angebot" : ""}</div>
      <div class="small" style="margin-top:3px;color:${x.miss.length ? "var(--warn)" : "var(--r2)"}">${x.miss.length ? "Fehlt: " + x.miss.map(g => esc(ingrName(g))).join(", ") : "✅ Alles da"}</div></div></div>`;
  const ready = list.filter(x => !x.miss.length), almost = list.filter(x => x.miss.length === 1), rest = list.filter(x => x.miss.length > 1);
  $("#view").innerHTML = `
    ${essenSeg()}
    <h2>Was koche ich?</h2>
    <div class="card">
      <div class="row between"><div><div class="lbl" style="font-weight:700">${ic("kitchen", 24)} Kühlschrank & Vorrat</div><div class="mut small">${nHave} Sachen ausgewählt · Gewürze, Salz und Öl setze ich voraus</div></div>
        <button class="btn sec" id="frEdit">${edit ? "Fertig" : "Bearbeiten"}</button></div>
      <button class="btn blue full" id="frScan" style="margin-top:12px">📷 Produkt scannen → in den Kühlschrank</button>
      ${edit ? secs + `<div class="row" style="margin-top:14px"><button class="btn sec" id="frClear" style="flex:1">Alles abwählen</button></div>` : ""}
    </div>
    ${nHave ? "" : `<div class="card">${emptyImg("fridge", "Hak an, was du da hast. Dann zeigt die App, was du sofort kochen kannst.")}</div>`}
    ${ready.length ? `<h3>✅ Kannst du sofort kochen</h3>${ready.map(row).join("")}` : ""}
    ${almost.length ? `<h3>Fehlt nur 1 Zutat</h3>${almost.map(row).join("")}` : ""}
    ${rest.length ? `<h3>Weitere Rezepte</h3>${rest.map(row).join("")}` : ""}`;
  bindEssenSeg();
  $("#frEdit").onclick = () => { fridgeEdit = !edit; render(); };
  $("#frScan").onclick = () => scanSheet(fridgeScan, "In den Kühlschrank scannen");
  const fc = $("#frClear"); if (fc) fc.onclick = () => { if (confirm("Kühlschrank leeren?")){ S.fridge = {}; save(); render(); } };
  document.querySelectorAll("[data-fr]").forEach(b => b.onclick = () => { fridgeEdit = true; const id = b.dataset.fr; if (S.fridge[id]) delete S.fridge[id]; else S.fridge[id] = true; save(); const y = window.scrollY; render(); window.scrollTo(0, y); });
  document.querySelectorAll("[data-rec]").forEach(el => el.onclick = () => { fromFridge = true; recipeSheet(dishItem(el.dataset.rec)); });
}
const MARKTGURU = q => "https://www.marktguru.de/search/" + encodeURIComponent(q);
function offerSheet(id, name){
  const o = S.offers[id] || {};
  openSheet(`<h2>🏷️ Angebot: ${esc(name)}</h2>
    <div class="grid2"><div><label>Laden</label><input id="ofStore" value="${esc(o.store||"")}" placeholder="Lidl"></div>
    <div><label>Preis</label><input id="ofPrice" value="${esc(o.price||"")}" placeholder="4,99 €"></div></div>
    <label>Gültig bis</label><input id="ofUntil" type="date" value="${esc(o.until||"")}">
    <a class="btn sec full" style="margin-top:12px;text-decoration:none" href="${MARKTGURU(name)}" target="_blank" rel="noopener">🔎 Aktuelle Angebote bei Marktguru suchen</a>
    <div class="row" style="margin-top:12px">${S.offers[id] ? `<button class="btn bad" id="ofDel" style="flex:1">Entfernen</button>` : ""}<button class="btn" id="ofOk" style="flex:2">Speichern</button></div>`);
  $("#ofOk").onclick = () => { S.offers[id] = { store:$("#ofStore").value.trim(), price:$("#ofPrice").value.trim(), until:$("#ofUntil").value }; save(); closeSheet(); render(); };
  const d = $("#ofDel"); if (d) d.onclick = () => { delete S.offers[id]; save(); closeSheet(); render(); };
}
function vShop(){
  // abgelaufene Angebote entfernen
  for (const [id, o] of Object.entries(S.offers)) if (o.until && o.until < calKey()) delete S.offers[id];
  const open = S.shop.filter(x => !x.done), done = S.shop.filter(x => x.done);
  const secs = P30_SECTIONS.concat(["Sonstiges"]).filter((v, i, a) => a.indexOf(v) === i);
  const offerTxt = x => { const o = S.offers[x.ingr || ("n:" + x.name)]; return o ? ` <span class="offer">🏷️ ${esc([o.store, o.price].filter(Boolean).join(" "))}</span>` : ""; };
  const row = x => `<div class="shoprow ${x.done ? "done" : ""}">
      <button class="ck" data-sck="${x.id}">${x.done ? "✓" : ""}</button>
      <div class="nm">${esc(x.name)}${offerTxt(x)}</div>
      <button class="sbtn" data-sof="${x.id}" title="Angebot">🏷️</button>
      <a class="sbtn" href="${MARKTGURU(x.name)}" target="_blank" rel="noopener" title="Angebote suchen">🔎</a>
      <button class="sbtn" data-sdel="${x.id}">✕</button></div>`;
  $("#view").innerHTML = `
    ${essenSeg()}
    <h2>Einkaufsliste</h2>
    <div class="row" style="gap:8px"><input id="shopIn" placeholder="Hinzufügen, z. B. Skyr" autocomplete="off"><button class="btn" id="shopAdd" style="flex:none">+</button></div>
    <div id="shopSug" class="extras" style="margin-top:8px"></div>
    ${open.length ? secs.map(sec => { const xs = open.filter(x => (x.sec || "Sonstiges") === sec); return xs.length ? `<h3>${sec}</h3><div class="card" style="padding:6px 10px">${xs.map(row).join("")}</div>` : ""; }).join("")
      : emptyImg("shop", "Liste ist leer. Unter „Was koche ich?“ kannst du fehlende Zutaten eines Rezepts mit einem Tipp hinzufügen.")}
    ${done.length ? `<h3>Im Wagen (${done.length})</h3><div class="card" style="padding:6px 10px">${done.map(row).join("")}</div>
      <button class="btn full" id="shopDone" style="margin-top:4px">✅ Eingekauft: in den Kühlschrank & von der Liste</button>` : ""}`;
  bindEssenSeg();
  const inp = $("#shopIn"), sug = $("#shopSug");
  const addItem = (name, id) => { name = (name||"").trim(); if (!name) return;
    if (!id){ const f = Object.entries(P30_INGR).find(([k, v]) => norm(v[0]) === norm(name)); if (f) id = f[0]; }
    S.shop.push({ id:uid(), ingr:id || null, name: id ? P30_INGR[id][0] : name, sec: id ? P30_INGR[id][1] : "Sonstiges", done:false }); save(); render(); setTimeout(() => { const i = $("#shopIn"); if (i) i.focus(); }, 30); };
  inp.oninput = () => { const q = norm(inp.value.trim()); if (q.length < 2){ sug.innerHTML = ""; return; }
    const m = Object.entries(P30_INGR).filter(([k, v]) => norm(v[0]).includes(q)).slice(0, 6);
    sug.innerHTML = m.map(([k, v]) => `<button data-sug="${k}">${esc(v[0])}</button>`).join("");
    sug.querySelectorAll("[data-sug]").forEach(b => b.onclick = () => addItem(null, b.dataset.sug)); };
  inp.onkeydown = e => { if (e.key === "Enter") addItem(inp.value); };
  $("#shopAdd").onclick = () => addItem(inp.value);
  document.querySelectorAll("[data-sck]").forEach(b => b.onclick = () => { const x = S.shop.find(y => y.id === b.dataset.sck); x.done = !x.done; if (x.ingr) S.fridge[x.ingr] = x.done; save(); const y = window.scrollY; render(); window.scrollTo(0, y); });
  document.querySelectorAll("[data-sdel]").forEach(b => b.onclick = () => { S.shop = S.shop.filter(y => y.id !== b.dataset.sdel); save(); render(); });
  document.querySelectorAll("[data-sof]").forEach(b => b.onclick = () => { const x = S.shop.find(y => y.id === b.dataset.sof); offerSheet(x.ingr || ("n:" + x.name), x.name); });
  const sd = $("#shopDone"); if (sd) sd.onclick = () => { for (const x of S.shop) if (x.done && x.ingr) S.fridge[x.ingr] = true; S.shop = S.shop.filter(x => !x.done); toast("🧊 Im Kühlschrank eingeräumt"); save(); render(); };
}

// ---------- Start ----------
(function urlParams(){
  const p = new URLSearchParams(location.search); let msg = "";
  if (p.has("steps")){ const v = parseInt(p.get("steps"), 10); if (v >= 0){ day(dayKey()).st = v; msg = "🚶 " + fmt(v) + " Schritte übernommen"; } }
  if (p.has("water")){ const v = parseInt(p.get("water"), 10); if (v > 0){ addWater(v); msg = "💧 +" + v + " ml"; } }
  if (msg){ save(); history.replaceState(null, "", location.pathname); setTimeout(() => toast(msg), 400); }
})();
// "Küche zu" eingehalten: gestern nach Schließzeit nichts gegessen
(function closedCheck(){
  const y = addDays(dayKey(), -1); if (S.stats.closedChecked === y) return;
  const d = S.days[y]; const c = hmToMin(S.settings.close);
  if (d && d.e.length && !d.e.some(e => { const [h,m] = (e.t||"12:00").split(":").map(Number); const mm = h*60+m; return c < DAY_SHIFT_H*60 ? (mm >= c && mm < DAY_SHIFT_H*60) : (mm >= c || mm < DAY_SHIFT_H*60); }))
    S.stats.closedDays = (S.stats.closedDays||0) + 1;
  S.stats.closedChecked = y; save();
})();
if (!S.stats.penaltyFrom){ S.stats.penaltyFrom = addDays(dayKey(), 7); save(); }
if (!S.stats.phase0Set){ S.stats.phase0Set = true; save(); }
(function applyKcalPlan(){
  const plan = S.settings.kcalPlan || [], today = dayKey(); let msg = "";
  S.settings.kcalPlan = plan.filter(p => { if (p.from <= today){ S.settings.kcal = p.kcal; msg = "🎯 Neue Phase: ab heute " + fmt(p.kcal) + " kcal (Mo–Sa)"; return false; } return true; });
  if (msg){ save(); setTimeout(() => toast(msg, "lvlup"), 600); }
})();
const h0 = header(); if (!S.xpSeen){ S.xpSeen = h0.xp; S.lvlSeen = h0.L; save(); }
if (!S.stats.welcomeOk && Object.keys(S.days).length) { S.stats.welcomeOk = true; save(); }
if (!S.stats.welcomeOk) setTimeout(() => {
  openSheet(`<div style="text-align:center">${peaky("wave", 150)}</div>
    <h2 style="text-align:center">Willkommen bei Peak30</h2>
    <div style="margin:6px 0 12px">Kalorien, Eiweiß, Wasser und Training an einem Ort: mit Scanner, Rezepten und XP. Kostenlos, ohne Konto, ohne Werbung.</div>
    <div class="card small">🔒 <b>Deine Daten bleiben auf deinem Handy.</b> Es gibt kein Konto und keinen Server. Nur beim Scannen und Suchen fragt die App die freie Datenbank Open Food Facts.</div>
    <div class="card small">🩺 <b>Kein ärztlicher Rat.</b> Peak30 rechnet mit Richtwerten. Bei Vorerkrankungen, Schwangerschaft oder Essstörungen sprich bitte vorher mit deiner Ärztin oder deinem Arzt.</div>
    <label class="row" style="gap:10px;align-items:center;margin-top:10px"><input type="checkbox" id="w18" style="width:22px;height:22px"> <span>Ich bin mindestens 18 Jahre alt und habe den <a href="https://voltrungames.github.io/peak30/datenschutz.html" target="_blank" rel="noopener">Datenschutz</a> gelesen.</span></label>
    <button class="btn full" id="wOk" style="margin-top:14px">Los geht's</button>`);
  $("#sheetX").style.display = "none";
  $("#wOk").onclick = () => { if (!$("#w18").checked) return toast("Bitte bestätigen");
    S.stats.welcomeOk = true; save(); closeSheet();
    if (!S.profile && !S.profileSkipped) setTimeout(() => profileWizard(true), 250); };
}, 300);
else if (!S.profile && !S.profileSkipped && !Object.keys(S.days).length && !Object.keys(S.weights).length) setTimeout(() => profileWizard(true), 300);
render();
setInterval(() => { if (tab === "heute" && $("#sheet").classList.contains("hidden")) render(); }, 60000);
if (NATIVE){ syncSteps(false); if (!S.rem.init){ S.rem.init = true; S.rem.on = true; if (S.rem.water === "11:00,14:00,17:00,20:00") S.rem.water = D0.rem.water; save(); } scheduleReminders(S.rem.on); }
else if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
})();

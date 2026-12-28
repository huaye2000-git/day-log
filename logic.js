// Data rules and calculations. No screen code, so a native app can reuse the same format.

export const FORMAT = "day-log";
export const VERSION = 4;
export const DETAIL_DAYS = 14;

const YES_NO = [[false, "No"], [true, "Yes"]];
const AMOUNT = [["none", "None"], ["some", "Some"], ["lot", "A lot"]];
const LEVEL = [["none", "None"], ["mild", "Mild"], ["moderate", "Moderate"], ["severe", "Severe"]];

export const CHOICES = {
  energy: [[1, "Almost none"], [2, "Low"], [3, "Some"], [4, "Good"], [5, "Lots"]],
  tooMuch: [["no", "No"], ["bit", "A bit"], ["yes", "Yes"]],
  upright: [["0-1", "0–1"], ["2-3", "2–3"], ["4-5", "4–5"], ["6-7", "6–7"], ["8+", "8+"]],
  headache: [["no", "No"], ["waking", "On waking"], ["later", "Later"]],
  painMed: YES_NO,
  wake: [["worn", "Worn out"], ["tired", "Still tired"], ["ok", "OK"], ["rested", "Rested"]],
  sick: [[true, "Sick today"]],
  period: [[true, "Period today"]],
  school: [["none", "No school"], ["full", "Full day"], ["part", "Part day"], ["missed", "Missed"]],
  // No longer asked ("wake" replaced it), but older answers still show in the doctor summary.
  refreshed: [["no", "No"], ["bit", "A bit"], ["yes", "Yes"]],
  dozed: YES_NO,
  drained: AMOUNT,
  headSeverity: LEVEL.slice(1),
  headNight: YES_NO,
  headPosition: [["same", "No change"], ["standing", "Worse standing"], ["lying", "Worse lying down"]],
  brainfog: LEVEL,
  dizzy: LEVEL,
  betterLying: [["no", "No"], ["bit", "A bit"], ["yes", "Yes"]],
};

export const DRAIN = [["none", "None"], ["little", "A little"], ["lot", "A lot"], ["wiped", "Wiped out"]];
export const STARTER_ACTIVITIES = ["School", "Homework", "Shower", "Friends", "Outing", "Light exercise", "Loud or bright place"].map((name, i) => ({ id: `s${i + 1}`, name }));
const MAX_MINS = 16 * 60, MAX_ACTIVITIES = 40;
export const HELPED = [["no", "No"], ["bit", "A bit"], ["yes", "Yes"]];
export const SETS = { sleep: "Sleep", headache: "Headache", symptoms: "Symptoms" };
export const LOOKS = { pink: "Pink blossom", night: "Quiet sky", journal: "Warm journal", dusk: "Soft dusk" };
// Drawings can be used with any look; they take on that look's colors, and so does her own photo.
export const BACKGROUNDS = { match: "Match my look", pink: "Blossoms", night: "Night sky", journal: "Leaves", dusk: "Hills", none: "Plain", photo: "My photo" };
export const BG_STRENGTHS = { soft: "Soft", clear: "Clearer" };
export const SHADES = { light: "Light", dark: "Dark", auto: "Same as phone" };
export const TEXT_SIZES = { xs: "Extra small", small: "Small", medium: "Medium", large: "Large" };

const HOURS = ["sleep", "naps", "rest"];
const TIMES = ["inBed", "asleep", "awake", "gotUp"];
const TEXTS = { note: 1000, parentNote: 1000 };
const HEADACHE_ONLY = ["painMed", "meds", "headSeverity", "headNight", "headPosition"];

// ---------- what she can say about a crash, all optional ----------
export const CRASH_PARTS = [["waking", "On waking"], ["morning", "Morning"], ["afternoon", "Afternoon"], ["evening", "Evening"], ["night", "Night"], ["unsure", "Not sure"]];
// Described by what she could do. "Mild" and "severe" are avoided because doctors use those words for the illness as a whole.
export const CRASH_WORST = [
  [1, "Slowed down", "I could still do a little"], [2, "Mostly resting", "Only small things"],
  [3, "Mostly in bed", "Up only when I had to"], [4, "Needed help", "With basics like eating, drinking or getting to the bathroom"],
];
export const CRASH_LASTED = [["hours", "A few hours"], ["half", "About half the day"], ["most", "Most of the day"], ["all", "All day"]];
export const CRASH_AROUND = [
  ["rest", "Resting or asleep"], ["home", "At home"], ["school", "At school"], ["out", "Out somewhere"], ["people", "With people"], ["active", "Being active"],
  ["study", "Schoolwork or screens"], ["loud", "Loud or bright place"], ["stress", "Stressful day"], ["sick", "Feeling sick"], ["unsure", "Not sure"],
];

export const STARTER_PLAN = [
  "Cancel what isn't essential. Someone else can send the messages.",
  "Dark, quiet, cool room. Less light, noise and screen.",
  "Drinks and food that feel OK. Usual medicines only.",
  "Nothing new to try today. Rest counts.",
].join("\n");

export function emptyData() {
  return {
    format: FORMAT, version: VERSION, days: {},
    activities: STARTER_ACTIVITIES, plan: { steps: STARTER_PLAN, signs: "" }, detail: null,
    settings: { look: "pink", shade: "light", text: "medium", bg: "match", bgStrength: "soft", bgPosition: 50, period: false, welcomed: false, lastBackup: null },
  };
}

// ---------- dates (plain local calendar days as YYYY-MM-DD) ----------
export function toISO(d) {
  const p = n => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function isISO(s) {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  return y >= 2000 && t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}

const dayNumber = iso => Date.parse(iso + "T00:00:00Z") / 86400000;
export const addDays = (iso, n) => new Date((dayNumber(iso) + n) * 86400000).toISOString().slice(0, 10);
export const daysBetween = (a, b) => dayNumber(b) - dayNumber(a);
export const datesFrom = (start, end) => Array.from({ length: Math.max(0, daysBetween(start, end) + 1) }, (_, i) => addDays(start, i));
export const dateRange = (end, count) => datesFrom(addDays(end, 1 - count), end);

export function formatDate(iso, options = { month: "short", day: "numeric" }) {
  return new Date(iso + "T00:00:00Z").toLocaleDateString("en-US", { ...options, timeZone: "UTC" });
}

export const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
export const labelOf = (list, value) => list.find(o => o[0] === value)?.[1] ?? "";
export const choiceText = (field, value) => labelOf(CHOICES[field], value);
export const wakeText = v => (v === "ok" ? "OK" : choiceText("wake", v).toLowerCase());

// ---------- day entries ----------
const cleanText = (v, max) => (typeof v === "string" && v.trim() ? v.slice(0, max) : undefined);
const isTime = v => typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);

function cleanMed(m) {
  if (!m || typeof m !== "object") return null;
  const out = {};
  const name = cleanText(m.name, 80), dose = cleanText(m.dose, 40);
  if (name) out.name = name;
  if (dose) out.dose = dose;
  if (isTime(m.time)) out.time = m.time;
  if (HELPED.some(o => o[0] === m.helped)) out.helped = m.helped;
  return Object.keys(out).length ? out : null;
}

// Used for both her list and a day's entries: named, no repeats.
function cleanActivities(raw) {
  const out = [];
  for (const a of Array.isArray(raw) ? raw : []) {
    const name = cleanText(a?.name, 40)?.trim();
    if (name && typeof a.id === "string" && a.id && a.id.length <= 60 && !out.some(x => x.id === a.id) && out.length < MAX_ACTIVITIES) out.push({ id: a.id, name });
  }
  return out;
}

export function cleanDay(raw) {
  const out = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [k, options] of Object.entries(CHOICES)) if (options.some(o => o[0] === raw[k])) out[k] = raw[k];
  for (const k of HOURS) if (typeof raw[k] === "number" && raw[k] >= 0 && raw[k] <= 24 && raw[k] * 2 % 1 === 0) out[k] = raw[k];
  for (const k of TIMES) if (isTime(raw[k])) out[k] = raw[k];
  for (const [k, max] of Object.entries(TEXTS)) { const t = cleanText(raw[k], max); if (t) out[k] = t; }
  const acts = cleanActivities(raw.acts).map(a => {
    const src = raw.acts.find(x => x?.id === a.id), act = { ...a };
    if (Number.isInteger(src.mins) && src.mins > 0 && src.mins <= MAX_MINS && src.mins % 5 === 0) act.mins = src.mins;
    if (DRAIN.some(o => o[0] === src.drain)) act.drain = src.drain;
    return act;
  });
  if (acts.length) out.acts = acts;
  // A crash belongs to a day. An empty record is a complete answer: she was in a crash.
  if (raw.crash && typeof raw.crash === "object") out.crash = crashDetails(raw.crash);
  if (Array.isArray(raw.meds)) {
    const meds = raw.meds.slice(0, 10).map(cleanMed).filter(Boolean);
    if (meds.length) out.meds = meds;
  }
  if (out.headache !== "waking" && out.headache !== "later") HEADACHE_ONLY.forEach(k => delete out[k]);
  if (out.painMed !== true) delete out.meds;
  if (Number.isFinite(raw.updatedAt)) out.updatedAt = raw.updatedAt;
  return out;
}

export const hasContent = day => !!day && Object.keys(day).some(k => k !== "updatedAt");

export function setField(data, iso, field, value, now = Date.now()) {
  const day = cleanDay({ ...data.days[iso], [field]: value, updatedAt: now });
  const days = { ...data.days };
  if (hasContent(day)) days[iso] = day; else delete days[iso];
  return { ...data, days };
}

// ---------- activities ----------
// Each day keeps its own copy of the name, so taking something off her list never erases what she already logged.
export function toggleAct(data, iso, activity, now) {
  const have = data.days[iso]?.acts || [];
  const next = have.some(a => a.id === activity.id) ? have.filter(a => a.id !== activity.id) : [...have, { id: activity.id, name: activity.name }];
  return setField(data, iso, "acts", next, now);
}

export const updateAct = (data, iso, id, change, now) =>
  setField(data, iso, "acts", (data.days[iso]?.acts || []).map(a => (a.id === id ? { ...a, ...change } : a)), now);

// Returns the matching item if she already has one with that name.
export function addActivity(data, name, id) {
  const clean = name.trim().slice(0, 40);
  if (!clean) throw new Error("Type a name first.");
  const same = data.activities.find(a => a.name.toLowerCase() === clean.toLowerCase());
  if (same) return { data, activity: same };
  if (data.activities.length >= MAX_ACTIVITIES) throw new Error("The list is full. Remove something first.");
  const activity = { id, name: clean };
  return { data: { ...data, activities: [...data.activities, activity] }, activity };
}

export function renameActivity(data, id, name) {
  const clean = name.trim().slice(0, 40);
  if (!clean) return data;
  const fix = list => list.map(a => (a.id === id ? { ...a, name: clean } : a));
  const days = Object.fromEntries(Object.entries(data.days).map(([iso, d]) => [iso, d.acts ? { ...d, acts: fix(d.acts) } : d]));
  return { ...data, activities: fix(data.activities), days };
}

export const removeActivity = (data, id) => ({ ...data, activities: data.activities.filter(a => a.id !== id) });

export function moveActivityUp(data, id) {
  const list = [...data.activities], i = list.findIndex(a => a.id === id);
  if (i > 0) [list[i - 1], list[i]] = [list[i], list[i - 1]];
  return { ...data, activities: list };
}

export function minsText(m) {
  const h = Math.floor(m / 60), rest = m % 60;
  return [h ? `${h} h` : "", rest ? `${rest} min` : ""].filter(Boolean).join(" ");
}

// Five-minute steps for short things, quarter hours after that.
export function stepMins(m, up) {
  if (!m) return up ? 15 : undefined;
  const next = up ? m + (m < 30 ? 5 : 15) : m - (m <= 30 ? 5 : 15);
  return next < 5 ? undefined : Math.min(MAX_MINS, next);
}

export const actText = a => `${a.name}${a.mins ? ` ${minsText(a.mins)}` : ""}${a.drain ? ` (drain: ${labelOf(DRAIN, a.drain).toLowerCase()})` : ""}`;

// Where the hours control starts: her last logged night is a better guess than a fixed number.
export function lastSleep(data, iso, fallback = 10) {
  const day = Object.keys(data.days).filter(d => d < iso && data.days[d].sleep !== undefined).sort().pop();
  return day ? data.days[day].sleep : fallback;
}

// ---------- two-week detail ----------
export const startDetail = (data, set, today) => ({ ...data, detail: { set, start: today, end: addDays(today, DETAIL_DAYS - 1) } });
export const stopDetail = data => ({ ...data, detail: null });
export const detailOn = (data, iso) => (data.detail && iso >= data.detail.start && iso <= data.detail.end ? data.detail.set : null);

// ---------- crashes ----------
// She logs a crash day by day, so nothing ever has to be ended. Crash days in a row are read as one crash.
export const crashOn = (data, iso) => data.days[iso]?.crash || null;
export const startsCrash = (data, iso) => !crashOn(data, addDays(iso, -1));
export const setCrash = (data, iso, now) => (crashOn(data, iso) ? data : setField(data, iso, "crash", {}, now));
export const removeCrash = (data, iso, now) => setField(data, iso, "crash", undefined, now);

export function crashes(data) {
  const out = [];
  for (const iso of Object.keys(data.days).filter(d => data.days[d].crash).sort()) {
    const last = out.at(-1);
    if (last && addDays(last.end, 1) === iso) last.end = iso; else out.push({ start: iso, end: iso });
  }
  return out;
}

function crashDetails(raw) {
  const out = {};
  if (CRASH_PARTS.some(o => o[0] === raw.part)) out.part = raw.part;
  if (isTime(raw.time)) out.time = raw.time;
  if (CRASH_WORST.some(o => o[0] === raw.worst)) out.worst = raw.worst;
  if (CRASH_LASTED.some(o => o[0] === raw.lasted)) out.lasted = raw.lasted;
  const around = CRASH_AROUND.map(o => o[0]).filter(k => Array.isArray(raw.around) && raw.around.includes(k));
  if (around.length) out.around = around;
  const other = cleanText(raw.other, 200);
  if (other) out.other = other;
  const note = cleanText(raw.note, 1000);
  if (note) out.note = note;
  return out;
}

// A part of the day and an exact time would only repeat or contradict each other, so the newer answer replaces the older.
export function updateCrash(data, iso, change, now) {
  const c = crashOn(data, iso);
  if (!c) return data;
  return setField(data, iso, "crash", { ...c, ...("time" in change && change.time ? { part: undefined } : {}), ...("part" in change && change.part ? { time: undefined } : {}), ...change }, now);
}

export const hasCrashDetails = c => Object.keys(c).length > 0;

export function clockText(t) {
  const [h, m] = t.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

export const aroundText = c => [...(c.around || []).map(k => labelOf(CRASH_AROUND, k)), c.other?.trim()].filter(Boolean).join(", ");

export function crashFacts(c) {
  const worst = CRASH_WORST.find(o => o[0] === c.worst);
  return [
    c.time ? ["Started", `around ${clockText(c.time)}`] : c.part && ["Started", c.part === "unsure" ? "time not known" : labelOf(CRASH_PARTS, c.part).toLowerCase()],
    worst && ["At its worst", `${worst[1]} (${worst[2].charAt(0).toLowerCase() === "i" ? worst[2] : worst[2].charAt(0).toLowerCase() + worst[2].slice(1)})`],
    c.lasted && ["Lasted", labelOf(CRASH_LASTED, c.lasted).toLowerCase()],
    (c.around || c.other) && ["Going on when it started", aroundText(c)],
    c.note && ["Her note", c.note],
  ].filter(Boolean);
}

export const daysAround = (data, start, before = 3) => datesFrom(addDays(start, -before), start).map(date => ({ date, day: data.days[date] || null }));

export const crashTitle = c => (c.start === c.end ? `${formatDate(c.start)} (1 day)` : `${formatDate(c.start)} to ${formatDate(c.end)} (${daysBetween(c.start, c.end) + 1} days)`);

// ---------- doctor summary ----------
export const hours = n => `${n} h`;
const BLANK = "–";

function shareable(day, include) {
  if (!day) return null;
  const out = { ...day };
  if (!include.notes) delete out.note;
  if (!include.parentNotes) delete out.parentNote;
  if (!include.period) delete out.period;
  if (out.crash && !include.notes) { out.crash = { ...out.crash }; delete out.crash.note; }
  return hasContent(out) ? out : null;
}

function dayRow({ date, day, crash }) {
  return [
    formatDate(date, { weekday: "short", month: "short", day: "numeric" }),
    day?.energy ? choiceText("energy", day.energy) : BLANK,
    day?.upright ? `${choiceText("upright", day.upright)} h` : BLANK,
    [day?.sleep !== undefined ? hours(day.sleep) : "", day?.wake ? wakeText(day.wake) : ""].filter(Boolean).join(", ") || BLANK,
    day?.headache ? choiceText("headache", day.headache) : BLANK,
    [...(day?.acts || []).map(actText), day?.sick ? "Sick" : "", day?.period ? "Period" : ""].filter(Boolean).join(", ") || BLANK,
    crash ? "Crash" : "",
  ];
}

export function medText(m) {
  const what = [m.name || "Medicine not named", m.dose].filter(Boolean).join(" ");
  return [what, m.time && `at ${m.time}`, m.helped && `helped: ${labelOf(HELPED, m.helped).toLowerCase()}`].filter(Boolean).join(", ");
}

function detailLines(rows) {
  const line = (date, parts) => { const p = parts.filter(Boolean); return p.length ? `${formatDate(date)}: ${p.join("; ")}` : null; };
  const pick = (day, field, text) => (day[field] === undefined ? "" : `${text}: ${choiceText(field, day[field]).toLowerCase()}`);
  const build = fn => rows.filter(r => r.day).map(r => line(r.date, fn(r.day))).filter(Boolean);
  return [
    ["Sleep details", build(d => [
      d.inBed && `to bed ${d.inBed}`, d.asleep && `asleep ${d.asleep}`, d.awake && `woke ${d.awake}`, d.gotUp && `up ${d.gotUp}`,
      d.naps !== undefined && `naps ${hours(d.naps)}`, pick(d, "refreshed", "refreshed"), pick(d, "dozed", "dozed off without meaning to"), pick(d, "drained", "drained")])],
    ["Headache details", build(d => [
      pick(d, "headSeverity", "severity"), pick(d, "headNight", "woke her at night"), pick(d, "headPosition", "standing or lying down"), ...(d.meds || []).map(medText)])],
    ["Symptom details", build(d => [
      pick(d, "brainfog", "brain fog"), pick(d, "dizzy", "dizzy or pounding heart upright"), pick(d, "betterLying", "better lying down")])],
  ].filter(s => s[1].length);
}

export const PERIODS = [[14, "2 weeks"], [28, "4 weeks"], [91, "3 months"], ["custom", "Choose dates"]];
const LONG_PERIOD = 31;

export function periodError(start, end, today) {
  if (!isISO(start) || !isISO(end)) return "Please choose both dates.";
  if (end > today) return "The last date hasn't happened yet.";
  if (start > end) return "The first date has to come before the last.";
  return daysBetween(start, end) > 365 ? "Please choose a year or less." : "";
}

export function summaryModel(data, end, count = 14, include = {}) {
  const rows = dateRange(end, count).map(date => ({ date, day: shareable(data.days[date], include), crash: !!crashOn(data, date) }));
  const logged = rows.filter(r => r.day).map(r => r.day);
  const answered = f => logged.filter(d => d[f] !== undefined);
  const spread = (f, unit = "") => {
    const a = answered(f);
    const parts = CHOICES[f].map(([v, t]) => [t, a.filter(d => d[f] === v).length]).filter(p => p[1]);
    return `${parts.map(([t, n]) => `${t}${unit}: ${n}`).join(", ")} (${plural(a.length, "answered day")})`;
  };
  // Without this, the weeks before she started using the app would look like missed days.
  const first = Object.keys(data.days).sort()[0];
  const began = first > rows[0].date && first <= end ? ` Logging began ${formatDate(first)}.` : "";
  const facts = [["Days logged", `${logged.length} of ${count}.${began} Days not logged may have been worse.`]];
  if (answered("energy").length) facts.push(["Energy she had", spread("energy")]);
  if (answered("tooMuch").length) facts.push(["Did more than she had energy for", spread("tooMuch")]);
  if (answered("upright").length) facts.push(["Hours upright", spread("upright", " h")]);
  const byActivity = new Map();
  for (const d of logged) for (const a of d.acts || []) byActivity.set(a.id, [...(byActivity.get(a.id) || []), a]);
  const activities = [...byActivity.values()].sort((a, b) => b.length - a.length).map(list => {
    const mins = list.filter(a => a.mins).map(a => a.mins), low = Math.min(...mins), high = Math.max(...mins);
    const drained = DRAIN.map(([v, t]) => [t, list.filter(a => a.drain === v).length]).filter(p => p[1]);
    return [list.at(-1).name, String(list.length), mins.length ? (low === high ? minsText(low) : `${minsText(low)} to ${minsText(high)}`) : BLANK, drained.map(([t, n]) => `${t}: ${n}`).join(", ") || BLANK];
  });
  const sleep = answered("sleep").map(d => d.sleep);
  if (sleep.length) {
    const mean = Math.round(sleep.reduce((a, b) => a + b, 0) / sleep.length * 10) / 10;
    facts.push(["Sleep, with naps", `Average ${hours(mean)}, from ${hours(Math.min(...sleep))} to ${hours(Math.max(...sleep))} (${plural(sleep.length, "answered day")})`]);
  }
  if (answered("wake").length) facts.push(["How she felt after getting up", spread("wake")]);
  const rest = answered("rest").map(d => d.rest);
  if (rest.length) facts.push(["Rest while awake", `From ${hours(Math.min(...rest))} to ${hours(Math.max(...rest))} (${plural(rest.length, "answered day")})`]);
  const head = answered("headache");
  if (head.length) {
    const had = head.filter(d => d.headache !== "no");
    const waking = had.filter(d => d.headache === "waking").length;
    facts.push(["Headache", `On ${had.length} of ${plural(head.length, "answered day")}${had.length ? `: ${waking} on waking, ${had.length - waking} later` : ""}`]);
    const med = had.filter(d => d.painMed !== undefined);
    if (had.length) facts.push(["Pain medicine for headache", `On ${med.filter(d => d.painMed).length} of ${plural(med.length, "headache day")} answered`]);
  }
  for (const [f, label] of [["refreshed", "Woke refreshed"], ["dozed", "Dozed off without meaning to"], ["drained", "Drained"], ["brainfog", "Brain fog"], ["dizzy", "Dizzy or pounding heart when upright"], ["betterLying", "Better lying down"], ["school", "School"]]) {
    if (answered(f).length) facts.push([label, spread(f)]);
  }
  const sick = logged.filter(d => d.sick).length;
  if (sick) facts.push(["Marked as sick", plural(sick, "day")]);
  const inRange = rows.filter(r => r.crash).length;
  facts.push(["Crash days marked", inRange ? `${inRange} in these ${count} days` : "None marked. This doesn't mean there were none."]);
  facts.push(["Mood", "Not tracked here. Please ask."]);

  const inPeriod = crashes(data).filter(c => c.end >= rows[0].date && c.start <= end).map(c => ({
    title: crashTitle(c),
    lines: datesFrom(c.start, c.end).map(iso => [iso, crashFacts(shareable(data.days[iso], include).crash)]).filter(x => x[1].length)
      .map(([iso, facts]) => `${formatDate(iso)}: ${facts.map(([k, v]) => `${k.toLowerCase()}: ${v}`).join("; ")}`),
    rows: daysAround(data, c.start).map(r => dayRow({ date: r.date, day: shareable(r.day, include), crash: r.date === c.start })),
  }));
  const notes = [];
  for (const { date, day } of rows) {
    if (day?.note) notes.push(`${formatDate(date)}, her note: ${day.note}`);
    if (day?.parentNote) notes.push(`${formatDate(date)}, parent's note: ${day.parentNote}`);
  }
  const long = { month: "short", day: "numeric", year: "numeric" };
  return {
    title: "Day Log summary",
    range: `${formatDate(rows[0].date, long)} to ${formatDate(end, long)}`,
    facts, crashes: inPeriod, activities, activityHead: ["Activity", "Days", "Time per day", "How much it drained her"],
    head: ["Day", "Energy", "Upright", "Sleep", "Headache", "What she did / markers", ""],
    // Over a long period, empty days are left out of the table so the doctor isn't handed pages of dashes.
    rows: (count > LONG_PERIOD ? rows.filter(r => r.day || r.crash) : rows).map(dayRow),
    rowsNote: count > LONG_PERIOD ? "Only days with something logged are listed." : "",
    details: detailLines(rows), notes,
    footer: `${BLANK} means not answered. "Upright" means sitting with feet on the floor, standing or walking. A crash day had a crash at some point; it may not have lasted all day. Entries are self-reported estimates. The days before a crash, and what was going on when it started, are shown for context and are not necessarily the cause.`,
  };
}

// ---------- graphs ----------
// One value from 0 to 1 per day, or null for a day without an answer. Blanks stay gaps; nothing is averaged or predicted.
export function graphs(data, end, count) {
  const dates = dateRange(end, count), days = dates.map(d => data.days[d] || {});
  const longest = Math.max(16, Math.ceil(Math.max(0, ...days.map(d => d.sleep ?? 0)) / 4) * 4);
  const levels = field => { const o = CHOICES[field]; return d => (d[field] === undefined ? null : (o.findIndex(x => x[0] === d[field]) + 1) / o.length); };
  const span = (field, unit = "") => {
    const seen = CHOICES[field].filter(([v]) => days.some(d => d[field] === v)).map(o => o[1]);
    return seen.length > 1 ? `${seen[0]} to ${seen.at(-1)}${unit}` : `${seen[0]}${unit}`;
  };
  const slept = days.map(d => d.sleep).filter(v => v !== undefined), low = Math.min(...slept), high = Math.max(...slept);
  const head = days.filter(d => d.headache), had = head.filter(d => d.headache !== "no").length, crashed = days.filter(d => d.crash).length;
  const all = [
    ["crash", "Crash", "Needed help", "Slowed down", d => (d.crash ? (d.crash.worst || 0) / 4 : null), () => (crashed ? plural(crashed, "day") : "None marked")],
    ["energy", "Energy", "Lots", "Almost none", levels("energy"), () => span("energy")],
    ["sleep", "Sleep, with naps", hours(longest), hours(0), d => (d.sleep === undefined ? null : d.sleep / longest), () => (low === high ? hours(low) : `${low} to ${hours(high)}`)],
    ["upright", "Hours upright", "8+ h", "0\u20131 h", levels("upright"), () => span("upright", " h")],
    ["headache", "Headache", "On waking", "No", d => ({ no: 0, later: 0.5, waking: 1 }[d.headache] ?? null), () => `${had} of ${plural(head.length, "answered day")}`],
  ];
  return {
    dates, crash: days.map(d => !!d.crash), logged: days.filter(hasContent).length,
    list: all.map(([key, title, top, bottom, value, range]) => ({ key, title, top, middle: key === "headache" ? "Later" : undefined, bottom, values: days.map(value), range }))
      // The crash row always shows, so an empty one can be seen to be empty.
      .filter(g => g.values.some(v => v !== null) || (g.key === "crash" && days.some(hasContent))).map(g => ({ ...g, range: g.range() })),
  };
}

// ---------- loading, backup and restore ----------
export function readData(raw, today) {
  if (!raw || raw.format !== FORMAT || !raw.days || typeof raw.days !== "object" || (!(raw.version >= 4) && !Array.isArray(raw.crashes))) throw new Error("This file isn't a Day Log backup.");
  if (raw.version > VERSION) throw new Error("This backup is from a newer version of Day Log.");
  // A day ahead is allowed so that travelling west doesn't drop entries.
  const latest = addDays(today, 1);
  let data = emptyData();
  for (const [iso, d] of Object.entries(raw.days)) {
    const day = cleanDay(d);
    if (isISO(iso) && iso <= latest && hasContent(day)) data.days[iso] = day;
  }
  // Up to version 3 a crash was one record with a first and last day. Its answers go on its first day.
  for (const c of raw.version >= 4 ? [] : raw.crashes) {
    if (!c || !isISO(c.start) || c.start > latest || (c.end && (!isISO(c.end) || c.end < c.start))) continue;
    const marked = c.end ? datesFrom(c.start, c.end).slice(0, 366) : [c.start, ...(Array.isArray(c.confirmed) ? c.confirmed : []).filter(d => isISO(d) && d > c.start)];
    for (const iso of marked) if (iso <= latest) data.days[iso] = cleanDay({ ...data.days[iso], crash: iso === c.start ? c : {} });
  }
  if (Array.isArray(raw.activities)) data.activities = cleanActivities(raw.activities);
  data.plan = { steps: typeof raw.plan?.steps === "string" ? raw.plan.steps.slice(0, 2000) : STARTER_PLAN, signs: typeof raw.plan?.signs === "string" ? raw.plan.signs.slice(0, 500) : "" };
  const t = raw.detail;
  if (t && Object.hasOwn(SETS, t.set) && isISO(t.start) && isISO(t.end)) data.detail = { set: t.set, start: t.start, end: t.end };
  const s = raw.settings || {};
  data.settings = {
    look: Object.hasOwn(LOOKS, s.look) ? s.look : "pink",
    // Before there was a choice, only pink followed the phone. Keep what she was used to.
    shade: Object.hasOwn(SHADES, s.shade) ? s.shade : s.welcomed !== true ? "light" : s.look === "pink" ? "auto" : "dark",
    // "Extra large" was dropped in version 11.
    text: Object.hasOwn(TEXT_SIZES, s.text) ? s.text : s.text === "xl" ? "large" : "medium",
    bg: Object.hasOwn(BACKGROUNDS, s.bg) ? s.bg : "match", bgStrength: Object.hasOwn(BG_STRENGTHS, s.bgStrength) ? s.bgStrength : "soft",
    bgPosition: Number.isInteger(s.bgPosition) && s.bgPosition >= 0 && s.bgPosition <= 100 ? s.bgPosition : 50,
    period: s.period === true, welcomed: s.welcomed === true,
    lastBackup: isISO(s.lastBackup) ? s.lastBackup : null,
  };
  return data;
}

export function parseBackup(text, today) {
  let raw;
  try { raw = JSON.parse(text); } catch { throw new Error("This file isn't a Day Log backup."); }
  return readData(raw, today);
}

export function describeData(data) {
  const dates = Object.keys(data.days).sort();
  const span = dates.length ? ` (${formatDate(dates[0])} to ${formatDate(dates.at(-1))})` : "";
  return `${plural(dates.length, "day")}${span} and ${crashes(data).length} ${crashes(data).length === 1 ? "crash" : "crashes"}`;
}

export function backupDue(data, today) {
  if (Object.keys(data.days).length < 5) return false;
  return !data.settings.lastBackup || daysBetween(data.settings.lastBackup, today) >= 14;
}

// ---------- invented sample entries, used only for "look around" ----------
export function sampleData(today) {
  const data = emptyData();
  data.settings = { ...data.settings, welcomed: true };
  data.plan.signs = "Eyes get tired, voice gets quiet";
  const sample = [
    [3, "2-3", [[1, 120, "lot"], [3, 10, "little"]], 13, "waking", true], [3, "4-5", [[2, 60, "lot"], [6, 15, "little"]], 12.5, "no"], [4, "4-5", [[1, 180, "lot"], [4, 60, "little"]], 12, "no"],
    [4, "6-7", [[5, 240, "wiped"], [7, 180, "wiped"], [4, 240, "lot"]], 11, "later", false, "yes"], [2, "2-3", [[2, 30, "lot"]], 14, "waking", false],
    [1, "0-1", undefined, 16.5, "waking", true], [1], null, [2, "2-3", [[3, 10, "lot"]], 15, "no"], [3, "2-3", [[2, 45, "little"]], 14, "waking", true],
    [4, "4-5", [[4, 90, "little"], [3, 10, "none"]], 13, "no", undefined, "no"], null, [3, "2-3", [[1, 120, "lot"], [2, 30, "lot"]], 14.5, "waking", true, "bit"],
  ];
  sample.forEach((r, i) => {
    if (!r) return;
    const [energy, upright, list, sleep, headache, painMed, tooMuch] = r;
    const acts = list?.map(([n, mins, drain]) => ({ ...STARTER_ACTIVITIES[n - 1], mins, drain }));
    data.days[addDays(today, i - 13)] = cleanDay({ energy, upright, acts, sleep, wake: sleep && ["worn", "tired", "tired", "ok"][energy - 1], headache, painMed, tooMuch, updatedAt: 1 });
  });
  [{ part: "waking", worst: 3, lasted: "most", around: ["home", "loud"] }, { worst: 4, lasted: "all" }, { worst: 2, lasted: "half" }].forEach((crash, i) => {
    const iso = addDays(today, i - 8);
    data.days[iso] = cleanDay({ ...data.days[iso], crash });
  });
  return data;
}

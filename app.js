import * as L from "./logic.js";
import { phoneStore, sampleStore } from "./store.js";
import { drawSummary, pagesToPDF, shareFile } from "./report.js";
import { HELP } from "./help.js";

const params = new URLSearchParams(location.search);
const demo = params.has("sample");
const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const installed = navigator.standalone === true || matchMedia("(display-mode: standalone)").matches;
const store = demo ? sampleStore() : phoneStore();
const todayNow = () => L.toISO(new Date());
const APP_VERSION = "10"; // Same number as VERSION in sw.js.
const newId = () => `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

const S = { data: L.emptyData(), today: todayNow(), day: todayNow(), view: "today", crashId: null, lookEnd: todayNow(), more: false, act: null, saveError: false, justCrashed: false };
const app = document.getElementById("app");
const live = document.getElementById("live");
const toastBox = document.getElementById("toast");

// ---------- small helpers ----------
function h(tag, props = {}, ...kids) {
  const el = tag === "svg" || tag === "path" || tag === "circle" ? document.createElementNS("http://www.w3.org/2000/svg", tag) : document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "value") el.value = v;
    else if (k === "key") el.dataset.key = v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  el.append(...kids.flat(9).filter(k => k !== null && k !== undefined && k !== false));
  return el;
}
const btn = (label, onclick, cls = "btn", extra = {}) => h("button", { type: "button", class: cls, onclick, key: extra.key || label, ...extra }, label);
const icon = (...paths) => h("svg", { viewBox: "0 0 24 24", "aria-hidden": "true", class: "icon" }, paths.map(d => h("path", { d })));
const ICONS = {
  back: () => icon("M15 5l-7 7 7 7"), next: () => icon("M9 5l7 7-7 7"),
  gear: () => icon("M4 7h10M18 7h2M4 17h2M10 17h10M16 5v4M8 15v4"),
  today: () => icon("M5 6h14v13H5zM5 10h14M9 4v4M15 4v4"), look: () => icon("M5 19v-6M12 19V6M19 19v-9"),
  crash: () => icon("M4 9c5 0 5 8 10 8h6M16 13l4 4-4 4"), help: () => icon("M12 4v9M12 17.5v.5"),
};
// A battery with one to five bars: readable without color.
const battery = level => h("svg", { viewBox: "0 0 36 20", class: "mark", "aria-hidden": "true" },
  h("path", { d: "M5 2.5h24a3 3 0 0 1 3 3v9a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3v-9a3 3 0 0 1 3-3zM34.5 7.5v5", class: "ring" }),
  Array.from({ length: level }, (_, i) => h("path", { d: `M${5 + i * 5.1} 5.5h3.6v9h-3.6z`, class: "fill" })));

function dayName(iso) {
  if (iso === S.today) return "Today";
  if (iso === L.addDays(S.today, -1)) return "Yesterday";
  return L.formatDate(iso, { weekday: "long" });
}

let toastTimer;
function toast(message, undo) {
  clearTimeout(toastTimer);
  toastBox.replaceChildren(h("span", {}, message), undo ? btn("Undo", () => { hideToast(); undo(); }, "undo") : "");
  toastBox.hidden = false;
  // A modal dialog hides everything outside it, so the message has to move inside the top one.
  ([...document.querySelectorAll("dialog[open]")].pop() || document.body).append(toastBox);
  toastTimer = setTimeout(hideToast, undo ? 9000 : 3500);
}
function hideToast() { toastBox.hidden = true; toastBox.replaceChildren(); document.body.append(toastBox); }

function persist() {
  return store.save(S.data).then(() => { if (S.saveError) { S.saveError = false; render(); } live.textContent = "Saved"; },
    () => { if (!S.saveError) { S.saveError = true; render(); } });
}
function commit(next, { message, undo } = {}) {
  const before = S.data;
  S.data = next;
  live.textContent = "";
  persist();
  render();
  if (message) toast(message, undo ? () => { S.data = before; persist(); render(); refreshSheets(); } : null);
}
const attempt = fn => { try { fn(); } catch (e) { toast(e.message); } };

// ---------- controls ----------
const LOSES_DETAIL = ["painMed", "headache"];
function pick(field, value) {
  const day = S.data.days[S.day] || {};
  const next = L.setField(S.data, S.day, field, day[field] === value ? undefined : value);
  const lost = LOSES_DETAIL.includes(field) && Object.keys(day).some(k => k !== field && !(k in (next.days[S.day] || {})));
  commit(next, lost ? { message: "Headache details removed", undo: true } : {});
}

function chips(name, options, isOn, onPick, { cls = "", mark, labelledby, label } = {}) {
  return h("div", { class: `chips ${cls}`, role: "group", "aria-labelledby": labelledby, "aria-label": label },
    options.map(([value, text]) => h("button", {
      type: "button", class: "chip", "aria-pressed": String(isOn(value)), key: `${name}:${value}`, onclick: () => onPick(value),
    }, mark ? mark(value) : null, h("span", {}, text))));
}

function question(field, title, { hint, cls, mark } = {}) {
  const id = `q-${field}`;
  const value = S.data.days[S.day]?.[field];
  return h("section", { class: "q" }, h("h2", { id }, title), hint ? h("p", { class: "hint" }, hint) : null,
    chips(field, L.CHOICES[field], v => value === v, v => pick(field, v), { cls, mark, labelledby: id }));
}

function hoursSlider(field, title, start, hint) {
  const value = S.data.days[S.day]?.[field], blank = value === undefined;
  const id = `q-${field}`;
  const show = v => (Number.isInteger(v) ? `${v} hours` : `${Math.floor(v)}½ hours`);
  const out = h("output", { class: blank ? "blank" : "" }, blank ? "Not set" : show(value));
  const slider = h("input", {
    type: "range", min: 0, max: 24, step: 0.5, value: blank ? start : value, "aria-labelledby": id, key: field, class: blank ? "blank" : "",
    "aria-valuetext": blank ? "Not set" : show(value),
    oninput: e => { out.textContent = show(+e.target.value); out.className = ""; e.target.classList.remove("blank"); e.target.setAttribute("aria-valuetext", show(+e.target.value)); },
    onchange: e => commit(L.setField(S.data, S.day, field, +e.target.value)),
  });
  const step = by => commit(L.setField(S.data, S.day, field, blank ? start : Math.min(24, Math.max(0, value + by))));
  return h("section", { class: "q" },
    h("div", { class: "row" }, h("h2", { id }, title), out, blank ? null : btn("Clear", () => commit(L.setField(S.data, S.day, field, undefined)), "link", { key: `${field}-clear`, "aria-label": `Clear ${title}` })),
    hint ? h("p", { class: "hint" }, hint) : null,
    h("div", { class: "slider" },
      h("button", { type: "button", class: "step", onclick: () => step(-0.5), "aria-label": "Half an hour less", key: `${field}-less` }, "−"), slider,
      h("button", { type: "button", class: "step", onclick: () => step(0.5), "aria-label": "Half an hour more", key: `${field}-more` }, "+")));
}

// Typing saves on each keystroke without redrawing, so the keyboard and cursor stay put.
function quietSave(field, value) { S.data = L.setField(S.data, S.day, field, value); persist(); }
const textBox = (field, label, placeholder) => h("label", { class: "field" }, h("span", {}, label),
  h("textarea", { rows: 3, maxlength: 1000, placeholder, key: field, value: S.data.days[S.day]?.[field] || "", oninput: e => quietSave(field, e.target.value) }));
const timeBox = (field, label) => h("label", { class: "field time" }, h("span", {}, label),
  h("input", { type: "time", key: field, value: S.data.days[S.day]?.[field] || "", onchange: e => quietSave(field, e.target.value) }));

// ---------- Today ----------
function art() {
  const look = S.data.settings.look;
  const wrap = h("div", { class: "art", "aria-hidden": "true" });
  const s = h("svg", { viewBox: "0 0 390 150", preserveAspectRatio: "xMaxYMin slice" });
  const p = (d, cls) => h("path", { d, class: cls });
  const c = (cx, cy, r, cls) => h("circle", { cx, cy, r, class: cls });
  if (look === "night") s.append(p("M284 20a28 28 0 1 0 25 41a23 23 0 0 1-25-41z", "a1"), ...[[40, 30, 1.6], [96, 58, 1.2], [150, 24, 1.8], [206, 70, 1.3], [246, 34, 1.5], [286, 92, 1.2], [372, 108, 1.5], [120, 104, 1.1]].map(x => c(...x, "a2")));
  if (look === "journal") s.setAttribute("viewBox", "44 0 390 150"), s.append(p("M330 140C326 96 336 58 364 22", "a3"), ...["M334 100c-24-4-34-18-34-32 20 0 33 12 34 32z", "M341 70c-20-6-27-20-25-34 17 3 27 16 25 34z", "M337 112c20-2 33-12 38-28-20-3-35 9-38 28z", "M346 76c16-3 27-12 31-25-16-2-28 7-31 25z"].map(d => p(d, "a1")));
  if (look === "pink") {
    const flower = (x, y, r) => [0, 72, 144, 216, 288].map(a => c(x + r * Math.sin(a * Math.PI / 180), y - r * Math.cos(a * Math.PI / 180), r * .82, "a1")).concat(c(x, y, r * .42, "a2"));
    s.append(...flower(302, 48, 17), ...flower(272, 20, 8), ...flower(352, 112, 10), ...flower(52, 112, 8), c(236, 44, 3, "a1"), c(116, 100, 3, "a1"), c(330, 86, 2.5, "a1"));
  }
  if (look === "dusk") s.append(c(312, 88, 32, "a1"), p("M0 124c60-16 120-16 190-3s140 7 200-10v40H0z", "a2"), p("M0 138c80-12 160-7 230 0s110 3 160-5v18H0z", "a3"));
  wrap.append(s);
  return wrap;
}

const topBar = () => h("div", { class: "top" },
  h("button", { type: "button", class: "help", onclick: helpSheet, key: "help" }, ICONS.help(), h("span", {}, "When to get help")),
  h("button", { type: "button", class: "round", onclick: settingsSheet, "aria-label": "Settings", key: "settings" }, ICONS.gear()));

function todayView() {
  const day = S.data.days[S.day] || {};
  const set = L.detailOn(S.data, S.day);
  const crash = L.crashOn(S.data, S.day);
  const goto = n => { S.day = L.addDays(S.day, n); S.more = false; S.act = null; render(); };
  const items = [
    h("header", { class: "head" }, art(), topBar(),
      h("div", { class: "date" },
        h("button", { type: "button", class: "round", onclick: () => goto(-1), "aria-label": "Day before", key: "prev" }, ICONS.back()),
        h("div", {}, h("h1", { tabindex: "-1" }, dayName(S.day)), h("p", {}, L.formatDate(S.day, { weekday: "long", month: "long", day: "numeric" }))),
        h("button", { type: "button", class: "round", onclick: () => goto(1), "aria-label": "Day after", disabled: S.day >= S.today, key: "next" }, ICONS.next()))),
    crash ? h("p", { class: "note-line" }, "Marked as a crash day. Everything here can wait. ", btn("Change", () => crashSheet(crash.id), "link inline", { key: "crash-change", "aria-label": "Change or remove this crash" })) : null,
    question("energy", S.day === S.today ? "How much energy did you have today?" : "How much energy did you have?", { cls: "five big", mark: battery }),
    day.energy === 1 ? h("p", { class: "enough", role: "status" }, "Saved. That's enough.") : null,
    activityQuestion(day),
    day.acts || day.tooMuch ? h("div", { class: "follow" }, question("tooMuch", "Did you do more than you had energy for?", { cls: "three" })) : null,
    hoursSlider("sleep", "Sleep, with naps", 10),
    question("headache", "Headache?", { cls: "three" }),
    day.headache && day.headache !== "no" ? h("div", { class: "follow" }, question("painMed", "Pain medicine for it?", { cls: "two" })) : null,
    question("upright", "About how many hours upright?", { cls: "five", hint: "Sitting with feet on the floor, standing or walking" }),
    set ? detailCard(set) : null,
    h("section", { class: "more" },
      h("button", { type: "button", class: "more-btn", "aria-expanded": String(S.more), onclick: () => { S.more = !S.more; render(); }, key: "more" }, S.more ? "Less" : "More", h("span", {}, moreHint(day))),
      S.more ? moreBody() : null),
    updateNote(),
  ];
  return items;
}

// ---------- activities ----------
const QUICK_MINS = [[10, "10 min"], [30, "30 min"], [60, "1 h"], [120, "2 h"], [240, "4 h"]];

function activityQuestion(day) {
  const acts = day.acts || [], list = S.data.activities;
  const tap = id => {
    const had = acts.find(a => a.id === id);
    S.act = had ? null : id;
    commit(L.toggleAct(S.data, S.day, list.find(a => a.id === id)), had && (had.mins || had.drain) ? { message: `${had.name} removed`, undo: true } : {});
  };
  const group = chips("act", list.map(a => [a.id, a.name]), id => acts.some(a => a.id === id), tap, { labelledby: "q-acts" });
  group.append(h("button", { type: "button", class: "chip add", onclick: () => addActivitySheet(true), key: "act-add" }, "+ Add my own"));
  return h("section", { class: "q" },
    h("div", { class: "row list-head" }, h("h2", { id: "q-acts" }, "What did you do?"), btn("Edit list", activityListSheet, "link inline")),
    acts.length ? null : h("p", { class: "hint" }, "Tap what you did. Time and drain are optional."), group,
    acts.length ? h("div", { class: "acts" }, acts.map(a => (S.act === a.id ? activityCard(a, list.some(x => x.id === a.id)) : activityRow(a)))) : null);
}

const activityRow = a => h("button", { type: "button", class: "act", "aria-expanded": "false", key: `row-${a.id}`, onclick: () => { S.act = a.id; render(); } },
  h("b", {}, a.name), h("span", {}, [a.mins && L.minsText(a.mins), a.drain && `drain: ${L.labelOf(L.DRAIN, a.drain).toLowerCase()}`].filter(Boolean).join(" · ") || "Add time and drain"));

function activityCard(a, listed) {
  const set = change => commit(L.updateAct(S.data, S.day, a.id, change));
  const step = (up, sign, label) => h("button", { type: "button", class: "step", "aria-label": label, key: `mins-${up}`, onclick: () => set({ mins: L.stepMins(a.mins, up) }) }, sign);
  return h("div", { class: "card act-card", role: "group", "aria-label": a.name },
    h("div", { class: "row" }, h("h3", {}, a.name), btn("Done", () => { S.act = null; render(); }, "link", { key: `row-${a.id}`, "aria-expanded": "true", "aria-label": `Done with ${a.name}` })),
    h("div", { class: "time-row" }, h("h4", { id: "act-time" }, "How long?"), step(false, "−", "Less time"), h("output", { class: a.mins ? "" : "blank" }, a.mins ? L.minsText(a.mins) : "Not set"), step(true, "+", "More time")),
    chips("mins", QUICK_MINS, v => a.mins === v, v => set({ mins: a.mins === v ? undefined : v }), { cls: "five", labelledby: "act-time" }),
    h("h4", { id: "act-drain" }, "How much did it drain you?"),
    chips("drain", L.DRAIN, v => a.drain === v, v => set({ drain: a.drain === v ? undefined : v }), { cls: "four", labelledby: "act-drain" }),
    listed ? null : btn("Remove from this day", () => { S.act = null; commit(L.toggleAct(S.data, S.day, a), { message: `${a.name} removed`, undo: true }); }, "link"));
}

// From Today, a new item is also logged for that day. From the list editor, it only joins the list.
function addActivitySheet(logIt) {
  const day = S.day;
  let name = "";
  sheet("Add my own", close => [
    h("label", { class: "field" }, h("span", {}, "What is it?"), h("input", { type: "text", maxlength: 40, value: name, placeholder: "For example: drawing, doctor visit", autocomplete: "off", oninput: e => { name = e.target.value; }, onkeydown: e => { if (e.key === "Enter") save(close); }, key: "act-name" })),
    btn("Add", () => save(close), "btn main wide"),
    h("p", { class: "hint" }, "It joins your list, so next time it's one tap."),
  ]);
  const save = close => attempt(() => {
    const { data, activity } = L.addActivity(S.data, name, newId());
    const logged = data.days[day]?.acts?.some(a => a.id === activity.id);
    close();
    if (logIt) S.act = activity.id;
    commit(logged || !logIt ? data : L.toggleAct(data, day, activity));
    refreshSheets();
  });
}

function activityListSheet() {
  sheet("My list", () => [
    h("p", { class: "hint" }, "This list is all yours. Rename, reorder or remove anything. Removing something doesn't change days you already logged."),
    S.data.activities.map((a, i) => h("div", { class: "edit-row" },
      h("button", { type: "button", class: "step", "aria-label": `Move ${a.name} up`, disabled: i === 0, key: `up-${a.id}`, onclick: () => { commit(L.moveActivityUp(S.data, a.id)); refreshSheets(); } }, "↑"),
      h("input", { type: "text", maxlength: 40, value: a.name, "aria-label": `Name of ${a.name}`, autocomplete: "off", key: `name-${a.id}`, onchange: e => { if (e.target.value.trim()) commit(L.renameActivity(S.data, a.id, e.target.value)); else e.target.value = a.name; } }),
      btn("Remove", () => { commit(L.removeActivity(S.data, a.id), { message: `${a.name} removed from the list`, undo: true }); refreshSheets(); }, "link", { key: `del-${a.id}`, "aria-label": `Remove ${a.name}` }))),
    S.data.activities.length ? null : h("p", {}, "Your list is empty. Add whatever fits your days."),
    btn("+ Add my own", () => addActivitySheet(false), "btn soft wide", { key: "list-add" }),
  ], { closeLabel: "Done" });
}

function moreHint(day) {
  const has = [day.rest !== undefined && "rest", day.sick && "sick", day.period && S.data.settings.period && "period", day.school && "school", day.note && "note", day.parentNote && "parent's note"].filter(Boolean);
  return has.length ? `Added: ${has.join(", ")}` : `Rest, sick, school, notes${S.data.settings.period ? ", period" : ""}`;
}

function moreBody() {
  const day = S.data.days[S.day] || {};
  const markers = S.data.settings.period ? ["sick", "period"] : ["sick"];
  return h("div", { class: "more-body" },
    h("div", { class: "chips", role: "group", "aria-label": "Markers" }, markers.map(f => h("button", { type: "button", class: "chip", "aria-pressed": String(day[f] === true), onclick: () => pick(f, true), key: f }, L.CHOICES[f][0][1]))),
    hoursSlider("rest", "Rest while awake", 2, "Lying back, feet up, little light, noise or screen"),
    question("school", "School day", { cls: "two" }),
    textBox("note", "My note", "Only you see this unless you share it"),
    btn(day.parentNote ? "Parent's note: added" : "Add a parent's note", parentSheet, "btn soft wide", { key: "parent" }));
}

function detailCard(set) {
  const left = L.daysBetween(S.day, S.data.detail.end) + 1;
  const body = {
    sleep: () => [h("div", { class: "times" }, timeBox("inBed", "To bed"), timeBox("asleep", "Fell asleep"), timeBox("awake", "Woke"), timeBox("gotUp", "Got up")),
      hoursSlider("naps", "Naps, total", 1), question("refreshed", "Woke refreshed?", { cls: "three" }), question("dozed", "Dozed off without meaning to?", { cls: "two" }), question("drained", "Drained, even if not sleepy?", { cls: "three" })],
    headache: () => (["waking", "later"].includes(S.data.days[S.day]?.headache)
      ? [question("headSeverity", "How bad?", { cls: "three" }), question("headNight", "Woke you at night?", { cls: "two" }), question("headPosition", "Standing up or lying down?"), S.data.days[S.day]?.painMed ? medList() : null]
      : [h("p", { class: "hint" }, "Extra questions appear here on headache days.")]),
    symptoms: () => [question("brainfog", "Brain fog?", { cls: "two" }), question("dizzy", "Dizzy or pounding heart when upright?", { cls: "two" }), question("betterLying", "Better lying down?", { cls: "three" })],
  }[set]();
  return h("section", { class: "card", "aria-labelledby": "detail-title" },
    h("h2", { id: "detail-title" }, `For the doctor: ${L.SETS[set].toLowerCase()}`), h("p", { class: "hint" }, `${L.plural(left, "day")} left. Skip anything. Don't wait to finish this before calling the doctor.`),
    body, btn("Stop these questions", () => commit(L.stopDetail(S.data), { message: "Extra questions stopped", undo: true }), "link"));
}

function medList() {
  const meds = S.data.days[S.day]?.meds || [];
  const known = [...new Set(Object.values(S.data.days).flatMap(d => (d.meds || []).map(m => m.name)).filter(Boolean))];
  const text = m => L.medText(m);
  return h("div", { class: "q" }, h("h2", {}, "Medicine taken"),
    meds.map((m, i) => h("button", { type: "button", class: "btn soft wide left", onclick: () => medSheet(i, known), key: `med${i}` }, text(m))),
    btn("Add a medicine", () => medSheet(meds.length, known), "btn soft wide"));
}

function medSheet(index, known) {
  const day = S.day, meds = [...(S.data.days[day]?.meds || [])], m = { ...(meds[index] || {}) };
  const put = list => commit(L.setField(S.data, day, "meds", list));
  sheet("Medicine", close => [
    known.length ? chips("known", known.slice(0, 4).map(n => [n, n]), v => m.name === v, v => { m.name = v; refreshSheets(); }, { label: "Used before" }) : null,
    h("label", { class: "field" }, h("span", {}, "Name"), h("input", { type: "text", maxlength: 80, value: m.name || "", oninput: e => { m.name = e.target.value; }, autocomplete: "off", key: "med-name" })),
    h("label", { class: "field" }, h("span", {}, "Amount, as on the label"), h("input", { type: "text", maxlength: 40, value: m.dose || "", oninput: e => { m.dose = e.target.value; }, autocomplete: "off", key: "med-dose" })),
    h("label", { class: "field time" }, h("span", {}, "Time"), h("input", { type: "time", value: m.time || "", onchange: e => { m.time = e.target.value; }, key: "med-time" })),
    h("section", { class: "q" }, h("h3", { id: "helped" }, "Did it help?"), chips("helped", L.HELPED, v => m.helped === v, v => { m.helped = m.helped === v ? undefined : v; refreshSheets(); }, { cls: "three", labelledby: "helped" })),
    btn("Save", () => { meds[index] = m; put(meds); close(); }, "btn main wide"),
    index < (S.data.days[day]?.meds || []).length ? btn("Remove", () => { put(meds.filter((_, i) => i !== index)); close(); }, "link") : null,
  ]);
}

// ---------- crash ----------
function pressCrash() {
  if (!L.openCrash(S.data)) attempt(() => {
    S.data = L.startCrash(S.data, S.today, newId());
    S.justCrashed = true;
    persist();
  });
  S.view = "crash"; render(true);
}

function crashView() {
  const c = L.openCrash(S.data);
  if (!c) { S.view = "today"; return todayView(); }
  const lines = S.data.plan.steps.split("\n").map(s => s.trim()).filter(Boolean);
  const leave = () => { S.view = "today"; S.day = S.today; S.justCrashed = false; render(true); };
  return h("div", { class: "dim" },
    h("div", { class: "top" }, h("button", { type: "button", class: "help", onclick: helpSheet, key: "help" }, ICONS.help(), h("span", {}, "When to get help"))),
    h("h1", { tabindex: "-1" }, "Rest now."),
    h("p", { class: "hint" }, `Crash started ${c.start === S.today ? "today" : L.formatDate(c.start, { weekday: "long", month: "short", day: "numeric" })}. `,
      btn("Change", () => dateSheet("When did it start?", c.start, iso => { commit(L.moveCrashStart(S.data, L.openCrash(S.data), iso, S.today)); }), "link inline", { key: "change-start", "aria-label": "Change the start date" })),
    lines.length ? h("ul", { class: "plan" }, lines.map(l => h("li", {}, l))) : h("p", { class: "hint" }, "No plan written yet. You can add one in Settings on a better day."),
    h("p", { class: "hint" }, "New or different symptoms need a doctor, not a plan."),
    h("div", { class: "crash-actions" },
      c.start === S.today || c.confirmed.includes(S.today) ? null : btn("Still in it today", () => commit(L.confirmCrashDay(S.data, L.openCrash(S.data), S.today), { message: "Saved. Nothing else to do." }), "btn soft wide"),
      btn("It's over", endSheet, "btn soft wide"),
      S.justCrashed || c.start === S.today ? btn("I pressed this by mistake", undoCrash, "link") : null,
      btn("Close", leave, "link", { key: "leave" })));
}

function undoCrash() {
  const c = L.openCrash(S.data);
  S.view = "today"; S.justCrashed = false;
  commit(L.removeCrash(S.data, c.id), { message: "Crash removed", undo: true });
}

function endSheet() {
  const finish = (iso, close) => attempt(() => {
    const c = L.openCrash(S.data);
    const next = L.endCrash(S.data, c, iso, S.today);
    close(); S.view = "today"; S.day = S.today; S.justCrashed = false;
    commit(next); afterSheet(c.id);
  });
  const c = L.openCrash(S.data), yesterday = L.addDays(S.today, -1);
  let other = c.start > yesterday ? S.today : yesterday;
  sheet("Which was the last bad day?", close => [
    btn("Today", () => finish(S.today, close), "btn wide"),
    c.start <= yesterday ? btn("Yesterday", () => finish(yesterday, close), "btn wide") : null,
    c.start < yesterday ? h("div", { class: "pair" }, h("input", { type: "date", "aria-label": "Another day", min: c.start, max: S.today, value: other, onchange: e => { other = e.target.value; } }), btn("Use this day", () => finish(other, close))) : null,
  ]);
}

function afterSheet(id) {
  sheet("Glad that one's over", close => [
    h("p", {}, "Take it slowly. When you feel up to it, you can look at the days before it. There's no rush, and you can always find it in Look back."),
    btn("Look now", () => { close(); beforeSheet(id); }, "btn wide"), btn("Not now", close, "btn soft wide"),
  ]);
}

function dateSheet(title, value, use) {
  let v = value;
  sheet(title, close => [
    h("input", { type: "date", max: S.today, value: v, "aria-label": title, onchange: e => { v = e.target.value; }, key: "date" }),
    btn("Save", () => attempt(() => { use(v); close(); }), "btn main wide"),
  ]);
}

function dayFacts(day) {
  if (!day) return h("p", { class: "hint" }, "Nothing logged");
  const rows = [
    day.energy && ["Energy", L.choiceText("energy", day.energy)], day.acts && ["Did", h("ul", { class: "did" }, day.acts.map(a => h("li", {}, L.actText(a))))], day.tooMuch && ["More than she had energy for", L.choiceText("tooMuch", day.tooMuch)], day.upright && ["Upright", `${L.choiceText("upright", day.upright)} hours`],
    day.sleep !== undefined && ["Sleep", `${day.sleep} hours`], day.headache && ["Headache", L.choiceText("headache", day.headache)], day.sick && ["Marked", "Sick"], day.note && ["Note", day.note],
  ].filter(Boolean);
  return rows.length ? h("dl", {}, rows.map(([k, v]) => [h("dt", {}, k), h("dd", {}, v)])) : h("p", { class: "hint" }, "Nothing logged");
}

function beforeSheet(id) {
  const c = S.data.crashes.find(x => x.id === id);
  if (!c) return;
  sheet("The days before", () => [
    h("p", {}, "This is what was logged before the crash. It may not be the cause, and it isn't anyone's fault."),
    L.daysAround(S.data, c.start).map(({ date, day }) => h("section", { class: "card day-card" }, h("h3", {}, L.formatDate(date, { weekday: "long", month: "short", day: "numeric" }), date === c.start ? h("span", { class: "tag" }, "Crash started") : null), dayFacts(day))),
  ]);
}

function crashSheet(id) {
  sheet("Crash", close => {
    const c = S.data.crashes.find(x => x.id === id);
    if (!c) return [];
    let start = c.start, end = c.end;
    return [
      h("p", {}, L.crashTitle(c)),
      btn("See the days before", () => beforeSheet(id), "btn wide"),
      h("div", { class: "times" },
        h("label", { class: "field" }, h("span", {}, "First day"), h("input", { type: "date", max: S.today, value: start, onchange: e => { start = e.target.value; }, key: "cs" })),
        c.end ? h("label", { class: "field" }, h("span", {}, "Last day"), h("input", { type: "date", max: S.today, value: end, onchange: e => { end = e.target.value; }, key: "ce" })) : null),
      btn("Save dates", () => attempt(() => {
        const next = c.end ? L.endCrash(S.data, { ...c, start }, end, S.today) : L.moveCrashStart(S.data, c, start, S.today);
        close(); commit(next, { message: "Dates saved", undo: true });
      }), "btn soft wide"),
      btn("Remove this crash", () => { close(); if (!c.end && S.view === "crash") S.view = "today"; commit(L.removeCrash(S.data, id), { message: "Crash removed", undo: true }); }, "link danger"),
      h("p", { class: "hint" }, "Removing it only takes away the crash mark. Everything logged on those days stays."),
    ];
  });
}

// ---------- Look back ----------
function lookView() {
  const dates = L.dateRange(S.lookEnd, 14).reverse();
  const move = n => { S.lookEnd = L.addDays(S.lookEnd, n); if (S.lookEnd > S.today) S.lookEnd = S.today; render(); };
  const upIndex = v => L.CHOICES.upright.findIndex(o => o[0] === v) + 1;
  const bar = (cls, share) => { const f = h("i", { class: cls }); f.style.width = `${share * 100}%`; return h("span", { class: "bar" }, f); };
  const crashes = [...S.data.crashes].reverse();
  return [
    h("header", { class: "head plain" }, topBar(), h("h1", { tabindex: "-1" }, "Look back"),
      h("div", { class: "date small" },
        h("button", { type: "button", class: "round", onclick: () => move(-14), "aria-label": "Two weeks before", key: "prev" }, ICONS.back()),
        h("p", {}, `${L.formatDate(dates.at(-1))} – ${L.formatDate(dates[0])}`),
        h("button", { type: "button", class: "round", onclick: () => move(14), "aria-label": "Two weeks after", disabled: S.lookEnd >= S.today, key: "next" }, ICONS.next()))),
    btn("Doctor summary", summarySheet, "btn main wide"),
    L.backupDue(S.data, S.today) && !demo ? h("p", { class: "note-line" }, "It's been a while since a backup. ", btn("Save one", backup, "link inline")) : null,
    h("ol", { class: "days" }, dates.map(iso => {
      const d = S.data.days[iso], crash = L.crashOn(S.data, iso);
      const label = [L.formatDate(iso, { weekday: "long", month: "long", day: "numeric" }), crash && "crash day", d ? [d.energy && `energy ${L.choiceText("energy", d.energy)}`, d.acts && d.acts.map(L.actText).join(", "), d.upright && `upright ${L.choiceText("upright", d.upright)} hours`, d.sleep !== undefined && `slept ${d.sleep} hours`, d.headache && `headache ${L.choiceText("headache", d.headache)}`].filter(Boolean).join(", ") : "nothing logged"].filter(Boolean).join(", ");
      return h("li", {}, h("button", { type: "button", class: `day${crash ? " crash" : ""}${d ? "" : " empty"}`, "aria-label": label, key: iso, onclick: () => { S.day = iso; S.view = "today"; S.more = false; S.act = null; render(true); } },
        h("span", { class: "when" }, h("b", {}, L.formatDate(iso, { weekday: "short" })), L.formatDate(iso, { day: "numeric" })),
        d ? h("span", { class: "feel" }, d.energy ? battery(d.energy) : null, d.energy ? L.choiceText("energy", d.energy) : "–") : null,
        d ? h("span", { class: "bars" },
          h("span", { class: "line" }, d.upright ? bar("up", upIndex(d.upright) / 5) : h("span", { class: "bar none" }), h("em", {}, d.upright ? `${L.choiceText("upright", d.upright)} h up` : "–")),
          h("span", { class: "line" }, d.sleep !== undefined ? bar("zz", d.sleep / 24) : h("span", { class: "bar none" }), h("em", {}, d.sleep !== undefined ? `${d.sleep} h sleep` : "–")),
          d.acts ? h("span", { class: "did-line" }, d.acts.map(a => a.name).join(", ")) : null)
          : h("span", { class: "nothing" }, "Nothing logged"),
        h("span", { class: "tags" }, crash ? h("span", { class: "tag" }, "Crash") : null, d?.headache && d.headache !== "no" ? h("span", { class: "tag line" }, "Headache") : null)));
    })),
    crashes.length ? h("section", { class: "crash-list" }, h("h2", {}, "Crashes"), crashes.map(c => h("button", { type: "button", class: "btn soft wide left", onclick: () => crashSheet(c.id), key: c.id }, L.crashTitle(c)))) : null,
  ];
}

// ---------- doctor summary ----------
function summarySheet() {
  const include = { period: false, notes: false, parentNotes: false };
  let period = 14, start = L.addDays(S.today, -13), end = S.today;
  const setPeriod = v => { period = v; if (v !== "custom") { end = S.today; start = L.addDays(end, 1 - v); } refreshSheets(); };
  sheet("Doctor summary", () => {
    const error = L.periodError(start, end, S.today);
    const picker = [
      h("section", { class: "q" }, h("h3", { id: "q-period" }, "Dates to cover"), chips("period", L.PERIODS, v => period === v, setPeriod, { cls: "two", labelledby: "q-period" })),
      period === "custom" ? h("div", { class: "times" },
        h("label", { class: "field" }, h("span", {}, "From"), h("input", { type: "date", max: S.today, value: start, key: "p-start", onchange: e => { start = e.target.value; refreshSheets(); } })),
        h("label", { class: "field" }, h("span", {}, "To"), h("input", { type: "date", max: S.today, value: end, key: "p-end", onchange: e => { end = e.target.value; refreshSheets(); } }))) : null,
    ];
    if (error) return [...picker, h("p", { class: "note-line", role: "alert" }, error)];
    const m = L.summaryModel(S.data, end, L.daysBetween(start, end) + 1, include);
    const toggle = (k, label) => h("label", { class: "check" }, h("input", { type: "checkbox", checked: include[k], onchange: e => { include[k] = e.target.checked; refreshSheets(); }, key: `inc-${k}` }), h("span", {}, label));
    return [
      ...picker,
      h("p", { class: "hint" }, `${m.range}. Check it before you share it.`),
      h("fieldset", {}, h("legend", {}, "Add to the summary"), toggle("notes", "My notes"), toggle("parentNotes", "Parent's notes"), toggle("period", "Menstrual periods")),
      btn(demo ? "Make a sample PDF" : "Share as PDF", async () => {
        try {
          const blob = pagesToPDF(drawSummary(demo ? { ...m, title: "Day Log summary: SAMPLE, invented entries" } : m));
          if (await shareFile(blob, `day-log-${start}-to-${end}.pdf`) === "saved") toast("PDF saved to downloads");
        } catch { toast("The PDF couldn't be made. Please try again."); }
      }, "btn main wide"),
      h("dl", { class: "facts" }, m.facts.map(([k, v]) => [h("dt", {}, k), h("dd", {}, v)])),
      m.activities.length ? [h("h3", {}, "What she did"), h("ul", {}, m.activities.map(([name, days, time, drain]) => h("li", {}, h("b", {}, name), `: ${L.plural(+days, "day")}`, time !== "–" ? `, ${time}` : "", drain !== "–" ? `. Drain: ${drain}` : "")))] : null,
      m.crashes.length ? [h("h3", {}, "Crashes"), m.crashes.map(c => h("p", {}, c.title))] : null,
      m.details.map(([t, lines]) => [h("h3", {}, t), lines.map(l => h("p", { class: "hint" }, l))]),
      m.notes.length ? [h("h3", {}, "Notes"), m.notes.map(n => h("p", { class: "hint" }, n))] : null,
      h("p", { class: "hint" }, "The PDF also has a day-by-day table and the three days before each crash."),
    ];
  });
}

// ---------- sheets ----------
const sheets = [];
function sheet(title, build, { onclose, closeLabel = "Close" } = {}) {
  const body = h("div", { class: "sheet-body" });
  const id = `sheet-${Date.now()}-${sheets.length}`;
  const dlg = h("dialog", { "aria-labelledby": id });
  const close = () => dlg.close();
  const entry = { dlg, draw: () => keepFocus(dlg, () => body.replaceChildren(...[build(close)].flat(9).filter(Boolean))) };
  dlg.append(h("div", { class: "sheet-head" }, h("h2", { id, tabindex: "-1" }, title), btn(closeLabel, close, "link")), body);
  dlg.addEventListener("close", () => {
    if (toastBox.parentElement === dlg) document.body.append(toastBox);
    sheets.splice(sheets.indexOf(entry), 1); dlg.remove(); onclose?.();
  });
  document.body.append(dlg);
  sheets.push(entry);
  entry.draw();
  dlg.showModal();
  dlg.querySelector("h2").focus();
  return entry;
}
const refreshSheets = () => sheets.forEach(s => s.draw());

function helpSheet() {
  sheet("When to get help", () => [
    h("p", {}, h("b", {}, "Tell a parent or another adult right away. "), "Nobody is watching this app, so it can't alert anyone."),
    h("div", { class: "pair" }, h("a", { class: "btn main", href: "tel:911" }, "Call 911"), h("a", { class: "btn", href: "tel:988" }, "Call 988"), h("a", { class: "btn", href: "sms:988" }, "Text 988")),
    HELP.map(g => h("section", { class: `card help-${g.level}` }, h("h3", {}, g.title), g.intro ? h("p", {}, g.intro) : null, h("ul", {}, g.items.map(i => h("li", {}, i))))),
    h("p", { class: "hint" }, "Any new or changed symptom is worth a call. Not every bad day is a crash. If you're worried and it isn't on this list, call anyway."),
  ]);
}

function parentSheet() {
  sheet("Parent's note", () => [
    h("p", { class: "hint" }, `For ${L.formatDate(S.day, { weekday: "long", month: "long", day: "numeric" })}. It will be labeled as a parent's note.`),
    textBox("parentNote", "What did you notice?", "For example: quiet after lunch, lay down at 2"),
  ], { closeLabel: "Done", onclose: () => render() });
}

const setting = change => { commit({ ...S.data, settings: { ...S.data.settings, ...change } }); refreshSheets(); };
const lookPicker = () => [h("div", { class: "looks", role: "group", "aria-label": "Look" }, Object.entries(L.LOOKS).map(([k, name]) =>
  h("button", { type: "button", class: `look look-${k}`, "aria-pressed": String(S.data.settings.look === k), key: `look-${k}`, onclick: () => setting({ look: k }) }, h("i", { "data-look": k, "data-shade": shade() }), h("span", {}, name)))),
  chips("shade", Object.entries(L.SHADES), v => S.data.settings.shade === v, v => setting({ shade: v }), { cls: "three", label: "Light or dark" })];

function settingsSheet() {
  sheet("Settings", close => {
    const d = S.data, active = L.detailOn(d, S.today);
    return [
      h("h3", {}, "Look"), lookPicker(),
      h("h3", {}, "Text size"),
      chips("text", Object.entries(L.TEXT_SIZES), v => d.settings.text === v, v => setting({ text: v }), { cls: "two", label: "Text size" }),
      h("p", { class: "hint" }, "This is on top of the Text Size set for the whole phone."),
      h("h3", {}, "My activities"),
      btn("Edit my list", activityListSheet, "btn soft wide"),
      h("h3", {}, "My crash plan"),
      btn("Edit my plan", planSheet, "btn soft wide"),
      h("h3", {}, "Two-week detail"),
      h("p", { class: "hint" }, active ? `${L.SETS[active]} questions are on until ${L.formatDate(d.detail.end)}. Picking another replaces them.` : "A few extra questions before an appointment. They stop by themselves after 14 days. Don't wait to finish this before calling the doctor."),
      chips("set", Object.entries(L.SETS), v => active === v, v => { commit(active === v ? L.stopDetail(S.data) : L.startDetail(S.data, v, S.today)); refreshSheets(); }, { cls: "three", label: "Two-week detail" }),
      h("h3", {}, "Period marker"),
      h("label", { class: "check" }, h("input", { type: "checkbox", checked: d.settings.period, key: "period-on", onchange: e => { commit({ ...S.data, settings: { ...S.data.settings, period: e.target.checked } }); refreshSheets(); } }), h("span", {}, "Show it under More")),
      h("h3", {}, "Backup"),
      h("p", { class: "hint" }, `${d.settings.lastBackup ? `Last backup: ${L.formatDate(d.settings.lastBackup)}. ` : "No backup yet. "}A backup is a file anyone who opens it can read. In iCloud Drive, a copy is stored with Apple.`),
      btn("Save a backup", backup, "btn soft wide"),
      h("label", { class: "btn soft wide file" }, "Restore from a backup", h("input", { type: "file", accept: ".json,.txt,application/json,text/plain", onchange: e => restore(e.target), key: "restore" })),
      h("h3", {}, "Privacy"),
      h("p", { class: "hint" }, "What you log stays on this phone unless you share a summary or save a backup. No account, no tracking. Anyone who can unlock this phone can open this app."),
      btn("Delete everything", deleteSheet, "link danger"),
      h("p", { class: "hint" }, `Version ${APP_VERSION}. The app looks for a new one each time it's opened online.`),
      updateNote(),
      demo ? h("p", {}, h("a", { href: location.pathname }, "Leave the sample")) : h("p", {}, h("a", { href: "?sample" }, "Look around with sample entries")),
    ];
  });
}

function planSheet() {
  const save = (k, v) => { S.data = { ...S.data, plan: { ...S.data.plan, [k]: v } }; persist(); };
  sheet("My crash plan", () => [
    h("p", { class: "hint" }, "Write it on a better day, so you don't have to think on a bad one. One step per line. Change anything."),
    h("label", { class: "field" }, h("span", {}, "What helps"), h("textarea", { rows: 7, maxlength: 2000, value: S.data.plan.steps, oninput: e => save("steps", e.target.value), key: "steps" })),
    h("label", { class: "field" }, h("span", {}, "My early signs to stop"), h("textarea", { rows: 2, maxlength: 500, value: S.data.plan.signs, placeholder: "For example: eyes get tired, voice gets quiet", oninput: e => save("signs", e.target.value), key: "signs" })),
  ], { closeLabel: "Done", onclose: () => render() });
}

async function backup() {
  if (demo) return toast("This is the sample, so there's nothing to back up");
  const result = await shareFile(new Blob([JSON.stringify(S.data, null, 1)], { type: "application/json" }), `day-log-backup-${S.today}.json`);
  if (result === "cancelled") return;
  commit({ ...S.data, settings: { ...S.data.settings, lastBackup: S.today } }, { message: result === "saved" ? "Backup saved to downloads" : "Backup shared" });
  refreshSheets();
}

async function restore(input) {
  const file = input.files[0];
  input.value = "";
  if (!file) return;
  let next;
  try { next = L.parseBackup(await file.text(), S.today); } catch (e) { return toast(e.message); }
  sheet("Replace with this backup?", close => [
    h("p", {}, h("b", {}, "Backup: "), L.describeData(next)), h("p", {}, h("b", {}, "On this phone now: "), L.describeData(S.data)),
    h("p", { class: "hint" }, "Everything on this phone will be replaced."),
    btn("Replace", () => { close(); S.view = "today"; commit({ ...next, settings: { ...next.settings, welcomed: true } }, { message: "Backup restored", undo: true }); refreshSheets(); }, "btn main wide"),
    btn("Keep what I have", close, "btn soft wide"),
  ]);
}

function deleteSheet() {
  sheet("Delete everything?", close => [
    h("p", {}, "This removes every entry, crash and note from this phone. It can't be undone. Backups you saved somewhere else stay there."),
    btn("Delete everything", async () => {
      try { await store.clear(); } catch { return toast("It couldn't be deleted. Please try again."); }
      S.data = L.emptyData(); S.view = "today"; S.day = S.today;
      [...sheets].reverse().forEach(s => s.dlg.close());
      render(true); if (demo) S.data.settings.welcomed = true; else welcome();
    }, "btn danger-btn wide"),
    btn("Keep it", close, "btn soft wide"),
  ]);
}

function welcome() {
  const done = () => { if (!S.data.settings.welcomed) commit({ ...S.data, settings: { ...S.data.settings, welcomed: true } }); };
  sheet("Hi. Pick a look.", close => [
    lookPicker(),
    h("p", {}, "You can change it any time. Every question is optional, and one tap is enough on a bad day."),
    h("p", { class: "hint" }, "What you log stays on this phone. Nobody is watching it, so tell a parent about anything under \"When to get help\"."),
    btn("Start", close, "btn main wide"),
  ], { onclose: done, closeLabel: "Skip" });
}

// ---------- drawing ----------
function keepFocus(root, draw) {
  const was = document.activeElement;
  const key = root.contains(was) ? was.dataset.key : null;
  draw();
  if (key && !was.isConnected) root.querySelector(`[data-key="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
}

function dock() {
  const tab = (view, label, ic) => h("button", { type: "button", class: "tab", "aria-current": S.view === view ? "page" : undefined, key: `tab-${view}`, onclick: () => { S.view = view; S.act = null; if (view === "today") S.day = S.today; else S.lookEnd = S.today; render(true); } }, ic(), h("span", {}, label));
  return h("nav", { class: "dock", "aria-label": "Main" }, tab("today", "Today", ICONS.today),
    h("button", { type: "button", class: "crash-btn", onclick: pressCrash, key: "crash" }, ICONS.crash(), h("span", {}, L.openCrash(S.data) ? "My crash plan" : "I'm in a crash")), tab("look", "Look back", ICONS.look));
}

const phoneIsLight = matchMedia("(prefers-color-scheme: light)");
// Her choice for everything except the crash screen, which is always dark.
const shade = () => S.view === "crash" ? "dark" : S.data.settings.shade !== "auto" ? S.data.settings.shade : phoneIsLight.matches ? "light" : "dark";
function paint(look) {
  const root = document.documentElement;
  Object.assign(root.dataset, { look, shade: shade() });
  // The stylesheet starts from the iPhone's own Text Size. Her choice here scales that, and everything is sized from it.
  root.style.fontSize = "";
  const phone = parseFloat(getComputedStyle(root).fontSize), size = phone * { small: .9, medium: 1, large: 1.2, xl: 1.4 }[S.data.settings.text];
  if (size !== phone) root.style.fontSize = `${size < phone ? Math.max(size, Math.min(phone, 14)) : Math.max(phone, Math.min(size, 30))}px`;
  root.toggleAttribute("data-roomy", innerWidth / parseFloat(getComputedStyle(root).fontSize) < 20);
}

function render(top = false) {
  paint(S.data.settings.look);
  keepFocus(document.body, () => {
    const content = S.view === "crash" ? crashView() : S.view === "look" ? lookView() : todayView();
    app.replaceChildren(
      demo ? h("p", { class: "banner" }, "Sample entries. Nothing here is saved. ", h("a", { href: location.pathname }, "Leave")) : "",
      S.saveError ? h("p", { class: "banner bad", role: "alert" }, "Not saved. This phone's storage isn't working. ", btn("Try again", persist, "link inline")) : "",
      h("main", { class: `view-${S.view}` }, content), S.view === "crash" ? "" : dock());
    document.body.classList.toggle("crash-mode", S.view === "crash");
  });
  if (top) { scrollTo(0, 0); app.querySelector("h1")?.focus({ preventScroll: true }); }
}

function installPage() {
  paint(S.data.settings.look);
  app.replaceChildren(h("main", { class: "install" }, h("h1", {}, "Put Day Log on the Home Screen"),
    h("p", {}, "It has to live there so entries are kept in one place."),
    h("ol", {}, h("li", {}, "In Safari, tap the Share button (the square with an arrow). If you don't see it, tap the three dots first, then Share."), h("li", {}, "Scroll down and tap Add to Home Screen."), h("li", {}, "If you see Open as Web App, keep it on. Then tap Add."), h("li", {}, "Open Day Log from the Home Screen.")),
    h("a", { class: "btn wide", href: "?sample" }, "Look around with sample entries first")));
}

// Every sheet in the app is a <dialog>, which iPhones have had since iOS 15.4.
function updatePage() {
  paint(S.data.settings.look);
  app.replaceChildren(h("main", { class: "install" }, h("h1", {}, "This iPhone needs an update first"),
    h("p", {}, "Day Log needs iOS 15.4 or newer."),
    h("ol", {}, h("li", {}, "Open Settings, then General, then Software Update."), h("li", {}, "Install the update."), h("li", {}, "Open Day Log again."))));
}

// Updates replace the app's files only. Entries are kept separately in the phone's storage.
let newVersion = null;
const updateNote = () => newVersion && !demo ? h("p", { class: "note-line" }, "A new version is ready. Your entries stay as they are. ", btn("Update now", updateNow, "link inline")) : null;
async function updateNow() {
  await persist();
  navigator.serviceWorker.addEventListener("controllerchange", () => location.reload(), { once: true });
  newVersion.postMessage("update");
}

function checkDay() {
  const now = todayNow();
  if (now === S.today) return;
  if (S.day === S.today && document.visibilityState === "visible" && !sheets.length) S.day = now;
  if (S.lookEnd === S.today) S.lookEnd = now;
  S.today = now;
  render();
}

async function start() {
  if (!window.HTMLDialogElement?.prototype.showModal) return updatePage();
  if (isIOS && !installed && !demo) return installPage();
  try {
    const saved = await store.load();
    if (demo) S.data = L.sampleData(S.today);
    else if (saved) S.data = L.readData(saved, S.today);
  } catch (e) {
    // Never start fresh on top of data that couldn't be read.
    app.replaceChildren(h("main", { class: "install" }, h("h1", {}, "Your entries couldn't be opened"), h("p", {}, "Nothing was changed or deleted. Close the app fully and open it again. If this keeps happening, keep the app installed and ask for help before restoring a backup."), h("p", { class: "hint" }, String(e?.message || e))));
    return;
  }
  if (L.openCrash(S.data)) S.view = "crash";
  render();
  if (!S.data.settings.welcomed) welcome();
  if (!demo) navigator.storage?.persist?.().catch(() => {});
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") { paint(S.data.settings.look); checkDay(); } });
  setInterval(checkDay, 60000);
  phoneIsLight.addEventListener("change", () => { paint(S.data.settings.look); refreshSheets(); });
}

// On a developer's own computer the offline copy only gets in the way, unless a test asks for it.
if ("serviceWorker" in navigator && (!["localhost", "127.0.0.1"].includes(location.hostname) || params.has("sw"))) {
  navigator.serviceWorker.register("sw.js").then(reg => {
    const look = () => { if (reg.waiting && navigator.serviceWorker.controller && newVersion !== reg.waiting) { newVersion = reg.waiting; if (app.querySelector("main:not(.install)")) render(); refreshSheets(); } };
    reg.addEventListener("updatefound", () => reg.installing?.addEventListener("statechange", look));
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") reg.update().catch(() => {}); });
    look();
  }).catch(() => {});
}
start();

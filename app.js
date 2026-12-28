import * as L from "./logic.js";
import { phoneStore, sampleStore } from "./store.js";
import { drawSummary, pagesToPDF, shareFile } from "./report.js";
import { HELP } from "./help.js";
import { shrinkPhoto, tintPhoto } from "./photo.js";

const params = new URLSearchParams(location.search);
const demo = params.has("sample");
const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const installed = navigator.standalone === true || matchMedia("(display-mode: standalone)").matches;
const store = demo ? sampleStore() : phoneStore();
const todayNow = () => L.toISO(new Date());
const APP_VERSION = "21"; // Same number as VERSION in sw.js.
const newId = () => `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

const S = { data: L.emptyData(), today: todayNow(), day: todayNow(), view: "today", lookEnd: todayNow(), span: 14, everyDay: false, actsOpen: false, more: false, photo: null, saveError: false };
const app = document.getElementById("app");
const live = document.getElementById("live");
const toastBox = document.getElementById("toast");

// ---------- small helpers ----------
function h(tag, props = {}, ...kids) {
  const el = tag === "svg" || tag === "path" || tag === "circle" ? document.createElementNS("http://www.w3.org/2000/svg", tag) : document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "value" && tag !== "option") el.value = v;
    else if (k === "key") el.dataset.key = v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  el.append(...kids.flat(9).filter(k => k !== null && k !== undefined && k !== false));
  return el;
}
const btn = (label, onclick, cls = "btn", extra = {}) => h("button", { type: "button", class: cls, onclick, key: extra.key || label, ...extra }, label);
const icon = (...paths) => h("svg", { viewBox: "0 0 24 24", "aria-hidden": "true", class: "icon" }, paths.map(d => h("path", { d })));
const ICONS = {
  back: () => icon("M15 5l-7 7 7 7"), next: () => icon("M9 5l7 7-7 7"), down: () => icon("M5 9l7 7 7-7"),
  gear: () => icon("M4 7h10M18 7h2M4 17h2M10 17h10M16 5v4M8 15v4"), heart: () => icon("M12 20s-7.5-4.7-7.5-10.2A4.1 4.1 0 0 1 12 7.4a4.1 4.1 0 0 1 7.5 2.4C19.5 15.3 12 20 12 20z"),
  energy: () => icon("M13 3L6 13.5h5L10 21l8-11h-5.4z"), moon: () => icon("M19.5 14.2A8 8 0 1 1 10 4.3a6.4 6.4 0 0 0 9.5 9.9z"), did: () => icon("M4.5 7l2 2 3-3.5M13 7.5h7M4.5 16l2 2 3-3.5M13 16.5h7"),
  body: () => icon("M12 6.6a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM6 10.5h12M12 10.5v5M12 15.5l-3 6M12 15.5l3 6"), more: () => icon("M5 12h.01M12 12h.01M19 12h.01"),
  today: () => icon("M5 6h14v13H5zM5 10h14M9 4v4M15 4v4"), look: () => icon("M5 19v-6M12 19V6M19 19v-9"),
  crash: () => icon("M4 9c5 0 5 8 10 8h6M16 13l4 4-4 4"),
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

function chips(name, options, isOn, onPick, { cls = "", mark, labelledby, label, names } = {}) {
  return h("div", { class: `chips ${cls}`, role: "group", "aria-labelledby": labelledby, "aria-label": label },
    options.map(([value, text]) => h("button", {
      type: "button", class: "chip", "aria-pressed": String(isOn(value)), key: `${name}:${value}`, onclick: () => onPick(value), "aria-label": names?.(value, text),
    }, mark ? mark(value) : null, names ? null : h("span", {}, text))));
}

function question(field, title, { hint, cls } = {}) {
  const id = `q-${field}`;
  const value = S.data.days[S.day]?.[field];
  return h("section", { class: "q" }, h("h3", { id }, title), hint ? h("p", { class: "hint" }, hint) : null,
    chips(field, L.CHOICES[field], v => value === v, v => pick(field, v), { cls, labelledby: id }));
}

const hoursText = v => (Number.isInteger(v) ? `${v} h` : `${Math.floor(v)}\u00bd h`);

// The number is a real menu, so the iPhone shows its own wheel: one tap and a flick, or half-hour steps on either side.
function hoursRow(field, title, start, hint) {
  const value = S.data.days[S.day]?.[field], blank = value === undefined, id = `q-${field}`;
  const save = v => commit(L.setField(S.data, S.day, field, v));
  const step = (by, label, sign, key) => h("button", { type: "button", class: "step", "aria-label": `${title}: ${label}`, key: `${field}-${key}`, onclick: () => save(blank ? start : Math.min(24, Math.max(0, value + by))) }, sign);
  return h("section", { class: "q" }, h("div", { class: "hours" }, h("h3", { id }, title),
    h("div", { class: "stepper" }, step(-0.5, "half an hour less", "\u2212", "less"),
      h("select", { "aria-labelledby": id, class: blank ? "blank" : "", key: field, onchange: e => save(e.target.value === "" ? undefined : +e.target.value) },
        h("option", { value: "", selected: blank }, "Not set"), Array.from({ length: 49 }, (_, i) => i / 2).map(v => h("option", { value: v, selected: v === value }, hoursText(v)))),
      step(0.5, "half an hour more", "+", "more"))),
    hint ? h("p", { class: "hint" }, hint) : null);
}

// For longer lists. One answer: a real menu, so the iPhone shows its own picker.
const menu = (key, options, value, onPick, { empty, ...rest }) => h("span", { class: "pick" },
  h("select", { class: value === undefined ? "blank" : "", key, onchange: e => onPick(e.target.value || undefined), ...rest },
    empty ? h("option", { value: "", selected: value === undefined }, empty) : null, options.map(([v, text]) => h("option", { value: v, selected: v === value }, text))), ICONS.down());

// Several answers: a closed row that shows what's chosen, and opens into a list with boxes to tick.
function tickList(key, options, chosen, { open, onOpen, onPick, text, empty = "Choose or type your own", labelledby }, ...more) {
  return h("div", { class: "ticks" },
    h("button", { type: "button", class: "ticks-btn", "aria-expanded": String(open), "aria-labelledby": `${labelledby} ${key}-now`, onclick: onOpen, key: `${key}-open` }, h("span", { id: `${key}-now`, class: text ? "" : "blank" }, text || empty), ICONS.down()),
    open ? h("div", { class: "ticks-list", role: "group", "aria-labelledby": labelledby }, more,
      options.map(([v, name]) => h("label", { class: "check" }, h("input", { type: "checkbox", checked: chosen.includes(v), key: `${key}:${v}`, onchange: () => onPick(v) }), h("span", {}, name))),
      btn("Done", onOpen, "btn soft wide", { key: `${key}-close` })) : null);
}

// Typing saves on each keystroke without redrawing, so the keyboard and cursor stay put.
function quietSave(field, value) { S.data = L.setField(S.data, S.day, field, value); persist(); }
const textBox = (field, label, placeholder) => h("label", { class: "field" }, h("span", {}, label),
  h("textarea", { rows: 3, maxlength: 1000, placeholder, key: field, value: S.data.days[S.day]?.[field] || "", oninput: e => quietSave(field, e.target.value) }));
const timeBox = (field, label) => h("label", { class: "field time" }, h("span", {}, label),
  h("input", { type: "time", key: field, value: S.data.days[S.day]?.[field] || "", onchange: e => quietSave(field, e.target.value) }));

// ---------- Today ----------
function art(low = "") {
  const bg = background(), look = bg === "match" ? S.data.settings.look : bg;
  if (look === "photo" || look === "none") return null;
  const wrap = h("div", { class: `art${low}${S.data.settings.bgStrength === "clear" ? " clear" : ""}`, "data-art": look, "aria-hidden": "true" });
  const s = h("svg", { viewBox: "0 0 390 150", preserveAspectRatio: "xMaxYMin slice" });
  const p = (d, cls) => h("path", { d, class: cls });
  const c = (cx, cy, r, cls) => h("circle", { cx, cy, r, class: cls });
  if (look === "night") s.append(p("M284 20a28 28 0 1 0 25 41a23 23 0 0 1-25-41z", "a1"), ...[[40, 30, 1.6], [96, 58, 1.2], [150, 24, 1.8], [206, 70, 1.3], [246, 34, 1.5], [286, 92, 1.2], [372, 108, 1.5], [120, 104, 1.1]].map(x => c(...x, "a2")));
  if (look === "journal") s.setAttribute("viewBox", "44 0 390 150"), s.append(p("M330 140C326 96 336 58 364 22", "a3"), ...["M334 100c-24-4-34-18-34-32 20 0 33 12 34 32z", "M341 70c-20-6-27-20-25-34 17 3 27 16 25 34z", "M337 112c20-2 33-12 38-28-20-3-35 9-38 28z", "M346 76c16-3 27-12 31-25-16-2-28 7-31 25z"].map(d => p(d, "a1")));
  if (look === "pink") {
    const flower = (x, y, r) => [0, 72, 144, 216, 288].map(a => c(x + r * Math.sin(a * Math.PI / 180), y - r * Math.cos(a * Math.PI / 180), r * .82, "a1")).concat(c(x, y, r * .42, "a2"));
    s.append(...flower(322, 24, 15), ...flower(276, 14, 7), ...flower(368, 22, 8), ...flower(36, 26, 10), ...flower(78, 12, 5), c(236, 26, 3, "a1"), c(122, 24, 3, "a1"), c(180, 14, 2.5, "a1"));
  }
  if (look === "dusk") s.append(c(312, 88, 32, "a1"), p("M0 124c60-16 120-16 190-3s140 7 200-10v40H0z", "a2"), p("M0 138c80-12 160-7 230 0s110 3 160-5v18H0z", "a3"));
  wrap.append(s);
  return wrap;
}

// Her photo is only used while it's actually on this phone; a restored backup may name one that isn't.
const background = () => (S.data.settings.bg === "photo" && !S.photo ? "match" : S.data.settings.bg);

const helpBtn = () => h("button", { type: "button", class: "help", onclick: helpSheet, "aria-label": "Get help: when to get help, and who to call", key: "help" }, ICONS.heart(), h("span", {}, "Get help"));
const cardTitle = (ic, id, title) => h("h2", { id }, h("i", { class: "badge", "aria-hidden": "true" }, ICONS[ic]()), title);

// Always at the top of Today, and it stays there while she scrolls. One tap marks this day; the next day it asks again.
function actionRow() {
  const now = S.day === S.today, here = L.crashOn(S.data, S.day), again = !L.startsCrash(S.data, S.day);
  const [label, more, act] = here ? ["Crash day", now ? "Open" : "Details", now ? openCrashView : () => crashSheet(S.day)]
    : now ? [again ? "I still have a crash" : "I have a crash", null, pressCrash] : ["Add a crash on this day", null, addPastCrash];
  return h("div", { class: "actions" },
    h("button", { type: "button", class: `crash-btn${here ? " on" : ""}`, onclick: act, key: "crash" }, ICONS.crash(), h("span", {}, label), more ? h("em", {}, more) : null), helpBtn());
}

function energyCard(day) {
  return h("section", { class: "card" },
    h("div", { class: "row" }, cardTitle("energy", "q-energy", S.day === S.today ? "Energy today" : "Energy"), h("output", { class: day.energy ? "" : "blank" }, day.energy ? L.choiceText("energy", day.energy) : "Not set")),
    chips("energy", L.CHOICES.energy, v => day.energy === v, v => pick("energy", v), { cls: "energy", mark: battery, labelledby: "q-energy", names: (v, text) => `${text}, ${v} of 5` }),
    h("div", { class: "ends", "aria-hidden": "true" }, h("span", {}, "Almost none"), h("span", {}, "Lots")),
    day.energy === 1 ? h("p", { class: "enough", role: "status" }, "Saved. That's enough.") : null);
}

function todayView() {
  const day = S.data.days[S.day] || {};
  const set = L.detailOn(S.data, S.day);
  const goto = n => { S.day = L.addDays(S.day, n); S.more = S.actsOpen = false; render(); };
  return [
    h("header", { class: "head" }, art(),
      h("div", { class: "date" },
        h("button", { type: "button", class: "round", onclick: () => goto(-1), "aria-label": "Day before", key: "prev" }, ICONS.back()),
        h("div", {}, h("h1", { tabindex: "-1" }, dayName(S.day)), h("p", {}, L.formatDate(S.day, { weekday: "long", month: "long", day: "numeric" }))),
        h("button", { type: "button", class: "round", onclick: () => goto(1), "aria-label": "Day after", disabled: S.day >= S.today, key: "next" }, ICONS.next()))),
    actionRow(),
    energyCard(day),
    h("section", { class: "card", "aria-labelledby": "t-sleep" }, cardTitle("moon", "t-sleep", "Sleep"),
      hoursRow("sleep", "Hours, with naps", L.lastSleep(S.data, S.day)),
      question("wake", "How did you feel after getting up?", { cls: "four" })),
    activityQuestion(day),
    h("section", { class: "card", "aria-labelledby": "t-body" }, cardTitle("body", "t-body", "Body"),
      question("headache", "Headache?", { cls: "three" }),
      day.headache && day.headache !== "no" ? h("div", { class: "follow" }, question("painMed", "Pain medicine for it?", { cls: "two" })) : null,
      question("upright", "About how many hours upright?", { cls: "five short", hint: "Sitting with feet on the floor, standing or walking" })),
    set ? detailCard(set) : null,
    h("section", { class: "card more" },
      h("button", { type: "button", class: "more-btn", "aria-expanded": String(S.more), onclick: () => { S.more = !S.more; render(); }, key: "more" }, h("i", { class: "badge", "aria-hidden": "true" }, ICONS.more()), S.more ? "Less" : "More", S.more ? null : h("span", {}, moreHint(day))),
      S.more ? moreBody() : null),
    updateNote(),
  ];
}

// ---------- activities ----------
const QUICK_MINS = [[10, "10 min"], [30, "30 min"], [60, "1 h"], [120, "2 h"], [240, "4 h"]];

// A short list is quickest as buttons. A longer one would fill the screen, so it opens on request.
const BUTTONS_UP_TO = 6;

function activityQuestion(day) {
  const acts = day.acts || [], list = S.data.activities;
  const tap = id => {
    const had = acts.find(a => a.id === id);
    commit(L.toggleAct(S.data, S.day, list.find(a => a.id === id)), had && (had.mins || had.drain) ? { message: `${had.name} removed`, undo: true } : {});
  };
  const names = list.map(a => [a.id, a.name]), done = acts.map(a => a.id);
  const add = cls => h("button", { type: "button", class: cls, onclick: () => addActivitySheet(true), key: "act-add" }, "+ Add my own");
  let group;
  if (list.length > BUTTONS_UP_TO) {
    group = tickList("act", names, done, { open: S.actsOpen, onOpen: () => { S.actsOpen = !S.actsOpen; render(); }, onPick: tap, text: done.length ? `${done.length} chosen` : "", empty: "Choose what you did", labelledby: "q-acts" }, add("btn soft wide"));
  } else {
    group = chips("act", names, id => done.includes(id), tap, { labelledby: "q-acts" });
    group.append(add("chip add"));
  }
  return h("section", { class: "card", "aria-labelledby": "q-acts" },
    h("div", { class: "row" }, cardTitle("did", "q-acts", "What I did"), btn("Edit list", activityListSheet, "link inline")), group,
    acts.length ? h("div", { class: "acts" }, acts.map(activityRow)) : null,
    acts.length || day.tooMuch ? question("tooMuch", "Did you do more than you had energy for?", { cls: "three" }) : null);
}

// Time and drain open in a sheet, so choosing an activity never pushes the rest of the page around.
const activityRow = a => h("button", { type: "button", class: "act", key: `row-${a.id}`, onclick: () => activitySheet(a.id, a.name) },
  h("b", {}, a.name), h("span", {}, [a.mins && L.minsText(a.mins), a.drain && `drain: ${L.labelOf(L.DRAIN, a.drain).toLowerCase()}`].filter(Boolean).join(" \u00b7 ") || "Add time and drain", ICONS.next()));

function activitySheet(id, name) {
  sheet(name, close => {
    const a = S.data.days[S.day]?.acts?.find(x => x.id === id);
    if (!a) return [];
    const set = change => { commit(L.updateAct(S.data, S.day, id, change)); refreshSheets(); };
    const step = (up, sign, label) => h("button", { type: "button", class: "step", "aria-label": label, key: `mins-${up}`, onclick: () => set({ mins: L.stepMins(a.mins, up) }) }, sign);
    return [
      h("section", { class: "q" }, h("div", { class: "time-row" }, h("h3", { id: "act-time" }, "How long?"), step(false, "\u2212", "Less time"), h("output", { class: a.mins ? "" : "blank" }, a.mins ? L.minsText(a.mins) : "Not set"), step(true, "+", "More time")),
        chips("mins", QUICK_MINS, v => a.mins === v, v => set({ mins: a.mins === v ? undefined : v }), { cls: "five", labelledby: "act-time" })),
      h("section", { class: "q" }, h("h3", { id: "act-drain" }, "How much did it drain you?"),
        chips("drain", L.DRAIN, v => a.drain === v, v => set({ drain: a.drain === v ? undefined : v }), { cls: "four", labelledby: "act-drain" })),
      btn("Remove from this day", () => { close(); commit(L.toggleAct(S.data, S.day, a), { message: `${a.name} removed`, undo: true }); }, "link"),
    ];
  }, { closeLabel: "Done" });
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
    hoursRow("rest", "Rest while awake", 2, "Lying back, feet up, little light, noise or screen"),
    question("school", "School day", { cls: "two" }),
    textBox("note", "My note", "Only you see this unless you share it"),
    btn(day.parentNote ? "Parent's note: added" : "Add a parent's note", parentSheet, "btn soft wide", { key: "parent" }));
}

function detailCard(set) {
  const left = L.daysBetween(S.day, S.data.detail.end) + 1;
  const body = {
    sleep: () => [h("div", { class: "times" }, timeBox("inBed", "To bed"), timeBox("asleep", "Fell asleep"), timeBox("awake", "Woke"), timeBox("gotUp", "Got up")),
      hoursRow("naps", "Naps, total", 1), question("dozed", "Dozed off without meaning to?", { cls: "two" }), question("drained", "Drained, even if not sleepy?", { cls: "three" })],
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
  return h("div", { class: "q" }, h("h3", {}, "Medicine taken"),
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
function openCrashView() { S.view = "crash"; render(true); }

function pressCrash() {
  S.data = L.setCrash(S.data, S.today);
  persist();
  openCrashView();
}

function addPastCrash() {
  commit(L.setCrash(S.data, S.day), { message: "Crash added", undo: true });
  crashSheet(S.day);
}

function takeCrashOff(iso) {
  if (S.view === "crash") S.view = "today";
  commit(L.removeCrash(S.data, iso), { message: "Crash removed", undo: true });
}

function crashView() {
  const c = L.crashOn(S.data, S.today);
  if (!c) { S.view = "today"; return todayView(); }
  const lines = S.data.plan.steps.split("\n").map(s => s.trim()).filter(Boolean);
  const leave = () => { S.view = "today"; S.day = S.today; render(true); };
  return h("div", { class: "crash-page" },
    h("div", { class: "top" }, helpBtn()),
    h("h1", { tabindex: "-1" }, "Crash saved for today"),
    h("p", { class: "hint" }, "If you still have one tomorrow, just tap the button again."),
    h("div", { class: "crash-actions" },
      btn(L.hasCrashDetails(c) ? "Change the details" : "Add details (can wait)", () => crashSheet(S.today), "btn soft wide", { key: "crash-details" }),
      btn("Back to Today", leave, "btn soft wide", { key: "leave" }),
      btn("I pressed this by mistake", () => takeCrashOff(S.today), "link quiet")),
    h("section", { class: "card" }, h("h2", { class: "rest" }, "Rest now."),
    lines.length ? h("ul", { class: "plan" }, lines.map(l => h("li", {}, l))) : h("p", { class: "hint" }, "No plan written yet. You can add one in Settings on a better day."),
    h("p", { class: "hint" }, "New or different symptoms need a doctor, not a plan.")));
}

// Everything she can say about one crash day, whenever she feels like it. Each answer saves by itself.
// Only the first day in a row asks how it started; after that, just how bad the day was.
function crashSheet(iso) {
  const today = iso === S.today;
  let listOpen = false;
  sheet(today ? "Today's crash" : `Crash on ${L.formatDate(iso)}`, close => {
    const c = L.crashOn(S.data, iso);
    if (!c) return [];
    const save = change => { commit(L.updateCrash(S.data, iso, change)); refreshSheets(); };
    const around = c.around || [], begins = L.startsCrash(S.data, iso) || c.part || c.time || c.around || c.other;
    return [
      h("p", { class: "hint" }, "All of this is optional, and it saves as you go."),
      h("section", { class: "q" }, h("h3", { id: "c-worst" }, today ? "How bad has it been today?" : "How bad was it that day?"),
        h("div", { class: "levels", role: "group", "aria-labelledby": "c-worst" }, L.CRASH_WORST.map(([v, title, text]) =>
          h("button", { type: "button", class: "level", "aria-pressed": String(c.worst === v), key: `worst:${v}`, onclick: () => save({ worst: c.worst === v ? undefined : v }) },
            h("i", { class: "dots", "aria-hidden": "true" }, [1, 2, 3, 4].map(n => h("b", { class: n <= v ? "full" : "" }))), h("span", {}, h("b", {}, title), h("small", {}, text))))),
        c.worst === 4 ? h("p", { class: "note-line" }, "If you can't manage eating, drinking or the bathroom, tell a parent now. ", btn("When to get help", helpSheet, "link inline", { key: "worst-help" })) : null),
      h("section", { class: "q" }, h("h3", { id: "c-lasted" }, today ? "How much of the day has it lasted?" : "How much of the day did it last?"),
        chips("lasted", L.CRASH_LASTED, v => c.lasted === v, v => save({ lasted: c.lasted === v ? undefined : v }), { cls: "two", labelledby: "c-lasted" })),
      begins ? [
        h("section", { class: "q" }, h("h3", { id: "c-start" }, "When did it start?"),
          h("div", { class: "exact" }, h("label", { class: "field" }, h("span", {}, "Part of the day"), menu("part", L.CRASH_PARTS, c.part, v => save({ part: v }), { empty: "Choose" })),
            h("label", { class: "field time" }, h("span", {}, "Or exact time"), h("input", { type: "time", value: c.time || "", onchange: e => save({ time: e.target.value || undefined }), key: "c-time" })),
            today && !c.time && !c.part ? btn("Just now", () => save({ time: new Date().toTimeString().slice(0, 5) }), "btn soft") : null)),
        h("section", { class: "q" }, h("h3", { id: "c-around" }, "What was going on when it started?"),
          h("p", { class: "hint" }, "Just what was happening then. Crashes often start a day or two after doing too much, so this may not be the cause, and it isn't anyone's fault."),
          tickList("around", L.CRASH_AROUND, around, {
            open: listOpen, onOpen: () => { listOpen = !listOpen; refreshSheets(); }, text: L.aroundText(c), labelledby: "c-around",
            onPick: v => save({ around: around.includes(v) ? around.filter(x => x !== v) : [...around, v] }),
          }, h("label", { class: "field" }, h("span", {}, "In your own words"),
            h("input", { type: "text", maxlength: 200, placeholder: "Type anything, or tick below", autocomplete: "off", key: "around-other", value: c.other || "", oninput: e => { S.data = L.updateCrash(S.data, iso, { other: e.target.value }); persist(); } }))))] : null,
      h("label", { class: "field" }, h("span", {}, "Anything else?"),
        h("textarea", { rows: 2, maxlength: 1000, placeholder: "Only you see this unless you share it", key: "c-note", value: c.note || "", oninput: e => { S.data = L.updateCrash(S.data, iso, { note: e.target.value }); persist(); } })),
      btn("See the days before", () => beforeSheet(L.crashes(S.data).find(x => x.start <= iso && x.end >= iso).start), "btn soft wide"),
      btn("Remove this crash day", () => { close(); takeCrashOff(iso); }, "link danger"),
      h("p", { class: "hint" }, "Removing it takes away the crash mark and these answers. Everything else you logged that day stays."),
    ];
  }, { closeLabel: "Done", onclose: () => render() });
}

function dayFacts(day) {
  if (!day) return h("p", { class: "hint" }, "Nothing logged");
  const rows = [
    day.energy && ["Energy", L.choiceText("energy", day.energy)], day.acts && ["Did", h("ul", { class: "did" }, day.acts.map(a => h("li", {}, L.actText(a))))], day.tooMuch && ["More than she had energy for", L.choiceText("tooMuch", day.tooMuch)], day.upright && ["Upright", `${L.choiceText("upright", day.upright)} hours`],
    day.sleep !== undefined && ["Sleep", `${day.sleep} hours`], day.wake && ["After getting up", L.choiceText("wake", day.wake)], day.headache && ["Headache", L.choiceText("headache", day.headache)], day.sick && ["Marked", "Sick"], day.crash?.worst && ["Crash", L.CRASH_WORST.find(o => o[0] === day.crash.worst)[1]], day.note && ["Note", day.note],
  ].filter(Boolean);
  return rows.length ? h("dl", {}, rows.map(([k, v]) => [h("dt", {}, k), h("dd", {}, v)])) : h("p", { class: "hint" }, "Nothing logged");
}

function beforeSheet(start) {
  sheet("The days before", () => [
    h("p", {}, "This is what was logged before the crash. It may not be the cause, and it isn't anyone's fault."),
    L.daysAround(S.data, start).map(({ date, day }) => h("section", { class: "card day-card" }, h("h3", {}, L.formatDate(date, { weekday: "long", month: "short", day: "numeric" }), date === start ? h("span", { class: "tag" }, "Crash started") : null), dayFacts(day))),
  ]);
}

// ---------- Look back ----------
const pageHead = (title, ...rest) => h("header", { class: "head" }, art(), h("div", { class: "title-row" }, h("h1", { tabindex: "-1" }, title), helpBtn()), rest);

// The graphs are one long timeline from her first entry to today. She swipes it sideways; the dates on top, the ranges
// and the day list follow. It always reaches back three months, so earlier days can be opened and filled in.
const lookStart = () => { const first = Object.keys(S.data.days).sort()[0], back = L.addDays(S.today, -90); return first && first < back ? first : back; };
const holdLook = iso => { const least = L.addDays(lookStart(), S.span - 1); return iso > S.today ? S.today : iso < least ? least : iso; };
function lookRange() {
  const from = L.addDays(S.lookEnd, 1 - S.span), year = from.slice(0, 4) !== S.today.slice(0, 4) ? { year: "numeric" } : {};
  return `${L.formatDate(from, { month: "short", day: "numeric", ...year })} \u2013 ${L.formatDate(S.lookEnd, { month: "short", day: "numeric", ...(S.lookEnd.slice(0, 4) !== S.today.slice(0, 4) ? year : {}) })}`;
}

function graphMonth(g, from, to) {
  const n = to - from, at = (i, height) => `M${i + 0.12} ${40 - height}h.76v${height}h-.76z`;
  const shaded = g.crash.slice(from, to).map((c, i) => (c ? `M${i} 0h1v40h-1z` : "")).join("");
  const labels = g.dates.slice(from, to).map((iso, i) => {
    const show = S.span > 28 ? iso.endsWith("-01") : new Date(iso + "T00:00:00Z").getUTCDay() === 1;
    if (!show) return null;
    const near = g.dates.length - (from + i) < S.span / 6;
    const el = h("span", { class: near ? "near" : "" }, S.span > 28 ? L.formatDate(iso, { month: "short", ...(iso.slice(5, 7) === "01" ? { year: "numeric" } : {}) }) : L.formatDate(iso));
    el.style.left = `${(i + (near ? 1 : 0)) / n * 100}%`;
    return el;
  });
  const month = h("div", { class: "month" }, g.list.map(x => {
    const values = x.values.slice(from, to), unrated = v => x.key === "crash" && v === 0;
    return h("svg", { viewBox: `0 0 ${n} 40`, preserveAspectRatio: "none" },
      h("path", { d: shaded, class: "shade" }), h("path", { d: `M0 0H${n}M0 20H${n}M0 40H${n}`, class: "grid" }),
      // A short stub means she answered with "none", which is different from a gap.
      h("path", { d: values.map((v, i) => (v === null || unrated(v) ? "" : at(i, Math.max(2, v * 40)))).join(""), class: "bars-fill" }),
      x.key === "crash" ? h("path", { d: values.map((v, i) => (unrated(v) ? at(i, 40) : "")).join(""), class: "bars-fill unrated" }) : null);
  }), h("div", { class: "when-row" }, labels));
  month.style.width = `${n / g.dates.length * 100}%`;
  return month;
}

let timeline = null;
function graphCard() {
  const start = lookStart(), g = L.graphs(S.data, S.today, L.daysBetween(start, S.today) + 1), n = g.dates.length;
  timeline = null;
  const title = cardTitle("look", "t-graphs", "How it's been");
  if (!g.list.length) return h("section", { class: "card graphs", "aria-labelledby": "t-graphs" }, title, h("p", { class: "hint" }, "Nothing is logged yet. Graphs show up here as you log."));
  const cuts = g.dates.map((iso, i) => (i === 0 || iso.endsWith("-01") ? i : -1)).filter(i => i >= 0);
  const track = h("div", { class: "track" }, cuts.map((c, k) => graphMonth(g, c, cuts[k + 1] ?? n)));
  track.style.width = `${n / S.span * 100}%`;
  const box = h("div", { class: "scroller", tabindex: 0, role: "group", "aria-label": "Graphs. Scroll sideways for other dates. Each day is also listed below.", key: "graphs", onscroll: followScroll }, h("div", { "aria-hidden": "true" }, track));
  const ranges = new Map(g.list.map(x => [x.key, h("span", {})]));
  timeline = { box, start, ranges };
  return h("section", { class: "card graphs", "aria-labelledby": "t-graphs" }, title,
    h("div", { class: "timeline" }, g.list.map(x => h("figure", { key: `graph-${x.key}` }, h("figcaption", {}, h("h3", {}, x.title), ranges.get(x.key)),
      h("div", { class: "axis", "aria-hidden": "true" }, h("span", {}, x.top), x.middle ? h("span", {}, x.middle) : null, h("span", {}, x.bottom)))), h("div", { class: "when-row" }), box),
    h("p", { class: "hint" }, "Swipe the graphs sideways for earlier dates. ", g.crash.some(Boolean) ? "Shaded days are crash days. " : "", g.list[0].values.includes(0) ? "A pale crash bar means it wasn't rated. " : "", "Gaps are days without an answer. What came before a crash isn't always the cause."));
}

function placeTimeline() {
  if (S.view !== "look") return;
  if (timeline) timeline.box.scrollLeft = (L.daysBetween(timeline.start, S.lookEnd) + 1) * timeline.box.clientWidth / S.span - timeline.box.clientWidth;
  describeLook();
}

let listTimer;
function followScroll() {
  const { box, start } = timeline || {};
  if (!box?.clientWidth) return;
  const end = holdLook(L.addDays(start, Math.round((box.scrollLeft / box.clientWidth + 1) * S.span) - 1));
  if (end === S.lookEnd) return;
  S.lookEnd = end;
  describeLook();
  clearTimeout(listTimer);
  // The list waits until the swipe has settled, so it doesn't flicker underneath.
  listTimer = setTimeout(() => app.querySelector("#day-list")?.replaceChildren(...dayList()), 250);
}

function describeLook() {
  const q = s => app.querySelector(s), shown = new Map(L.graphs(S.data, S.lookEnd, S.span).list.map(x => [x.key, x.range]));
  q("#look-range").textContent = lookRange();
  q('[data-key="prev"]').disabled = S.lookEnd <= holdLook("0000-01-01"); q('[data-key="next"]').disabled = S.lookEnd >= S.today;
  timeline?.ranges.forEach((el, key) => { el.textContent = shown.get(key) || (key === "crash" ? "None marked" : "No answers"); });
}

function lookView() {
  S.lookEnd = holdLook(S.lookEnd);
  const long = S.span > 14, move = n => { S.lookEnd = holdLook(L.addDays(S.lookEnd, n)); render(); };
  const crashes = L.crashes(S.data).reverse();
  return [
    pageHead("Look back",
      h("div", { class: "date small" },
        h("button", { type: "button", class: "round", onclick: () => move(-S.span), "aria-label": "Earlier dates", key: "prev" }, ICONS.back()),
        h("p", { id: "look-range" }),
        h("button", { type: "button", class: "round", onclick: () => move(S.span), "aria-label": "Later dates", key: "next" }, ICONS.next()))),
    chips("span", L.PERIODS.slice(0, 3), v => S.span === v, v => { S.span = v; S.everyDay = false; render(); }, { cls: "three", label: "Dates to show" }),
    graphCard(),
    btn("Create summary for doctor", summarySheet, "btn main wide"),
    L.backupDue(S.data, S.today) && !demo ? h("p", { class: "note-line" }, "It's been a while since a backup. ", btn("Save one", backup, "link inline")) : null,
    long ? btn(S.everyDay ? "Hide each day" : "Show each day", () => { S.everyDay = !S.everyDay; render(); }, "btn wide", { key: "every-day", "aria-expanded": String(S.everyDay) }) : null,
    h("div", { id: "day-list" }, dayList()),
    crashes.length ? h("section", { class: "crash-list" }, h("h2", {}, "Crashes"), crashes.map(c => h("button", { type: "button", class: "btn soft wide left", onclick: () => crashSheet(c.start), key: `crash-${c.start}` }, L.crashTitle(c)))) : null,
  ];
}

function dayList() {
  const long = S.span > 14, dates = L.dateRange(S.lookEnd, S.span).reverse();
  if (long && !S.everyDay) return [];
  // Both bars use the same 24-hour scale, so their lengths can be compared.
  const UP = { "0-1": 0.5, "2-3": 2.5, "4-5": 4.5, "6-7": 6.5, "8+": 9 };
  const bar = (cls, share) => { const f = h("i", { class: cls }); f.style.width = `${share * 100}%`; return h("span", { class: "bar" }, f); };
  return [h("ol", { class: "days" }, dates.filter(iso => !long || S.data.days[iso]).map(iso => {
      const crash = L.crashOn(S.data, iso), day = S.data.days[iso];
      const d = day && Object.keys(day).some(k => k !== "crash" && k !== "updatedAt") ? day : null;
      const tags = [crash ? h("span", { class: "tag" }, "Crash") : null, d?.headache && d.headache !== "no" ? h("span", { class: "tag line" }, "Headache") : null].filter(Boolean);
      const tagLine = tags.length ? h("span", { class: "tags" }, tags) : null;
      const label = [L.formatDate(iso, { weekday: "long", month: "long", day: "numeric" }), crash && "crash day", d ? [d.energy && `energy ${L.choiceText("energy", d.energy)}`, d.acts && d.acts.map(L.actText).join(", "), d.upright && `upright ${L.choiceText("upright", d.upright)} hours`, d.sleep !== undefined && `slept ${d.sleep} hours`, d.wake && `after getting up ${L.choiceText("wake", d.wake)}`, d.headache && `headache ${L.choiceText("headache", d.headache)}`].filter(Boolean).join(", ") : "nothing logged"].filter(Boolean).join(", ");
      return h("li", {}, h("button", { type: "button", class: `day${crash ? " crash" : ""}${d ? "" : " empty"}`, "aria-label": label, key: iso, onclick: () => { S.day = iso; S.view = "today"; S.more = S.actsOpen = false; render(true); } },
        h("span", { class: "when" }, h("b", {}, L.formatDate(iso, { weekday: "short" })), L.formatDate(iso, { day: "numeric" })),
        d ? h("span", { class: "feel" }, d.energy ? battery(d.energy) : null, d.energy ? L.choiceText("energy", d.energy) : "–") : null,
        d ? h("span", { class: "bars" },
          d.upright ? h("span", { class: "line" }, bar("up", UP[d.upright] / 24), h("em", {}, `${L.choiceText("upright", d.upright)} h up`)) : null,
          d.sleep !== undefined ? h("span", { class: "line" }, bar("zz", d.sleep / 24), h("em", {}, `${d.sleep} h sleep`)) : null,
          d.wake ? h("span", { class: "did-line" }, `After getting up: ${L.wakeText(d.wake)}`) : null,
          d.acts ? h("span", { class: "did-line" }, d.acts.map(a => a.name).join(", ")) : null, tagLine)
          : [h("span", { class: "nothing" }, crash ? "Nothing else logged" : "Nothing logged"), tagLine]));
    }))];
}

// ---------- doctor summary ----------
function summarySheet() {
  const include = { period: false, notes: false, parentNotes: false };
  let period = 14, start = L.addDays(S.today, -13), end = S.today;
  const setPeriod = v => { period = v; if (v !== "custom") { end = S.today; start = L.addDays(end, 1 - v); } refreshSheets(); };
  sheet("Summary for doctor", () => {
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
      m.crashes.length ? [h("h3", {}, "Crashes"), m.crashes.map(c => [h("p", {}, c.title), c.lines.map(l => h("p", { class: "hint" }, l))])] : null,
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

// ---------- background ----------
async function choosePhoto(input) {
  const file = input.files[0];
  input.value = "";
  if (!file) return;
  toast("Getting your photo ready\u2026");
  try {
    const photo = await shrinkPhoto(file);
    await store.savePhoto(photo);
    S.photo = photo;
  } catch { return toast("That photo couldn't be used. Please try another one."); }
  setting({ bg: "photo" });
  toast("Photo added, in your look's colors");
}

async function removePhoto() {
  const photo = S.photo;
  const put = async p => { try { await store.savePhoto(p); S.photo = p; } catch { toast("That didn't work. Please try again."); } };
  await put(null);
  setting({ bg: "match" });
  toast("Photo removed", async () => { await put(photo); setting({ bg: "photo" }); });
}

function backgroundPicker() {
  const now = background(), set = S.data.settings;
  const file = (label, cls) => h("label", { class: `${cls} file` }, h("span", {}, label), h("input", { type: "file", accept: "image/*", "aria-label": label, onchange: e => choosePhoto(e.target), key: "photo-file" }));
  return [menu("bg", Object.entries(L.BACKGROUNDS).filter(([k]) => k !== "photo" || S.photo), now, v => setting({ bg: v }), { "aria-labelledby": "t-bg" }),
    S.photo ? null : file("Use my photo", "btn soft wide own-photo"),
    now === "none" ? null : h("div", { class: "field part" }, h("span", { id: "t-strong" }, "How strong"), chips("bgStrength", Object.entries(L.BG_STRENGTHS), v => set.bgStrength === v, v => setting({ bgStrength: v }), { cls: "two", labelledby: "t-strong" })),
    now === "photo" ? [
      h("label", { class: "field" }, h("span", {}, "Which part shows"), h("input", { type: "range", min: 0, max: 100, step: 5, value: set.bgPosition, key: "bg-position", oninput: e => place(+e.target.value), onchange: e => setting({ bgPosition: +e.target.value }) })),
      h("div", { class: "pair" }, file("Another photo", "btn soft"), btn("Remove photo", removePhoto, "btn soft"))] : null,
    h("p", { class: "hint" }, "Everything takes on your look's colors, your photo too. A photo is cropped to fill the screen. It stays on this phone and isn't part of a backup."),
  ];
}

const photoBox = document.getElementById("photo");
const place = v => { photoBox.style.backgroundPosition = `${v}% ${v}%`; };
let painted = "", photoUrl = null;
async function paintPhoto() {
  const set = S.data.settings, show = background() === "photo" && S.view !== "crash" && !app.querySelector(".install");
  photoBox.hidden = !show;
  if (!show) return;
  place(set.bgPosition);
  const key = [S.photo.id, set.look, shade(), set.bgStrength].join();
  if (key === painted) return;
  painted = key;
  const css = getComputedStyle(document.documentElement);
  const color = name => { const v = css.getPropertyValue(name).trim(); return [1, 3, 5].map(i => parseInt(v.slice(i, i + 2), 16)); };
  try {
    const blob = await tintPhoto(S.photo, { page: color("--bg"), toward: color("--accent"), text: color("--text"), light: shade() === "light", clear: set.bgStrength === "clear" });
    if (key !== painted) return;
    if (photoUrl) URL.revokeObjectURL(photoUrl);
    photoUrl = URL.createObjectURL(blob);
    photoBox.style.backgroundImage = `url(${photoUrl})`;
  } catch { painted = ""; photoBox.hidden = true; }
}

// ---------- settings ----------
function settingsView() {
  const d = S.data, active = L.detailOn(d, S.today);
  const card = (title, ...kids) => h("section", { class: "card" }, h("h2", {}, title), kids);
  return [
    pageHead("Settings"),
    updateNote(),
    card("Look", lookPicker(), h("h3", { id: "t-bg" }, "Background"), backgroundPicker(),
      h("h3", {}, "Text size"),
      chips("text", Object.entries(L.TEXT_SIZES), v => d.settings.text === v, v => setting({ text: v }), { cls: "two", label: "Text size" }),
      h("p", { class: "hint" }, "This is on top of the Text Size set for the whole phone.")),
    card("What I track",
      btn("Edit my activities", activityListSheet, "btn soft wide"), btn("Edit my crash plan", planSheet, "btn soft wide"),
      h("label", { class: "check" }, h("input", { type: "checkbox", checked: d.settings.period, key: "period-on", onchange: e => setting({ period: e.target.checked }) }), h("span", {}, "Show a period marker under More"))),
    card("Extra questions for the doctor",
      h("p", { class: "hint" }, active ? `${L.SETS[active]} questions are on until ${L.formatDate(d.detail.end)}. Picking another replaces them.` : "A few more questions before an appointment. They stop by themselves after 14 days. Don't wait to finish this before calling the doctor."),
      chips("set", Object.entries(L.SETS), v => active === v, v => commit(active === v ? L.stopDetail(S.data) : L.startDetail(S.data, v, S.today)), { cls: "three", label: "Two-week detail" })),
    card("Backup",
      h("p", { class: "hint" }, `${d.settings.lastBackup ? `Last backup: ${L.formatDate(d.settings.lastBackup)}. ` : "No backup yet. "}A backup is a file anyone who opens it can read. In iCloud Drive, a copy is stored with Apple.`),
      btn("Save a backup", backup, "btn soft wide"),
      h("label", { class: "btn soft wide file" }, "Restore from a backup", h("input", { type: "file", accept: ".json,.txt,application/json,text/plain", onchange: e => restore(e.target), key: "restore" }))),
    card("Privacy",
      h("p", { class: "hint" }, "What you log stays on this phone unless you share a summary or save a backup. No account, no tracking. Anyone who can unlock this phone can open this app."),
      btn("Delete everything", deleteSheet, "link danger"),
      h("p", { class: "hint" }, `Version ${APP_VERSION}. The app looks for a new one each time it's opened online.`),
      h("p", {}, demo ? h("a", { href: location.pathname }, "Leave the sample") : h("a", { href: "?sample" }, "Look around with sample entries"))),
  ];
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
    h("p", {}, "This removes every entry, crash, note and background photo from this phone. It can't be undone. Backups you saved somewhere else stay there."),
    btn("Delete everything", async () => {
      try { await store.clear(); } catch { return toast("It couldn't be deleted. Please try again."); }
      S.data = L.emptyData(); S.photo = null; S.view = "today"; S.day = S.today;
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
  const tab = (view, label, ic) => h("button", { type: "button", class: "tab", "aria-current": S.view === view ? "page" : undefined, key: `tab-${view}`, onclick: () => { S.view = view; S.actsOpen = false; if (view === "today") S.day = S.today; else S.lookEnd = S.today; render(true); } }, ic(), h("span", {}, label));
  return h("nav", { class: "dock", "aria-label": "Main" }, tab("today", "Today", ICONS.today), tab("look", "Look back", ICONS.look), tab("settings", "Settings", ICONS.gear));
}

const phoneIsLight = matchMedia("(prefers-color-scheme: light)");
// Her choice for everything except the crash screen, which is always dark.
const shade = () => S.view === "crash" ? "dark" : S.data.settings.shade !== "auto" ? S.data.settings.shade : phoneIsLight.matches ? "light" : "dark";
function paint(look) {
  const root = document.documentElement;
  Object.assign(root.dataset, { look, shade: shade() });
  // The stylesheet starts from the iPhone's own Text Size. Her choice here scales that, and everything is sized from it.
  root.style.fontSize = "";
  const phone = parseFloat(getComputedStyle(root).fontSize), size = phone * { xs: .72, small: .85, medium: 1, large: 1.2 }[S.data.settings.text];
  if (size !== phone) root.style.fontSize = `${size < phone ? Math.max(size, Math.min(phone, 11.5)) : Math.max(phone, Math.min(size, 30))}px`;
  // How many letters fit across: with few, the layout gives words more room.
  const across = innerWidth / parseFloat(getComputedStyle(root).fontSize);
  root.toggleAttribute("data-roomy", across < 20);
  root.toggleAttribute("data-tight", across < 15);
}

function render(top = false) {
  paint(S.data.settings.look);
  keepFocus(document.body, () => {
    const content = S.view === "crash" ? crashView() : S.view === "look" ? lookView() : S.view === "settings" ? settingsView() : todayView();
    app.replaceChildren(
      demo ? h("p", { class: "banner" }, "Sample entries. Nothing here is saved. ", h("a", { href: location.pathname }, "Leave")) : "",
      S.saveError ? h("p", { class: "banner bad", role: "alert" }, "Not saved. This phone's storage isn't working. ", btn("Try again", persist, "link inline")) : "",
      h("main", { class: `view-${S.view}` }, S.view === "crash" ? null : [art(" low"), art(" low two")], content), S.view === "crash" ? "" : dock());
    document.body.classList.toggle("crash-mode", S.view === "crash");
  });
  paintPhoto(); pinned(); placeTimeline();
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

// Only while the crash button is pinned does it need a backing.
const pinned = () => { const row = app.querySelector(".actions"); if (row) row.classList.toggle("stuck", scrollY > 0 && row.getBoundingClientRect().top <= parseFloat(getComputedStyle(row).top) + 1); };
addEventListener("scroll", pinned, { passive: true });
addEventListener("resize", placeTimeline);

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
    // A missing photo is no reason to keep her from her entries.
    S.photo = await store.loadPhoto().catch(() => null) || null;
  } catch (e) {
    // Never start fresh on top of data that couldn't be read.
    app.replaceChildren(h("main", { class: "install" }, h("h1", {}, "Your entries couldn't be opened"), h("p", {}, "Nothing was changed or deleted. Close the app fully and open it again. If this keeps happening, keep the app installed and ask for help before restoring a backup."), h("p", { class: "hint" }, String(e?.message || e))));
    return;
  }
  render();
  if (!S.data.settings.welcomed) welcome();
  if (!demo) navigator.storage?.persist?.().catch(() => {});
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") { paint(S.data.settings.look); paintPhoto(); checkDay(); } });
  setInterval(checkDay, 60000);
  phoneIsLight.addEventListener("change", () => { render(); refreshSheets(); });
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

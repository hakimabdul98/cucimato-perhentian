/* =========================================================
   Cucimato Perhentian Island — page behaviour
   Data to edit lives at the top of each section:
     FERRY (prices, times), HOTEL_PACKAGES, GROUND_TRIPS, FERRY_SCHEDULE
   ========================================================= */

const WHATSAPP = "60192094669";
const waLink = (msg) => `https://wa.me/${WHATSAPP}?text=${encodeURIComponent(msg)}`;
const MSG_GENERAL = "Hi Cucimato! I'm interested in a Perhentian Island package. Could you share more details?";
const msgFor = (name) => `Hi Cucimato! I'm interested in the *${name}* package.\nDates: \nNumber of people: \nLength (2D1N / 3D2N): `;
const rm = (n) => "RM" + n.toLocaleString("en-MY", { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 });
const $ = (id) => document.getElementById(id);

/* ---------- Language ----------
   English is written in this file. The /ms/, /ar/, /fr/, /it/ pages (made by tools/build_i18n.py) set <html lang>
   and load /i18n/<lang>.js first, which fills window.CM_I18N = { "English text": "translation" }.
   tx() shows the translation, or the English when there is none. Everything sent to the Google Form,
   HitPay and the WhatsApp messages to our team stays in English. */
const LANG = (document.documentElement.lang || "en").slice(0, 2);
const I18N = window.CM_I18N || {};
const fill = (s, v) => v ? s.replace(/\{(\w+)\}/g, (m, k) => (k in v ? v[k] : m)) : s;
// Arabic is right-to-left: a Latin value ("8:00 AM", "RM210") inside it is isolated so it keeps its own order
const ltr = (x) => LANG === "ar" && /[A-Za-z0-9@+]/.test(String(x)) ? `\u2066${x}\u2069` : x;   // Latin words, numbers, phones, emails stay left to right
const tx = (s, v) => fill(I18N[s] ?? s, v && LANG === "ar" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, ltr(x)])) : v);
// Same English word, different meaning: txc("Return", "back") looks up "Return@back" first (the trip back, not a round trip)
const txc = (s, ctx, v) => fill(I18N[`${s}@${ctx}`] ?? I18N[s] ?? s, v);
const LOCALE = { ms: "ms-MY", ar: "ar-u-nu-latn", fr: "fr-FR", it: "it-IT" }[LANG] || "en-GB";
const ARR = LANG === "ar" ? "←" : "→";   // "from → to" reads right to left in Arabic
// "2 Adults, 1 Child" (lower = "2 adults, 1 child"); en = always English (for WhatsApp messages)
function paxText(a, c, lower = false, en = false) {
  const T = en ? fill : tx;
  const k = (word, n) => `{n} ${lower ? word : word[0].toUpperCase() + word.slice(1)}`;
  return [a ? T(k(a > 1 ? "adults" : "adult"), { n: a }) : "", c ? T(k(c > 1 ? "children" : "child"), { n: c }) : ""].filter(Boolean).join(en ? ", " : tx(", "));
}
// Weekday initials for the calendars, Monday first
const DOW = LANG === "en" ? ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"]
  : Array.from({ length: 7 }, (_, i) => new Date(2024, 0, 1 + i).toLocaleDateString(LOCALE, { weekday: LANG === "ar" ? "narrow" : "short" }));
const dowHTML = () => `<div class="cal__grid cal__dow" aria-hidden="true">${DOW.map(d => `<span>${d}</span>`).join("")}</div>`;

/* ---------- Hero tabs (Book a ferry / Hotel + Packages / Ground Packages / Ferry Schedule) ---------- */
const heroTabs = [...document.querySelectorAll(".htab")];
// Meta Pixel (meta-pixel.js): does nothing until a Pixel ID is set there
const track = (name, params, eventID) => { try { window.cmTrack?.(name, params, eventID); } catch {} };
const TAB_CONTENT = { ferry: "Ferry Ticket", airport: "Airport Transfer", hotel: "Hotel + Packages", ground: "Ferry + Snorkeling Packages" };
const tabsSeen = new Set();
function selectTab(name) {
  heroTabs.forEach(t => t.setAttribute("aria-selected", String(t.dataset.tab === name)));
  ["ferry", "airport", "hotel", "ground", "schedule"].forEach(p => { $("panel-" + p).hidden = p !== name; });
  if (TAB_CONTENT[name] && !tabsSeen.has(name)) { tabsSeen.add(name); track("ViewContent", { content_name: TAB_CONTENT[name], content_category: name }); }
}
heroTabs.forEach(tab => tab.addEventListener("click", () => selectTab(tab.dataset.tab)));

// Header links open the matching tab and scroll to it
const TAB_HASH = { ferry: "#book-ferry", airport: "#airport-transfer", hotel: "#hotel-packages", ground: "#ground-packages", schedule: "#ferry-schedule" };
function openTabFromLink(name) {
  selectTab(name);
  const bar = document.querySelector(".hero__tabs");
  const y = bar.getBoundingClientRect().top + window.scrollY - 88;
  window.scrollTo({ top: Math.max(0, y), behavior: "smooth" });
}
document.querySelectorAll("[data-tab-link]").forEach(a => a.addEventListener("click", (e) => {
  e.preventDefault();
  openTabFromLink(a.dataset.tabLink);
  history.replaceState(null, "", a.getAttribute("href"));
}));
// Deep link, e.g. .../#ferry-schedule
const fromHash = Object.keys(TAB_HASH).find(k => TAB_HASH[k] === location.hash);
if (fromHash) selectTab(fromHash);

/* =========================================================
   Book a ferry — Kuala Besut Jetty <-> Perhentian Island (return)
   ========================================================= */
const FERRY = {
  adult: 80,
  child: 50,                                // child = 1–9 years old
  departWindow: "8am–5pm",                  // to the island: confirmed on WhatsApp
  departTimes: ["8:00 AM", "9:00 AM", "10:00 AM", "11:00 AM", "12:00 PM", "1:00 PM", "2:00 PM", "3:00 PM", "4:00 PM", "5:00 PM"], // to the island
  returnTimes: ["8:00 AM", "12:00 PM", "4:00 PM"],
  minDaysAhead: 1,                          // earliest depart = tomorrow
  maxMonthsAhead: 6,
  closedMonths: [],                         // e.g. [11, 12, 1, 2] to block monsoon months
  maxGuests: 30,
  oneWay: { adult: 40, child: 25 },         // one-way price (either direction); null = "Price on request"
};
// Optional snorkeling trips added at the Book a ferry checkout (per person, for every passenger on the booking).
// Keep in step with FERRY_ADDONS in functions/_lib/pricing.js and the booking app.
const FERRY_ADDONS = [
  { id: "perhentian", name: "Perhentian Island Snorkeling Trip", adult: 55, child: 30 },
  { id: "rawa", name: "Rawa Island Snorkeling Trip", adult: 80, child: 50 },
  { id: "redang", name: "Redang Island Snorkeling Trip", adult: 180, child: 100 },
];

const today = new Date(); today.setHours(0, 0, 0, 0);
// Booking season: only these dates can be booked; others show an "off season" note when tapped.
// Change every year (also SEASON in functions/_lib/pricing.js).
const SEASON = { start: new Date(2027, 1, 15), end: new Date(2027, 9, 15) };
SEASON.label = `${SEASON.start.toLocaleDateString(LOCALE, { day: "numeric", month: "short" })} – ${SEASON.end.toLocaleDateString(LOCALE, { day: "numeric", month: "short", year: "numeric" })}`;
const inSeason = (d) => d >= SEASON.start && d <= SEASON.end;
const OFF_SEASON_MSG = tx("Off season. We take bookings for {season} only.", { season: SEASON.label });
const firstBookable = new Date(today); firstBookable.setDate(today.getDate() + FERRY.minDaysAhead);
const lastBookable = new Date(SEASON.end);
// Calendars open at the first month you can actually book
const firstOpen = firstBookable > SEASON.start ? firstBookable : SEASON.start;
const offSeason = (d) => d >= firstBookable && !inSeason(d);   // any future date outside the season
const fmtDate = (d) => d.toLocaleDateString(LOCALE, { weekday: "short", day: "numeric", month: "short", year: "numeric" });
const shortDate = (d) => d.toLocaleDateString(LOCALE, { weekday: "short", day: "numeric", month: "short" });
const fmtDateEn = (d) => d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
const sameDay = (a, b) => a && b && a.getTime() === b.getTime();
const paxNum = (v) => Math.min(99, Math.max(0, parseInt(String(v).replace(/\D/g, ""), 10) || 0));
const isBookable = (d) => d >= firstBookable && d <= lastBookable && inSeason(d) && !FERRY.closedMonths.includes(d.getMonth() + 1);

const FERRY_REQUEST_MSG = "Hi Cucimato! I have a special request for my ferry trip (e.g. private boat, different time).\nDate: \nNumber of passengers: \nMy request: ";
const ferry = { trip: "return", dir: "toIsland", picking: "depart", depart: null, ret: null, departTime: null, returnTime: null, adults: 0, children: 0 };
const isOneWay = () => ferry.trip === "oneway";
// One-way can go either way; a return trip always starts at Kuala Besut Jetty
const toJetty = () => isOneWay() && ferry.dir === "toJetty";
const ROUTE = { toIsland: ["Kuala Besut Jetty", "Perhentian Island"], toJetty: ["Perhentian Island", "Kuala Besut Jetty"] };
const firstBoatTimes = () => toJetty() ? FERRY.returnTimes : FERRY.departTimes;
let fView = new Date(firstOpen.getFullYear(), firstOpen.getMonth(), 1);

function fMonthHTML(y, m) {
  const lead = (new Date(y, m, 1).getDay() + 6) % 7; // Monday first
  const days = new Date(y, m + 1, 0).getDate();
  let html = "<span></span>".repeat(lead);
  for (let d = 1; d <= days; d++) {
    const date = new Date(y, m, d);
    const isStart = sameDay(date, ferry.depart), isEnd = sameDay(date, ferry.ret);
    const inRange = !isOneWay() && ferry.depart && ferry.ret && date > ferry.depart && date < ferry.ret;
    const beforeDepart = ferry.picking === "return" && ferry.depart && date < ferry.depart;
    const off = offSeason(date);
    html += `<button type="button" class="cal__day${inRange ? " in-range" : ""}${off ? " is-off" : ""}" data-fday="${y}-${m}-${d}"
      aria-label="${fmtDate(date)}${off ? ` (${tx("off season")})` : isStart ? ` (${tx("depart")})` : isEnd ? ` (${tx("return")})` : ""}"
      aria-pressed="${Boolean(isStart || isEnd)}" ${off || (isBookable(date) && !beforeDepart) ? "" : "disabled"}>${d}</button>`;
  }
  const title = new Date(y, m, 1).toLocaleDateString(LOCALE, { month: "long", year: "numeric" });
  return `<div class="fcal__month"><p>${title}</p>
    ${dowHTML()}
    <div class="cal__grid">${html}</div></div>`;
}

function renderFerryCal() {
  const y = fView.getFullYear(), m = fView.getMonth();
  const second = new Date(y, m + 1, 1); // handles Dec -> Jan
  $("fCalMonths").innerHTML = fMonthHTML(y, m) + fMonthHTML(second.getFullYear(), second.getMonth());
  $("fCalPrev").disabled = y === firstBookable.getFullYear() && m === firstBookable.getMonth();
  $("fCalNext").disabled = second.getFullYear() === lastBookable.getFullYear() && second.getMonth() === lastBookable.getMonth();
  $("fCalHint").classList.remove("is-off");
  $("fCalHint").textContent = tx(isOneWay() ? "Select your depart date"
    : ferry.picking === "return" ? "Now select your return date" : "Select your depart date");
}

function renderDepSlots() {
  $("fDepSlots").innerHTML = firstBoatTimes().map(t =>
    `<button type="button" class="slot" role="radio" data-dep="${t}" aria-checked="${t === ferry.departTime}">${t}</button>`).join("");
}

function renderRetSlots() {
  $("fRetSlots").innerHTML = FERRY.returnTimes.map(t =>
    `<button type="button" class="slot" role="radio" data-ret="${t}" aria-checked="${t === ferry.returnTime}">${t}</button>`).join("");
}

function renderFerryPanel() {
  const { depart, ret, departTime, returnTime, adults, children } = ferry;
  const oneWay = isOneWay();
  $("panel-ferry").classList.toggle("is-oneway", oneWay);
  const [from, to] = ROUTE[toJetty() ? "toJetty" : "toIsland"];
  $("fFromVal").textContent = tx(from); $("fToVal").textContent = tx(to);
  $("fSwap").disabled = !oneWay;
  $("fDepLbl").textContent = tx("Depart Time");
  $("fDepPopLbl").textContent = `${tx(from)} ${ARR} ${tx(to)}`;
  // Note under the panel: trip type + price (left), e-ticket and time-change help (right)
  const priceText = oneWay
    ? (FERRY.oneWay.adult == null ? `${tx("One-way")} · ${tx(from)} ${ARR} ${tx(to)} · ${tx("Price on request")}` : `${tx("One-way")} · ${tx("Adult")} ${rm(FERRY.oneWay.adult)}${FERRY.oneWay.child != null ? ` · ${tx("Child")} ${rm(FERRY.oneWay.child)}` : ""}`)
    : `${tx("Return trip")} · ${tx("Adult")} ${rm(FERRY.adult)} · ${tx("Child")} ${rm(FERRY.child)}`;
  $("panel-ferry").querySelector(".fpanel__note").innerHTML = `<span class="fnote__price">${priceText}</span>
    <span class="fnote__perks">
      <span class="fnote__perk fnote__perk--tick"><i aria-hidden="true"></i>${tx("Book online & get your e-ticket")}</span>
      <span class="fnote__perk">${tx("Special request or private boat?")} <a href="${waLink(FERRY_REQUEST_MSG)}" target="_blank" rel="noopener">${tx("Chat with us on WhatsApp")}</a></span>
    </span>`;
  // empty fields show faded text; From/To are fixed and stay dark
  const show = (btn, val, value, empty) => { $(val).textContent = value || tx(empty); $(btn).classList.toggle("is-empty", !value); };
  show("fDepartBtn", "fDepartVal", depart && shortDate(depart), "Select date");
  show("fReturnBtn", "fReturnVal", ret && shortDate(ret), "Select date");
  show("fDepBtn", "fDepVal", departTime, "Time");
  show("fRetBtn", "fRetVal", returnTime, "Time");
  show("fPaxBtn", "fPaxVal", adults && paxText(adults, children), "Enter number");

  const go = $("fGo");
  const price = oneWay ? FERRY.oneWay : FERRY;
  const total = price.adult == null ? null : adults * price.adult + children * (price.child ?? 0);
  const missing = !depart ? "Select date" : !oneWay && !ret ? "Select return date" : !departTime ? "Select depart time" : !oneWay && !returnTime ? "Select return time" : !adults ? "Enter passengers" : "";
  if (missing) {
    go.textContent = tx(missing);
    go.setAttribute("aria-disabled", "true");
    go.removeAttribute("href");
    return;
  }
  go.textContent = total == null ? tx("Book now") : tx("Book · {price}", { price: rm(total) });
  go.removeAttribute("aria-disabled");
  go.href = "#book"; // opens the booking sheet (see "Booking sheet" below)
}

const POPS = { dates: ["fDatesPop", "fDepartBtn"], dep: ["fDepPop", "fDepBtn"], ret: ["fRetPop", "fRetBtn"], pax: ["fPaxPop", "fPaxBtn"] };
const dateBtn = () => ferry.picking === "return" ? "fReturnBtn" : "fDepartBtn";
// Next field still empty after dates: boat to the island, then return boat
const nextFerryStep = () => !ferry.depart || (!isOneWay() && !ferry.ret) ? "dates" : !ferry.departTime ? "dep" : !isOneWay() && !ferry.returnTime ? "ret" : !ferry.adults ? "pax" : null;
function fToggle(which, open) {
  const [popId] = POPS[which];
  const btnId = which === "dates" ? dateBtn() : POPS[which][1];
  const willOpen = open ?? $(popId).hidden;
  closeAllPops();
  $(popId).hidden = !willOpen;
  $(btnId).setAttribute("aria-expanded", String(willOpen));
  if (willOpen && which === "dates") renderFerryCal();
  if (willOpen && which === "pax") setTimeout(() => $("fAdultsIn").focus(), 50);
}
function closeAllPops() {
  Object.values(POPS).forEach(([p, b]) => { $(p).hidden = true; $(b).setAttribute("aria-expanded", "false"); });
  $("fReturnBtn").setAttribute("aria-expanded", "false");
}

// Depart and Return are separate boxes that share one calendar
$("fDepartBtn").addEventListener("click", () => { const open = $("fDatesPop").hidden || ferry.picking !== "depart"; ferry.picking = "depart"; fToggle("dates", open); });
$("fReturnBtn").addEventListener("click", () => { const want = ferry.depart ? "return" : "depart"; const open = $("fDatesPop").hidden || ferry.picking !== want; ferry.picking = want; fToggle("dates", open); });
// Swap direction (one-way only): Kuala Besut -> island, or island -> Kuala Besut
$("fSwap").addEventListener("click", () => {
  if (!isOneWay()) return;
  ferry.dir = ferry.dir === "toIsland" ? "toJetty" : "toIsland";
  if (!firstBoatTimes().includes(ferry.departTime)) ferry.departTime = null; // times differ per direction
  closeAllPops(); renderDepSlots(); renderFerryPanel();
});
// One-way / Return tick
document.querySelectorAll('input[name="ftrip"]').forEach(r => r.addEventListener("change", () => {
  ferry.trip = r.value;
  if (isOneWay()) { ferry.ret = null; ferry.returnTime = null; renderRetSlots(); }
  else if (ferry.dir !== "toIsland") { ferry.dir = "toIsland"; ferry.departTime = null; renderDepSlots(); }
  ferry.picking = "depart";
  closeAllPops(); renderFerryPanel();
}));
$("fDepBtn").addEventListener("click", () => fToggle("dep"));
$("fRetBtn").addEventListener("click", () => fToggle("ret"));
$("fPaxBtn").addEventListener("click", () => fToggle("pax"));
document.querySelectorAll("[data-close]").forEach(b => b.addEventListener("click", () => fToggle(b.dataset.close, false)));
$("fCalPrev").addEventListener("click", () => { fView.setMonth(fView.getMonth() - 1); renderFerryCal(); });
$("fCalNext").addEventListener("click", () => { fView.setMonth(fView.getMonth() + 1); renderFerryCal(); });
$("fCalMonths").addEventListener("click", (e) => {
  const b = e.target.closest("[data-fday]");
  if (b && b.classList.contains("is-off")) { $("fCalHint").textContent = OFF_SEASON_MSG; $("fCalHint").classList.add("is-off"); return; }
  if (!b || b.disabled) return;
  const [y, m, d] = b.dataset.fday.split("-").map(Number);
  const date = new Date(y, m, d);
  let done;
  if (ferry.picking === "return") { ferry.ret = date; ferry.picking = "depart"; done = true; } // same day allowed (day trip)
  else {
    ferry.depart = date;
    if (ferry.ret && ferry.ret < date) ferry.ret = null;
    done = isOneWay() || Boolean(ferry.ret);
    if (!done) ferry.picking = "return";
  }
  renderFerryCal(); renderFerryPanel();
  if (done) setTimeout(() => { const n = nextFerryStep(); n === "dates" ? fToggle("dates", true) : n ? fToggle(n, true) : closeAllPops(); }, 250); // next: boat times
  else { $("fDepartBtn").setAttribute("aria-expanded", "false"); $("fReturnBtn").setAttribute("aria-expanded", "true"); }
});
$("fDepSlots").addEventListener("click", (e) => {
  const b = e.target.closest("[data-dep]");
  if (!b) return;
  ferry.departTime = b.dataset.dep;
  renderDepSlots(); renderFerryPanel();
  setTimeout(() => { const n = nextFerryStep(); n === "ret" || n === "pax" ? fToggle(n, true) : fToggle("dep", false); }, 200);   // one-way: passengers next
});
$("fRetSlots").addEventListener("click", (e) => {
  const b = e.target.closest("[data-ret]");
  if (!b) return;
  ferry.returnTime = b.dataset.ret;
  renderRetSlots(); renderFerryPanel();
  setTimeout(() => { if (nextFerryStep() === "pax") fToggle("pax", true); else fToggle("ret", false); }, 200);
});
// Passengers are typed in (easier for big groups). Empty children = 0.
$("fPaxPop").addEventListener("input", (e) => {
  const key = e.target.dataset.fpax;
  if (!key) return;
  ferry[key] = paxNum(e.target.value);
  renderFerryPanel();
});
// Book button: when something is missing, open the field that needs it
$("fGo").addEventListener("click", (e) => {
  e.preventDefault();
  if ($("fGo").getAttribute("aria-disabled") !== "true") { openBooking("ferry"); return; }
  e.stopPropagation();
  const step = nextFerryStep() || "dates";
  if (step === "dates") ferry.picking = ferry.depart && !isOneWay() ? "return" : "depart";
  fToggle(step, true);
});
// composedPath() keeps the clicked element's ancestors even after the calendar re-renders
// and removes that day button, so picking the first date no longer closes the popover.
document.addEventListener("click", (e) => {
  const inside = e.composedPath().some(n => n instanceof Element && (n.matches(".fpop-wrap") || n.id === "fGo"));
  if (!inside) closeAllPops();
});
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeAllPops(); });

renderDepSlots();
renderRetSlots();
renderFerryPanel();

/* =========================================================
   Hotel + Packages — DUMMY data copied from the 2026 posters.
   Update before the new season.
   ========================================================= */
// false = every hotel price shows "Coming soon" (cards and More Info) and More Info shows the resort photo
// instead of the 2026 poster, which has the old prices printed on it. Set true once the new prices are in.
const HOTEL_PRICES_READY = false;
const hotelFromLabel = () => tx(HOTEL_PRICES_READY ? "2D1N from" : "Price");
const hotelPrice = (v) => !HOTEL_PRICES_READY ? tx("Coming soon") : v ? rm(v) : tx("Stay tuned");
const HOTEL_PACKAGES = [
  { id: "sharila", img: "sharila-main-2", pos: "50% 58%", name: "Shari-la Island Resort", tagline: "Sunset Spot | Fireshow | Windmills", stay: "Comfy accommodation at sunset view spot", breakfast: true, p2d1n: null, p3d2n: null, type: "Resort" },
  { id: "flora-bay", img: "flora-bay-main-2", pos: "50% 45%", name: "Flora Bay Resort", tagline: "Snorkeling | Fireshow | Beachfront | Seaview", stay: "Beachfront accommodation", breakfast: true, p2d1n: 220, p3d2n: 290, type: "Resort" },
  { id: "arwana", img: "arwana-main-2", pos: "50% 22%", name: "Arwana Perhentian Resort", tagline: "Premium Stay | Honeymoon | Beach", stay: "Premium accommodation", breakfast: true, p2d1n: null, p3d2n: null, type: "Resort" },
  { id: "nemo", img: "nemo-main-2", pos: "50% 55%", name: "Nemo Chalet", tagline: "Snorkeling | Honeymoon | Seaview | Cultures", stay: "Seaview accommodation", breakfast: false, p2d1n: 219, p3d2n: 289, type: "Resort" },
];

const posterIncludes = (p) => [
  p.stay,
  "Snorkeling Perhentian Island trip",
  "Equipment provided",
  "Return ferry transfer",
  ...(p.breakfast ? ["Free breakfast buffet"] : []),
  "Free lunch",
  "Free gift",
];

// Card widths that fill a 4-column row: wide, narrow, narrow / narrow, narrow, wide ...
function bentoSpans(n) {
  if (n === 4) return [2, 2, 2, 2];   // four packages: an even 2 x 2 grid
  const pattern = [2, 1, 1, 1, 1, 2];
  const spans = Array.from({ length: n }, (_, i) => pattern[i % pattern.length]);
  const used = spans.reduce((a, b) => a + b, 0) % 4;
  if (used) spans[n - 1] += 4 - used; // last card stretches to close the row
  return spans;
}

function renderBento() {
  const spans = bentoSpans(HOTEL_PACKAGES.length);
  $("bento").innerHTML = HOTEL_PACKAGES.map((p, i) => `
    <article class="bcard${spans[i] > 1 ? " bcard--w" + spans[i] : ""}">
      <img src="/images/photos/${p.img || p.id + "-main"}.webp" alt="" loading="lazy" style="object-position:${p.pos || "50% 50%"}">
      <div class="bcard__body">
        <div>
          <div class="bcard__name">${p.name}</div>
          <span class="bcard__from">${hotelFromLabel()}</span>
          <span class="bcard__price">${hotelPrice(p.p2d1n)}</span>
        </div>
        <div class="bcard__actions">
          <button type="button" class="bbtn bbtn--solid" data-book="hotel" data-id="${p.id}">${tx("Check availability")}</button>
          <button type="button" class="bbtn bbtn--ghost" data-pinfo="${p.id}">${tx("More Info")}</button>
        </div>
      </div>
    </article>`).join("");
}

const pinfo = $("pkgInfo");
function showInfo(html) { $("pinfoBody").innerHTML = html; pinfo.showModal(); }
$("pinfoClose").addEventListener("click", () => pinfo.close());
pinfo.addEventListener("click", (e) => { if (e.target === pinfo) pinfo.close(); });

function openPkgInfo(id) {
  const p = HOTEL_PACKAGES.find(x => x.id === id);
  const price = hotelPrice;
  showInfo(`
    ${HOTEL_PRICES_READY
      ? `<div class="pinfo__poster"><img src="/images/posters/${p.id}.webp" alt="${tx("{name} package poster", { name: p.name })}"></div>`
      : `<div class="pinfo__poster pinfo__poster--photo"><img src="/images/photos/${p.img || p.id + "-main"}.webp" alt="${p.name}"></div>`}
    <div class="pinfo__text">
      <h3 id="pinfoName">${p.name}</h3>
      <p class="pinfo__tags">${p.tagline.split(" | ").map(x => tx(x)).join(" | ")}</p>
      <ul class="pinfo__list">${posterIncludes(p).map(x => `<li>${tx(x)}</li>`).join("")}</ul>
      <div class="pinfo__prices">
        <div><small>${tx(HOTEL_PRICES_READY ? "2 days 1 night from" : "2 days 1 night")}</small><strong>${price(p.p2d1n)}</strong></div>
        <div><small>${tx(HOTEL_PRICES_READY ? "3 days 2 nights from" : "3 days 2 nights")}</small><strong>${price(p.p3d2n)}</strong></div>
      </div>
      <p class="pinfo__inc">${tx("Guide · {type} · Snorkeling · Sea transfer", { type: tx(p.type) })}</p>
      <button type="button" class="btn" data-book="hotel" data-id="${p.id}">${tx("Check availability")}</button>
    </div>`);
}
$("bento").addEventListener("click", (e) => {
  const b = e.target.closest("[data-pinfo]");
  if (b) openPkgInfo(b.dataset.pinfo);
});
renderBento();

/* =========================================================
   Ground Packages — ferry + snorkeling trips.
   DUMMY photos for now; info from the Boat Service & Snorkeling
   poster. price: null = "Price on request".
   ========================================================= */
const GROUND_TRIPS = [
  { id: "perhentian", name: "Ferry + Perhentian Island Snorkeling Trip", img: "ground-perhentian-2", pos: "50% 40%", price: 135, child: 80,
    snorkel: "5 Points Snorkeling Activity (Turtle, Fish, Corals & Refreshing Water)" },
  { id: "rawa", name: "Ferry + Rawa Island Snorkeling Trip", img: "ground-rawa-2", pos: "50% 50%", price: 155, child: 100,
    snorkel: "4 Points Snorkeling Activity (Rawa Island, Serenggeh Island, Bird Temple & Romantic Beach)" },
  { id: "redang", name: "Ferry + Redang Island Snorkeling Trip", img: "ground-redang-2", pos: "50% 55%", price: 200, child: 120,
    snorkel: "7 Points Snorkeling Activity (Turtle, Fish, Redang Island, Lang Tengah Island)" },
];
// Same for every trip; "{snorkel}" is replaced with that trip's snorkeling line
const GROUND_INCLUDES = [
  "Minimum stay 2D1N",
  "Resorts or hotels around Perhentian Island (book your own stay)",
  "Return ferry transfer",
  "{snorkel}",
  "Snorkeling Guide",
  "Snorkeling Equipment Provided",
  "Free gift",
];

/* Snorkeling plan: Ferry + snorkeling packages only. A plain ferry ticket has no snorkeling add-on
   (since Dec 2026: guests who want snorkeling book the package).
   Trips start at 9:00 AM (Redang) or 10:00 AM (Perhentian, Rawa). One trip per day.
   Day 1 (arrival day): the 8:00 AM boat for Redang, the 8:00 or 9:00 AM boat for Perhentian/Rawa.
   Last day (going home): no snorkeling, guests just enjoy the island.
   Packages: 2D1N = package trip on day 1, no add-on. 3D2N or longer: any day but the last, plus one
   add-on of another island.
   Keep in step with SNORKEL in functions/_lib/pricing.js. */
const SNORKEL = {
  start: { perhentian: "10:00 AM", rawa: "10:00 AM", redang: "9:00 AM" },
  early: { perhentian: ["8:00 AM", "9:00 AM"], rawa: ["8:00 AM", "9:00 AM"], redang: ["8:00 AM"] },
};
const SNORKEL_WA_MSG = "Hi Cucimato! I'd like to arrange my snorkeling trip.\nBooking name: \nTravel dates: ";
const islandName = (id) => ({ perhentian: "Perhentian Island", rawa: "Rawa Island", redang: "Redang Island" }[id] || id);
const isoAdd = (iso, n) => { const d = fromIso(iso); d.setDate(d.getDate() + n); return isoDate(d); };
const joinOr = (a) => { a = a.map(ltr); return a.length > 1 ? a.slice(0, -1).join(tx(", ")) + tx(" or ") + a[a.length - 1] : a[0]; };
// Days of the stay (day 1 = travel date). Empty when days can't be planned (plain ferry ticket, dates not chosen).
function planDays() {
  if (bk.mode !== "ground") return [];
  if (!bk.start || !bk.end || bk.end < bk.start) return [];
  const n = Math.round((fromIso(bk.end) - fromIso(bk.start)) / 864e5) + 1;
  return Array.from({ length: n }, (_, k) => ({ day: k + 1, date: isoAdd(bk.start, k) }));
}
// Days a snorkeling trip can be on: every day except the last (going home)
const snorkelDays = () => planDays().slice(0, -1);
// Every snorkeling trip on this booking: [{ id, day, included }]
function planTrips() {
  const t = [];
  if (bk.mode === "ground") t.push({ id: bk.id, day: bk.snorkDay || 0, included: true });
  for (const [id, n] of bk.ferryAddons || []) t.push({ id, day: n.day || 0, included: false });
  return t;
}
// Why trip `id` can't be on `day` ("" = fine).
function dayProblem(id, day, nDays, others) {
  if (day >= nDays) return tx("last day");
  if (others.some(o => o.day === day)) return tx("another trip that day");
  return "";
}
// Snorkeling trips a customer may add. Packages: 3D2N or longer, another island.
function addonChoices() {
  const n = planDays().length;
  if (bk.mode !== "ground" || n === 2) return [];
  return FERRY_ADDONS.filter(a => a.id !== bk.id);
}
// Ferry + snorkeling: boat times that fit the planned trips
function groundDepartTimes() {
  const n = planDays().length, first = planTrips().filter(t => t.day === 1 && n > 1);
  return first.length ? DEPART_TIMES.filter(x => first.every(t => SNORKEL.early[t.id].includes(x))) : DEPART_TIMES;
}
const groundReturnTimes = () => FERRY.returnTimes;
// Keep the plan valid after any change: default days, drop trips that can't be added, clear boat times that no longer fit
function normalisePlan() {
  if (!bk.ferryAddons) bk.ferryAddons = new Map();
  const days = planDays(), n = days.length;
  const okIds = addonChoices().map(a => a.id);
  for (const id of [...bk.ferryAddons.keys()]) if (!okIds.includes(id)) bk.ferryAddons.delete(id);
  if (bk.mode === "ground") {
    if (n < 2) bk.snorkDay = 0;              // no dates yet, or same-day dates (packages need 1 night)
    else if (n === 2) bk.snorkDay = 1;
    else if (!bk.snorkDayPicked || !bk.snorkDay || bk.snorkDay >= n) bk.snorkDay = 2;
  }
  // add-ons: keep a valid day, otherwise pick one (day 2 onwards first, then day 1; never the last day)
  const order = n ? [...days.slice(1, -1).map(d => d.day), 1].filter(d => d < n) : [];
  for (const [id, a] of bk.ferryAddons) {
    const others = planTrips().filter(t => t.id !== id && t.day);
    if (a.day && a.day < n && !dayProblem(id, a.day, n, others)) continue;
    a.day = order.find(d => !dayProblem(id, d, n, others)) || 0;
  }
  if (bk.mode === "ground") {
    if (bk.dep && !groundDepartTimes().includes(bk.dep)) bk.dep = "";
    if (bk.ret && !groundReturnTimes().includes(bk.ret)) bk.ret = "";
  }
}
const daySelect = (name, id, cur, n, others, days) => `<select name="${name}">
  <option value=""${cur ? "" : " selected"} disabled>${tx("Choose a day")}</option>
  ${days.slice(0, -1).map(d => { const why = dayProblem(id, d.day, n, others); return `<option value="${d.day}"${d.day === cur ? " selected" : ""}${why ? " disabled" : ""}>${tx("Day {n}", { n: d.day })} · ${shortDate(fromIso(d.date))}${why ? ` (${why})` : ""}</option>`; }).join("")}</select>`;
// Package trip row (Ferry + snorkeling): which day the included snorkeling is
function includedRow() {
  if (bk.mode !== "ground") return "";
  const days = planDays(), n = days.length, name = tx("{island} snorkeling (included)", { island: tx(islandName(bk.id)) });
  if (n < 2) return `<p class="bk__lbl">${name}</p><small class="bk__hint">${tx("Choose your dates (at least 1 night) to plan the snorkeling day.")}</small>`;
  if (n === 2) return `<p class="bk__lbl">${name}</p><p class="bk__fixed">${tx("Day {n}", { n: 1 })} · ${shortDate(fromIso(days[0].date))} (${tx("arrival day")})</p><small class="bk__hint">${tx("Add-on snorkeling is for stays of 3D2N or longer.")}</small>`;
  const others = planTrips().filter(t => !t.included && t.day);
  return `<label class="bk__f">${name}${daySelect("sday-pkg", bk.id, bk.snorkDay, n, others, days)}</label>`;
}
// When each trip happens + the WhatsApp note
function snorkelNote() {
  const days = planDays(), n = days.length;
  const lines = planTrips().filter(t => t.day && t.day < n).sort((a, b) => a.day - b.day).map(t =>
    `<li><b>${islandName(t.id).replace(" Island", "")}</b>: ${SNORKEL.start[t.id]}, ${shortDate(fromIso(days[t.day - 1].date))} (${tx(t.day === 1 ? "day {n}, arrival" : "day {n}", { n: t.day })})</li>`);
  const rules = [];
  const first = planTrips().filter(t => t.day === 1 && n > 1);
  if (first.length) rules.push(tx("Snorkeling on day 1 needs the {times} boat.", { times: joinOr(DEPART_TIMES.filter(x => first.every(t => SNORKEL.early[t.id].includes(x)))) }));
  const intro = !n && bk.mode === "ground"
    ? tx("Snorkeling starts at <b>{time}</b>. 2D1N: on your arrival day ({times} boat). 3D2N or longer: any day except your last day, and you can add another island.", { time: SNORKEL.start[bk.id], times: joinOr(SNORKEL.early[bk.id]) })
    : lines.length ? `<ul class="bk__plan">${lines.join("")}</ul>${rules.join(" ")}` : "";
  return `${intro} ${tx("Kindly <a>WhatsApp us</a> for snorkeling arrangement.").replace("<a>", `<a href="${waLink(SNORKEL_WA_MSG)}" target="_blank" rel="noopener">`)}`;
}
// Re-draw the planner parts of the sheet after a change (the dropdown stays open)
function refreshPlan() {
  if (bk.mode !== "ground" && bk.mode !== "ferry") return;
  normalisePlan();
  const key = addonChoices().map(a => a.id).join();
  if ($("bkFAddonWrap") && $("bkFAddonWrap").dataset.key !== key) { $("bkFAddonWrap").dataset.key = key; $("bkFAddonWrap").innerHTML = ferryAddonPicker(); }
  if ($("bkFAddonList")) $("bkFAddonList").innerHTML = addonListHTML();
  if ($("bkFAddonVal")) $("bkFAddonVal").textContent = ferryAddonSummary();
  if ($("bkFAddonPax")) $("bkFAddonPax").innerHTML = ferryAddonPax();
  if ($("bkIncl")) $("bkIncl").innerHTML = includedRow();
  if ($("bkSnork")) $("bkSnork").innerHTML = snorkelNote();
  if (bk.mode === "ground") {
    for (const [name, times] of [["dep", groundDepartTimes()], ["ret", groundReturnTimes()]]) {
      const sel = bkSheet.querySelector(`select[name="${name}"]`);
      const have = sel ? [...sel.options].slice(1).map(o => o.value).join() : "";
      if (sel && (have !== times.join() || sel.value !== (bk[name] || ""))) sel.outerHTML = timeSelect(name, times);
    }
  }
  refreshFerryTotals();
}

function renderGround() {
  $("bentoGround").innerHTML = GROUND_TRIPS.map(t => `
    <article class="bcard">
      <img src="/images/photos/${t.img}.webp" alt="" loading="lazy" style="object-position:${t.pos}">
      <div class="bcard__body">
        <div>
          <div class="bcard__name">${tx(t.name)}</div>
          <span class="bcard__from">${tx("From")}</span>
          <span class="bcard__price">${t.price ? rm(t.price) : tx("Price on request")}</span>
          ${t.price ? `<span class="bcard__note">${tx("per adult")}</span>` : ""}
        </div>
        <div class="bcard__actions">
          <button type="button" class="bbtn bbtn--solid" data-book="ground" data-id="${t.id}">${tx("Book Now")}</button>
          <button type="button" class="bbtn bbtn--ghost" data-ginfo="${t.id}">${tx("More Info")}</button>
        </div>
      </div>
    </article>`).join("");
}

function openGroundInfo(id) {
  const t = GROUND_TRIPS.find(x => x.id === id);
  showInfo(`
    <!-- Trip photo for now; swap back to a poster once the new one (with current prices) is ready -->
    <div class="pinfo__poster pinfo__poster--photo"><img src="/images/photos/${t.img}.webp" alt="${tx(t.name)}" style="object-position:${t.pos}"></div>
    <div class="pinfo__text">
      <h3 id="pinfoName">${tx(t.name)}</h3>
      <ul class="pinfo__list">${GROUND_INCLUDES.map(x => `<li>${tx(x === "{snorkel}" ? t.snorkel : x)}</li>`).join("")}</ul>
      <div class="pinfo__prices">
        <div><small>${tx("This trip, per adult")}</small><strong>${t.price ? rm(t.price) : tx("On request")}</strong></div>
        ${t.child ? `<div><small>${tx("Child (1–9 years)")}</small><strong>${rm(t.child)}</strong></div>` : ""}
      </div>
      <p class="pinfo__inc">${tx("Guide · Snorkeling · Ferry")}</p>
      <ul class="pinfo__notes">
        <li>${tx("Snorkeling starts at {time}.", { time: SNORKEL.start[t.id] })}</li>
        <li>${tx("One snorkeling trip per day.")}</li>
        <li>${tx("2D1N: snorkeling on your arrival day. Take the {times} boat.", { times: joinOr(SNORKEL.early[t.id]) })}</li>
        <li>${tx("3D2N or longer: any day except your last day.")}</li>
        <li>${tx("Snorkeling on day 1 needs the {times} boat.", { times: joinOr(SNORKEL.early[t.id]) })}</li>
        <li>${tx("3D2N or longer: you can add another island's snorkeling trip.")}</li>
        <li>${tx("<a>WhatsApp us</a> to arrange your snorkeling.").replace("<a>", `<a href="${waLink(SNORKEL_WA_MSG)}" target="_blank" rel="noopener">`)}</li>
      </ul>
      <button type="button" class="btn" data-book="ground" data-id="${t.id}">${tx("Book Now")}</button>
    </div>`);
}
$("bentoGround").addEventListener("click", (e) => {
  const b = e.target.closest("[data-ginfo]");
  if (b) openGroundInfo(b.dataset.ginfo);
});
renderGround();

/* =========================================================
   Things to explore — swipe rows on the page itself (no tab to open):
   snorkeling trips and hotel packages, same cards and buttons as the tabs.
   ========================================================= */
function renderExplore() {
  if (!$("xGround")) return;
  $("xGround").innerHTML = GROUND_TRIPS.map(t => `
    <article class="bcard xcard">
      <img src="/images/photos/${t.img}.webp" alt="" loading="lazy" style="object-position:${t.pos}">
      <div class="bcard__body">
        <div>
          <div class="bcard__name">${tx(t.name.replace("Ferry + ", ""))}</div>
          <span class="bcard__from">${tx("With return ferry, from")}</span>
          <span class="bcard__price">${t.price ? rm(t.price) : tx("Price on request")}</span>
          ${t.price ? `<span class="bcard__note">${tx("per adult")}</span>` : ""}
        </div>
        <div class="bcard__actions">
          <button type="button" class="bbtn bbtn--solid" data-book="ground" data-id="${t.id}">${tx("Book Now")}</button>
          <button type="button" class="bbtn bbtn--ghost" data-ginfo="${t.id}">${tx("More Info")}</button>
        </div>
      </div>
    </article>`).join("");
  $("xGround").classList.toggle("xtrack--fit", GROUND_TRIPS.length <= 3);   // few cards: fill the row on desktop
  $("xHotel").innerHTML = HOTEL_PACKAGES.map(p => `
    <article class="bcard xcard">
      <img src="/images/photos/${p.img || p.id + "-main"}.webp" alt="" loading="lazy" style="object-position:${p.pos || "50% 50%"}">
      <div class="bcard__body">
        <div>
          <div class="bcard__name">${p.name}</div>
          <span class="bcard__from">${hotelFromLabel()}</span>
          <span class="bcard__price">${hotelPrice(p.p2d1n)}</span>
        </div>
        <div class="bcard__actions">
          <button type="button" class="bbtn bbtn--solid" data-book="hotel" data-id="${p.id}">${tx("Check availability")}</button>
          <button type="button" class="bbtn bbtn--ghost" data-pinfo="${p.id}">${tx("More Info")}</button>
        </div>
      </div>
    </article>`).join("");
}
renderExplore();
(() => {
  const sec = $("explore");
  if (!sec) return;
  // arrows move one card; they fade out at the ends
  const sync = (row) => {
    const t = row.querySelector(".xtrack");
    row.querySelector("[data-xprev]").disabled = t.scrollLeft < 4;
    row.querySelector("[data-xnext]").disabled = t.scrollLeft + t.clientWidth > t.scrollWidth - 4;
  };
  sec.querySelectorAll(".xrow").forEach(row => {
    const t = row.querySelector(".xtrack");
    t.addEventListener("scroll", () => sync(row), { passive: true });
    sync(row);
  });
  addEventListener("resize", () => sec.querySelectorAll(".xrow").forEach(sync));
  sec.addEventListener("click", (e) => {
    const nav = e.target.closest("[data-xprev], [data-xnext]");
    if (nav) {
      const t = nav.closest(".xrow").querySelector(".xtrack");
      const step = t.querySelector(".xcard").getBoundingClientRect().width + 14;
      t.scrollBy({ left: nav.hasAttribute("data-xnext") ? step : -step, behavior: "smooth" });
      return;
    }
    const g = e.target.closest("[data-ginfo]"); if (g) { openGroundInfo(g.dataset.ginfo); return; }
    const p = e.target.closest("[data-pinfo]"); if (p) openPkgInfo(p.dataset.pinfo);
  });
})();

/* =========================================================
   Ferry Schedule
   ========================================================= */
const FERRY_SCHEDULE = {
  depart: ["8", "9", "10", "11", "12", "1", "2", "3", "4", "5"].map((h, i) => ({ t: `${h}:00`, ap: i < 4 ? "AM" : "PM" })),
  ret: [{ t: "8:00", ap: "AM" }, { t: "12:00", ap: "PM" }, { t: "4:00", ap: "PM" }],
};
const slotsHTML = (list) => list.map(s => `<div class="sched__slot"><b>${s.t}</b><span>${s.ap}</span></div>`).join("");
const privateFerryLink = waLink("Hi Cucimato! I'd like to request a private ferry.\nDate: \nNumber of people: ");

document.querySelectorAll("[data-sched]").forEach(el => {
  el.innerHTML = `
    <div class="sched__block">
      <div class="sched__head"><strong>${tx("Departure")}</strong><small>${tx("Kuala Besut Jetty")} ${ARR} ${tx("Perhentian Island")}</small></div>
      <div class="sched__grid">${slotsHTML(FERRY_SCHEDULE.depart)}</div>
    </div>
    <div class="sched__block sched__block--ret">
      <div class="sched__head"><strong>${txc("Return", "back")}</strong><small>${tx("Perhentian Island")} ${ARR} ${tx("Kuala Besut Jetty")}</small></div>
      <div class="sched__grid">${slotsHTML(FERRY_SCHEDULE.ret)}</div>
    </div>
    <ul class="sched__notes">
      <li>${tx("Subject to weather and traffic conditions.")}</li>
      <li>${tx("Private ferry on request, <a>WhatsApp us</a>.").replace("<a>", `<a href="${privateFerryLink}" target="_blank" rel="noopener">`)}</li>
      <li>${tx("Please arrive 20 minutes before departure.")}</li>
      <li>${tx("Season: {season}.", { season: SEASON.label })}</li>
    </ul>`;
});

/* ---------- Site chrome: WhatsApp links, intro, mobile menu, year ---------- */
document.querySelectorAll("[data-wa]").forEach(el => {
  const key = el.dataset.wa;
  el.href = waLink(key === "general" ? MSG_GENERAL : msgFor(key));
});

// intro: skip on click/tap or Esc (it also ends by itself via CSS after ~4s)
const skipIntro = () => document.documentElement.classList.add("no-intro");
$("intro").addEventListener("click", skipIntro);
document.addEventListener("keydown", (e) => { if (e.key === "Escape") skipIntro(); }, { once: true });

const nav = document.querySelector(".nav");
const burger = $("burger");
// Desktop menu: when the links, logo and language button don't fit on one line (long words in some
// languages), use the burger menu instead. Measured with the full menu showing.
function fitNav() {
  if (matchMedia("(max-width: 1000px)").matches) { nav.classList.remove("nav--burger"); return; }
  nav.classList.remove("nav--burger", "nav--compact");
  const inner = nav.querySelector(".nav__inner");
  const fits = () => {
    const used = [...inner.children].filter(c => getComputedStyle(c).display !== "none").reduce((w, c) => w + c.getBoundingClientRect().width, 0);
    return nav.querySelector(".brand").getBoundingClientRect().width > 40 && used + 60 <= inner.clientWidth;
  };
  if (fits()) return;
  nav.classList.add("nav--compact");   // longer languages (BM, FR, IT): tighter link spacing first
  if (fits()) return;
  nav.classList.remove("nav--compact");
  nav.classList.add("nav--burger");
}
fitNav();
addEventListener("resize", fitNav);
if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitNav);
burger.addEventListener("click", () => {
  const open = nav.classList.toggle("is-open");
  burger.setAttribute("aria-expanded", open);
});
$("navLinks").addEventListener("click", (e) => {
  if (e.target.closest("a")) { nav.classList.remove("is-open"); burger.setAttribute("aria-expanded", "false"); }
});

$("year").textContent = new Date().getFullYear();
// Language menu keeps the part of the page you were on (#book-ferry etc.)
document.querySelectorAll(".lang__menu a").forEach(a => a.addEventListener("click", () => { if (location.hash) a.href = a.getAttribute("href").split("#")[0] + location.hash; }));

/* =========================================================
   Hero banner slider (2 slides, cross-fade, dots, swipe)
   ========================================================= */
(() => {
  const banner = document.querySelector(".hero__banner");
  if (!banner) return;
  const slides = [...banner.querySelectorAll(".hero__slide")];
  const dots = [...banner.querySelectorAll(".hero__dots button")];
  if (slides.length < 2) return;
  let current = 0, timer = null;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

  const show = (i) => {
    current = (i + slides.length) % slides.length;
    slides.forEach((s, n) => {
      s.classList.toggle("is-active", n === current);
      s.setAttribute("aria-hidden", n !== current);
    });
    dots.forEach((d, n) => d.setAttribute("aria-current", n === current));
  };
  const stop = () => { clearInterval(timer); timer = null; };
  const start = () => { if (!reduce && !timer) timer = setInterval(() => show(current + 1), 6000); };

  dots.forEach((d, n) => d.addEventListener("click", () => { show(n); stop(); start(); }));
  banner.addEventListener("mouseenter", stop);
  banner.addEventListener("mouseleave", start);
  banner.addEventListener("focusin", stop);
  banner.addEventListener("focusout", start);

  let x0 = null;
  banner.addEventListener("touchstart", (e) => { x0 = e.touches[0].clientX; stop(); }, { passive: true });
  banner.addEventListener("touchend", (e) => {
    if (x0 !== null) {
      const dx = e.changedTouches[0].clientX - x0;
      if (Math.abs(dx) > 40) show(current + (dx < 0 ? 1 : -1));
    }
    x0 = null; start();
  });

  start();
})();

/* =========================================================
   Gallery — expanding-slide carousel (active = wide & sharp,
   neighbours = narrow & blurred). One slide is an Instagram reel
   that loads only when tapped.
   pos   = crop focus (object-position)
   grade = light/colour touch-up (CSS filter) so photos match
   ========================================================= */
const GALLERY = [
  { src: "g11", pos: "45% 55%", grade: "contrast(1.04) saturate(1.06)", caption: "Perhentian Island from above", alt: "Aerial view of a Perhentian Island bay with boats heading to the jetty" },
  { src: "g7", pos: "50% 58%", grade: "contrast(1.05) saturate(1.05)", caption: "Snorkeling day out", alt: "Friends in life jackets standing in clear shallow water" },
  { src: "g14", pos: "50% 50%", grade: "contrast(1.05) saturate(1.06)", caption: "Swimming with turtles", alt: "Green sea turtle resting on the sandy seabed" },
  { src: "g8", pos: "50% 55%", grade: "brightness(1.02) contrast(1.04) saturate(1.04)", caption: "Floating together", alt: "Group floating hand in hand in a circle in turquoise water" },
  { src: "g16", pos: "50% 55%", grade: "contrast(1.05) saturate(1.06)", caption: "Clownfish in the coral", alt: "Clownfish hiding in a sea anemone on the coral reef" },
  { src: "g9", pos: "50% 62%", grade: "contrast(1.06) saturate(1.08)", caption: "Sunset with the crew", alt: "Group sitting on the beach watching the sunset" },
  { src: "g15", pos: "55% 52%", grade: "contrast(1.03) saturate(1.04)", caption: "Island views", alt: "Guest in a straw hat at a viewpoint above the turquoise sea" },
  { src: "g12", pos: "55% 50%", grade: "contrast(1.04) saturate(1.04)", caption: "Crystal clear water", alt: "Snorkelers floating in clear water next to a boat" },
  { src: "g17", pos: "45% 55%", grade: "contrast(1.04) saturate(1.05)", caption: "Blacktip reef shark", alt: "Blacktip reef shark swimming over coral with snorkelers above" },
  { src: "g13", pos: "40% 50%", grade: "brightness(.97) contrast(1.08) saturate(1.06)", caption: "Lata Air Berani, Perhentian Island", alt: "Group photo at Lata Air Berani, Perhentian Island" },
  { src: "g10", pos: "50% 45%", grade: "brightness(.95) contrast(1.1) saturate(1.06)", caption: "Ready to cross", alt: "Guests gathered at the jetty before the boat ride" },
];

const playIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>';
const gtrack = $("gtrack");
gtrack.innerHTML = GALLERY.map((g, i) => `
  <button type="button" class="gslide${g.reel ? " gslide--reel" : ""}" data-g="${i}" style="--grade:${g.grade}"
    aria-label="${tx("{i} of {n}", { i: i + 1, n: GALLERY.length })}: ${tx(g.alt)}">
    <img src="${g.reel ? g.poster : `/images/gallery/${g.src}.webp`}" alt="" loading="lazy" style="object-position:${g.pos}">
    ${g.reel ? `<span class="greel__play">${playIcon}</span>` : ""}
    <span class="gslide__cap">
      <span class="gslide__text">${tx(g.caption)}</span>
      <img class="gslide__logo" src="/images/brand/cucimato-logo-white.webp" alt="" width="800" height="587">
    </span>
  </button>`).join("");

const gslides = [...gtrack.children];
let gActive = 0, gTimer = null;
const gReduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

// Sizes: active slide takes a share of the width; the two neighbours fill the rest,
// so exactly 3 slides show. The track slides so the active one sits in view.
function gLayout() {
  const W = $("gslider").clientWidth;
  const gap = W < 560 ? 8 : 12;
  const A = Math.round(W * (W < 560 ? 0.7 : 0.52));
  const n = Math.max(40, Math.round((W - A - 2 * gap) / 2));
  gtrack.style.setProperty("--a", A + "px");
  gtrack.style.setProperty("--n", n + "px");
  gtrack.style.setProperty("--gap", gap + "px");
  const total = A + (GALLERY.length - 1) * (n + gap);
  const left = gActive * (n + gap);
  const offset = Math.min(Math.max(0, left - (n + gap)), Math.max(0, total - W));
  gtrack.style.transform = `translateX(${-offset}px)`;
}

function gShow(i) {
  gActive = (i + GALLERY.length) % GALLERY.length;
  gslides.forEach((s, n) => {
    s.classList.toggle("is-active", n === gActive);
    s.setAttribute("aria-current", String(n === gActive));
  });
  gLayout();
}
const gStop = () => { clearInterval(gTimer); gTimer = null; };
const gStart = () => { if (!gReduce && !gTimer) gTimer = setInterval(() => gShow(gActive + 1), 4000); };

const gview = $("gview");
function gOpen(i) {
  const g = GALLERY[i];
  $("gviewBody").innerHTML = g.reel
    ? `<iframe src="https://www.instagram.com/reel/${g.reel}/embed/" title="Instagram reel by @cucimatopulauperhentian" allowfullscreen loading="lazy"></iframe>`
    : `<img src="/images/gallery/${g.src}.webp" alt="${tx(g.alt)}" style="filter:${g.grade}">`;
  gview.showModal();
  gStop();
}
gtrack.addEventListener("click", (e) => {
  const s = e.target.closest("[data-g]");
  if (!s) return;
  const i = +s.dataset.g;
  if (i === gActive) gOpen(i);          // active slide: open big / play reel
  else { gShow(i); gStop(); gStart(); } // side slide: bring it to the front
});
$("gPrev").addEventListener("click", () => { gShow(gActive - 1); gStop(); gStart(); });
$("gNext").addEventListener("click", () => { gShow(gActive + 1); gStop(); gStart(); });
$("gslider").addEventListener("mouseenter", gStop);
$("gslider").addEventListener("mouseleave", gStart);
$("gslider").addEventListener("keydown", (e) => {
  if (e.key === "ArrowRight") { gShow(gActive + 1); gslides[gActive].focus(); }
  if (e.key === "ArrowLeft") { gShow(gActive - 1); gslides[gActive].focus(); }
});
let gx0 = null;
$("gslider").addEventListener("touchstart", (e) => { gx0 = e.touches[0].clientX; gStop(); }, { passive: true });
$("gslider").addEventListener("touchend", (e) => {
  if (gx0 !== null) {
    const dx = e.changedTouches[0].clientX - gx0;
    if (Math.abs(dx) > 40) gShow(gActive + (dx < 0 ? 1 : -1));
  }
  gx0 = null; gStart();
});
window.addEventListener("resize", gLayout);
// only run the auto-play while the gallery is on screen
new IntersectionObserver(([en]) => { en.isIntersecting ? gStart() : gStop(); }, { threshold: 0.3 }).observe($("gslider"));

const closeGview = () => { gview.close(); $("gviewBody").innerHTML = ""; gStart(); }; // also stops the reel
$("gviewClose").addEventListener("click", closeGview);
gview.addEventListener("click", (e) => { if (e.target === gview) closeGview(); });
gview.addEventListener("cancel", () => { $("gviewBody").innerHTML = ""; gStart(); });

gShow(0);

/* =========================================================
   Google reviews (under the gallery slides)
   Paste each review's text exactly as written on Google into `text`
   (you can shorten it with "…"). Cards without text stay hidden.
   stars: the star count shown on Google (1–5).
   ========================================================= */
const GOOGLE_RATING = { score: 4.8, count: 46 };
const GOOGLE_REVIEWS_URL = "https://www.google.com/maps/search/?api=1&query=Cucimato%20Pulau%20Perhentian%20Kuala%20Besut";
const REVIEWS = [
  { name: "Jazmeen J.", when: "2 months ago", stars: 5,
    text: "Everything was so smooth, and the person in charge was really accommodating with all our enquiries. We stayed at arwana and the place and location wise was perfect because its not too congested with people. …" },
  { name: "Lily S.", when: "5 months ago", stars: 5,
    text: "I took the package for Perhentian Island with CuciMato Perhentian. Had a wonderful 3 days and 2 nights stay. Such a beautiful beach, clean, crystal clear water and very relaxing, just as I needed. …" },
  { name: "Manisah F.", when: "4 months ago", stars: 5,
    text: "Terima kasih pada semua krew cucimato yang terlibat, saya mendapat pengalaman yang seronok sepanjang di perhentian. Thanks to boatman fendi for guiding me during snorkeling point where i can see shark in my eyes! Chalet yang selesa dan makanan yang sedap." },
];

const starRow = (n) => `<span class="stars" aria-label="${tx("{n} out of 5 stars", { n })}">${"★".repeat(Math.round(n))}${"☆".repeat(5 - Math.round(n))}</span>`;
(() => {
  const box = $("greviews");
  const ready = REVIEWS.filter(r => r.text.trim());
  box.innerHTML = `
    <div class="greviews__bar">
      ${starRow(GOOGLE_RATING.score)}
      <strong>${GOOGLE_RATING.score}</strong>
      <span>· ${tx("{n} Google reviews", { n: GOOGLE_RATING.count })}</span>
      <a href="${GOOGLE_REVIEWS_URL}" target="_blank" rel="noopener">${tx("Read all on Google →")}</a>
    </div>
    ${ready.length ? `<div class="greviews__list">${ready.map(r => `
      <figure class="rcard">
        ${r.stars ? starRow(r.stars) : ""}
        <blockquote>${r.text}</blockquote>
        <figcaption><strong>${r.name}</strong><span>${tx(r.when)} · Google</span></figcaption>
      </figure>`).join("")}</div>` : ""}`;
  box.hidden = false;
})();

/* =========================================================
   Booking sheet
   - Ferry Ticket and Ground Packages: "Book Now" (price is fixed).
   - Hotel + Packages: "Check availability" (rooms are confirmed
     with the resort first, so no price is shown here). WhatsApp opens
     with the details filled in, and the same request goes to the form.
   Everything is sent to the "CUCIMATO Booking Form 2027" Google Form,
   which feeds the Cucimato Booking app (Hotel = CM, Ferry/Ground = BS).
   Choice values below must match the Google Form options exactly.
   ========================================================= */
const BOOKING_FORM = {
  action: "https://docs.google.com/forms/d/e/1FAIpQLSddu1zrP8cpOQGOaDvgNoNB9bwXizUQxHKTk9d_RGXYWAIMgQ/formResponse",
  name: "entry.1834496729", phone: "entry.485293669", service: "entry.653706730",
  adults: "entry.1132398241", children: "entry.494899219",
  start: "entry.1522944943", end: "entry.1490842790",
  hotel: "entry.296580635", addons: "entry.1251123119",
  ground: "entry.1185550471", stay: "entry.790395174",
  lang: "entry.525591358",   // "Preferred language" (optional question, first section)
  HOTEL: "Hotel + Package", GROUND: "Ground Package (Ferry Ticket)",
};
// "Preferred language" options in the Google Form (must match exactly)
const FORM_LANG = { en: "English", ms: "Bahasa Melayu", ar: "العربية (Arabic)", fr: "Français (French)", it: "Italiano (Italian)" };
// Ground package option names in the Google Form
const GROUND_FORM_NAME = {
  ferry: "Ferry Ticket",
  perhentian: "Ferry Ticket + Perhentian Island Snorkeling Trip",
  rawa: "Ferry Ticket + Rawa Island Snorkeling Trip",
  redang: "Ferry Ticket + Redang Island Snorkeling Trip",
};
// Add-on activities (Hotel + Packages). price: null = no price shown (quoted in the invoice).
const ADDONS = [
  { value: "Rawa Island Snorkeling Trip", price: null },
  { value: "Redang & Lang Tengah Snorkeling Trip", price: null },
  { value: "Windmills Hiking & Sunset View", price: null },
  { value: "Windmills Sight-seeing & Romantic Beach", price: null },
  { value: "Discovery Scuba Diving", price: null },
  { value: "Fishing Trip", price: null },
  { value: "Action Camera Rental RM90/day", label: "Action Camera Rental", price: 90, unit: "day" },
];

// WhatsApp country codes. Malaysia first (default).
const COUNTRY_CODES = [
  ["+60", "MY"], ["+65", "SG"], ["+673", "BN"], ["+62", "ID"], ["+66", "TH"], ["+63", "PH"], ["+84", "VN"],
  ["+86", "CN"], ["+852", "HK"], ["+886", "TW"], ["+81", "JP"], ["+82", "KR"], ["+91", "IN"],
  ["+966", "SA"], ["+971", "AE"], ["+44", "UK"], ["+49", "DE"], ["+33", "FR"], ["+31", "NL"],
  ["+61", "AU"], ["+64", "NZ"], ["+1", "US/CA"],
];
// Full WhatsApp number, e.g. "+60 123456789". A number typed with its own "+" code is kept as is.
function bkPhone() {
  const raw = bk.phone.trim();
  if (raw.startsWith("+")) { const d = raw.replace(/\D/g, ""); const c = COUNTRY_CODES.map(x => x[0].slice(1)).find(c => d.startsWith(c)) || d.slice(0, 2); return `+${c} ${d.slice(c.length)}`; }
  let d = raw.replace(/\D/g, "");
  const code = bk.cc.slice(1);
  if (d.startsWith(code) && d.length > 9) d = d.slice(code.length); // typed the code without "+"
  if (bk.cc === "+60") d = d.replace(/^0+/, "");                     // 012... -> 12...
  return `${bk.cc} ${d}`;
}

// Boat time dropdown (scrollable picker on phones)
const timeSelect = (name, times) => `<select name="${name}" required>
  <option value=""${bk[name] ? "" : " selected"} disabled>${tx("Select time")}</option>
  ${times.map(t => `<option value="${t}"${t === bk[name] ? " selected" : ""}>${ltr(t)}</option>`).join("")}</select>`;

// Depart times: same times as the Ferry Schedule tab
const DEPART_TIMES = FERRY.departTimes;

const bkSheet = $("bookSheet");
const bk = { mode: "ferry", id: "", start: "", end: "", dep: "", ret: "", cc: "+60", adults: 0, children: 0, addons: new Set(), name: "", phone: "", email: "", stay: "", sending: false, error: "", done: false };
const isoDate = (d) => d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}` : "";
const fromIso = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

function bkItem(en = false) {
  const T = en ? fill : tx;
  if (bk.mode === "airport") { const a = bk.air; return { name: T(a.trip === "oneway" ? "Airport Transfer (One-way)" : "Airport Transfer (Return)"), img: "about-sea", pos: "50% 50%",
    sub: T(a.trip === "oneway" ? "{service} transfer{vehicle}: {pick} → {drop}." : "{service} transfer{vehicle}: {pick} → {drop} and back.",
      { service: T(a.serviceName), vehicle: a.vehicle ? ` (${T(a.vehicle)})` : "", pick: T(a.pick), drop: T(a.drop) }) }; }
  if (bk.mode === "hotel") { const p = HOTEL_PACKAGES.find(x => x.id === bk.id); return { name: p.name, img: p.img || `${p.id}-main`, pos: p.pos || "50% 50%", sub: T("Rooms are confirmed with the resort before any payment.") }; }
  if (bk.mode === "ground") { const t = GROUND_TRIPS.find(x => x.id === bk.id); return { name: T(t.name), img: t.img, pos: t.pos, sub: T("Return ferry from Kuala Besut Jetty, with snorkeling trip."), price: t.price }; }
  if (bk.oneway) return { name: T("Ferry Ticket (One-way)"), img: "about-sea", pos: "50% 50%", sub: T("One-way ferry: {route}.", { route: ROUTE[bk.toJetty ? "toJetty" : "toIsland"].map(x => T(x)).join(en ? " → " : ` ${ARR} `) }) };
  return { name: T("Ferry Ticket"), img: "about-sea", pos: "50% 50%", sub: T("Return ferry: Kuala Besut Jetty ⇄ Perhentian Island.") };
}

function openBooking(mode, id = "") {
  Object.assign(bk, { mode, id, error: "", done: false, sending: false, addons: new Set(), ferryAddons: new Map(), promoCode: "", promoApplied: null, promoMsg: "", promoBusy: false,
    van: { on: false, airport: "KBR", service: "shared", ways: "both", time: "" } });
  bk.oneway = mode === "ferry" && isOneWay();
  bk.toJetty = mode === "ferry" && toJetty();
  if (mode === "ferry") Object.assign(bk, { start: isoDate(ferry.depart), end: isoDate(bk.oneway ? ferry.depart : ferry.ret), dep: ferry.departTime || "", ret: bk.oneway ? "" : ferry.returnTime || "", adults: ferry.adults, children: ferry.children });
  if ($("pkgInfo").open) $("pkgInfo").close();
  bk.snorkDay = 0; bk.snorkDayPicked = false; normalisePlan();
  renderBooking();
  bkSheet.showModal();
  try { track("AddToCart", { content_name: bkItem(true).name, content_category: mode, currency: "MYR" }); } catch {}
}

function bkPrice() {
  if (bk.mode === "airport") return { lines: bk.air.lines, total: bk.air.total };
  if (bk.mode === "ferry") {
    const f = ferryPrice();
    if (f.total == null) return f;
    const extra = [...addonLines(), ...vanLines()];
    return { lines: [...f.lines, ...extra], total: f.total + extra.reduce((t, l) => t + l[1], 0) };
  }
  return bkPriceOther();
}

// Price lines for the chosen snorkeling add-ons
function addonLines() {
  return FERRY_ADDONS.filter(a => bk.ferryAddons?.has(a.id)).flatMap(a => {
    const n = bk.ferryAddons.get(a.id);
    return [
      ...(n.adults ? [[`${tx(a.name)} · ${rm(a.adult)} × ${paxText(n.adults, 0, true)}`, a.adult * n.adults]] : []),
      ...(n.children ? [[`${tx(a.name)} · ${rm(a.child)} × ${paxText(0, n.children, true)}`, a.child * n.children]] : []),
    ];
  });
}

function ferryPrice() {
  if (bk.oneway) {
    const o = FERRY.oneWay;
    if (o.adult == null) return { lines: [], total: null };
    return { lines: [[`${rm(o.adult)} × ${paxText(bk.adults, 0, true)}`, bk.adults * o.adult], ...(bk.children && o.child != null ? [[`${rm(o.child)} × ${paxText(0, bk.children, true)}`, bk.children * o.child]] : [])], total: bk.adults * o.adult + bk.children * (o.child ?? 0) };
  }
  return { lines: [[`${rm(FERRY.adult)} × ${paxText(bk.adults, 0, true)}`, bk.adults * FERRY.adult], ...(bk.children ? [[`${rm(FERRY.child)} × ${paxText(0, bk.children, true)}`, bk.children * FERRY.child]] : [])], total: bk.adults * FERRY.adult + bk.children * FERRY.child };
}

function bkPriceOther() {
  if (bk.mode === "ground") {
    const t = GROUND_TRIPS.find(x => x.id === bk.id), p = t.price, c = t.child;
    if (!p) return { lines: [], total: null };
    if (c == null) return { lines: [[`${rm(p)} × ${paxText(bk.adults, 0, true)}`, bk.adults * p]], total: bk.adults * p, childNote: bk.children > 0 };
    const extra = [...addonLines(), ...vanLines()];
    return { lines: [[`${rm(p)} × ${paxText(bk.adults, 0, true)}`, bk.adults * p], ...(bk.children ? [[`${rm(c)} × ${paxText(0, bk.children, true)}`, bk.children * c]] : []), ...extra],
      total: bk.adults * p + bk.children * c + extra.reduce((t, l) => t + l[1], 0) };
  }
  return null;
}

function bkSumHTML(price) {
  if (!bk.adults && bk.mode !== "airport") return `<div class="muted"><span>${tx("Enter the number of guests to see the price")}</span></div>`;
  return `${price.lines.map(l => `<div><span>${l[0]}</span><span>${rm(l[1])}</span></div>`).join("")}
    ${price.childNote ? `<div class="muted"><span>${tx("Children")}</span><span>${tx("In your invoice")}</span></div>` : ""}
    ${price.total != null && payMode() && bk.promoApplied ? (promoShort(price.total)
      ? `<div class="muted"><span>${tx("Promo {code}: min. spend {min}", { code: esc(bk.promoApplied.code), min: rm(bk.promoApplied.minSpend) })}</span><span>${tx("Not yet")}</span></div>`
      : `<div class="bk__off"><span>${tx("Promo {code}", { code: esc(bk.promoApplied.code) })} (${esc(promoLabel(bk.promoApplied))})</span><span>−${rm(promoOff(price.total))}</span></div>`) : ""}
    ${bk.promoApplied && vanTotal() ? `<div class="muted"><span>${tx("The promo code doesn't apply to the airport transfer.")}</span></div>` : ""}
    ${price.total != null && payMode() ? `<div><span>${tx("Transaction fee ({p}%)", { p: PAY.feePercent })}</span><span>${rm(txnFee(Math.round((price.total - promoOff(price.total)) * 100) / 100))}</span></div>` : ""}
    ${price.total != null ? `<div class="t"><span>${tx(payMode() ? "Total to pay" : "Estimated total")}</span><span>${rm(payMode() ? payTotal(price.total) : price.total)}</span></div>` : `<div class="t"><span>${tx("Price")}</span><span>${tx("On request")}</span></div>`}`;
}

function renderBooking() {
  const it = bkItem(), hotel = bk.mode === "hotel";
  if (bk.done) { renderBookingDone(it); return; }
  const min = isoDate(firstOpen), max = isoDate(lastBookable);
  const price = bkPrice();
  // Guests are typed in (easier for big groups). Empty children = 0.
  const pax = (key, label, placeholder) => `<label class="bk__f">${label}<input type="number" name="${key}" inputmode="numeric" min="${key === "adults" ? 1 : 0}" max="99" value="${bk[key] || ""}" placeholder="${placeholder}"${key === "adults" ? " required" : ""}></label>`;
  $("bkBody").innerHTML = `
    <div class="bk__hero" style="background-image:url(/images/photos/${it.img}.webp);background-position:${it.pos}"></div>
    <form class="bk__in" id="bkForm" novalidate>
      <div>
        <p class="bk__kicker">${tx(hotel ? "Check availability" : "Book now")}</p>
        <h3 class="bk__title" id="bkTitle">${esc(it.name)}</h3>
        <p class="bk__sub">${it.sub}</p>
      </div>
      ${bk.mode === "ferry" ? ferryTripSummary() : bk.mode === "airport" ? airportTripSummary() : `<div class="bk__grid">
        <label class="bk__f">${tx(hotel ? "Check-in" : "Depart Date")}<input type="date" name="start" min="${min}" max="${max}" value="${bk.start}" required></label>
        <label class="bk__f">${tx(hotel ? "Check-out" : "Return Date")}<input type="date" name="end" min="${bk.start || min}" max="${max}" value="${bk.end}" required></label>
      </div>
      ${hotel ? "" : `<div>
        <div class="bk__grid">
          <label class="bk__f">${tx("Depart Time")}${timeSelect("dep", bk.mode === "ground" ? groundDepartTimes() : DEPART_TIMES)}</label>
          <label class="bk__f">${tx("Return Time")}${timeSelect("ret", bk.mode === "ground" ? groundReturnTimes() : FERRY.returnTimes)}</label>
        </div>
        <small class="bk__hint">${tx("Times follow our ferry schedule. If anything changes, we'll WhatsApp you.")}</small></div>`}
      <div class="bk__grid">${pax("adults", tx("Adults"), tx("e.g. 2"))}${pax("children", tx("Children (1–9 years)"), "0")}</div>
      ${bk.mode === "ground" ? `<div class="bk__planbox"><div id="bkIncl">${includedRow()}</div>${payMode() ? `<div id="bkFAddonWrap" data-key="${addonChoices().map(a => a.id).join()}">${ferryAddonPicker()}</div>` : ""}<div class="bk__snork" id="bkSnork">${snorkelNote()}</div></div>` : ""}`}
      ${vanMode() ? `<section class="bk__van" id="bkVan">${vanBox()}</section>` : ""}
      ${hotel ? `<details class="bk__dd"><summary><span class="bk__ddlbl">${tx("Add-on activities (optional)")}</span><strong id="bkAddonVal">${addonSummary()}</strong></summary>
        <div class="bk__ddlist">${ADDONS.map(a => `<label class="bk__ddopt"><input type="checkbox" data-bkaddon="${esc(a.value)}"${bk.addons.has(a.value) ? " checked" : ""}><span>${esc(tx(a.label || a.value))}</span>${a.price ? `<small>+${rm(a.price)}${a.unit ? "/" + tx(a.unit) : ""}</small>` : ""}</label>`).join("")}</div></details>`
        : bk.mode === "airport" ? "" : `<label class="bk__f">${tx("Where are you staying? (optional)")}<input type="text" name="stay" value="${esc(bk.stay)}" placeholder="${tx("Resort or hotel name")}" autocomplete="off"></label>`}
      <div><p class="bk__lbl">${tx("Your details")}</p>
        <div class="bk__stack">
          <label class="bk__f"><span class="sr-only">${tx("Full name")}</span><input type="text" name="name" value="${esc(bk.name)}" placeholder="${tx("Full name")}" autocomplete="name" required></label>
          <div class="bk__phone">
            <label class="bk__f"><span class="sr-only">${tx("Country code")}</span><select name="cc" autocomplete="tel-country-code" dir="ltr">${COUNTRY_CODES.map(([c, n]) => `<option value="${c}"${c === bk.cc ? " selected" : ""}>${n} ${c}</option>`).join("")}</select></label>
            <label class="bk__f"><span class="sr-only">${tx("WhatsApp number")}</span><input type="tel" name="phone" value="${esc(bk.phone)}" placeholder="12 345 6789" autocomplete="tel-national" inputmode="tel" dir="ltr" required></label>
          </div>
          <label class="bk__f"><span class="sr-only">${tx("Email")}</span><input type="email" name="email" value="${esc(bk.email)}" placeholder="${tx("Email")}" autocomplete="email" dir="ltr" required></label>
          ${bk.mode === "airport" ? airportExtraFields() : ""}
        </div></div>
      ${payMode() && bk.mode !== "airport" && price?.total != null ? `<div class="bk__promo">
        <label class="bk__f"><span class="sr-only">${tx("Promo code")}</span><input type="text" name="promoCode" value="${esc(bk.promoCode || "")}" placeholder="${tx("Promo code")}" autocomplete="off" autocapitalize="characters"${bk.promoApplied ? " readonly" : ""}></label>
        ${bk.promoApplied ? `<button type="button" class="btn btn--outline btn--sm" data-promo="remove">${tx("Remove")}</button>` : `<button type="button" class="btn btn--outline btn--sm" data-promo="apply"${bk.promoBusy ? " disabled" : ""}>${tx(bk.promoBusy ? "Checking…" : "Apply")}</button>`}
        ${bk.promoMsg ? `<small class="bk__promomsg${bk.promoApplied ? " is-ok" : ""}">${esc(bk.promoMsg)}</small>` : ""}
      </div>` : ""}
      ${price ? `<div class="bk__sum" id="bkSum">${bkSumHTML(price)}</div>` : ""}
      ${bk.error ? `<p class="bk__err" role="alert">${bk.error}</p>` : ""}
      <button type="submit" class="btn bk__go" ${bk.sending ? "disabled" : ""}>${bk.sending ? tx(payMode() ? "Opening secure payment…" : "Sending…") : hotel ? tx("Check availability on WhatsApp") : payMode() && price?.total != null ? payLabel(price.total) : tx("Confirm booking")}</button>
      <p class="bk__note">${hotel ? tx("WhatsApp opens with your details filled in. Just press Send. No payment yet.") : payMode() ? `${PAY.test ? tx("<b>Test mode:</b> no real money is taken.") + " " : ""}${tx("Secure payment by HitPay: FPX online banking, DuitNow QR, e-wallet or card. A {p}% transaction fee applies to every online payment. Your confirmation and e-ticket are emailed after payment. By paying you agree to our <a>booking terms</a>.", { p: PAY.feePercent }).replace("<a>", '<a href="/terms" target="_blank" rel="noopener">')}` : tx("Your invoice will be sent to your email and WhatsApp within 24 hours. A 50% deposit secures the booking.")}</p>
    </form>`;
}

// Snorkeling add-ons (a second island on Ferry + snorkeling packages): tick-list dropdown
const ferryAddonSummary = () => {
  const names = FERRY_ADDONS.filter(a => bk.ferryAddons?.has(a.id)).map(a => tx(a.name.replace(" Snorkeling Trip", "")));
  return names.length ? tx("{islands} snorkeling", { islands: names.join(tx(", ")) }) : tx("Select a trip");
};
const addonListHTML = () => addonChoices().map(a => `<label class="bk__ddopt"><input type="checkbox" data-bkfaddon="${a.id}"${bk.ferryAddons?.has(a.id) ? " checked" : ""}><span>${tx(a.name)}</span><small>${tx("Adult")} ${rm(a.adult)} · ${tx("Child")} ${rm(a.child)}</small></label>`).join("");
function ferryAddonPicker() {
  const ground = bk.mode === "ground";
  if (!addonChoices().length) return "";
  return `<details class="bk__dd"><summary><span class="bk__ddlbl">${tx("Add another island's snorkeling (optional)")}</span><strong id="bkFAddonVal">${ferryAddonSummary()}</strong></summary>
    <div class="bk__ddlist" id="bkFAddonList">${addonListHTML()}</div></details>
    <div id="bkFAddonPax">${ferryAddonPax()}</div>
    `;
}
// One row per chosen trip: how many adults / children join it (up to the booking's numbers) and which day
function ferryAddonPax() {
  const days = planDays(), n = days.length;
  return FERRY_ADDONS.filter(a => bk.ferryAddons?.has(a.id)).map(a => {
    const cur = bk.ferryAddons.get(a.id);
    const box = (key, label, max) => `<label class="bk__f">${label}<input type="number" name="fa-${key}-${a.id}" inputmode="numeric" min="0" max="${max}" value="${cur[key]}"></label>`;
    const others = planTrips().filter(t => t.id !== a.id && t.day);
    const day = !n ? "" : `<label class="bk__f">${tx("Snorkeling day")}${daySelect("sday-" + a.id, a.id, cur.day, n, others, days)}</label>`;
    return `<div class="bk__fapax"><p class="bk__lbl">${tx(a.name)}</p><div class="bk__grid">${box("adults", tx("Adults"), bk.adults)}${bk.children ? box("children", tx("Children (1–9 years)"), bk.children) : ""}</div>${day}</div>`;
  }).join("");
}
const refreshFerryTotals = () => {
  const price = bkPrice();
  if ($("bkSum")) $("bkSum").innerHTML = bkSumHTML(price);
  const go = bkSheet.querySelector(".bk__go"); if (go && price.total != null) go.textContent = payLabel(price.total);
};
// Pay button text. "Free" only when there is something to book and a promo takes it to RM0
// (before guests are entered the total is RM0 too, which is not free).
const payLabel = (total) => total > 0 && payTotal(total) === 0 ? tx("Confirm free booking") : total > 0 ? tx("Pay now · {price}", { price: rm(payTotal(total)) }) : tx("Pay now");

// Add-on dropdown label: "Select activities", or the chosen names
function addonSummary() {
  const names = ADDONS.filter(a => bk.addons.has(a.value)).map(a => tx(a.label || a.value));
  return names.length ? names.join(tx(", ")) : tx("Select activities");
}

// Book a Ferry: trip details were already chosen in the ferry panel, so only show them here
function ferryTripSummary() {
  const people = paxText(bk.adults, bk.children, true);
  return `<div class="bk__trip">
    <div><small>${tx("Depart")}</small><strong>${shortDate(fromIso(bk.start))} · ${bk.dep}</strong></div>
    ${bk.oneway ? `<div><small>${tx("Trip")}</small><strong>${tx(bk.toJetty ? "One-way, to Kuala Besut" : "One-way, to the island")}</strong></div>` : `<div><small>${txc("Return", "back")}</small><strong>${shortDate(fromIso(bk.end))} · ${bk.ret}</strong></div>`}
    <div><small>${tx("Passengers")}</small><strong>${people}</strong></div>
    <button type="button" class="bk__change" data-bkclose>${tx("Change")}</button>
  </div>`;
}

// Airport Transfer: details were chosen in the airport panel, so only show them here
function airportTripSummary() {
  const a = bk.air;
  return `<div class="bk__trip">
    <div><small>${tx("Pick-up")}</small><strong>${shortDate(fromIso(a.date))} · ${a.time}</strong></div>
    ${a.trip === "oneway" ? `<div><small>${tx("Trip")}</small><strong>${tx("One-way, {service}", { service: tx(a.serviceName) })}</strong></div>` : `<div><small>${tx("Return pick-up")}</small><strong>${shortDate(fromIso(a.returnDate))} · ${a.returnTime}</strong></div>`}
    <div><small>${tx("Passengers")}</small><strong>${paxText(a.adults, a.children)}</strong></div>
    <button type="button" class="bk__change" data-bkclose>${tx("Change")}</button>
  </div>`;
}

// Airport: flight details (so the driver can follow the flight), or the hotel/address for a city pick-up
const airArrives = (a) => a.trip === "return" || a.fromAirport;   // a leg starts at the airport/city
const airLeaves = (a) => a.trip === "return" || !a.fromAirport;   // a leg ends at the airport/city
function airportExtraFields() {
  const a = bk.air;
  if (!a.isAirport) return `<label class="bk__f">${tx("Hotel or address in {city}", { city: esc(a.city) })}<input type="text" name="address" value="${esc(bk.address || "")}" placeholder="${tx("Where we pick you up / drop you off")}" autocomplete="street-address" required></label>`;
  return flightFields(airArrives(a), airLeaves(a), a.place);
}
// Arrival / departure flight boxes (Airport Transfer, and the airport transfer added to a ferry booking)
function flightFields(arrives, leaves, place) {
  const flight = (key, label) => `<div><p class="bk__lbl">${label}</p><div class="bk__grid">
      <label class="bk__f"><span class="sr-only">${tx("Flight number")}</span><input type="text" name="${key}Flight" value="${esc(bk[key + "Flight"] || "")}" placeholder="${tx("Flight number")}" autocomplete="off" autocapitalize="characters" required></label>
      <label class="bk__f"><span class="sr-only">${tx("Airline")}</span><input type="text" name="${key}Airline" list="bkAirlines" value="${esc(bk[key + "Airline"] || "")}" placeholder="${tx("Airline")}" autocomplete="off" required></label>
    </div><small class="bk__hint">${tx("e.g. AK6220 · AirAsia")}</small></div>`;
  return `${arrives ? flight("arr", tx("Arrival flight · landing at {place}", { place: esc(tx(place)) })) : ""}${leaves ? flight("dep", tx("Departure flight · from {place}", { place: esc(tx(place)) })) : ""}
    <datalist id="bkAirlines">${AIRPORT.airlines.map(x => `<option value="${x}">`).join("")}</datalist>`;
}

/* ---------- Airport transfer added to a ferry ticket or a ferry + snorkeling package (one payment) ----------
   Dates and passengers follow the ferry. bk.van keeps what the guest picked; vanPlan() works out what is
   really possible for the boat times and group size. Same rules as readTransfer() in functions/_lib/pricing.js. */
const vanMode = () => (bk.mode === "ferry" || bk.mode === "ground") && payMode();
const mins = (t) => { const [h, m] = t.split(/[: ]/).map(Number); return (h % 12 + (t.endsWith("PM") ? 12 : 0)) * 60 + m; };
function vanPlan() {
  const v = bk.van;
  if (!v?.on || !vanMode()) return null;
  const a = AIRPORT.places.find(x => x.code === v.airport), pax = bk.adults + bk.children;
  const sharedOk = Boolean(a.shared) && (pax === 0 || pax >= AIRPORT.sharedMin);
  const service = sharedOk ? v.service : "private", shared = service === "shared";
  const ways = bk.oneway ? (bk.toJetty ? "from" : "to") : v.ways;
  const to = ways !== "from", from = ways !== "to";
  const lead = AIRPORT.leadHours[a.code] * 60;
  const times = !to || !bk.dep ? [] : (shared ? AIRPORT.sharedTimes.fromPlace : AIRPORT.privateTimes).filter(t => mins(t) + lead <= mins(bk.dep));
  // suggested pick-up: the latest one with an extra hour to spare, else the latest that fits
  const time = times.includes(v.time) ? v.time : times.filter(t => mins(t) + lead + 60 <= mins(bk.dep)).pop() || times[times.length - 1] || "";
  const backBoat = bk.oneway ? bk.dep : bk.ret;
  const backTime = from && backBoat ? (shared ? AIRPORT.sharedTimes.fromJetty : AIRPORT.jettyTimes).find(t => mins(t) > mins(backBoat)) || "" : "";
  const wait = (to && !bk.dep) || (from && !backBoat);
  let error = "";
  if (pax > AIRPORT.maxPax || (!shared && pax > 15)) error = tx("Your group is too big to book the transfer here. Please untick it and WhatsApp us.");
  else if (to && bk.dep && !times.length) error = shared ? tx("No shared transfer reaches the jetty in time for the {time} boat. Please choose private or a later boat.", { time: ltr(bk.dep) })
    : tx("No airport transfer reaches the jetty in time for the {time} boat. Please choose a later boat.", { time: ltr(bk.dep) });
  else if (from && backBoat && !backTime) error = tx("There is no airport transfer after the {time} boat. Please choose an earlier boat.", { time: ltr(backBoat) });
  const q = pax && !error ? airportQuote(a, service, bk.adults, bk.children, ways === "both" ? 2 : 1) : null;
  return { a, service, ways, to, from, sharedOk, times, time, backBoat, backTime, wait, error, lines: q?.total != null ? q.lines : [], total: q?.total || 0 };
}
const vanTotal = () => vanPlan()?.total || 0;
const vanLines = () => (vanPlan()?.lines || []).map(([label, n]) => [`${tx("Airport Transfer")} · ${label}`, n]);
function vanBox() {
  const p = vanPlan();
  const head = `<label class="bk__vantop"><input type="checkbox" data-van="on"${bk.van.on ? " checked" : ""}><span><strong>${tx("Add airport transfer (optional)")}</strong><small>${tx("Between KBR or TGG airport and Kuala Besut Jetty. Pay together with your ferry.")}</small></span></label>`;
  if (!p) return head;
  const sel = (key, label, cur, opts) => `<label class="bk__f">${label}<select data-van="${key}">${opts.map(([v, t, off]) => `<option value="${v}"${v === cur ? " selected" : ""}${off ? " disabled" : ""}>${t}</option>`).join("")}</select></label>`;
  const WAYS = [["both", tx("Both ways")], ["to", tx("Airport to jetty")], ["from", tx("Jetty to airport")]];
  const day = (iso) => iso ? shortDate(fromIso(iso)) : "";
  const legs = [
    ...(p.to && p.time ? [[day(bk.start), tx("{time} pick-up at {airport}, then the {boat} boat to the island", { time: ltr(p.time), airport: tx(p.a.short), boat: ltr(bk.dep) })]] : []),
    ...(p.from && p.backTime ? [[day(bk.oneway ? bk.start : bk.end), tx("{boat} boat from the island, then {time} pick-up at the jetty to {airport}", { boat: ltr(p.backBoat), time: ltr(p.backTime), airport: tx(p.a.short) })]] : []),
  ];
  return `${head}
    ${sel("airport", tx("Airport"), p.a.code, AIRPORT.places.map(x => [x.code, tx(x.name)]))}
    <div class="bk__grid">
      ${sel("service", tx("Transfer Type"), p.service, [["shared", tx("Shared Trip"), !p.sharedOk], ["private", tx("Private Trip")]])}
      ${sel("ways", tx("Which way?"), p.ways, bk.oneway ? WAYS.filter(w => w[0] === p.ways) : WAYS)}
    </div>
    ${p.sharedOk ? "" : `<small class="bk__hint">${tx(p.a.shared ? "Shared trips need at least 2 passengers." : "Only private trips from Kuala Terengganu Airport.")}</small>`}
    ${p.error ? `<p class="bk__err">${p.error}</p>` : p.wait ? `<small class="bk__hint">${tx("Choose your boat times to see the pick-up times.")}</small>` : `
    ${p.to ? sel("time", tx("Airport pick-up time"), p.time, p.times.map(t => [t, ltr(t)])) : ""}
    <div class="bk__vanlegs">${legs.map(([d, t]) => `<div><small>${d}</small>${t}</div>`).join("")}</div>`}
    ${p.error ? "" : flightFields(p.to, p.from, p.a.name)}`;
}
// Re-draw the airport transfer box (keeps the keyboard focus on the same field)
function refreshVan() {
  const box = $("bkVan");
  if (!box) return;
  const key = box.contains(document.activeElement) ? document.activeElement.dataset.van : "";
  box.innerHTML = vanBox();
  if (key) box.querySelector(`[data-van="${key}"]`)?.focus();
}

// Opened by the Airport Transfer panel when the trip has an online price
function openAirportBooking(details) { bk.air = details; openBooking("airport"); }

// Hotel request: the WhatsApp message the guest sends us (English, for our team)
function hotelWaMsg() {
  const nights = Math.round((fromIso(bk.end) - fromIso(bk.start)) / 864e5);
  return ["Hi Cucimato! I'd like to check room availability.", "", `*${bkItem(true).name}*`,
    `Check-in: ${fmtDateEn(fromIso(bk.start))}`, `Check-out: ${fmtDateEn(fromIso(bk.end))} (${nights} night${nights === 1 ? "" : "s"})`,
    `Guests: ${paxText(bk.adults, bk.children, true, true)}`, `Add-ons: ${[...bk.addons].join(", ") || "None"}`, "",
    `Name: ${bk.name.trim()}`, `Phone: ${bkPhone()}`, `Email: ${bk.email.trim()}`].join("\n");
}

function renderBookingDone(it) {
  const hotel = bk.mode === "hotel";
  const when = `${fmtDate(fromIso(bk.start))}${bk.end && bk.end !== bk.start ? " – " + fmtDate(fromIso(bk.end)) : ""}`;
  const whenEn = `${fmtDateEn(fromIso(bk.start))}${bk.end && bk.end !== bk.start ? " – " + fmtDateEn(fromIso(bk.end)) : ""}`;
  const people = paxText(bk.adults, bk.children, true);
  const steps = (hotel
    ? [["ok", "Request saved", "Just now"], ["now", "Press Send in WhatsApp", "Your details are already filled in"], ["", "We check the room and reply on WhatsApp", "Usually within 24 hours"], ["", "Invoice and 50% deposit", "Sent by email and WhatsApp"], ["", "Booking confirmed", "Receipt after the deposit"]]
    : [["ok", "Booking received", "Just now"], ["now", "Invoice on its way", "Within 24 hours, by email and WhatsApp"], ["", "Pay the 50% deposit", "Bank transfer, details in the invoice"], ["", "Booking confirmed", "Receipt after the deposit"]])
    .map(([c, a, b]) => [c, tx(a), tx(b)]);
  const msg = hotel ? hotelWaMsg() : [`Hi Cucimato! I just booked on your website.`, `${bkItem(true).name}`, `Dates: ${whenEn}`, `Guests: ${paxText(bk.adults, bk.children, true, true)}`, ...(bk.toJetty ? ["One-way to Kuala Besut Jetty", `Depart time (from the island): ${bk.dep}`] : [`Depart time: ${bk.dep}`, ...(bk.oneway ? ["One-way"] : [`Return time: ${bk.ret}`])]), `Name: ${bk.name}`].join("\n");
  $("bkBody").innerHTML = `
    <div class="bk__done">
      <div class="bk__tick" aria-hidden="true">✓</div>
      <h3 class="bk__title" id="bkTitle" style="padding:0">${tx(hotel ? "One last step: press Send in WhatsApp" : "Booking received")}</h3>
      <p class="bk__sub">${esc(it.name)} · ${when} · ${people}</p>
      <ul class="bk__tl">${steps.map(s => `<li><i class="${s[0]}">${s[0] === "ok" ? "✓" : ""}</i><div>${s[1]}<small>${s[2]}</small></div></li>`).join("")}</ul>
      <a class="btn btn--wa" href="${waLink(msg)}" target="_blank" rel="noopener">${tx(hotel ? "Open WhatsApp" : "Chat with us on WhatsApp")}</a>
      <button type="button" class="btn btn--outline" data-bkclose>${tx("Done")}</button>
    </div>`;
}

function bkValidate() {
  if ((bk.mode === "ferry" || bk.mode === "ground") && bk.ferryAddons) {
    for (const [id, n] of bk.ferryAddons) if (n.adults + n.children < 1) return tx("Enter how many people join the {trip}, or untick it.", { trip: tx(FERRY_ADDONS.find(a => a.id === id).name) });
    const n = planDays().length;
    if (n) for (const t of planTrips()) {
      const name = tx("{island} snorkeling", { island: tx(islandName(t.id)) });
      if (!t.day) return tx("Please choose a day for the {name}.", { name });
      if (t.day >= n) return tx("Snorkeling can't be on your last day. Please choose another day for the {name}.", { name });
      const why = dayProblem(t.id, t.day, n, planTrips().filter(o => o.id !== t.id && o.day));
      if (why) return tx("The {name} can't be on day {n}: {why}.", { name, n: t.day, why });
    }
  }
  const van = vanPlan();
  if (van && bk.adults) {
    const has = (k) => String(bk[k] || "").trim().length >= 2;
    if (van.error) return van.error;
    if (van.to && (!has("arrAirline") || !has("arrFlight"))) return tx("Please enter your arrival flight number and airline.");
    if (van.from && (!has("depAirline") || !has("depFlight"))) return tx("Please enter your departure flight number and airline.");
  }
  if (bk.mode === "airport") {
    const a = bk.air, has = (k) => String(bk[k] || "").trim().length >= 2;
    if (!a.isAirport && (bk.address || "").trim().length < 4) return tx("Please enter your hotel or address in {city}.", { city: a.city });
    if (a.isAirport && airArrives(a) && (!has("arrAirline") || !has("arrFlight"))) return tx("Please enter your arrival flight number and airline.");
    if (a.isAirport && airLeaves(a) && (!has("depAirline") || !has("depFlight"))) return tx("Please enter your departure flight number and airline.");
  }
  if (bk.mode !== "airport") {
  if (!bk.start || !bk.end) return tx("Please choose your dates.");
  if (bk.end < bk.start) return tx("Your return date is before your departure date.");
  if (bk.mode === "ground" && bk.end === bk.start) return tx("Packages need at least 1 night on the island (2D1N). Please choose a later return date.");
  if (bk.mode === "ground" && bk.dep && !groundDepartTimes().includes(bk.dep)) return tx("Snorkeling on day 1 needs the {times} boat.", { times: joinOr(groundDepartTimes()) });
  if (!inSeason(fromIso(bk.start)) || !inSeason(fromIso(bk.end))) return OFF_SEASON_MSG;
  if (bk.mode !== "hotel" && !bk.dep) return tx("Please choose your depart time.");
  if (bk.mode !== "hotel" && !bk.oneway && !bk.ret) return tx("Please choose your return time.");
  if (!bk.adults) return tx("Please enter the number of adults.");
  if (bk.adults + bk.children > 99) return tx("For groups above 99 guests, please WhatsApp us.");
  }
  if (bk.name.trim().length < 2) return tx("Please enter your full name.");
  const local = bkPhone().replace(/^\+\d+\s/, "");
  if (local.length < 7 || local.length > 12) return tx("Please enter your WhatsApp number with the right country code.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(bk.email.trim())) return tx("Please enter a valid email for your invoice.");
  const total = bkPrice()?.total;
  if (payMode() && total != null && promoShort(total)) return tx("The promo code {code} needs a minimum spend of {min}. Add guests or trips, or remove the code.", { code: esc(bk.promoApplied.code), min: rm(bk.promoApplied.minSpend) });
  return "";
}

/* ---------- Online payment (HitPay through /api/pay on Cloudflare) ----------
   Book a ferry, Ferry + snorkeling packages and Airport Transfer are paid online. The server works the price out
   again; the page only sends the trip details. If payment isn't available (e.g. the
   site runs somewhere without the payment functions), ferry falls back to the old
   "invoice by email" booking and airport falls back to WhatsApp. */
const PAY = { enabled: false, test: false, endpoint: "/api/pay", feePercent: 4 };
// 4% transaction fee on every online payment (any method). Same sum as functions/_lib/pricing.js
const txnFee = (base) => Math.round(base * PAY.feePercent) / 100;
// Promo code (checked by /api/promo, applied again on the server), then the fee on the lower price
// No discount below the code's minimum spend (trip price before the fee)
// "5% off" / "RM10 off" (+ ", min. spend RM130") in the guest's language, from the code's numbers
const promoLabel = (p) => !p ? "" : (p.kind === "percent" ? tx("{n}% off", { n: p.value }) : tx("RM{n} off", { n: p.value }))
  + (p.minSpend ? tx(", min. spend RM{n}", { n: p.minSpend }) : "");
// An airport transfer added to a ferry booking is never discounted: the code counts on the ferry part only
const promoShort = (total) => Boolean(bk.promoApplied?.minSpend && total - vanTotal() < bk.promoApplied.minSpend);
const promoOff = (total) => { const p = bk.promoApplied, base = total - vanTotal(); return !p || promoShort(total) ? 0 : Math.min(base, Math.round((p.kind === "percent" ? base * p.value / 100 : p.value) * 100) / 100); };
const payTotal = (base) => { const net = Math.round((base - promoOff(base)) * 100) / 100; return Math.round((net + txnFee(net)) * 100) / 100; };
// Ask the server once whether online payment is switched on (off on GitHub Pages or until HitPay is set up)
fetch(PAY.endpoint, { cache: "no-store" })
  .then(r => r.ok ? r.json() : null)
  .then(d => { PAY.enabled = Boolean(d?.enabled); PAY.test = Boolean(d?.test); if (bkSheet.open && !bk.done && !bk.sending) renderBooking(); })
  .catch(() => {});
const payMode = () => PAY.enabled && (bk.mode === "ferry" || bk.mode === "airport" || (bk.mode === "ground" && GROUND_TRIPS.find(x => x.id === bk.id)?.child != null));

function payPayload() {
  const who = { name: bk.name.trim(), email: bk.email.trim(), phone: bkPhone() };
  if (bk.mode === "airport") {
    const a = bk.air;
    const f = (k) => String(bk[k] || "").trim();
    return { type: "airport", trip: a.trip, airport: a.code, service: a.service, direction: a.fromAirport ? "fromAirport" : "toAirport",
      date: a.date, returnDate: a.returnDate, time: a.time, returnTime: a.returnTime, adults: a.adults, children: a.children, ...who, promo: bk.promoApplied?.code || "",
      ...(a.isAirport ? { arrAirline: airArrives(a) ? f("arrAirline") : "", arrFlight: airArrives(a) ? f("arrFlight").toUpperCase() : "",
        depAirline: airLeaves(a) ? f("depAirline") : "", depFlight: airLeaves(a) ? f("depFlight").toUpperCase() : "" } : { address: f("address") }) };
  }
  const addons = [...(bk.ferryAddons || new Map())].map(([id, n]) => ({ id, adults: n.adults, children: n.children, ...(planDays().length ? { day: n.day } : {}) })).filter(a => a.adults + a.children > 0);
  const van = vanPlan(), fl = (k) => String(bk[k] || "").trim();
  const transfer = van ? { transfer: { airport: van.a.code, service: van.service, ways: van.ways, time: van.time,
    arrAirline: van.to ? fl("arrAirline") : "", arrFlight: van.to ? fl("arrFlight").toUpperCase() : "",
    depAirline: van.from ? fl("depAirline") : "", depFlight: van.from ? fl("depFlight").toUpperCase() : "" } } : {};
  if (bk.mode === "ground") return { ...transfer, type: "ground", package: bk.id, trip: "return", date: bk.start, returnDate: bk.end, time: bk.dep, returnTime: bk.ret,
    adults: bk.adults, children: bk.children, snorkelDay: bk.snorkDay, addons, stay: bk.stay.trim(), ...who, promo: bk.promoApplied?.code || "" };
  return { ...transfer, type: "ferry", trip: bk.oneway ? "oneway" : "return", stay: bk.stay.trim(), direction: bk.toJetty ? "toJetty" : "toIsland",
    date: bk.start, returnDate: bk.end, time: bk.dep, returnTime: bk.ret, adults: bk.adults, children: bk.children, ...who, promo: bk.promoApplied?.code || "",
    addons };
}

// Returns { url, reference } on success, { unavailable: true } when payment isn't set up, or { error }
async function startPayment() {
  try {
    const res = await fetch(PAY.endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...payPayload(), lang: LANG }) });
    const data = await res.json().catch(() => null);
    if (res.ok && data?.url) return data;
    if (!data || res.status === 503 || res.status === 404 || res.status === 405 || res.status === 501) return { unavailable: true };
    return { error: data.error ? tx(data.error) : tx("We couldn't start the payment.") };
  } catch { return { unavailable: true }; }
}

async function bkSubmit() {
  bk.error = bkValidate();
  if (bk.error) { renderBooking(); bkSheet.querySelector(".bk__err")?.scrollIntoView({ block: "center" }); return; }
  if (payMode()) {
    bk.sending = true; renderBooking();
    const pay = await startPayment();
    if (pay.url) {
      bk.payRef = pay.reference;           // the server already handed the trip to the booking app
      track("InitiateCheckout", { value: Number(pay.amount) || 0, currency: "MYR", content_name: bkItem(true).name, content_category: bk.mode,
        num_items: (Number(bk.adults) || 0) + (Number(bk.children) || 0) || undefined }, pay.id);
      // a short pause so the ad event leaves before the page changes (none when the pixel is off)
      setTimeout(() => { location.href = pay.url; }, window.fbq ? 400 : 0);   // HitPay secure checkout
      return;
    }
    bk.sending = false;
    if (pay.error) { bk.error = `${esc(pay.error)} ${tx("Or <a>WhatsApp us</a>.").replace("<a>", `<a href="${waLink(MSG_GENERAL)}" target="_blank" rel="noopener">`)}`; renderBooking(); return; }
    if (bk.mode === "airport") { bk.error = tx("Online payment isn't available right now. <a>Book on WhatsApp</a> instead.").replace("<a>", `<a href="${esc(bk.air.waHref)}" target="_blank" rel="noopener">`); renderBooking(); return; }
    // ferry: fall through to the normal booking (invoice by email)
  }
  const hotel = bk.mode === "hotel", sent = sendBookingForm();
  // Hotel: WhatsApp opens at once, inside the tap, or the browser blocks it. The request is saved in the booking app too.
  const wa = hotel ? window.open(waLink(hotelWaMsg()), "_blank") : null;
  if (wa) try { wa.opener = null; } catch {}
  bk.sending = true; renderBooking();
  try {
    await sent;
    bk.done = true;
    if (hotel && !wa) setTimeout(() => { location.href = waLink(hotelWaMsg()); }, 600);   // new tab blocked (e.g. inside the Instagram app): open it here
    track("Lead", { content_name: bkItem(true).name, content_category: bk.mode });   // booking sent without online payment (hotel request, invoice by email)
  } catch {
    bk.error = tx(bk.mode === "hotel" ? "We couldn't send your request. Please check your connection, or <a>WhatsApp us</a>." : "We couldn't send your booking. Please check your connection, or <a>WhatsApp us</a>.").replace("<a>", `<a href="${waLink(MSG_GENERAL)}" target="_blank" rel="noopener">`);
  }
  bk.sending = false; renderBooking();
  bkSheet.scrollTop = 0;
}

// Sends the booking to the Google Form that feeds the booking app
async function sendBookingForm() {
  const F = BOOKING_FORM, hotel = bk.mode === "hotel";
  const p = new URLSearchParams();
  p.append("emailAddress", bk.email.trim());
  p.append(F.name, bk.name.trim());
  p.append(F.phone, bkPhone());
  p.append(F.service, hotel ? F.HOTEL : F.GROUND);
  if (F.lang) p.append(F.lang, FORM_LANG[LANG] || FORM_LANG.en);   // guest's language, for our emails to them
  p.append(F.adults, String(bk.adults));
  p.append(F.children, String(bk.children));
  [["start", bk.start], ["end", bk.end]].forEach(([k, v]) => {
    const [y, m, d] = v.split("-");
    p.append(F[k] + "_year", y); p.append(F[k] + "_month", String(+m)); p.append(F[k] + "_day", String(+d));
  });
  if (hotel) {
    p.append(F.hotel, bkItem().name);
    bk.addons.forEach(a => p.append(F.addons, a));
    p.append("pageHistory", "0,1");
  } else {
    p.append(F.ground, GROUND_FORM_NAME[bk.mode === "ferry" ? "ferry" : bk.id]);
    const oneWayTag = bk.oneway ? (bk.toJetty ? "ONE-WAY Perhentian → Kuala Besut" : "ONE-WAY Kuala Besut → Perhentian") : "";
    const payTag = bk.payRef ? `PAY ONLINE ${bk.payRef}` : "";
    const van = vanPlan(), fl = (k) => String(bk[k] || "").trim();
    const vanTag = van ? `AIRPORT TRANSFER ${van.a.code} ${van.service}, ${[van.to ? `airport pick-up ${van.time} (${fl("arrFlight")} ${fl("arrAirline")})` : "", van.from ? `jetty pick-up ${van.backTime} (${fl("depFlight")} ${fl("depAirline")})` : ""].filter(Boolean).join(", ")}` : "";
    p.append(F.stay, [bk.stay.trim(), vanTag, payTag, oneWayTag, `${bk.toJetty ? "Boat from island" : "Depart boat"}: ${bk.dep}`, bk.oneway ? "" : `Return boat: ${bk.ret}`,
      bk.mode === "ground" && bk.snorkDay ? `Snorkeling: ${planDays()[bk.snorkDay - 1].date} ${SNORKEL.start[bk.id]}` : ""].filter(Boolean).join(" | "));
    p.append("pageHistory", "0,2");
  }
  await fetch(F.action, { method: "POST", mode: "no-cors", keepalive: true, body: p });   // keepalive: still sent when WhatsApp takes over the screen
}

document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-book]");
  if (b) { e.preventDefault(); openBooking(b.dataset.book, b.dataset.id); }
});
$("bkClose").addEventListener("click", () => bkSheet.close());
bkSheet.addEventListener("click", (e) => {
  if (e.target === bkSheet || e.target.closest("[data-bkclose]")) { bkSheet.close(); return; }
  const pr = e.target.closest("[data-promo]");
  if (pr) { pr.dataset.promo === "remove" ? Object.assign(bk, { promoApplied: null, promoMsg: "", promoCode: "" }) && renderBooking() : applyPromo(); return; }
  const fa = e.target.closest("[data-bkfaddon]");
  if (fa) {
    const v = fa.dataset.bkfaddon;
    fa.checked ? bk.ferryAddons.set(v, { adults: bk.adults, children: bk.children, day: 0 }) : bk.ferryAddons.delete(v);
    refreshPlan();
    return;
  }
  const add = e.target.closest("[data-bkaddon]");
  if (add) { const v = add.dataset.bkaddon; add.checked ? bk.addons.add(v) : bk.addons.delete(v); $("bkAddonVal").textContent = addonSummary(); }
});
bkSheet.addEventListener("input", (e) => {
  const n = e.target.name;
  if (!n) return;
  const fm = n.match(/^fa-(adults|children)-(\w+)$/);
  if (fm) {
    const cur = bk.ferryAddons.get(fm[2]);
    if (cur) {
      const max = fm[1] === "adults" ? bk.adults : bk.children;
      cur[fm[1]] = Math.min(paxNum(e.target.value), max); cur.edited = true;
      if (e.target.value !== "" && paxNum(e.target.value) > max) e.target.value = String(max);
      refreshFerryTotals();
    }
    return;
  }
  const sd = n.match(/^sday-(\w+)$/);
  if (sd) {
    const v = Number(e.target.value) || 0;
    if (sd[1] === "pkg") { bk.snorkDay = v; bk.snorkDayPicked = true; } else if (bk.ferryAddons.get(sd[1])) bk.ferryAddons.get(sd[1]).day = v;
    refreshPlan();
    return;
  }
  if (n === "adults" || n === "children") {
    bk[n] = paxNum(e.target.value);
    for (const a of (bk.ferryAddons || new Map()).values()) {
      if (!a.edited) { a.adults = bk.adults; a.children = bk.children; } else { a.adults = Math.min(a.adults, bk.adults); a.children = Math.min(a.children, bk.children); }
    }
    if (bk.mode === "ground" && $("bkFAddonPax")) $("bkFAddonPax").innerHTML = ferryAddonPax();
    refreshVan();
    const price = bkPrice();
    if (price && $("bkSum")) $("bkSum").innerHTML = bkSumHTML(price);
    const go = bkSheet.querySelector(".bk__go");
    if (go && payMode() && price?.total != null && !bk.sending) go.textContent = payLabel(price.total);
    return;
  }
  bk[n] = e.target.value;
  if (n === "start") {
    const endEl = bkSheet.querySelector('[name="end"]');
    endEl.min = bk.start;
    if (bk.end && bk.end < bk.start) { bk.end = ""; endEl.value = ""; }
  }
  if (bk.mode === "ground" && ["start", "end", "dep", "ret"].includes(n)) { refreshPlan(); refreshVan(); }
});
bkSheet.addEventListener("change", (e) => {
  const k = e.target.dataset?.van;
  if (!k) return;
  bk.van[k] = k === "on" ? e.target.checked : e.target.value;
  refreshVan(); refreshFerryTotals();
});
bkSheet.addEventListener("submit", (e) => { e.preventDefault(); bkSubmit(); });
// Enter in the promo box applies the code instead of paying
bkSheet.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.name === "promoCode") { e.preventDefault(); applyPromo(); } });

async function applyPromo() {
  const code = String(bk.promoCode || "").trim().toUpperCase();
  if (!code) { bk.promoMsg = tx("Enter a promo code."); renderBooking(); return; }
  Object.assign(bk, { promoBusy: true, promoMsg: "" }); renderBooking();
  try {
    const res = await fetch(`/api/promo?code=${encodeURIComponent(code)}&type=${bk.mode === "airport" || bk.mode === "ground" ? bk.mode : "ferry"}`, { cache: "no-store" });
    const d = await res.json().catch(() => ({}));
    if (res.ok && d.code) Object.assign(bk, { promoApplied: d, promoCode: d.code, promoMsg: tx("{code} applied: {label}", { code: d.code, label: promoLabel(d) }) });
    else Object.assign(bk, { promoApplied: null, promoMsg: d.error ? tx(d.error) : tx("This promo code isn't valid.") });
  } catch { Object.assign(bk, { promoApplied: null, promoMsg: tx("We couldn't check the promo code. Please try again.") }); }
  bk.promoBusy = false; renderBooking();
  bkSheet.querySelector(".bk__promo")?.scrollIntoView({ block: "center" });
}

/* =========================================================
   Airport Transfer — Kota Bharu (KBR) / Kuala Terengganu (TGG) airport <-> Kuala Besut Jetty
   shared:  RM per person, per way (null = no shared van there). Min 2 passengers, fixed times.
   private: RM per vehicle, per way (published rate + RM20), one price per size in vehicles[].
   Return = 2 ways. Keep in step with functions/_lib/pricing.js (the server works the price out again).
   ========================================================= */
const AIRPORT_REQUEST_MSG = "Hi Cucimato! I have a special request for my airport transfer.\nDate: \nNumber of passengers: \nMy request: ";
const AIRPORT = {
  jetty: "Kuala Besut Jetty",
  places: [
    { code: "KBR", short: "KBR Airport", name: "Kota Bharu Airport (KBR)", airport: true, shared: { adult: 35, child: 30 }, private: [130, 215, 265, 315] },
    { code: "TGG", short: "TGG Airport", name: "Kuala Terengganu Airport (TGG)", airport: true, shared: null, private: [200, 275, 325, 375] },
  ],
  vehicles: [{ max: 4, name: "Car (1–4 pax)" }, { max: 8, name: "8-seater van" }, { max: 12, name: "12-seater van" }, { max: 15, name: "15-seater van" }],
  serviceName: { private: "Private", shared: "Shared" },
  typeLabel: { private: "Private Trip", shared: "Shared Trip" },   // options in the "Transfer Type" dropdown
  sharedMin: 2,
  // Shared van departures (from the airport/city, and from the jetty)
  sharedTimes: { fromPlace: ["8:00 AM", "11:00 AM", "3:00 PM"], fromJetty: ["9:00 AM", "1:00 PM", "5:00 PM"] },
  // Private: estimated pick-up at the airport or city, hourly. Flights should land within this window.
  privateTimes: ["7:00 AM", "8:00 AM", "9:00 AM", "10:00 AM", "11:00 AM", "12:00 PM", "1:00 PM", "2:00 PM", "3:00 PM", "4:00 PM"],
  flightWindow: "7am and 4pm",
  // Pick-up at Kuala Besut Jetty (one-way to the airport, and the return leg), after the boats arrive
  jettyTimes: ["9:00 AM", "1:00 PM", "5:00 PM"],
  maxPax: 30,
  // Added to a ferry booking: the airport pick-up is at least this many hours before the boat.
  // Keep in step with LEAD_HOURS in functions/_lib/pricing.js.
  leadHours: { KBR: 1, TGG: 2 },
  airlines: ["AirAsia", "Malaysia Airlines", "Firefly", "Batik Air"],
};
const paxLabel = (a, c) => paxText(a, c, false, true);   // English (WhatsApp)

// Price of one airport trip: { total, lines, vehicle } or { total: null, why } when it must go to WhatsApp
function airportQuote(p, type, adults, children, ways) {
  const n = adults + children, w = ways > 1 ? ` × ${tx("{n} ways", { n: ways })}` : "";
  if (type === "shared") {
    if (!p.shared) return { total: null, why: "noshared" };
    const lines = [[`${rm(p.shared.adult)} × ${paxText(adults, 0, true)}${w}`, p.shared.adult * adults * ways],
      ...(children ? [[`${rm(p.shared.child)} × ${paxText(0, children, true)}${w}`, p.shared.child * children * ways]] : [])];
    return { total: lines.reduce((s, l) => s + l[1], 0), lines, vehicle: "" };
  }
  const v = AIRPORT.vehicles.findIndex(x => n <= x.max);
  if (v < 0) return { total: null, why: "big" };
  const one = p.private[v], vehicle = AIRPORT.vehicles[v].name;
  return { total: one * ways, lines: [[`${tx(vehicle)} · ${tx("{price} per way", { price: rm(one) })}${w}`, one * ways]], vehicle };
}

(() => {
  if (!$("aForm")) return;
  let payDetails = null;
  const st = { trip: "oneway", type: "", airport: "", fromAirport: true, date: null, ret: null, picking: "date", time: null, retTime: null, adults: 0, children: 0 };
  const typeSel = $("aType"), go = $("aGo"), note = $("aNote");
  const oneway = () => st.trip === "oneway";
  const ap = () => AIRPORT.places.find(a => a.code === st.airport);
  let view = new Date(firstOpen.getFullYear(), firstOpen.getMonth(), 1);

  // ---------- route: the airport/city side is a dropdown ("Choose airport"), the jetty side is fixed ----------
  const airportSelect = () => `<select id="aAirport" aria-label="${tx("Airport")}"><option value="" disabled${st.airport ? "" : " selected"}>${tx("Choose airport")}</option>${AIRPORT.places.map(a => `<option value="${a.code}"${a.code === st.airport ? " selected" : ""}>${tx(a.short)}</option>`).join("")}</select>`;
  const jettyText = `<strong>${tx(AIRPORT.jetty)}</strong>`;
  function drawRoute() {
    $("aPickSlot").innerHTML = st.fromAirport ? airportSelect() : jettyText;
    $("aDropSlot").innerHTML = st.fromAirport ? jettyText : airportSelect();
    $("aPickBox").classList.toggle("ffield--fixed", !st.fromAirport);
    $("aDropBox").classList.toggle("ffield--fixed", st.fromAirport);
    $("aAirport").addEventListener("change", (e) => { st.airport = e.target.value; drawTypes(); drawSlots(); update(); });
  }

  // ---------- transfer dropdown: only what the place offers (Kuala Terengganu = private) ----------
  function drawTypes() {
    const a = ap();
    const list = a && !a.shared ? ["private"] : ["private", "shared"];
    if (!list.includes(st.type)) st.type = list.length === 1 ? list[0] : "";
    typeSel.innerHTML = `<option value="" disabled${st.type ? "" : " selected"}>${tx("Select type")}</option>` +
      list.map(t => `<option value="${t}"${t === st.type ? " selected" : ""}>${tx(AIRPORT.typeLabel[t])}${a && list.length === 1 ? ` (${tx("only option")})` : ""}</option>`).join("");
  }

  // ---------- times: same time boxes as Book a ferry; shared follows the van schedule ----------
  const shared = () => st.type === "shared";
  const firstTimes = () => st.fromAirport ? (shared() ? AIRPORT.sharedTimes.fromPlace : AIRPORT.privateTimes) : (shared() ? AIRPORT.sharedTimes.fromJetty : AIRPORT.jettyTimes);
  const retTimes = () => shared() ? AIRPORT.sharedTimes.fromJetty : AIRPORT.jettyTimes;
  const slotHTML = (list, chosen, key) => list.map(t => `<button type="button" class="slot" role="radio" data-${key}="${t}" aria-checked="${t === chosen}">${t}</button>`).join("");
  function drawSlots() {
    if (!firstTimes().includes(st.time)) st.time = null;
    if (!retTimes().includes(st.retTime)) st.retTime = null;
    $("aTimeSlots").innerHTML = slotHTML(firstTimes(), st.time, "atime");
    $("aRetTimeSlots").innerHTML = slotHTML(retTimes(), st.retTime, "aret");
  }

  // ---------- calendar: same look and flow as Book a ferry (pick-up date, then return date) ----------
  function monthHTML(y, m) {
    const lead = (new Date(y, m, 1).getDay() + 6) % 7;
    const days = new Date(y, m + 1, 0).getDate();
    let html = "<span></span>".repeat(lead);
    for (let d = 1; d <= days; d++) {
      const date = new Date(y, m, d);
      const isStart = sameDay(date, st.date), isEnd = sameDay(date, st.ret);
      const inRange = !oneway() && st.date && st.ret && date > st.date && date < st.ret;
      const before = st.picking === "ret" && st.date && date < st.date;
      const off = offSeason(date);
      html += `<button type="button" class="cal__day${inRange ? " in-range" : ""}${off ? " is-off" : ""}" data-aday="${y}-${m}-${d}"
        aria-label="${fmtDate(date)}${off ? ` (${tx("off season")})` : isStart ? ` (${tx("pick-up")})` : isEnd ? ` (${tx("return")})` : ""}"
        aria-pressed="${Boolean(isStart || isEnd)}" ${off || (isBookable(date) && !before) ? "" : "disabled"}>${d}</button>`;
    }
    const title = new Date(y, m, 1).toLocaleDateString(LOCALE, { month: "long", year: "numeric" });
    return `<div class="fcal__month"><p>${title}</p>
      ${dowHTML()}
      <div class="cal__grid">${html}</div></div>`;
  }
  function drawCal() {
    const y = view.getFullYear(), m = view.getMonth(), second = new Date(y, m + 1, 1);
    $("aCalMonths").innerHTML = monthHTML(y, m) + monthHTML(second.getFullYear(), second.getMonth());
    $("aCalPrev").disabled = y === firstBookable.getFullYear() && m === firstBookable.getMonth();
    $("aCalNext").disabled = second.getFullYear() === lastBookable.getFullYear() && second.getMonth() === lastBookable.getMonth();
    $("aCalHint").classList.remove("is-off");
    $("aCalHint").textContent = tx(st.picking === "ret" ? "Now select your return date" : "Select your pick-up date");
  }

  // ---------- popovers ----------
  const POPS = { dates: "aDatesPop", time: "aTimePop", ret: "aRetTimePop", pax: "aPaxPop" };
  const BTNS = ["aDateBtn", "aRetDateBtn", "aTimeBtn", "aRetTimeBtn", "aPaxBtn"];
  function closeAll() { Object.values(POPS).forEach(p => { $(p).hidden = true; }); BTNS.forEach(b => $(b).setAttribute("aria-expanded", "false")); }
  function open(which) {
    closeAll();
    $(POPS[which]).hidden = false;
    const btn = which === "dates" ? (st.picking === "ret" ? "aRetDateBtn" : "aDateBtn") : which === "time" ? "aTimeBtn" : which === "ret" ? "aRetTimeBtn" : "aPaxBtn";
    $(btn).setAttribute("aria-expanded", "true");
    if (which === "dates") drawCal();
    if (which === "pax") setTimeout(() => $("aAdultsIn").focus(), 50);
  }
  const nextStep = () => !st.date || (!oneway() && !st.ret) ? "dates" : !st.time ? "time" : !oneway() && !st.retTime ? "ret" : null;

  function update() {
    const a = ap(), ow = oneway(), ways = ow ? 1 : 2;
    $("panel-airport").classList.toggle("is-oneway", ow);
    $("panel-airport").querySelector(".apanel__row").dataset.cols = ow ? "5" : "7";
    $("aSwap").disabled = !ow; // return trips always start at the airport

    const [pick, drop] = a ? (st.fromAirport ? [a.name, AIRPORT.jetty] : [AIRPORT.jetty, a.name]) : (st.fromAirport ? ["Airport", AIRPORT.jetty] : [AIRPORT.jetty, "Airport"]);
    const timeLabelEn = st.fromAirport && !shared() && (!a || a.airport) ? "Estimated Pickup Time" : "Pick-up Time";
    $("aTimeLabel").textContent = tx(timeLabelEn);
    $("aRetTimeLabel").textContent = tx("Return pick-up");
    $("aTimePopLbl").textContent = tx(shared() ? "Shared van from {place}" : "Pick-up at {place}", { place: tx(pick) });
    $("aRetTimePopLbl").textContent = tx(shared() ? "Shared van from {place}" : "Pick-up at {place}", { place: tx(AIRPORT.jetty) });

    const show = (btn, val, value, empty) => { $(val).textContent = value || tx(empty); $(btn).classList.toggle("is-empty", !value); };
    show("aDateBtn", "aDateVal", st.date && shortDate(st.date), "Select date");
    show("aRetDateBtn", "aRetDateVal", st.ret && shortDate(st.ret), "Select date");
    show("aTimeBtn", "aTimeVal", st.time, "Time");
    show("aRetTimeBtn", "aRetTimeVal", st.retTime, "Time");
    show("aPaxBtn", "aPaxVal", st.adults && paxText(st.adults, st.children), "Enter number");
    $("aAirport").closest(".afield").classList.toggle("is-empty", !st.airport);
    typeSel.closest(".afield").classList.toggle("is-empty", !typeSel.value);

    const n = st.adults + st.children;
    const q = a && st.type && st.adults ? airportQuote(a, st.type, st.adults, st.children, ways) : null;
    const svc = AIRPORT.serviceName[st.type] || "";

    // Note: same three lines as Book a ferry (price · ✓ perk · special request)
    const privFrom = Math.min(...(a ? [a] : AIRPORT.places).map(x => x.private[0]));
    const priceText = st.type === "private" || (a && !a.shared)
      ? tx("Private from {price} per vehicle, per way", { price: rm(privFrom) })
      : st.type === "shared" ? tx("Shared · Adult {adult} · Child {child} per way", { adult: rm(AIRPORT.places[0].shared.adult), child: rm(AIRPORT.places[0].shared.child) }) : tx("Adult from {price} per way", { price: rm(AIRPORT.places[0].shared.adult) });
    const perk = shared()
      ? tx(st.fromAirport ? "Shared van leaves at 8am, 11am and 3pm · min. 2 passengers" : "Shared van leaves the jetty at 9am, 1pm and 5pm · min. 2 passengers")
      : a && !a.airport ? tx("We pick you up at your hotel or address in {city}", { city: a.city }) : tx("Please book a flight that lands between {window}", { window: tx(AIRPORT.flightWindow) });
    note.innerHTML = `<span class="fnote__price">${tx(ow ? "One-way" : "Return")} · ${priceText}</span>
      <span class="fnote__perks">
        <span class="fnote__perk fnote__perk--tick"><i aria-hidden="true"></i>${perk}</span>
        <span class="fnote__perk">${tx("Special request?")} <a href="${waLink(AIRPORT_REQUEST_MSG)}" target="_blank" rel="noopener">${tx("Chat with us on WhatsApp")}</a></span>
      </span>`;

    const missing = !st.airport ? "Choose airport" : !st.date ? "Select date" : !ow && !st.ret ? "Select return date" : !st.time ? "Select time" : !ow && !st.retTime ? "Select return time"
      : !st.type ? "Choose transfer type" : !st.adults ? "Enter passengers" : shared() && n < AIRPORT.sharedMin ? "Shared: min. 2 passengers" : "";
    go.setAttribute("aria-disabled", String(Boolean(missing)));
    if (missing) { go.textContent = tx(missing); go.removeAttribute("href"); return; }
    const total = q && q.total;
    go.textContent = total == null ? tx("Book now") : tx("Book · {price}", { price: rm(total) });
    // priced trips are paid online in the booking sheet; others (e.g. more than 15 on private) go to WhatsApp
    go.dataset.pay = total == null ? "" : "1";
    payDetails = total == null ? null : { trip: ow ? "oneway" : "return", code: a.code, place: a.name, isAirport: a.airport, city: a.city || "",
      service: st.type, serviceName: svc, vehicle: q.vehicle, fromAirport: st.fromAirport, pick, drop,
      date: isoDate(st.date), time: st.time, returnDate: ow ? "" : isoDate(st.ret), returnTime: ow ? "" : st.retTime,
      adults: st.adults, children: st.children, pax: n, lines: q.lines, total };
    go.href = waLink([
      "Hi Cucimato! I'd like to book an airport transfer.",
      `Service: ${svc} transfer${q && q.vehicle ? ` (${q.vehicle})` : ""}, ${ow ? "one-way" : "return"}`,
      `Pick-up: ${pick}`,
      `Drop-off: ${drop}`,
      `Pick-up date: ${fmtDateEn(st.date)}`,
      `${timeLabelEn}: ${st.time}`,
      ...(ow ? [] : [`Return date: ${fmtDateEn(st.ret)} (${drop} → ${pick})`, `Return pick-up time: ${st.retTime}`]),
      `Passengers: ${paxLabel(st.adults, st.children)}`,
      ...(total == null ? [] : [`Price: ${rm(total)}`]),
    ].join("\n"));
  }

  // ---------- events ----------
  document.querySelectorAll('input[name="atrip"]').forEach(r => r.addEventListener("change", () => {
    st.trip = r.value;
    if (oneway()) { st.ret = null; st.retTime = null; }
    else if (!st.fromAirport) { st.fromAirport = true; drawRoute(); } // return = airport first
    st.picking = "date"; closeAll(); drawSlots(); update();
  }));
  typeSel.addEventListener("change", () => { st.type = typeSel.value; drawSlots(); update(); });
  // Passengers are typed in, like Book a ferry. Empty children = 0.
  $("aPaxBtn").addEventListener("click", () => $("aPaxPop").hidden ? open("pax") : closeAll());
  $("aPaxPop").addEventListener("input", (e) => {
    const key = e.target.dataset.apax;
    if (!key) return;
    st[key] = Math.min(AIRPORT.maxPax, paxNum(e.target.value));
    update();
  });
  document.querySelector("[data-apaxclose]").addEventListener("click", closeAll);
  $("aSwap").addEventListener("click", () => { if (!oneway()) return; st.fromAirport = !st.fromAirport; closeAll(); drawRoute(); drawSlots(); update(); });

  $("aDateBtn").addEventListener("click", () => { const was = !$("aDatesPop").hidden && st.picking === "date"; st.picking = "date"; was ? closeAll() : open("dates"); });
  $("aRetDateBtn").addEventListener("click", () => { const want = st.date ? "ret" : "date"; const was = !$("aDatesPop").hidden && st.picking === want; st.picking = want; was ? closeAll() : open("dates"); });
  $("aTimeBtn").addEventListener("click", () => $("aTimePop").hidden ? open("time") : closeAll());
  $("aRetTimeBtn").addEventListener("click", () => $("aRetTimePop").hidden ? open("ret") : closeAll());
  document.querySelector("[data-aclose]").addEventListener("click", closeAll);
  $("aCalPrev").addEventListener("click", () => { view.setMonth(view.getMonth() - 1); drawCal(); });
  $("aCalNext").addEventListener("click", () => { view.setMonth(view.getMonth() + 1); drawCal(); });
  $("aCalMonths").addEventListener("click", (e) => {
    const b = e.target.closest("[data-aday]");
    if (b && b.classList.contains("is-off")) { $("aCalHint").textContent = OFF_SEASON_MSG; $("aCalHint").classList.add("is-off"); return; }
    if (!b || b.disabled) return;
    const [y, m, d] = b.dataset.aday.split("-").map(Number);
    const date = new Date(y, m, d);
    let done;
    if (st.picking === "ret") { st.ret = date; st.picking = "date"; done = true; }
    else {
      st.date = date;
      if (st.ret && st.ret < date) st.ret = null;
      done = oneway() || Boolean(st.ret);
      if (!done) st.picking = "ret";
    }
    drawCal(); update();
    if (done) setTimeout(() => { const n = nextStep(); n && n !== "dates" ? open(n) : closeAll(); }, 250);
    else { $("aDateBtn").setAttribute("aria-expanded", "false"); $("aRetDateBtn").setAttribute("aria-expanded", "true"); }
  });
  $("aTimeSlots").addEventListener("click", (e) => {
    const b = e.target.closest("[data-atime]"); if (!b) return;
    st.time = b.dataset.atime; drawSlots(); update();
    setTimeout(() => { nextStep() === "ret" ? open("ret") : closeAll(); }, 200);
  });
  $("aRetTimeSlots").addEventListener("click", (e) => {
    const b = e.target.closest("[data-aret]"); if (!b) return;
    st.retTime = b.dataset.aret; drawSlots(); update();
    setTimeout(closeAll, 200);
  });
  // Clicks outside the airport fields close its popovers
  document.addEventListener("click", (e) => {
    const inside = e.composedPath().some(n => n instanceof Element && n.closest && n.closest("#panel-airport .fpop-wrap"));
    if (!inside && e.target !== go) closeAll();
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeAll(); });
  // Book button before everything is filled: open (or focus) the first empty field
  go.addEventListener("click", (e) => {
    if (go.getAttribute("aria-disabled") !== "true") {
      if (go.dataset.pay === "1" && payDetails && PAY.enabled) { e.preventDefault(); openAirportBooking({ ...payDetails, waHref: go.href }); }
      return;
    }
    e.preventDefault(); e.stopPropagation();
    if (!st.airport) { $("aAirport").focus(); try { $("aAirport").showPicker?.(); } catch {} return; }
    const n = nextStep();
    if (n === "dates") { st.picking = st.date && !oneway() ? "ret" : "date"; open("dates"); return; }
    if (n) { open(n); return; }
    if (!st.type) { typeSel.focus(); try { typeSel.showPicker?.(); } catch {} return; }
    open("pax");
  });

  drawRoute(); drawTypes(); drawSlots(); update();
})();

/* Airport Transfer Schedule (Ferry Schedule tab): shared van times, same boxes as the ferry schedule */
const toSlot = (t) => { const [hm, ap] = t.split(" "); return { t: hm, ap }; };
document.querySelectorAll("[data-asched]").forEach(el => {
  el.innerHTML = `
    <div class="sched__block sched__block--ret">
      <div class="sched__head"><strong>${tx("To the jetty")}</strong><small>${tx("KBR Airport")} ${ARR} ${tx("Kuala Besut Jetty")}</small></div>
      <div class="sched__grid">${slotsHTML(AIRPORT.sharedTimes.fromPlace.map(toSlot))}</div>
    </div>
    <div class="sched__block sched__block--ret">
      <div class="sched__head"><strong>${tx("From the jetty")}</strong><small>${tx("Kuala Besut Jetty")} ${ARR} ${tx("KBR Airport")}</small></div>
      <div class="sched__grid">${slotsHTML(AIRPORT.sharedTimes.fromJetty.map(toSlot))}</div>
    </div>
    <ul class="sched__notes">
      <li>${tx("Shared trip times, about 1 hour on the road. Min. 2 passengers.")}</li>
      <li>${tx("Private trip: pick-up any hour from 7am to 4pm, or 9am, 1pm, 5pm from the jetty.")}</li>
      <li>${tx("Flight delayed? <a>WhatsApp us</a>.").replace("<a>", `<a href="${waLink(AIRPORT_REQUEST_MSG)}" target="_blank" rel="noopener">`)}</li>
    </ul>`;
});

/* Ferry & Airport Transfer Prices (Ferry Schedule tab): same data as the booking panels */
document.querySelectorAll("[data-prices]").forEach(el => {
  const sh = AIRPORT.places.find(p => p.shared).shared;
  const rows = [["KBR Airport", "KBR"], ["TGG Airport", "TGG"]]
    .map(([label, code]) => [tx(label), AIRPORT.places.find(p => p.code === code).private]);
  const sizes = ["1–4 pax", "5–8 pax", "9–12 pax", "13–15 pax"].map(x => tx(x));
  el.innerHTML = `
    <div class="ptables">
      <div class="ptable">
        <p class="ptable__title">${tx("Ferry ticket")}<small>${tx("Kuala Besut Jetty")} ⇄ ${tx("Perhentian Island")}</small></p>
        <table><thead><tr><th></th><th>${tx("Return")}</th><th>${tx("One-way")}</th></tr></thead><tbody>
          <tr><th>${tx("Adult")}</th><td>${rm(FERRY.adult)}</td><td>${rm(FERRY.oneWay.adult)}</td></tr>
          <tr><th>${tx("Child")} <span>${tx("1–9 yrs")}</span></th><td>${rm(FERRY.child)}</td><td>${rm(FERRY.oneWay.child)}</td></tr>
        </tbody></table>
      </div>
      <div class="ptable">
        <p class="ptable__title">${tx("Shared airport transfer")}<small>${tx("KBR Airport")} ⇄ ${tx("Kuala Besut Jetty")} · ${tx("min. 2 pax")}</small></p>
        <table><thead><tr><th></th><th>${tx("Per way")}</th><th>${tx("Return")}</th></tr></thead><tbody>
          <tr><th>${tx("Adult")}</th><td>${rm(sh.adult)}</td><td>${rm(sh.adult * 2)}</td></tr>
          <tr><th>${tx("Child")} <span>${tx("1–9 yrs")}</span></th><td>${rm(sh.child)}</td><td>${rm(sh.child * 2)}</td></tr>
        </tbody></table>
        <p class="ptable__note">${tx("Leaves at 8am, 11am, 3pm · from the jetty at 9am, 1pm, 5pm")}</p>
      </div>
      <div class="ptable ptable--wide">
        <p class="ptable__title">${tx("Private transfer")}<small>${tx("Per car or van, per way, to or from Kuala Besut Jetty")}</small></p>
        <div class="ptable__scroll"><table><thead><tr><th></th>${sizes.map(x => `<th>${x}</th>`).join("")}</tr></thead><tbody>
          ${rows.map(([label, prices]) => `<tr><th>${label}</th>${prices.map(v => `<td>${rm(v)}</td>`).join("")}</tr>`).join("")}
        </tbody></table></div>
        <div class="ptable__cards">${rows.map(([label, prices]) => `<table><thead><tr><th>${label}</th><th></th></tr></thead><tbody>
          ${prices.map((v, i) => `<tr><th>${sizes[i]}</th><td>${rm(v)}</td></tr>`).join("")}</tbody></table>`).join("")}</div>
      </div>
    </div>
    <p class="ptable__note">${tx("Online payments add a {p}% transaction fee, shown before you pay.", { p: PAY.feePercent })}</p>`;
});

/* Hero tab bar slides sideways on small screens: the chosen tab sits in the middle of the bar.
   Side padding lets even the first and last tab reach the centre; desktop (all tabs fit) is unchanged. */
(() => {
  const bar = document.querySelector(".hero__tabs");
  if (!bar) return;
  const tabs = () => [...bar.querySelectorAll(".htab")];
  const centre = (smooth) => {
    const t = bar.querySelector('.htab[aria-selected="true"]');
    if (!t || !bar.classList.contains("is-sliding")) return;
    const a = t.getBoundingClientRect(), b = bar.getBoundingClientRect();   // works for LTR and RTL (Arabic)
    const x = bar.scrollLeft + (a.left + a.width / 2) - (b.left + b.width / 2);
    if (smooth) bar.scrollTo({ left: x, behavior: "smooth" }); else bar.scrollLeft = x;
  };
  const layout = () => {
    bar.style.paddingInlineStart = bar.style.paddingInlineEnd = "";
    const sliding = bar.scrollWidth > bar.clientWidth + 1;
    bar.classList.toggle("is-sliding", sliding);
    if (sliding) {
      const all = tabs(), first = all[0], last = all[all.length - 1];
      bar.style.paddingInlineStart = Math.max(6, (bar.clientWidth - first.offsetWidth) / 2) + "px";
      bar.style.paddingInlineEnd = Math.max(6, (bar.clientWidth - last.offsetWidth) / 2) + "px";
    }
    centre(false); edge();
  };
  // soft fades show there is more to slide on either side
  const edge = () => {
    const sl = Math.abs(bar.scrollLeft);   // RTL scrolls with negative values
    bar.classList.toggle("is-start", sl <= 2);
    bar.classList.toggle("is-end", sl + bar.clientWidth >= bar.scrollWidth - 2);
  };
  new MutationObserver(() => centre(true)).observe(bar, { subtree: true, attributes: true, attributeFilter: ["aria-selected"] });
  bar.addEventListener("scroll", edge, { passive: true });
  addEventListener("resize", layout);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(layout);   // tab widths change once fonts load
  addEventListener("load", layout);
  layout(); requestAnimationFrame(layout);
})();

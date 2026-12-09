// ANNÉES · années.de — Router, Shop, Web-Pass, Gegenwert, Dreieck, Rechner.
import { qrSVG } from "./qr.js";
import { loadCatalog, newPairing, fetchPass, stored, store, forget, rpc, open, digest } from "./pass.js";

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const REDUCE = matchMedia("(prefers-reduced-motion: reduce)").matches;
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const nf = (x, d = 0) => x.toLocaleString("de-DE", { minimumFractionDigits: d, maximumFractionDigits: d });
const eur = cents => (cents / 100).toLocaleString("de-DE", { style: "currency", currency: "EUR" });
const big = x => x >= 1e9 ? nf(x / 1e9, 1) + " Mrd." : x >= 1e6 ? nf(x / 1e6, 1) + " Mio." : x >= 1e4 ? nf(x / 1e3, 0) + " Tsd." : nf(x, 0);
const toast = msg => { const t = $("#toast"); t.textContent = msg; t.classList.add("show"); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("show"), 2600); };

const state = { fits: null, passAt: null, catalog: null, ext: null };

/* ═════════════ Router ═════════════ */
const PAGES = ["home", "shop", "wirkung", "umwelt", "plugin", "verbinden", "sicherheit", "ueber", "impressum", "datenschutz"];
const ALIAS = { prinzipien: "ueber", finanzierung: "ueber", "": "home" };
function route() {
  let [id, arg] = decodeURIComponent(location.hash.slice(1)).split("/");
  id = ALIAS[id] ?? id;
  if (!PAGES.includes(id)) id = "home";
  const prev = route.cur;
  if (prev !== id) {
    $$(".page").forEach(p => p.classList.toggle("on", p.id === "page-" + id));
    $$(".nav a").forEach(a => a.classList.toggle("on", a.dataset.p === id));
    $("#nav").classList.remove("open");
    scrollTo(0, 0);
    route.cur = id;
    observeReveal();
  }
  if (id === "shop") initShop().then(() => {
    paintBanner();
    if (shop.renderedFits !== state.fits) renderGrid(true);      // Verbindung kam auf einer anderen Seite an
    arg ? openProduct(arg) : $("#pd").open && $("#pd").close();
  });
  if (id === "verbinden") startPairing(); else stopPairing();
  if (id === "wirkung") initCalcs();
  if (id === "home") initTriangle();
  if (id === "plugin") renderPlugin();
}
addEventListener("hashchange", route);
$("#burger").onclick = () => $("#nav").classList.toggle("open");

/* ═════════════ Reveal ═════════════ */
const io = "IntersectionObserver" in window ? new IntersectionObserver(es => es.forEach(e => {
  if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); }
}), { rootMargin: "0px 0px -8% 0px" }) : null;
function observeReveal() { $$(".page.on .reveal:not(.in)").forEach(el => io ? io.observe(el) : el.classList.add("in")); }

/* ═════════════ Gegenwert ═════════════ */
const GW_KEY = "annees.gw";
const gw = Object.assign({ mode: "eur", wage: 13.9, heads: 4, meal: 2.2, day: 6.5 }, JSON.parse(localStorage.getItem(GW_KEY) || "{}"));
function gwSave() { localStorage.setItem(GW_KEY, JSON.stringify(gw)); postExt({ type: "annees:gw", gw }); gwPaint(); }
function hours(e) { const m = Math.round(e / gw.wage * 60); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")} min`; }
function worth(cents, mode = gw.mode) {
  const e = cents / 100;
  if (mode === "hours") return `${hours(e)} Arbeit`;
  if (mode === "meals") return `≈ ${nf(Math.floor(e / gw.meal))} Mahlzeiten`;
  if (mode === "family") {
    const d = e / (gw.day * gw.heads);
    return `${gw.heads === 1 ? "Du" : gw.heads + " Personen"} ≈ ${nf(d, d < 10 ? 1 : 0)} Tage satt`;
  }
  return eur(cents);
}
function gwPaint() {
  $$("#gwSeg button").forEach(b => b.classList.toggle("on", b.dataset.m === gw.mode));
  $("#gwBtn").classList.toggle("on", gw.mode !== "eur");
  $("#gwLbl").textContent = { eur: "Gegenwert", hours: "Arbeitszeit", meals: "Mahlzeiten", family: "Familie satt" }[gw.mode];
  $$("[data-price]").forEach(el => { el.textContent = worth(+el.dataset.price); });
  $$("[data-price-sub]").forEach(el => { el.textContent = gw.mode === "eur" ? "" : eur(+el.dataset.priceSub); });
}
$("#gwWage").value = gw.wage; $("#gwHead").value = gw.heads; $("#gwMeal").value = gw.meal; $("#gwDay").value = gw.day;
[["#gwWage", "wage"], ["#gwHead", "heads"], ["#gwMeal", "meal"], ["#gwDay", "day"]].forEach(([sel, k]) =>
  $(sel).addEventListener("input", e => { const v = parseFloat(e.target.value); if (v > 0) { gw[k] = k === "heads" ? Math.round(v) : v; gwSave(); } }));
$$("#gwSeg button").forEach(b => b.onclick = () => { gw.mode = b.dataset.m; gwSave(); });
const gwToggle = open => $("#gw").classList.toggle("open", open);
$("#gwBtn").onclick = () => gwToggle(!$("#gw").classList.contains("open"));
$("#gwClose").onclick = () => gwToggle(false);
document.addEventListener("click", e => { if (e.target.closest("[data-gw-open]")) gwToggle(true); });
gwPaint();

/* ═════════════ Web-Pass ═════════════ */
function paintPass() {
  const on = !!state.fits;
  $("#passBtn").classList.toggle("live", on);
  $("#passLbl").textContent = on ? `Verbunden · ${nf(state.fits.size)} Größen` : "Mit App verbinden";
  if (route.cur === "shop") { paintBanner(); renderGrid(true); }
}
async function loadPass() {
  const p = stored();
  if (!p) return;
  try {
    const d = await fetchPass(p);
    if (!d) { await forget(); state.fits = null; }
    else { state.fits = d.fits; state.passAt = d.at; postExt({ type: "annees:pass", pass: p }); }
  } catch { /* offline: ohne Größen weiter */ }
  paintPass();
}

let pairing = null;
function startPairing() {
  if (state.fits) return paintConnected();
  if (pairing) return;
  const p = newPairing();
  pairing = { ...p, until: Date.now() + 10 * 60e3 };
  $("#qrBox").innerHTML = qrSVG(p.url) + '<div class="scan"></div>';
  $("#qrBox").style.opacity = 1;
  $("#pairTitle").textContent = "Scan mich mit deinem iPhone.";
  $("#pairStatus").innerHTML = '<span class="spin"></span>Warte auf dein iPhone …';
  $("#logout").hidden = true; $("#newQr").hidden = false;
  $("#shareQr").hidden = !(navigator.share && /iPhone|iPad/.test(navigator.userAgent));
  const tick = async () => {
    if (!pairing || pairing.channel !== p.channel) return;
    if (Date.now() > pairing.until) {
      $("#pairStatus").textContent = "Code abgelaufen. Tippe auf „Neuer Code“.";
      $("#qrBox").style.opacity = .25; pairing = null; return;
    }
    try {
      const res = await rpc("web_pass_get", { p_channel: p.channel });
      if (res && res.box) {
        const d = digest(await open(res.box, p.key));
        store(p); state.fits = d.fits; state.passAt = d.at; pairing = null;
        postExt({ type: "annees:pass", pass: { channel: p.channel, key: p.key } });
        paintPass(); paintConnected();
        toast(`Verbunden — ${nf(d.fits.size)} Größen aus deiner App`);
        setTimeout(() => { if (route.cur === "verbinden") location.hash = "#shop"; }, 1600);
        return;
      }
    } catch { /* kurz offline – weiter warten */ }
    pairing.timer = setTimeout(tick, 2500);
  };
  pairing.timer = setTimeout(tick, 2500);
}
function stopPairing() { if (pairing) { clearTimeout(pairing.timer); pairing = null; } }
function paintConnected() {
  const at = state.passAt ? new Date(state.passAt).toLocaleString("de-DE", { dateStyle: "medium", timeStyle: "short" }) : "";
  $("#qrBox").innerHTML = '<div style="height:100%;display:flex;align-items:center;justify-content:center;font-size:96px;color:#0a7a4a">✓</div>';
  $("#pairTitle").textContent = "Verbunden.";
  $("#pairLead").textContent = `Dieser Browser kennt deine Größen für ${nf(state.fits.size)} Modelle. Neue Ergebnisse aus der App kommen automatisch nach.`;
  $("#pairStatus").textContent = at ? `Stand der App: ${at}` : "";
  $("#logout").hidden = false; $("#newQr").hidden = true; $("#shareQr").hidden = true;
}
$("#newQr").onclick = () => { stopPairing(); startPairing(); };
$("#shareQr").onclick = () => pairing && navigator.share({ title: "ANNÉES verbinden", url: pairing.url }).catch(() => {});
$("#logout").onclick = async () => {
  await forget(); state.fits = null; state.passAt = null; paintPass();
  toast("Abgemeldet — Verbindung gelöscht"); startPairing();
  $("#pairLead").textContent = "Öffne die Kamera, richte sie auf den Code und tippe auf „ANNÉES“. Die App fragt einmal nach — danach kennt dieser Browser deine Größen.";
};

/* ═════════════ Browser-Erweiterung (Bridge) ═════════════ */
function postExt(msg) { window.postMessage(msg, location.origin); }
addEventListener("message", e => {
  if (e.source !== window || !e.data || e.data.type !== "annees:ext") return;
  state.ext = e.data;
  if (route.cur === "plugin") renderPlugin();
});
function renderPlugin() {
  const t = $("#plugToggle"), s = $("#plugState");
  if (!state.ext) {
    t.checked = false;
    s.innerHTML = "Erweiterung noch nicht installiert. Lade sie unten — danach erscheint hier dein Schalter.";
  } else {
    t.checked = state.ext.enabled;
    s.innerHTML = (state.ext.enabled ? "Aktiv. " : "Pausiert. ") +
      (state.fits ? "Mit deiner App verbunden." : 'Noch nicht mit der App verbunden — <a href="#verbinden" style="color:var(--people)">jetzt verbinden</a>.');
  }
}
$("#plugToggle").onchange = e => {
  if (!state.ext) { e.target.checked = false; toast("Bitte zuerst die Erweiterung installieren"); return; }
  postExt({ type: "annees:toggle", on: e.target.checked });
  const p = stored(); if (p) postExt({ type: "annees:pass", pass: p });
  postExt({ type: "annees:gw", gw });
  state.ext.enabled = e.target.checked; renderPlugin();
  toast(e.target.checked ? "ANNÉES ist in Shops aktiv" : "ANNÉES in Shops pausiert");
};
postExt({ type: "annees:hello" });

/* ═════════════ Shop ═════════════ */
const shop = { models: [], offers: new Map(), brands: new Map(), merchants: new Map(), list: [], shown: 0, ready: null };
const PAGE = 48;
function initShop() {
  if (shop.ready) return shop.ready;
  $("#grid").innerHTML = '<div class="empty"><span class="spin" style="display:inline-block"></span><p style="margin-top:14px">Katalog wird geladen …</p></div>';
  paintBanner();
  shop.ready = loadCatalog().then(c => {
    state.catalog = c;
    c.brands.forEach(b => shop.brands.set(b.id, b.name));
    c.merchants.forEach(m => shop.merchants.set(m.id, m.name));
    c.offers.filter(o => o.is_active).forEach(o => {
      const cur = shop.offers.get(o.model_id);
      if (!cur || o.price_cents < cur.price_cents) shop.offers.set(o.model_id, o);
    });
    shop.models = c.models.filter(m => m.is_active && m.is_public && shop.offers.has(m.id)).map(m => ({
      ...m, brand: shop.brands.get(m.brand_id) || "", offer: shop.offers.get(m.id),
      hay: `${shop.brands.get(m.brand_id) || ""} ${m.name}`.toLowerCase(),
    }));
    const sel = $("#fShop");
    [...shop.merchants].forEach(([id, n]) => sel.insertAdjacentHTML("beforeend", `<option value="${id}">${esc(n)}</option>`));
    ["#q", "#fGender", "#fCat", "#fShop", "#fSort", "#onlyFit"].forEach(s => $(s).addEventListener("input", () => renderGrid(true)));
    renderGrid(true);
  }).catch(() => {
    shop.ready = null;
    $("#grid").innerHTML = '<div class="empty">Der Katalog ist gerade nicht erreichbar. Bitte lade die Seite gleich noch einmal.</div>';
  });
  return shop.ready;
}
function paintBanner() {
  const b = $("#shopBanner"); if (!b) return;
  $("#onlyFitWrap").style.display = state.fits ? "" : "none";
  b.innerHTML = state.fits
    ? `<div class="banner ok"><div class="t"><b>✓ Mit deiner App verbunden</b><span class="muted">Badges zeigen deine Größe und wie wahrscheinlich du den Schuh behältst — gerechnet auf deinem iPhone.</span></div><a class="btn ghost" href="#verbinden">Verbindung</a></div>`
    : `<div class="banner"><div class="t"><b>Deine Größe für jeden Schuh — ein Scan entfernt.</b><span class="muted">Verbinde diesen Browser per QR-Code mit der ANNÉES-App. Ende-zu-Ende verschlüsselt.</span></div><a class="btn primary" href="#verbinden">QR-Code zeigen</a></div>`;
}
function filtered() {
  const q = $("#q").value.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const g = $("#fGender").value, cat = $("#fCat").value, mer = $("#fShop").value, sort = $("#fSort").value;
  const only = state.fits && $("#onlyFit").checked;
  let l = shop.models.filter(m =>
    (!g || m.gender === g || (g !== "unisex" && m.gender === "unisex")) && (!cat || m.category === cat) &&
    (!mer || m.offer.merchant_id === mer) && q.every(w => m.hay.includes(w)) &&
    (!only || state.fits.get(m.id)?.ok));
  const fitScore = m => { const f = state.fits?.get(m.id); return f ? (f.ok ? 2 + f.p : f.p) : -1; };
  if (sort === "asc") l.sort((a, b) => a.offer.price_cents - b.offer.price_cents);
  else if (sort === "desc") l.sort((a, b) => b.offer.price_cents - a.offer.price_cents);
  else if (state.fits) l.sort((a, b) => fitScore(b) - fitScore(a));
  return l;
}
function badge(m) {
  const f = state.fits?.get(m.id);
  if (!f) return "";
  return f.ok ? `<span class="fit ok">✓ Gr. ${esc(f.size)} · ${Math.round(f.p * 100)} %</span>`
              : `<span class="fit no">Gr. ${esc(f.size)} · eher nicht</span>`;
}
function card(m) {
  const o = m.offer;
  return `<a class="p" href="#shop/${m.id}">
    <div class="img"><img loading="lazy" decoding="async" referrerpolicy="no-referrer" src="${esc(m.image_url)}" alt="${esc(m.brand + " " + m.name)}"></div>
    ${badge(m)}
    <div class="meta"><span class="b">${esc(m.brand)}</span><span class="n">${esc(m.name)}</span>
      <span class="pr"><span data-price="${o.price_cents}">${worth(o.price_cents)}</span><small>${esc(shop.merchants.get(o.merchant_id) || "")}</small></span></div></a>`;
}
function renderGrid(reset) {
  if (!shop.models.length) return;
  if (reset) { shop.list = filtered(); shop.shown = 0; shop.renderedFits = state.fits; $("#grid").innerHTML = ""; }
  const next = shop.list.slice(shop.shown, shop.shown + PAGE);
  shop.shown += next.length;
  $("#grid").insertAdjacentHTML("beforeend", next.map(card).join(""));
  if (!shop.list.length) $("#grid").innerHTML = '<div class="empty">Nichts gefunden. Versuch es mit weniger Filtern.</div>';
  $("#moreBtn").hidden = shop.shown >= shop.list.length;
  $("#moreBtn").textContent = `Mehr laden (${nf(shop.list.length - shop.shown)} weitere)`;
}
$("#moreBtn").onclick = () => renderGrid(false);
if (io) new IntersectionObserver(es => { if (es[0].isIntersecting && route.cur === "shop" && !$("#moreBtn").hidden) renderGrid(false); },
  { rootMargin: "600px" }).observe($("#moreBtn"));

const sizeNum = s => parseFloat(String(s).replace(",", ".").replace(/[^\d.]/g, "")) || 0;
function openProduct(id) {
  const m = shop.models.find(x => x.id === id);
  if (!m) return;
  const o = m.offer, f = state.fits?.get(m.id);
  const sizes = [...(o.sizes_available || [])].sort((a, b) => sizeNum(a) - sizeNum(b));
  const imgs = (m.image_urls?.length ? m.image_urls : [m.image_url]).slice(0, 8);
  let pick = f && sizes.includes(f.size) ? f.size : null;
  const merchant = shop.merchants.get(o.merchant_id) || "Shop";
  const verdict = !state.fits
    ? `<div class="verdict"><b>Welche Größe?</b><br><span class="muted">Verbinde diesen Browser mit deiner App — dann steht hier deine Größe.</span><div style="margin-top:12px"><a class="btn ghost" href="#verbinden">QR-Code zeigen</a></div></div>`
    : !f ? `<div class="verdict"><b>Noch keine Einschätzung.</b><br><span class="muted">Für dieses Modell fehlt uns noch die Größentabelle.</span></div>`
    : f.ok ? `<div class="verdict ok"><b>✓ Nimm ${esc(f.size)}.</b> Passt dir laut deinem Fußscan mit ${Math.round(f.p * 100)} % Wahrscheinlichkeit.${sizes.includes(f.size) ? "" : `<br><span class="muted">Deine Größe ist bei ${esc(merchant)} gerade nicht verfügbar.</span>`}</div>`
    : `<div class="verdict no"><b>Eher nicht.</b> Selbst in ${esc(f.size)} ist das Rückgaberisiko für deine Füße zu hoch — wir würden dir diesen Schuh nicht empfehlen.</div>`;
  $("#pdBody").innerHTML = `<div class="detail">
    <div class="gal"><div class="main"><img id="pdImg" referrerpolicy="no-referrer" src="${esc(imgs[0])}" alt="${esc(m.brand + " " + m.name)}"></div>
      ${imgs.length > 1 ? `<div class="thumbs">${imgs.map((u, i) => `<button type="button" class="${i ? "" : "on"}" data-img="${esc(u)}"><img referrerpolicy="no-referrer" src="${esc(u)}" alt=""></button>`).join("")}</div>` : ""}</div>
    <div class="info">
      <span class="eyebrow">${esc(m.brand)} · ${m.category === "running" ? "Running" : "Sneaker"}</span>
      <h2>${esc(m.name)}</h2>
      <div class="price"><span data-price="${o.price_cents}">${worth(o.price_cents)}</span><small data-price-sub="${o.price_cents}">${gw.mode === "eur" ? "" : eur(o.price_cents)}</small></div>
      <div class="muted" style="font-size:13.5px">${["hours", "meals", "family"].map(k => worth(o.price_cents, k)).join(" · ")}</div>
      ${verdict}
      <div><div class="eyebrow" style="margin-bottom:10px">Verfügbare Größen bei ${esc(merchant)}</div>
        <div class="sizes">${sizes.map(s => `<button type="button" data-size="${esc(s)}" class="${f && s === f.size ? "rec" : ""} ${s === pick ? "on" : ""}">${esc(s)}</button>`).join("") || '<span class="muted">Keine Größenangabe</span>'}</div></div>
      <a class="btn primary" id="buy" target="_blank" rel="sponsored noopener noreferrer" href="#">Zum Shop: ${esc(merchant)}*</a>
      <span class="ad">* Partnerlink (Anzeige): Gekauft wird bei ${esc(merchant)}. ANNÉES erhält ggf. eine Provision — dein Preis und unsere Passform-Bewertung ändern sich dadurch nicht. Preis laut Händler${o.checked_at ? ", Stand " + new Date(o.checked_at).toLocaleDateString("de-DE") : ""}.</span>
    </div></div>`;
  const buy = $("#buy");
  const setBuy = () => {
    buy.href = (pick && o.size_urls?.[pick]) || o.url;
    buy.textContent = `${pick ? "Größe " + pick + " bei " : "Zum Shop: "}${merchant} kaufen*`;
  };
  setBuy();
  $$("#pdBody [data-size]").forEach(b => b.onclick = () => {
    pick = b.dataset.size; $$("#pdBody [data-size]").forEach(x => x.classList.toggle("on", x === b)); setBuy();
  });
  $$("#pdBody [data-img]").forEach(b => b.onclick = () => {
    $("#pdImg").src = b.dataset.img; $$("#pdBody [data-img]").forEach(x => x.classList.toggle("on", x === b));
  });
  const d = $("#pd");
  if (!d.open) d.showModal();
}
$("#pd").addEventListener("close", () => { if (location.hash.startsWith("#shop/")) history.replaceState(null, "", "#shop"); });
$("#pd").addEventListener("click", e => { if (e.target === e.currentTarget || e.target.closest("[data-close]")) $("#pd").close(); });

/* ═════════════ Dreieck ═════════════ */
const TRI = {
  people: { c: "var(--people)", e: "🙋", t: "Endverbraucher", h: "Kostenlos. Präziser. Entspannter.",
    p: "Den Look prüfst du seit Jahren online. Jetzt auch die Passform — ohne Maßband, ohne drei Größen zur Auswahl.",
    l: ["Fußscan und Passform sind kostenlos", "Deine Größe vor dem Kauf statt nach der Retoure", "Ein Paket statt drei — kein Rückversand, kein Warten aufs Geld", "Gegenwert-Modus für bewusstes Einkaufen"] },
  shops: { c: "var(--shops)", e: "🏬", t: "Händler", h: "Mehr Marge pro Bestellung.",
    p: "Eine Retoure kostet Versand, Prüfung, Aufbereitung und oft Wertverlust. Jede, die nicht entsteht, landet direkt im Ergebnis.",
    l: ["Weniger größenbedingte Retouren", "Mehr behaltener Umsatz je Bestellung", "Zufriedenere Kund:innen, die wiederkommen", "Integration per Plugin — ohne eigenes Entwicklungsprojekt"], link: ["#wirkung", "Händler-Rechner öffnen →"] },
  planet: { c: "var(--planet)", e: "🌍", t: "Planet", h: "Am meisten gewinnt der Planet.",
    p: "Weniger Pakete auf der Straße, weniger Lkw-Last auf Autobahnen und Brücken, weniger vernichtete Paare — über Millionen Bestellungen und Jahre.",
    l: ["0,85–1,5 kg CO₂e weniger je vermiedener Retoure", "Weniger Lkw-Kilometer und Straßenbelastung", "Wasser und Rohstoffe bleiben im Schuh, der getragen wird", "Weniger Verpackung und Aufbereitung"], link: ["#umwelt", "Die Zahlen mit Quellen →"] },
};
let triSel = "planet", triTimer = null, triDone = false;
function initTriangle() {
  if (triDone) return; triDone = true;
  const P = { planet: [300, 70], people: [80, 460], shops: [520, 460] }, C = [300, 330];
  const node = k => { const [x, y] = P[k], d = TRI[k];
    return `<g class="node" data-k="${k}" tabindex="0" role="button" aria-label="${d.t}">
      <circle class="halo" cx="${x}" cy="${y}" r="62" fill="${d.c}" opacity=".12"/>
      <circle cx="${x}" cy="${y}" r="44" fill="#141416" stroke="${d.c}" stroke-width="2"/>
      <text x="${x}" y="${y + 10}" text-anchor="middle" font-size="30">${d.e}</text>
      <text x="${x}" y="${y + (k === "planet" ? -66 : 84)}" text-anchor="middle" fill="#f6f5f2" font-size="16" font-weight="650" font-family="Inter,sans-serif">${d.t}</text></g>`; };
  const edge = (a, b, ca, cb) => `<line class="edge" x1="${P[a][0]}" y1="${P[a][1]}" x2="${P[b][0]}" y2="${P[b][1]}" stroke="url(#g-${a}-${b})" stroke-width="2.5"/>
    <linearGradient id="g-${a}-${b}" gradientUnits="userSpaceOnUse" x1="${P[a][0]}" y1="${P[a][1]}" x2="${P[b][0]}" y2="${P[b][1]}"><stop offset="0" stop-color="${ca}"/><stop offset="1" stop-color="${cb}"/></linearGradient>`;
  $("#tri").innerHTML = `<svg viewBox="0 0 600 560" aria-label="Triple-Win-Dreieck">
    <defs><radialGradient id="tg"><stop offset="0" stop-color="#7aa2ff" stop-opacity=".28"/><stop offset="1" stop-color="#7aa2ff" stop-opacity="0"/></radialGradient></defs>
    <polygon points="${P.planet} ${P.people} ${P.shops}" fill="rgba(255,255,255,.02)"/>
    ${edge("people", "shops", "#7aa2ff", "#ffb86b")}${edge("shops", "planet", "#ffb86b", "#66e0a3")}${edge("planet", "people", "#66e0a3", "#7aa2ff")}
    ${["planet", "people", "shops"].map(k => `<line x1="${C[0]}" y1="${C[1]}" x2="${P[k][0]}" y2="${P[k][1]}" stroke="rgba(255,255,255,.12)" stroke-width="1"/>`).join("")}
    <circle cx="${C[0]}" cy="${C[1]}" r="110" fill="url(#tg)"/>
    <circle cx="${C[0]}" cy="${C[1]}" r="56" fill="#080808" stroke="rgba(255,255,255,.25)"/>
    <text x="${C[0]}" y="${C[1] + 6}" text-anchor="middle" fill="#f6f5f2" font-family="Playfair Display,serif" font-weight="700" font-size="17" letter-spacing="2">ANNÉES</text>
    ${node("planet")}${node("people")}${node("shops")}</svg>`;
  $$("#tri .node").forEach(n => {
    const go = () => { clearInterval(triTimer); triSel = n.dataset.k; paintTri(); };
    n.onclick = go; n.onkeydown = e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } };
  });
  paintTri();
  if (!REDUCE) { const order = ["planet", "people", "shops"];
    triTimer = setInterval(() => { triSel = order[(order.indexOf(triSel) + 1) % 3]; paintTri(); }, 6500); }
}
function paintTri() {
  const d = TRI[triSel];
  $$("#tri .node").forEach(n => n.classList.toggle("sel", n.dataset.k === triSel));
  $("#triPanel").innerHTML = `<div class="tri-tabs">${Object.entries(TRI).map(([k, v]) =>
      `<span class="tag" style="color:${v.c};background:${k === triSel ? "rgba(255,255,255,.08)" : "transparent"}">${v.t}</span>`).join("")}</div>
    <h3>${d.h}</h3><p class="muted">${d.p}</p>
    <ul>${d.l.map(x => `<li><span>${x}</span></li>`).join("")}</ul>
    ${d.link ? `<a class="btn ghost" style="margin-top:20px" href="${d.link[0]}">${d.link[1]}</a>` : `<a class="btn ghost" style="margin-top:20px" href="#shop">Zum Shop →</a>`}`;
  $("#triPanel").style.setProperty("--c", d.c);
  $("#triPanel").style.boxShadow = `inset 0 3px 0 0 ${d.c}`;
}

/* ═════════════ Rechner ═════════════ */
function slider(host, id, label, min, max, step, val, fmt) {
  host.insertAdjacentHTML("beforeend", `<div class="field"><label for="${id}">${label}<output id="${id}-o"></output></label>
    <input type="range" id="${id}" min="${min}" max="${max}" step="${step}" value="${val}"></div>`);
  const el = $("#" + id), out = $("#" + id + "-o"), paint = () => { out.textContent = fmt(+el.value); };
  el.addEventListener("input", paint); paint();
  return () => +el.value;
}
let calcsDone = false;
function initCalcs() {
  if (calcsDone) return; calcsDone = true;
  // Planet
  const ei = $("#ecoIn");
  const pairs = slider(ei, "e-pairs", "Online bestellte Paare / Jahr (Szenario)", 1, 300, 1, 60, v => nf(v) + " Mio.");
  const rr = slider(ei, "e-rr", "Retourenquote (bevh: Fashion ≈ 40 %)", 10, 60, 1, 40, v => v + " %");
  const ss = slider(ei, "e-ss", "davon wegen Größe (Bitkom: 67 %)", 20, 90, 1, 67, v => v + " %");
  const ef = slider(ei, "e-ef", "davon durch ANNÉES vermieden (Szenario)", 5, 80, 1, 30, v => v + " %");
  const yrs = slider(ei, "e-y", "Zeitraum", 1, 10, 1, 5, v => v + (v === 1 ? " Jahr" : " Jahre"));
  ei.insertAdjacentHTML("beforeend", `<div class="field"><label>CO₂e je Retoure (Bamberg)</label><div class="seg" id="e-co2"><button type="button" data-v="0.85">850 g · konservativ</button><button type="button" data-v="1.5" class="on">1.500 g · Händler</button></div></div>`);
  let co2 = 1.5;
  $$("#e-co2 button").forEach(b => b.onclick = () => { co2 = +b.dataset.v; $$("#e-co2 button").forEach(x => x.classList.toggle("on", x === b)); eco(); });
  const eco = () => {
    const ret = pairs() * 1e6 * rr() / 100 * ss() / 100 * ef() / 100 * yrs();
    const t = ret * co2 / 1000, km = ret * co2 / 0.15, trucks = ret / 1000, water = ret * 0.04 * 8000;
    $("#ecoOut").innerHTML = `
      <div class="res wide"><b class="grad">${big(ret)}</b><span>Retourenpakete, die nie auf die Straße müssen</span></div>
      <div class="res"><b>${big(t)} t</b><span>CO₂e weniger</span></div>
      <div class="res"><b>${big(km)} km</b><span>Pkw-Fahrt-Äquivalent · ${nf(km / 40075, 0)}× um die Erde</span></div>
      <div class="res"><b>${big(trucks)}</b><span>Lkw-Fahrten zwischen Paketzentren weniger*</span></div>
      <div class="res"><b>${big(water)} l</b><span>Wasser in Paaren, die sonst vernichtet würden** · ${nf(water / 2.5e6, 0)} Olympiabecken</span></div>`;
    $("#ecoNote").innerHTML = "Rechnung: Paare × Retourenquote × Größenanteil × ANNÉES-Effekt × Jahre. Pkw-Äquivalent aus Bamberg: 795.000 t CO₂e ≙ 5,3 Mrd. km (≈ 150 g/km). *Annahme 1.000 Sendungen je Lkw-Fahrt. **4 % der Retouren werden vernichtet (Bamberg) × 8.000 l je Paar Lederschuhe (Water Footprint Network). Szenario, keine Messung.";
  };
  $$("#ecoIn input").forEach(i => i.addEventListener("input", eco)); eco();

  // Händler
  const bi = $("#bizIn");
  const ord = slider(bi, "b-o", "Bestellungen Schuhe / Jahr", 10, 5000, 10, 500, v => big(v * 1e3));
  const aov = slider(bi, "b-a", "Ø Warenwert je Bestellung", 40, 250, 5, 95, v => v + " €");
  const brr = slider(bi, "b-rr", "Retourenquote", 10, 60, 1, 40, v => v + " %");
  const bss = slider(bi, "b-ss", "davon wegen Größe", 20, 90, 1, 67, v => v + " %");
  const cost = slider(bi, "b-c", "Kosten je Retoure (eigene Zahl)", 5, 40, 1, 15, v => v + " €");
  const bef = slider(bi, "b-ef", "davon durch ANNÉES vermieden (Szenario)", 5, 80, 1, 30, v => v + " %");
  const mar = slider(bi, "b-m", "EBIT-Marge heute", 1, 15, 0.5, 5, v => nf(v, 1) + " %");
  const biz = () => {
    const o = ord() * 1e3, avoided = o * brr() / 100 * bss() / 100 * bef() / 100;
    const save = avoided * cost(), revBefore = o * (1 - brr() / 100) * aov(), extraRev = avoided * aov();
    const profitBefore = revBefore * mar() / 100, profitAfter = profitBefore + save + extraRev * mar() / 100;
    const mAfter = profitAfter / (revBefore + extraRev) * 100;
    $("#bizOut").innerHTML = `
      <div class="res wide"><b class="grad">+ ${big(save)} €</b><span>eingesparte Retourenkosten pro Jahr · ${big(avoided)} Retouren weniger</span></div>
      <div class="res"><b>${nf(mar(), 1)} % → ${nf(mAfter, 1)} %</b><span>EBIT-Marge</span></div>
      <div class="res"><b>+ ${nf((profitAfter / profitBefore - 1) * 100, 0)} %</b><span>Gewinn gegenüber heute</span></div>
      <div class="res wide"><b>+ ${big(extraRev)} €</b><span>Umsatz, der bleibt statt zurückzugehen (Annahme: richtige Größe ⇒ behalten)</span></div>`;
  };
  $$("#bizIn input").forEach(i => i.addEventListener("input", biz)); biz();
}

/* ═════════════ Fuß-Punktwolke (Hero) ═════════════ */
(function foot() {
  const cv = $("#foot"); if (!cv) return;
  const ctx = cv.getContext("2d"), pts = [];
  // Parametrischer Fuß (x: Ferse 0 → Zehen 1, y: quer, z: hoch): Umriss, Spann, Sohle und fünf Zehen.
  const R = Math.random;
  const half = x => (0.085 + 0.06 * Math.sin(Math.min(1, x / 0.74) * Math.PI / 2)) * Math.sqrt(Math.min(1, x / 0.1)) * (x > 0.86 ? Math.max(0.2, 1 - (x - 0.86) * 4) : 1);
  const mid = x => (x > 0.55 ? (x - 0.55) * 0.07 : 0);                        // Vorfuß leicht nach innen
  const top = x => 0.045 + 0.13 * Math.exp(-(((x - 0.4) / 0.24) ** 2));        // Spann
  for (let i = 0; i < 2300; i++) {
    const x = R() * 0.9, w = half(x), u = R() * 2 - 1, y = mid(x) + u * w;
    if (R() < 0.3) pts.push([x, y, 0, x]);                                      // Sohle
    else if (R() < 0.35) { const s = Math.sign(u) || 1, z = R() * top(x) * 0.7; pts.push([x, mid(x) + s * w, z, x]); }   // Seiten
    else pts.push([x, y, top(x) * Math.sqrt(Math.max(0, 1 - u * u)) * 0.9 + 0.02, x]);                                // Rist
  }
  const toes = [[0.95, -0.075, 0.034], [0.93, -0.03, 0.026], [0.905, 0.005, 0.023], [0.875, 0.036, 0.021], [0.835, 0.063, 0.019]];
  for (const [tx, ty, r] of toes) for (let i = 0; i < 170; i++) {
    const th = R() * Math.PI * 2, ph = Math.acos(R() * 2 - 1);
    pts.push([tx + r * 1.35 * Math.sin(ph) * Math.cos(th), ty + mid(tx) + r * Math.sin(ph) * Math.sin(th), Math.max(0, r * 0.9 * Math.cos(ph)) + 0.01, tx]);
  }
  pts.forEach(p => { p[0] -= 0.5; p[1] -= 0.02; });
  let W = 0, H = 0, dpr = 1, t0 = performance.now();
  const size = () => { dpr = Math.min(2, devicePixelRatio || 1); W = cv.clientWidth; H = cv.clientHeight; cv.width = W * dpr; cv.height = H * dpr; };
  addEventListener("resize", size); size();
  const col = x => { const a = [122, 162, 255], b = [102, 224, 163], c = [200, 242, 58];
    const [p, q, k] = x < 0.55 ? [a, b, x / 0.55] : [b, c, (x - 0.55) / 0.45];
    return p.map((v, i) => Math.round(v + (q[i] - v) * k)); };
  const pal = pts.map(p => col(p[3]));
  function frame(now) {
    if (route.cur === "home" && (cv.clientWidth !== W || cv.clientHeight !== H)) size();
    if (route.cur === "home" && W) {
      const t = (now - t0) / 1000, a = REDUCE ? 0.9 : t * 0.3, tilt = 0.5 + Math.sin(t * 0.4) * 0.05;
      const S = Math.min(W * (W < 800 ? 0.95 : 0.4), H * 0.9), cx = W < 800 ? W * 0.5 : W * 0.77, cy = H * (W < 800 ? 0.93 : 0.56);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
      const ca = Math.cos(a), sa = Math.sin(a), ct = Math.cos(tilt), st = Math.sin(tilt);
      const proj = pts.map((p, i) => {
        const x = p[0] * ca - p[1] * sa, y = p[0] * sa + p[1] * ca, z = p[2];
        const y2 = y * ct - z * st, z2 = y * st + z * ct, f = 2.4 / (2.4 + y2);
        return [cx + x * S * f, cy - z2 * S * f, f, y2, i];
      }).sort((u, v) => v[3] - u[3]);
      for (const [x, y, f, d, i] of proj) {
        const [r, g, b] = pal[i];
        ctx.fillStyle = `rgba(${r},${g},${b},${(0.3 + 0.6 * (1 - (d + 0.5) / 1)) * (W < 800 ? 0.45 : 1)})`;
        ctx.fillRect(x, y, 2 * f, 2 * f);
      }
    }
    if (!REDUCE) requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  if (REDUCE) addEventListener("hashchange", () => requestAnimationFrame(frame));
})();

/* ═════════════ Start ═════════════ */
route();
loadPass();

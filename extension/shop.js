// ANNÉES-Erweiterung · Auf Shop-Seiten: erkennt das Produkt an Artikelnummern in URL und Bildern und blendet
// deine Größe aus der App ein. Läuft nur lokal; die Seite des Shops bleibt unverändert, bis auf unser Kärtchen.
(() => {
  const HOST = location.hostname;
  const keysOf = url => {
    const out = [];
    const h = /imagedelivery\/[^/]+\/(\d{8,12})_\d+/.exec(url);
    if (h) out.push("h:" + h[1]);
    const s = /\/media\/catalog\/product\/.*?-(\d{5,8})-(\d{1,3})(?:_\d+)+\.(?:jpe?g|png|webp)/i.exec(url);
    if (s) out.push(`s:${s[1]}-${s[2]}`, `st:${s[1]}`);
    const f = /\/media\/catalog\/product\/(?:cache\/[^/]+\/)?(?:[^/]\/[^/]\/)?([^/]+?)(?:_\d+)+\.(?:jpe?g|png|webp)/i.exec(url);
    if (f) out.push("f:" + f[1].toLowerCase());
    return out;
  };
  const send = msg => new Promise(r => { try { chrome.runtime.sendMessage(msg, r); } catch { r(null); } });

  /* ---------- Gegenwert (gleiche Rechnung wie années.de) ---------- */
  const nf = (x, d = 0) => x.toLocaleString("de-DE", { minimumFractionDigits: d, maximumFractionDigits: d });
  function worth(cents, gw) {
    if (!gw || gw.mode === "eur" || cents == null) return null;
    const e = cents / 100;
    if (gw.mode === "hours") { const m = Math.round(e / gw.wage * 60); return `= ${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")} min Arbeit`; }
    if (gw.mode === "meals") return `= ≈ ${nf(Math.floor(e / gw.meal))} Mahlzeiten`;
    if (gw.mode === "family") { const d = e / (gw.day * gw.heads); return `= ${gw.heads === 1 ? "du" : gw.heads + " Personen"} ≈ ${nf(d, d < 10 ? 1 : 0)} Tage satt`; }
    return null;
  }

  /* ---------- Produktseite ---------- */
  function productKeys() {
    const keys = new Set();
    const m = /\/p\/.*\/(\d{10})(?:[/?#]|$)/.exec(location.pathname);
    if (m) keys.add("h:" + m[1]);
    const og = document.querySelector('meta[property="og:image"]')?.content;
    if (og) keysOf(og).forEach(k => keys.add(k));
    return [...keys];
  }
  const isProductPage = () => HOST.includes("humanic") ? /\/p\//.test(location.pathname)
    : !!document.querySelector('meta[property="og:type"][content="product"], [itemtype*="Product"], form[action*="checkout/cart/add"]');

  let host = null;
  function anchor() {
    const h1 = document.querySelector("h1");
    if (!h1) return null;
    return h1.closest(".product__title-wrapper") || h1.parentElement;
  }
  function render(res) {
    const a = anchor();
    if (!a) return;
    if (!host || !host.isConnected) {
      host = document.createElement("annees-fit");
      host.attachShadow({ mode: "open" });
      a.insertAdjacentElement("afterend", host);
    }
    const f = res.fit, w = worth(res.model?.price, res.gw);
    let main, tone;
    if (!res.connected) { tone = "idle"; main = `Deine Größe für diesen Schuh? <a href="https://xn--annes-dsa.de/#verbinden" target="_blank" rel="noopener">Mit der App verbinden →</a>`; }
    else if (!f) { tone = "idle"; main = "Für dieses Modell haben wir noch keine Größentabelle."; }
    else if (f.ok) { tone = "ok"; main = `Nimm <b>${f.size}</b> · passt dir zu ${Math.round(f.p * 100)} %`; }
    else { tone = "no"; main = `Eher nicht · selbst in ${f.size} ist das Rückgaberisiko für deine Füße hoch`; }
    host.shadowRoot.innerHTML = `<style>
      :host{all:initial;display:block;margin:14px 0}
      .c{font:14px/1.45 -apple-system,BlinkMacSystemFont,"Inter","Segoe UI",Roboto,sans-serif;color:#f6f5f2;background:#0b0b0c;border-radius:14px;
         padding:12px 14px;display:flex;gap:12px;align-items:center;box-shadow:0 10px 30px rgba(0,0,0,.18);animation:in .5s cubic-bezier(.2,.7,.2,1) both}
      @keyframes in{from{opacity:0;transform:translateY(6px)}}
      .mk{font:700 12px/1 Georgia,serif;letter-spacing:.1em;padding:6px 8px;border-radius:8px;background:rgba(255,255,255,.08);flex:none}
      .t{flex:1}.t b{color:#66e0a3;font-size:16px}
      .no .t{color:#ffb3b3}.sub{display:block;opacity:.7;font-size:12.5px;margin-top:2px}
      a{color:#9cb8ff}button{all:unset;cursor:pointer;opacity:.5;padding:4px 6px;font-size:13px}button:hover{opacity:1}
      .by{display:block;opacity:.45;font-size:11px;margin-top:3px}
    </style><div class="c ${tone}" role="note" aria-label="ANNÉES Passform">
      <span class="mk">ANNÉES</span>
      <span class="t">${main}${w ? `<span class="sub">${w}</span>` : ""}<span class="by">ANNÉES-Erweiterung · gerechnet auf deinem iPhone</span></span>
      <button title="Ausblenden" aria-label="Ausblenden">✕</button></div>`;
    host.shadowRoot.querySelector("button").onclick = () => { host.remove(); host = null; dismissed = location.href; };
  }

  /* ---------- Listen: kleine Größen-Badges auf Produktbildern ---------- */
  async function badges() {
    const imgs = [...document.images].filter(i => !i.dataset.anneesSeen && (i.currentSrc || i.src) && i.width >= 80);
    if (!imgs.length) return;
    const items = {};
    imgs.forEach((img, n) => { img.dataset.anneesSeen = "1"; const k = keysOf(img.currentSrc || img.src); if (k.length) items[n] = k; });
    if (!Object.keys(items).length) return;
    const res = await send({ type: "badges", items });
    if (!res?.badges) return;
    for (const [n, f] of Object.entries(res.badges)) {
      const img = imgs[n], box = img.closest("a") || img.parentElement;
      if (!box || box.querySelector("annees-badge") || img.closest("annees-fit")) continue;
      if (getComputedStyle(box).position === "static") box.style.position = "relative";
      const b = document.createElement("annees-badge");
      b.attachShadow({ mode: "open" }).innerHTML = `<style>:host{all:initial;position:absolute;top:8px;left:8px;z-index:5}
        span{font:700 11.5px/1 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;padding:6px 9px;border-radius:999px;display:inline-block;
             background:${f.ok ? "rgba(16,44,30,.92)" : "rgba(40,40,40,.8)"};color:${f.ok ? "#66e0a3" : "#ddd"}}</style>
        <span title="ANNÉES: deine Größe">${f.ok ? "✓ " : ""}${f.size}</span>`;
      box.appendChild(b);
    }
  }

  /* ---------- Ablauf ---------- */
  let last = "", dismissed = "", busy = false;
  async function run() {
    if (busy) return; busy = true;
    try {
      if (location.href !== last) { last = location.href; if (host) { host.remove(); host = null; } }
      if (isProductPage() && dismissed !== location.href && !(host && host.isConnected)) {
        const name = document.querySelector("h1")?.innerText.replace(/\s+/g, " ").trim();
        const res = await send({ type: "lookup", keys: productKeys(), name });
        if (res?.enabled && res.model) render(res);
      }
      const st = await send({ type: "state" });
      if (st?.enabled) await badges();
    } finally { busy = false; }
  }
  let t = null;
  new MutationObserver(() => { clearTimeout(t); t = setTimeout(run, 400); }).observe(document.documentElement, { childList: true, subtree: true });
  run();
})();

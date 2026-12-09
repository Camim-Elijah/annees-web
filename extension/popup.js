const sw = document.getElementById("sw"), st = document.getElementById("st"), dot = document.getElementById("dot");
async function paint() {
  const s = await chrome.runtime.sendMessage({ type: "state" });
  sw.classList.toggle("on", s.enabled !== false);
  dot.classList.toggle("on", !!s.connected);
  st.innerHTML = s.connected ? "Mit deiner App verbunden." : 'Noch nicht verbunden — <a href="https://xn--annes-dsa.de/#verbinden" target="_blank">QR-Code scannen</a>';
}
sw.onclick = async () => { await chrome.runtime.sendMessage({ type: "set-enabled", on: !sw.classList.contains("on") }); paint(); };
paint();

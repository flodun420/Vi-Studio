// The unlock screen and the flight of Vi to the Dashboard.
function signInFace() {
 const svg = viFx.portrait.slice(viFx.portrait.indexOf("<svg"), viFx.portrait.indexOf("</svg>") + 6);
 return svg
  .replace(/<g id="vx-necklace">.*?<\/g>/, "")
  .replace(
   '<path fill="url(#vxSkin)" stroke="#473175"',
   `<g id="vi-leather">
<defs>
<linearGradient id="black-hide"><stop stop-color="#01030a"/>` +
    `<stop offset=".18" stop-color="#273548"/><stop offset=".27" stop-color="#0b1019"/>` +
    `<stop offset=".49" stop-color="#030409"/><stop offset=".72" stop-color="#141320"/>` +
    `<stop offset=".84" stop-color="#332941"/><stop offset="1" stop-color="#040510"/>` +
    `</linearGradient>
<linearGradient id="lapel" x2=".28" y2="1"><stop stop-color="#44485a"/>` +
    `<stop offset=".24" stop-color="#0f121e"/><stop offset=".62" stop-color="#03050b"/>` +
    `<stop offset=".85" stop-color="#232939"/><stop offset="1" stop-color="#050911"/>` +
    `</linearGradient>
</defs>
<path fill="url(#black-hide)" stroke="#516585" d="M104 280Q118 246 145 241L202 223L199 199L209 197Q240 236 271 197L281 200L278 223L335 241Q364 246 377 280Z"/>
<path fill="url(#lapel)" stroke="#566478" d="M199 199Q218 205 239 231L239 259L201 233Z M281 199Q262 205 241 231L241 259L279 233Z"/>
<path fill="#060911" stroke="#424c68" d="M201 225L187 238L219 251L211 254L237 272Z M279 225L293 238L261 251L269 254L243 272Z"/>
<path fill="none" stroke="#9eecff" stroke-width="1.5" d="M200 200Q213 204 226 218M191 239L208 246"/>
<path fill="none" stroke="#c492ff" stroke-width="1.5" d="M280 200Q267 204 254 218M289 239L272 246"/>
<path stroke="#909bac" stroke-width="2" stroke-dasharray="1 2" d="M240 231V270"/>
<rect x="238" y="231" width="4" height="9" rx="1" fill="#8091a6"/>
</g>
<path fill="url(#vxSkin)" stroke="#473175"`,
  )
  .replace(
   "<defs>",
   `<defs><linearGradient id="glass" x2=".28" y2="1"><stop stop-color="#314363"/>` +
    `<stop offset=".34" stop-color="#070d1d"/><stop offset=".8" stop-color="#100f24"/>` +
    `<stop offset="1" stop-color="#453569"/></linearGradient>`,
  )
  .replace(
   /<g id="vx-eyes">.*?<\/g>/,
   `<g stroke="#0a1125" stroke-width="2.5" fill="url(#glass)">
 <path d="M167 111 Q198 106 233 116 C235 133 220 141 201 139 Q175 137 167 111 Z"/>
 <path d="M313 111 Q282 106 247 116 C245 133 260 141 279 139 Q305 137 313 111 Z"/>
 <path d="M232 119 Q240 115 248 119" fill="none" stroke-width="4"/>
 <path d="M175 114 Q201 110 228 118 M253 118 Q276 111 303 114" fill="none" stroke="#90fbff" stroke-width="1.2"/>
 <path d="M194 114 L181 128 L187 132 L204 114 M275 116 L258 133 L265 136 L287 114" fill="#bddaff" opacity=".23" stroke="none"/>
 </g>`,
  );
}
// A copy of the sign-in V, laid over the page, flies to the Dashboard while the page waits underneath, ready.
// A click, a key or a resized window ends the flight at once, and does nothing else.
function viFlight(portrait) {
 if (!portrait || window.viAppearance.reduced()) return null;
 const app = $("#app"),
  box = portrait.viewBox.baseVal,
  from = portrait.getBoundingClientRect();
 const scale = Math.min(from.width / box.width, from.height / box.height),
  width = box.width * scale,
  height = box.height * scale;
 const x = from.x + from.width / 2,
  y = from.y + from.height / 2;
 const layer = document.createElement("div"),
  copy = portrait.cloneNode(true);
 layer.className = "vi-flight";
 layer.setAttribute("aria-hidden", "true");
 Object.assign(copy.style, {
  left: x - width / 2 + "px",
  top: y - height / 2 + "px",
  width: width + "px",
  height: height + "px",
 });
 layer.append(copy);
 document.body.append(layer);
 app.style.opacity = "0";
 let frame,
  over = false;
 const end = () => {
  if (over) return;
  over = true;
  cancelAnimationFrame(frame);
  layer.remove();
  window.removeEventListener("keydown", key, true);
  window.removeEventListener("resize", end);
  app.style.opacity = "";
  app.animate([{ opacity: 0 }, { opacity: 1 }], 200);
 };
 const key = e => {
  e.preventDefault();
  e.stopImmediatePropagation();
  end();
 };
 window.addEventListener("keydown", key, true);
 window.addEventListener("resize", end);
 layer.onclick = end;
 layer.oncontextmenu = e => {
  e.preventDefault();
  end();
 };
 // The place is read at every frame: the Dashboard may still be settling.
 const land = () => {
  let start;
  const step = now => {
   const place = $(".daily-hologram svg")?.getBoundingClientRect();
   start ??= now;
   const t = Math.min(1, (now - start) / 1200),
    eased = t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2;
   if (!place?.width) return end();
   const k = 1 + (place.width / width - 1) * eased;
   copy.style.transform = `translate(${(place.x + place.width / 2 - x) * eased}px,${(place.y + place.height / 2 - y) * eased}px) scale(${k})`;
   frame = requestAnimationFrame(t < 1 ? step : end);
  };
  if (!over) frame = requestAnimationFrame(step);
 };
 return { land, end };
}
async function welcome() {
 const screen = $("#vi-entry"),
  form = $("#vi-entry form"),
  input = $("#entry-key"),
  note = $("#entry-note"),
  go = $("#entry-go"),
  eye = $("#entry-eye");
 const reveal = shown => {
  input.type = shown ? "text" : "password";
  const label = shown ? "Hide password" : "Show password";
  eye.setAttribute("aria-pressed", String(shown));
  eye.setAttribute("aria-label", label);
  eye.title = label;
 };
 eye.onmousedown = e => e.preventDefault();
 eye.onclick = () => reveal(input.type === "password");
 $("#entry-face").innerHTML = signInFace();
 const title = $("#vi-entry h1"),
  fallback = "Welcome back, Flo";
 let retry = false,
  unlocked = false;
 async function probe() {
  go.disabled = true;
  note.textContent = "Checking vault…";
  try {
   const status = await api("/api/chat/access");
   if (!status.locked) return true;
   title.textContent = status.entry_greeting || fallback;
   retry = false;
   input.hidden = eye.hidden = false;
   input.required = true;
   go.textContent = "Unlock";
   note.textContent = "";
   input.focus();
  } catch {
   title.textContent ||= fallback;
   retry = true;
   input.hidden = eye.hidden = true;
   input.required = false;
   go.textContent = "Try again";
   note.textContent = "Vi Studio is not responding. Check the local server.";
  }
  go.disabled = false;
  return false;
 }
 if (await probe()) {
  screen.remove();
  $("#app").hidden = false;
  return null;
 }
 await new Promise(resolve => {
  form.onsubmit = async e => {
   e.preventDefault();
   if (go.disabled) return;
   if (retry) {
    if (await probe()) resolve();
    return;
   }
   go.disabled = true;
   input.disabled = true;
   go.textContent = "Unlocking…";
   note.textContent = "";
   note.classList.remove("refused");
   reveal(false);
   try {
    await vaultRequest("unlock", input.value);
    input.value = "";
    unlocked = true;
    resolve();
   } catch (error) {
    input.value = "";
    input.disabled = false;
    go.disabled = false;
    go.textContent = "Unlock";
    note.textContent = error.status === 403 ? "Could not unlock. Check your vault password." : error.message;
    note.classList.add("refused");
    input.focus();
   }
  };
 });
 const flight = unlocked ? viFlight($("#entry-face svg")) : null;
 screen.remove();
 $("#app").hidden = false;
 return flight;
}

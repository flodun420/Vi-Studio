/* Vi Studio · Game Master: dice animation and turn choices. No dependencies.
 *
 * ViDice.roll("1d20+5", {label, mode})  rolls here (crypto RNG) and animates. mode: "adv" | "dis" (single d20 only)
 * ViDice.show({label, expr, dice:[{sides,value,dropped?}], modifier, total?})  animates a roll made by the backend (preferred)
 * Both return a Promise<{total, modifier, dice, crit}>; crit is "crit" (natural 20), "fumble" (natural 1) or null.
 * Rolls are queued, so several calls play one after the other.
 *
 * ViChoices.mount(el, {onPick}) -> {set(choices), setBusy(bool), destroy()}
 * choices: 4 to 7 items {id?, label, tag?, roll?}. A free action is always added as choice 8 (key 8).
 * onPick({id, label, tag, roll, custom}) where custom is true for the free action.
 */
(() => {
  const SIDES = [4, 6, 8, 10, 12, 20, 100];
  const rnd = n => { const m = Math.floor(4294967296 / n) * n; let x; do { x = crypto.getRandomValues(new Uint32Array(1))[0]; } while (x >= m); return x % n + 1; };
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

  function parse(expr) {
    const m = /^\s*(\d*)d(\d+)\s*([+-]\s*\d+)?\s*$/i.exec(expr || '');
    if (!m) throw new Error('Invalid dice expression: ' + expr);
    const count = +(m[1] || 1), sides = +m[2], mod = m[3] ? +m[3].replace(/\s/g, '') : 0;
    if (!SIDES.includes(sides) || count < 1 || count > 10) throw new Error('Unsupported dice: ' + expr);
    return { count, sides, mod };
  }

  function roll(expr, o = {}) {
    const { count, sides, mod } = parse(expr);
    const two = (o.mode === 'adv' || o.mode === 'dis') && sides === 20 && count === 1;
    const dice = Array.from({ length: two ? 2 : count }, () => ({ sides, value: rnd(sides) }));
    if (two) {
      const v = dice.map(d => d.value), keep = o.mode === 'adv' ? Math.max(...v) : Math.min(...v);
      let done = false;
      dice.forEach(d => { if (!done && d.value === keep) done = true; else d.dropped = true; });
    }
    return show({ label: o.label, expr: expr + (two ? (o.mode === 'adv' ? ' with advantage' : ' with disadvantage') : ''), dice, modifier: mod }, o);
  }

  let chain = Promise.resolve();
  function show(r, o = {}) {
    const run = chain.then(() => play(r, o));
    chain = run.then(x => x.done, () => {});
    return run.then(x => x.result);
  }

  async function play(r, o) {
    const kept = r.dice.filter(d => !d.dropped), mod = r.modifier || 0;
    const total = r.total ?? kept.reduce((a, d) => a + d.value, 0) + mod;
    const n20 = kept.length === 1 && kept[0].sides === 20 ? kept[0].value : null;
    const crit = n20 === 20 ? 'crit' : n20 === 1 ? 'fumble' : null;
    const quick = reduced();

    const tray = el('div', 'vd-tray'); tray.setAttribute('role', 'status');
    const head = el('div', 'vd-head'); head.append(el('b', '', r.label || 'Roll'), el('span', '', r.expr || ''));
    const row = el('div', 'vd-row'), out = el('div', 'vd-total');
    tray.append(head, row, out);
    const faces = r.dice.map(d => {
      const slot = el('div', 'vd-slot'), die = el('div', 'vd-die' + (quick ? '' : ' vd-roll'));
      die.dataset.s = d.sides; die.style.setProperty('--t', (0.42 + Math.random() * 0.25).toFixed(2) + 's');
      die.style.animationDelay = '-' + (Math.random() * 0.5).toFixed(2) + 's';
      const face = el('span', '', '?'); die.append(face); slot.append(die); row.append(slot);
      return { d, die, face };
    });
    document.body.append(tray);
    void tray.offsetWidth; tray.classList.add('vd-on');

    const flicker = quick ? 0 : setInterval(() => faces.forEach(f => { if (f.die.classList.contains('vd-roll')) f.face.textContent = rnd(f.d.sides); }), 70);
    for (let i = 0; i < faces.length; i++) {
      await wait(quick ? 120 : i === 0 ? 850 : 190);
      const f = faces[i];
      f.face.textContent = f.d.value; f.die.classList.remove('vd-roll'); f.die.classList.add('vd-set');
      if (f.d.dropped) f.die.classList.add('vd-drop');
    }
    clearInterval(flicker);
    if (crit) tray.classList.add('vd-' + crit);

    const big = el('span', '', quick ? String(total) : '0'), note = el('small', '',
      [mod ? 'modifier ' + (mod > 0 ? '+' : '') + mod : '', n20 === 20 ? 'Natural 20' : n20 === 1 ? 'Natural 1' : ''].filter(Boolean).join(' · '));
    out.append(big, note); void out.offsetWidth; out.classList.add('vd-show');
    if (!quick) {
      const t0 = performance.now(), dur = 420;
      await new Promise(res => { const step = t => { const k = Math.min(1, (t - t0) / dur); big.textContent = Math.round(total * k); k < 1 ? requestAnimationFrame(step) : res(); }; requestAnimationFrame(step); });
    }
    await wait(250);
    const done = (async () => { await wait(o.hold ?? 1800); tray.classList.remove('vd-on'); await wait(300); tray.remove(); })();
    return { result: { total, modifier: mod, dice: r.dice, crit }, done };
  }

  /* Prompt snippet for the GM model: paste into the system prompt. */
  const PROMPT = 'End every turn with one JSON block and nothing after it: {"choices":[{"label":"short action","tag":"combat|social|explore|risky|calm","roll":"d20+2 or null"}]}. ' +
    'Give 4 to 7 distinct choices that fit the scene. Never add a free-form option: the app adds it.';

  function mount(host, { onPick } = {}) {
    host.classList.add('vc');
    let items = [], free;
    const pick = c => onPick && onPick(c);
    function set(choices) {
      items = (choices || []).filter(c => c && c.label).slice(0, 7);
      if (items.length < 4) console.warn('ViChoices: expected 4 to 7 choices, got ' + items.length);
      host.replaceChildren();
      items.forEach((c, i) => {
        const b = el('button', 'vc-item'); b.type = 'button';
        const tags = el('span', 'vc-tags');
        if (c.tag) tags.append(el('span', 'vc-tag', c.tag));
        if (c.roll) tags.append(el('span', 'vc-tag vc-roll', c.roll));
        b.append(el('span', 'vc-key', String(i + 1)), el('span', '', c.label), tags);
        b.onclick = () => pick({ id: c.id ?? i, label: c.label, tag: c.tag || null, roll: c.roll || null, custom: false });
        host.append(b);
      });
      const row = el('div', 'vc-item vc-free'); free = el('input'); free.type = 'text'; free.maxLength = 400;
      free.placeholder = 'Something else: describe what you do'; free.setAttribute('aria-label', 'Your own action');
      const go = el('button', 'vc-go', 'Do it'); go.type = 'button';
      const send = () => { const t = free.value.trim(); if (t) { free.value = ''; pick({ id: null, label: t, tag: null, roll: null, custom: true }); } };
      go.onclick = send; free.onkeydown = e => { if (e.key === 'Enter') send(); };
      row.append(el('span', 'vc-key', '8'), free, go); host.append(row);
    }
    const onKey = e => {
      if (e.ctrlKey || e.metaKey || e.altKey || !host.isConnected || host.getAttribute('aria-busy') === 'true') return;
      if (e.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
      if (e.key === '8') { e.preventDefault(); free && free.focus(); }
      else if (/^[1-7]$/.test(e.key) && items[+e.key - 1]) host.querySelectorAll('.vc-item')[+e.key - 1].click();
    };
    document.addEventListener('keydown', onKey);
    return { set, setBusy: v => host.setAttribute('aria-busy', v ? 'true' : 'false'), destroy: () => { document.removeEventListener('keydown', onKey); host.replaceChildren(); } };
  }

  window.ViDice = { roll, show, parse };
  window.ViChoices = { mount, PROMPT };
})();

/* Vi Studio · Game Master: dice animation. No dependencies.
 *
 * ViDice.roll("1d20+5", {label, mode})  rolls here (crypto RNG) and animates. mode: "adv" | "dis" (single d20 only)
 * ViDice.show({label, expr, dice:[{sides,value,dropped?}], modifier, total?})  animates a roll made by the backend (preferred)
 * Both return a Promise<{total, modifier, dice, crit}>; crit is "crit" (natural 20), "fumble" (natural 1) or null.
 * Rolls are queued, so several calls play one after the other.
 */
(() => {
  const SIDES = [4, 6, 8, 10, 12, 20, 100];
  const rnd = n => { const m = Math.floor(4294967296 / n) * n; let x; do { x = crypto.getRandomValues(new Uint32Array(1))[0]; } while (x >= m); return x % n + 1; };
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const reduced = () => window.viAppearance.reduced();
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
    const checkBox=o.anchor?.closest('.gm-check');
    if(checkBox?.isConnected){
      checkBox.append(tray);
      tray.scrollIntoView({block:'nearest',inline:'nearest'});
    }else document.body.append(tray);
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
    await wait(checkBox ? 950 : 250);
    const done = (async () => { if (!checkBox) await wait(o.hold ?? 1800); tray.classList.remove('vd-on'); await wait(300); tray.remove(); })();
    return { result: { total, modifier: mod, dice: r.dice, crit }, done };
  }

  window.ViDice = { roll, show, parse };
})();

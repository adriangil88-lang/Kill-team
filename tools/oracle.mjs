// ORÁCULO INDEPENDIENTE: valida partidas de autoaprendizaje contra las reglas leyendo SOLO estado, eventos y data.json.
// No importa utilidades geométricas del motor (E.bR, inCZ, reach…); usa su propia geometría.
// Uso: node oracle.mjs N [seed0] [MIX=1 equipos aleatorios] [MAP=n] [SHARD]   (LEARN=1 actualiza weights.json de salida WOUT)
import * as E from './engine.js'; import * as AI from './ai.js'; import fs from 'fs';
const DB = JSON.parse(fs.readFileSync(new URL('./data.json', import.meta.url))); const T = DB.teams || DB;
const N = +process.argv[2] || 2, S0 = +process.argv[3] || 1, MIX = process.env.MIX === '1', LEARN = process.env.LEARN === '1';
const W = process.env.WIN && fs.existsSync(process.env.WIN) ? JSON.parse(fs.readFileSync(process.env.WIN)).w : AI.DEFAULT_W.slice();
const card = {}; for (const t of T) for (const o of t.ops) card[o.id] = o;
const rad = id => ((card[id] && +card[id].base) || 32) / 2 / 25.4;          // mm → pulgadas, de la datacard
const R = { n: {}, ex: {} }; const bump = (c, ex) => { R.n[c] = (R.n[c] || 0) + 1; if (ex && (R.ex[c] || (R.ex[c] = [])).length < 4) R.ex[c].push(ex); };
const dd = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const ctrl = (a, b) => dd(a, b) - rad(a.id) - rad(b.id) <= 1.0001;           // control range 1" borde a borde
const hist = new Array(7).fill(0); const hb = {}; let hitsN = 0, hitsOK = 0;
let games = 0, acts = 0;
const rnd = (() => { let x = S0 * 7919 + 13; return () => (x = (x * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff; })();
for (let g = 0; g < N; g++) {
  const A = MIX ? T[Math.floor(rnd() * T.length)] : T[g % T.length], B = MIX ? T[Math.floor(rnd() * T.length)] : T[(g + 3) % T.length];
  const ro = t => t.ops.slice(0, 6 + Math.floor(rnd() * 3)).map(o => o.id);
  const setup = { seed: S0 + g, teams: [{ id: A.id, ops: ro(A) }, { id: B.id, ops: ro(B) }] }; if (process.env.MAP) setup.map = +process.env.MAP;
  const s = E.newGame(setup, T); s.rec = true; const tag = `${A.id}-v-${B.id}#${S0 + g}`;
  const samples = [[], []]; let guard = 0, lastVp = [...s.vp], lastTp = s.tp, prevAlive = s.ops.map(o => o.alive);
  while (!s.over && guard++ < 2500) {
    const p = s.active, act = AI.chooseAction(s, 'medium', W, 0.1 * (1 - g / N) + 0.03); const l0 = s.ev.length;
    const pre = s.ops.map(o => ({ x: o.x, y: o.y, z: o.z || 0, alive: o.alive && !o.ug, p: o.p, id: o.id, ug: o.ug }));
    try { E.apply(s, act); } catch (e) { bump('EXCEPCION', tag + ' ' + e.message); break; } acts++;
    if (act.t === 'end' || act.t === 'act') samples[p].push(AI.features(s, p));
    // ---- invariantes de estado (independientes) ----
    s.ops.forEach((o, i) => {
      if (o.w < 0 || o.w > o.W) bump('HERIDAS_FUERA_RANGO', tag + ' ' + o.id + ' ' + o.w + '/' + o.W);
      if (o.alive && o.w <= 0 && !o.ug) bump('VIVO_SIN_HERIDAS', tag + ' ' + o.id);
      if (!o.alive && prevAlive[i] === false && o.w > 0 && o.ug !== true) { /* resucitado por regla; se tolera */ }
      if (o.W !== undefined && card[o.id] && card[o.id].wounds != null && +card[o.id].wounds !== o.W && !o.nem) bump('HERIDAS_MAX_DISTINTAS_DATACARD', tag + ' ' + o.id + ' ' + o.W + ' vs ' + card[o.id].wounds);
      if (card[o.id] && card[o.id].apl != null && o.apl > +card[o.id].apl + 2) bump('APL_ALTO', tag + ' ' + o.id + ' ' + o.apl + ' vs ' + card[o.id].apl);
      if (o.alive && !o.ug && (o.x < -0.01 || o.y < -0.01 || o.x > E.BW + 0.01 || o.y > E.BH + 0.01)) bump('FUERA_DEL_TABLERO', tag + ' ' + o.id + ' ' + o.x + ',' + o.y);
    }); prevAlive = s.ops.map(o => o.alive);
    const al = s.ops.filter(o => o.alive && !o.ug);
    for (let i = 0; i < al.length; i++) for (let j = i + 1; j < al.length; j++) { const a = al[i], b = al[j]; if ((a.z || 0) === (b.z || 0) && dd(a, b) < rad(a.id) + rad(b.id) - 0.12) bump('SOLAPE_PEANAS', tag + ' ' + a.id + '/' + b.id + ' d=' + dd(a, b).toFixed(2)); }
    if (s.cp.some(c => c < 0)) bump('PC_NEGATIVOS', tag + ' ' + s.cp);
    s.vp.forEach((v, q) => { if (v < lastVp[q] - 0) bump('PV_BAJAN', tag + ' p' + q + ' ' + lastVp[q] + '→' + v); }); lastVp = [...s.vp];
    if (s.tp < lastTp) bump('TP_RETROCEDE', tag); lastTp = s.tp;
    // ---- eventos ----
    for (const e of s.ev.slice(l0)) {
      if (e.k === 'move' && e.path && e.path.length > 1) {
        const o = s.ops[e.op], c = card[o.id]; let L = 0; for (let i = 1; i < e.path.length; i++) L += Math.hypot(e.path[i].x - e.path[i - 1].x, e.path[i].y - e.path[i - 1].y);
        let V = 0; for (let i = 1; i < e.path.length; i++) V += Math.abs((e.path[i].z || 0) - (e.path[i - 1].z || 0));
        const M = c ? +c.move : o.move;
        const lim = e.kind === 'dash' ? 3 : e.kind === 'chg' ? M + 2 : M;                       // Reposicionarse = M, Dash = 3", Cargar = M+2
        if (['rep', 'dash', 'chg', 'fb'].includes(e.kind) && L > lim + 2.5) bump('MOVIMIENTO_EXCEDE_' + e.kind.toUpperCase(), tag + ' ' + o.id + ' L=' + L.toFixed(2) + ' lim=' + lim + ' V=' + V.toFixed(2));
        const end = e.path[e.path.length - 1], me = { id: o.id, x: end.x, y: end.y };
        const foes = s.ops.filter(f => f.alive && !f.ug && f.p !== o.p && Math.abs((f.z || 0) - (end.z || 0)) < 3.2);
        const eng = foes.filter(f => ctrl(me, f));
        if (e.kind === 'chg' && o.alive && !eng.length && e.path.length > 1) bump('CARGA_NO_ACABA_EN_ZONA', tag + ' ' + o.id);
        if ((e.kind === 'rep' || e.kind === 'dash') && o.alive && eng.some(f => !pre.some((q, j) => j !== o.i && q.alive && q.p === o.p && Math.hypot(q.x - pre[f.i].x, q.y - pre[f.i].y) - rad(q.id) - rad(f.id) <= 1.0001))) bump('ACABA_EN_ZONA_SIN_AMIGO_PREVIO', tag + ' ' + o.id + ' ' + e.kind);
      }
      if (e.k === 'shoot' || e.k === 'fight') {
        const o = s.ops[e.op], t = s.ops[e.tg]; if (!o || !t) continue;
        if (o.p === t.p) bump('ATACA_A_AMIGO', tag + ' ' + e.k + ' ' + o.id);
        if (e.k === 'fight' && o.alive && t.alive === true && !ctrl(o, t) && !ctrl(pre[o.i], pre[t.i])) bump('COMBATE_FUERA_DE_ZONA', tag + ' ' + o.id + '→' + t.id + ' d=' + dd(o, t).toFixed(2));
        const w = card[o.id] && null; const dice = (e.atk || []).concat(e.def || []);
        for (const d of dice) { if (!(d.r >= 1 && d.r <= 6)) bump('DADO_FUERA_1_6', tag + ' ' + d.r); else if (!d.rr) { hist[d.r]++; } }
        for (const [nm, arr] of [['atk_' + e.k, e.atk || []], ['def_' + e.k, e.def || []]]) for (const d of arr) if (!d.rr && d.r >= 1 && d.r <= 6) { (hb[nm] = hb[nm] || new Array(7).fill(0))[d.r]++; }
        if (e.k === 'shoot' && e.acc > 0 && !e.pb) for (const d of e.atk || []) { if (d.rr) continue; hitsN++; const ok = (d.r >= e.acc) === (!!d.c || (d.r >= e.acc)); hitsOK += ok ? 1 : 0; }
      }
    }
  }
  if (!s.over) s.winner = -1; games++;
  if (LEARN) for (let p = 0; p < 2; p++) AI.learn(W, samples[p].filter((_, i) => i % 2 === 0), AI.outcomeFor(s, p), 0.06);
  console.error(`partida ${g + 1}/${N} ${tag} fin=${s.over} acts=${guard}`);
}
// ---- oráculo estadístico: uniformidad de d6 (chi²; gl=5, crítico 15.09 al 1%) ----
const tot = hist.slice(1).reduce((a, b) => a + b, 0), exp = tot / 6; const chi = hist.slice(1).reduce((a, h) => a + (h - exp) ** 2 / exp, 0);
if (tot > 600 && chi > 15.09) bump('DADOS_NO_UNIFORMES', 'chi2=' + chi.toFixed(1) + ' hist=' + hist.slice(1));
console.log('POR_TIPO', JSON.stringify(Object.fromEntries(Object.entries(hb).map(([k, v]) => [k, v.slice(1)]))));
console.log(JSON.stringify({ games, acts, dados: tot, chi2: +chi.toFixed(2), hist: hist.slice(1), violaciones: R.n }, null, 1));
for (const [k, v] of Object.entries(R.ex)) console.log(k, '\n  ' + v.join('\n  '));
if (LEARN && process.env.WOUT) fs.writeFileSync(process.env.WOUT, JSON.stringify({ w: W.map(x => +x.toFixed(4)) }));

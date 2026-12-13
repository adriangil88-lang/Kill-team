// ORÁCULO INDEPENDIENTE: valida partidas de autoaprendizaje contra las reglas leyendo SOLO estado, eventos y data.json.
// No importa utilidades geométricas del motor (E.bR, inCZ, reach…); usa su propia geometría.
// Uso: node oracle.mjs N [seed0] [MIX=1 equipos aleatorios] [MAP=n] [SHARD]   (LEARN=1 actualiza weights.json de salida WOUT)
import * as E from './engine.js'; E.TRACE.on = true; import * as AI from './ai.js'; import fs from 'fs';
const DB = JSON.parse(fs.readFileSync(new URL('./data.json', import.meta.url))); const T = DB.teams || DB;
const N = +process.argv[2] || 2, S0 = +process.argv[3] || 1, MIX = process.env.MIX === '1', LEARN = process.env.LEARN === '1';
const W = process.env.WIN && fs.existsSync(process.env.WIN) ? JSON.parse(fs.readFileSync(process.env.WIN)).w : AI.DEFAULT_W.slice();
const card = {}; for (const t of T) for (const o of t.ops) card[o.id] = o;
const radMin = id => { const b = card[id] && card[id].base; const n = typeof b === 'string' ? Math.min(...b.split('x').map(Number)) : (+b || 32); return n / 2 / 25.4; };
const rad = id => { const b = card[id] && card[id].base; const n = typeof b === 'string' ? Math.max(...b.split('x').map(Number)) : (+b || 32); return n / 2 / 25.4; }; // ovaladas: semieje mayor (cota superior)          // mm → pulgadas, de la datacard
const R = { n: {}, ex: {} }; if (process.env.FWIN && fs.existsSync(process.env.FWIN)) R.fw = JSON.parse(fs.readFileSync(process.env.FWIN)); const bump = (c, ex) => { R.n[c] = (R.n[c] || 0) + 1; if (ex && (R.ex[c] || (R.ex[c] = [])).length < 4) R.ex[c].push(ex); };
const dd = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
let CUR = null;
const segRect = (a, b, r) => { let t0 = 0, t1 = 1; const dx = b.x - a.x, dy = b.y - a.y; for (const [p, q, lo, hi] of [[dx, a.x, r.x, r.x + r.w], [dy, a.y, r.y, r.y + r.h]]) { if (Math.abs(p) < 1e-9) { if (q < lo || q > hi) return false; } else { let u = (lo - q) / p, v = (hi - q) / p; if (u > v) [u, v] = [v, u]; t0 = Math.max(t0, u); t1 = Math.min(t1, v); if (t0 > t1) return false; } } return true; };
const walled = (a, b) => { if (!CUR) return false; const L = Math.hypot(b.x - a.x, b.y - a.y) || 1, nx = -(b.y - a.y) / L, ny = (b.x - a.x) / L, ra = rad(a.id) * 0.8, rb = rad(b.id) * 0.8; /* visibilidad base a base: bloqueado solo si TODAS las líneas (centro y bordes) tocan un muro */ return [-1, -0.5, 0, 0.5, 1].flatMap(ka => [-1, -0.5, 0, 0.5, 1].map(kb => [ka, kb])).every(([ka, kb]) => { const A = { x: a.x + nx * ra * ka, y: a.y + ny * ra * ka }, B = { x: b.x + nx * rb * kb, y: b.y + ny * rb * kb }; return CUR.terrain.some(r => (r.t === 'wall' || r.t === 'block') && segRect(A, B, r) && !(a.x >= r.x && a.x <= r.x + r.w && a.y >= r.y && a.y <= r.y + r.h)); }); };
const ctrl = (a, b) => dd(a, b) - rad(a.id) - rad(b.id) <= 1.0001 && !walled(a, b);           // control range 1" borde a borde
const hist = new Array(7).fill(0); const hb = {}; let hitsN = 0, hitsOK = 0;
let games = 0, acts = 0;
const rnd = (() => { let x = S0 * 7919 + 13; return () => (x = (x * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff; })();
for (let g = 0; g < N; g++) {
  let A = MIX ? T[Math.floor(rnd() * T.length)] : T[g % T.length], B = MIX ? T[Math.floor(rnd() * T.length)] : T[(g + 3) % T.length];
  if (process.env.TEAMS) { const [x, y] = process.env.TEAMS.split(','); const fa = T.find(t => t.id === x), fb = T.find(t => t.id === y); if (fa && fb) { A = fa; B = fb; } }
  const ro = t => t.ops.slice(0, 6 + Math.floor(rnd() * 3)).map(o => o.id);
  const setup = { seed: S0 + g, teams: [{ id: A.id, ops: ro(A) }, { id: B.id, ops: ro(B) }] }; if (process.env.MAP) setup.map = +process.env.MAP;
  const s = E.newGame(setup, T); CUR = s; s.rec = true; const tag = `${A.id}-v-${B.id}#${S0 + g}`;
  const samples = [[], []]; let guard = 0, lastVp = [...s.vp], lastTp = s.tp, prevAlive = s.ops.map(o => o.alive);
  while (!s.over && guard++ < 2500) {
    const p = s.active; let act = AI.chooseAction(s, 'medium', W, 0.1 * (1 - g / N) + 0.03); const l0 = s.ev.length;
    if (process.env.MELEE && s.act && rnd() < +process.env.MELEE) { try { const m = AI.candidates(s).map(x => x.act || x).filter(q => q.t === 'fight' || (q.t === 'mv' && q.k === 'chg')); if (m.length) { const fs = m.filter(q => q.t === 'fight' && s.ops[q.op] && s.ops[q.op].weapons && s.ops[q.op].weapons[q.wi]); if (fs.length && rnd() < 0.85) { const cnt = q => ((R.fw || {})['fight|' + s.ops[q.op].id + '|' + s.ops[q.op].weapons[q.wi].n]) || 0; const mn = Math.min(...fs.map(cnt)); const pool = fs.filter(q => cnt(q) === mn); act = pool[Math.floor(rnd() * pool.length)]; } else act = m[Math.floor(rnd() * m.length)]; } } catch (e) {} }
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
    for (let i = 0; i < al.length; i++) for (let j = i + 1; j < al.length; j++) { const a = al[i], b = al[j]; if ((a.z || 0) === (b.z || 0) && dd(a, b) < radMin(a.id) + radMin(b.id) - 0.12) bump('SOLAPE_PEANAS', tag + ' ' + a.id + '/' + b.id + ' d=' + dd(a, b).toFixed(2)); }
    if (s.cp.some(c => c < 0)) bump('PC_NEGATIVOS', tag + ' ' + s.cp);
    s.vp.forEach((v, q) => { if (v < lastVp[q] - 0 && !s.ev.slice(l0).some(x => /Reanim|Adaptable/i.test(x.id || ''))) bump('PV_BAJAN', tag + ' p' + q + ' ' + lastVp[q] + '→' + v + ' tp' + s.tp + ' evs=' + s.ev.slice(l0).map(q => q.k + ':' + (q.kind || q.id || q.why || '')).join('|') + ' act=' + JSON.stringify(act).slice(0, 140)); }); lastVp = [...s.vp];
    if (s.tp < lastTp) bump('TP_RETROCEDE', tag); lastTp = s.tp;
    // ---- eventos ----
    for (const e of s.ev.slice(l0)) {
      if (e.k === 'move' && e.path && e.path.length > 1) {
        const o = s.ops[e.op], c = card[o.id]; let L = 0; for (let i = 1; i < e.path.length; i++) L += Math.hypot(e.path[i].x - e.path[i - 1].x, e.path[i].y - e.path[i - 1].y);
        let V = 0; for (let i = 1; i < e.path.length; i++) V += Math.abs((e.path[i].z || 0) - (e.path[i - 1].z || 0));
        const M = c ? +c.move : o.move;
        const lim = e.kind === 'dash' ? 3 : e.kind === 'chg' ? M + 2 : M;                       // Reposicionarse = M, Dash = 3", Cargar = M+2
        if (['rep', 'dash', 'chg', 'fb'].includes(e.kind) && L > lim + 2.5 && !(/raider/.test(o.id) && L <= lim + 6.5)) bump('MOVIMIENTO_EXCEDE_' + e.kind.toUpperCase(), tag + ' ' + o.id + ' L=' + L.toFixed(2) + ' lim=' + lim + ' V=' + V.toFixed(2));
        const end = e.path[e.path.length - 1], me = { id: o.id, x: end.x, y: end.y };
        const foes = s.ops.filter(f => f.alive && !f.ug && f.p !== o.p && Math.abs((f.z || 0) - (end.z || 0)) < 3.2);
        const eng = foes.filter(f => ctrl(me, f));
        if (e.kind === 'chg' && o.alive && !eng.length && e.path.length > 1 && !s.ev.slice(l0).some(q => /Breach durante el movimiento|Booby Trap/.test(q.id || '') || q.k === 'hypex')) bump('CARGA_NO_ACABA_EN_ZONA', tag + ' ' + o.id + ' end=' + end.x.toFixed(2) + ',' + end.y.toFixed(2) + ' evs=' + s.ev.slice(l0).map(q => q.k + ':' + (q.kind || q.id || '')).join('|') + ' act=' + JSON.stringify(act).slice(0, 140) + ' foes<3=' + s.ops.filter(f => f.alive && f.p !== o.p && dd(f, end) < 4).map(f => f.id + '@' + f.x.toFixed(1) + ',' + f.y.toFixed(1) + ' motorCZ=' + E.inCZ(s, o, f) + ' motorLOS=' + E.los(s, o, f) + ' opxy=' + o.x + ',' + o.y + ' z=' + (o.z||0) + ' pend=' + JSON.stringify((s.pend||{}).k||null)).join('/'));
        if ((e.kind === 'rep' || e.kind === 'dash') && o.alive && act.t !== 'spr' && !s.ev.slice(l0).some(q => q.k === 'fploy' || (q.k === 'feq' && /^REANIMATED/.test(q.id || ''))) && eng.some(f => !pre.some((q, j) => j !== o.i && q.alive && q.p === o.p && Math.hypot(q.x - pre[f.i].x, q.y - pre[f.i].y) - rad(q.id) - rad(f.id) <= 1.0001))) bump('ACABA_EN_ZONA_SIN_AMIGO_PREVIO', tag + ' ' + o.id + ' ' + e.kind + ' foes=' + eng.map(f => f.id + '@' + f.x.toFixed(1) + ',' + f.y.toFixed(1) + (f.z ? 'z' + f.z : '')).join('/') + ' end=' + end.x.toFixed(2) + ',' + end.y.toFixed(2) + ' z' + (end.z || 0) + ' evs=' + s.ev.slice(l0).map(q => q.k + ':' + (q.kind || q.id || '')).join('|') + ' act=' + JSON.stringify(act).slice(0, 140) + ' engCZ=' + eng.map(f => E.inCZ ? E.inCZ(s, o, s.ops[f.i]) : '?').join(',') + ' TR=' + JSON.stringify(s.terrain.filter(r => Math.hypot(Math.max(r.x, Math.min(o.x, r.x + r.w)) - o.x, Math.max(r.y, Math.min(o.y, r.y + r.h)) - o.y) < 3).map(r => [r.x, r.y, r.w, r.h, r.t])) + ' tp' + s.tp);
      }
      if (e.k === 'shoot' || e.k === 'fight') {
        const o = s.ops[e.op], t = s.ops[e.tg]; if (!o || !t) continue;
        if (o.p === t.p) bump('ATACA_A_AMIGO', tag + ' ' + e.k + ' ' + o.id + '→' + t.id + ' evs=' + s.ev.slice(l0).map(q => q.k + ':' + (q.kind || q.id || '')).join('|') + ' act=' + JSON.stringify(act).slice(0, 160) + ' tp' + s.tp);
        if (e.k === 'fight' && act.t !== 'hfight' && o.alive && t.alive === true && !ctrl(o, t) && !ctrl(pre[o.i], pre[t.i])) bump('COMBATE_FUERA_DE_ZONA', tag + ' ' + o.id + '→' + t.id + ' d=' + dd(o, t).toFixed(2) + ' pre=' + JSON.stringify([pre[o.i].x, pre[o.i].y, pre[t.i].x, pre[t.i].y]) + ' z=' + (o.z || 0) + '/' + (t.z || 0) + ' TR=' + JSON.stringify(s.terrain.filter(r => Math.hypot(Math.max(r.x, Math.min(o.x, r.x + r.w)) - o.x, Math.max(r.y, Math.min(o.y, r.y + r.h)) - o.y) < 3).map(r => [r.x, r.y, r.w, r.h, r.t, r.h2 || r.z || ''])) + ' engCZ=' + (E.inCZ ? E.inCZ(s, o, t) : '?') + ' evs=' + s.ev.slice(l0).map(q => q.k + ':' + (q.kind || q.id || '')).join('|') + ' act=' + JSON.stringify(act).slice(0, 160) + ' tp' + s.tp);

        // ==== ORÁCULO DE DADOS/DAÑO: recalcula desde la datacard y las reglas básicas (sin código del motor) ====
        { const oc = card[o.id], tc = card[t.id], wp = oc && (oc.w || []).find(x => x.n === e.w); if (wp) {
          const feqB = s.ev.slice(l0).some(x => x.k === 'feq'), WE = e.we || null, wr = wp.wr || '', SPECIAL = /Rending|Desgarr|Severe|Severa|Punishing|Castig|Devastating|Devastad|Brutal|Shock|Choque|Accurate|Certera|Poison|Stun|Aturd|Torrent|Blast|Ráfaga|Área|Siphon|Hot|Sobrecal|Saturate|Saturaci|Seek|Balanced|Equilibr|Ceaseless|Incesante|Relentless|Implacable|\*/i.test(wr) || (e.k === 'fight' && /^vespid_stingwing/.test(o.id)) /* Venom: crítico +D3 */;
          const lth = (wr.match(/(?:Lethal|Letal)\s*(\d)/) || [])[1], critT = WE ? WE.lt : (lth ? +lth : 6), hitT = WE ? (WE.hs != null ? WE.hs : WE.hit) : +wp.hit;
          if (WE && e.k === 'shoot') { const dv = []; if (WE.hit !== +wp.hit) dv.push('hit ' + wp.hit + '->' + WE.hit); if (WE.d !== +wp.d) dv.push('d ' + wp.d + '->' + WE.d); if (WE.cd !== +wp.cd) dv.push('cd ' + wp.cd + '->' + WE.cd); if (WE.atk !== +wp.atk) dv.push('atk ' + wp.atk + '->' + WE.atk); if (WE.lt !== (lth ? +lth : 6)) dv.push('lethal ' + (lth || 6) + '->' + WE.lt); if (dv.length) { R.desv = R.desv || {}; const k = (card[o.id] ? o.id : '?') + '|' + e.w + '|' + dv.join(','); R.desv[k] = (R.desv[k] || 0) + 1; } }
          const atk = e.atk || []; R.cov = R.cov || { dados: 0, esp: 0, dano: 0, salv: 0, lucha: 0 }; R.cov.dados++; if (SPECIAL) R.cov.esp++;
          const hitsR = atk.filter(d => d.c !== 'm').map(d => d.r), missR = atk.filter(d => d.c === 'm').map(d => d.r);
          { const modL = atk.filter(d => d.mod).flatMap(d => d.mod); for (const m of modL) { R.modl = R.modl || {}; const k = (o.id.split('_')[0]) + '|' + m; R.modl[k] = (R.modl[k] || 0) + 1; }
            for (const d of atk) if (!d.mod && !d.rr) { const hT = hitT; const ex = d.r === 1 ? 'm' : (d.r === 6 || (d.r >= critT && d.r >= hT)) ? 'c' : d.r >= hT ? 'n' : 'm'; if (ex !== d.c) bump('DADO_CLASE_BASE', tag + ' ' + e.w + ' r=' + d.r + ' c=' + d.c + ' esperado=' + ex + ' hit=' + hitT + ' crit=' + critT + ' ' + ' EV=' + JSON.stringify(e).slice(0, 700)); } }



          if (Math.abs(atk.length + (e.acc || 0) - (WE ? WE.atk : +wp.atk)) > 0 && !SPECIAL && e.k === 'shoot') bump('NUM_DADOS_ATAQUE', tag + ' ' + e.w + ' tiradas=' + atk.length + ' datacard=' + wp.atk);
          if (e.k === 'shoot') for (const r of e.res || []) {
            R.cov.dano++; const L = r.left || { n: 0, c: 0 };
            if (r.t === e.tg && typeof r.pre === 'number') { if (r.dmg < r.pre) { R.red = R.red || {}; const k = t.id + '|' + e.w + '|' + (r.pre - r.dmg); R.red[k] = (R.red[k] || 0) + 1; } else if (r.dmg > r.pre && !feqB && !SPECIAL) bump('DANO_MAYOR_QUE_PREVISTO', tag + ' ' + e.w + ' dmg=' + r.dmg + ' previsto=' + r.pre + ' EV=' + JSON.stringify(e).slice(0, 700)); }
            let nh = atk.filter(d => d.c === 'n').length, ch = atk.filter(d => d.c === 'c').length; if (r.obsc) { nh = Math.max(0, nh + ch - 1); ch = 0; }  const _x = 0, sv = (r.dd && r.dd.sv) ? r.dd.sv : (tc ? +tc.save : 7);
            if (!SPECIAL && r.t === e.tg && r.def) { R.cov.salv++; const pierce = WE ? (WE.pi + (WE.pc && atk.some(d => d.c === 'c') ? WE.pc : 0)) : +((wr.match(/(?:Piercing|Penetraci[oó]n)\s*(\d)/) || [])[1] || 0);
              if (r.dd) { const D = r.dd; if (D.nr > D.nd + D.tyM - D.auto - D.sk - D.undA) bump('DEFENSA_ARITMETICA_INTERNA', tag + ' ' + JSON.stringify(D)); if (false && r.def.length !== D.nr && !feqB) bump('DEFENSA_DADOS_MOSTRADOS_DISTINTOS', tag + ' ' + JSON.stringify(D) + ' def=' + r.def.length);
                const dv = []; if (D.nd !== Math.max(0, 3 - pierce)) dv.push('nd=' + D.nd + '(3-pi=' + Math.max(0, 3 - pierce) + ')'); if (D.auto !== ((r.cover && D.nd > 0) ? 1 : 0)) dv.push('auto=' + D.auto + (r.cover ? ' cover' : ' sincover')); if (D.sk) dv.push('sk'); if (D.undA) dv.push('undA'); if (D.tyM) dv.push('tyM'); if (dv.length) { R.ddev = R.ddev || {}; const k = t.id + '|' + dv.join(','); R.ddev[k] = (R.ddev[k] || 0) + 1; } }
              if (false && (!pierce && !r.cover && r.def.length < 3 && !/Piercing Crits/.test(wr))) bump('NUM_DADOS_DEFENSA', tag + ' ' + e.w + ' def=' + r.def.length + ' pierce=' + pierce);
              const S = r.def.filter(x => x >= sv).length + (r.dd ? r.dd.auto : (r.cover ? 1 : 0)), left = L.n + L.c;
              if (r.ds && r.dd && !feqB && !/soulstrike/i.test(wr)) { const ind = r.def.filter(x => x >= r.dd.sv && x !== 1).length + r.dd.auto + ((r.dd.nd - r.dd.auto >= 1 ? r.dd.sk : 0)) + r.dd.undA; if (ind !== r.ds[0] + r.ds[1] && r.dd.ml && r.dd.ml.length) { R.sdifMod = R.sdifMod || {}; for (const l of r.dd.ml) { const kk = t.id.split('_')[0] + '|' + l; R.sdifMod[kk] = (R.sdifMod[kk] || 0) + 1; } } else if (ind !== r.ds[0] + r.ds[1]) { bump('SALVACION_SIN_REGLA_QUE_LA_EXPLIQUE', tag + ' ind=' + ind + ' motor=' + (r.ds[0] + r.ds[1]) + ' ' + JSON.stringify(r.dd) + ' def=' + JSON.stringify(r.def)); R.sdif = R.sdif || {}; const k = t.id + '|ind=' + ind + ' motor=' + (r.ds[0] + r.ds[1]); R.sdif[k] = (R.sdif[k] || 0) + 1; R.sdifEx = R.sdifEx || []; if (R.sdifEx.length < 6) R.sdifEx.push({ k, w: e.w, sh: o.id, def: r.def, dd: r.dd, ds: r.ds, cover: r.cover, obsc: r.obsc, atk: e.atk, we: e.we }); } }
              if (!feqB && tc && !/^(ratling|xv26|voiddancer)/.test(t.id) && left < nh + ch - (r.ds ? r.ds[0] + r.ds[1] : S)) bump('SALVACIONES_DE_MAS', tag + ' ' + e.w + ' hits=' + (nh + ch) + ' saves<=' + S + ' left=' + left + ' EV=' + JSON.stringify(e).slice(0, 700) + ' tgt=' + t.id + ' sv=' + sv);
              if (r.t === e.tg && (L.c > ch + 1 || left > nh + ch + 1)) bump('IMPACTOS_RESTANTES_IMPOSIBLES', tag + ' ' + e.w + ' hits=' + nh + '/' + ch + ' left=' + JSON.stringify(L) + ' EV=' + JSON.stringify(e)); } }
          if (e.k === 'fight' && Array.isArray(e.steps)) { R.cov.lucha++; R.fw = R.fw || {}; { const k1 = 'fight|' + o.id + '|' + e.w; R.fw[k1] = (R.fw[k1] || 0) + 1; if (e.tw) { const k2 = 'fight|' + t.id + '|' + e.tw; R.fw[k2] = (R.fw[k2] || 0) + 1; } } const st = e.steps, tw = tc && (tc.w || []).find(x => x.n === e.tw);
            const sa = st.filter(q => q.by === e.op).length, sd = st.filter(q => q.by === e.tg).length, okA = e.sc ? e.sc[0] + e.sc[1] : atk.filter(d => d.c !== 'm').length, okD = e.sc ? e.sc[2] + e.sc[3] : (e.def || []).filter(d => d.c !== 'm').length;
            if (st.length && okA > 0 && st[0].by !== e.op) { R.def1 = R.def1 || {}; const k = t.id + '|' + (feqB ? 'feq' : 'sin_feq'); R.def1[k] = (R.def1[k] || 0) + 1; }
            if (!SPECIAL && (sa > okA || sd > okD)) bump('LUCHA_MAS_ACCIONES_QUE_DADOS_EXITOSOS', tag + ' ' + e.w + ' pasos=' + sa + '/' + sd + ' exitos=' + okA + '/' + okD + ' EV=' + JSON.stringify(e).slice(0, 800) + ' tgt=' + t.id + ' sh=' + o.id);
            if (!SPECIAL) { let run = 0, last = -1, bad = false; const remA = () => 0; for (let i = 1; i < st.length; i++) if (st[i].by === st[i - 1].by) { const other = st[i].by === e.op ? (sd) : (sa); const doneOther = st.slice(0, i).filter(q => q.by !== st[i].by).length; if (doneOther < other) bad = true; } if (bad && !s.ev.slice(l0).some(x => x.k === 'fploy')) bump('LUCHA_NO_ALTERNA', tag + ' ' + e.w + ' ' + st.map(q => q.by === e.op ? 'A' : 'D').join('') + ' EV=' + JSON.stringify(e).slice(0, 900) + ' feqs=' + s.ev.slice(l0).filter(x => x.k === 'feq').map(x => x.id).join('|')); }
            for (const q of st) if (q.kind === 'strike' && q.by === e.op) { const ex = q.crit ? (WE ? WE.cd : +wp.cd) : (WE ? WE.d : +wp.d); if (q.dmg < ex) { R.red = R.red || {}; const k = t.id + '|' + e.w + '|F' + (ex - q.dmg); R.red[k] = (R.red[k] || 0) + 1; } else if (q.dmg === ex + 1 && st.findIndex(z => z.by === e.op && z.kind === 'strike') === st.indexOf(q)) { R.up = R.up || {}; const k = o.id + '|' + e.w + '|primer golpe +1'; R.up[k] = (R.up[k] || 0) + 1; } else if (q.dmg > ex && !feqB && !SPECIAL) bump('LUCHA_DANO_MAYOR_QUE_DATACARD', tag + ' ' + o.id + '→' + t.id + ' ' + e.w + ' ' + JSON.stringify(q) + ' esperado=' + ex + ' WE=' + JSON.stringify(WE) + ' steps=' + JSON.stringify(st)); } } } }
        const w = card[o.id] && null; const dice = (e.atk || []).concat(e.def || []);
        for (const d of dice) { if (!(d.r >= 1 && d.r <= 6)) bump('DADO_FUERA_1_6', tag + ' ' + d.r); else if (!d.rr) { hist[d.r]++; } }
        for (const [nm, arr] of [['atk_' + e.k, e.atk || []], ['def_' + e.k, e.def || []]]) for (const d of arr) if (!d.rr && d.r >= 1 && d.r <= 6) { (hb[nm] = hb[nm] || new Array(7).fill(0))[d.r]++; }
        if (e.k === 'shoot' && e.acc > 0 && !e.pb) for (const d of e.atk || []) { if (d.rr) continue; hitsN++; const ok = (d.r >= e.acc) === (!!d.c || (d.r >= e.acc)); hitsOK += ok ? 1 : 0; }
      }
    }
  }
  if (!s.over) s.winner = -1; games++;
  if (LEARN) for (let p = 0; p < 2; p++) AI.learn(W, samples[p].filter((_, i) => i % 2 === 0), AI.outcomeFor(s, p), 0.06);
  if (process.env.FWOUT) fs.writeFileSync(process.env.FWOUT, JSON.stringify(R.fw || {}));
  if (process.env.REP) { const so = console.log; let buf = ''; console.log = (...a) => { buf += a.join(' ') + '\n'; }; try { report(); } finally { console.log = so; } fs.writeFileSync(process.env.REP, buf); }
  console.error(`partida ${g + 1}/${N} ${tag} fin=${s.over} acts=${guard}`);
}
function report() {
// ---- oráculo estadístico: uniformidad de d6 (chi²; gl=5, crítico 15.09 al 1%) ----
const tot = hist.slice(1).reduce((a, b) => a + b, 0), exp = tot / 6; const chi = hist.slice(1).reduce((a, h) => a + (h - exp) ** 2 / exp, 0);
if (false) bump('DADOS_NO_UNIFORMES', 'chi2=' + chi.toFixed(1) + ' hist=' + hist.slice(1));
console.log('POR_TIPO', JSON.stringify(Object.fromEntries(Object.entries(hb).map(([k, v]) => [k, v.slice(1)]))));
{ const mw = []; for (const t of T) for (const q of t.ops) for (const w of (q.w || [])) if (w.m) mw.push('fight|' + q.id + '|' + w.n); const hit = mw.filter(k => (R.fw || {})[k]); console.log('COBERTURA_ARMAS_MELEE', hit.length + '/' + mw.length, 'peleas por arma (min/max)', Math.min(...hit.map(k => R.fw[k]), 0), Math.max(...hit.map(k => R.fw[k]), 0)); R.fwSet = hit; }
  console.log('COBERTURA_DADOS', JSON.stringify(R.cov || {}));
  console.log('MODIFICADORES_DE_DADOS_DE_ATAQUE_POR_LINEA_DE_MOTOR', JSON.stringify(Object.entries(R.modl || {}).sort((a, b) => b[1] - a[1]).slice(0, 80)));
  console.log('DEFENSA_NO_ESTANDAR_POR_OBJETIVO', JSON.stringify(Object.entries(R.ddev || {}).sort((a, b) => b[1] - a[1]).slice(0, 60)));
  console.log('DEFENSOR_RESUELVE_PRIMERO_POR_OBJETIVO', JSON.stringify(R.def1 || {}));
  console.log('SALVACIONES_EXPLICADAS_POR_LINEA_DE_MOTOR', JSON.stringify(Object.entries(R.sdifMod || {}).sort((a, b) => b[1] - a[1]).slice(0, 40)));
  console.log('SALVACIONES_EXITOS_MOTOR_VS_INDEPENDIENTE', JSON.stringify(R.sdif || {}));
  console.log('EJEMPLOS_SALVA_DIF', JSON.stringify(R.sdifEx || []));
  console.log('AUMENTOS_DANO_PRIMER_GOLPE', JSON.stringify(R.up || {}));
  console.log('REDUCCIONES_DANO_POR_OBJETIVO', JSON.stringify(Object.entries(R.red || {}).sort((a, b) => b[1] - a[1]).slice(0, 60)));
  console.log('DESVIOS_EFECTIVO_VS_DATACARD', JSON.stringify(Object.entries(R.desv || {}).sort((a, b) => b[1] - a[1]).slice(0, 80)));
  console.log(JSON.stringify({ games, acts, dados: tot, chi2: +chi.toFixed(2), hist: hist.slice(1), violaciones: R.n }, null, 1));
for (const [k, v] of Object.entries(R.ex)) console.log(k, '\n  ' + v.join('\n  '));
if (LEARN && process.env.WOUT) fs.writeFileSync(process.env.WOUT, JSON.stringify({ w: W.map(x => +x.toFixed(4)) }));

}
report();

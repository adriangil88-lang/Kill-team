// Auditor focalizado: node tools_audit.mjs TEAM_A TEAM_B MAP N [seed0] [checks]
import * as E from './engine.js'; import * as AI from './ai.js'; import fs from 'fs';
const DB = JSON.parse(fs.readFileSync(new URL('./data.json', import.meta.url))); const T = DB.teams || DB;
const [A, B, MAP, N, S0] = [process.argv[2], process.argv[3], +process.argv[4], +process.argv[5] || 3, +process.argv[6] || 1];
const ta = T.find(t => t.id === A), tb = T.find(t => t.id === B);
const out = {}; const flag = (c, m) => { (out[c] = out[c] || []).push(m); };
const len = (from, path) => { let L = 0, p = from; for (const q of path) { L += Math.hypot(q.x - p.x, q.y - p.y); p = q; } return L; };
for (let k = 0; k < N; k++) {
  const seed = S0 + k, tn = A + ' v ' + B + ' map' + MAP + ' #' + seed;
  const s = E.newGame({ ...(process.env.EXTRA ? JSON.parse(process.env.EXTRA) : {}), seed, map: MAP, teams: [{ id: ta.id, ops: ta.ops.slice(0, 8).map(o => o.id) }, { id: tb.id, ops: tb.ops.slice(0, 8).map(o => o.id) }] }, T);
  let n = 0;
  while (!s.over && n++ < 2500) {
    const act = AI.chooseAction(s, 'easy', AI.DEFAULT_W, 0.1); const l0 = s.ev.length; const pre = s.ops.map(q => ({ x: q.x, y: q.y, z: q.z || 0, alive: q.alive && !q.ug, p: q.p, br: E.bR(q) }));
    try { E.apply(s, act); } catch (e) { flag('EXC', tn + ' ' + e.message); break; }
    for (const e of s.ev.slice(l0)) {
      if (e.k === 'move') { const o = s.ops[e.op];
        const engFoes = s.ops.filter(f => f.alive && f.p !== o.p && !f.ug && Math.hypot(f.x - o.x, f.y - o.y) - E.bR(f) - E.bR(o) <= 1.01); const friendIn = f => pre.some((q, j) => j !== o.i && q.alive && q.p === o.p && Math.hypot(q.x - pre[f.i].x, q.y - pre[f.i].y) - q.br - pre[f.i].br <= 1.01); /* regla: se puede entrar en la zona de control de un enemigo si un amigo ya estaba en ella */
        if ((e.kind === 'rep' || e.kind === 'dash') && o.alive && !o.ug && E.engaged(s, o) && !(o.did && o.did.chg) && engFoes.some(f => !friendIn(f))) flag('TRABADO', tn + ' ' + o.id + ' ' + e.kind + ' foes=' + s.ops.filter(f => f.alive && f.p !== o.p && !f.ug && Math.hypot(f.x - o.x, f.y - o.y) - E.bR(f) - E.bR(o) <= 1.01).map(f => f.id + '@' + f.x.toFixed(1) + ',' + f.y.toFixed(1)).join('/') + ' me@' + o.x.toFixed(2) + ',' + o.y.toFixed(2) + ' z' + (o.z||0) + ' evs=' + s.ev.slice(l0).map(q => q.k + ':' + (q.kind || q.id || '')).join('|') + ' act=' + JSON.stringify(act).slice(0, 120) + ' from ' + JSON.stringify(e.from) + ' to ' + JSON.stringify(e.path.slice(-1)));
        let z0 = e.from.z || 0; for (const q of e.path) { if (Math.abs((q.z || 0) - z0) > 3.01) flag('SALTO_Z', tn + ' ' + o.id + ' ' + e.kind + ' ' + z0 + '->' + q.z); z0 = q.z || 0; }
      } }
    const al = s.ops.filter(o => o.alive && !o.ug);
    for (let i = 0; i < al.length; i++) for (let j = i + 1; j < al.length; j++) if ((al[i].z || 0) === (al[j].z || 0) && Math.hypot(al[i].x - al[j].x, al[i].y - al[j].y) < E.bRp(al[i], al[j]) - 0.06) flag('SOLAPE', tn + ' ' + al[i].id + '/' + al[j].id + ' d=' + Math.hypot(al[i].x - al[j].x, al[i].y - al[j].y).toFixed(2) + ' tp' + s.tp + ' ' + act.t);
  }
}
for (const [k, v] of Object.entries(out)) console.log(k, v.length, '\n  ' + [...new Set(v)].slice(0, 4).join('\n  '));
console.log('done', JSON.stringify(Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v.length]))));

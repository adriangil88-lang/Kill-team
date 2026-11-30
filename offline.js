/* offline.js — descarga y comprobación del modo sin conexión, con aviso visible.
   Configuración (antes de cargar este archivo):
     window.OFFLINE_CFG = { key:'tow', data:'tow-data', list: async()=>[urls relativas a la página], note:'texto opcional' }
   - Espera a que el service worker esté activo, descarga lo que falte en la caché `data` y COMPRUEBA que está guardado.
   - Primera vez (o tras instalar la app): tarjeta verde «Instalación completa» que se queda hasta pulsar «Entendido».
   - Siguientes veces: aviso breve; si faltan archivos, aviso naranja con reintento. */
(function () {
  var C = window.OFFLINE_CFG || {};
  if (!C.list || !('caches' in window) || !navigator.serviceWorker) return;
  var KEY = 'offline:' + (C.key || 'app'), DATA = C.data || 'app-data', el, running = false, retryT, hideT;
  var sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  var mb = function (b) { return (b / 1048576).toFixed(b < 10485760 ? 1 : 0) + ' MB'; };
  function ls(k, v) { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { } return null; }

  function box() {
    if (el) return el;
    el = document.createElement('div'); el.id = 'offlineBanner'; el.setAttribute('role', 'status');
    el.style.cssText = 'position:fixed;left:50%;bottom:14px;transform:translateX(-50%);z-index:2147483000;width:max-content;max-width:min(94vw,520px);box-sizing:border-box;font:14px/1.4 system-ui,Segoe UI,sans-serif;color:#fff;border-radius:12px;padding:10px 14px;box-shadow:0 6px 24px #000a;display:none';
    (document.body || document.documentElement).appendChild(el); return el;
  }
  function show(kind, html, btnText, btnFn, autoHideMs) {
    var b = box(); clearTimeout(hideT);
    var st = { prog: ['#1c2a3f', '1px solid #3c8dff'], ok: ['#12331f', '2px solid #38c172'], warn: ['#3a2a10', '2px solid #f0a020'] }[kind];
    b.style.background = st[0]; b.style.border = st[1]; b.style.display = 'block';
    b.innerHTML = html;
    if (btnText) {
      var x = document.createElement('button'); x.textContent = btnText;
      x.style.cssText = 'display:block;margin:8px 0 0 auto;padding:6px 16px;border:0;border-radius:8px;background:#fff;color:#111;font:600 14px system-ui;cursor:pointer';
      x.onclick = function () { btnFn && btnFn(); }; b.appendChild(x);
    }
    if (autoHideMs) hideT = setTimeout(hide, autoHideMs);
  }
  function hide() { if (el) el.style.display = 'none'; }
  function bar(p) { return '<div style="height:6px;background:#ffffff33;border-radius:3px;margin-top:6px;overflow:hidden"><div style="height:100%;width:' + Math.round(p * 100) + '%;background:#3c8dff"></div></div>'; }

  async function have(u) { try { return !!(await caches.match(u)); } catch (e) { return false; } }
  async function missing(list) { var m = []; for (var i = 0; i < list.length; i++) if (!(await have(list[i]))) m.push(list[i]); return m; }
  async function fetchOne(u) {
    for (var t = 0; t < 3; t++) {
      try {
        var r = await fetch(u, { cache: 'reload' });
        if (r.ok) { var n = (await r.clone().blob()).size; var c = await caches.open(DATA); await c.put(u, r); return n; }
      } catch (e) { }
      await sleep(600 * (t + 1));
    }
    return -1;
  }

  async function finish(total, bytes, stamp) {
    var prev = ls(KEY + ':ok'); ls(KEY + ':ok', stamp);
    if (!prev || prev !== stamp) {
      var upd = !!prev;
      show('ok', '<b>✔ ' + (upd ? 'Actualización descargada' : 'Instalación completa') + '</b><br>Los ' + total + ' archivos del juego' + (bytes ? ' (' + mb(bytes) + ')' : '') +
        ' ya están guardados en este equipo. Puedes cerrar la app y jugar <b>sin conexión</b>.' + (C.note ? '<br><span style="opacity:.85">' + C.note + '</span>' : ''), 'Entendido', hide);
    } else {
      show('ok', '✔ Listo para jugar sin conexión', null, null, 4000);
    }
  }
  function warn(n) {
    show('warn', '<b>⚠ Faltan ' + (n > 0 ? n + ' archivos' : 'archivos') + ' para jugar sin conexión.</b><br>Conéctate a internet y deja la app abierta: se descargarán solos.', 'Reintentar', function () { run(); });
  }

  async function run() {
    if (running) return; running = true; clearTimeout(retryT);
    try {
      try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch (e) { }
      var reg; for (var i = 0; i < 12 && !(reg = await navigator.serviceWorker.getRegistration()); i++) await sleep(500);
      if (!reg) return; // sin service worker (p. ej. archivo abierto en local): no hay modo sin conexión que verificar
      if (!reg.active && !ls(KEY + ':ok')) show('prog', '<b>⬇ Instalando para jugar sin conexión…</b><br><span style="opacity:.8">No cierres la app hasta que aparezca «Instalación completa».</span>');
      await Promise.race([navigator.serviceWorker.ready, sleep(60000)]);
      reg = await navigator.serviceWorker.getRegistration();
      if (!reg || !reg.active) { hide(); return; }
      var list = await C.list(), total = list.length, stamp = total + ':' + list[0] + ':' + list[total - 1];
      var miss = await missing(list);
      if (!miss.length) { await finish(total, 0, stamp); return; }
      if (navigator.onLine === false) { warn(miss.length); return; }
      var done = total - miss.length, bytes = 0, q = miss.slice(), first = !ls(KEY + ':ok');
      var paint = function () { show('prog', '<b>⬇ ' + (first ? 'Instalando' : 'Actualizando') + ' para jugar sin conexión…</b> ' + done + '/' + total + (bytes ? ' · ' + mb(bytes) : '') + '<br><span style="opacity:.8">No cierres la app hasta que aparezca «Instalación completa».</span>' + bar(done / total)); };
      paint();
      var w = async function () { while (q.length) { var n = await fetchOne(q.shift()); if (n >= 0) { done++; bytes += n; } paint(); } };
      await Promise.all([w(), w(), w(), w()]);
      var still = await missing(list);
      if (!still.length) await finish(total, bytes, stamp); else { warn(still.length); retryT = setTimeout(run, 20000); }
    } catch (e) { warn(-1); retryT = setTimeout(run, 30000); }
    finally { running = false; }
  }

  window.OFFLINE = { run: run };
  window.addEventListener('online', function () { setTimeout(run, 800); });
  window.addEventListener('appinstalled', function () { ls(KEY + ':ok', null); setTimeout(run, 500); });
  var had = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', function () {
    if (had) show('prog', '<b>Nueva versión instalada.</b> Recarga para usarla.', 'Recargar', function () { location.reload(); });
    had = true;
  });
  function start() { setTimeout(run, 800); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();

/* Conexión con AndesChess (andeschess.cl): misma cuenta de Google (Supabase),
   partidas de AndesChess como fuente de cursos y respaldo del progreso en la nube.
   Desde la mudanza a andeschess.cl la sesión ya no se comparte: aquí se entra con Google aparte. */
const JQ = (() => {
  // Mismos valores que jaque/js/config.js (la "publishable key" es pública por diseño).
  const SB_URL = 'https://lxblxsjipcfsuzufhcqd.supabase.co';
  const SB_KEY = 'sb_publishable__bgOmJudBULNSSMh06Lu0w_KgDxSRGh';
  const JAQUE_URL = 'https://andeschess.cl/';
  const BUCKET = 'chess-learning';

  const isLocal = ['localhost', '127.0.0.1'].includes(location.hostname);
  const qs = new URLSearchParams(location.search);
  const TEST = isLocal && qs.get('sb') ? { url: qs.get('sb'), jwt: qs.get('jwt') } : null;

  let client = null, user = null, initP = null;
  const esc = (x) => String(x ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const S = { dirty: false, busy: false };

  function enabled() { return !!((TEST || (SB_URL && SB_KEY)) && window.supabase); }

  function init() {
    if (!enabled()) return Promise.resolve(false);
    if (initP) return initP;
    initP = (async () => {
      if (TEST) {
        client = window.supabase.createClient(TEST.url, 'test-anon-key', { accessToken: async () => TEST.jwt });
        try { user = { id: JSON.parse(atob(TEST.jwt.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).sub }; } catch (e) { user = null; }
      } else {
        client = window.supabase.createClient(SB_URL, SB_KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' } });
        const { data } = await client.auth.getSession();
        user = data.session ? data.session.user : null;
        client.auth.onAuthStateChange((_e, s) => { user = s ? s.user : null; });
      }
      return !!user;
    })();
    return initP;
  }

  async function rpc(name, args) {
    const { data, error } = await client.rpc(name, args || {});
    if (error) throw new Error(error.message);
    return data;
  }

  async function signIn() {
    await init();
    const redirectTo = location.origin + location.pathname + '?a=jaque';
    const { error } = await client.auth.signInWithOAuth({ provider: 'google', options: { redirectTo } });
    if (error) throw error;
  }
  async function signOut() { if (client && !TEST) await client.auth.signOut(); user = null; }

  // '10+0' (minutos) → '600+0' (segundos, como en los PGN); correspondencia → '1/…' (diaria)
  function tcSec(tc) {
    if (!tc || tc === 'none') return '1800+0';
    if (tc.startsWith('corr-')) return '1/' + (+tc.slice(5) * 86400);
    const [m, i] = tc.split('+').map(Number);
    return (m * 60) + '+' + (i || 0);
  }
  function movetext(sans) {
    let s = '';
    sans.forEach((m, i) => { if (i % 2 === 0) s += (i / 2 + 1) + '. '; s += m + ' '; });
    return s.trim();
  }

  // Partidas de AndesChess en el formato de importación de Chess Learning.
  async function fetchGames(months, classes, includeBot, log) {
    if (!(await init())) throw new Error('Entra con tu cuenta de AndesChess para traer esas partidas.');
    log && log('Descargando tus partidas de AndesChess…');
    const rows = await rpc('my_games', { p_limit: 500 });
    const since = Date.now() - months * 30.44 * 864e5;
    const ids = [...new Set(rows.flatMap((r) => [r.white, r.black]).filter((x) => x && x !== user.id))];
    const prof = {};
    if (ids.length) for (const p of await rpc('get_profiles', { p_ids: ids })) prof[p.id] = p;
    const raw = [];
    for (const r of rows) {
      if (!r.sans || r.sans.length < 2 || !r.result) continue;
      if (r.mode === 'bot' && !includeBot) continue;
      const d = Date.parse(r.created_at);
      if (d < since) continue;
      const tc = tcSec(r.tc);
      const t = typeof tclass === 'function' ? tclass(tc) : 'rapid';
      if (classes && !classes.includes(t)) continue;
      const c = r.white === user.id ? 'w' : 'b';
      const score = r.result === '1/2-1/2' ? 0.5 : ((r.result === '1-0') === (c === 'w') ? 1 : 0);
      const oppId = c === 'w' ? r.black : r.white;
      const opp = r.mode === 'bot' ? 'Bot nivel ' + r.level : (prof[oppId] ? prof[oppId].username : 'Rival');
      raw.push({ c, r: score, pgn: movetext(r.sans), o: r.opening_name || '', t, d, u: 'jaque:' + r.id, opp, src: 'jq', tc: typeof tcParse === 'function' ? tcParse(tc) : null });
    }
    log && log(`AndesChess: ${raw.length} partidas.`);
    return raw;
  }

  // Línea para practicar contra el bot de AndesChess
  function practiceUrl(sans, color, name) {
    const u = new URL(JAQUE_URL, location.href);
    u.searchParams.set('practica', sans.slice(0, 16).join(','));
    u.searchParams.set('color', color);
    if (name) u.searchParams.set('nombre', name);
    return u.toString();
  }

  // Abrir el curso de una apertura (enlace desde el análisis de AndesChess)
  function train(o, col) {
    const ml = window.__ml || {};
    if (!ml.D) { toast('Primero importa tus partidas: con ellas armo tus cursos.'); setView('import'); return; }
    const f = family(o);
    const all = ml.C || [];
    const c = all.find((x) => x.color === col && x.title === f) || all.find((x) => x.color === col && family(x.title) === f) || all.find((x) => x.title === f);
    if (c) { viewCourse(c); return; }
    setView('home');
    toast(`Aún no tienes un curso de ${esName(f)}: los cursos se arman con tus aperturas más débiles.`);
  }

  // ---------------- respaldo en la nube (Supabase Storage)
  const path = () => user.id + '/respaldo.json';
  const on = () => { try { return JSON.parse(STORE.getItem('ml.jqon') || 'false'); } catch (e) { return false; } };
  async function push(force) {
    if (!user || S.busy || (!force && (!S.dirty || !on()))) return false;
    S.busy = true; const was = S.dirty; S.dirty = false;
    try {
      const body = new Blob([cloudJSON()], { type: 'application/json' });
      const { error } = await client.storage.from(BUCKET).upload(path(), body, { upsert: true, contentType: 'application/json' });
      if (error) throw error;
      STORE.setItem('ml.jqat', JSON.stringify(new Date().toISOString()));
      stat();
      return true;
    } catch (e) { S.dirty = S.dirty || was; stat('No pude respaldar (sin conexión). Reintento luego.'); if (force) throw e; return false; }
    finally { S.busy = false; }
  }
  async function pull() {
    const { data, error } = await client.storage.from(BUCKET).download(path());
    if (error) { if (/not.?found|404|Object not found/i.test(error.message || '') || error.statusCode === '404') return null; throw error; }
    const j = JSON.parse(await data.text());
    if (j.app !== 'Chess Learning' || !j.data) throw new Error('fmt');
    return j;
  }
  function apply(j) { for (const [k, v] of Object.entries(j.data)) if (k.startsWith('ml.') && !['ml.gh', 'ml.ghat'].includes(k)) STORE.setItem(k, v); }
  const fmt = (iso) => new Date(iso).toLocaleString('es-CL', { dateStyle: 'medium', timeStyle: 'short' }).replace(/\.$/, '');
  function stat(err) {
    const e = document.getElementById('jqst'); if (!e) return;
    if (err) { e.textContent = err; return; }
    let last = null; try { last = JSON.parse(STORE.getItem('ml.jqat') || 'null'); } catch (x) {}
    e.textContent = !user ? 'Sin sesión.' : !on() ? 'En pausa.' : last ? 'Activo. Último respaldo: ' + fmt(last) + '.' : 'Activo. Aún sin respaldos.';
  }

  function section() {
    if (!enabled()) return '';
    return `<section class="card cloud"><h2 style="margin-top:0">Tu cuenta de AndesChess</h2>
      <p class="sub">Con la misma cuenta de Google que usas en AndesChess: tu progreso se respalda solo en la nube y puedes sumar tus partidas de AndesChess a los cursos.</p>
      <div id="jqbox"><p class="mut">Conectando…</p></div></section>`;
  }
  async function bind(onChange) {
    const box = document.getElementById('jqbox'); if (!box) return;
    await init();
    if (!user) {
      box.innerHTML = '<div class="row"><button class="btn" id="jqin">Entrar con Google</button></div>';
      document.getElementById('jqin').onclick = () => signIn().catch((e) => toast('No se pudo iniciar sesión: ' + e.message));
      return;
    }
    let inc = false; try { inc = JSON.parse(STORE.getItem('ml.jqbot') || 'false'); } catch (e) {}
    box.innerHTML = `<p class="sub">Conectado como <b>${esc(user.email || 'tu cuenta')}</b>.</p>
      <div class="row"><button class="btn" id="jqon">${on() ? 'Respaldar ahora' : 'Activar respaldo automático'}</button><button class="btn ghost" id="jqpull">Restaurar desde la nube</button><button class="btn ghost" id="jqout">Salir</button></div>
      <p class="log" id="jqst"></p>
      <label class="chk1"><input type="checkbox" id="jqbot" ${inc ? 'checked' : ''}> Al importar partidas de AndesChess, incluir las jugadas contra el computador</label>`;
    stat();
    const st = (x) => stat(x);
    document.getElementById('jqbot').onchange = (e) => STORE.setItem('ml.jqbot', JSON.stringify(e.target.checked));
    document.getElementById('jqout').onclick = async () => { await signOut(); onChange && onChange(); };
    document.getElementById('jqon').onclick = async () => {
      if (on()) { st('Respaldando…'); try { await push(true); toast('Respaldado en la nube.'); } catch (e) {} return; }
      st('Buscando respaldos en tu cuenta…');
      try {
        const j = await pull();
        const empty = !STORE.getItem('ml.data');
        if (j && empty) { apply(j); STORE.setItem('ml.jqon', 'true'); st('Respaldo del ' + fmt(j.at) + ' restaurado. Recargando…'); setTimeout(() => location.reload(), 700); return; }
        if (j && !confirm('Ya hay un respaldo del ' + fmt(j.at) + ' en tu cuenta. ¿Reemplazarlo con lo de este dispositivo? (Cancelar = no tocar nada; usa «Restaurar» para traerlo)')) { st('Sin cambios.'); return; }
        STORE.setItem('ml.jqon', 'true');
        await push(true); toast('Respaldo automático activado.'); bind(onChange);
      } catch (e) { st('No pude conectarme con la nube. Prueba de nuevo.'); }
    };
    document.getElementById('jqpull').onclick = async () => {
      st('Descargando respaldo…');
      try { const j = await pull(); if (!j) { st('No hay respaldos en tu cuenta todavía.'); return; } apply(j); STORE.setItem('ml.jqon', 'true'); st('Restaurado. Recargando…'); setTimeout(() => location.reload(), 700); }
      catch (e) { st('No pude descargar el respaldo.'); }
    };
  }

  // engancha el respaldo automático cuando la app terminó de cargar
  const iv = setInterval(() => {
    if (!(window.STORE && STORE.ready && typeof cloudJSON === 'function')) return;
    clearInterval(iv);
    const prev = STORE.onset;
    STORE.onset = (k) => { if (prev) prev(k); if (typeof k === 'string' && k.startsWith('ml.') && !['ml.jqat', 'ml.gh', 'ml.ghat'].includes(k)) S.dirty = true; };
    init().then((ok) => { if (ok) setInterval(() => push(), 60000); });
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') push(); });
  }, 300);

  return { enabled, init, signIn, signOut, fetchGames, practiceUrl, train, section, bind, get user() { return user; } };
})();
window.JQ = JQ;

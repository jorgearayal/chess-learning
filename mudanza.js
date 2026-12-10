// Puente de mudanza: la app de ajedrez (antes en jorgearayal.github.io/jaque) se mudó a andeschess.cl.
// Esta página vive en el mismo origen antiguo, así que puede leer lo que la app guardó en este navegador.
// Solo envía esos datos a https://andeschess.cl, dentro del fragmento de la URL (#), que nunca llega a un servidor.
(async () => {
  const DEST = 'https://andeschess.cl/';
  const msg = (t) => { document.getElementById('msg').textContent = t; };
  try {
    const data = {};
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('jaque.')) data[k] = localStorage.getItem(k);
    }
    if (!Object.keys(data).length) { location.replace(DEST + '#mudanza=vacia'); return; }
    let json = JSON.stringify({ v: 1, at: Date.now(), data });
    const pack = async (s) => {
      const stream = new Blob([s]).stream().pipeThrough(new CompressionStream('gzip'));
      const buf = new Uint8Array(await new Response(stream).arrayBuffer());
      let bin = ''; for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
      return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    };
    let out = await pack(json);
    if (out.length > 1500000) {
      // demasiado grande para una dirección: se quitan los análisis guardados (se pueden recalcular)
      const st = JSON.parse(data['jaque.v1'] || 'null');
      if (st && Array.isArray(st.games)) st.games.forEach((g) => { delete g.analysis; });
      if (st) data['jaque.v1'] = JSON.stringify(st);
      const ex = JSON.parse(data['jaque.ext'] || 'null');
      if (ex && Array.isArray(ex.games)) ex.games.forEach((g) => { delete g.analysis; });
      if (ex) data['jaque.ext'] = JSON.stringify(ex);
      json = JSON.stringify({ v: 1, at: Date.now(), data });
      out = await pack(json);
    }
    if (out.length > 1500000) { msg('Tus datos son demasiado grandes para llevarlos automáticamente.'); return; }
    location.replace(DEST + '#mudanza=' + out);
  } catch (e) {
    msg('No se pudieron preparar tus datos en este navegador. Abre andeschess.cl para seguir jugando.');
  }
})();

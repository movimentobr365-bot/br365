// Contador de visitas do Radar (as somas por dia não guardam dado da pessoa; o registro de acessos guarda IP e cidade aproximada, como diz o aviso de privacidade).
// visitas = vezes que o site foi aberto (volta depois de 30 min conta de novo); pessoas = aparelhos diferentes no dia.
(() => {
  if (location.hostname !== 'www.movimentobr365.com.br' || navigator.webdriver) return;
  if (/bot|crawl|spider|slurp|preview|facebookexternalhit|lighthouse|headless/i.test(navigator.userAgent)) return;
  const contar = async () => {
    try {
      const dia = new Intl.DateTimeFormat('en-CA', {timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit'}).format(new Date());
      const ultima = Number(localStorage.getItem('radar-visita-em') || 0);
      const novaPessoa = localStorage.getItem('radar-visita-dia') !== dia;
      if (!novaPessoa && Date.now() - ultima < 30 * 60 * 1000) return;
      const celular = /Android|iPhone|iPod|Mobile/i.test(navigator.userAgent);
      const base = 'projects/radar-br-365/databases/(default)/documents';
      const soma = (campo, n) => ({fieldPath: campo, increment: {integerValue: String(n)}});
      const r = await fetch('https://firestore.googleapis.com/v1/' + base + ':commit?key=AIzaSyDIBf6TH4OZPGaOQqVhfOxu--u41QAy7Wc', {
        method: 'POST', headers: {'Content-Type': 'application/json'}, keepalive: true,
        body: JSON.stringify({writes: [{
          update: {name: base + '/siteVisits/' + dia, fields: {}}, updateMask: {fieldPaths: []},
          updateTransforms: [soma('visitas', 1), soma('pessoas', novaPessoa ? 1 : 0), soma('celular', novaPessoa && celular ? 1 : 0),
            {fieldPath: 'atualizado', setToServerValue: 'REQUEST_TIME'}]
        }]})
      });
      if (r.ok) { localStorage.setItem('radar-visita-dia', dia); localStorage.setItem('radar-visita-em', String(Date.now())); }
    } catch (e) { /* sem internet ou bloqueado: não conta */ }
  };
  if (document.visibilityState === 'visible') setTimeout(contar, 1500);
  else document.addEventListener('visibilitychange', function f() { if (!document.hidden) { document.removeEventListener('visibilitychange', f); contar(); } });

  /* ---------- acesso: hora de entrada, tempo de permanência, aparelho, origem, cidade aproximada e IP ---------- */
  const base = 'projects/radar-br-365/databases/(default)/documents';
  const URLC = 'https://firestore.googleapis.com/v1/' + base + ':commit?key=AIzaSyDIBf6TH4OZPGaOQqVhfOxu--u41QAy7Wc';
  const sorteio = n => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => 'abcdefghijklmnopqrstuvwxyz0123456789'[b % 36]).join('');
  const enviar = writes => fetch(URLC, {method: 'POST', headers: {'Content-Type': 'application/json'}, keepalive: true, body: JSON.stringify({writes})}).then(r => r.ok).catch(() => false);
  const texto = s => ({stringValue: s}), agora = c => ({fieldPath: c, setToServerValue: 'REQUEST_TIME'});
  const id = sorteio(20), nome = base + '/siteSessions/' + id;
  let aberto = false, soma = 0, desde = 0, ultimo = -1;
  const origem = () => {
    let h = '';
    try { h = document.referrer ? new URL(document.referrer).hostname.replace(/^www\.|^m\.|^l\.|^lm\./, '') : ''; } catch (e) {}
    const ua = navigator.userAgent;
    // links marcados: www.movimentobr365.com.br/?de=instagram
    const marca = (new URLSearchParams(location.search).get('de') || '').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 20);
    const nomes = {instagram: 'Instagram', facebook: 'Facebook', whatsapp: 'WhatsApp', tiktok: 'TikTok', youtube: 'YouTube', x: 'X (Twitter)', telegram: 'Telegram', qrcode: 'QR Code', zapcoro: 'ZapCoró'};
    if (marca) return nomes[marca] || ('Link: ' + marca);
    if (matchMedia('(display-mode: standalone)').matches || navigator.standalone) return 'Aplicativo';
    if (/instagram/.test(h) || /Instagram/.test(ua)) return 'Instagram';
    if (/facebook|fb\.com/.test(h) || /FBAN|FBAV/.test(ua)) return 'Facebook';
    if (/whatsapp|wa\.me/.test(h)) return 'WhatsApp';
    if (/tiktok/.test(h) || /musical_ly|TikTok|Bytedance/i.test(ua)) return 'TikTok';
    if (/youtube|youtu\.be/.test(h)) return 'YouTube';
    if (/twitter|(^|\.)x\.com|t\.co$/.test(h)) return 'X (Twitter)';
    if (/telegram|t\.me/.test(h)) return 'Telegram';
    if (/zapcoro/.test(h)) return 'ZapCoró';
    if (/google|bing|duckduckgo|yahoo/.test(h)) return 'Busca';
    if (!h || /movimentobr365/.test(h)) return 'Direto';
    return h.slice(0, 40);
  };
  const tempo = () => Math.round((soma + (desde ? Date.now() - desde : 0)) / 1000);
  const salvar = () => {
    if (!aberto) return;
    const s = tempo();
    if (s <= ultimo) return;
    ultimo = s;
    enviar([{update: {name: nome, fields: {segundos: {integerValue: String(s)}}}, updateMask: {fieldPaths: ['segundos']}, updateTransforms: [agora('fim')], currentDocument: {exists: true}}]);
  };
  // Cidade aproximada e IP pela conexão (serviço geojs.io). Se demorar ou falhar, o acesso é gravado sem isso.
  const local = async () => {
    try {
      const g = sessionStorage.getItem('radar-local');
      if (g) return JSON.parse(g);
      const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 2500);
      const j = await (await fetch('https://get.geojs.io/v1/ip/geo.json', {signal: ctl.signal, referrerPolicy: 'no-referrer', credentials: 'omit'})).json();
      clearTimeout(t);
      const l = {cidade: String(j.city || '').slice(0, 60), uf: String(j.region || '').slice(0, 60), ip: /^[0-9a-fA-F:.]{3,45}$/.test(j.ip || '') ? j.ip : ''};
      sessionStorage.setItem('radar-local', JSON.stringify(l));
      return l;
    } catch (e) { return {cidade: '', uf: '', ip: ''}; }
  };
  const comecar = async () => {
    let v = '', retorno = false;
    try { v = localStorage.getItem('radar-visitante') || ''; retorno = /^[a-z0-9]{12}$/.test(v); if (!retorno) { v = sorteio(12); localStorage.setItem('radar-visitante', v); } } catch (e) { v = sorteio(12); }
    const ua = navigator.userAgent;
    const tablet = /iPad|Tablet/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua)) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const aparelho = tablet ? 'Tablet' : /Android|iPhone|iPod|Mobile/i.test(ua) ? 'Celular' : 'Computador';
    desde = document.hidden ? 0 : Date.now();
    const onde = await local();
    aberto = await enviar([{update: {name: nome, fields: {visitante: texto(v), retorno: {booleanValue: retorno}, aparelho: texto(aparelho), origem: texto(origem()), pagina: texto(/^\/app/.test(location.pathname) ? 'Instalar app' : 'Radar'), segundos: {integerValue: '0'}, cidade: texto(onde.cidade), uf: texto(onde.uf), ip: texto(onde.ip)}}, updateTransforms: [agora('inicio'), agora('fim')]}]);
    [20, 60, 180, 420, 900, 1800].forEach(s => setTimeout(salvar, s * 1000));
  };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { if (desde) { soma += Date.now() - desde; desde = 0; } salvar(); } else if (!desde) desde = Date.now();
  });
  addEventListener('pagehide', salvar);
  if (document.hidden) document.addEventListener('visibilitychange', function f() { if (!document.hidden) { document.removeEventListener('visibilitychange', f); comecar(); } });
  else setTimeout(comecar, 1500);
})();

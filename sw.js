// Intercepta o toque antes do Firebase para abrir a tela de leitura do Radar.
// Todo aviso abre dentro do Radar: acidente abre o cartão do mapa; os outros, um cartão de aviso.
self.addEventListener('notificationclick', (event) => {
  event.stopImmediatePropagation();
  event.notification.close();
  // Quando o próprio Firebase mostrou o aviso, os dados vêm dentro de FCM_MSG.
  const bruto = event.notification.data || {};
  const d = (bruto.FCM_MSG && (bruto.FCM_MSG.data || bruto.FCM_MSG.notification)) || bruto;
  const id = String(d.accidentId || d.id || '');
  const aviso = {
    id: /^(prf|imp|epr)-/.test(id) ? id : '',
    title: d.title || event.notification.title || '',
    body: d.body || event.notification.body || '',
    url: d.url || '',
    teste: /^SIMULACAO-/.test(id),
    extrato: d.extrato === true || d.extrato === 'true',
    em: Date.now()
  };
  const alvo = new URL(self.location.origin + '/');
  if (aviso.id) { alvo.searchParams.set('acidente', aviso.id); alvo.hash = 'resumo-acidente'; } else { alvo.searchParams.set('aviso', '1'); alvo.hash = 'painel'; }

  event.waitUntil((async () => {
    // Recado guardado: o iPhone às vezes só acorda o aplicativo, sem abrir o endereço pedido.
    try {
      const c = await caches.open('br365-aviso');
      await c.put('/aviso-pendente', new Response(JSON.stringify(aviso), { headers: { 'Content-Type': 'application/json' } }));
    } catch (_) {}
    const janelas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const aberta = janelas.find(j => {
      try { const u = new URL(j.url); return u.origin === self.location.origin && /^\/(index\.html)?$/.test(u.pathname); } catch (_) { return false; }
    });
    if (!aberta) return self.clients.openWindow ? self.clients.openWindow(alvo.toString()) : undefined;
    try { await aberta.focus(); } catch (_) { return self.clients.openWindow ? self.clients.openWindow(alvo.toString()) : undefined; }
    // Sem recarregar a página: se a mensagem se perder, o recado guardado abre o cartão.
    aberta.postMessage({ tipo: 'abrir-aviso', aviso });
  })());
});

// Deixa o texto do aviso fácil de ler na tela do celular: uma informação por linha e o km no título.
function arrumarAviso(d, title, body) {
  let partes = String(body || '').split(' | ').map(x => x.trim()).filter(x => x && !/^Toque para/i.test(x));
  if (/^(prf|imp|epr)-/.test(String(d.id || ''))) {
    const m = /^📍\s*(.*?)\s*·\s*km\s*([\d.,]+)$/.exec(partes[0] || '');
    if (m) { title = '🚨 Acidente na BR-365 · km ' + m[2]; partes[0] = '📍 ' + m[1]; }
    const vit = partes.findIndex(x => x.startsWith('🚑')); // vítimas logo no começo
    if (vit > 1) partes.splice(1, 0, partes.splice(vit, 1)[0]);
  }
  return { title, body: partes.join('\n') };
}

// Um único caminho para mostrar avisos: o Radar lê o push antes do Firebase e mostra UMA vez,
// sempre com etiqueta. Antes, o Firebase e o Radar podiam mostrar o mesmo aviso, um cada.
self.addEventListener('push', (event) => {
  let carga = {};
  try { carga = event.data ? event.data.json() : {}; } catch (_) { return; } // não é do Radar: deixa seguir
  const d = carga.data || {}, n = carga.notification || {};
  const title = d.title || n.title;
  if (!title) return;
  event.stopImmediatePropagation();
  const textos = arrumarAviso(d, title, d.body || n.body || '');
  const body = textos.body;
  event.waitUntil(self.registration.showNotification(textos.title, {
    body,
    lang: 'pt-BR',
    timestamp: Date.now(),
    icon: 'icones/radar-192.png',
    badge: 'icones/radar-badge-96.png',
    tag: /^radar-br365-boas-vindas/.test(d.tag || '') ? 'radar-br365-boas-vindas' : d.tag || ('radar-br365-' + (d.id || carga.fcmMessageId || title)),
    renotify: false,
    data: { title: textos.title, body, accidentId: d.id || '', url: d.url || '' }
  }));
});

// Firebase Cloud Messaging: notificações push em segundo plano.
// Sem suporte a push (ou sem rede), o app continua funcionando sem os avisos.
try {
importScripts('https://www.gstatic.com/firebasejs/13.4.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/13.4.0/firebase-messaging-compat.js');

firebase.initializeApp({
  apiKey: "AIzaSyDIBf6TH4OZPGaOQqVhfOxu--u41QAy7Wc",
  authDomain: "radar-br-365.firebaseapp.com",
  projectId: "radar-br-365",
  storageBucket: "radar-br-365.firebasestorage.app",
  messagingSenderId: "779247236992",
  appId: "1:779247236992:web:cb745ebc4e14c075b8b365"
});

const messaging = firebase.messaging();

messaging.onBackgroundMessage((payload) => {
  // Quando o FCM recebe o bloco `notification`, o próprio navegador já exibe
  // a notificação em segundo plano. Não chamar showNotification novamente,
  // pois isso fazia cada push aparecer duas vezes.
  if (payload.notification) {
    console.log('[Radar BR-365] Notificação exibida automaticamente pelo FCM; evitando duplicidade.');
    return;
  }

  const data = payload.data || {};
  const title = data.title || '🚨 Novo acidente na BR-365';
  const body = data.body || 'Um novo acidente foi registrado na BR-365.';
  const options = {
    body,
    icon: 'icones/radar-192.png',
    badge: 'icones/radar-badge-96.png',
    tag: data.tag || ('radar-br365-' + (data.id || Date.now())),
    renotify: false,
    data: {
      title,
      body,
      accidentId: data.id || '',
      url: data.url || ''
    }
  };
  return self.registration.showNotification(title, options);
});
} catch (erro) { console.warn('[Radar BR-365] Avisos push indisponíveis neste navegador:', erro); }



// App do Movimento BR-365: guarda a página no celular para abrir mesmo sem internet.
// Página e dados: busca primeiro na internet (para ter o mais novo) e, sem rede, usa o guardado.
// Fotos, ícones e mapa: usa o guardado e atualiza por trás.
const CACHE = 'br365-v67';
const BASE = ['./', 'index.html', 'dados.js', 'manifest.webmanifest', 'push.js', 'recarregar.js', 'icones/radar-192.png', 'icones/radar-512.png', 'icones/radar-badge-96.png', 'icones/kpi-acidentes.webp', 'icones/kpi-vitimas.webp', 'icones/kpi-feridos.webp', 'icones/kpi-calendario.webp', 'icones/kpi-acidentes-3d.webp', 'icones/kpi-mortes-3d.webp', 'icones/kpi-feridos-3d.webp', 'icones/kpi-calendario-3d.webp', 'fotos/perfil.jpg', 'fotos/marcao_povo.jpg'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(BASE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE && k !== 'br365-aviso').map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.hostname.includes('overpass')) return; // desenho da estrada: só com internet
  if (url.hostname.endsWith('googleapis.com')) return; // cadastro e contador: direto na internet
  if (url.pathname.endsWith('pesquisa.json')) return; // hora da última pesquisa: sempre da internet
  const pagina = req.mode === 'navigate' || /\/(index\.html)?$/.test(url.pathname) || url.pathname.endsWith('dados.js') || url.pathname.endsWith('push.js') || url.pathname.endsWith('visitas.js') || url.pathname.endsWith('recarregar.js');
  if (pagina) {
    // 'no-cache': sempre confere com o servidor; sem isso o celular podia abrir a página de até 10 minutos atrás
    const nova = new Request(req.url, { cache: 'no-cache', credentials: 'same-origin' });
    e.respondWith(fetch(nova).then(r => {
      const copia = r.clone();
      caches.open(CACHE).then(c => c.put(url.pathname.endsWith('dados.js') ? 'dados.js' : req, copia));
      return r;
    }).catch(() => caches.match(url.pathname.endsWith('dados.js') ? 'dados.js' : req).then(r => r || caches.match('index.html'))));
    return;
  }
  e.respondWith(caches.match(req).then(guardado => {
    const rede = fetch(req).then(r => {
      if (r.ok || r.type === 'opaque') { const copia = r.clone(); caches.open(CACHE).then(c => c.put(req, copia)); }
      return r;
    }).catch(() => guardado);
    return guardado || rede;
  }));
});

// Intercepta o toque antes do Firebase para abrir a tela de leitura do Radar.
self.addEventListener('notificationclick', (event) => {
  event.stopImmediatePropagation();
  event.notification.close();
  // Quando o próprio Firebase mostra o aviso, os dados vêm dentro de FCM_MSG.
  const bruto = event.notification.data || {};
  const fcm = bruto.FCM_MSG && bruto.FCM_MSG.data;
  const idAviso = String(fcm ? (fcm.id || '') : (bruto.accidentId || ''));
  const info = {
    accidentId: /^(prf|imp|epr)-/.test(idAviso) ? idAviso : '', // só acidente abre o cartão de acidente
    url: fcm ? fcm.url : bruto.url
  };
  const targetUrl = new URL(self.location.origin + '/');
  if (info.accidentId) {
    // Abre diretamente o cartão completo, igual ao clique no marcador do mapa.
    targetUrl.searchParams.set('acidente', String(info.accidentId));
    targetUrl.hash = 'resumo-acidente';
  } else {
    if (info.url) {
      try {
        const external = new URL(String(info.url));
        if (external.protocol === 'https:' && (external.hostname === 'wa.me' || external.hostname === 'www.movimentobr365.com.br')) {
          targetUrl.href = external.href;
        } else {
          targetUrl.hash = 'painel';
        }
      } catch (_) { targetUrl.hash = 'painel'; }
    } else {
      targetUrl.hash = 'painel';
    }
  }
  const target = targetUrl.toString();

  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const existing = windows.find(client => {
      try { return new URL(client.url).origin === self.location.origin; }
      catch (_) { return false; }
    });

    if (existing && typeof existing.navigate === 'function') {
      await existing.navigate(target);
      await existing.focus();
      return;
    }

    if (self.clients.openWindow) await self.clients.openWindow(target);
  })());
});

// Um único caminho para mostrar avisos: o Radar lê o push antes do Firebase e mostra UMA vez,
// sempre com etiqueta. Antes, o Firebase e o Radar podiam mostrar o mesmo aviso, um cada.
self.addEventListener('push', (event) => {
  let carga = {};
  try { carga = event.data ? event.data.json() : {}; } catch (_) { return; } // não é do Radar: deixa seguir
  const d = carga.data || {}, n = carga.notification || {};
  const title = d.title || n.title;
  if (!title) return;
  event.stopImmediatePropagation();
  const body = d.body || n.body || '';
  event.waitUntil(self.registration.showNotification(title, {
    body,
    icon: 'icones/icone-192.png',
    badge: 'icones/icone-192.png',
    tag: /^radar-br365-boas-vindas/.test(d.tag || '') ? 'radar-br365-boas-vindas' : d.tag || ('radar-br365-' + (d.id || carga.fcmMessageId || title)),
    renotify: false,
    data: { title, body, accidentId: d.id || '', url: d.url || '' }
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
    icon: 'icones/icone-192.png',
    badge: 'icones/icone-192.png',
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
const CACHE = 'br365-v54';
const BASE = ['./', 'index.html', 'dados.js', 'manifest.webmanifest', 'push.js', 'icones/icone-192.png', 'icones/icone-512.png', 'icones/kpi-acidentes.webp', 'icones/kpi-vitimas.webp', 'icones/kpi-feridos.webp', 'icones/kpi-calendario.webp', 'icones/kpi-acidentes-3d.webp', 'icones/kpi-mortes-3d.webp', 'icones/kpi-feridos-3d.webp', 'icones/kpi-calendario-3d.webp', 'fotos/perfil.jpg', 'fotos/marcao_povo.jpg'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(BASE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.hostname.includes('overpass')) return; // desenho da estrada: só com internet
  if (url.pathname.endsWith('pesquisa.json')) return; // hora da última pesquisa: sempre da internet
  const pagina = req.mode === 'navigate' || /\/(index\.html)?$/.test(url.pathname) || url.pathname.endsWith('dados.js') || url.pathname.endsWith('push.js');
  if (pagina) {
    e.respondWith(fetch(req).then(r => {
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

// Arquivo independente do resto do site: arrastar para baixo atualiza, e a página se recupera sozinha se travar.
(function () {
  'use strict';
  var standalone = false;
  try { standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true; } catch (e) {}
  var atualizando = false;

  function atualizar() {
    if (atualizando) return;
    atualizando = true;
    var feito = false;
    var ir = function () { if (feito) return; feito = true; location.reload(); };
    setTimeout(ir, 2500); // não espera para sempre
    try {
      navigator.serviceWorker.getRegistration().then(function (r) { return r ? r.update() : null; }).then(ir, ir);
    } catch (e) { ir(); }
  }
  window.atualizarRadar = atualizar;

  /* ---------- arrastar para baixo (no aplicativo instalado) ---------- */
  if (standalone && 'ontouchstart' in window) {
    var estilo = document.createElement('style');
    estilo.textContent = 'html,body{overscroll-behavior-y:contain}' +
      '#puxar{position:fixed;left:50%;top:env(safe-area-inset-top);z-index:15000;width:46px;height:46px;margin-left:-23px;border-radius:50%;background:#ffd400;box-shadow:0 5px 18px rgba(0,0,0,.35);display:grid;place-items:center;transform:translateY(-70px);pointer-events:none}' +
      '#puxar svg{width:25px;height:25px;fill:none;stroke:#171717;stroke-width:2.6;stroke-linecap:round;stroke-linejoin:round}' +
      '#puxar.gira svg{animation:puxar-gira .8s linear infinite}@keyframes puxar-gira{to{transform:rotate(360deg)}}';
    document.head.appendChild(estilo);
    var bola = document.createElement('div');
    bola.id = 'puxar';
    bola.setAttribute('aria-hidden', 'true');
    bola.innerHTML = '<svg viewBox="0 0 24 24"><path d="M20 12a8 8 0 1 1-2.5-5.8M20 3v5h-5"/></svg>';
    var por = function () { if (document.body && !bola.parentNode) document.body.appendChild(bola); };
    if (document.body) por(); else document.addEventListener('DOMContentLoaded', por);
    var y0 = 0, x0 = 0, puxando = false, dist = 0, LIMITE = 95;
    var topo = function () { return (window.scrollY || document.documentElement.scrollTop || 0) <= 0; };
    document.addEventListener('touchstart', function (e) {
      puxando = false; dist = 0;
      if (atualizando || e.touches.length !== 1 || !topo()) return;
      if (document.body.classList.contains('resumo-acidente-aberto') || document.body.classList.contains('mapa-modal')) return;
      var alvo = e.target;
      if (alvo && alvo.closest && alvo.closest('#mapa,input,select,textarea,.menu-extra,.abas')) return;
      y0 = e.touches[0].clientY; x0 = e.touches[0].clientX; puxando = true;
    }, {passive: true});
    document.addEventListener('touchmove', function (e) {
      if (!puxando) return;
      var dy = e.touches[0].clientY - y0, dx = Math.abs(e.touches[0].clientX - x0);
      if (dy < 0 || dx > dy || !topo()) { puxando = false; dist = 0; bola.style.transition = 'transform .2s'; bola.style.transform = 'translateY(-70px)'; return; }
      dist = dy;
      var d = Math.min(dy * .6, 92);
      bola.style.transition = 'none';
      bola.style.transform = 'translateY(' + (d - 46) + 'px) rotate(' + dy * 2 + 'deg)';
      bola.style.opacity = dy > LIMITE ? '1' : '.65';
    }, {passive: true});
    var soltar = function () {
      if (!puxando) return;
      puxando = false;
      bola.style.transition = 'transform .2s';
      if (dist > LIMITE) { bola.style.opacity = '1'; bola.style.transform = 'translateY(26px)'; bola.className = 'gira'; atualizar(); }
      else bola.style.transform = 'translateY(-70px)';
      dist = 0;
    };
    document.addEventListener('touchend', soltar, {passive: true});
    document.addEventListener('touchcancel', function () { puxando = false; dist = 0; bola.style.transform = 'translateY(-70px)'; }, {passive: true});
  }

  /* ---------- vigia: se a página não carregar os dados, atualiza uma vez; se não resolver, mostra um botão ---------- */
  function carregou() {
    var k = document.getElementById('kpiAcidentes7');
    return !k || /\d/.test(k.textContent || '');
  }
  function vigia() {
    if (carregou() || document.hidden) return;
    var vez = 0;
    try { vez = Number(sessionStorage.getItem('radar-vigia') || 0); sessionStorage.setItem('radar-vigia', String(vez + 1)); } catch (e) { vez = 9; }
    if (vez === 0 && navigator.onLine) { atualizar(); return; }
    if (document.getElementById('vigiaAviso')) return;
    var b = document.createElement('button');
    b.id = 'vigiaAviso'; b.type = 'button';
    b.textContent = navigator.onLine ? '🔄 Não carregou. Toque para atualizar' : '📶 Sem internet. Toque para tentar de novo';
    b.style.cssText = 'position:fixed;left:16px;right:16px;bottom:calc(18px + env(safe-area-inset-bottom));z-index:15000;min-height:56px;border:0;border-radius:15px;background:#ffd400;color:#171717;font:900 17px system-ui,sans-serif;box-shadow:0 8px 26px rgba(0,0,0,.4)';
    b.onclick = function () { b.textContent = 'Atualizando…'; atualizar(); };
    document.body.appendChild(b);
  }
  window.addEventListener('load', function () {
    setTimeout(vigia, 9000);
    setTimeout(function () { if (carregou()) try { sessionStorage.removeItem('radar-vigia'); } catch (e) {} }, 9500);
  });

  /* ---------- voltou ao aplicativo depois de muito tempo: traz os dados novos ---------- */
  var saiu = 0;
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) { saiu = Date.now(); return; }
    var ocupado = document.body.classList.contains('resumo-acidente-aberto') || document.querySelector('.alertas-cadastro-detalhes[open]');
    if (standalone && saiu && Date.now() - saiu > 30 * 60 * 1000 && navigator.onLine && !ocupado) {
      // se há um aviso tocado esperando, não recarrega
      try { caches.open('br365-aviso').then(function (c) { return c.match('/aviso-pendente'); }).then(function (r) { if (!r) atualizar(); }, function () {}); } catch (e) {}
    }
  });
})();

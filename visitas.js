// Contador de visitas do Radar: conta sem guardar nome, telefone, IP ou qualquer dado da pessoa.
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
})();

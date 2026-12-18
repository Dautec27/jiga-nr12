// Só no site publicado (scripts/publicar_site.py põe este arquivo antes de tudo nas três páginas).
// As telas chamam o backend pelo próprio endereço (/api/..., /ws/...). Aqui essas chamadas são
// desviadas para o computador da jiga, pelo túnel cujo endereço e senha vieram no link
// (#b=<host>&k=<senha>). Ficam só nesta aba (sessionStorage) e saem da barra de endereço.
'use strict';
(() => {
  const CHAVE = 'jiga.remoto';
  const HOST = /^[a-z0-9-]+\.trycloudflare\.com$/;
  const SENHA = /^[A-Za-z0-9_-]{43}$/;

  function deLink(texto) {
    const i = texto.indexOf('#');
    const p = new URLSearchParams(i >= 0 ? texto.slice(i + 1) : '');
    const r = { host: p.get('b') ?? '', senha: p.get('k') ?? '' };
    return HOST.test(r.host) && SENHA.test(r.senha) ? r : null;
  }

  const novo = deLink(location.hash);
  if (novo) {
    sessionStorage.setItem(CHAVE, JSON.stringify(novo));
    history.replaceState(null, '', location.pathname + location.search);
  }
  let alvo = null;
  try {
    alvo = JSON.parse(sessionStorage.getItem(CHAVE));
  } catch {
    /* nada salvo */
  }

  window.jigaRemoto = {
    ligado: !!alvo,
    /** Usa um link colado; false se não for um link da jiga. */
    usar(texto) {
      const r = deLink(texto);
      if (!r) return false;
      sessionStorage.setItem(CHAVE, JSON.stringify(r));
      location.reload();
      return true;
    },
  };

  const doBackend = (u, caminhos) => u.host === location.host && caminhos.test(u.pathname);

  const buscar = window.fetch.bind(window);
  window.fetch = (pedido, op = {}) => {
    if (typeof pedido !== 'string') return buscar(pedido, op);
    const u = new URL(pedido, location.href);
    if (!doBackend(u, /^\/(api\/|saude$)/)) return buscar(pedido, op);
    if (!alvo) return Promise.reject(new TypeError('sem ligação com o computador da jiga'));
    const headers = new Headers(op.headers);
    headers.set('Authorization', `Bearer ${alvo.senha}`);
    return buscar(`https://${alvo.host}${u.pathname}${u.search}`, { ...op, headers });
  };

  const Original = window.WebSocket;
  window.WebSocket = class extends Original {
    constructor(endereco, protocolos) {
      const u = new URL(endereco, location.href);
      if (!doBackend(u, /^\/(jiga|ws\/(ui|visao))$/)) super(endereco, protocolos ?? []);
      // sem link: endereço que falha na hora, e a tela segue como se o backend estivesse fora
      else if (!alvo) super('wss://localhost:1');
      else super(`wss://${alvo.host}${u.pathname}`, ['jiga', alvo.senha]);
    }
  };
})();

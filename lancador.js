// Menu inicial do executável: escolhe entre só a assistente, só a jiga ou as duas juntas.
// O modo fica no endereço (#assistente, #jiga, #ambos); sem modo, mostra o menu.
// No modo "ambos", a disposição das janelas (lado a lado, empilhadas ou flutuante) muda pela
// barra do alto, pela divisória e pela alça da janela flutuante, e fica salva nos ajustes.
'use strict';

const MODOS = ['assistente', 'jiga', 'ambos'];
const ENDERECOS = { assistente: 'assistente/', jiga: 'simulador/' };
/** No site publicado (site/remoto.js), as telas falam com o computador da jiga por um túnel. */
const REMOTO = window.jigaRemoto ?? null;
const JANELAS_PADRAO = { disposicao: 'lado', inverter: false, divisao: 0.38, canto: 'inf_esq', flutuante: 0.28 };
const LIMITES = { divisao: [0.15, 0.85], flutuante: [0.12, 0.6] };
const CANTOS = ['inf_esq', 'inf_dir', 'sup_dir', 'sup_esq'];

const $ = (id) => document.getElementById(id);
const menu = $('menu');
const telas = $('telas');
const barra = $('barra');
const lembrar = $('lembrar');
const caixa = $('caixa-assistente');
const frAssistente = $('fr-assistente');
let ajustes = null;
let janelas = { ...JANELAS_PADRAO };

const limitar = (v, [lo, hi]) => Math.min(hi, Math.max(lo, v));

async function lerAjustes() {
  try {
    const r = await fetch('/api/ajustes');
    if (r.ok) ajustes = await r.json();
  } catch {
    /* backend ainda subindo */
  }
  janelas = { ...JANELAS_PADRAO, ...(ajustes?.janelas ?? {}) };
  seguirOrientacao();
}

/** De fora, quem manda na disposição é o formato do aparelho, até a pessoa escolher outra na barra. */
let escolheuDisposicao = false;
function seguirOrientacao() {
  if (!REMOTO || escolheuDisposicao) return;
  // não pelo tamanho da janela: o teclado aberto deixaria um celular em pé "deitado"
  const emPe = screen.orientation ? screen.orientation.type.startsWith('portrait') : innerHeight > innerWidth;
  const largo = innerWidth >= 900;
  janelas.disposicao = emPe && !largo ? 'empilhado' : 'lado';
}
for (const [alvo, ev] of [[screen.orientation, 'change'], [window, 'resize']]) {
  alvo?.addEventListener(ev, () => {
    seguirOrientacao();
    if (!telas.hidden) aplicarJanelas();
  });
}

async function gravar(parcial) {
  if (REMOTO) return; // a disposição daqui não muda a tela do computador da jiga
  try {
    const r = await fetch('/api/ajustes', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(parcial),
    });
    if (r.ok) ajustes = await r.json();
  } catch {
    /* sem backend: vale só até fechar */
  }
}

let timerGravar;
function gravarJanelas() {
  clearTimeout(timerGravar);
  timerGravar = setTimeout(() => gravar({ janelas }), 400);
}

// --- disposição ------------------------------------------------------------------

/** De que lado da Íris a jiga está, para ela apontar para lá; null usa o ajuste salvo. */
function ladoDaJiga() {
  if (telas.dataset.modo !== 'ambos') return null;
  if (janelas.disposicao === 'lado') return janelas.inverter ? 'esq' : 'dir';
  if (janelas.disposicao === 'flutuante') return janelas.canto.endsWith('esq') ? 'dir' : 'esq';
  return null;
}

function avisarAssistente() {
  frAssistente.contentWindow?.postMessage({ t: 'lado', lado: ladoDaJiga() }, location.origin);
}

function aplicarJanelas() {
  telas.dataset.disp = janelas.disposicao;
  telas.dataset.inverter = String(janelas.inverter);
  telas.dataset.canto = janelas.canto;
  telas.style.setProperty('--divisao', String(janelas.divisao));
  telas.style.setProperty('--flutuante', String(janelas.flutuante));
  for (const b of barra.querySelectorAll('[data-disp]')) {
    b.setAttribute('aria-pressed', String(b.dataset.disp === janelas.disposicao));
  }
  const divisor = $('divisor');
  divisor.setAttribute('aria-orientation', janelas.disposicao === 'empilhado' ? 'horizontal' : 'vertical');
  divisor.setAttribute('aria-valuenow', String(Math.round(janelas.divisao * 100)));
  avisarAssistente();
}

function mudarJanelas(parcial) {
  janelas = { ...janelas, ...parcial };
  aplicarJanelas();
  gravarJanelas();
}

for (const b of barra.querySelectorAll('[data-disp]')) {
  b.addEventListener('click', () => {
    escolheuDisposicao = true;
    mudarJanelas({ disposicao: b.dataset.disp });
  });
}
$('trocar').addEventListener('click', () => {
  if (janelas.disposicao === 'flutuante') {
    // gira a janela pelos cantos, no sentido horário
    mudarJanelas({ canto: CANTOS[(CANTOS.indexOf(janelas.canto) + 1) % CANTOS.length] });
  } else mudarJanelas({ inverter: !janelas.inverter });
});

/** Arrasto com captura do ponteiro; os iframes ficam sem eventos enquanto isso. */
function arrastar(el, aoMover, aoSoltar) {
  el.addEventListener('pointerdown', (ev) => {
    if (ev.button !== 0) return;
    ev.preventDefault();
    el.setPointerCapture(ev.pointerId);
    document.body.classList.add('arrastando');
    const inicio = { x: ev.clientX, y: ev.clientY };
    const mover = (e) => aoMover(e, inicio);
    let solto = false;
    const soltar = (e) => {
      if (solto) return;
      solto = true;
      el.removeEventListener('pointermove', mover);
      el.removeEventListener('pointerup', soltar);
      el.removeEventListener('pointercancel', soltar);
      el.removeEventListener('lostpointercapture', soltar);
      window.removeEventListener('blur', soltar);
      if (el.hasPointerCapture?.(ev.pointerId)) el.releasePointerCapture(ev.pointerId);
      document.body.classList.remove('arrastando');
      aoSoltar?.(e);
    };
    el.addEventListener('pointermove', mover);
    el.addEventListener('pointerup', soltar);
    el.addEventListener('pointercancel', soltar);
    // a captura pode se perder sem pointerup (soltar o botão sobre outra janela, Alt+Tab):
    // sem isto o lançador ficava "arrastando", com os iframes sem receber o mouse
    el.addEventListener('lostpointercapture', soltar);
    window.addEventListener('blur', soltar);
  });
}

// divisória entre as telas (lado a lado ou empilhadas)
const divisor = $('divisor');
arrastar(
  divisor,
  (e) => {
    const r = telas.getBoundingClientRect();
    const f = janelas.disposicao === 'empilhado' ? (e.clientY - r.top) / r.height : (e.clientX - r.left) / r.width;
    janelas.divisao = limitar(janelas.inverter ? 1 - f : f, LIMITES.divisao);
    aplicarJanelas();
  },
  gravarJanelas,
);
divisor.addEventListener('dblclick', () => mudarJanelas({ divisao: JANELAS_PADRAO.divisao }));
divisor.addEventListener('keydown', (ev) => {
  const passo = { ArrowLeft: -0.02, ArrowUp: -0.02, ArrowRight: 0.02, ArrowDown: 0.02 }[ev.key];
  if (!passo) return;
  ev.preventDefault();
  mudarJanelas({ divisao: limitar(janelas.divisao + (janelas.inverter ? -passo : passo), LIMITES.divisao) });
});

// janela flutuante: a alça move e solta no canto mais próximo; o canto de tamanho redimensiona
const alca = caixa.querySelector('.alca');
let deslocamento = null;
arrastar(
  alca,
  (e) => {
    const r = telas.getBoundingClientRect();
    const c = caixa.getBoundingClientRect();
    deslocamento ??= { x: e.clientX - c.left, y: e.clientY - c.top };
    caixa.style.left = `${limitar(e.clientX - r.left - deslocamento.x, [0, r.width - c.width])}px`;
    caixa.style.top = `${limitar(e.clientY - r.top - deslocamento.y, [0, r.height - c.height])}px`;
    caixa.style.right = caixa.style.bottom = 'auto';
  },
  () => {
    const r = telas.getBoundingClientRect();
    const c = caixa.getBoundingClientRect();
    const meioX = c.left + c.width / 2 - r.left;
    const meioY = c.top + c.height / 2 - r.top;
    caixa.removeAttribute('style');
    deslocamento = null;
    mudarJanelas({ canto: `${meioY > r.height / 2 ? 'inf' : 'sup'}_${meioX > r.width / 2 ? 'dir' : 'esq'}` });
  },
);
arrastar(
  caixa.querySelector('.redim'),
  (e) => {
    const r = telas.getBoundingClientRect();
    // a largura conta a partir da borda da tela onde a janela está presa
    const largura = janelas.canto.endsWith('esq') ? e.clientX - r.left - 16 : r.right - 16 - e.clientX;
    janelas.flutuante = limitar(largura / r.width, LIMITES.flutuante);
    aplicarJanelas();
  },
  gravarJanelas,
);

// a assistente avisa quando já escuta; então recebe o lado da jiga
window.addEventListener('message', (ev) => {
  if (ev.origin !== location.origin) return;
  if (ev.data?.t === 'pronta' && ev.source === frAssistente.contentWindow) avisarAssistente();
  // ajustes salvos pelo painel da assistente (F2) também mudam a disposição
  if (ev.data?.t === 'ajustes' && ev.data.ajustes?.janelas) {
    ajustes = ev.data.ajustes;
    janelas = { ...JANELAS_PADRAO, ...ajustes.janelas };
    aplicarJanelas();
  }
});

// --- modos -----------------------------------------------------------------------

/** Carrega o iframe só na primeira vez: trocar de modo não recarrega as telas. */
function carregar(frame, endereco) {
  if (!frame.src) frame.src = endereco;
}

function mostrar() {
  const modo = location.hash.slice(1);
  const valido = MODOS.includes(modo);
  menu.hidden = valido;
  telas.hidden = !valido;
  $('borda').hidden = !valido;
  barra.hidden = true;
  barra.dataset.modo = modo;
  for (const b of barra.querySelectorAll('[data-ir]')) b.setAttribute('aria-current', String(b.dataset.ir === modo));
  if (!valido) {
    telas.dataset.modo = '';
    marcarLembrada();
    if (!toque) menu.querySelector('.opcao')?.focus();
    document.title = 'Jiga NR-12';
    return;
  }
  telas.dataset.modo = modo;
  aplicarJanelas();
  if (modo !== 'jiga') carregar(frAssistente, ENDERECOS.assistente);
  if (modo !== 'assistente') carregar($('fr-jiga'), ENDERECOS.jiga);
  // o teclado vai para a assistente (espaço acorda, digitar abre o campo de texto)
  (modo === 'jiga' ? $('fr-jiga') : frAssistente).focus();
  document.title = { assistente: 'Íris · Jiga NR-12', jiga: 'Simulador · Jiga NR-12', ambos: 'Íris e jiga · Jiga NR-12' }[modo];
}

function marcarLembrada() {
  const salvo = ajustes?.inicio?.modo ?? '';
  lembrar.checked = salvo !== '';
  for (const b of menu.querySelectorAll('.opcao')) b.classList.toggle('lembrada', b.dataset.modo === salvo);
}

async function escolher(modo) {
  if (lembrar.checked || ajustes?.inicio?.modo) await gravar({ inicio: { modo: lembrar.checked ? modo : '' } });
  location.hash = modo;
}

for (const b of menu.querySelectorAll('.opcao')) b.addEventListener('click', () => escolher(b.dataset.modo));
lembrar.addEventListener('change', () => {
  if (!lembrar.checked) gravar({ inicio: { modo: '' } }).then(marcarLembrada);
});
window.addEventListener('keydown', (ev) => {
  if (menu.hidden || dialogo.open || leitor.open || ev.target.tagName === 'INPUT') return;
  const i = ['1', '2', '3'].indexOf(ev.key);
  if (i >= 0) escolher(MODOS[i]);
});

// barra do alto: aparece com o mouse na borda de cima e some ao sair dela
let timerBarra;
$('borda').addEventListener('pointerenter', (ev) => {
  if (telas.hidden) return;
  barra.hidden = false;
  // no toque não existe "sair de cima": some sozinha
  clearTimeout(timerBarra);
  if (ev.pointerType === 'touch') timerBarra = setTimeout(() => (barra.hidden = true), 6000);
});
barra.addEventListener('pointerleave', (ev) => {
  if (ev.pointerType !== 'touch' && !document.body.classList.contains('arrastando')) barra.hidden = true;
});
for (const b of barra.querySelectorAll('[data-ir]')) {
  b.addEventListener('click', () => {
    location.hash = b.dataset.ir;
  });
}
$('tela-cheia').addEventListener('click', () => {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen().catch(() => {});
});

if (!document.fullscreenEnabled) $('tela-cheia').hidden = true; // iPhone

// no celular a tela apagaria no meio da conversa
const toque = matchMedia('(pointer: coarse)').matches;
let vigilia = null;
async function manterAcesa() {
  if (!toque || !navigator.wakeLock) return;
  const querer = !telas.hidden && document.visibilityState === 'visible';
  try {
    if (querer && (!vigilia || vigilia.released)) vigilia = await navigator.wakeLock.request('screen');
    else if (!querer) await vigilia?.release();
  } catch {
    /* bateria fraca ou sem permissão: segue sem */
  }
}
document.addEventListener('visibilitychange', manterAcesa);
window.addEventListener('hashchange', () => {
  mostrar();
  manterAcesa();
});

// estado no rodapé do menu
async function atualizarEstado() {
  const def = (id, estado, rotulo) => {
    $(id).dataset.estado = estado;
    if (rotulo) $(id).querySelector('.rotulo').textContent = rotulo;
  };
  try {
    const r = await fetch('/saude');
    if (REMOTO && r.status === 401) avisarLigacao('O link venceu. Gere outro no computador da jiga.');
    if (!r.ok) throw new Error(String(r.status));
    const s = await r.json();
    if (REMOTO) $('ligar').hidden = true;
    def('est-backend', 'ok');
    const sessao = {
      dormindo: ['ok', 'Gemini pronto'],
      ativa: ['ok', 'Gemini em conversa'],
      conectando: ['alerta', 'Gemini conectando'],
      sem_chave: ['alerta', 'Sem chave da API (F2 na assistente)'],
      erro: ['erro', 'Gemini com erro'],
    }[s.sessao] ?? ['off', `Gemini ${s.sessao}`];
    def('est-sessao', ...sessao);
    def('est-jiga', s.jiga ? 'ok' : 'off');
  } catch {
    def('est-backend', 'erro');
    if (REMOTO) $('ligar').hidden = false;
  }
}

// --- outro dispositivo -------------------------------------------------------------
function avisarLigacao(texto) {
  $('ligar-aviso').textContent = texto;
}
$('ligar').addEventListener('submit', (ev) => {
  ev.preventDefault();
  if (!REMOTO.usar($('ligar-link').value.trim())) avisarLigacao('Esse não é um link de acesso da jiga.');
});

// Lê o QR do computador da jiga aqui mesmo: a imagem não sai do aparelho. jsQR, e não o
// BarcodeDetector do navegador, que não existe no iPhone nem no Chrome do Windows.
const leitor = $('leitor');
let carregandoLeitor = null;
function carregarJsQR() {
  carregandoLeitor ??= new Promise((ok, falha) => {
    const s = document.createElement('script');
    s.src = document.querySelector('link[data-jsqr]')?.href ?? 'vendor/jsQR.js';
    s.onload = ok;
    s.onerror = () => {
      carregandoLeitor = null;
      falha(new Error('o leitor não carregou'));
    };
    document.head.append(s);
  });
  return carregandoLeitor;
}
const dizerLeitor = (t) => ($('leitor-texto').textContent = t);
const telaQR = document.createElement('canvas');
const ctxQR = telaQR.getContext('2d', { willReadFrequently: true });
/** procura o QR num quadro ou foto; devolve o texto ou null */
function lerQR(fonte, largura, altura, maximo) {
  const k = Math.min(1, maximo / Math.max(largura, altura));
  telaQR.width = Math.round(largura * k);
  telaQR.height = Math.round(altura * k);
  ctxQR.drawImage(fonte, 0, 0, telaQR.width, telaQR.height);
  const { data } = ctxQR.getImageData(0, 0, telaQR.width, telaQR.height);
  return window.jsQR(data, telaQR.width, telaQR.height, { inversionAttempts: 'dontInvert' })?.data || null;
}
$('leitor-foto').querySelector('input').addEventListener('change', async (ev) => {
  const foto = ev.target.files[0];
  ev.target.value = '';
  if (!foto) return;
  dizerLeitor('Lendo a foto…');
  try {
    const [img] = await Promise.all([createImageBitmap(foto), carregarJsQR()]);
    const texto = [1200, 700, 2000].reduce((t, max) => t ?? lerQR(img, img.width, img.height, max), null);
    img.close();
    if (!texto) dizerLeitor('Não achei o QR na foto. Chegue mais perto e tente de novo.');
    else if (REMOTO.usar(texto)) dizerLeitor('Lido. Ligando…');
    else dizerLeitor('Esse QR não é o da jiga.');
  } catch {
    dizerLeitor('Não deu para ler a foto. Cole o link.');
  }
});
$('ler-qr').addEventListener('click', async () => {
  const video = $('leitor-video');
  const dizer = dizerLeitor;
  video.hidden = false;
  $('leitor-foto').hidden = true;
  let fluxo = null;
  const parar = () => {
    fluxo?.getTracks().forEach((t) => t.stop());
    video.srcObject = null;
  };
  leitor.addEventListener('close', parar, { once: true });
  leitor.showModal();
  dizer('Abrindo a câmera…');
  try {
    fluxo = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } } });
    await carregarJsQR();
    if (!leitor.open) return parar(); // cancelou enquanto a câmera abria
    video.srcObject = fluxo;
    await video.play();
  } catch (e) {
    parar();
    const motivos = {
      NotAllowedError: 'O navegador negou a câmera. Libere-a nas permissões deste site ou tire uma foto do QR.',
      NotFoundError: 'Este aparelho não tem câmera. Cole o link.',
      NotReadableError: 'Outro programa está usando a câmera.',
    };
    dizer(motivos[e.name] ?? 'Este navegador não abre a câmera aqui. Tire uma foto do QR ou cole o link.');
    video.hidden = true;
    $('leitor-foto').hidden = e.name === 'NotFoundError';
    return;
  }
  dizer('Aponte para o QR na tela do computador da jiga.');
  while (leitor.open) {
    if (video.videoWidth) {
      const lido = lerQR(video, video.videoWidth, video.videoHeight, 800);
      if (lido) {
        if (REMOTO.usar(lido)) {
          parar();
          dizer('Lido. Ligando…'); // a página recarrega com o link novo
          return;
        }
        dizer('Esse QR não é o da jiga.');
      }
    }
    await new Promise((r) => setTimeout(r, 120));
  }
});
$('leitor-fechar').addEventListener('click', () => leitor.close());

const dialogo = $('remoto');
let timerRemoto;
function mostrarRemoto(r) {
  clearTimeout(timerRemoto);
  if (r.preparando) timerRemoto = setTimeout(pedirRemoto, 2000);
  $('remoto-texto').textContent = r.ligado
    ? 'Leia o QR com a câmera do outro dispositivo, em qualquer rede. Quem tiver este link conversa com a Íris, muda os ajustes e, com a câmera ligada, vê as imagens dela: não o divulgue. Ele vale até você encerrar ou fechar o backend.'
    : r.preparando
      ? 'Esperando a Cloudflare publicar o endereço. Costuma levar segundos, mas pode passar de 20 minutos; pode fechar esta janela que o link fica esperando aqui.'
    : r.erro
      ? `Não abriu: ${r.erro}.`
      : 'Abre um túnel da Cloudflare até este computador e gera um link com senha. A voz e as imagens passam por ele.';
  $('remoto-qr').innerHTML = r.qr ?? '';
  $('remoto-qr').hidden = $('remoto-linha').hidden = !r.ligado;
  $('remoto-link').value = r.link ?? '';
  const b = $('remoto-alternar');
  b.textContent = r.ligado ? 'Encerrar acesso' : r.preparando ? 'Cancelar' : 'Gerar link';
  b.dataset.ligar = String(!r.ligado && !r.preparando);
  b.disabled = false;
  $('abrir-remoto').textContent = r.ligado ? 'Acesso remoto aberto' : r.preparando ? 'Preparando acesso…' : 'Acessar de outro dispositivo';
}
async function pedirRemoto(ligar) {
  try {
    const r = await fetch('/api/remoto', ligar === undefined ? {} : {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ligar }),
    });
    if (!r.ok) throw new Error(`erro ${r.status}`);
    mostrarRemoto(await r.json());
  } catch {
    mostrarRemoto({ ligado: false, erro: 'o backend não respondeu' });
  }
}
$('abrir-remoto').addEventListener('click', () => {
  dialogo.showModal();
  pedirRemoto();
});
$('remoto-alternar').addEventListener('click', (ev) => {
  const ligar = ev.currentTarget.dataset.ligar === 'true';
  ev.currentTarget.disabled = true;
  if (ligar) ev.currentTarget.textContent = 'Abrindo…';
  pedirRemoto(ligar);
});
$('remoto-copiar').addEventListener('click', async () => {
  await navigator.clipboard.writeText($('remoto-link').value);
  $('remoto-copiar').textContent = 'Copiado';
  setTimeout(() => ($('remoto-copiar').textContent = 'Copiar'), 1500);
});
$('remoto-fechar').addEventListener('click', () => dialogo.close());
if (REMOTO) menu.querySelector('.lembrar').hidden = true; // o modo lembrado é o do computador da jiga
else {
  $('abrir-remoto').hidden = false;
  pedirRemoto();
}

(async () => {
  await lerAjustes();
  // ao abrir sem modo no endereço, vai direto para o modo lembrado
  const salvo = ajustes?.inicio?.modo;
  if (!REMOTO && !location.hash && MODOS.includes(salvo)) location.replace(`#${salvo}`);
  mostrar();
  manterAcesa();
  atualizarEstado();
  setInterval(() => !menu.hidden && atualizarEstado(), 2000);
})();

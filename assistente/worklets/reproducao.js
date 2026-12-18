// Reprodução da voz do Gemini (PCM16 24 kHz) com fila; "limpar" corta na hora (interrupção).
// Informa quantas amostras já tocou, para a legenda andar junto com a fala.
class Reproducao extends AudioWorkletProcessor {
  constructor() {
    super();
    this.fila = [];
    this.atual = null;
    this.i = 0;
    this.passo = 24000 / sampleRate;
    this.falando = false;
    this.total = 0; // amostras recebidas
    this.tocado = 0; // amostras reproduzidas
    this.blocos = 0;
    this.port.onmessage = (ev) => {
      if (ev.data === 'limpar') {
        this.fila = [];
        this.atual = null;
        this.i = 0;
        this.tocado = this.total;
        return;
      }
      // bloco vazio ou de uma amostra não tem o que interpolar (e geraria NaN na saída)
      if (!(ev.data instanceof ArrayBuffer) || ev.data.byteLength < 4) return;
      const pcm = new Int16Array(ev.data, 0, ev.data.byteLength >> 1);
      const f = new Float32Array(pcm.length);
      for (let k = 0; k < pcm.length; k++) f[k] = pcm[k] / 0x8000;
      this.fila.push(f);
      this.total += pcm.length;
    };
  }

  /**
   * Garante que j e j+1 caibam no bloco atual, pulando para os próximos se preciso
   * (blocos curtos demais são pulados). Falso quando a fila acabou.
   */
  avancar() {
    while (!this.atual || this.i >= this.atual.length - 1) {
      if (this.atual) this.i -= Math.max(0, this.atual.length - 1);
      this.atual = this.fila.shift() || null;
      if (!this.atual) {
        this.i = 0;
        return false;
      }
    }
    return true;
  }

  process(_entradas, saidas) {
    const saida = saidas[0][0];
    for (let k = 0; k < saida.length; k++) {
      if (!this.avancar()) {
        this.tocado = this.total;
        saida.fill(0, k);
        break;
      }
      const j = Math.floor(this.i);
      const fr = this.i - j;
      saida[k] = this.atual[j] * (1 - fr) + this.atual[j + 1] * fr;
      this.i += this.passo;
      this.tocado = Math.min(this.total, this.tocado + this.passo);
    }
    const tocando = !!this.atual || this.fila.length > 0;
    this.blocos++;
    if (tocando !== this.falando || (tocando && this.blocos % 4 === 0)) {
      this.falando = tocando;
      this.port.postMessage({ falando: tocando, tocado: Math.floor(this.tocado) });
    }
    return true;
  }
}
registerProcessor('reproducao', Reproducao);

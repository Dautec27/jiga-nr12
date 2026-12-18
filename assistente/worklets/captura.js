// Captura do microfone: reamostra para 16 kHz, converte para PCM16 e entrega blocos de ~40 ms.
class Captura extends AudioWorkletProcessor {
  constructor() {
    super();
    this.razao = sampleRate / 16000;
    this.pos = 0;
    this.bloco = new Int16Array(640);
    this.n = 0;
    this.soma = 0;
  }

  process(entradas) {
    const canal = entradas[0] && entradas[0][0];
    if (!canal) return true;
    // reamostragem por média simples (anti-alias básico)
    for (let i = 0; i < canal.length; i++) {
      this.soma += canal[i];
      this.pos += 1;
      if (this.pos >= this.razao) {
        const v = this.soma / this.pos;
        this.pos -= this.razao;
        this.soma = 0;
        const s = Math.max(-1, Math.min(1, v));
        this.bloco[this.n++] = s < 0 ? s * 0x8000 : s * 0x7fff;
        if (this.n === this.bloco.length) {
          this.port.postMessage(this.bloco.buffer, [this.bloco.buffer]);
          this.bloco = new Int16Array(640);
          this.n = 0;
        }
      }
    }
    return true;
  }
}
registerProcessor('captura', Captura);

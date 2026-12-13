/* Fonte REAL: conversa com o P4 por WebSocket (ws://<ip do P4>/ws).
 * Mesma "cara" da FonteSimulada: aoReceber(obj), aoQuadro(blob), aoEstado(txt, ok), enviar(obj).
 * Mensagens de texto = JSON (cfg, det, tel, log). Mensagens binárias = 1 byte de tipo + JPEG.
 */
(function () {
  'use strict';
  class FonteWS {
    constructor(url) {
      this.url = url; this.ws = null; this.espera = 500;
      this.aoReceber = () => {}; this.aoQuadro = () => {}; this.aoEstado = () => {};
      this.pendentes = [];
    }
    iniciar() {
      this.aoEstado('Conectando a ' + this.url + '…', false);
      const ws = new WebSocket(this.url);
      ws.binaryType = 'blob';
      ws.onopen = () => {
        this.espera = 500; this.aoEstado('Conectado ao P4', true);
        for (const m of this.pendentes.splice(0)) ws.send(m);
      };
      ws.onmessage = ev => {
        if (typeof ev.data === 'string') { try { this.aoReceber(JSON.parse(ev.data)); } catch (e) { console.warn('JSON inválido do P4', e); } }
        else this.aoQuadro(ev.data);
      };
      ws.onclose = () => {
        this.aoEstado('Sem conexão. Tentando de novo…', false);
        setTimeout(() => this.iniciar(), this.espera);
        this.espera = Math.min(this.espera * 2, 5000);
      };
      this.ws = ws;
    }
    enviar(obj) {
      const txt = JSON.stringify(obj);
      if (this.ws && this.ws.readyState === 1) this.ws.send(txt);
      else if (obj.t !== 'par') this.pendentes.push(txt);
    }
  }
  window.FonteWS = FonteWS;
})();

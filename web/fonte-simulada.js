/* Fonte SIMULADA: finge ser o P4.
 *
 * Fala exatamente o mesmo "idioma" do P4 de verdade (veja PROTOCOLO.md):
 *   - manda mensagens JSON (cfg, det, tel, log) para aoReceber(obj)
 *   - manda quadros de imagem (1 byte de tipo + JPEG) para aoQuadro(blob)
 *   - recebe comandos da página em enviar(obj)
 *
 * Quando o P4 chegar, este arquivo NÃO vai para o P4: apague a linha
 * <script src="fonte-simulada.js"> do index.html e a página passa a usar o WebSocket.
 *
 * Tudo aqui dentro é de mentira: pista estilo FIRA, um carro com modelo de
 * bicicleta (Ackermann), câmera 120° a 25 cm do chão, e um controle
 * "pure pursuit" igual ao que vai rodar no P4.
 * SUPOSIÇÕES (meça no carro real): roda 65 mm, motor 76 RPM -> 0,26 m/s no máximo;
 * entre-eixos 20 cm; câmera 20 cm à frente do eixo traseiro, inclinada 25°.
 */
(function () {
  'use strict';
  const PI = Math.PI;

  // ---------------- pista (mesma do Python: estádio, linha C com raio 1,5 m) ----------------
  const FAIXA = 0.57, MEIA_LINHA = 0.025, TRACO = 0.30, VAO = 0.30, RETA = 4.0, RAIO = 1.5, MARGEM = 0.35;
  const PER = 2 * RETA + 2 * PI * RAIO;
  const CHECK = Array.from({ length: 11 }, (_, k) => 2.6 + k * PER / 11);

  function frenet(x, y) { // mundo -> [s, d]; d > 0 = à esquerda de quem anda
    const L = RETA, R = RAIO;
    if (Math.abs(x) <= L / 2) {
      if (y < 0) return [x + L / 2, y + R];
      return [L + PI * R + (L / 2 - x), R - y];
    }
    if (x > L / 2) {
      const dx = x - L / 2;
      return [L + R * (Math.atan2(y, dx) + PI / 2), R - Math.hypot(dx, y)];
    }
    const dx = x + L / 2;
    let phi = Math.atan2(y, dx); if (phi < 0) phi += 2 * PI;
    return [2 * L + PI * R + R * (phi - PI / 2), R - Math.hypot(dx, y)];
  }

  function poseEm(s, d) { // ponto da pista -> [x, y, yaw]
    const L = RETA, R = RAIO, r = R - d;
    s = ((s % PER) + PER) % PER;
    if (s < L) return [-L / 2 + s, -R + d, 0];
    if (s < L + PI * R) { const p = (s - L) / R - PI / 2; return [L / 2 + r * Math.cos(p), r * Math.sin(p), p + PI / 2]; }
    if (s < 2 * L + PI * R) { const u = s - L - PI * R; return [L / 2 - u, R - d, PI]; }
    const p = (s - 2 * L - PI * R) / R + PI / 2;
    return [-L / 2 + r * Math.cos(p), r * Math.sin(p), p + PI / 2];
  }

  const REFLEXO = poseEm(2.2, -0.22);
  const cobre = (dist, meia, borda) => Math.min(1, Math.max(0, (meia - dist) / borda + 0.5));

  // cor do chão num ponto do mundo -> [r, g, b, tinta(0..1), verde(0..1), reflexo(0..1)]
  function corMundo(x, y) {
    const [s, d] = frenet(x, y);
    const n = Math.sin(x * 7.1 + Math.sin(y * 3.3)) * Math.sin(y * 6.7 + 1.3 * Math.sin(x * 2.9));
    const lona = cobre(Math.abs(d), FAIXA + MARGEM, 0.01);
    let r = lona * (24 + 5 * n) + (1 - lona) * (158 + 10 * n);
    let g = lona * (25 + 5 * n) + (1 - lona) * (140 + 10 * n);
    let b = lona * (28 + 5 * n) + (1 - lona) * (122 + 10 * n);
    const gl = Math.exp(-((x - REFLEXO[0]) ** 2 + (y - REFLEXO[1]) ** 2) / (2 * 0.13 * 0.13)) * lona;
    r += 140 * gl; g += 140 * gl; b += 140 * gl;
    const fase = ((s % (TRACO + VAO)) + TRACO + VAO) % (TRACO + VAO);
    const tc = cobre(Math.abs(fase - TRACO / 2), TRACO / 2, 0.01);
    const tinta = Math.max(cobre(Math.abs(d - FAIXA), MEIA_LINHA, 0.01),
      cobre(Math.abs(d + FAIXA), MEIA_LINHA, 0.01), cobre(Math.abs(d), MEIA_LINHA, 0.01) * tc);
    r = tinta * 232 + (1 - tinta) * r; g = tinta * 234 + (1 - tinta) * g; b = tinta * 236 + (1 - tinta) * b;
    let verde = 0;
    for (const sk of CHECK) {
      const ds = Math.abs((((s - sk + PER / 2) % PER) + PER) % PER - PER / 2);
      if (ds < 0.06) verde = Math.max(verde, cobre(ds, 0.04, 0.01) * cobre(Math.abs(d), FAIXA - MEIA_LINHA - 0.04, 0.01));
    }
    verde *= 1 - tinta;
    r = verde * 45 + (1 - verde) * r; g = verde * 175 + (1 - verde) * g; b = verde * 60 + (1 - verde) * b;
    return [r, g, b, tinta, verde, gl];
  }

  // ---------------- câmera (olho de peixe equidistante, 120° na diagonal) ----------------
  const IMG_W = 320, IMG_H = 240;
  const F = Math.hypot(IMG_W, IMG_H) / 2 / (PI / 3);           // ~191 px
  const K = [+F.toFixed(2), +F.toFixed(2), IMG_W / 2, IMG_H / 2];
  const DIST = [-0.01, 0, 0, 0];                               // k1..k4 (modelo fisheye do OpenCV)
  const ALT = 25, INCL = 25 * PI / 180, CAM_X = 20, ENTRE_EIXOS = 20; // cm
  const cs = Math.cos(INCL), sn = Math.sin(INCL);
  // chão (x direita, y frente, cm, a partir do pé da câmera) -> câmera: [Xc,Yc,Zc] = M·[x,y,1]
  const M = [1, 0, 0, 0, -sn, ALT * cs, 0, cs, ALT * sn];
  const mul3 = (A, B) => { const C = []; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) C.push(A[i * 3] * B[j] + A[i * 3 + 1] * B[3 + j] + A[i * 3 + 2] * B[6 + j]); return C; };
  const Kmat = [K[0], 0, K[2], 0, K[1], K[3], 0, 0, 1];
  const H = mul3(Kmat, M).map(v => +v.toFixed(5));            // chão (cm) -> pixel sem distorção
  function inv3(m) {
    const [a, b, c, d, e, f, g, h, i] = m;
    const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g, det = a * A + b * B + c * C;
    return [A / det, -(b * i - c * h) / det, (b * f - c * e) / det, B / det, (a * i - c * g) / det, -(a * f - c * d) / det, C / det, -(a * h - b * g) / det, (a * e - b * d) / det];
  }
  const Minv = inv3(M);

  // tabela fixa: pixel da câmera -> ponto do chão (cm). NaN = céu / parede
  function tabelaCamera() {
    const gx = new Float32Array(IMG_W * IMG_H), gy = new Float32Array(IMG_W * IMG_H);
    for (let v = 0; v < IMG_H; v++) for (let u = 0; u < IMG_W; u++) {
      const k = v * IMG_W + u, a = (u + 0.5 - K[2]) / K[0], b = (v + 0.5 - K[3]) / K[1], rd = Math.hypot(a, b);
      let th = rd;
      for (let it = 0; it < 5; it++) { const t2 = th * th; th -= (th * (1 + DIST[0] * t2) - rd) / (1 + 3 * DIST[0] * t2); }
      gx[k] = gy[k] = NaN;
      if (th >= PI / 2 - 0.02) continue;
      const sc = rd > 1e-9 ? Math.tan(th) / rd : 1, xn = a * sc, yn = b * sc;
      const g0 = Minv[0] * xn + Minv[1] * yn + Minv[2], g1 = Minv[3] * xn + Minv[4] * yn + Minv[5], g2 = Minv[6] * xn + Minv[7] * yn + Minv[8];
      if (g2 <= 0 || 1 / g2 > 600) continue;
      gx[k] = g0 / g2; gy[k] = g1 / g2;
    }
    return { w: IMG_W, h: IMG_H, gx, gy };
  }
  const BIRD = { x: [-100, 100], y: [10, 150] };               // vista de cima: 1 px = 1 cm
  function tabelaCima() {
    const w = BIRD.x[1] - BIRD.x[0], h = BIRD.y[1] - BIRD.y[0];
    const gx = new Float32Array(w * h), gy = new Float32Array(w * h);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { gx[j * w + i] = BIRD.x[0] + i + 0.5; gy[j * w + i] = BIRD.y[1] - j - 0.5; }
    return { w, h, gx, gy };
  }

  function projetaPixel(x, y) { // chão -> pixel com distorção (igual ao que a página faz)
    const X = H[0] * x + H[1] * y + H[2], Y = H[3] * x + H[4] * y + H[5], W = H[6] * x + H[7] * y + H[8];
    if (W <= 1e-6) return null;
    const a = (X / W - K[2]) / K[0], b = (Y / W - K[3]) / K[1], r = Math.hypot(a, b);
    const th = Math.atan(r), t2 = th * th, s = r > 1e-9 ? th * (1 + DIST[0] * t2) / r : 1;
    return [K[2] + K[0] * a * s, K[3] + K[1] * b * s];
  }

  // x = a·y² + b·y + c por mínimos quadrados
  function ajusta(pts) {
    let S = [0, 0, 0, 0, 0], T = [0, 0, 0];
    for (const [x, y] of pts) { const yy = y / 100; let p = 1; for (let k = 0; k < 5; k++) { S[k] += p; if (k < 3) T[k] += x * p; p *= yy; } }
    const A = [S[4], S[3], S[2], S[3], S[2], S[1], S[2], S[1], S[0]], I = inv3(A);
    const a = I[0] * T[2] + I[1] * T[1] + I[2] * T[0], b = I[3] * T[2] + I[4] * T[1] + I[5] * T[0], c = I[6] * T[2] + I[7] * T[1] + I[8] * T[0];
    return [a / 1e4, b / 100, c]; // volta para cm
  }
  const avalia = (p, y) => p[0] * y * y + p[1] * y + p[2];
  const gauss = () => { let u = 0; for (let i = 0; i < 6; i++) u += Math.random(); return u - 3; };

  // threads que o firmware deve ter (nome, núcleo -1 = qualquer um, prioridade, % de CPU típico, pilha livre em bytes)
  const TAREFAS = [
    { nome: 'camera_isp', core: 1, prio: 20, cpu: 9, pilha: 2100 },
    { nome: 'deteccao', core: 1, prio: 19, cpu: 14, pilha: 1650 },
    { nome: 'controle', core: 1, prio: 21, cpu: 3, pilha: 2400 },
    { nome: 'motores', core: 1, prio: 22, cpu: 1.5, pilha: 1900 },
    { nome: 'jpeg', core: 0, prio: 8, cpu: 5, pilha: 3100 },
    { nome: 'ws_envio', core: 0, prio: 9, cpu: 5, pilha: 2800 },
    { nome: 'httpd', core: 0, prio: 5, cpu: 1.2, pilha: 3300 },
    { nome: 'wifi_hosted', core: 0, prio: 23, cpu: 6, pilha: 2200 },
    { nome: 'telemetria', core: -1, prio: 6, cpu: 0.8, pilha: 1500 },
    { nome: 'nvs_log', core: -1, prio: 3, cpu: 0.2, pilha: 380 },
  ];

  // ---------------- o "P4" de mentira ----------------
  class FonteSimulada {
    constructor() {
      this.aoReceber = () => {}; this.aoQuadro = () => {}; this.aoEstado = () => {};
      // Parâmetros ajustáveis, no formato que o P4 vai mandar. "gravado" imita a NVS (guardado neste navegador).
      this.grupos = [
        { nome: 'Velocidade', icone: 'velocidade', itens: [
          { k: 'vel', nome: 'Velocidade base', desc: '% da máxima nas retas', tipo: 'slider', min: 0, max: 100, passo: 1, un: '%', v: 70 },
          { k: 'vel_min', nome: 'Velocidade mínima', desc: '% nas curvas fechadas', tipo: 'slider', min: 0, max: 100, passo: 1, un: '%', v: 40 },
          { k: 'rampa', nome: 'Aceleração', desc: 'tempo de 0 ao máximo', tipo: 'numero', min: 0.1, max: 3, passo: 0.1, un: 's', v: 0.3 },
        ] },
        { nome: 'Direção', icone: 'direcao', itens: [
          { k: 'olhar', nome: 'Olhar à frente', desc: 'distância do alvo', tipo: 'slider', min: 30, max: 140, passo: 5, un: 'cm', v: 70 },
          { k: 'kp', nome: 'Kp', desc: 'força da direção', tipo: 'slider', min: 0, max: 3, passo: 0.05, v: 1.0 },
          { k: 'ki', nome: 'Ki', desc: 'corrige desvio constante', tipo: 'slider', min: 0, max: 0.2, passo: 0.005, v: 0 },
          { k: 'kd', nome: 'Kd', desc: 'amortece o zigue-zague', tipo: 'slider', min: 0, max: 0.5, passo: 0.01, v: 0.05 },
          { k: 'controle', nome: 'Método', desc: 'como calcula o servo', tipo: 'selecao', opcoes: [{ v: 'pp', nome: 'Pure pursuit' }, { v: 'pid', nome: 'PID no erro lateral' }], v: 'pp' },
        ] },
        { nome: 'Visão', icone: 'visao', itens: [
          { k: 'delta', nome: 'Limiar da linha', desc: 'brilho acima do vizinho', tipo: 'slider', min: 5, max: 90, passo: 1, v: 35 },
          { k: 'sat_max', nome: 'Saturação máx.', desc: 'ignora cores (o verde)', tipo: 'numero', min: 0, max: 255, passo: 1, v: 80 },
          { k: 'media_trac', nome: 'Média do tracejado', desc: 'decide C pela média de vários quadros', tipo: 'marcar', v: true },
        ] },
        // Medidas do carro de verdade. Chaves "carro.xxx" também atualizam o desenho do carro no mini mapa.
        // min/max = limites da regra FIRA (bitola 130-350 mm, entre eixos 160-500 mm, L 400, C 600, A 450 mm).
        { nome: 'Carro físico', icone: 'carro', itens: [
          { k: 'carro.entre_eixos', nome: 'Entre eixos', desc: 'do eixo traseiro ao dianteiro', tipo: 'numero', min: 16, max: 50, passo: 0.5, un: 'cm', v: ENTRE_EIXOS },
          { k: 'carro.bitola', nome: 'Bitola', desc: 'centro a centro das rodas', tipo: 'numero', min: 13, max: 35, passo: 0.5, un: 'cm', v: 15 },
          { k: 'carro.roda', nome: 'Roda', desc: 'diâmetro (velocidade e odometria)', tipo: 'numero', min: 40, max: 120, passo: 1, un: 'mm', v: 65 },
          { k: 'carro.largura', nome: 'Largura total', desc: 'máx. 40 cm na regra', tipo: 'numero', min: 10, max: 40, passo: 0.5, un: 'cm', v: 18 },
          { k: 'carro.comprimento', nome: 'Comprimento total', desc: 'máx. 60 cm na regra', tipo: 'numero', min: 15, max: 60, passo: 0.5, un: 'cm', v: 28 },
          { k: 'carro.altura', nome: 'Altura total', desc: 'máx. 45 cm na regra', tipo: 'numero', min: 5, max: 45, passo: 0.5, un: 'cm', v: 14 },
          { k: 'carro.cam_altura', nome: 'Altura da câmera', desc: 'da lente até o chão', tipo: 'numero', min: 5, max: 45, passo: 0.5, un: 'cm', v: 25 },
          { k: 'carro.cam_incl', nome: 'Inclinação da câmera', desc: 'para baixo, a partir da horizontal', tipo: 'numero', min: 0, max: 60, passo: 1, un: '°', v: 25 },
          { k: 'carro.cam_frente', nome: 'Posição da câmera', desc: 'à frente do eixo traseiro', tipo: 'numero', min: 0, max: 50, passo: 0.5, un: 'cm', v: CAM_X },
        ] },
      ];
      let nvs = {}; try { nvs = JSON.parse(localStorage.getItem('sim-nvs')) || {}; } catch (e) {}
      this.par = {};
      for (const g of this.grupos) for (const it of g.itens) { if (it.k in nvs) it.v = nvs[it.k]; it.gravado = it.v; this.par[it.k] = it.v; }
      this.img = 'foto'; this.modo = 'auto'; this.man = { vel: 0, dir: 0, t: 0 };
      this.estado = 'rodando'; this.bat = +new URLSearchParams(location.search).get('bat') || 11.9; this.voltas = 0; // ?bat=10.3 testa o aviso de bateria baixa
      this.n = 0; this.t0 = performance.now();
      this.reinicia(0.6);
    }
    reinicia(s) {
      const [x, y, yaw] = poseEm(s, -FAIXA / 2);
      this.car = { x, y, yaw, v: 0, dir: 0, dirAlvo: 0 };
      this.sAnt = s; this.tVolta = performance.now(); this.errAnt = null;
    }
    iniciar() {
      this.aoEstado('Conectado', true);
      this.aoReceber({
        t: 'cfg', v: 1, img: [IMG_W, IMG_H], K, dist: DIST, H, bird: BIRD,
        carro: { cam_frente: CAM_X, entre_eixos: ENTRE_EIXOS, bitola: 15, largura: 18, comprimento: 28, altura: 14, roda: 65, cam_altura: 25, cam_incl: 25, servo_max: 30, vmax: 0.26, rpm_max: 76 },
        faixa: 57,
      });
      this.aoReceber({ t: 'params', grupos: this.grupos });
      this.log('info', 'P4 pronto. Câmera 320×240, detecção a 30 qps.');
      this.tabCam = tabelaCamera(); this.tabCima = tabelaCima();
      this.cv = document.createElement('canvas'); this.ctx = this.cv.getContext('2d');
      let ult = performance.now();
      setInterval(() => { const ag = performance.now(); let dt = (ag - ult) / 1000; ult = ag; dt = Math.min(dt, 0.1); for (let i = 0; i < 4; i++) this.passo(dt / 4); this.detecta(); }, 33);
      setInterval(() => this.telemetria(), 100);
      this.tarefas = TAREFAS.map(t => ({ ...t })); setInterval(() => this.sistema(), 1000); this.sistema();
      setInterval(() => this.quadro(), 100);
    }
    log(nivel, txt) { this.aoReceber({ t: 'log', ms: Math.round(performance.now() - this.t0), nivel, txt }); }

    enviar(m) { // comandos que a página manda para o P4
      if (m.t === 'ping') setTimeout(() => this.aoReceber({ t: 'pong', n: m.n }), 6 + Math.random() * 14); // devolve na hora
      else if (m.t === 'img') this.img = m.v; // foto | filtro
      else if (m.t === 'modo') { this.modo = m.v === 'manual' ? 'manual' : 'auto'; this.log('info', this.modo === 'manual' ? 'Modo manual.' : 'Modo automático.'); }
      else if (m.t === 'man') this.man = { vel: Math.max(-0.5, Math.min(1, +m.vel || 0)), dir: Math.max(-30, Math.min(30, +m.dir || 0)), t: performance.now() };
      else if (m.t === 'par' && m.k in this.par) {
        const it = this.grupos.flatMap(g => g.itens).find(i => i.k === m.k);
        let v = m.v; if (typeof it.v === 'number') v = Math.max(it.min, Math.min(it.max, +v));
        this.par[m.k] = it.v = v;
        this.aoReceber({ t: 'par_ok', k: m.k, v });
      } else if (m.t === 'gravar') {
        setTimeout(() => {   // gravar na flash demora um pouquinho
          const nvs = {}; for (const g of this.grupos) for (const it of g.itens) { nvs[it.k] = it.v; it.gravado = it.v; }
          try { localStorage.setItem('sim-nvs', JSON.stringify(nvs)); } catch (e) {}
          this.aoReceber({ t: 'gravado', ok: true }); this.log('info', 'Ajustes gravados na NVS.');
        }, 400);
      }
      else if (m.t === 'cmd') {
        if (m.c === 'iniciar') { this.estado = 'rodando'; this.log('info', 'Partida.'); }
        else if (m.c === 'parar') { this.estado = 'parado'; this.car.v = 0; this.log('info', 'Parado: motores cortados.'); }
        else if (m.c === 'emergencia') { this.estado = 'emergencia'; this.car.v = 0; this.log('erro', 'EMERGÊNCIA: motores cortados.'); }
      }
    }

    // carro no referencial da câmera: ponto do mundo -> chão (cm)
    paraChao(wx, wy) {
      const c = this.car, dx = wx - c.x, dy = wy - c.y, co = Math.cos(c.yaw), si = Math.sin(c.yaw);
      return [-(-dx * si + dy * co) * 100, (dx * co + dy * si) * 100 - CAM_X];
    }
    paraMundo(x, y) {
      const c = this.car, f = (y + CAM_X) / 100, l = -x / 100, co = Math.cos(c.yaw), si = Math.sin(c.yaw);
      return [c.x + co * f - si * l, c.y + si * f + co * l];
    }

    passo(dt) {
      const c = this.car;
      const vmax = 0.26, manual = this.modo === 'manual', vivo = performance.now() - this.man.t < 400; // 0,4 s sem comando = para
      let alvo = this.estado === 'rodando' ? vmax * this.par.vel / 100 : 0;
      if (manual) { alvo = this.estado === 'rodando' && vivo ? vmax * this.man.vel : 0; if (this.estado !== 'emergencia') c.dirAlvo = vivo ? this.man.dir : 0; }
      if (this.estado === 'emergencia') c.v = 0; else c.v += (alvo - c.v) * Math.min(1, dt / 0.3);
      const passoServo = 300 * dt; // °/s
      c.dir += Math.max(-passoServo, Math.min(passoServo, c.dirAlvo - c.dir));
      const delta = -c.dir * PI / 180; // + direita no protocolo, + esquerda na física
      c.x += c.v * Math.cos(c.yaw) * dt; c.y += c.v * Math.sin(c.yaw) * dt;
      c.yaw += c.v / (ENTRE_EIXOS / 100) * Math.tan(delta) * dt;
      const [s, d] = frenet(c.x, c.y);
      if (this.sAnt > PER - 1 && s < 1) {
        this.voltas++; const tv = (performance.now() - this.tVolta) / 1000; this.tVolta = performance.now();
        this.ultVolta = tv; this.log('info', `Volta ${this.voltas} em ${tv.toFixed(1)} s.`);
      }
      this.sAnt = s;
      if (Math.abs(d + FAIXA / 2) > (this.modo === 'manual' ? 0.75 : 0.42)) { this.log('aviso', 'Saiu da faixa. Recolocando o carro.'); this.reinicia(s + 0.3); }
      if (this.estado === 'rodando') this.bat -= dt * 0.0006 * (0.3 + this.par.vel / 100);
    }

    detecta() {
      const c = this.car, [s0] = frenet(c.x, c.y), linhas = {};
      const ruimDelta = Math.abs(this.par.delta - 35) / 60;
      for (const [id, off] of [['E', FAIXA], ['C', 0], ['D', -FAIXA]]) {
        const pts = [];
        for (let s = s0 - 0.3; s < s0 + 2.2; s += 0.04) {
          if (id === 'C') { const f = ((s % 0.6) + 0.6) % 0.6; if (f > TRACO) continue; }
          const [wx, wy] = poseEm(s, off), [x, y] = this.paraChao(wx, wy);
          if (y < BIRD.y[0] || y > BIRD.y[1] || x < BIRD.x[0] || x > BIRD.x[1]) continue;
          const p = projetaPixel(x, y);
          if (!p || p[0] < 0 || p[0] > IMG_W || p[1] < 0 || p[1] > IMG_H) continue;
          if (Math.random() < ruimDelta * 0.5) continue;
          pts.push([x + gauss() * 0.6 * (1 + 2 * ruimDelta), y]);
        }
        if (pts.length < 6) continue;
        const ys = pts.map(p => p[1]), y0 = Math.min(...ys), y1 = Math.max(...ys);
        if (y1 - y0 < 25) continue;
        let q = Math.min(1, pts.length / 30) * (1 - Math.min(0.8, ruimDelta)) * (0.93 + 0.07 * Math.random());
        if (q < 0.3) continue;
        const tipo = id === 'C' ? (y1 - y0 > 50 ? 'tracejada' : '?') : 'continua';
        linhas[id] = { p: ajusta(pts).map((v, i) => +v.toPrecision(i === 2 ? 4 : 3)), q: +q.toFixed(2), tipo, y: [Math.round(y0), Math.round(y1)] };
      }
      // centro da faixa da direita = meio entre C e D (ou uma linha ± meia faixa)
      const meia = FAIXA * 50, P = this.par;
      const centro = y => linhas.C && linhas.D ? (avalia(linhas.C.p, y) + avalia(linhas.D.p, y)) / 2
        : linhas.D ? avalia(linhas.D.p, y) - meia : linhas.C ? avalia(linhas.C.p, y) + meia : null;
      const m = { t: 'det', n: ++this.n, ms: Math.round(performance.now() - this.t0), L: linhas,
        odo: [+(c.x * 100).toFixed(1), +(c.y * 100).toFixed(1), +(c.yaw * 180 / PI).toFixed(2)] };
      const xa = centro(P.olhar);
      if (xa !== null) {
        const x0 = centro(0), x1 = centro(10), err = -x0, ang = Math.atan2(x1 - x0, 10) * 180 / PI;
        const al = Math.atan2(xa, P.olhar + CAM_X), ld = Math.hypot(xa, P.olhar + CAM_X);
        let dir = Math.atan(2 * ENTRE_EIXOS * Math.sin(al) / ld) * 180 / PI * P.kp;
        const derr = this.errAnt === null ? 0 : (err - this.errAnt) / 0.033;
        this.errAnt = err;
        dir -= P.kd * derr;
        dir = Math.max(-30, Math.min(30, dir));
        if (this.estado !== 'emergencia' && this.modo === 'auto') c.dirAlvo = dir;
        // rota planejada: arco do pure pursuit até o alvo, depois o centro da faixa
        const rota = [], k = 2 * Math.sin(al) / ld;
        for (let s = 0; ; s += 10) {
          const fr = Math.abs(k) < 1e-6 ? s : Math.sin(k * s) / k, la = Math.abs(k) < 1e-6 ? 0 : (1 - Math.cos(k * s)) / k;
          if (fr - CAM_X >= P.olhar || s > 400) break;
          rota.push([+la.toFixed(1), +(fr - CAM_X).toFixed(1)]);
        }
        const fim = Math.min(linhas.C ? linhas.C.y[1] : 150, linhas.D ? linhas.D.y[1] : 150);
        for (let y = P.olhar; y <= fim; y += 10) rota.push([+centro(y).toFixed(1), y]);
        Object.assign(m, { alvo: [+xa.toFixed(1), P.olhar], err: +err.toFixed(1), ang: +ang.toFixed(1), rota });
      }
      this.aoReceber(m);
    }

    telemetria() {
      const c = this.car, bit = 0.15, L = ENTRE_EIXOS / 100, k = Math.tan(-c.dir * PI / 180) / L;
      const rpm = v => +(v / (PI * 0.065) * 60).toFixed(0);
      const ve = c.v * (1 - k * bit / 2), vd = c.v * (1 + k * bit / 2);
      this.aoReceber({
        t: 'tel', ms: Math.round(performance.now() - this.t0), est: this.estado, modo: this.modo,
        vel: +c.v.toFixed(3), rpm: [rpm(ve), rpm(vd)], dir: +c.dir.toFixed(1),
        bat: +(this.bat + gauss() * 0.01 - (this.estado === 'rodando' ? 0.08 : 0)).toFixed(2),
        fps: 30, det_ms: +(3.6 + Math.random() * 1.2).toFixed(1), voltas: this.voltas,
        volta_s: this.ultVolta ? +this.ultVolta.toFixed(1) : null, temp: +(48 + Math.random()).toFixed(1),
      });
    }

    // "sis": saúde do P4, 1 vez por segundo (no firmware: vTaskGetRunTimeStats, heap_caps_get_info, temperature_sensor, esp_wifi_sta_get_ap_info)
    sistema() {
      const cam = this.img === 'foto', rod = this.estado === 'rodando', rnd = (a, b) => a + Math.random() * (b - a);
      for (const t of this.tarefas) {
        let alvo = t.cpu;
        if (t.nome === 'jpeg') alvo = cam ? 14 : 4;          // a foto colorida custa mais que a máscara
        if (t.nome === 'ws_envio') alvo = cam ? 9 : 4;
        if (t.nome === 'controle' || t.nome === 'motores') alvo = rod ? t.cpu : t.cpu * 0.3;
        t.agora = Math.max(0.1, alvo * rnd(0.85, 1.15));
        t.pilhaAgora = Math.round(t.pilha * rnd(0.97, 1));
      }
      const uso = n => Math.min(100, this.tarefas.filter(t => t.core === n || (t.core < 0 && n === 0)).reduce((a, t) => a + t.agora, 0));
      const ramTotal = 524288, ramLivre = Math.round(ramTotal * (cam ? 0.31 : 0.36) * rnd(0.98, 1.02));
      this.ramMin = Math.min(this.ramMin || 1e9, ramLivre);
      this.aoReceber({
        t: 'sis', versao: '0.1.0', idf: '5.4', compilado: '2026-12-13 20:10', reset: 'ligou', placa: 'FireBeetle 2 ESP32-P4',
        uptime: Math.round((performance.now() - this.t0) / 1000), mhz: 360,
        cpu: [+uso(0).toFixed(1), +uso(1).toFixed(1)], temp: +rnd(47.5, 49.5).toFixed(1),
        ram: { livre: ramLivre, total: ramTotal, min: this.ramMin },
        psram: { livre: Math.round(33554432 * (cam ? 0.58 : 0.66)), total: 33554432 },
        wifi: { modo: 'ap', ssid: 'carro-p4', canal: 6, rssi: Math.round(rnd(-58, -49)), clientes: 1, ip: '192.168.4.1' },
        tarefas: this.tarefas.map(t => ({ nome: t.nome, core: t.core, prio: t.prio, cpu: +t.agora.toFixed(1), pilha: t.pilhaAgora })),
      });
    }

    // imagem: 1 byte de tipo (1 = câmera em perspectiva, 2 = vista de cima) + JPEG
    quadro() {
      if (!this.tabCam) return;
      const cima = this.img === 'cima', filtro = this.img !== 'foto';
      const tab = cima ? this.tabCima : this.tabCam, tipo = cima ? 2 : 1;
      const { w, h, gx, gy } = tab;
      if (this.cv.width !== w || this.cv.height !== h) { this.cv.width = w; this.cv.height = h; }
      const id = this.ctx.createImageData(w, h), px = id.data;
      const del = this.par.delta, ruido = Math.max(0, (35 - del) / 35) * 0.05, falha = Math.max(0, (del - 55) / 40);
      for (let k = 0; k < w * h; k++) {
        const i = k * 4, u = k % w, v = (k / w) | 0;
        let r, g, b;
        if (Number.isNaN(gx[k]) && filtro) r = g = b = 0;
        else if (Number.isNaN(gx[k])) { const t = v / h; r = 92 - 30 * t; g = 96 - 30 * t; b = 104 - 30 * t; }
        else {
          const [wx, wy] = this.paraMundo(gx[k], gy[k]);
          const cor = corMundo(wx, wy);
          if (filtro) {
            let on = cor[3] > 0.5 && Math.random() >= falha;
            if (!on && Math.random() < ruido + (del < 45 ? cor[5] * 0.25 : 0)) on = true;
            r = g = b = on ? 255 : 0;
          } else [r, g, b] = cor;
        }
        if (!filtro) {
          const a = (u - w / 2) / w, bb = (v - h / 2) / h, vin = tipo === 1 ? 1 - 0.55 * (a * a + bb * bb) : 1, n = gauss() * 3;
          r = r * vin + n; g = g * vin + n; b = b * vin + n;
        }
        px[i] = r; px[i + 1] = g; px[i + 2] = b; px[i + 3] = 255;
      }
      this.ctx.putImageData(id, 0, 0);
      this.cv.toBlob(jpg => { if (jpg) this.aoQuadro(new Blob([new Uint8Array([tipo]), jpg])); }, 'image/jpeg', 0.7);
    }
  }
  window.FonteSimulada = FonteSimulada;
})();

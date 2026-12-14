/* Vista 3D "câmera de perseguição": o carro no centro e as linhas em volta.
 *
 * A câmera do carro só enxerga à frente (de ~15 a 150 cm). Para desenhar as linhas
 * passando pelos lados e até 10 cm atrás do carro, a página guarda um "rastro":
 * a cada quadro pega o ponto mais próximo de cada linha e o fixa no chão usando a
 * odometria (campo "odo" da mensagem det, que o P4 calcula com os encoders).
 * Conforme o carro anda, esses pontos ficam para trás e desenham as laterais.
 */
(function () {
  'use strict';
  const ATRAS = -15;          // cm (eixo traseiro = 0): apaga o rastro 10 cm atrás da traseira
  const LARG = 5;             // largura da tinta (cm)
  const trilha = { E: [], C: [], D: [] };
  let odo = null, rodado = 0;

  const avalia = (p, y) => p[0] * y * y + p[1] * y + p[2];

  // referencial do carro: f = frente, l = esquerda, z = cima (cm). Origem = eixo traseiro no chão.
  function mundoParaCarro(X, Y) {
    const dx = X - odo[0], dy = Y - odo[1], a = odo[2] * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
    return [dx * c + dy * s, -dx * s + dy * c];
  }
  function carroParaMundo(f, l) {
    const a = odo[2] * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
    return [odo[0] + f * c - l * s, odo[1] + f * s + l * c];
  }

  function atualiza(det, cfg) {
    if (!det.odo) return;
    if (odo) {
      const d = Math.hypot(det.odo[0] - odo[0], det.odo[1] - odo[1]);
      if (d > 30) { trilha.E = []; trilha.C = []; trilha.D = []; } else rodado += d; // carro "teleportou": zera
    }
    odo = det.odo;
    const cam = cfg.carro.cam_frente;
    for (const id of ['E', 'C', 'D']) {
      const t = trilha[id], l = det.L[id];
      if (l) {
        const y = l.y[0], p = carroParaMundo(y + cam, -avalia(l.p, y)), u = t[t.length - 1];
        if (!u || Math.hypot(p[0] - u[0], p[1] - u[1]) > 3) t.push(p);
      }
      while (t.length && mundoParaCarro(t[0][0], t[0][1])[0] < ATRAS) t.shift();
    }
  }

  // ---------- câmera virtual ----------
  const CAM = [-50, 0, 92], ALVO = [45, 0, 0];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm = a => { const n = Math.hypot(...a); return a.map(v => v / n); };
  const FW = norm(sub(ALVO, CAM)), RT = norm(cross(FW, [0, 0, 1])), UP = cross(RT, FW);

  function camera(W, H) {
    const foc = H / (2 * Math.tan(25 * Math.PI / 180)), cx = W / 2, cy = H * 0.5;
    return p => {
      const d = sub(p, CAM), z = dot(d, FW);
      if (z < 2) return null;
      return [cx + foc * dot(d, RT) / z, cy - foc * dot(d, UP) / z];
    };
  }

  // ---------- carro (caixas) ----------
  function caixa(f0, f1, l0, l1, z0, z1, cor, giro) {
    let v = [[f0, l0, z0], [f1, l0, z0], [f1, l1, z0], [f0, l1, z0], [f0, l0, z1], [f1, l0, z1], [f1, l1, z1], [f0, l1, z1]];
    if (giro) {
      const [cf, cl, a] = giro, c = Math.cos(a), s = Math.sin(a);
      v = v.map(([f, l, z]) => [cf + (f - cf) * c - (l - cl) * s, cl + (f - cf) * s + (l - cl) * c, z]);
    }
    return [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [2, 3, 7, 6], [1, 2, 6, 5], [3, 0, 4, 7]].map(ix => ({ v: ix.map(i => v[i]), cor }));
  }
  // O carro é montado com as medidas de cfg.carro (que o Ajustes "Carro físico" atualiza) e a aparência escolhida na página.
  const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  function modelo(cfg, dir, ap = {}) {
    const c = cfg.carro, L = c.entre_eixos, t = c.bitola / 2, w = c.largura / 2, giro = -dir * Math.PI / 180;
    const comp = c.comprimento || L + 8, alt = c.altura || 14, R = (c.roda || 65) / 20, lr = 1.3 + R * 0.25;
    const f0 = L / 2 - comp / 2, f1 = L / 2 + comp / 2;           // carroceria centrada entre os eixos
    const PNEU = [42, 44, 48], COR = rgb(ap.cor || '#e4e7ec'), ESC = COR.map(x => x * 0.78), CINZA = [150, 156, 166], LANT = [255, 40, 40];
    const roda = (f, l, g) => caixa(f - R, f + R, l - lr, l + lr, 0, 2 * R, PNEU, g && [f, l, g]);
    const rodas = [...roda(0, t), ...roda(0, -t), ...roda(L, t, giro), ...roda(L, -t, giro)];
    const z0 = Math.min(R, alt * 0.25), lant = (z) => [...caixa(f0 - 0.3, f0, w - 4, w - 1, z, z + 2, LANT), ...caixa(f0 - 0.3, f0, -w + 1, -w + 4, z, z + 2, LANT)];
    if (ap.mod === 'importado' && importado) return importadoNoCarro(c, COR);
    if (ap.mod === 'esportivo') {     // baixo, bico fino e aerofólio
      const h = Math.max(4, alt * 0.55);
      return [...rodas,
        ...caixa(f0 + 2, f1, -w * 0.45, w * 0.45, z0, z0 + h * 0.6, COR),
        ...caixa(f0 + 2, L + 2, -w + 1, w - 1, z0, z0 + h * 0.75, COR),
        ...caixa(L * 0.25, L * 0.7, -w * 0.4, w * 0.4, z0 + h * 0.75, z0 + h, ESC),
        ...caixa(f0, f0 + 3, -w, w, z0 + h * 1.05, z0 + h * 1.25, ESC), ...caixa(f0 + 1, f0 + 2, -w * 0.5, w * 0.5, z0 + h * 0.6, z0 + h * 1.05, CINZA),
        ...caixa(f1 - 2, f1, -w, w, z0, z0 + 1.2, ESC),
        ...lant(z0 + h * 0.3)];
    }
    if (ap.mod === 'aberto') {        // placa de chassi com bateria e placa eletrônica à mostra
      return [...rodas,
        ...caixa(f0, f1, -w, w, z0, z0 + 1.2, COR),
        ...caixa(L * 0.15, L * 0.75, -w * 0.55, w * 0.55, z0 + 1.2, z0 + 1.2 + Math.max(3, alt * 0.3), [60, 64, 70]),
        ...caixa(L * 0.8, f1 - 1, -w * 0.5, w * 0.5, z0 + 1.2, z0 + 2, [40, 120, 70]),
        ...lant(z0 + 0.2)];
    }
    return [...rodas,                 // padrão: carroceria de caixa
      ...caixa(f0, f1, -t + 1.5, t - 1.5, z0 * 0.6, z0, CINZA),
      ...caixa(f0, f1, -w, w, z0, z0 + (alt - z0) * 0.65, COR),
      ...caixa(f0 + comp * 0.15, f1 - comp * 0.3, -w + 2, w - 2, z0 + (alt - z0) * 0.65, alt, ESC),
      ...lant(z0 + (alt - z0) * 0.3)];
  }
  const LUZ = norm([-0.35, 0.45, 0.85]);

  // ---------- desenho ----------
  function desenha(g, W, H, r, st, COR) {
    const P = camera(W, H), cfg = st.cfg, det = st.det;
    // céu e chão
    const hz = P([1e5, 0, 0]);
    g.fillStyle = '#17181b'; g.fillRect(0, 0, W, H);
    if (hz) { const gr = g.createLinearGradient(0, 0, 0, hz[1]); gr.addColorStop(0, '#07080a'); gr.addColorStop(1, '#202329'); g.fillStyle = gr; g.fillRect(0, 0, W, hz[1]); }
    if (!odo || !det) return;

    // grade presa ao chão a cada 25 cm (dá a sensação de movimento)
    g.strokeStyle = '#23262c'; g.lineWidth = r;
    const N = 25, R0 = 300;
    for (const eixo of [0, 1]) {
      const base = Math.floor((odo[eixo] - R0) / N) * N;
      for (let k = base; k <= odo[eixo] + R0; k += N) {
        g.beginPath(); let ab = false;
        for (let s = -R0; s <= R0; s += 20) {
          const X = eixo ? odo[0] + s : k, Y = eixo ? k : odo[1] + s, [f, l] = mundoParaCarro(X, Y), p = P([f, l, 0]);
          if (!p) { ab = false; continue; } ab ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]); ab = true;
        }
        g.stroke();
      }
    }

    // linhas: rastro (laterais/atrás) + o que a câmera vê agora (à frente)
    const cam = cfg.carro.cam_frente, cores = false; // mini mapa: só linhas brancas
    for (const id of ['E', 'C', 'D']) {
      const l = det.L[id], pts = [];
      const tr = suaviza(trilha[id]);
      for (const [X, Y] of tr) { const q = mundoParaCarro(X, Y); if (!l || q[0] < l.y[0] + cam) pts.push(q); }
      if (l) for (let y = l.y[0]; y <= l.y[1]; y += 3) pts.push([y + cam, -avalia(l.p, y)]);
      if (pts.length < 2) continue;
      const tracejada = id === 'C' && (!l || l.tipo !== 'continua');
      g.fillStyle = cores ? COR[id] : '#e9ebee';
      g.globalAlpha = l ? 0.55 + 0.45 * l.q : 0.7;
      fita(g, P, pts, tracejada);
      g.globalAlpha = 1;
      if (cores && l) { const u = P(pts[pts.length - 1].concat(0)); if (u) { g.font = `bold ${14 * r}px system-ui`; g.textAlign = 'center'; g.fillText(id, u[0], u[1] - 8 * r); } }
    }
    // rota planejada (corredor da largura do carro). Laranja onde uma roda passaria em cima de uma linha.
    if (det.rota && det.rota.length > 1) corredor(g, P, det, cfg, r);
    // carro
    pintaFaces(g, P, CAM, modelo(cfg, st.tel ? st.tel.dir : 0, st.ap));
  }

  // desenha faces (3 ou 4 cantos) da mais longe para a mais perto, com luz simples
  function pintaFaces(g, P, olho, lista) {
    const faces = [];
    for (const fc of lista) {
      const v = fc.v, k = v.length, n = norm(cross(sub(v[1], v[0]), sub(v[2], v[0])));
      const ctr = v.reduce((a, p) => [a[0] + p[0] / k, a[1] + p[1] / k, a[2] + p[2] / k], [0, 0, 0]);
      if (!isFinite(n[0]) || dot(n, sub(olho, ctr)) <= 0) continue;
      const pr = v.map(P); if (pr.some(p => !p)) continue;
      const sh = 0.45 + 0.55 * Math.max(0, dot(n, LUZ));
      faces.push({ pr, d: Math.hypot(...sub(ctr, olho)), cor: `rgb(${fc.cor.map(x => Math.round(x * sh)).join(',')})` });
    }
    faces.sort((a, b) => b.d - a.d);
    for (const f of faces) {
      g.fillStyle = f.cor; g.strokeStyle = f.cor; g.lineWidth = 0.6; g.beginPath();
      f.pr.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); g.fill(); g.stroke();
    }
  }

  // ---------- prévia girável (janela "Carro") ----------
  // yaw/pitch em graus, dist em cm. O carro fica parado no centro, a câmera gira em volta.
  function previa(g, W, H, r, st, yaw, pitch, dist) {
    const cfg = st.cfg; g.fillStyle = '#121418'; g.fillRect(0, 0, W, H);
    if (!cfg) return;
    const c = cfg.carro, alvo = [c.entre_eixos / 2, 0, (c.altura || 14) * 0.35];
    const a = yaw * Math.PI / 180, b = pitch * Math.PI / 180;
    const olho = [alvo[0] - Math.cos(a) * Math.cos(b) * dist, alvo[1] - Math.sin(a) * Math.cos(b) * dist, alvo[2] + Math.sin(b) * dist];
    const fw = norm(sub(alvo, olho)), rt = norm(cross(fw, [0, 0, 1])), up = cross(rt, fw), foc = H / (2 * Math.tan(22 * Math.PI / 180));
    const P = p => { const d = sub(p, olho), z = dot(d, fw); return z < 1 ? null : [W / 2 + foc * dot(d, rt) / z, H * 0.55 - foc * dot(d, up) / z]; };
    // chão: grade redonda que some nas bordas
    for (let k = -60; k <= 60; k += 10) for (const eixo of [0, 1]) {
      g.strokeStyle = k === 0 ? '#3a3f48' : '#23272e'; g.lineWidth = r; g.beginPath(); let ab = false;
      for (let t = -60; t <= 60; t += 6) {
        if (Math.hypot(k, t) > 62) { ab = false; continue; }
        const q = P(eixo ? [alvo[0] + k, t, 0] : [alvo[0] + t, k, 0]); if (!q) { ab = false; continue; }
        ab ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]); ab = true;
      }
      g.stroke();
    }
    pintaFaces(g, P, olho, modelo(cfg, 0, st.ap));
  }

  // ---------- modelo 3D importado (.obj ou .stl) ----------
  // Guardamos só triângulos. Modelos grandes são simplificados (junta vértices próximos) até ~3000 triângulos,
  // senão o mini mapa fica pesado. Depois o modelo é escalado para caber nas medidas do Carro físico.
  let importado = null;    // { tris: [[x,y,z]x3...], nome, n, giro: {z, x} }
  function lerOBJ(txt) {
    const v = [], t = [];
    for (const ln of txt.split('\n')) {
      const p = ln.trim().split(/\s+/);
      if (p[0] === 'v') v.push([+p[1], -(+p[3]), +p[2]]);            // OBJ é "Y pra cima": vira Z pra cima
      else if (p[0] === 'f') {
        const ix = p.slice(1).map(q => { const i = parseInt(q, 10); return i < 0 ? v.length + i : i - 1; });
        for (let i = 1; i < ix.length - 1; i++) t.push([ix[0], ix[i], ix[i + 1]]);
      }
    }
    return t.filter(f => f.every(i => v[i])).map(f => f.map(i => v[i]));
  }
  function lerSTL(buf) {
    const dv = new DataView(buf), n = buf.byteLength >= 84 ? dv.getUint32(80, true) : 0;
    if (n && 84 + n * 50 === buf.byteLength) {                         // STL binário
      const t = [];
      for (let i = 0; i < n; i++) { const o = 84 + i * 50 + 12, q = k => [dv.getFloat32(o + k * 12, true), dv.getFloat32(o + k * 12 + 4, true), dv.getFloat32(o + k * 12 + 8, true)]; t.push([q(0), q(1), q(2)]); }
      return t;
    }
    const txt = new TextDecoder().decode(buf), vs = [...txt.matchAll(/vertex\s+(\S+)\s+(\S+)\s+(\S+)/g)].map(m => [+m[1], +m[2], +m[3]]), t = [];
    for (let i = 0; i + 2 < vs.length; i += 3) t.push([vs[i], vs[i + 1], vs[i + 2]]);
    return t;
  }
  function simplifica(tris, max = 3000) {
    if (tris.length <= max) return tris;
    let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (const t of tris) for (const p of t) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p[k]); hi[k] = Math.max(hi[k], p[k]); }
    const tam = Math.max(...hi.map((h, k) => h - lo[k]));
    for (let div = 120; div >= 8; div = Math.floor(div * 0.8)) {        // grade cada vez mais grossa
      const cel = tam / div, mapa = new Map(), soma = new Map();
      const chave = p => p.map((x, k) => Math.floor((x - lo[k]) / cel)).join(',');
      for (const t of tris) for (const p of t) { const c = chave(p), s = soma.get(c) || [0, 0, 0, 0]; s[0] += p[0]; s[1] += p[1]; s[2] += p[2]; s[3]++; soma.set(c, s); }
      for (const [c, s] of soma) mapa.set(c, [s[0] / s[3], s[1] / s[3], s[2] / s[3]]);
      const vistos = new Set(), out = [];
      for (const t of tris) {
        const cs = t.map(chave); if (cs[0] === cs[1] || cs[1] === cs[2] || cs[0] === cs[2]) continue;
        const id = [...cs].sort().join('|'); if (vistos.has(id)) continue; vistos.add(id);
        out.push(cs.map(c => mapa.get(c)));
      }
      if (out.length <= max) return out;
    }
    return tris.filter((_, i) => i % Math.ceil(tris.length / max) === 0);
  }
  function importa(dados, nome) {
    const tris = /\.stl$/i.test(nome) ? lerSTL(dados) : lerOBJ(typeof dados === 'string' ? dados : new TextDecoder().decode(dados));
    if (!tris.length) throw new Error('Nenhum triângulo encontrado. Use .obj ou .stl.');
    const orig = tris.length, s = simplifica(tris);
    importado = { nome, n: s.length, orig, giro: { z: 0, x: 0 }, tris: s.map(t => t.map(p => p.map(x => +x.toFixed(3)))) };
    guarda();
    return importado;
  }
  function gira(eixo) { if (!importado) return; importado.giro[eixo] = (importado.giro[eixo] + 90) % 360; guarda(); }
  function remove() { importado = null; try { localStorage.removeItem('painel-modelo'); } catch (e) {} }
  function guarda() { try { localStorage.setItem('painel-modelo', JSON.stringify(importado)); } catch (e) { /* grande demais: só nesta sessão */ } }
  try { importado = JSON.parse(localStorage.getItem('painel-modelo')); } catch (e) {}
  let cache = null;    // modelo já girado/escalado para as medidas atuais
  function importadoNoCarro(c, cor) {
    const chave = [importado.n, importado.giro.z, importado.giro.x, c.entre_eixos, c.comprimento, c.largura, c.altura, cor.join()].join();
    if (cache && cache.chave === chave) return cache.faces;
    const rz = importado.giro.z * Math.PI / 180, rx = importado.giro.x * Math.PI / 180;
    const rot = ([x, y, z]) => { let a = x * Math.cos(rz) - y * Math.sin(rz), b = x * Math.sin(rz) + y * Math.cos(rz); return [a, b * Math.cos(rx) - z * Math.sin(rx), b * Math.sin(rx) + z * Math.cos(rx)]; };
    const tris = importado.tris.map(t => t.map(rot));
    let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (const t of tris) for (const p of t) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p[k]); hi[k] = Math.max(hi[k], p[k]); }
    const comp = c.comprimento || c.entre_eixos + 8, sc = Math.min(comp / (hi[0] - lo[0] || 1), (c.largura || 18) / (hi[1] - lo[1] || 1), (c.altura || 14) / (hi[2] - lo[2] || 1));
    const mx = (lo[0] + hi[0]) / 2, my = (lo[1] + hi[1]) / 2;
    const faces = tris.map(t => ({ v: t.map(p => [c.entre_eixos / 2 + (p[0] - mx) * sc, (p[1] - my) * sc, (p[2] - lo[2]) * sc]), cor }));
    cache = { chave, faces };
    return faces;
  }
  const infoImportado = () => importado && { nome: importado.nome, n: importado.n, orig: importado.orig };

  function corredor(g, P, det, cfg, r) {
    const c = cfg.carro, cam = c.cam_frente, meio = c.largura / 2, roda = c.bitola / 2, PNEU = 1.3, TINTA = LARG / 2;
    // reamostra a rota a cada 4 cm (referencial do carro)
    const bruto = det.rota.map(([x, y]) => [y + cam, -x]), pts = [];
    for (let i = 0; i < bruto.length - 1; i++) {
      const [a, b] = [bruto[i], bruto[i + 1]], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 4));
      for (let k = 0; k < n; k++) pts.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]);
    }
    pts.push(bruto[bruto.length - 1]);
    const lados = pts.map((p, i) => {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const nf = -(b[1] - a[1]) / d, nl = (b[0] - a[0]) / d; // normal para a esquerda
      // conflito: alguma roda (esq./dir.) em cima de uma linha detectada
      let bate = false;
      for (const sg of [1, -1]) {
        const wf = p[0] + nf * roda * sg, wl = p[1] + nl * roda * sg, y = wf - cam;
        for (const id of ['E', 'C', 'D']) {
          const l = det.L[id];
          if (l && y >= l.y[0] - 30 && y <= l.y[1] && Math.abs(-avalia(l.p, y) - wl) < TINTA + PNEU) bate = true;
        }
      }
      return { e: [p[0] + nf * meio, p[1] + nl * meio], d: [p[0] - nf * meio, p[1] - nl * meio], bate };
    });
    for (let i = 0; i < lados.length - 1; i++) {
      const A = lados[i], B = lados[i + 1], q = [A.e, B.e, B.d, A.d].map(([f, l]) => P([f, l, 0.2]));
      if (q.some(v => !v)) continue;
      const ruim = A.bate || B.bate;
      g.fillStyle = ruim ? 'rgba(255,140,40,.45)' : 'rgba(120,200,90,.13)';
      g.beginPath(); q.forEach((v, j) => j ? g.lineTo(v[0], v[1]) : g.moveTo(v[0], v[1])); g.closePath(); g.fill();
      g.strokeStyle = ruim ? '#ff8c28' : '#7cc85a'; g.lineWidth = 2 * r; g.beginPath();
      g.moveTo(q[0][0], q[0][1]); g.lineTo(q[1][0], q[1][1]); g.moveTo(q[3][0], q[3][1]); g.lineTo(q[2][0], q[2][1]); g.stroke();
    }
    const u = lados[lados.length - 1], a = P([...u.e, 0.2]), b = P([...u.d, 0.2]);
    if (a && b) { g.strokeStyle = u.bate ? '#ff8c28' : '#7cc85a'; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); }
  }

  // média móvel no rastro: tira o tremido da detecção
  function suaviza(t, k = 4) {
    return t.map((_, i) => {
      let x = 0, y = 0, n = 0;
      for (let j = Math.max(0, i - k); j <= Math.min(t.length - 1, i + k); j++) { x += t[j][0]; y += t[j][1]; n++; }
      return [x / n, y / n];
    });
  }

  // faixa pintada com largura real: polígono (lado esquerdo indo, lado direito voltando)
  function fita(g, P, pts, tracejada) {
    const dens = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const [a, b] = [pts[i], pts[i + 1]], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2));
      for (let k = 0; k < n; k++) dens.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]);
    }
    dens.push(pts[pts.length - 1]);
    let run = [];
    const fecha = () => {
      if (run.length > 1) {
        const esq = [], dir = [];
        for (let i = 0; i < run.length; i++) {
          const a = run[Math.max(0, i - 1)], b = run[Math.min(run.length - 1, i + 1)], dl = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
          const nf = -(b[1] - a[1]) / dl * LARG / 2, nl = (b[0] - a[0]) / dl * LARG / 2;
          esq.push(P([run[i][0] + nf, run[i][1] + nl, 0])); dir.push(P([run[i][0] - nf, run[i][1] - nl, 0]));
        }
        const poli = esq.concat(dir.reverse());
        if (!poli.some(p => !p)) { g.beginPath(); poli.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); g.fill(); }
      }
      run = [];
    };
    for (const p of dens) {
      const on = !tracejada || ((rodado + p[0]) % 60 + 60) % 60 < 30;
      if (on) run.push(p); else fecha();
    }
    fecha();
  }

  window.Vista3D = { atualiza, desenha, previa, importa, gira, remove, info: infoImportado };
})();

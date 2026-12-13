/* Painel do carro: só desenha. Quem calcula é o P4 (ou a FonteSimulada).
 * Formato das mensagens: veja PROTOCOLO.md.
 */
{
  'use strict';
  // ---------- a ÚNICA linha que muda quando o P4 chegar (e ela já se resolve sozinha) ----------
  const fonte = window.FonteSimulada ? new FonteSimulada() : new FonteWS('ws://' + location.host + '/ws');

  const $ = id => document.getElementById(id);
  const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  const COR = { E: css('--E'), C: css('--C'), D: css('--D'), ink: css('--ink'), mu: css('--mu'), ln: css('--ln'), ok: css('--ok'), red: css('--red'), acc: css('--acc'), g2: css('--g2') };

  const st = { cfg: null, det: null, tel: null, cam: false, linhas: false, caminho: false, mapa: true, mapaEsc: 1, mm: null, hudEsc: 1, hudMin: false, cima: false, img: {}, hist: [], histV: [], log: [] };

  // ---------- geometria: chão (cm) -> pixel da câmera (com distorção da lente) ----------
  function projetar(x, y) {
    const { H, K, dist } = st.cfg;
    const X = H[0] * x + H[1] * y + H[2], Y = H[3] * x + H[4] * y + H[5], W = H[6] * x + H[7] * y + H[8];
    if (W <= 1e-6) return null;                       // atrás da câmera
    let u = X / W, v = Y / W;
    const a = (u - K[2]) / K[0], b = (v - K[3]) / K[1], r = Math.hypot(a, b);
    if (r > 1e-9) {                                   // modelo "fisheye" do OpenCV
      const th = Math.atan(r), t2 = th * th;
      const thd = th * (1 + dist[0] * t2 + dist[1] * t2 ** 2 + dist[2] * t2 ** 3 + dist[3] * t2 ** 4);
      u = K[2] + K[0] * a * thd / r; v = K[3] + K[1] * b * thd / r;
    }
    return [u, v];
  }
  const avalia = (p, y) => p[0] * y * y + p[1] * y + p[2];

  // ---------- recebendo dados ----------
  fonte.aoEstado = (txt, ok) => { const c = $('con'); c.className = 'chip ' + (ok ? 'ok' : 'bad'); c.querySelector('b').textContent = txt; };
  fonte.aoReceber = m => {
    if (m.t === 'cfg') { st.cfg = m; pedeImagem(); }
    else if (m.t === 'params') montaAjustes(m);
    else if (m.t === 'par_ok') { const it = aj.itens[m.k]; if (it) { it.v = m.v; mostraValor(it); marcas(); } }
    else if (m.t === 'gravado') gravado(m);
    else if (m.t === 'det') {
      st.det = m;
      if (st.cfg) Vista3D.atualiza(m, st.cfg);
      if (m.err !== undefined) st.hist.push([m.ms / 1000, m.err]);
      corta(st.hist, m.ms / 1000);
    } else if (m.t === 'tel') { st.tel = m; st.histV.push([m.ms / 1000, m.vel]); corta(st.histV, m.ms / 1000); atualizaStatus(); }
    else if (m.t === 'log') { st.log.unshift(m); st.log.length = Math.min(st.log.length, 30); atualizaLog(); }
  };
  fonte.aoQuadro = async blob => {
    const tipo = new Uint8Array(await blob.slice(0, 1).arrayBuffer())[0];
    try {
      const bmp = await createImageBitmap(blob.slice(1, blob.size, 'image/jpeg'));
      if (st.img[tipo]) st.img[tipo].close?.();
      st.img[tipo] = bmp;
    } catch (e) { /* quadro corrompido: ignora */ }
  };
  const JANELA = 20;
  function corta(a, agora) { while (a.length && a[0][0] < agora - JANELA) a.shift(); }

  // ---------- status ----------
  const fmt = (v, d = 1, sinal) => v === undefined || v === null ? '—' : (sinal && v > 0 ? '+' : '') + v.toFixed(d).replace('.', ',');
  function atualizaStatus() {
    const t = st.tel, e = $('est'), nomes = { rodando: 'Rodando', parado: 'Parado', emergencia: 'EMERGÊNCIA' };
    e.className = 'chip est ' + t.est; e.querySelector('b').textContent = nomes[t.est] || t.est;
    const bi = $('b-ini'), rod = t.est === 'rodando'; bi.innerHTML = rod ? 'Parar <small>(espaço)</small>' : 'Iniciar'; bi.className = rod ? 'para' : 'go';
    // bateria 3S: 9,9 V (3,3 V/célula) = 0%, 12,6 V (4,2 V/célula) = 100%
    const pc = Math.max(0, Math.min(1, (t.bat - 9.9) / (12.6 - 9.9))), n = $('bat-n');
    n.setAttribute('width', (19 * pc).toFixed(1)); n.setAttribute('fill', pc < 0.2 ? COR.red : pc < 0.4 ? css('--warn') : COR.ok);
    $('bat-v').textContent = fmt(t.bat, 2) + ' V'; $('bat-p').textContent = Math.round(pc * 100) + '%';
    avisoBat(pc, t.bat);
  }
  // tensão ao lado da bateria: clique no chip mostra/oculta (lembrado no navegador)
  const batV = () => { try { return localStorage.getItem('painel-bat-v') !== '0'; } catch (e) { return true; } };
  $('bat-v').hidden = !batV();
  $('bat').addEventListener('click', () => {
    const on = $('bat-v').hidden; $('bat-v').hidden = !on;
    try { localStorage.setItem('painel-bat-v', on ? '1' : '0'); } catch (e) {}
  });
  // aviso no meio da tela quando a bateria chega a 20%: só UMA vez por abertura da página.
  // Precisa de 3 leituras seguidas abaixo do limite (uma queda rápida na arrancada não dispara).
  const BAT_AVISO = 0.2, aviso = { baixas: 0, feito: false };
  function avisoBat(pc, v) {
    if (aviso.feito) return;
    aviso.baixas = pc <= BAT_AVISO ? aviso.baixas + 1 : 0;
    if (aviso.baixas < 3) return;
    aviso.feito = true;
    $('ab-txt').textContent = `A bateria está em ${Math.round(pc * 100)}% (${fmt(v, 2)} V). Carregue antes de continuar, para não estragar as células.`;
    $('aviso-bat').hidden = false; $('ab-ok').focus();
  }
  const fechaAviso = () => { $('aviso-bat').hidden = true; };
  $('ab-ok').addEventListener('click', fechaAviso);
  $('aviso-bat').addEventListener('click', ev => { if (ev.target === ev.currentTarget) fechaAviso(); });
  addEventListener('keydown', ev => { if (ev.key === 'Escape' && !$('aviso-bat').hidden) fechaAviso(); });
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function atualizaLog() {
    $('s-log').innerHTML = st.log.map(m => {
      const s = Math.floor(m.ms / 1000);
      return `<li class="${esc(m.nivel)}"><time>${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}</time>${esc(m.txt)}</li>`;
    }).join('');
  }

  // ---------- ajustes (montados a partir do que o P4 manda em "params") ----------
  // Cada item: k, nome, desc, tipo (slider | numero | selecao | marcar), min, max, passo, un, opcoes, v (valor em uso), gravado (valor no NVS).
  // Mudou e saiu do campo -> manda {"t":"par"} e o P4 já usa. Bolinha amarela = diferente do gravado. "Gravar" -> {"t":"gravar"}.
  const aj = { itens: {} };
  // ícones que o P4 pode pedir pelo nome no campo "icone" de cada grupo (traço simples, 24×24)
  const ICONES = {
    velocidade: '<path d="M4 17a8 8 0 0 1 16 0"/><path d="M12 17l4-5"/>',
    direcao: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="2"/><path d="M12 4v6M5 14l5-1M19 14l-5-1"/>',
    visao: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    motor: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2"/>',
    bateria: '<rect x="3" y="7" width="16" height="10" rx="2"/><path d="M21 10v4M7 10v4M11 10v4"/>',
    sensor: '<path d="M5 12a7 7 0 0 1 14 0M8 12a4 4 0 0 1 8 0"/><circle cx="12" cy="12" r="1.5"/>',
    geral: '<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>',
  };
  const icone = n => `<svg class="ico" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONES[n] || ICONES.geral}</svg>`;
  // slider e numero são desenhados igual: a bolinha que enche (numero com min/max também dá pra arrastar)
  const bola = it => it.tipo === 'slider' || it.tipo === 'numero';
  const igual = (a, b) => (typeof a === 'number' ? Math.abs(a - b) < 1e-9 : a === b);
  const casas = p => (String(p).split('.')[1] || '').length;
  function montaAjustes(m) {
    aj.itens = {};
    $('aj').innerHTML = m.grupos.map(gr => `<details class="grp"><summary><span class="dot" title="Tem alteração não gravada"></span>${icone(gr.icone)}${esc(gr.nome)}<small>${gr.itens.length}</small></summary>` + gr.itens.map(it => {
      aj.itens[it.k] = it;
      const id = 'p-' + esc(it.k), un = it.un ? `<span class="un">${esc(it.un)}</span>` : '';
      let inp = '';
      // slider = bolinha que enche: clicar, segurar e arrastar pra cima enche (máximo), pra baixo esvazia (mínimo)
      if (bola(it)) inp = `<div class="knob" id="${id}" role="slider" tabindex="0" aria-label="${esc(it.nome)}" aria-valuemin="${esc(it.min)}" aria-valuemax="${esc(it.max)}" title="${esc(it.min)} a ${esc(it.max)}${it.un ? ' ' + esc(it.un) : ''} · arraste pra cima ou pra baixo · Shift = fino"><i class="enc"></i><span class="kv"><b></b>${it.un ? `<small>${esc(it.un)}</small>` : ''}</span></div>`;
      else if (it.tipo === 'selecao') inp = `<select id="${id}">${(it.opcoes || []).map(o => `<option value="${esc(o.v)}">${esc(o.nome)}</option>`).join('')}</select>`;
      else if (it.tipo === 'marcar') inp = `<input type="checkbox" role="switch" class="sw" id="${id}">`;
      return `<div class="it" data-k="${esc(it.k)}"><div class="lb"><label for="${id}"><span class="dot" title="Alterado e não gravado"></span>${esc(it.nome)}</label><small title="${esc(it.desc || '')}">${esc(it.desc || '')}</small></div><div class="in">${inp}</div></div>`;
    }).join('') + '</details>').join('');
    for (const k in aj.itens) liga(aj.itens[k]);
    marcas();
  }
  function mostraValor(it) {
    const el = $('p-' + it.k); if (!el) return;
    if (it.tipo === 'marcar') el.checked = !!it.v;
    else if (bola(it)) pintaKnob(el, it, it.v);
    else el.value = it.v;
  }
  // casas decimais: as do passo; se o valor caiu num meio passo (feito com Shift), mostra a casa extra
  const fmtNum = (it, v) => {
    const c = casas(passoDe(it)), c2 = casas(+(passoDe(it) / 2).toFixed(6)); v = +(+v).toFixed(c2);
    return v.toFixed(+v.toFixed(c) === v ? c : c2).replace('.', ',');
  };
  const fmtAj = (it, v) => fmtNum(it, v) + (it.un ? ' ' + it.un : '');
  const passoDe = it => +it.passo || 1;
  const arredonda = (it, v, p = passoDe(it)) => { v = it.min + Math.round((v - it.min) / p) * p; return +Math.max(it.min, Math.min(it.max, v)).toFixed(casas(+p.toFixed(6))); };
  function pintaKnob(el, it, v) {
    const f = (v - it.min) / (it.max - it.min || 1);
    el.style.setProperty('--f', Math.max(0, Math.min(1, f)));
    el.querySelector('b').textContent = fmtNum(it, v);
    el.setAttribute('aria-valuenow', v); el.setAttribute('aria-valuetext', fmtAj(it, v));
  }
  function liga(it) {
    mostraValor(it);
    const el = $('p-' + it.k);
    const envia = v => {
      if (bola(it)) { v = +v; if (Number.isNaN(v)) return mostraValor(it); v = Math.max(it.min, Math.min(it.max, v)); }
      if (igual(v, it.v)) return mostraValor(it);
      it.v = v; mostraValor(it); marcas();
      fonte.enviar({ t: 'par', k: it.k, v });
    };
    if (bola(it)) {
      // arrasto vertical, um degrau de cada vez:
      //   normal    -> anda 1 passo a cada poucos px (o vazio->cheio inteiro cabe em ~200 px)
      //   com Shift -> anda MEIO passo a cada 10 px: arrasta mais e varia menos = preciso
      // Trocar o Shift no meio do arrasto não dá pulo: o resto acumulado é zerado.
      let ini = null;
      el.addEventListener('pointerdown', ev => {
        ev.preventDefault(); el.focus();
        el.setPointerCapture(ev.pointerId);
        ini = { y: ev.clientY, cur: +it.v, acc: 0, fino: ev.shiftKey }; el.classList.add('arr');
      });
      el.addEventListener('pointermove', ev => {
        if (!ini) return;
        if (ev.shiftKey !== ini.fino) { ini.fino = ev.shiftKey; ini.acc = 0; }
        el.classList.toggle('fino', ini.fino);
        ini.acc += ini.y - ev.clientY; ini.y = ev.clientY;
        const p = passoDe(it), degrau = ini.fino ? p / 2 : p;
        const px = ini.fino ? 10 : Math.max(0.8, 200 / ((it.max - it.min) / p || 1));
        while (Math.abs(ini.acc) >= px) {
          const s = Math.sign(ini.acc); ini.acc -= s * px;
          ini.cur = arredonda(it, ini.cur + s * degrau, degrau);
        }
        pintaKnob(el, it, ini.cur);
      });
      const solta = () => { if (!ini) return; const v = ini.cur; ini = null; el.classList.remove('arr', 'fino'); envia(v); };
      el.addEventListener('pointerup', solta); el.addEventListener('pointercancel', solta);
      // teclado: setas sobem/descem um passo, PageUp/PageDown 10 passos, Home/End = mínimo/máximo
      el.addEventListener('keydown', ev => {
        const p = passoDe(it) / (ev.shiftKey ? 2 : 1), d = { ArrowUp: p, ArrowRight: p, ArrowDown: -p, ArrowLeft: -p, PageUp: 10 * p, PageDown: -10 * p }[ev.key];
        let v = null;
        if (d !== undefined) v = arredonda(it, +it.v + d, p);
        else if (ev.key === 'Home') v = it.min; else if (ev.key === 'End') v = it.max;
        if (v === null) return;
        ev.preventDefault(); ev.stopPropagation(); envia(v);
      });
    } else if (it.tipo === 'selecao') el.addEventListener('change', () => envia(el.value));
    else if (it.tipo === 'marcar') el.addEventListener('change', () => envia(el.checked));
  }
  function marcas() {
    let n = 0;
    for (const k in aj.itens) {
      const it = aj.itens[k], mod = !igual(it.v, it.gravado); if (mod) n++;
      document.querySelector(`.it[data-k="${CSS.escape(k)}"]`)?.classList.toggle('mod', mod);
    }
    for (const gr of document.querySelectorAll('.grp')) gr.classList.toggle('mod', !!gr.querySelector('.it.mod'));
    $('b-gravar').disabled = !n;
    $('aj-pend').hidden = !n; $('aj-pend').textContent = n === 1 ? '1 alteração não gravada' : n + ' alterações não gravadas';
  }
  $('b-gravar').addEventListener('click', () => { $('b-gravar').disabled = true; $('b-gravar').lastChild.textContent = ' Gravando…'; fonte.enviar({ t: 'gravar' }); });
  function gravado(m) {
    $('b-gravar').lastChild.textContent = ' Gravar';
    if (m.ok) for (const k in aj.itens) aj.itens[k].gravado = aj.itens[k].v;
    marcas();
  }
  // um botão só: inicia quando está parado, para quando está rodando
  $('b-ini').addEventListener('click', () => fonte.enviar({ t: 'cmd', c: st.tel && st.tel.est === 'rodando' ? 'parar' : 'iniciar' }));
  addEventListener('keydown', ev => { if (ev.code === 'Space') { ev.preventDefault(); fonte.enviar({ t: 'cmd', c: 'parar' }); } }); // espaço só PARA, nunca inicia

  // ---------- modo automático / manual ----------
  // Manual: a página manda {"t":"man","vel":-1..1,"dir":°} 20 vezes por segundo.
  // Se o P4 ficar 0,4 s sem receber, ele para o carro sozinho (segurança).
  const man = { on: false, vel: 0, dir: 0, arrDir: false, arrVel: false, teclas: new Set() };
  for (const b of document.querySelectorAll('.seg2 button')) b.addEventListener('click', () => {
    man.on = b.dataset.m === 'manual';
    for (const o of document.querySelectorAll('.seg2 button')) o.setAttribute('aria-checked', o === b);
    $('man').hidden = !man.on; man.vel = man.dir = 0; mostraMan();
    fonte.enviar({ t: 'modo', v: man.on ? 'manual' : 'auto' });
  });
  const smax = () => (st.cfg ? st.cfg.carro.servo_max : 30);
  // dois comandos separados: direção (deslizar na horizontal) e velocidade (na vertical, ré até 50%)
  function mostraMan() {
    const th = $('trk-dir'), tv = $('trk-vel');
    $('kn-dir').style.transform = `translateX(${(man.dir / smax()) * (th.clientWidth / 2 - 26)}px)`;
    $('kn-vel').style.transform = `translateY(${-man.vel * (tv.clientHeight / 2 - 26)}px)`;
    $('man-vel').textContent = Math.round(man.vel * 100) + '%';
    $('man-dir').textContent = (man.dir > 0 ? '+' : '') + Math.round(man.dir) + '°';
  }
  function trilho(id, flag, calc) {
    const el = $(id), mexe = e => { const r = el.getBoundingClientRect(); calc(r, e); mostraMan(); };
    el.addEventListener('pointerdown', e => { man[flag] = true; el.setPointerCapture(e.pointerId); mexe(e); });
    el.addEventListener('pointermove', e => { if (man[flag]) mexe(e); });
    const solta = () => { man[flag] = false; if (flag === 'arrDir') man.dir = 0; else man.vel = 0; mostraMan(); };
    el.addEventListener('pointerup', solta); el.addEventListener('pointercancel', solta);
  }
  const lim = (v, a, b) => Math.max(a, Math.min(b, v));
  trilho('trk-dir', 'arrDir', (r, e) => { man.dir = lim((e.clientX - r.left - r.width / 2) / (r.width / 2 - 26), -1, 1) * smax(); });
  trilho('trk-vel', 'arrVel', (r, e) => { man.vel = lim(-(e.clientY - r.top - r.height / 2) / (r.height / 2 - 26), -0.5, 1); });
  const TECLAS = { ArrowUp: 'f', KeyW: 'f', ArrowDown: 't', KeyS: 't', ArrowLeft: 'e', KeyA: 'e', ArrowRight: 'd', KeyD: 'd' };
  addEventListener('keydown', e => { if (man.on && TECLAS[e.code] && e.target.tagName !== 'INPUT') { e.preventDefault(); man.teclas.add(TECLAS[e.code]); } });
  addEventListener('keyup', e => { if (TECLAS[e.code]) man.teclas.delete(TECLAS[e.code]); });
  addEventListener('blur', () => man.teclas.clear());
  setInterval(() => {
    if (!man.on) return;
    const k = man.teclas;
    if (!man.arrDir) man.dir = ((k.has('d') ? 1 : 0) - (k.has('e') ? 1 : 0)) * smax();
    if (!man.arrVel) man.vel = (k.has('f') ? 1 : 0) - (k.has('t') ? 0.5 : 0);
    mostraMan();
    fonte.enviar({ t: 'man', vel: +man.vel.toFixed(2), dir: +man.dir.toFixed(1) });
  }, 50);

  // ---------- menu da câmera ----------
  // Fundo: Câmera ligada = foto; desligada = imagem do filtro (fundo preto).
  // Por cima: Linhas e Caminho previsto, sempre escolhíveis.
  const modo = () => st.cam ? 'foto' : 'filtro';
  function pedeImagem() { st.img = {}; fonte.enviar({ t: 'img', v: modo() }); }
  function menu() {
    $('bt-cam').setAttribute('aria-checked', st.cam);
    $('bt-lin').setAttribute('aria-pressed', st.linhas); $('bt-mapa').setAttribute('aria-pressed', st.mapa); $('bt-caminho').setAttribute('aria-pressed', st.caminho);
  }
  const acao = {
    'bt-cam': () => { st.cam = !st.cam; pedeImagem(); },
    'bt-lin': () => { st.linhas = !st.linhas; },
    'bt-caminho': () => { st.caminho = !st.caminho; },
    'bt-mapa': () => { st.mapa = !st.mapa; guarda(); },
  };
  // preferências do mini mapa ficam guardadas neste navegador
  function guarda() { try { localStorage.setItem('painel-mapa', JSON.stringify({ on: st.mapa, esc: st.mapaEsc })); } catch (e) {} }
  try { const m = JSON.parse(localStorage.getItem('painel-mapa')); if (m) { st.mapa = !!m.on; st.mapaEsc = Math.max(0.45, Math.min(1, +m.esc || 1)); } } catch (e) {}
  for (const id in acao) $(id).addEventListener('click', () => { acao[id](); menu(); });
  menu();

  { // menu hambúrguer
    const bt = $('menu-bt'), mn = $('menu');
    const abre = on => { mn.classList.toggle('aberto', on); bt.setAttribute('aria-expanded', on); };
    bt.addEventListener('click', e => { e.stopPropagation(); abre(!mn.classList.contains('aberto')); });
    mn.addEventListener('click', e => e.stopPropagation());
    document.addEventListener('click', () => abre(false));
    addEventListener('keydown', e => { if (e.key === 'Escape') abre(false); });
  }

  // ---------- desenho da câmera ----------
  const cv = $('cv'), g = cv.getContext('2d');
  function ajustaTamanho(c) {
    const r = devicePixelRatio || 1, w = Math.round(c.clientWidth * r), h = Math.round(c.clientHeight * r);
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    return r;
  }
  function encaixe(W, H, aw, ah) { const s = Math.min(W / aw, H / ah); return { s, ox: (W - aw * s) / 2, oy: (H - ah * s) / 2, w: aw * s, h: ah * s }; }

  // caminho que o carro vai fazer com a direção atual (arco do modelo de bicicleta)
  function arco() {
    const c = st.cfg.carro, dir = st.tel ? st.tel.dir : 0, k = Math.tan(dir * Math.PI / 180) / c.entre_eixos, pts = [];
    for (let t = 0; t <= 180; t += 4) {
      const fr = Math.abs(k) < 1e-6 ? t : Math.sin(k * t) / k, la = Math.abs(k) < 1e-6 ? 0 : (1 - Math.cos(k * t)) / k;
      pts.push([la, fr - c.cam_frente]);
    }
    return pts;
  }

  function desenha() {
    requestAnimationFrame(desenha);
    const r = ajustaTamanho(cv), W = cv.width, Hh = cv.height;
    g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#050607'; g.fillRect(0, 0, W, Hh);
    if (!st.cfg) return;
    const cima = st.cima, verLinhas = st.linhas;
    const Y0 = -28, Y1 = 155, X0 = -100, X1 = 100;
    const [iw, ih] = st.cfg.img;
    const R = cima ? encaixe(W, Hh, X1 - X0, Y1 - Y0) : encaixe(W, Hh, iw, ih);
    // função de transformação chão -> tela
    const P = cima ? (x, y) => [R.ox + (x - X0) * R.s, R.oy + (Y1 - y) * R.s]
      : (x, y) => { const p = projetar(x, y); return p && [R.ox + p[0] * R.s, R.oy + p[1] * R.s]; };
    g.save(); g.beginPath(); g.rect(R.ox, R.oy, R.w, R.h); g.clip();
    g.fillStyle = cima ? '#000' : '#1a1d22'; g.fillRect(R.ox, R.oy, R.w, R.h);   // chão (lona)
    if (!cima) {                                                 // céu/parede acima do horizonte
      g.beginPath(); g.moveTo(R.ox, R.oy);
      for (let x = -3000; x <= 3000; x += 50) { const p = P(x, 900); if (p) g.lineTo(p[0], p[1]); }
      g.lineTo(R.ox + R.w, R.oy); g.closePath(); g.fillStyle = '#2c3138'; g.fill();
    }

    const img = cima ? st.img[2] : st.img[1];
    if (img) {
      if (cima) { const b = st.cfg.bird, a = P(b.x[0], b.y[1]), z = P(b.x[1], b.y[0]); g.drawImage(img, a[0], a[1], z[0] - a[0], z[1] - a[1]); }
      else g.drawImage(img, R.ox, R.oy, R.w, R.h);
    }
    // grade do chão a cada 10/20 cm
    if (!img) {
      g.strokeStyle = '#30353e'; g.lineWidth = r;
      const passo = cima ? 10 : 20;
      for (let x = X0; x <= X1; x += passo) linha([...Array(30)].map((_, i) => [x, 5 + i * 10]), P);
      for (let y = 10; y <= 300; y += passo) linha([...Array(41)].map((_, i) => [X0 * 1.5 + i * 7.5, y]), P);
      {
        g.fillStyle = COR.mu; g.font = `${13 * r}px system-ui`; g.textAlign = 'center';
        g.fillText('Esperando imagem…', R.ox + R.w / 2, R.oy + 22 * r);
      }
    }
    if (cima) { // réguas e o carro
      g.fillStyle = COR.mu; g.font = `${12 * r}px system-ui`; g.textAlign = 'left';
      for (let y = 50; y <= 150; y += 50) { const p = P(X0, y); g.fillText(y + ' cm', p[0] + 4 * r, p[1] + 14 * r); }
      const c = st.cfg.carro, a = P(-c.largura / 2, 0), z = P(c.largura / 2, Y0);
      g.fillStyle = '#3a404a'; g.fillRect(a[0], a[1], z[0] - a[0], z[1] - a[1]);
      g.fillStyle = COR.ink; const cam = P(0, 0); g.beginPath(); g.arc(cam[0], cam[1], 3 * r, 0, 7); g.fill();
    }
    const det = st.det;
    // caminho previsto pela direção
    if (st.caminho) { g.strokeStyle = COR.ok; g.lineWidth = 2 * r; g.setLineDash([2 * r, 4 * r]); linha(arco(), P); g.setLineDash([]); }
    if (det && verLinhas) {
      // linhas E / C / D
      for (const id of ['E', 'C', 'D']) {
        const l = det.L[id]; if (!l) continue;
        const pts = []; for (let y = l.y[0]; y <= l.y[1]; y += 2) pts.push([avalia(l.p, y), y]);
        g.globalAlpha = 0.35 + 0.65 * l.q; g.strokeStyle = COR[id]; g.lineWidth = 3.5 * r;
        g.setLineDash(l.tipo === 'tracejada' ? [12 * r, 8 * r] : []); g.lineCap = 'round';
        linha(pts, P); g.setLineDash([]);
        const topo = P(avalia(l.p, l.y[1]), l.y[1]);
        if (topo) { g.fillStyle = COR[id]; g.font = `bold ${14 * r}px system-ui`; g.textAlign = 'center'; g.fillText(id, topo[0], topo[1] - 8 * r); }
        g.globalAlpha = 1;
      }
      if (!Object.keys(det.L).length) { g.fillStyle = css('--warn'); g.font = `600 ${15 * r}px system-ui`; g.textAlign = 'center'; g.fillText('Nenhuma linha detectada', R.ox + R.w / 2, R.oy + R.h / 2); }
    }
    g.restore();
    // mini mapa 3D no canto de baixo à esquerda (pode diminuir puxando o canto de cima à direita)
    st.mm = null;
    if (st.mapa) {
      const max = Math.min(R.w * 0.42, 340 * r), mw = Math.round(max * st.mapaEsc), mh = Math.round(mw * 0.72), mx = 8 * r, my = Hh - mh - 8 * r;
      g.save(); g.translate(mx, my); g.beginPath(); g.roundRect(0, 0, mw, mh, 10 * r); g.clip();
      Vista3D.desenha(g, mw, mh, r, st, COR);
      g.restore(); g.strokeStyle = 'rgba(255,255,255,.25)'; g.lineWidth = 1.5 * r; g.beginPath(); g.roundRect(mx, my, mw, mh, 10 * r); g.stroke();
      g.strokeStyle = 'rgba(255,255,255,.6)'; g.lineWidth = 1.5 * r; g.beginPath();           // alça de redimensionar
      for (const k of [6, 11]) { g.moveTo(mx + mw - k * r, my + 3 * r); g.lineTo(mx + mw - 3 * r, my + k * r); }
      g.stroke();
      st.mm = { x: mx / r, y: my / r, w: mw / r, h: mh / r, max: max / r };
    }
    // mostradores redondos nos cantos do canvas
    if (st.tel) hud(W, Hh, r);
    desenhaGrafico($('g1'), st.hist, { sim: true, min: 10, cor: COR.acc, un: ' cm', d: 1 });
    desenhaGrafico($('g2'), st.histV, { de: 0, ate: 0.3, ticks: [0, 0.1, 0.2, 0.3], cor: COR.g2, un: ' m/s', d: 2 });
    const ue = st.hist.at(-1), uv = st.histV.at(-1);
    $('g-err').textContent = ue ? fmt(ue[1], 1, true) + ' cm' : '—';
    $('g-vel').textContent = uv ? fmt(uv[1], 2) + ' m/s' : '—';
  }
  // ---------- mostradores (HUD) ----------
  // Anel que enche a partir do topo: para a direita (horário) e/ou para a esquerda (anti-horário).
  function mostrador(cx, cy, R, r, dirFr, esqFr, cor, txt, un, txt2) {
    const T = -Math.PI / 2, w = 3.5 * r;
    g.fillStyle = 'rgba(12,14,17,.82)'; g.beginPath(); g.arc(cx, cy, R, 0, 7); g.fill();
    g.strokeStyle = '#2b3039'; g.lineWidth = w; g.beginPath(); g.arc(cx, cy, R - w / 2 - r, 0, 7); g.stroke();
    g.strokeStyle = cor; g.lineCap = 'round';
    if (dirFr > 0.005) { g.beginPath(); g.arc(cx, cy, R - w / 2 - r, T, T + Math.min(2, dirFr) * Math.PI); g.stroke(); }
    if (esqFr > 0.005) { g.beginPath(); g.arc(cx, cy, R - w / 2 - r, T - Math.min(1, esqFr) * Math.PI, T); g.stroke(); }
    g.lineCap = 'butt';
    g.fillStyle = COR.ink; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `700 ${(txt2 ? 9.5 : 12) * r}px system-ui`;
    if (txt2) { g.fillText(txt, cx - R * 0.32, cy - 2 * r); g.fillText(txt2, cx + R * 0.32, cy - 2 * r); g.fillStyle = '#3a404a'; g.fillRect(cx - 0.5 * r, cy - 7 * r, r, 10 * r); }
    else g.fillText(txt, cx, cy - 2 * r);
    g.fillStyle = COR.mu; g.font = `${8 * r}px system-ui`; g.fillText(un, cx, cy + 9 * r);
    g.textBaseline = 'alphabetic';
  }
  function hud(W, H, r) {
    st.hb = null;
    if (st.hudMin) return;
    const t = st.tel, c = st.cfg.carro, rr = r * st.hudEsc, R = 22 * rr, m = 8 * r, topo = 44 * r, passo = 2 * R + 6 * rr;
    const vmax = c.vmax || 0.3, rmax = c.rpm_max || 80, dir = t.dir / (c.servo_max || 30);
    // coluna no canto de cima à esquerda: velocidade, direção, rodas
    mostrador(m + R, topo + R, R, rr, 2 * t.vel / vmax, 0, COR.acc, fmt(t.vel, 2), 'm/s');
    mostrador(m + R, topo + R + passo, R, rr, Math.max(0, dir), Math.max(0, -dir), '#3d8bff', fmt(t.dir, 0, true) + '°', 'dir.');
    mostrador(m + R, topo + R + 2 * passo, R, rr, t.rpm[1] / rmax, t.rpm[0] / rmax, '#3d8bff', String(t.rpm[0]), 'RPM', String(t.rpm[1]));
    // alça de redimensionar no canto de baixo à esquerda da coluna
    const baixo = topo + 2 * R + 2 * passo + 4 * r;
    g.strokeStyle = 'rgba(255,255,255,.6)'; g.lineWidth = 1.5 * r; g.beginPath();
    for (const k of [5, 10]) { g.moveTo(m, baixo - k * r); g.lineTo(m + k * r, baixo); }
    g.stroke();
    st.hb = { x: m / r, y: baixo / r, topo: topo / r, base: (baixo - topo) / r / st.hudEsc };
  }
  // mostradores: minimizar no botão; tamanho na alça (de 60% até +15%)
  const HUD_MIN = 0.6, HUD_MAX = 1.15;
  function salvaHud() { try { localStorage.setItem('painel-hud', JSON.stringify({ esc: st.hudEsc, min: st.hudMin })); } catch (e) {} }
  {
    try { const h = JSON.parse(localStorage.getItem('painel-hud')); if (h) { st.hudEsc = Math.max(HUD_MIN, Math.min(HUD_MAX, +h.esc || 1)); st.hudMin = !!h.min; } } catch (e) {}
    const atual = () => { $('hud-min').setAttribute('aria-expanded', !st.hudMin); $('hud-min').title = st.hudMin ? 'Mostrar mostradores' : 'Esconder mostradores'; };
    $('hud-min').addEventListener('click', () => { st.hudMin = !st.hudMin; salvaHud(); atual(); });
    atual();
  }

  function linha(pts, P) {
    g.beginPath(); let aberto = false;
    for (const [x, y] of pts) { const p = P(x, y); if (!p) { aberto = false; continue; } aberto ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]); aberto = true; }
    g.stroke();
  }

  { // arrastar as alças: mini mapa (canto de cima à direita) e mostradores (canto de baixo à esquerda)
    let arr = null;
    const alcaMapa = e => st.mm && e.offsetX > st.mm.x + st.mm.w - 22 && e.offsetX < st.mm.x + st.mm.w + 4 && e.offsetY > st.mm.y - 4 && e.offsetY < st.mm.y + 22;
    const alcaHud = e => st.hb && e.offsetX > st.hb.x - 6 && e.offsetX < st.hb.x + 18 && e.offsetY > st.hb.y - 18 && e.offsetY < st.hb.y + 6;
    cv.addEventListener('pointerdown', e => {
      arr = alcaHud(e) ? 'hud' : alcaMapa(e) ? 'mapa' : null;
      if (arr) { cv.setPointerCapture(e.pointerId); e.preventDefault(); }
    });
    cv.addEventListener('pointermove', e => {
      if (arr === 'mapa' && st.mm) st.mapaEsc = Math.max(0.45, Math.min(1, (e.offsetX - st.mm.x) / st.mm.max));
      if (arr === 'hud' && st.hb) st.hudEsc = Math.max(HUD_MIN, Math.min(HUD_MAX, (e.offsetY - st.hb.topo) / st.hb.base));
      cv.style.cursor = arr === 'hud' || (!arr && alcaHud(e)) ? 'nesw-resize' : arr === 'mapa' || alcaMapa(e) ? 'nesw-resize' : '';
    });
    cv.addEventListener('pointerup', () => { if (arr === 'mapa') guarda(); if (arr === 'hud') salvaHud(); arr = null; });
    cv.style.touchAction = 'none';
  }

  // ---------- gráficos (últimos 20 s) ----------
  const mouse = {};
  for (const id of ['g1', 'g2']) {
    const c = $(id);
    c.addEventListener('pointermove', e => { mouse[id] = e.offsetX; });
    c.addEventListener('pointerleave', () => { delete mouse[id]; });
  }
  function desenhaGrafico(c, dados, o) {
    const r = ajustaTamanho(c), W = c.width, H = c.height, x = c.getContext('2d');
    x.clearRect(0, 0, W, H);
    if (!dados.length) return;
    const agora = dados.at(-1)[0];
    let lo = o.de, hi = o.ate;
    if (o.sim) { const m = Math.max(o.min, ...dados.map(d => Math.abs(d[1]))); hi = Math.ceil(m / 5) * 5; lo = -hi; }
    const esq = 44 * r, dir = 8 * r, cima = 6 * r, baixo = 18 * r;
    const X = t => esq + (t - (agora - JANELA)) / JANELA * (W - esq - dir), Y = v => cima + (hi - v) / (hi - lo) * (H - cima - baixo);
    x.font = `${12 * r}px system-ui`; x.fillStyle = COR.mu; x.strokeStyle = COR.ln; x.lineWidth = r;
    const ticks = o.ticks || [lo, 0, hi];
    x.textAlign = 'right'; x.textBaseline = 'middle';
    for (const v of ticks) { x.beginPath(); x.moveTo(esq, Y(v)); x.lineTo(W - dir, Y(v)); x.stroke(); x.fillText(fmt(v, o.d > 1 ? 1 : 0), esq - 6 * r, Y(v)); }
    x.textAlign = 'center'; x.textBaseline = 'alphabetic';
    for (const s of [-20, -10, 0]) x.fillText(s ? s + ' s' : 'agora', Math.min(W - 22 * r, Math.max(esq + 14 * r, X(agora + s))), H - 3 * r);
    x.strokeStyle = o.cor; x.lineWidth = 2 * r; x.lineJoin = 'round'; x.beginPath();
    dados.forEach(([t, v], i) => i ? x.lineTo(X(t), Y(v)) : x.moveTo(X(t), Y(v))); x.stroke();
    const mx = mouse[c.id];
    if (mx !== undefined) { // dica ao passar o mouse
      const tm = agora - JANELA + (mx * r - esq) / (W - esq - dir) * JANELA;
      let b = dados[0]; for (const d of dados) if (Math.abs(d[0] - tm) < Math.abs(b[0] - tm)) b = d;
      const px = X(b[0]), py = Y(b[1]);
      x.strokeStyle = COR.mu; x.lineWidth = r; x.beginPath(); x.moveTo(px, cima); x.lineTo(px, H - baixo); x.stroke();
      x.fillStyle = o.cor; x.strokeStyle = '#14171c'; x.lineWidth = 2 * r; x.beginPath(); x.arc(px, py, 4.5 * r, 0, 7); x.fill(); x.stroke();
      const txt = fmt(b[1], o.d, o.sim) + o.un + ' · ' + fmt(b[0] - agora, 1) + ' s';
      x.font = `600 ${12 * r}px system-ui`; const tw = x.measureText(txt).width + 12 * r, bx = Math.min(W - tw - 2, Math.max(esq, px - tw / 2));
      x.fillStyle = '#2a2f37'; x.fillRect(bx, cima, tw, 20 * r); x.fillStyle = COR.ink; x.textAlign = 'left'; x.textBaseline = 'middle'; x.fillText(txt, bx + 6 * r, cima + 10 * r);
      x.textBaseline = 'alphabetic';
    }
  }

  fonte.iniciar();
  requestAnimationFrame(desenha);
}

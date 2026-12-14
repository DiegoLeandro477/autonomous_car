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

  const st = { cfg: null, det: null, tel: null, cam: false, linhas: false, caminho: false, mapa: true, mapaEsc: 1, mm: null, hudEsc: 1, hudMin: false, cima: false, img: {}, log: [], sis: null };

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
    rede.bytes += JSON.stringify(m).length;   // para mostrar quanto o P4 está mandando (KB/s)
    if (m.t === 'cfg') { st.cfg = m; Object.assign(m.carro, carroAj); pedeImagem(); }
    else if (m.t === 'params') { montaAjustes(m); for (const g of m.grupos) for (const it of g.itens) aplicaCarro(it.k, it.v); }
    else if (m.t === 'par_ok') { const it = aj.itens[m.k]; if (it) { it.v = m.v; mostraValor(it); marcas(); } aplicaCarro(m.k, m.v); }
    else if (m.t === 'gravado') gravado(m);
    else if (m.t === 'det') {
      st.det = m;
      if (st.cfg) Vista3D.atualiza(m, st.cfg);
    } else if (m.t === 'tel') { st.tel = m; atualizaStatus(); }
    else if (m.t === 'sis') sistema(m);
    else if (m.t === 'pong') rede.ping = performance.now() - m.n;
    else if (m.t === 'log') { st.log.push(m); if (st.log.length > 300) st.log.shift(); atualizaLog(); }
  };
  fonte.aoQuadro = async blob => {
    rede.bytes += blob.size;
    const tipo = new Uint8Array(await blob.slice(0, 1).arrayBuffer())[0];
    try {
      const bmp = await createImageBitmap(blob.slice(1, blob.size, 'image/jpeg'));
      if (st.img[tipo]) st.img[tipo].close?.();
      st.img[tipo] = bmp;
    } catch (e) { /* quadro corrompido: ignora */ }
  };

  // ---------- status ----------
  const fmt = (v, d = 1, sinal) => v === undefined || v === null ? '—' : (sinal && v > 0 ? '+' : '') + v.toFixed(d).replace('.', ',');
  function atualizaStatus() {
    const t = st.tel, e = $('est'), nomes = { rodando: 'Rodando', parado: 'Parado', emergencia: 'EMERGÊNCIA' };
    e.className = 'chip est ' + t.est; e.querySelector('b').textContent = nomes[t.est] || t.est;
    const bi = $('b-ini'), rod = t.est === 'rodando'; bi.innerHTML = rod ? '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor"/></svg>Parar' : '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/></svg>Iniciar'; bi.className = rod ? 'para' : 'go';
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
  // ---------- log no estilo Terminal do Mac: o mais novo embaixo, rola sozinho se você estiver no fim ----------
  const TAG = { info: 'info', aviso: 'aviso', erro: 'erro' };
  const hora = ms => { const s = Math.floor(ms / 1000); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };
  // "Last login: Mon Dec 14 00:03:40 on ttys000", igual ao Terminal do Mac
  const inicio = (() => { const d = new Date(), p2 = n => String(n).padStart(2, '0');
    return `${d.toLocaleDateString('en-US', { weekday: 'short' })} ${d.toLocaleDateString('en-US', { month: 'short' })} ${d.getDate()} ${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`; })();
  function atualizaLog() {
    const el = $('s-log'), noFim = el.scrollHeight - el.scrollTop - el.clientHeight < 24;
    el.innerHTML = `<li class="sis">Last login: ${esc(inicio)} on ttys000</li>` +
      st.log.map(m => `<li class="${esc(m.nivel)}"><time>[${hora(m.ms)}]</time> <b>${esc(TAG[m.nivel] || m.nivel)}</b> ${esc(m.txt)}</li>`).join('') +
      `<li class="pr">p4@carro ~ % <i class="cursor"></i></li>`;
    if (noFim) el.scrollTop = el.scrollHeight;
  }
  atualizaLog();
  // bolinhas da janela: vermelha limpa, amarela minimiza, verde abre em tela cheia (Esc volta)
  $('t-limpa').addEventListener('click', () => { st.log.length = 0; atualizaLog(); });
  $('t-min').addEventListener('click', () => { const t = $('term'); t.classList.remove('max'); t.classList.toggle('min'); });
  $('t-max').addEventListener('click', () => { const t = $('term'); t.classList.remove('min'); t.classList.toggle('max'); $('s-log').scrollTop = 1e9; });
  addEventListener('keydown', ev => { if (ev.key === 'Escape') $('term').classList.remove('max'); });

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
    carro: '<path d="M3 15l2-6a2 2 0 0 1 2-1.4h10a2 2 0 0 1 2 1.4l2 6v3H3z"/><circle cx="7.5" cy="18" r="1.8"/><circle cx="16.5" cy="18" r="1.8"/><path d="M5 13h14"/>',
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

  // ---------- Sistema (bottom-left): saúde do P4 ----------
  // O P4 manda {"t":"sis"} 1 vez por segundo. A página mede sozinha o ping e quantos KB/s chegam.
  const rede = { bytes: 0, taxa: null, ping: null };
  setInterval(() => { rede.taxa = rede.bytes / 1024; rede.bytes = 0; if (st.sis) sistema(st.sis, true); }, 1000);
  setInterval(() => fonte.enviar({ t: 'ping', n: performance.now() }), 2000);
  // medidas do carro: parâmetros "carro.xxx" do Ajustes também valem para o desenho (mini mapa, caminho previsto)
  const carroAj = {};
  function aplicaCarro(k, v) {
    if (!String(k).startsWith('carro.')) return;
    carroAj[k.slice(6)] = +v;
    if (st.cfg) Object.assign(st.cfg.carro, carroAj);
  }
  const kb = b => b >= 1048576 ? fmt(b / 1048576, 1) + ' MB' : Math.round(b / 1024) + ' KB';
  const tempo = s => s < 60 ? s + ' s' : s < 3600 ? Math.floor(s / 60) + ' min' : Math.floor(s / 3600) + ' h ' + Math.floor(s % 3600 / 60) + ' min';
  const barra = (f, cls = '') => `<i class="bar ${cls}"><i style="width:${Math.max(0, Math.min(100, f * 100)).toFixed(1)}%"></i></i>`;
  const nivel = (f, a, b) => f >= b ? 'crit' : f >= a ? 'warn' : '';
  // mini gráficos dos cards (últimos 60 s). Obs.: não pode chamar "linha": já existe uma linha() no desenho da câmera.
  const hist = { cpu0: [], cpu1: [], ram: [], temp: [] };
  const guardaH = (k, v) => { hist[k].push(v); if (hist[k].length > 60) hist[k].shift(); };
  function area(h, lo, hi, id) {
    if (h.length < 2) return '<svg class="spark" aria-hidden="true"></svg>';
    const n = Math.max(h.length, 15), X = i => ((i + n - h.length) / (n - 1) * 100).toFixed(2), Y = v => (38 - (Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo) * 34).toFixed(2);
    const l = h.map((v, i) => `${X(i)},${Y(v)}`).join(' ');
    return `<svg class="spark" viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="currentColor" stop-opacity=".45"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></linearGradient></defs><polygon points="${X(0)},40 ${l} 100,40" fill="url(#${id})"/><polyline points="${l}"/></svg>`;
  }
  function anel(f) {   // rosquinha de uso
    const R = 15, C = 2 * Math.PI * R;
    return `<svg class="anel" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="${R}" class="fundo"/><circle cx="20" cy="20" r="${R}" class="uso" stroke-dasharray="${(f * C).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 20 20)"/></svg>`;
  }
  const ICS = {
    cpu: '<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4"/>',
    ram: '<rect x="2" y="7" width="20" height="10" rx="1.5"/><path d="M6 17v3M10 17v3M14 17v3M18 17v3M6 10v4M10 10v4M14 10v4M18 10v4"/>',
    psram: '<path d="M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3zM4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>',
    temp: '<path d="M14 14.8V4a2 2 0 0 0-4 0v10.8a4 4 0 1 0 4 0z"/>',
  };
  const ic = n => `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICS[n]}</svg>`;
  function sistema(m, soRede) {
    st.sis = m;
    const ru = 1 - m.ram.livre / m.ram.total, pu = 1 - m.psram.livre / m.psram.total;
    if (!soRede) { guardaH('cpu0', m.cpu[0]); guardaH('cpu1', m.cpu[1]); guardaH('ram', ru * 100); guardaH('temp', m.temp); }
    $('sis-ver').textContent = `fw ${m.versao} · IDF ${m.idf} · ${m.mhz} MHz · ligado há ${tempo(m.uptime)}`;
    const card = (icone, k, val, graf, sub, cls = '', dica = '', lado = false) =>
      `<div class="card ${cls} ${lado ? 'lado' : ''}" title="${esc(dica)}"><span class="ck">${ic(icone)}${k}</span><div class="cv"><b>${val}</b>${lado ? graf : ''}</div><small>${sub}</small>${lado ? '' : graf}</div>`;
    const tmin = Math.min(...hist.temp), tmax = Math.max(...hist.temp);
    $('sis-cards').innerHTML =
      m.cpu.map((v, i) => card('cpu', `CPU ${i}`, Math.round(v) + '<em>%</em>', area(hist['cpu' + i], 0, Math.max(25, ...hist['cpu' + i]) * 1.25, 'gc' + i), i ? 'câmera e detecção' : 'Wi-Fi e envio', nivel(v / 100, 0.75, 0.9), 'Uso do núcleo no último segundo (100% − IDLE). ' + (i ? 'Núcleo 1: câmera, detecção, controle' : 'Núcleo 0: Wi-Fi, envio, JPEG'))).join('') +
      card('ram', 'RAM', Math.round(ru * 100) + '<em>%</em>', area(hist.ram, Math.min(...hist.ram) - 4, Math.max(...hist.ram) + 4, 'gr'), `${kb(m.ram.livre)} livres`, nivel(ru, 0.8, 0.92), `RAM interna de ${kb(m.ram.total)}. O menor valor livre desde que ligou: ${kb(m.ram.min)}`) +
      card('psram', 'PSRAM', Math.round(pu * 100) + '<em>%</em>', anel(pu), `${kb(m.psram.livre)} livres`, nivel(pu, 0.85, 0.95), `Memória externa de ${kb(m.psram.total)}: quadros da câmera e JPEG`, true) +
      card('temp', 'Chip', fmt(m.temp, 1) + '<em>°C</em>', area(hist.temp, Math.min(tmin - 2, 40), Math.max(tmax + 2, 60), 'gt'), m.temp >= 85 ? 'quente demais!' : m.temp >= 70 ? 'esquentando' : `mín ${fmt(tmin, 1)} · máx ${fmt(tmax, 1)}`, nivel(m.temp / 100, 0.7, 0.85), 'Sensor de temperatura dentro do chip');
    const tar = [...m.tarefas].sort((a, b) => b.cpu - a.cpu), mx = Math.max(10, ...tar.map(t => t.cpu));
    $('sis-tar').tBodies[0].innerHTML = tar.map(t => {
      const pouca = t.pilha < 512;
      return `<tr><td>${esc(t.nome)}</td><td class="nu">${t.core < 0 ? '—' : t.core}</td><td class="cpu">${barra(t.cpu / mx)}<span>${fmt(t.cpu, 1)}%</span></td><td class="nu ${pouca ? 'crit' : ''}" ${pouca ? 'title="Pilha quase cheia: aumente o tamanho dessa thread"' : ''}>${pouca ? '⚠ ' : ''}${t.pilha} B</td></tr>`;
    }).join('');
    const w = m.wifi, sinal = w.rssi >= -55 ? 4 : w.rssi >= -65 ? 3 : w.rssi >= -75 ? 2 : 1, t = st.tel || {};
    const barras = `<span class="sinal s${sinal}" aria-hidden="true"><i></i><i></i><i></i><i></i></span>`;
    const item = (k, v, cls = '') => `<dt>${k}</dt><dd class="${cls}">${v}</dd>`;
    $('sis-con').innerHTML =
      item('Endereço', `${esc(w.ip)}`) +
      item('Wi-Fi', `${esc(w.ssid)} · canal ${w.canal} · ${w.modo === 'ap' ? 'rede do carro' : 'rede da casa'}`) +
      item('Sinal', `${barras}${w.rssi} dBm`) +
      item('Ping', rede.ping === null ? '—' : Math.round(rede.ping) + ' ms', rede.ping > 100 ? 'warn' : '') +
      item('Recebendo', rede.taxa === null ? '—' : fmt(rede.taxa, 1) + ' KB/s') +
      item('Câmera', (t.fps ?? '—') + ' qps · detecção ' + fmt(t.det_ms, 1) + ' ms') +
      item('Navegadores', w.clientes) +
      item('Último reset', esc(m.reset), m.reset === 'brownout' ? 'crit' : '');
  }
  // aparência do carro no mini mapa (só visual: fica guardada neste navegador, o P4 não sabe)
  const CORES = [['Vinho', '#8c1c3c'], ['Branco', '#e4e7ec'], ['Vermelho', '#d8333a'], ['Azul', '#2f7dd1'], ['Amarelo', '#f2c230'], ['Verde', '#2bb673'], ['Preto', '#2a2d33']];
  const NOMES_MOD = { padrao: 'Padrão', esportivo: 'Esportivo', aberto: 'Chassi aberto', importado: 'Importado' };
  try { st.ap = { cor: '#e4e7ec', mod: 'padrao', ...JSON.parse(localStorage.getItem('painel-carro')) }; } catch (e) { st.ap = { cor: '#e4e7ec', mod: 'padrao' }; }
  $('ap-cores').innerHTML = CORES.map(([n, c]) => `<button role="radio" data-c="${c}" title="${n}" aria-label="${n}" style="--c:${c}"></button>`).join('') +
    `<label class="outra" title="Outra cor"><input type="color" id="ap-cor" aria-label="Outra cor"></label>`;
  function mostraAp() {
    const inf = Vista3D.info();
    if (st.ap.mod === 'importado' && !inf) st.ap.mod = 'padrao';
    for (const b of $('ap-cores').querySelectorAll('button')) b.setAttribute('aria-checked', b.dataset.c === st.ap.cor);
    $('ap-cor').value = st.ap.cor; $('ap-cor').parentElement.classList.toggle('on', !CORES.some(c => c[1] === st.ap.cor));
    for (const b of $('ap-mod').querySelectorAll('button')) b.setAttribute('aria-checked', b.dataset.m === st.ap.mod);
    $('ap-imp-bt').disabled = !inf;
    $('ap-imp-bts').hidden = !inf;
    $('ap-info').textContent = inf ? `${inf.nome}: ${inf.n} triângulos${inf.orig > inf.n ? ` (simplificado de ${inf.orig})` : ''}. Encaixado nas medidas do Carro físico.` : 'Nenhum modelo importado. Ele é encaixado nas medidas do Carro físico.';
    $('ap-resumo').innerHTML = `<i style="background:${esc(st.ap.cor)}"></i>${NOMES_MOD[st.ap.mod]}`;
    try { localStorage.setItem('painel-carro', JSON.stringify(st.ap)); } catch (e) {}
  }
  $('ap-cores').addEventListener('click', ev => { const b = ev.target.closest('button'); if (b) { st.ap.cor = b.dataset.c; mostraAp(); } });
  $('ap-cor').addEventListener('input', ev => { st.ap.cor = ev.target.value; mostraAp(); });
  $('ap-mod').addEventListener('click', ev => { const b = ev.target.closest('button'); if (b && !b.disabled) { st.ap.mod = b.dataset.m; mostraAp(); } });
  $('ap-arq').addEventListener('change', async ev => {
    const f = ev.target.files[0]; if (!f) return;
    try {
      Vista3D.importa(/\.stl$/i.test(f.name) ? await f.arrayBuffer() : await f.text(), f.name);
      st.ap.mod = 'importado';
    } catch (e) { $('ap-info').textContent = 'Não consegui ler: ' + e.message; ev.target.value = ''; return; }
    ev.target.value = ''; mostraAp();
  });
  $('ap-gz').addEventListener('click', () => { Vista3D.gira('z'); });
  $('ap-gx').addEventListener('click', () => { Vista3D.gira('x'); });
  $('ap-rm').addEventListener('click', () => { Vista3D.remove(); mostraAp(); });
  // janela com a prévia: arrastar gira, roda do mouse aproxima; gira sozinha até você mexer
  const pv = { yaw: 35, pitch: 22, dist: 58, auto: true, arr: null, raf: 0 };
  function previa() {
    if ($('jan-carro').hidden) return;
    const c = $('jc-cv'), r = ajustaTamanho(c);
    if (pv.auto) pv.yaw += 0.35;
    Vista3D.previa(c.getContext('2d'), c.width, c.height, r, st, pv.yaw, pv.pitch, pv.dist);
    pv.raf = requestAnimationFrame(previa);
  }
  $('bt-carro').addEventListener('click', () => { $('jan-carro').hidden = false; pv.auto = true; cancelAnimationFrame(pv.raf); previa(); $('jc-x').focus(); });
  const fechaCarro = () => { $('jan-carro').hidden = true; cancelAnimationFrame(pv.raf); };
  $('jc-x').addEventListener('click', fechaCarro);
  $('jan-carro').addEventListener('click', ev => { if (ev.target === ev.currentTarget) fechaCarro(); });
  addEventListener('keydown', ev => { if (ev.key === 'Escape' && !$('jan-carro').hidden) fechaCarro(); });
  const jc = $('jc-cv'); jc.style.touchAction = 'none';
  jc.addEventListener('pointerdown', ev => { pv.auto = false; pv.arr = [ev.clientX, ev.clientY]; jc.setPointerCapture(ev.pointerId); });
  jc.addEventListener('pointermove', ev => {
    if (!pv.arr) return;
    pv.yaw -= (ev.clientX - pv.arr[0]) * 0.5; pv.pitch = Math.max(3, Math.min(85, pv.pitch + (ev.clientY - pv.arr[1]) * 0.4));
    pv.arr = [ev.clientX, ev.clientY];
  });
  for (const e of ['pointerup', 'pointercancel']) jc.addEventListener(e, () => { pv.arr = null; });
  jc.addEventListener('wheel', ev => { ev.preventDefault(); pv.auto = false; pv.dist = Math.max(30, Math.min(200, pv.dist * (ev.deltaY > 0 ? 1.1 : 0.9))); }, { passive: false });
  mostraAp();

  fonte.iniciar();
  requestAnimationFrame(desenha);
}

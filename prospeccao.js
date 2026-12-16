/* ══════════════════════════════════════════════════
   PROSPECÇÃO — lista do Muse com a mensagem do script PC 2027
   Tabela: prospeccao_perfis. A Jéssica pede a lista ao Muse e manda ao
   Claude, que grava aqui já com a mensagem personalizada. A Amanda abre
   o perfil, decide se é qualificado, copia, envia e marca. Os follow-ups
   de 24h e 72h do script aparecem sozinhos.
   ══════════════════════════════════════════════════ */
(function () {
  const BASE = 'https://lnfghtlrzoioaotamzvy.supabase.co';
  const ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImxuZmdodGxyem9pb2FvdGFtenZ5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzY3MDg5MTMsImV4cCI6MjA5MjI4NDkxM30.lNHckve8P--rp9axdwZ6v6zTl4LLnk-1xY_kJS3wfFo';
  const H = { apikey: ANON, Authorization: 'Bearer ' + ANON, 'Content-Type': 'application/json' };

  const MOTIVOS = ['Estrutura maior que o nosso público', 'Fora do perfil', 'Perfil parado', 'Já conversamos antes', 'Outro'];
  const DIA = 864e5;

  let perfis = [];
  let aba = 'enviar'; // enviar | followups | conversa | resultados
  let descartando = null;
  let editando = null;

  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const root = () => document.getElementById('prRoot');
  const usuaria = () => { try { return (JSON.parse(localStorage.getItem('js_auth_session')) || {}).email || ''; } catch (e) { return ''; } };
  const hojeLocal = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
  const diaLocal = iso => { if (!iso) return ''; const d = new Date(iso); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
  const fmt = ymd => { if (!ymd) return ''; const [y, m, d] = ymd.split('-'); return d + '/' + m; };
  const P = id => perfis.find(p => p.id === id);

  async function api(path, opts = {}) {
    const r = await fetch(BASE + '/rest/v1/' + path, Object.assign({ headers: H }, opts));
    if (!r.ok) throw new Error('HTTP ' + r.status + ': ' + (await r.text()));
    return r.status === 204 ? null : r.json().catch(() => null);
  }
  async function salvar(id, campos) {
    await api('prospeccao_perfis?id=eq.' + id, { method: 'PATCH', body: JSON.stringify(campos) });
    Object.assign(P(id), campos);
  }

  // Qual follow-up está pendente para esta lojista (null se nenhum)
  function fuPendente(p) {
    if (p.status !== 'abordado' || !p.abordado_em) return null;
    const desde = Date.now() - new Date(p.abordado_em).getTime();
    if (!p.fu1_enviado_em) return desde >= DIA ? 1 : null;
    if (!p.fu2_enviado_em) return desde >= 3 * DIA ? 2 : null;
    return null;
  }

  function perfilLink(p) {
    return `<a href="https://instagram.com/${esc(p.username)}" target="_blank" rel="noopener">@${esc(p.username)}</a>`;
  }

  function cardEnviar(p) {
    const ed = editando === p.id;
    return `
    <div class="fu-msg">
      <div>
        <div class="fu-nome">${perfilLink(p)} <span class="fu-etapa">${esc(p.nome || '')}</span></div>
        ${p.post_ref_resumo ? `<div class="fu-obj">O que o Muse viu: ${esc(p.post_ref_resumo)}</div>` : ''}
      </div>
      ${ed ? `<textarea class="auto-in auto-ta fu-ta" id="prTa-${p.id}" rows="9">${esc(p.mensagem)}</textarea>`
           : `<div class="fu-texto">${esc(p.mensagem)}</div>`}
      ${descartando === p.id ? `
        <div class="pr-motivos">
          <span class="auto-hint">Por que não é qualificado?</span>
          ${MOTIVOS.map(m => `<button class="btn-sec" onclick="prDescartar('${p.id}', '${esc(m)}')">${esc(m)}</button>`).join('')}
          <button class="btn-sec" onclick="prCancelar()">Cancelar</button>
        </div>` : `
        <div class="auto-actions">
          ${ed ? `<button class="btn-pri" onclick="prSalvarTexto('${p.id}')">Salvar</button><button class="btn-sec" onclick="prCancelar()">Cancelar</button>` : `
          <button class="btn-pri" onclick="prCopiar('${p.id}', 'mensagem', this)">Copiar</button>
          <button class="btn-sec" onclick="prAbordei('${p.id}')">Abordei</button>
          <button class="btn-sec" onclick="prPedirMotivo('${p.id}')">Não qualificado</button>
          <button class="btn-sec" onclick="prEditar('${p.id}')">Editar texto</button>`}
        </div>`}
    </div>`;
  }

  function cardFollow(p, n) {
    return `
    <div class="fu-msg">
      <div>
        <div class="fu-nome">${perfilLink(p)} <span class="fu-etapa">follow-up ${n === 1 ? '24h' : '72h'}</span></div>
        <div class="fu-obj">Abordada em ${fmt(diaLocal(p.abordado_em))}${n === 2 ? ' · 1º follow-up em ' + fmt(diaLocal(p.fu1_enviado_em)) : ''}</div>
      </div>
      <div class="fu-texto">${esc(n === 1 ? p.fu1_texto : p.fu2_texto)}</div>
      <div class="auto-actions">
        <button class="btn-pri" onclick="prCopiar('${p.id}', '${n === 1 ? 'fu1_texto' : 'fu2_texto'}', this)">Copiar</button>
        <button class="btn-sec" onclick="prFuEnviado('${p.id}', ${n})">Enviei</button>
        <button class="btn-sec" onclick="prStatus('${p.id}', 'respondeu')">Ela respondeu</button>
      </div>
    </div>`;
  }

  function viewEnviar() {
    const lista = perfis.filter(p => p.status === 'na_lista');
    if (!lista.length) return '<p class="auto-vazio">Nenhum perfil novo na lista. Quando a Jéssica mandar a próxima lista do Muse, ela aparece aqui.</p>';
    return `<p class="auto-hint" style="margin-bottom:14px">Abre o perfil antes de enviar. Se não for o nosso público, marca "Não qualificado". Espalha os envios pela tarde, não manda tudo em sequência.</p>` +
      lista.map(cardEnviar).join('');
  }

  function viewFollowups() {
    const itens = perfis.map(p => [p, fuPendente(p)]).filter(x => x[1]);
    if (!itens.length) return '<p class="auto-vazio">Nenhum follow-up para hoje.</p>';
    return itens.map(([p, n]) => cardFollow(p, n)).join('');
  }

  function viewConversa() {
    const ab = perfis.filter(p => ['abordado', 'respondeu', 'agendou'].includes(p.status));
    if (!ab.length) return '<p class="auto-vazio">Ninguém abordado ainda.</p>';
    const rot = { abordado: 'Aguardando resposta', respondeu: 'Respondeu', agendou: 'Agendou reunião' };
    const ordem = { respondeu: 0, abordado: 1, agendou: 2 };
    ab.sort((a, b) => ordem[a.status] - ordem[b.status]);
    return `<div class="pr-tabela">${ab.map(p => `
      <div class="pr-linha">
        <div class="pr-quem">${perfilLink(p)}<span>${esc(p.nome || '')}</span></div>
        <div class="pr-sit pr-${p.status}">${rot[p.status]}</div>
        <div class="pr-acoes">
          ${p.status === 'abordado' ? `<button class="btn-sec" onclick="prStatus('${p.id}', 'respondeu')">Respondeu</button>` : ''}
          ${p.status === 'respondeu' ? `<button class="btn-sec" onclick="prStatus('${p.id}', 'agendou')">Agendou</button>` : ''}
          ${p.status !== 'agendou' ? `<button class="btn-sec" onclick="prStatus('${p.id}', 'sem_resposta')">Encerrar</button>` : ''}
        </div>
      </div>`).join('')}</div>`;
  }

  function viewResultados() {
    const h = hojeLocal();
    const absHoje = perfis.filter(p => diaLocal(p.abordado_em) === h).length;
    const fuHoje = perfis.filter(p => diaLocal(p.fu1_enviado_em) === h).length + perfis.filter(p => diaLocal(p.fu2_enviado_em) === h).length;
    const listas = [...new Set(perfis.map(p => p.lista || 'sem lista'))].sort().reverse();
    const linhas = listas.map(l => {
      const ps = perfis.filter(p => (p.lista || 'sem lista') === l);
      const n = s => ps.filter(p => s.includes(p.status)).length;
      const total = ps.length;
      const naoq = n(['nao_qualificado']);
      const abord = ps.filter(p => p.abordado_em).length;
      const resp = n(['respondeu', 'agendou']);
      const ag = n(['agendou']);
      const pct = (a, b) => b ? Math.round(a / b * 100) + '%' : '–';
      return `<tr><td>${l.match(/^\d{4}-/) ? fmt(l) : esc(l)}</td><td>${total}</td><td>${naoq} <span class="pr-pct">${pct(naoq, total)}</span></td><td>${abord}</td><td>${resp} <span class="pr-pct">${pct(resp, abord)}</span></td><td>${ag} <span class="pr-pct">${pct(ag, abord)}</span></td><td>${n(['na_lista'])}</td></tr>`;
    }).join('');
    const motivos = MOTIVOS.map(m => [m, perfis.filter(p => p.status === 'nao_qualificado' && (p.descarte_motivo || '').startsWith(m.split(' ')[0])).length]).filter(x => x[1]);
    return `
      <div class="auto-stats" style="margin-bottom:18px">
        <span><b>${absHoje}</b> abordagens hoje</span><span><b>${fuHoje}</b> follow-ups hoje</span>
        <span class="auto-stats-note">números para o registro diário (PC)</span>
      </div>
      <table class="pr-res">
        <thead><tr><th>Lista</th><th>Perfis</th><th>Não qualificados</th><th>Abordados</th><th>Responderam</th><th>Agendaram</th><th>Faltam</th></tr></thead>
        <tbody>${linhas || '<tr><td colspan="7">Sem listas ainda.</td></tr>'}</tbody>
      </table>
      ${motivos.length ? `<div class="auto-lbl" style="margin-top:20px">Por que não qualificaram</div>
        <div class="auto-stats">${motivos.map(([m, c]) => `<span><b>${c}</b> ${esc(m)}</span>`).join('')}</div>` : ''}`;
  }

  function render() {
    const nEnviar = perfis.filter(p => p.status === 'na_lista').length;
    const nFu = perfis.filter(p => fuPendente(p)).length;
    const nResp = perfis.filter(p => p.status === 'respondeu').length;
    const badge = n => n ? ` <span class="fu-badge">${n}</span>` : '';
    const corpo = aba === 'enviar' ? viewEnviar() : aba === 'followups' ? viewFollowups() : aba === 'conversa' ? viewConversa() : viewResultados();
    root().innerHTML = `
      <div class="auto-head">
        <div>
          <div class="section-title" style="margin-bottom:4px">Prospecção</div>
          <div class="auto-hint">Lista do Muse com a mensagem do script PC 2027 já personalizada. Abre o perfil, copia, envia e marca.</div>
        </div>
        <button class="btn-sec" onclick="renderProspeccao()">Atualizar</button>
      </div>
      <div class="fu-tabs">
        <button class="fu-tab ${aba === 'enviar' ? 'on' : ''}" onclick="prAba('enviar')">Para enviar${badge(nEnviar)}</button>
        <button class="fu-tab ${aba === 'followups' ? 'on' : ''}" onclick="prAba('followups')">Follow-ups${badge(nFu)}</button>
        <button class="fu-tab ${aba === 'conversa' ? 'on' : ''}" onclick="prAba('conversa')">Abordadas${badge(nResp)}</button>
        <button class="fu-tab ${aba === 'resultados' ? 'on' : ''}" onclick="prAba('resultados')">Resultados</button>
      </div>
      <div class="fu-body">${corpo}</div>`;
  }

  function erro(e) {
    const el = document.createElement('div');
    el.className = 'auto-aviso';
    el.textContent = 'Não consegui salvar: ' + e.message;
    root().prepend(el);
    setTimeout(() => el.remove(), 6000);
  }

  window.prAba = a => { aba = a; descartando = null; editando = null; render(); };
  window.prCancelar = () => { descartando = null; editando = null; render(); };
  window.prPedirMotivo = id => { descartando = id; render(); };
  window.prEditar = id => { editando = id; render(); };

  window.prCopiar = async function (id, campo, btn) {
    const t = P(id)[campo] || '';
    try { await navigator.clipboard.writeText(t); }
    catch (e) { const x = document.createElement('textarea'); x.value = t; document.body.appendChild(x); x.select(); document.execCommand('copy'); x.remove(); }
    btn.textContent = 'Copiado ✓';
    setTimeout(() => { btn.textContent = 'Copiar'; }, 1800);
  };

  window.prAbordei = async id => {
    try { await salvar(id, { status: 'abordado', abordado_em: new Date().toISOString(), feito_por: usuaria() }); render(); } catch (e) { erro(e); }
  };
  window.prDescartar = async (id, motivo) => {
    try { await salvar(id, { status: 'nao_qualificado', descarte_motivo: motivo, feito_por: usuaria() }); descartando = null; render(); } catch (e) { erro(e); }
  };
  window.prFuEnviado = async (id, n) => {
    try { await salvar(id, n === 1 ? { fu1_enviado_em: new Date().toISOString() } : { fu2_enviado_em: new Date().toISOString() }); render(); } catch (e) { erro(e); }
  };
  window.prStatus = async (id, status) => {
    const extra = status === 'respondeu' ? { respondeu_em: new Date().toISOString() } : status === 'agendou' ? { agendou_em: new Date().toISOString() } : {};
    try { await salvar(id, Object.assign({ status }, extra)); render(); } catch (e) { erro(e); }
  };
  window.prSalvarTexto = async id => {
    try { await salvar(id, { mensagem: document.getElementById('prTa-' + id).value }); editando = null; render(); } catch (e) { erro(e); }
  };

  window.renderProspeccao = async function () {
    root().innerHTML = '<p class="auto-vazio">Carregando prospecção...</p>';
    try {
      perfis = await api('prospeccao_perfis?select=*&order=criado_em.asc');
      render();
    } catch (e) { root().innerHTML = `<p class="auto-vazio">Não consegui carregar: ${esc(e.message)}</p>`; }
  };
})();

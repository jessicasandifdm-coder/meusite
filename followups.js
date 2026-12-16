/* ══════════════════════════════════════════════════
   FOLLOW-UPS — cadência pós-reunião para o WhatsApp
   Tabelas: followup_contatos (lojista) e followup_mensagens (cadência).
   A tarefa da manhã (Claude) lê as anotações do Gemini das reuniões
   e cria as mensagens. Aqui a equipe só copia, envia e marca.
   Sem API do WhatsApp: o envio é manual.
   ══════════════════════════════════════════════════ */
(function () {
  const BASE = 'https://lnfghtlrzoioaotamzvy.supabase.co';
  const ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImxuZmdodGxyem9pb2FvdGFtenZ5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzY3MDg5MTMsImV4cCI6MjA5MjI4NDkxM30.lNHckve8P--rp9axdwZ6v6zTl4LLnk-1xY_kJS3wfFo';
  // O js-auth.js troca o Authorization pelo token da usuária logada
  const H = { apikey: ANON, Authorization: 'Bearer ' + ANON, 'Content-Type': 'application/json' };

  let contatos = [];
  let msgs = [];
  let aba = 'hoje'; // hoje | proximos | lojistas
  let editMsg = null; // id da mensagem em edição
  let zapCRM = '';

  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const root = () => document.getElementById('fuRoot');
  const hojeISO = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
  const fmt = iso => { const [y, m, d] = iso.split('-'); return d + '/' + m; };
  const diaSemana = iso => ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'][new Date(iso + 'T12:00:00').getDay()];
  const contato = id => contatos.find(c => c.id === id) || {};
  const usuaria = () => { try { return (JSON.parse(localStorage.getItem('js_auth_session')) || {}).email || ''; } catch (e) { return ''; } };

  async function api(path, opts = {}) {
    const r = await fetch(BASE + '/rest/v1/' + path, Object.assign({ headers: H }, opts));
    if (!r.ok) throw new Error('HTTP ' + r.status + ': ' + (await r.text()));
    return r.status === 204 ? null : r.json().catch(() => null);
  }

  async function carregar() {
    [contatos, msgs] = await Promise.all([
      api('followup_contatos?select=*&order=reuniao_data.desc'),
      api('followup_mensagens?select=*&order=data_envio.asc,ordem.asc'),
    ]);
  }

  function waLink(c, texto) {
    const n = String(c.whatsapp || '').replace(/\D/g, '');
    if (!n) return '';
    const num = n.length <= 11 ? '55' + n : n;
    return 'https://wa.me/' + num + '?text=' + encodeURIComponent(texto);
  }

  function cardMsg(m, mostrarAtraso) {
    const c = contato(m.contato_id);
    const atrasada = mostrarAtraso && m.data_envio < hojeISO();
    const editando = editMsg === m.id;
    const link = waLink(c, m.texto);
    return `
    <div class="fu-msg ${m.enviado ? 'fu-enviada' : ''}">
      <div class="fu-msg-top">
        <div>
          <div class="fu-nome">${esc(c.nome)} <span class="fu-etapa">mensagem ${m.ordem}</span></div>
          <div class="fu-obj">${esc(m.objetivo || '')} · ${diaSemana(m.data_envio)} ${fmt(m.data_envio)}${atrasada ? ' <span class="fu-atraso">atrasada</span>' : ''}</div>
        </div>
      </div>
      ${editando
        ? `<textarea class="auto-in auto-ta fu-ta" id="fuTa-${m.id}" rows="10">${esc(m.texto)}</textarea>`
        : `<div class="fu-texto">${esc(m.texto)}</div>`}
      <div class="auto-actions">
        ${editando
          ? `<button class="btn-pri" onclick="fuSalvarTexto('${m.id}')">Salvar</button><button class="btn-sec" onclick="fuEditar(null)">Cancelar</button>`
          : `<button class="btn-pri" onclick="fuCopiar('${m.id}', this)">Copiar</button>
             ${link ? `<a class="btn-sec" href="${link}" target="_blank" rel="noopener">Abrir no WhatsApp</a>` : ''}
             ${m.enviado
               ? `<button class="btn-sec" onclick="fuMarcar('${m.id}', false)">Desmarcar</button>`
               : `<button class="btn-sec" onclick="fuMarcar('${m.id}', true)">Marcar como enviada</button>`}
             <button class="btn-sec" onclick="fuEditar('${m.id}')">Editar texto</button>`}
      </div>
    </div>`;
  }

  function ativas() {
    const ok = new Set(contatos.filter(c => c.status === 'em_andamento').map(c => c.id));
    return msgs.filter(m => ok.has(m.contato_id));
  }

  function viewHoje() {
    const h = hojeISO();
    const lista = ativas().filter(m => !m.enviado && m.data_envio <= h);
    const enviadasHoje = ativas().filter(m => m.enviado && m.enviado_em && m.enviado_em.slice(0, 10) === h);
    return `
      ${lista.length ? lista.map(m => cardMsg(m, true)).join('') : '<p class="auto-vazio">Nada para enviar hoje.</p>'}
      ${enviadasHoje.length ? `<div class="auto-lbl" style="margin-top:22px">Enviadas hoje</div>${enviadasHoje.map(m => cardMsg(m, false)).join('')}` : ''}`;
  }

  function viewProximos() {
    const h = hojeISO();
    const lista = ativas().filter(m => !m.enviado && m.data_envio > h);
    if (!lista.length) return '<p class="auto-vazio">Nenhuma mensagem programada para os próximos dias.</p>';
    let html = '', dia = '';
    lista.forEach(m => {
      if (m.data_envio !== dia) { dia = m.data_envio; html += `<div class="auto-lbl" style="margin-top:18px">${diaSemana(dia)} ${fmt(dia)}</div>`; }
      html += cardMsg(m, false);
    });
    return html;
  }

  function viewLojistas() {
    if (!contatos.length) return '<p class="auto-vazio">Nenhuma lojista em follow-up ainda.</p>';
    const rotulo = { em_andamento: 'Em andamento', fechou: 'Fechou', perdeu: 'Não fechou', pausado: 'Pausado' };
    return `<div class="auto-grid">${contatos.map(c => {
      const ms = msgs.filter(m => m.contato_id === c.id);
      const env = ms.filter(m => m.enviado).length;
      return `
      <div class="auto-card">
        <div>
          <div class="auto-nome">${esc(c.nome)}</div>
          <div class="auto-meta">${c.loja ? esc(c.loja) + ' · ' : ''}reunião ${c.reuniao_data ? fmt(c.reuniao_data) : ''}${c.reuniao_link ? ` · <a href="${esc(c.reuniao_link)}" target="_blank" rel="noopener">anotações</a>` : ''}</div>
        </div>
        ${c.resumo ? `<div class="fu-resumo">${esc(c.resumo)}</div>` : ''}
        ${c.combinado ? `<div class="fu-resumo"><b>Combinado:</b> ${esc(c.combinado)}</div>` : ''}
        <div class="auto-stats"><span><b>${env}/${ms.length}</b> mensagens enviadas</span></div>
        <label class="auto-lbl" style="margin-top:4px">WhatsApp</label>
        <input class="auto-in" placeholder="(51) 99999-9999" value="${esc(c.whatsapp || '')}" onchange="fuWhats('${c.id}', this.value)">
        <label class="auto-lbl" style="margin-top:4px">Situação</label>
        <select class="auto-in" onchange="fuStatus('${c.id}', this.value)">
          ${Object.keys(rotulo).map(k => `<option value="${k}" ${c.status === k ? 'selected' : ''}>${rotulo[k]}</option>`).join('')}
        </select>
        <div class="auto-hint">Marcando "Fechou", "Não fechou" ou "Pausado", as mensagens dela saem da lista do dia.</div>
      </div>`;
    }).join('')}</div>`;
  }

  function render() {
    const h = hojeISO();
    const nHoje = ativas().filter(m => !m.enviado && m.data_envio <= h).length;
    const corpo = aba === 'hoje' ? viewHoje() : aba === 'proximos' ? viewProximos() : viewLojistas();
    root().innerHTML = `
      <div class="auto-head">
        <div>
          <div class="section-title" style="margin-bottom:4px">Follow-ups</div>
          <div class="auto-hint">Cadência de WhatsApp de quem fez reunião e ainda não fechou. Toda manhã as reuniões novas entram aqui sozinhas. É só copiar, enviar e marcar.</div>
        </div>
        <button class="btn-sec" onclick="renderFollowups()">Atualizar</button>
      </div>
      <div class="fu-tabs">
        <button class="fu-tab ${aba === 'hoje' ? 'on' : ''}" onclick="fuAba('hoje')">Para hoje${nHoje ? ` <span class="fu-badge">${nHoje}</span>` : ''}</button>
        <button class="fu-tab ${aba === 'proximos' ? 'on' : ''}" onclick="fuAba('proximos')">Próximos dias</button>
        <button class="fu-tab ${aba === 'lojistas' ? 'on' : ''}" onclick="fuAba('lojistas')">Lojistas</button>
      </div>
      <div class="fu-body">${corpo}</div>`;
  }

  window.fuAba = function (a) { aba = a; editMsg = null; render(); };
  window.fuEditar = function (id) { editMsg = id; render(); };

  window.fuCopiar = async function (id, btn) {
    const m = msgs.find(x => x.id === id);
    try { await navigator.clipboard.writeText(m.texto); }
    catch (e) {
      const t = document.createElement('textarea'); t.value = m.texto; document.body.appendChild(t); t.select(); document.execCommand('copy'); t.remove();
    }
    btn.textContent = 'Copiado ✓';
    setTimeout(() => { btn.textContent = 'Copiar'; }, 1800);
  };

  window.fuMarcar = async function (id, enviado) {
    const body = enviado ? { enviado: true, enviado_em: new Date().toISOString(), enviado_por: usuaria() } : { enviado: false, enviado_em: null, enviado_por: null };
    try {
      await api('followup_mensagens?id=eq.' + id, { method: 'PATCH', body: JSON.stringify(body) });
      Object.assign(msgs.find(x => x.id === id), body);
      render();
    } catch (e) { alertaErro(e); }
  };

  window.fuSalvarTexto = async function (id) {
    const texto = document.getElementById('fuTa-' + id).value;
    try {
      await api('followup_mensagens?id=eq.' + id, { method: 'PATCH', body: JSON.stringify({ texto }) });
      msgs.find(x => x.id === id).texto = texto;
      editMsg = null; render();
    } catch (e) { alertaErro(e); }
  };

  window.fuStatus = async function (id, status) {
    try {
      await api('followup_contatos?id=eq.' + id, { method: 'PATCH', body: JSON.stringify({ status }) });
      contato(id).status = status; render();
    } catch (e) { alertaErro(e); }
  };

  window.fuWhats = async function (id, whatsapp) {
    try {
      await api('followup_contatos?id=eq.' + id, { method: 'PATCH', body: JSON.stringify({ whatsapp }) });
      contato(id).whatsapp = whatsapp;
    } catch (e) { alertaErro(e); }
  };

  function alertaErro(e) {
    const el = document.createElement('div');
    el.className = 'auto-aviso';
    el.textContent = 'Não consegui salvar: ' + e.message;
    root().prepend(el);
    setTimeout(() => el.remove(), 6000);
  }

  // ── Dentro do card do CRM: a cadência dessa lojista, para copiar e marcar ali mesmo
  window.fuRenderNoCRM = async function (opId, whats) {
    zapCRM = whats || '';
    const box = document.getElementById('crmFollowupBox');
    if (!box) return;
    try {
      const cs = await api('followup_contatos?select=*&oportunidade_id=eq.' + encodeURIComponent(opId));
      if (!cs || !cs.length) { box.innerHTML = ''; return; }
      const ids = cs.map(c => c.id);
      const ms = await api('followup_mensagens?select=*&contato_id=in.(' + ids.join(',') + ')&order=data_envio.asc,ordem.asc');
      cs.forEach(c => { if (!contatos.find(x => x.id === c.id)) contatos.push(c); });
      ms.forEach(m => { const i = msgs.findIndex(x => x.id === m.id); if (i >= 0) msgs[i] = m; else msgs.push(m); });
      desenharNoCRM(opId);
    } catch (e) { box.innerHTML = ''; }
  };

  function desenharNoCRM(opId) {
    const box = document.getElementById('crmFollowupBox');
    if (!box) return;
    const cs = contatos.filter(c => c.oportunidade_id === opId);
    const h = hojeISO();
    const rot = { em_andamento: 'em andamento', fechou: 'encerrado: fechou', perdeu: 'encerrado: não fechou', pausado: 'pausado' };
    box.innerHTML = cs.map(c => {
      const ms = msgs.filter(m => m.contato_id === c.id);
      return `
      <div class="crm-sec fu-crm">
        <div class="crm-sec-title">Follow-up WhatsApp · ${ms.filter(m => m.enviado).length}/${ms.length} enviadas · ${rot[c.status] || c.status}</div>
        ${ms.map(m => `
          <div class="fu-crm-msg ${m.enviado ? 'fu-enviada' : ''}">
            <div class="fu-crm-top">
              <span><b>${diaSemana(m.data_envio)} ${fmt(m.data_envio)}</b> · ${esc(m.objetivo || '')}${!m.enviado && m.data_envio <= h && c.status === 'em_andamento' ? ' <span class="fu-atraso">enviar hoje</span>' : ''}</span>
              <span class="fu-crm-btns">
                <button type="button" class="crm-nota-btn" onclick="fuCopiar('${m.id}', this)">Copiar</button>
                ${zapCRM && !m.enviado ? `<a class="crm-nota-btn" style="text-decoration:none" href="${waLink({ whatsapp: zapCRM }, m.texto)}" target="_blank" rel="noopener">WhatsApp</a>` : ''}
                <button type="button" class="crm-nota-btn" onclick="fuMarcarCRM('${m.id}', ${!m.enviado}, '${opId}')">${m.enviado ? 'Desmarcar' : 'Enviada'}</button>
              </span>
            </div>
            ${editMsg === m.id
              ? `<textarea class="crm-ta" id="fuTa-${m.id}" style="margin-top:6px;min-height:160px">${esc(m.texto)}</textarea>
                 <div style="display:flex;gap:6px;margin-top:6px"><button type="button" class="crm-nota-btn" onclick="fuSalvarCRM('${m.id}', '${opId}')">Salvar texto</button><button type="button" class="crm-nota-btn" onclick="fuEditarCRM(null, '${opId}')">Cancelar</button></div>`
              : `<details><summary>ver mensagem</summary><div class="fu-texto">${esc(m.texto)}</div><button type="button" class="crm-nota-btn" style="margin-top:6px" onclick="fuEditarCRM('${m.id}', '${opId}')">Editar texto</button></details>`}
          </div>`).join('')}
        <div style="font-size:11px;color:var(--text3);margin-top:6px">Marcando a oportunidade como Ganho ou Perdido, a cadência para sozinha.</div>
      </div>`;
    }).join('');
  }

  window.fuMarcarCRM = async function (id, enviado, opId) {
    const body = enviado ? { enviado: true, enviado_em: new Date().toISOString(), enviado_por: usuaria() } : { enviado: false, enviado_em: null, enviado_por: null };
    try {
      await api('followup_mensagens?id=eq.' + id, { method: 'PATCH', body: JSON.stringify(body) });
      Object.assign(msgs.find(x => x.id === id), body);
      desenharNoCRM(opId);
      window.fuBannerCRM();
    } catch (e) { alert('Não consegui salvar: ' + e.message); }
  };

  window.fuEditarCRM = function (id, opId) { editMsg = id; desenharNoCRM(opId); };
  window.fuSalvarCRM = async function (id, opId) {
    const texto = document.getElementById('fuTa-' + id).value;
    try {
      await api('followup_mensagens?id=eq.' + id, { method: 'PATCH', body: JSON.stringify({ texto }) });
      msgs.find(x => x.id === id).texto = texto;
      editMsg = null; desenharNoCRM(opId);
    } catch (e) { alert('Não consegui salvar: ' + e.message); }
  };

  // ── Aviso no topo do CRM: quem tem follow-up para hoje (as mensagens ficam no card)
  window.fuBannerCRM = async function () {
    const el = document.getElementById('crmFuBanner');
    if (!el) return;
    try {
      const h = hojeISO();
      const cs = await api('followup_contatos?select=id,nome,oportunidade_id&status=eq.em_andamento&oportunidade_id=not.is.null');
      if (!cs.length) { el.innerHTML = ''; return; }
      const ms = await api('followup_mensagens?select=contato_id,ordem,data_envio&enviado=eq.false&data_envio=lte.' + h + '&contato_id=in.(' + cs.map(c => c.id).join(',') + ')&order=data_envio.asc');
      const porContato = {};
      ms.forEach(m => { if (!porContato[m.contato_id]) porContato[m.contato_id] = m; });
      const itens = cs.filter(c => porContato[c.id]);
      if (!itens.length) { el.innerHTML = ''; return; }
      el.innerHTML = `<div class="fu-banner"><b>Follow-ups de hoje (${itens.length}):</b> ${itens.map(c => {
        const m = porContato[c.id];
        const atras = m.data_envio < h;
        return `<button type="button" class="fu-chip" onclick="crmAbrirFicha('${c.oportunidade_id}')">${esc((c.nome || '').split(' ')[0])} · msg ${m.ordem}${atras ? ' · atrasada' : ''}</button>`;
      }).join('')}</div>`;
    } catch (e) { el.innerHTML = ''; }
  };

  window.renderFollowups = async function () {
    root().innerHTML = '<p class="auto-vazio">Carregando follow-ups...</p>';
    try { await carregar(); render(); }
    catch (e) { root().innerHTML = `<p class="auto-vazio">Não consegui carregar: ${esc(e.message)}</p>`; }
  };
})();

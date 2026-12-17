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
  let aba = 'enviar'; // boas | enviar | followups | conversa | resultados
  let descartando = null;
  let encerrando = null;
  let adiando = null;
  const MOTIVOS_FIM = ['Não tem interesse', 'Sem condição financeira agora', 'Adiou (quer conversar depois)', 'Comprou outro produto nosso', 'Fechou com outra mentora ou curso', 'Já tem mentoria ou consultoria', 'Parou de responder', 'Outro'];
  let editando = null;
  let agendando = null; // id do perfil com o formulário de reunião aberto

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
  // Textos do script PC 2027 para a conversa
  const PROX_PASSO = 'Que bom!\n\nO próximo passo é um bate-papo rápido comigo, de 15 a 20 minutos no máximo.\n\nQuero conhecer um pouco dos teus planos para a loja em 2027, te explicar a proposta e entender se realmente faz sentido para o momento do teu negócio.\n\nSei que dezembro é corrido, então quero deixar essa conversa bem objetiva.\n\nTenho [dia] às [horário] ou [dia] às [horário, depois das 18h]. Qual fica melhor?';
  const saudacao = p => { const m = (p.fu1_texto || '').match(/^Oi(, [^!]+)?!/); return m ? m[0] : 'Oi!'; };
  const fuRetomar = p => saudacao(p) + ' Como combinamos, estou passando para retomar nossa conversa sobre a estrutura da loja para 2027. Tenho [dia] às [horário] ou [dia] às [horário]. Qual fica melhor?';
  const fuConversa = p => saudacao(p) + ' Para facilitar, abriu mais um horário: [dia] às [hora]. Consegue nesse?';

  // Dias de calendário (horário de Brasília) entre a data e hoje: o follow-up de 24h aparece no dia seguinte
  // desde o começo da tarde da Amanda, sem esperar fechar 24 horas exatas
  const diaBR = d => new Date(d).toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
  const diasDesde = d => Math.round((new Date(diaBR(Date.now()) + 'T12:00:00') - new Date(diaBR(d) + 'T12:00:00')) / DIA);

  function fuPendente(p) {
    if (p.status === 'adiou') return p.retomar_em && p.retomar_em <= diaBR(Date.now()) ? 'r' : null;
    if (p.status === 'respondeu') {
      const ult = p.ultimo_contato_em || p.respondeu_em;
      return ult && diasDesde(ult) >= 2 ? 'c' : null;
    }
    if (p.tipo === 'boas_vindas' || p.status !== 'abordado' || !p.abordado_em) return null;
    const dias = diasDesde(p.abordado_em);
    if (!p.fu1_enviado_em) return dias >= 1 ? 1 : null;
    if (!p.fu2_enviado_em) return dias >= 3 && diasDesde(p.fu1_enviado_em) >= 1 ? 2 : null;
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
        ${p.post_ref_link ? `<div class="fu-obj"><a href="${esc(p.post_ref_link)}" target="_blank" rel="noopener">Abrir o post citado na mensagem</a></div>` : ''}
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
          <button class="btn-sec" onclick="prAbordei('${p.id}')">${p.tipo === 'boas_vindas' ? 'Enviei' : 'Abordei'}</button>
          <button class="btn-sec" onclick="prJaAbordada('${p.id}')">Já abordada antes</button>
          <button class="btn-sec" onclick="prPedirMotivo('${p.id}')">${p.tipo === 'boas_vindas' ? 'Não é lojista / não serve' : 'Não qualificado'}</button>
          <button class="btn-sec" onclick="prEditar('${p.id}')">Editar texto</button>`}
        </div>`}
    </div>`;
  }

  function painelEncerrar(p) {
    if (adiando === p.id) return `
      <div class="pr-encerrar">
        <div class="auto-hint" style="width:100%">Ela tem interesse, mas pediu para falar depois. Escolha a data: ela sai da fila e volta sozinha em Follow-ups nesse dia, com a mensagem de retomada pronta.</div>
        <label>Retomar em<input class="auto-in" type="date" id="prAdiarData" min="${diaBR(Date.now())}"></label>
        <label style="flex:1;min-width:200px">O que ela disse (opcional)<input class="auto-in" id="prAdiarDet" placeholder="ex.: depois do Natal, quando voltar de férias..."></label>
        <div class="auto-actions" style="width:100%">
          <button class="btn-pri" onclick="prConfirmarAdiar('${p.id}')">Agendar retomada</button>
          <button class="btn-sec" onclick="prCancelar()">Cancelar</button>
        </div>
      </div>`;
    if (encerrando !== p.id) return '';
    return `
      <div class="pr-encerrar">
        <div class="auto-hint" style="width:100%">Por que está encerrando? Isso entra nos resultados.</div>
        <label>Motivo<select class="auto-in" id="prFimMot" onchange="document.getElementById('prFimData').parentElement.style.display=this.value.startsWith('Adiou')?'':'none'">
          ${MOTIVOS_FIM.map(m => `<option>${esc(m)}</option>`).join('')}</select></label>
        <label style="display:none">Retomar em<input class="auto-in" type="date" id="prFimData"></label>
        <label style="flex:1;min-width:200px">Detalhe (opcional)<input class="auto-in" id="prFimDet" placeholder="ex.: comprou o Bate Meta, só depois do Carnaval..."></label>
        <div class="auto-actions" style="width:100%">
          <button class="btn-pri" onclick="prConfirmarEncerrar('${p.id}')">Confirmar</button>
          <button class="btn-sec" onclick="prCancelar()">Cancelar</button>
        </div>
      </div>`;
  }

  function cardFollow(p, n) {
    if (n === 'r') return `
    <div class="fu-msg">
      <div>
        <div class="fu-nome">${perfilLink(p)} <span class="fu-etapa">retomar (adiou)</span></div>
        <div class="fu-obj">Pediu para conversar depois${p.encerrado_detalhe ? ': ' + esc(p.encerrado_detalhe) : ''}. Combinado para ${fmt(p.retomar_em)}.</div>
      </div>
      <div class="fu-texto">${esc(fuRetomar(p))}</div>
      <div class="auto-actions">
        <button class="btn-pri" onclick="prCopiarTexto(this, ${JSON.stringify(fuRetomar(p)).replace(/"/g, '&quot;')})">Copiar</button>
        <button class="btn-sec" onclick="prRetomei('${p.id}')">Enviei</button>
        <button class="btn-sec" onclick="prPedirEncerrar('${p.id}')">Encerrar</button>
      </div>
      ${painelEncerrar(p)}
    </div>`;
    if (n === 'c') return `
    <div class="fu-msg">
      <div>
        <div class="fu-nome">${perfilLink(p)} <span class="fu-etapa">conversa parada</span></div>
        <div class="fu-obj">Último contato em ${fmt(diaLocal(p.ultimo_contato_em || p.respondeu_em))}. Retomar a conversa (troque [dia] e [hora] antes de enviar).</div>
      </div>
      <div class="fu-texto">${esc(fuConversa(p))}</div>
      <div class="auto-actions">
        <button class="btn-pri" onclick="prCopiarTexto(this, ${JSON.stringify(fuConversa(p)).replace(/"/g, '&quot;')})">Copiar</button>
        <button class="btn-sec" onclick="prContato('${p.id}', true)">Enviei</button>
        <button class="btn-sec" onclick="prAbrirAgenda('${p.id}'); prAba('conversa')">Agendou reunião</button>
        <button class="btn-sec" onclick="prPedirEncerrar('${p.id}')">Encerrar</button>
      </div>
      ${painelEncerrar(p)}
    </div>`;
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
        <button class="btn-sec" onclick="prPedirAdiar('${p.id}')">Retomar depois</button>
        <button class="btn-sec" onclick="prPedirEncerrar('${p.id}')">Encerrar</button>
      </div>
      ${painelEncerrar(p)}
    </div>`;
  }

  function viewBoas() {
    const lista = perfis.filter(p => p.tipo === 'boas_vindas' && p.status === 'na_lista');
    if (!lista.length) return '<p class="auto-vazio">Nenhuma boas-vindas pendente. A lista de novos seguidores do Muse aparece aqui.</p>';
    return `<p class="auto-hint" style="margin-bottom:14px">Mensagem leve, só para abrir conversa. Se ela responder, marca em Conversas e segue o papo levando para a imersão. Sem follow-up se não responder.</p>` +
      lista.map(cardEnviar).join('');
  }

  function viewReserva() {
    const res = perfis.filter(p => p.status === 'reserva');
    if (!res.length) return '';
    return `<details class="pr-reserva"><summary>Reserva (${res.length}) · perfis bons guardados para outro dia</summary>
      <div class="auto-actions" style="margin:10px 0"><button class="btn-sec" onclick="prReservaTodos()">Trazer todos para a fila</button></div>
      <div class="pr-tabela">${res.map(p => `
        <div class="pr-linha">
          <div class="pr-quem">${perfilLink(p)}<span>${esc(p.nome || '')}</span><span>${esc(p.post_ref_resumo || '')}</span></div>
          <div class="pr-acoes"><button class="btn-sec" onclick="prDaReserva('${p.id}')">Trazer para a fila</button></div>
        </div>`).join('')}</div></details>`;
  }

  function viewEnviar() {
    const lista = perfis.filter(p => p.tipo !== 'boas_vindas' && p.status === 'na_lista');
    if (!lista.length) return '<p class="auto-vazio">Nenhum perfil novo na lista. Quando a Jéssica mandar a próxima lista do Muse, ela aparece aqui.</p>' + viewReserva();
    return `<p class="auto-hint" style="margin-bottom:14px">Abre o perfil antes de enviar. Se não for o nosso público, marca "Não qualificado". Espalha os envios pela tarde, não manda tudo em sequência.</p>` +
      lista.map(cardEnviar).join('') + viewReserva();
  }

  function viewFollowups() {
    const itens = perfis.map(p => [p, fuPendente(p)]).filter(x => x[1]);
    if (!itens.length) return '<p class="auto-vazio">Nenhum follow-up para hoje.</p>';
    return itens.map(([p, n]) => cardFollow(p, n)).join('');
  }

  function linhaConversa(p) {
    const tag = `${esc(p.nome || '')} · ${p.tipo === 'boas_vindas' ? 'boas-vindas' : 'prospecção'}${p.post_ref_link ? ` · <a href="${esc(p.post_ref_link)}" target="_blank" rel="noopener">post citado</a>` : ''}`;
    let info = '', botoes = '';
    if (p.status === 'abordado') {
      info = 'Abordada em ' + fmt(diaLocal(p.abordado_em)) + (p.fu2_enviado_em ? ' · 2 follow-ups enviados' : p.fu1_enviado_em ? ' · 1 follow-up enviado' : '');
      botoes = `<button class="btn-sec" onclick="prStatus('${p.id}', 'respondeu')">Ela respondeu</button>
        <button class="btn-sec" onclick="prPedirAdiar('${p.id}')">Retomar depois</button>
        <button class="btn-sec" onclick="prPedirEncerrar('${p.id}')">Encerrar</button>`;
    } else if (p.status === 'respondeu') {
      info = 'Último contato ' + fmt(diaLocal(p.ultimo_contato_em || p.respondeu_em));
      botoes = `${p.tipo !== 'boas_vindas' ? `<button class="btn-sec" onclick="prCopiarTexto(this, ${JSON.stringify(PROX_PASSO).replace(/"/g, '&quot;')})">Copiar próximo passo (convite)</button>` : ''}
        <button class="btn-sec" onclick="prContato('${p.id}', false)">Falei com ela hoje</button>
        <button class="btn-sec" onclick="prPedirAdiar('${p.id}')">Retomar depois</button>
        <button class="btn-pri" onclick="prAbrirAgenda('${p.id}')">Agendou reunião</button>
        <button class="btn-sec" onclick="prPedirEncerrar('${p.id}')">Encerrar</button>`;
    } else if (p.status === 'adiou') {
      info = 'Adiou' + (p.encerrado_detalhe ? ': ' + esc(p.encerrado_detalhe) : '') + ' · retomar em ' + fmt(p.retomar_em);
      botoes = `<button class="btn-sec" onclick="prRetomei('${p.id}')">Retomei agora</button>
        <button class="btn-sec" onclick="prPedirAdiar('${p.id}')">Mudar data</button>
        <button class="btn-pri" onclick="prAbrirAgenda('${p.id}')">Agendou reunião</button>
        <button class="btn-sec" onclick="prPedirEncerrar('${p.id}')">Encerrar</button>`;
    } else if (p.status === 'agendou') {
      info = 'Reunião agendada em ' + fmt(diaLocal(p.agendou_em));
      botoes = p.oportunidade_id ? `<span class="pr-crm">no CRM ✓</span>` : '';
    }
    return `
      <div class="pr-linha">
        <div class="pr-quem">${perfilLink(p)}<span>${tag}</span><span>${info}</span></div>
        <div class="pr-acoes">${botoes}</div>
        ${agendando === p.id ? formAgenda(p) : ''}
        ${painelEncerrar(p)}
      </div>`;
  }

  function viewConversa() {
    const grupo = (titulo, st, dica) => {
      const ps = perfis.filter(p => p.status === st);
      if (!ps.length) return '';
      return `<div class="auto-lbl" style="margin-top:16px">${titulo} (${ps.length})</div>
        ${dica ? `<div class="auto-hint" style="margin-bottom:8px">${dica}</div>` : ''}
        <div class="pr-tabela">${ps.map(linhaConversa).join('')}</div>`;
    };
    const html = grupo('Em conversa', 'respondeu', 'Ela respondeu: siga o script até o convite. Se a conversa parar 2 dias, ela aparece em Follow-ups.') +
      grupo('Aguardando resposta', 'abordado', 'Os follow-ups de 24h e 72h aparecem sozinhos na aba Follow-ups.') +
      grupo('Adiaram', 'adiou', 'Pediram para conversar depois. Voltam sozinhas em Follow-ups na data combinada.') +
      grupo('Reunião agendada', 'agendou', 'Já estão no CRM. Daqui pra frente, tudo pelo card.');
    return html || '<p class="auto-vazio">Ninguém abordado ainda.</p>';
  }

  function formAgenda(p) {
    return `
      <div class="pr-agenda">
        <div class="auto-hint" style="width:100%">Só o que falta para o card do CRM. O histórico da prospecção vai junto.</div>
        <label>Nome dela<input class="auto-in" id="prAgNome" placeholder="Nome da dona" value=""></label>
        <label>WhatsApp<input class="auto-in" id="prAgZap" placeholder="(51) 99999-9999"></label>
        <label>Data e hora da reunião<input class="auto-in" type="datetime-local" id="prAgData"></label>
        <div class="auto-actions" style="width:100%">
          <button class="btn-pri" onclick="prConfirmarAgenda('${p.id}')">Mandar para o CRM</button>
          <button class="btn-sec" onclick="prFecharAgenda()">Cancelar</button>
        </div>
      </div>`;
  }

  function gid(pre) { return pre + '_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7); }

  function historico(p) {
    const linhas = [p.tipo === 'boas_vindas' ? 'Novo seguidor (boas-vindas do Muse de ' + fmt(p.lista) + ')' : 'Prospecção (lista do Muse de ' + fmt(p.lista) + ', script PC 2027)'];
    if (p.post_ref_resumo) linhas.push('O que chamou atenção no perfil: ' + p.post_ref_resumo);
    if (p.post_ref_link) linhas.push('Post citado na abordagem: ' + p.post_ref_link);
    if (p.abordado_em) linhas.push('Abordada em ' + fmt(diaLocal(p.abordado_em)));
    if (p.fu1_enviado_em) linhas.push('Follow-up 24h em ' + fmt(diaLocal(p.fu1_enviado_em)));
    if (p.fu2_enviado_em) linhas.push('Follow-up 72h em ' + fmt(diaLocal(p.fu2_enviado_em)));
    if (p.respondeu_em) linhas.push('Respondeu em ' + fmt(diaLocal(p.respondeu_em)));
    linhas.push('Reunião agendada em ' + fmt(hojeLocal()));
    return linhas.join('\n');
  }

  async function criarNoCRM(p, nome, zap, dataReuniao) {
    const insta = 'https://instagram.com/' + p.username;
    const agora = new Date().toISOString();
    // Reaproveita a pessoa se ela já existe no CRM (pelo @)
    const ja = await api('crm_pessoas?select=id,nome,whatsapp&instagram=ilike.*' + encodeURIComponent(p.username) + '*&limit=1');
    let pessoaId;
    if (ja && ja.length) {
      pessoaId = ja[0].id;
      const upd = {};
      if (zap && !ja[0].whatsapp) upd.whatsapp = zap;
      if (Object.keys(upd).length) await api('crm_pessoas?id=eq.' + pessoaId, { method: 'PATCH', body: JSON.stringify(upd) });
    } else {
      pessoaId = gid('p');
      await api('crm_pessoas', { method: 'POST', body: JSON.stringify({
        id: pessoaId, nome: nome || p.nome || p.username, whatsapp: zap || '', instagram: insta, email: '',
        observacoes: (p.nome ? 'Loja: ' + p.nome + '\n' : '') + (p.tipo === 'boas_vindas' ? 'Novo seguidor (boas-vindas)' : 'Veio da prospecção fria (PC)'),
      }) });
    }
    const opId = gid('op');
    await api('crm_oportunidades', { method: 'POST', body: JSON.stringify({
      id: opId, pessoa_id: pessoaId, pipeline: 'reunioes', funil: p.tipo === 'boas_vindas' ? 'bv_lista' : 'pc', origem: 'instagram', status: 'agendado',
      responsavel: 'Amanda', reuniao_data: dataReuniao ? new Date(dataReuniao).toISOString() : null,
      data_agendamento: agora, data_entrada: diaLocal(p.abordado_em) || hojeLocal(), reuniao_obs: historico(p),
    }) });
    await api('crm_eventos', { method: 'POST', body: JSON.stringify({
      id: gid('ev'), oportunidade_id: opId, pessoa_id: pessoaId, tipo: 'status',
      descricao: 'Veio da Prospecção: reunião agendada', status_anterior: '', status_novo: 'agendado', responsavel: 'Amanda',
    }) });
    return opId;
  }

  function viewResultados() {
    const h = hojeLocal();
    const absHoje = perfis.filter(p => diaLocal(p.abordado_em) === h).length;
    const fuHoje = perfis.filter(p => diaLocal(p.fu1_enviado_em) === h).length + perfis.filter(p => diaLocal(p.fu2_enviado_em) === h).length;
    const chave = p => (p.lista || 'sem lista') + '|' + (p.tipo || 'prospeccao');
    const listas = [...new Set(perfis.map(chave))].sort().reverse();
    const linhas = listas.map(k => {
      const [l, t] = k.split('|');
      const ps = perfis.filter(p => chave(p) === k);
      const n = s => ps.filter(p => s.includes(p.status)).length;
      const total = ps.length;
      const naoq = n(['nao_qualificado']);
      const abord = ps.filter(p => p.abordado_em).length;
      const resp = n(['respondeu', 'agendou']);
      const ag = n(['agendou']);
      const pct = (a, b) => b ? Math.round(a / b * 100) + '%' : '–';
      return `<tr><td>${l.match(/^\d{4}-/) ? fmt(l) : esc(l)} <span class="pr-pct">${t === 'boas_vindas' ? 'boas-vindas' : 'prospecção'}</span></td><td>${total}</td><td>${naoq} <span class="pr-pct">${pct(naoq, total)}</span></td><td>${n(['ja_abordada'])}</td><td>${abord}</td><td>${resp} <span class="pr-pct">${pct(resp, abord)}</span></td><td>${ag} <span class="pr-pct">${pct(ag, abord)}</span></td><td>${n(['sem_resposta', 'adiou'])}</td><td>${n(['na_lista'])}</td></tr>`;
    }).join('');
    const motivos = MOTIVOS.map(m => [m, perfis.filter(p => p.status === 'nao_qualificado' && (p.descarte_motivo || '').startsWith(m.split(' ')[0])).length]).filter(x => x[1]);
    const fimDe = p => p.status === 'adiou' ? 'Adiou (quer conversar depois)' : (p.encerrado_motivo || 'Sem motivo registrado');
    const fins = [...new Set(perfis.filter(p => p.status === 'sem_resposta' || p.status === 'adiou').map(fimDe))]
      .map(m => [m, perfis.filter(p => (p.status === 'sem_resposta' || p.status === 'adiou') && fimDe(p) === m).length]).sort((a, b) => b[1] - a[1]);
    return `
      <div class="auto-stats" style="margin-bottom:18px">
        <span><b>${absHoje}</b> abordagens hoje</span><span><b>${fuHoje}</b> follow-ups hoje</span>
        <span class="auto-stats-note">já entram sozinhos no registro do dia, não precisa digitar</span>
      </div>
      <table class="pr-res">
        <thead><tr><th>Lista</th><th>Perfis</th><th>Não qualificados</th><th>Já abordadas</th><th>Abordados</th><th>Responderam</th><th>Agendaram</th><th>Encerradas</th><th>Faltam</th></tr></thead>
        <tbody>${linhas || '<tr><td colspan="9">Sem listas ainda.</td></tr>'}</tbody>
      </table>
      ${fins.length ? `<div class="auto-lbl" style="margin-top:20px">Por que encerraram (depois de abordadas)</div>
        <div class="auto-stats">${fins.map(([m, c]) => `<span><b>${c}</b> ${esc(m)}</span>`).join('')}</div>` : ''}
      ${motivos.length ? `<div class="auto-lbl" style="margin-top:20px">Por que não qualificaram</div>
        <div class="auto-stats">${motivos.map(([m, c]) => `<span><b>${c}</b> ${esc(m)}</span>`).join('')}</div>` : ''}`;
  }

  function render() {
    const nEnviar = perfis.filter(p => p.tipo !== 'boas_vindas' && p.status === 'na_lista').length;
    const nBoas = perfis.filter(p => p.tipo === 'boas_vindas' && p.status === 'na_lista').length;
    const nFu = perfis.filter(p => fuPendente(p)).length;
    const nResp = perfis.filter(p => p.status === 'respondeu').length;
    const badge = n => n ? ` <span class="fu-badge">${n}</span>` : '';
    const corpo = aba === 'boas' ? viewBoas() : aba === 'enviar' ? viewEnviar() : aba === 'followups' ? viewFollowups() : aba === 'conversa' ? viewConversa() : viewResultados();
    root().innerHTML = `
      <div class="auto-head">
        <div>
          <div class="section-title" style="margin-bottom:4px">Prospecção</div>
          <div class="auto-hint">Listas diárias do Muse: boas-vindas aos novos seguidores e prospecção (script PC 2027). Abre o perfil, copia, envia e marca.</div>
        </div>
        <button class="btn-sec" onclick="renderProspeccao()">Atualizar</button>
      </div>
      <div class="fu-tabs">
        <button class="fu-tab ${aba === 'boas' ? 'on' : ''}" onclick="prAba('boas')">Boas-vindas${badge(nBoas)}</button>
        <button class="fu-tab ${aba === 'enviar' ? 'on' : ''}" onclick="prAba('enviar')">Prospecção${badge(nEnviar)}</button>
        <button class="fu-tab ${aba === 'followups' ? 'on' : ''}" onclick="prAba('followups')">Follow-ups${badge(nFu)}</button>
        <button class="fu-tab ${aba === 'conversa' ? 'on' : ''}" onclick="prAba('conversa')">Conversas${badge(nResp)}</button>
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

  window.prAbrirAgenda = id => { agendando = id; render(); };
  window.prFecharAgenda = () => { agendando = null; render(); };
  window.prConfirmarAgenda = async id => {
    const p = P(id);
    const nome = document.getElementById('prAgNome').value.trim();
    const zap = document.getElementById('prAgZap').value.trim();
    const data = document.getElementById('prAgData').value;
    try {
      const opId = await criarNoCRM(p, nome, zap, data);
      await salvar(id, { status: 'agendou', agendou_em: new Date().toISOString(), oportunidade_id: opId, respondeu_em: p.respondeu_em || new Date().toISOString() });
      agendando = null; render();
    } catch (e) { erro(e); }
  };

  window.prAba = a => { aba = a; descartando = null; editando = null; encerrando = null; adiando = null; render(); };
  window.prCancelar = () => { descartando = null; editando = null; encerrando = null; adiando = null; render(); };
  window.prPedirAdiar = id => { adiando = id; encerrando = null; descartando = null; editando = null; render(); };
  window.prConfirmarAdiar = async id => {
    const data = document.getElementById('prAdiarData').value;
    if (!data) { erro(new Error('Escolha a data para retomar a conversa.')); return; }
    const det = (document.getElementById('prAdiarDet').value || '').trim() || null;
    try { await salvar(id, { status: 'adiou', retomar_em: data, encerrado_motivo: 'Adiou (quer conversar depois)', encerrado_detalhe: det, ultimo_contato_em: new Date().toISOString() }); adiando = null; render(); } catch (e) { erro(e); }
  };
  window.prPedirEncerrar = id => { encerrando = id; adiando = null; descartando = null; editando = null; render(); };
  window.prConfirmarEncerrar = async id => {
    const mot = document.getElementById('prFimMot').value;
    const det = (document.getElementById('prFimDet').value || '').trim() || null;
    const adiou = mot.startsWith('Adiou');
    const data = document.getElementById('prFimData').value;
    if (adiou && !data) { erro(new Error('Coloque a data para retomar a conversa.')); return; }
    const dados = { status: adiou ? 'adiou' : 'sem_resposta', encerrado_motivo: mot, encerrado_detalhe: det, encerrado_em: new Date().toISOString(), retomar_em: adiou ? data : null };
    try { await salvar(id, dados); encerrando = null; render(); } catch (e) { erro(e); }
  };
  window.prRetomei = async id => {
    const agora = new Date().toISOString();
    try { await salvar(id, { status: 'respondeu', ultimo_contato_em: agora, fu_conversa_em: agora }); render(); } catch (e) { erro(e); }
  };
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
  window.prDaReserva = async id => {
    try { await salvar(id, { status: 'na_lista' }); render(); } catch (e) { erro(e); }
  };
  window.prReservaTodos = async () => {
    try {
      await api('prospeccao_perfis?status=eq.reserva', { method: 'PATCH', body: JSON.stringify({ status: 'na_lista' }) });
      perfis.forEach(p => { if (p.status === 'reserva') p.status = 'na_lista'; });
      render();
    } catch (e) { erro(e); }
  };
  window.prJaAbordada = async id => {
    try { await salvar(id, { status: 'ja_abordada', descarte_motivo: 'Já tinha sido abordada antes', feito_por: usuaria() }); render(); } catch (e) { erro(e); }
  };
  window.prContato = async (id, fu) => {
    const agora = new Date().toISOString();
    try { await salvar(id, fu ? { ultimo_contato_em: agora, fu_conversa_em: agora } : { ultimo_contato_em: agora }); render(); } catch (e) { erro(e); }
  };
  window.prCopiarTexto = async (btn, t) => {
    try { await navigator.clipboard.writeText(t); }
    catch (e) { const x = document.createElement('textarea'); x.value = t; document.body.appendChild(x); x.select(); document.execCommand('copy'); x.remove(); }
    const o = btn.textContent; btn.textContent = 'Copiado ✓'; setTimeout(() => { btn.textContent = o; }, 1800);
  };
  window.prStatus = async (id, status) => {
    const agora0 = new Date().toISOString();
    const extra = status === 'respondeu' ? { respondeu_em: agora0, ultimo_contato_em: agora0 } : status === 'agendou' ? { agendou_em: new Date().toISOString() } : {};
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

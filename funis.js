// Central → Funis: do primeiro contato à venda (lê relatorio_funis no Supabase)
(function(){
  const NOMES = { pc:'PC (prospecção)', bv_lista:'BV lista (novos seguidores)', bv:'BV formulário', reativacao:'Reativação', aplicacao:'Aplicação Lapidar', isca:'Isca', outro:'Outro / sem funil' };
  let periodo = 'mes';
  let dados = null;

  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  const p = (a, b) => { if (!b) return '—'; const v = a / b * 100; return (v > 0 && v < 10 ? v.toFixed(1).replace('.', ',') : Math.round(v)) + '%'; };
  const n = v => (v === null || v === undefined) ? '—' : v;
  const brl = v => 'R$ ' + Number(v || 0).toLocaleString('pt-BR');
  const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');

  function intervalo(){
    const hoje = new Date();
    if (periodo === '90') { const i = new Date(); i.setDate(i.getDate() - 89); return [iso(i), iso(hoje), 'últimos 90 dias']; }
    const ano = (typeof centralYear !== 'undefined') ? centralYear : hoje.getFullYear();
    if (periodo === 'ano') return [ano + '-01-01', ano + '-12-31', 'ano de ' + ano];
    const mes = (typeof centralMonth !== 'undefined') ? centralMonth : hoje.getMonth();
    const fim = new Date(ano, mes + 1, 0);
    return [iso(new Date(ano, mes, 1)), iso(fim), (typeof MONTHS_PT !== 'undefined' ? MONTHS_PT[mes] : mes + 1) + '/' + ano];
  }

  async function carregar(){
    const [i, f] = intervalo();
    const r = await fetch(SUPA_URL + '/rest/v1/rpc/relatorio_funis', {
      method: 'POST',
      headers: { apikey: SUPA_KEY, Authorization: 'Bearer ' + SUPA_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_inicio: i, p_fim: f })
    });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  }

  function leituras(d){
    const out = [];
    const fs = d.funis.filter(f => f.entraram || f.agendaram || f.abord_manual || f.abord_sistema);
    const comReun = fs.filter(f => f.compareceram >= 2);
    if (comReun.length > 1) {
      const melhor = [...comReun].sort((a, b) => b.ganhos / b.compareceram - a.ganhos / a.compareceram)[0];
      if (melhor.ganhos) out.push(['bom', `<b>${NOMES[melhor.fn]}</b> é o funil que mais fecha: ${p(melhor.ganhos, melhor.compareceram)} das reuniões realizadas viraram venda (${melhor.ganhos} de ${melhor.compareceram}).`]);
    }
    fs.forEach(f => {
      const abord = f.abord_manual + f.abord_sistema;
      if (abord >= 100 && f.agendaram / abord < 0.03)
        out.push(['atencao', `<b>${NOMES[f.fn]}</b>: ${abord} abordagens para ${f.agendaram} reuniões (${p(f.agendaram, abord)}). A abertura ou o convite estão travando antes da reunião.`]);
      const tentativas = f.compareceram + f.no_show;
      if (tentativas >= 4 && f.no_show / tentativas > 0.3)
        out.push(['atencao', `<b>${NOMES[f.fn]}</b>: ${p(f.no_show, tentativas)} de no-show. Vale reforçar a confirmação da reunião (véspera e 1h antes).`]);
      if (f.compareceram >= 3 && f.ganhos === 0)
        out.push(['atencao', `<b>${NOMES[f.fn]}</b>: ${f.compareceram} reuniões realizadas e nenhuma venda no período. Olhar público (qualificação) e condução da reunião.`]);
      if (f.formularios >= 5) {
        const q = f.form_qualif / f.formularios;
        if (q < 0.5) out.push(['atencao', `<b>${NOMES[f.fn]}</b>: só ${p(f.form_qualif, f.formularios)} dos formulários vieram qualificados. Sinal de que o conteúdo está atraindo quem ainda não é público.`]);
      }
    });
    (d.ganhos || []).filter(g => g.dias >= 30).forEach(g =>
      out.push(['info', `<b>${esc(g.nome)}</b> comprou ${g.dias} dias depois do primeiro contato (${NOMES[g.funil] || g.funil}). Follow-up longo também fecha.`]));
    const parados = (d.negociacoes || []).filter(x => x.sem_contato >= 7);
    if (parados.length) out.push(['atencao', `${parados.length} negociações estão há 7 dias ou mais sem nenhum contato registrado. Lista abaixo.`]);
    return out;
  }

  function tabela(d){
    const fs = d.funis.filter(f => f.entraram || f.agendaram || f.abord_manual || f.abord_sistema || f.ganhos || f.formularios);
    if (!fs.length) return '<div class="fn-vazio">Nada registrado neste período.</div>';
    const linhas = [
      ['Abordagens (1º contato)', f => (f.abord_manual + f.abord_sistema) || '—', f => f.abord_sistema ? `${f.abord_manual} manual · ${f.abord_sistema} pelo sistema` : ''],
      ['Follow-ups feitos', f => f.followups || '—'],
      ['Responderam', f => f.responderam || '—', f => (f.fn === 'pc' && f.abord_sistema) ? 'prospecção pelo sistema' : ''],
      ['Formulários (qualificados)', f => f.formularios ? `${f.formularios} (${f.form_qualif})` : '—'],
      ['Entraram no CRM', f => f.entraram || '—'],
      ['Convite para reunião', f => f.convites || '—'],
      ['Agendaram', f => f.agendaram || '—', f => { const a = f.abord_manual + f.abord_sistema; return (a && f.agendaram) ? p(f.agendaram, a) + ' das abordagens' : ''; }],
      ['Remarcações', f => f.remarcacoes || '—'],
      ['Compareceram', f => f.compareceram || '—'],
      ['No-show', f => f.no_show || '—', f => f.no_show ? p(f.no_show, f.compareceram + f.no_show) + ' das reuniões marcadas' : ''],
      ['Compraram', f => f.ganhos || '—', f => (f.compareceram && f.ganhos) ? p(f.ganhos, f.compareceram) + ' das reuniões' : ''],
      ['Faturamento', f => f.faturamento ? brl(f.faturamento) : '—'],
      ['Perdidos', f => f.perdidos || '—'],
      ['Dias do 1º contato à compra', f => n(f.dias_ate_comprar)],
      ['Dias em negociação até fechar', f => n(f.dias_negociacao)],
      ['Contatos até comprar', f => f.contatos_ganho ? f.contatos_ganho : '—'],
      ['Contatos até desistir', f => f.contatos_perdido ? f.contatos_perdido : '—'],
    ];
    return `<div class="fn-tab-wrap"><table class="fn-tab"><thead><tr><th></th>${fs.map(f => `<th>${NOMES[f.fn]}</th>`).join('')}</tr></thead><tbody>${
      linhas.map(([rot, val, sub]) => `<tr><td>${rot}</td>${fs.map(f => {
        const s = sub ? sub(f) : '';
        return `<td><b>${val(f)}</b>${s ? `<small>${s}</small>` : ''}</td>`;
      }).join('')}</tr>`).join('')
    }</tbody></table></div>`;
  }

  function negociacoes(d){
    const lista = (d.negociacoes || []).slice().sort((a, b) => b.sem_contato - a.sem_contato);
    if (!lista.length) return '';
    return `<details class="fn-neg" ${lista.some(x => x.sem_contato >= 7) ? 'open' : ''}><summary>Negociações e propostas em aberto (${lista.length})</summary>
      <div class="fn-neg-lista">${lista.map(x => `<button class="fn-neg-item ${x.sem_contato >= 7 ? 'parada' : ''}" onclick="showTabByName('crm');setTimeout(()=>crmAbrirFicha('${x.id}'),400)">
        <span class="fn-neg-nome">${esc(x.nome || 'Sem nome')}</span>
        <span>${NOMES[x.funil] || x.funil}</span>
        <span>${x.dias} dias em negociação</span>
        <span class="fn-neg-sc">${x.sem_contato >= 1 ? x.sem_contato + ' dias sem contato' : 'contato hoje'}</span>
        <span>${x.contatos} contato${x.contatos === 1 ? '' : 's'} registrado${x.contatos === 1 ? '' : 's'}</span>
      </button>`).join('')}</div></details>`;
  }

  function ganhos(d){
    if (!(d.ganhos || []).length) return '';
    return `<div class="fn-ganhos"><div class="fn-sub">Vendas do período</div>${d.ganhos.map(g =>
      `<div class="fn-ganho"><b>${esc(g.nome)}</b> · ${NOMES[g.funil] || g.funil} · ${brl(g.valor)} · ${g.dias} dias do 1º contato${g.remarcacoes ? ` · remarcou ${g.remarcacoes}x` : ''}</div>`).join('')}</div>`;
  }

  async function render(){
    const el = document.getElementById('centralFunis');
    if (!el) return;
    const [, , rotulo] = intervalo();
    el.innerHTML = `<div class="fn-topo"><div class="fn-periodos">${[['mes','Mês selecionado'],['90','Últimos 90 dias'],['ano','Ano']].map(([k, l]) =>
      `<button class="period-tab ${periodo === k ? 'active' : ''}" onclick="fnPeriodo('${k}')">${l}</button>`).join('')}</div><span class="fn-rot">${rotulo}</span></div><div class="fn-vazio">Carregando...</div>`;
    try { dados = await carregar(); }
    catch (e) { el.querySelector('.fn-vazio').textContent = 'Não consegui carregar os funis agora.'; return; }
    const ls = leituras(dados);
    let pend = [];
    try { pend = await carregarPendencias(); } catch (e) {}
    el.innerHTML = el.querySelector('.fn-topo').outerHTML + htmlPendencias(pend, false) +
      (ls.length ? `<div class="fn-leituras">${ls.map(([t, txt]) => `<div class="fn-leitura ${t}">${txt}</div>`).join('')}</div>` : '') +
      tabela(dados) + negociacoes(dados) + ganhos(dados) +
      `<div class="fn-nota">Contatos e remarcações passaram a ser registrados um a um em 16/12/2026. Antes disso só existem as contagens diárias, então "contatos até comprar" ganha precisão daqui para frente.</div>`;
  }

  // ── Registros incompletos (o que falta registrar no CRM) ──
  async function carregarPendencias(){
    const r = await fetch(SUPA_URL + '/rest/v1/rpc/crm_pendencias', {
      method: 'POST', headers: { apikey: SUPA_KEY, Authorization: 'Bearer ' + SUPA_KEY, 'Content-Type': 'application/json' }, body: '{}'
    });
    if (!r.ok) return [];
    const lista = await r.json();
    const porPessoa = {};
    lista.forEach(x => { (porPessoa[x.id] = porPessoa[x.id] || { id: x.id, nome: x.nome, motivos: [] }).motivos.push(x.motivo); });
    return Object.values(porPessoa);
  }
  function abrir(id){ return `showTabByName('crm');setTimeout(()=>crmAbrirFicha('${id}'),400)`; }
  function htmlPendencias(ps, compacto){
    if (!ps.length) return '';
    return `<details class="fn-pend"${compacto ? '' : ' open'}><summary>${ps.length} ${ps.length === 1 ? 'registro incompleto' : 'registros incompletos'} no CRM</summary>
      <div class="fn-pend-lista">${ps.map(x => `<button class="fn-pend-item" onclick="${compacto ? `crmAbrirFicha('${x.id}')` : abrir(x.id)}"><b>${esc(x.nome)}</b><span>${x.motivos.map(esc).join(' · ')}</span></button>`).join('')}</div></details>`;
  }
  window.renderPendenciasCRM = async function(){
    const el = document.getElementById('crmPendBanner'); if (!el) return;
    try { el.innerHTML = htmlPendencias(await carregarPendencias(), true); } catch (e) { el.innerHTML = ''; }
  };

  window.fnPeriodo = k => { periodo = k; render(); };
  window.renderFunisCentral = render;
})();

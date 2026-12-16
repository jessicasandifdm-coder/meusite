// Dashboard Anual: leitura do ano e planejamento do próximo (lê relatorio_anual no Supabase)
(function(){
  const MES = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];
  const NOMES = { pc:'PC (prospecção)', bv:'BV formulário', bv_lista:'BV lista', reativacao:'Reativação', followup:'Follow-up (registro antigo)', isca:'Isca', stories:'Stories', aplicacao:'Aplicação Lapidar', outro:'Outro' };
  const DIAS = ['', 'Segunda','Terça','Quarta','Quinta','Sexta','Sábado','Domingo'];
  let ano = null, dados = null;

  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  const brl = v => 'R$ ' + Math.round(Number(v || 0)).toLocaleString('pt-BR');
  const num = v => Math.round(Number(v || 0)).toLocaleString('pt-BR');
  const taxa = (a, b) => { if (!b) return null; return a / b * 100; };
  const pf = v => v === null ? '—' : (v > 0 && v < 10 ? v.toFixed(1).replace('.', ',') : Math.round(v)) + '%';
  const dm = iso => { const [y, m, d] = iso.split('-'); return d + '/' + m; };
  const fimSemana = iso => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + 6); return String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0'); };

  async function carregar(a){
    const r = await fetch(SUPA_URL + '/rest/v1/rpc/relatorio_anual', {
      method: 'POST', headers: { apikey: SUPA_KEY, Authorization: 'Bearer ' + SUPA_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_ano: a })
    });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  }

  function totais(d){
    const t = { abord: 0, agend: 0, realiz: 0, noshow: 0, vendas: 0, valor: 0 };
    d.meses.forEach(m => Object.keys(t).forEach(k => t[k] += Number(m[k] || 0)));
    t.ativos = d.meses.filter(m => m.abord > 0 || m.agend > 0 || m.vendas > 0).length || 1;
    // no-show só é registrado desde ago: comparar com as reuniões realizadas no mesmo período
    t.realizDesdeNs = d.meses.filter(m => m.m >= 8 || d.ano > 2026).reduce((s, m) => s + Number(m.realiz || 0), 0);
    const cv = d.meses.filter(m => m.valor > 0);
    t.ticket = cv.reduce((s, m) => s + Number(m.vendas), 0) ? cv.reduce((s, m) => s + Number(m.valor), 0) / cv.reduce((s, m) => s + Number(m.vendas), 0) : 0;
    return t;
  }

  function leituras(d, t){
    const out = [];
    const comFat = d.meses.filter(m => m.valor > 0);
    if (comFat.length) {
      const top = [...comFat].sort((a, b) => b.valor - a.valor)[0];
      out.push(`<b>${MES[top.m - 1]}</b> foi o mês de maior faturamento (${brl(top.valor)}, ${top.vendas} ${top.vendas == 1 ? 'venda' : 'vendas'}).`);
    }
    const prod = d.meses.filter(m => m.abord >= 100).map(m => ({ ...m, t: m.agend / m.abord })).sort((a, b) => b.t - a.t);
    if (prod.length >= 3) out.push(`Mês mais produtivo na prospecção: <b>${MES[prod[0].m - 1]}</b>, com ${pf(prod[0].t * 100)} das abordagens virando reunião. O menos produtivo foi <b>${MES[prod[prod.length - 1].m - 1]}</b> (${pf(prod[prod.length - 1].t * 100)}).`);
    const s1 = d.meses.filter(m => m.m <= 6), s2 = d.meses.filter(m => m.m > 6);
    const soma = (a, k) => a.reduce((s, m) => s + Number(m[k] || 0), 0);
    if (soma(s2, 'agend') && soma(s1, 'agend')) out.push(`2º semestre: ${soma(s2, 'agend')} reuniões agendadas e ${brl(soma(s2, 'valor'))}, contra ${soma(s1, 'agend')} e ${brl(soma(s1, 'valor'))} no 1º.`);
    const fs = d.funis.filter(f => f.realiz >= 3);
    if (fs.length > 1) {
      const melhor = [...fs].sort((a, b) => b.vendas / b.realiz - a.vendas / a.realiz)[0];
      out.push(`O funil que mais fecha é <b>${NOMES[melhor.funil] || melhor.funil}</b>: ${melhor.vendas} vendas em ${melhor.realiz} reuniões (${pf(taxa(melhor.vendas, melhor.realiz))}).`);
      const pc = d.funis.find(f => f.funil === 'pc');
      if (pc && pc.abord) out.push(`No PC foram ${num(pc.abord)} abordagens para ${pc.agend} reuniões: uma reunião a cada ${Math.round(pc.abord / Math.max(pc.agend, 1))} abordagens.`);
    }
    const tent = t.realizDesdeNs + t.noshow;
    if (t.noshow && tent) out.push(`No-show desde agosto: ${pf(taxa(t.noshow, tent))} das reuniões marcadas. Cada ponto a menos aqui é reunião sem precisar abordar mais ninguém.`);
    const dow = (d.dias_semana || []).filter(x => x.dia <= 5);
    if (dow.length >= 4) {
      const ag = [...dow].sort((a, b) => b.agend - a.agend)[0], re = [...dow].sort((a, b) => b.realiz - a.realiz)[0];
      out.push(`Dia que mais agenda: <b>${DIAS[ag.dia]}</b>. Dia com mais reuniões realizadas: <b>${DIAS[re.dia]}</b>.`);
    }
    return out;
  }

  function blocoMeses(d){
    const max = Math.max(...d.meses.map(m => Number(m.valor) || 0), 1);
    const top3 = [...d.meses].filter(m => m.valor > 0).sort((a, b) => b.valor - a.valor).slice(0, 3).map(m => m.m);
    return `<div class="an-meses">${d.meses.map(m => {
      const h = Math.max(4, Math.round((Number(m.valor) || 0) / max * 110));
      const t = m.abord ? pf(taxa(m.agend, m.abord)) : '—';
      return `<button class="an-mes ${top3.includes(m.m) ? 'top' : ''}" onclick="currentMonth=${m.m - 1};showTabByName('mensal')" title="Abrir ${MES[m.m - 1]} no mensal">
        <div class="an-bar-wrap"><div class="an-bar" style="height:${h}px"></div></div>
        <div class="an-mes-nome">${MES[m.m - 1]}</div>
        <div class="an-mes-val">${m.valor > 0 ? brl(m.valor).replace('R$ ', 'R$') : '—'}</div>
        <div class="an-mes-sub">${m.vendas || 0} vend · ${m.agend || 0} reun</div>
        <div class="an-mes-sub">${t} abord→reun</div>
      </button>`;
    }).join('')}</div>`;
  }

  function blocoFunis(d){
    if (!d.funis.length) return '';
    return `<div class="an-tab-wrap"><table class="an-tab"><thead><tr><th>Funil</th><th>Abordagens</th><th>Agendaram</th><th>Realizadas</th><th>No-show</th><th>Vendas</th><th>Faturamento</th><th>Abord→reunião</th><th>Reunião→venda</th><th>R$ por reunião</th></tr></thead><tbody>${
      d.funis.map(f => `<tr><td><b>${NOMES[f.funil] || esc(f.funil)}</b></td><td>${f.abord ? num(f.abord) : '—'}</td><td>${f.agend || '—'}</td><td>${f.realiz || '—'}</td><td>${f.noshow || '—'}</td><td>${f.vendas || '—'}</td><td>${f.valor ? brl(f.valor) : '—'}</td><td>${f.abord ? pf(taxa(f.agend, f.abord)) : '—'}</td><td>${f.realiz ? pf(taxa(f.vendas, f.realiz)) : '—'}</td><td>${f.realiz && f.valor ? brl(f.valor / f.realiz) : '—'}</td></tr>`).join('')
    }</tbody></table></div>`;
  }

  function blocoSemanas(d){
    const lin = (s, foco) => `<div class="an-sem"><b>${dm(s.ini)} a ${fimSemana(s.ini)}</b><span>${foco === 'v' ? `${s.vendas} ${s.vendas == 1 ? 'venda' : 'vendas'} · ${brl(s.valor)}` : `${s.agend} agendadas · ${s.realiz} realizadas`}</span><span class="an-sem-sub">${num(s.abord)} abordagens na semana</span></div>`;
    const dow = (d.dias_semana || []).filter(x => x.dia <= 6);
    const maxD = Math.max(...dow.map(x => x.agend + x.realiz), 1);
    return `<div class="an-grid3">
      <div class="card"><div class="an-h">Semanas que mais venderam</div>${(d.semanas_vendas || []).map(s => lin(s, 'v')).join('') || '<div class="an-vazio">Sem vendas no ano.</div>'}</div>
      <div class="card"><div class="an-h">Semanas que mais agendaram</div>${(d.semanas_agenda || []).map(s => lin(s, 'a')).join('') || '<div class="an-vazio">—</div>'}</div>
      <div class="card"><div class="an-h">Dias da semana <small>(desde ago)</small></div>${dow.map(x => `<div class="an-dow"><span>${DIAS[x.dia]}</span><div class="an-dow-bar"><i style="width:${Math.round(x.agend / maxD * 100)}%"></i><i class="r" style="width:${Math.round(x.realiz / maxD * 100)}%"></i></div><span class="an-dow-n">${x.agend} ag · ${x.realiz} re · ${x.vendas} v</span></div>`).join('')}<div class="an-legenda"><i></i> agendadas <i class="r"></i> realizadas</div></div>
    </div>`;
  }

  // ── Projeção do próximo ano ──
  function lerProj(t){
    let salvo = {};
    try { salvo = JSON.parse(localStorage.getItem('js_projecao_' + (ano + 1)) || '{}'); } catch (e) {}
    const ticket = Math.round(t.ticket) || 3500;
    return {
      meta: salvo.meta ?? (Math.round((t.valor * 1.5) / 1000) * 1000 || 120000),
      ticket: salvo.ticket ?? ticket,
      abAg: salvo.abAg ?? +(taxa(t.agend, t.abord) || 2).toFixed(1),
      comp: salvo.comp ?? Math.round(taxa(t.realizDesdeNs, t.realizDesdeNs + t.noshow) || 70),
      fech: salvo.fech ?? Math.round(taxa(t.vendas, t.realiz) || 15),
    };
  }
  function calcProj(p){
    const vendasAno = p.ticket ? p.meta / p.ticket : 0;
    const reun = p.fech ? vendasAno / (p.fech / 100) : 0;
    const agend = p.comp ? reun / (p.comp / 100) : 0;
    const abord = p.abAg ? agend / (p.abAg / 100) : 0;
    const m = x => x / 12;
    return { vendasAno, reun, agend, abord, mes: { vendas: m(vendasAno), reun: m(reun), agend: m(agend), abord: m(abord) }, dia: m(abord) / 21 };
  }
  function blocoProjecao(t){
    const p = lerProj(t), c = calcProj(p);
    const ceil = x => Math.ceil(x);
    const campo = (k, rot, suf, passo) => `<label class="an-in"><span>${rot}</span><div><input type="number" step="${passo}" value="${p[k]}" oninput="anProj('${k}',this.value)">${suf ? `<em>${suf}</em>` : ''}</div></label>`;
    return `<div class="card an-proj">
      <div class="an-h">Projeção ${ano + 1}</div>
      <div class="an-proj-sub">As taxas já vêm preenchidas com o que aconteceu em ${ano}. Ajuste a meta e veja o volume que precisa existir por mês.</div>
      <div class="an-ins">${campo('meta', 'Meta de faturamento no ano', 'R$', 1000)}${campo('ticket', 'Ticket médio', 'R$', 100)}${campo('abAg', 'Abordagem → reunião', '%', 0.1)}${campo('comp', 'Comparecimento', '%', 1)}${campo('fech', 'Reunião → venda', '%', 1)}</div>
      <div class="an-res">
        <div><b>${ceil(c.mes.vendas)}</b><span>vendas por mês</span><small>${ceil(c.vendasAno)} no ano</small></div>
        <div><b>${ceil(c.mes.reun)}</b><span>reuniões realizadas por mês</span><small>${ceil(c.reun)} no ano</small></div>
        <div><b>${ceil(c.mes.agend)}</b><span>agendamentos por mês</span><small>contando o no-show</small></div>
        <div><b>${num(ceil(c.mes.abord))}</b><span>abordagens por mês</span><small>${ceil(c.dia)} por dia útil</small></div>
      </div>
      <div class="an-proj-nota">Leitura: melhorar a taxa de abordagem→reunião ou o comparecimento reduz direto o volume de abordagens. Teste mudando os números.</div>
    </div>`;
  }
  window.anProj = (k, v) => {
    const t = totais(dados), p = lerProj(t);
    p[k] = Number(v) || 0;
    try { localStorage.setItem('js_projecao_' + (ano + 1), JSON.stringify(p)); } catch (e) {}
    const el = document.querySelector('#anualRoot .an-proj');
    if (el) {
      const foco = document.activeElement && document.activeElement.getAttribute('oninput');
      el.outerHTML = blocoProjecao(t);
      if (foco) { const i = document.querySelector(`#anualRoot .an-proj input[oninput="${foco}"]`); if (i) { i.focus(); const l = i.value.length; try { i.setSelectionRange(l, l); } catch (e) {} } }
    }
  };

  async function render(){
    const root = document.getElementById('anualRoot');
    if (!root) return;
    if (ano === null) ano = (typeof currentYear !== 'undefined') ? currentYear : new Date().getFullYear();
    root.innerHTML = `<div class="an-vazio">Carregando o ano...</div>`;
    try { dados = await carregar(ano); } catch (e) { root.innerHTML = '<div class="an-vazio">Não consegui carregar o ano agora.</div>'; return; }
    const t = totais(dados);
    const tent = t.realizDesdeNs + t.noshow;
    root.innerHTML = `
      <div class="an-topo"><div><p class="page-title">Ano ${ano}</p><p class="page-sub">O que funcionou, quando funcionou e o que isso pede para ${ano + 1}</p></div>
        <div class="an-anos"><button class="btn-sec" onclick="anAno(-1)">← ${ano - 1}</button><button class="btn-sec" onclick="anAno(1)">${ano + 1} →</button></div></div>
      <div class="an-kpis">
        <div class="kpi-card"><div class="kpi-val" style="color:var(--g4)">${brl(t.valor)}</div><div class="kpi-lbl">Faturamento no ano · média ${brl(t.valor / t.ativos)}/mês</div></div>
        <div class="kpi-card"><div class="kpi-val">${t.vendas}</div><div class="kpi-lbl">Vendas · ticket médio ${t.ticket ? brl(t.ticket) : '—'}</div></div>
        <div class="kpi-card"><div class="kpi-val">${t.realiz}</div><div class="kpi-lbl">Reuniões realizadas · ${pf(taxa(t.vendas, t.realiz))} viraram venda</div></div>
        <div class="kpi-card"><div class="kpi-val">${num(t.abord)}</div><div class="kpi-lbl">Abordagens · ${pf(taxa(t.agend, t.abord))} viraram reunião</div></div>
        <div class="kpi-card"><div class="kpi-val" style="color:var(--coral)">${tent ? pf(taxa(t.noshow, tent)) : '—'}</div><div class="kpi-lbl">No-show (desde ago)</div></div>
      </div>
      <div class="sh"><span class="sh-label">Leituras do ano</span><div class="sh-line"></div></div>
      <div class="an-leituras">${leituras(dados, t).map(x => `<div class="an-leitura">${x}</div>`).join('')}</div>
      <div class="sh"><span class="sh-label">Mês a mês (os 3 melhores em destaque · clique para abrir o mensal)</span><div class="sh-line"></div></div>
      ${blocoMeses(dados)}
      <div class="sh"><span class="sh-label">Funis no ano</span><div class="sh-line"></div></div>
      ${blocoFunis(dados)}
      <div class="sh"><span class="sh-label">Melhores semanas e dias</span><div class="sh-line"></div></div>
      ${blocoSemanas(dados)}
      <div class="sh"><span class="sh-label">Planejamento</span><div class="sh-line"></div></div>
      ${blocoProjecao(t)}
      <div class="an-nota">Até 14/08 os agendamentos e reuniões vêm do registro diário antigo (por canal). Depois disso, vêm do CRM. Vendas registradas no antigo sem valor aparecem sem faturamento.</div>`;
  }
  window.anAno = d => { ano += d; render(); };
  window.renderAnualPlanejamento = render;
})();

/* ══════════════════════════════════════════════════
   AUTOMAÇÕES — comentário → DM (substitui o ManyChat)
   Tabelas: ig_automacoes (configuração) e ig_disparos (quem comentou).
   O robô que responde fica na função ig-webhook do Supabase.
   ══════════════════════════════════════════════════ */
(function () {
  const BASE = 'https://lnfghtlrzoioaotamzvy.supabase.co';
  const ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImxuZmdodGxyem9pb2FvdGFtenZ5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzY3MDg5MTMsImV4cCI6MjA5MjI4NDkxM30.lNHckve8P--rp9axdwZ6v6zTl4LLnk-1xY_kJS3wfFo';
  // O js-auth.js troca o Authorization pelo token da usuária logada
  const H = { apikey: ANON, Authorization: 'Bearer ' + ANON, 'Content-Type': 'application/json' };

  let automacoes = [];
  let disparos = [];
  let posts = null; // null = ainda não carregou
  let postsInfo = '';
  let editando = null; // objeto em edição (ou null)

  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const root = () => document.getElementById('autoRoot');

  async function api(path, opts = {}) {
    const r = await fetch(BASE + '/rest/v1/' + path, Object.assign({ headers: H }, opts));
    if (!r.ok) throw new Error('HTTP ' + r.status + ': ' + (await r.text()));
    return r.status === 204 ? null : r.json().catch(() => null);
  }

  async function carregar() {
    const desde = new Date(Date.now() - 30 * 864e5).toISOString();
    [automacoes, disparos] = await Promise.all([
      api('ig_automacoes?select=*&order=criado_em.asc'),
      api('ig_disparos?select=*&criado_em=gte.' + desde + '&order=criado_em.desc&limit=500'),
    ]);
  }

  async function carregarPosts() {
    try {
      const r = await fetch(BASE + '/functions/v1/ig-posts', { headers: { apikey: ANON, Authorization: 'Bearer ' + ANON } });
      const d = await r.json();
      posts = d.posts || [];
      postsInfo = d.conectado === false ? 'Instagram ainda não conectado. Por enquanto, deixe "todos os posts".' : (d.erro ? 'Não consegui buscar os posts: ' + d.erro : '');
    } catch (e) {
      posts = [];
      postsInfo = 'Não consegui buscar os posts agora.';
    }
  }

  function contagem(id) {
    const d = disparos.filter(x => x.automacao_id === id);
    return { total: d.length, ok: d.filter(x => x.status === 'enviado').length, erro: d.filter(x => x.status === 'erro' || x.status === 'parcial').length };
  }

  function render() {
    if (editando) return renderForm();
    const conectado = posts && postsInfo === '';
    const cards = automacoes.map(a => {
      const c = contagem(a.id);
      return `
      <div class="auto-card">
        <div class="auto-card-top">
          <div>
            <div class="auto-nome">${esc(a.nome || 'Sem nome')}</div>
            <div class="auto-palavras">${a.qualquer_comentario ? '<span class="auto-kw">Qualquer comentário</span>' : a.palavras.map(p => `<span class="auto-kw">${esc(p)}</span>`).join('')}</div>
          </div>
          <label class="auto-switch" title="${a.ativo ? 'Ligada' : 'Desligada'}">
            <input type="checkbox" ${a.ativo ? 'checked' : ''} onchange="autoToggle('${a.id}', this.checked)"><span></span>
          </label>
        </div>
        <div class="auto-meta">${a.media_ids.length ? a.media_ids.length + ' post(s) escolhido(s)' : 'Todos os posts'}${a.onde_usar ? ' · ' + esc(a.onde_usar) : ''}</div>
        <div class="auto-stats">
          <span><b>${c.total}</b> comentaram</span><span><b>${c.ok}</b> DMs enviadas</span>${c.erro ? `<span class="auto-err"><b>${c.erro}</b> com erro</span>` : ''}
          <span class="auto-stats-note">últimos 30 dias</span>
        </div>
        <div class="auto-actions">
          <button class="btn-sec" onclick="autoEditar('${a.id}')">Editar</button>
          <button class="btn-sec" onclick="autoVerDisparos('${a.id}')">Quem comentou</button>
        </div>
      </div>`;
    }).join('');

    root().innerHTML = `
      <div class="auto-head">
        <div>
          <p class="page-title">Automações</p>
          <p class="page-sub">Comentou a palavra → resposta no comentário + DM com botão</p>
        </div>
        <button class="add-material-btn" onclick="autoNova()">+ Nova automação</button>
      </div>
      ${!conectado && posts ? `<div class="auto-aviso">${esc(postsInfo)}</div>` : ''}
      <div class="auto-grid">${cards || '<p class="auto-vazio">Nenhuma automação ainda.</p>'}</div>
      <div id="autoDisparos"></div>`;
  }

  function campoLista(arr, n) {
    const out = (arr || []).slice(0, n);
    while (out.length < n) out.push('');
    return out;
  }

  function renderForm() {
    const a = editando;
    const resp = campoLista(a.respostas_publicas, 3);
    const sel = new Set(a.media_ids || []);
    const listaPosts = posts === null
      ? '<p class="auto-hint">Carregando posts...</p>'
      : posts.length
        ? `<div class="auto-posts">${posts.map(p => `
            <label class="auto-post ${sel.has(p.id) ? 'on' : ''}">
              <input type="checkbox" value="${esc(p.id)}" ${sel.has(p.id) ? 'checked' : ''} onchange="this.parentElement.classList.toggle('on', this.checked)">
              ${p.capa ? `<img src="${esc(p.capa)}" alt="" loading="lazy">` : '<div class="auto-post-sem"></div>'}
              <span class="auto-post-tipo">${esc(p.tipo)} · ${new Date(p.data).toLocaleDateString('pt-BR')}</span>
              <span class="auto-post-leg">${esc(p.legenda)}</span>
            </label>`).join('')}</div>`
        : `<p class="auto-hint">${esc(postsInfo || 'Nenhum post encontrado.')}</p>`;

    root().innerHTML = `
      <div class="auto-head">
        <div>
          <p class="page-title">${a.id ? 'Editar automação' : 'Nova automação'}</p>
          <p class="page-sub">Nada é enviado enquanto a automação estiver desligada</p>
        </div>
      </div>
      <div class="auto-form card">
        <label class="auto-lbl">Nome (só pra ti)</label>
        <input class="auto-in" id="afNome" value="${esc(a.nome)}" placeholder="Ex.: Quiz da decisão">

        <label class="auto-lbl">Quando disparar</label>
        <label class="auto-radio"><input type="radio" name="afGatilho" value="palavra" ${a.qualquer_comentario ? '' : 'checked'} onchange="autoGatilho()"> Quando comentar uma palavra</label>
        <label class="auto-radio"><input type="radio" name="afGatilho" value="qualquer" ${a.qualquer_comentario ? 'checked' : ''} onchange="autoGatilho()"> Qualquer comentário (só nos posts que eu escolher)</label>

        <div id="afPalavrasBox" style="display:${a.qualquer_comentario ? 'none' : 'block'}">
        <label class="auto-lbl">Palavra que a pessoa comenta</label>
        <input class="auto-in" id="afPalavras" value="${esc((a.palavras || []).join(', '))}" placeholder="Ex.: QUIZ  (se for mais de uma, separa por vírgula)">
        <p class="auto-hint">Não importa maiúscula, minúscula ou acento. A palavra pode estar no meio do comentário.</p>
        </div>
        <p class="auto-hint" id="afQualquerHint" style="display:${a.qualquer_comentario ? 'block' : 'none'}">Todo comentário nos posts escolhidos recebe resposta e DM, uma vez por pessoa. Se o comentário tiver a palavra de outra automação, vale a da palavra.</p>

        <label class="auto-lbl">Onde eu uso (anotação)</label>
        <input class="auto-in" id="afOnde" value="${esc(a.onde_usar)}" placeholder="Ex.: Reels curtos de comparação">

        <label class="auto-lbl">Em quais posts</label>
        <label class="auto-radio" id="afEscopoTodos" style="display:${a.qualquer_comentario ? 'none' : 'flex'}"><input type="radio" name="afEscopo" value="todos" ${sel.size || a.qualquer_comentario ? '' : 'checked'} onchange="autoEscopo()"> Todos os posts</label>
        <label class="auto-radio"><input type="radio" name="afEscopo" value="escolher" ${sel.size || a.qualquer_comentario ? 'checked' : ''} onchange="autoEscopo()"> Só nos posts que eu escolher</label>
        <div id="afPostsBox" style="display:${sel.size || a.qualquer_comentario ? 'block' : 'none'}">${listaPosts}</div>

        <label class="auto-lbl">Respostas públicas no comentário (o sistema sorteia uma)</label>
        ${resp.map((r, i) => `<input class="auto-in" id="afResp${i}" value="${esc(r)}" placeholder="Resposta ${i + 1}">`).join('')}

        <label class="auto-lbl">Mensagem da DM</label>
        <textarea class="auto-in auto-ta" id="afDm" rows="7" maxlength="640" placeholder="Texto que chega no direct">${esc(a.dm_texto)}</textarea>
        <p class="auto-hint">Até 640 caracteres quando tem botão.</p>

        <div class="auto-row">
          <div>
            <label class="auto-lbl">Texto do botão</label>
            <input class="auto-in" id="afBotao" maxlength="20" value="${esc(a.botao_texto)}" placeholder="Ex.: Fazer o quiz">
            <p class="auto-hint">Até 20 caracteres.</p>
          </div>
          <div>
            <label class="auto-lbl">Link do botão</label>
            <input class="auto-in" id="afLink" value="${esc(a.botao_url)}" placeholder="https://...">
          </div>
        </div>

        <label class="auto-radio auto-ativo"><input type="checkbox" id="afAtivo" ${a.ativo ? 'checked' : ''}> Automação ligada</label>

        <div class="auto-actions">
          <button class="add-material-btn" onclick="autoSalvar()">Salvar</button>
          <button class="btn-sec" onclick="autoCancelar()">Cancelar</button>
          ${a.id ? `<button class="btn-sec auto-del" onclick="autoExcluir('${a.id}')">Excluir</button>` : ''}
        </div>
        <p class="auto-hint" id="afMsg"></p>
      </div>`;
  }

  window.autoEscopo = function () {
    const escolher = document.querySelector('input[name=afEscopo]:checked').value === 'escolher';
    document.getElementById('afPostsBox').style.display = escolher ? 'block' : 'none';
  };

  window.autoGatilho = function () {
    const qualquer = document.querySelector('input[name=afGatilho]:checked').value === 'qualquer';
    document.getElementById('afPalavrasBox').style.display = qualquer ? 'none' : 'block';
    document.getElementById('afQualquerHint').style.display = qualquer ? 'block' : 'none';
    document.getElementById('afEscopoTodos').style.display = qualquer ? 'none' : 'flex';
    if (qualquer) document.querySelector('input[name=afEscopo][value=escolher]').checked = true;
    autoEscopo();
  };

  window.autoNova = function () {
    editando = { nome: '', palavras: [], qualquer_comentario: false, media_ids: [], onde_usar: '', respostas_publicas: [], dm_texto: '', botao_texto: '', botao_url: '', ativo: false };
    render();
  };

  window.autoEditar = function (id) {
    editando = JSON.parse(JSON.stringify(automacoes.find(a => a.id === id)));
    render();
  };

  window.autoCancelar = function () { editando = null; render(); };

  window.autoSalvar = async function () {
    const msg = document.getElementById('afMsg');
    const v = id => document.getElementById(id).value.trim();
    const qualquer = document.querySelector('input[name=afGatilho]:checked').value === 'qualquer';
    const escolher = qualquer || document.querySelector('input[name=afEscopo]:checked').value === 'escolher';
    const media = escolher ? [...document.querySelectorAll('#afPostsBox input[type=checkbox]:checked')].map(i => i.value) : [];
    const dados = {
      nome: v('afNome'),
      palavras: qualquer ? [] : v('afPalavras').split(',').map(s => s.trim()).filter(Boolean),
      qualquer_comentario: qualquer,
      onde_usar: v('afOnde'),
      media_ids: media,
      respostas_publicas: [0, 1, 2].map(i => v('afResp' + i)).filter(Boolean),
      dm_texto: document.getElementById('afDm').value.trim(),
      botao_texto: v('afBotao'),
      botao_url: v('afLink'),
      ativo: document.getElementById('afAtivo').checked,
    };
    if (!qualquer && !dados.palavras.length) { msg.textContent = 'Coloca pelo menos uma palavra.'; return; }
    if (qualquer && !media.length) { msg.textContent = 'Pra "qualquer comentário", escolhe o post (ou os posts).'; return; }
    if (!dados.dm_texto) { msg.textContent = 'Escreve a mensagem da DM.'; return; }
    if ((dados.botao_texto && !dados.botao_url) || (!dados.botao_texto && dados.botao_url)) { msg.textContent = 'O botão precisa de texto e link.'; return; }
    if (dados.botao_url && !/^https:\/\//i.test(dados.botao_url)) { msg.textContent = 'O link precisa começar com https://'; return; }
    if (escolher && !media.length) { msg.textContent = 'Escolhe pelo menos um post, ou marca "Todos os posts".'; return; }

    // Aviso se a mesma palavra já está ligada em outra automação para todos os posts
    const norm = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    const conflito = dados.ativo && !qualquer && automacoes.find(o => !o.qualquer_comentario && o.id !== editando.id && o.ativo &&
      o.palavras.some(p => dados.palavras.some(q => norm(p) === norm(q))) &&
      (!o.media_ids.length || !media.length || o.media_ids.some(m => media.includes(m))));
    if (conflito && !confirm(`A automação "${conflito.nome}" já usa essa palavra nos mesmos posts. Só uma delas vai responder. Salvar mesmo assim?`)) return;

    msg.textContent = 'Salvando...';
    try {
      if (editando.id) {
        await api('ig_automacoes?id=eq.' + editando.id, { method: 'PATCH', headers: Object.assign({}, H, { Prefer: 'return=minimal' }), body: JSON.stringify(dados) });
      } else {
        await api('ig_automacoes', { method: 'POST', headers: Object.assign({}, H, { Prefer: 'return=minimal' }), body: JSON.stringify(dados) });
      }
      editando = null;
      await carregar();
      render();
    } catch (e) {
      msg.textContent = 'Não salvou: ' + e.message;
    }
  };

  window.autoToggle = async function (id, ativo) {
    try {
      await api('ig_automacoes?id=eq.' + id, { method: 'PATCH', headers: Object.assign({}, H, { Prefer: 'return=minimal' }), body: JSON.stringify({ ativo }) });
      automacoes.find(a => a.id === id).ativo = ativo;
    } catch (e) {
      alert('Não consegui mudar: ' + e.message);
      render();
    }
  };

  window.autoExcluir = async function (id) {
    if (!confirm('Excluir esta automação? O histórico de quem comentou continua guardado.')) return;
    try {
      await api('ig_automacoes?id=eq.' + id, { method: 'DELETE' });
      editando = null;
      await carregar();
      render();
    } catch (e) {
      document.getElementById('afMsg').textContent = 'Não excluiu: ' + e.message;
    }
  };

  window.autoVerDisparos = function (id) {
    const a = automacoes.find(x => x.id === id);
    const lista = disparos.filter(d => d.automacao_id === id);
    const badge = s => s === 'enviado' ? 'badge-g' : s === 'parcial' ? 'badge-a' : s === 'erro' ? 'badge-c' : 'badge-x';
    document.getElementById('autoDisparos').innerHTML = `
      <div class="card auto-disp">
        <div class="auto-disp-head"><b>Quem comentou · ${esc(a.nome)}</b><button class="btn-sec" onclick="document.getElementById('autoDisparos').innerHTML=''">Fechar</button></div>
        ${lista.length ? lista.map(d => `
          <div class="auto-disp-row">
            <div><a href="https://instagram.com/${esc(d.ig_username)}" target="_blank" rel="noopener">@${esc(d.ig_username || 'sem usuário')}</a>
              <span class="badge ${badge(d.status)}">${esc(d.status)}</span></div>
            <div class="auto-disp-com">"${esc(d.comentario)}"</div>
            ${d.erro ? `<div class="auto-err">${esc(d.erro)}</div>` : ''}
            <div class="auto-disp-data">${new Date(d.criado_em).toLocaleString('pt-BR')}</div>
          </div>`).join('') : '<p class="auto-vazio">Ninguém comentou ainda nos últimos 30 dias.</p>'}
      </div>`;
    document.getElementById('autoDisparos').scrollIntoView({ behavior: 'smooth' });
  };

  window.renderAutomacoes = async function () {
    root().innerHTML = '<p class="auto-vazio">Carregando automações...</p>';
    try {
      await Promise.all([carregar(), carregarPosts()]);
      render();
    } catch (e) {
      root().innerHTML = `<p class="auto-vazio">Não consegui carregar: ${esc(e.message)}</p>`;
    }
  };
})();

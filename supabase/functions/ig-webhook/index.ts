// ══════════════════════════════════════════════════
// IG WEBHOOK — automação de comentário → DM (substitui o ManyChat)
// 1. A Meta avisa aqui quando alguém comenta num post/reel do perfil.
// 2. Se o comentário tem a palavra de uma automação ativa (ou se a automação
//    é de "qualquer comentário" naquele post):
//    responde em público (sorteando uma das respostas) e manda a DM com botão.
// 3. Tudo fica registrado em ig_disparos (um registro por comentário, sem repetir).
//
// Segredos (Supabase → Edge Functions → Secrets), nunca no código:
//   IG_ACCESS_TOKEN  token do Instagram (Instagram Login)
//   IG_VERIFY_TOKEN  frase qualquer, a mesma cadastrada no painel da Meta
//   IG_APP_SECRET    chave secreta do app (confere se o aviso veio mesmo da Meta)
//   IG_APP_SECRET_IG chave secreta do app do Instagram (opcional, se a Meta assinar com ela)
// ══════════════════════════════════════════════════
import { createClient } from "npm:@supabase/supabase-js@2";

const VERSAO = Deno.env.get("IG_API_VERSION") || "v24.0";
// O token pode ser do login do Instagram (graph.instagram.com) ou do login
// unificado / usuário do sistema (graph.facebook.com). Tenta um e, se o token
// não for aceito, usa o outro e guarda qual funcionou.
let HOSTS = ["https://graph.instagram.com/", "https://graph.facebook.com/"];
const TOKEN = Deno.env.get("IG_ACCESS_TOKEN") || "";
const VERIFY = Deno.env.get("IG_VERIFY_TOKEN") || "";
// A Meta pode assinar com a chave do app ou com a chave do app do Instagram: aceita as duas
const SEGREDOS = [Deno.env.get("IG_APP_SECRET"), Deno.env.get("IG_APP_SECRET_IG")].filter(Boolean) as string[];

const db = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
);

function normalizar(s: string) {
  return (s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

function temPalavra(comentario: string, palavra: string) {
  const p = normalizar(palavra).trim();
  if (!p) return false;
  const esc = p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^a-z0-9])${esc}([^a-z0-9]|$)`).test(normalizar(comentario));
}

async function assinaturaValida(req: Request, corpo: string) {
  if (!SEGREDOS.length) return false; // sem a chave do app, não processa nada
  const recebida = req.headers.get("x-hub-signature-256") || "";
  for (const segredo of SEGREDOS) {
    const key = await crypto.subtle.importKey(
      "raw", new TextEncoder().encode(segredo),
      { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
    );
    const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(corpo));
    const hex = Array.from(new Uint8Array(sig)).map((b) => b.toString(16).padStart(2, "0")).join("");
    if (recebida === "sha256=" + hex) return true;
  }
  console.error("assinatura não confere com nenhuma chave cadastrada");
  return false;
}

async function graph(path: string, body: unknown) {
  let ultimoErro = "";
  for (const host of [...HOSTS]) {
    const r = await fetch(host + VERSAO + path, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + TOKEN },
      body: JSON.stringify(body),
    });
    const d = await r.json().catch(() => ({}));
    if (r.ok && !d.error) {
      if (HOSTS[0] !== host) HOSTS = [host, ...HOSTS.filter((h) => h !== host)];
      return d;
    }
    ultimoErro = d?.error?.message || `HTTP ${r.status}`;
    // Só troca de endereço quando o problema é o token não ser deste tipo
    const tokenErrado = d?.error?.code === 190 || /token|OAuth/i.test(d?.error?.type || "");
    if (!tokenErrado) break;
  }
  throw new Error(ultimoErro);
}

type Automacao = {
  id: string; palavras: string[]; media_ids: string[]; respostas_publicas: string[];
  dm_texto: string; botao_texto: string; botao_url: string; qualquer_comentario: boolean;
};

async function enviarDM(igId: string, commentId: string, a: Automacao) {
  const recipient = { comment_id: commentId };
  if (a.botao_url && a.botao_texto) {
    try {
      return await graph(`/${igId}/messages`, {
        recipient,
        message: {
          attachment: {
            type: "template",
            payload: {
              template_type: "button",
              text: a.dm_texto.slice(0, 640),
              buttons: [{ type: "web_url", url: a.botao_url, title: a.botao_texto.slice(0, 20) }],
            },
          },
        },
      });
    } catch (_e) {
      // Se o botão não for aceito, manda o texto com o link no fim
      return await graph(`/${igId}/messages`, {
        recipient,
        message: { text: `${a.dm_texto}\n\n${a.botao_texto}: ${a.botao_url}`.slice(0, 1000) },
      });
    }
  }
  return await graph(`/${igId}/messages`, { recipient, message: { text: a.dm_texto.slice(0, 1000) } });
}

async function processarComentario(igId: string, v: any) {
  const commentId = v?.id;
  const autor = v?.from || {};
  const texto = v?.text || "";
  const mediaId = v?.media?.id || "";
  if (!commentId || !texto) return;
  if (autor.id && autor.id === igId) return; // comentário da própria Jéssica: ignora (evita loop)

  const { data: automacoes } = await db.from("ig_automacoes")
    .select("id,palavras,media_ids,respostas_publicas,dm_texto,botao_texto,botao_url,qualquer_comentario")
    .eq("ativo", true);
  const lista = (automacoes as Automacao[]) || [];

  // 1º: automação de palavra-chave (a mais específica ganha)
  // 2º: "qualquer comentário" — só nos posts escolhidos
  const a = lista.find((x) =>
      !x.qualquer_comentario &&
      (x.media_ids.length === 0 || x.media_ids.includes(mediaId)) &&
      x.palavras.some((p) => temPalavra(texto, p))
    ) || lista.find((x) => x.qualquer_comentario && x.media_ids.includes(mediaId));
  if (!a) return;

  // Uma DM por pessoa por post nessa automação (quem comenta de novo não recebe outra)
  if (autor.id) {
    const { count } = await db.from("ig_disparos").select("id", { count: "exact", head: true })
      .eq("automacao_id", a.id).eq("ig_user_id", autor.id).eq("media_id", mediaId);
    if ((count || 0) > 0) return;
  }

  // Trava contra repetição: o comment_id é único
  const { error: dup } = await db.from("ig_disparos").insert({
    automacao_id: a.id, comment_id: commentId, media_id: mediaId,
    ig_user_id: autor.id || "", ig_username: autor.username || "", comentario: texto,
  });
  if (dup) return;

  const erros: string[] = [];
  let resposta = "";
  const opcoes = (a.respostas_publicas || []).filter((s) => s.trim());
  if (opcoes.length) {
    resposta = opcoes[Math.floor(Math.random() * opcoes.length)];
    try {
      await graph(`/${commentId}/replies`, { message: resposta });
    } catch (e) {
      erros.push("resposta pública: " + (e as Error).message);
    }
  }

  let dmOk = false;
  if (a.dm_texto.trim()) {
    try {
      await enviarDM(igId, commentId, a);
      dmOk = true;
    } catch (e) {
      erros.push("DM: " + (e as Error).message);
    }
  }

  await db.from("ig_disparos").update({
    resposta_publica: resposta,
    status: dmOk ? (erros.length ? "parcial" : "enviado") : "erro",
    erro: erros.join(" | "),
  }).eq("comment_id", commentId);
}

Deno.serve(async (req) => {
  const url = new URL(req.url);

  // Verificação do webhook (feita uma vez, no painel da Meta)
  if (req.method === "GET") {
    if (url.searchParams.get("hub.mode") === "subscribe" && VERIFY &&
        url.searchParams.get("hub.verify_token") === VERIFY) {
      return new Response(url.searchParams.get("hub.challenge") || "", { status: 200 });
    }
    return new Response("forbidden", { status: 403 });
  }

  if (req.method !== "POST") return new Response("ok");

  const corpo = await req.text();
  if (!(await assinaturaValida(req, corpo))) return new Response("assinatura inválida", { status: 401 });

  let payload: any = {};
  try { payload = JSON.parse(corpo); } catch { return new Response("ok"); }

  if (!TOKEN) return new Response("ok"); // ainda sem token: só confirma o recebimento

  for (const entry of payload.entry || []) {
    for (const change of entry.changes || []) {
      if (change.field !== "comments") continue;
      try {
        await processarComentario(String(entry.id), change.value);
      } catch (e) {
        console.error("erro ao processar comentário", (e as Error).message);
      }
    }
  }
  return new Response("ok");
});

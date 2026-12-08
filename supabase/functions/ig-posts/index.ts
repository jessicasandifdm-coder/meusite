// ══════════════════════════════════════════════════
// IG POSTS — lista os posts/reels recentes do perfil para a aba Automações
// Só responde para quem está logada no JS Sistema e é da equipe do escritório.
// Usa o mesmo segredo IG_ACCESS_TOKEN do ig-webhook.
// ══════════════════════════════════════════════════
import { createClient } from "npm:@supabase/supabase-js@2";

const VERSAO = Deno.env.get("IG_API_VERSION") || "v24.0";
const IG_ID = Deno.env.get("IG_USER_ID") || "17841407350207903"; // @jessicasandimentora
const HOSTS = ["https://graph.instagram.com/", "https://graph.facebook.com/"];
const TOKEN = Deno.env.get("IG_ACCESS_TOKEN") || "";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });
}

const campos = "id,caption,media_type,media_product_type,thumbnail_url,media_url,permalink,timestamp";

async function buscarPosts(): Promise<any> {
  let d: any = {};
  for (const host of HOSTS) {
    const r = await fetch(`${host}${VERSAO}/${IG_ID}/media?fields=${campos}&limit=30`, {
      headers: { Authorization: "Bearer " + TOKEN },
    });
    d = await r.json().catch(() => ({}));
    if (r.ok && !d.error) break;
  }
  return d;
}

function tipoDe(m: any) {
  return m.media_product_type === "REELS" ? "Reels" : m.media_type === "CAROUSEL_ALBUM" ? "Carrossel" : "Post";
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });

  // Atualiza a lista de posts guardada no banco (ig_posts). Não devolve nada além
  // da contagem: os posts são públicos e a chamada só renova o que já está no perfil.
  const url = new URL(req.url);
  if (url.searchParams.get("acao") === "atualizar_cache") {
    if (!TOKEN) return json({ ok: false });
    const d = await buscarPosts();
    if (!d.data) return json({ ok: false, erro: d?.error?.message || "sem resposta" }, 502);
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const linhas = d.data.map((m: any) => ({
      id: m.id, legenda: (m.caption || "").slice(0, 500), tipo: tipoDe(m), link: m.permalink || "",
      publicado_em: m.timestamp || null, atualizado_em: new Date().toISOString(),
    }));
    await admin.from("ig_posts").upsert(linhas);
    return json({ ok: true, total: linhas.length });
  }

  const auth = req.headers.get("Authorization") || "";
  const userDb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: auth } },
  });
  const { data: membro, error } = await userDb.rpc("escritorio_e_membro");
  if (error || membro !== true) return json({ erro: "sem acesso" }, 403);

  if (!TOKEN) return json({ conectado: false, posts: [] });

  const d = await buscarPosts();
  if (d.error || !d.data) return json({ conectado: true, erro: d?.error?.message || "sem resposta", posts: [] }, 502);

  const posts = (d.data || []).map((m: any) => ({
    id: m.id,
    legenda: (m.caption || "").slice(0, 140),
    tipo: tipoDe(m),
    capa: m.thumbnail_url || m.media_url || "",
    link: m.permalink,
    data: m.timestamp,
  }));
  return json({ conectado: true, posts });
});

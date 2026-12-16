// ══════════════════════════════════════════════════
// IG PERFIL — lê perfis públicos de lojas (Business Discovery da API oficial)
// para a aba Prospecção. Não recebe dados de fora: só processa as linhas de
// prospeccao_perfis com leitura = 'pendente' e grava bio, seguidores e
// últimos posts. Usa o mesmo segredo IG_ACCESS_TOKEN do ig-webhook.
// Nada é enviado para ninguém: só leitura.
// ══════════════════════════════════════════════════
import { createClient } from "npm:@supabase/supabase-js@2";

const VERSAO = Deno.env.get("IG_API_VERSION") || "v24.0";
const IG_ID = Deno.env.get("IG_USER_ID") || "17841407350207903"; // @jessicasandimentora
const HOSTS = ["https://graph.facebook.com/", "https://graph.instagram.com/"];
const TOKEN = Deno.env.get("IG_ACCESS_TOKEN") || "";

const CAMPOS = "username,name,biography,website,followers_count,media_count," +
  "media.limit(6){caption,permalink,timestamp,media_type,media_product_type,like_count,comments_count}";

async function ler(username: string) {
  let ultimoErro = "";
  for (const host of HOSTS) {
    const url = `${host}${VERSAO}/${IG_ID}?fields=business_discovery.username(${encodeURIComponent(username)}){${CAMPOS}}`;
    const r = await fetch(url, { headers: { Authorization: "Bearer " + TOKEN } });
    const d = await r.json().catch(() => ({}));
    if (r.ok && d.business_discovery) return { ok: true, p: d.business_discovery };
    ultimoErro += (ultimoErro ? " | " : "") + host.slice(8, 24) + ": " + (d?.error?.message || `HTTP ${r.status}`);
  }
  return { ok: false, erro: ultimoErro };
}

Deno.serve(async (req) => {
  if (new URL(req.url).searchParams.get("diag") === "1") {
    const r1 = await fetch("https://graph.facebook.com/" + VERSAO + "/me/permissions", { headers: { Authorization: "Bearer " + TOKEN } }).then(r => r.json()).catch(e => ({ e: String(e) }));
    const r2 = await fetch("https://graph.facebook.com/" + VERSAO + "/me?fields=id,name", { headers: { Authorization: "Bearer " + TOKEN } }).then(r => r.json()).catch(e => ({ e: String(e) }));
    return Response.json({ permissoes: r1, eu: r2 });
  }
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  if (!TOKEN) return Response.json({ ok: false, erro: "sem token" });

  const { data: fila } = await db.from("prospeccao_perfis").select("id,username").eq("leitura", "pendente").limit(60);
  const res: Record<string, string> = {};
  for (const row of fila || []) {
    const u = String(row.username).replace(/^@/, "").trim().toLowerCase();
    const r = await ler(u);
    if (!r.ok) {
      await db.from("prospeccao_perfis").update({ leitura: "erro", leitura_erro: r.erro }).eq("id", row.id);
      res[u] = "erro: " + r.erro;
      continue;
    }
    const p: any = r.p;
    const posts = (p.media?.data || []).map((m: any) => ({
      legenda: (m.caption || "").slice(0, 400),
      link: m.permalink,
      data: m.timestamp,
      tipo: m.media_product_type === "REELS" ? "Reels" : m.media_type === "CAROUSEL_ALBUM" ? "Carrossel" : "Post",
      curtidas: m.like_count ?? null,
      comentarios: m.comments_count ?? null,
    }));
    await db.from("prospeccao_perfis").update({
      nome: p.name || null,
      bio: p.biography || null,
      site: p.website || null,
      seguidores: p.followers_count ?? null,
      posts_total: p.media_count ?? null,
      ultimos_posts: posts,
      ultimo_post_em: posts[0]?.data || null,
      leitura: "ok",
      leitura_erro: null,
    }).eq("id", row.id);
    res[u] = "ok";
  }
  return Response.json({ ok: true, lidos: res });
});

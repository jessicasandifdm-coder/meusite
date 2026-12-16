CREATE OR REPLACE FUNCTION public.relatorio_funis(p_inicio date, p_fim date)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
with lim as (
  select (p_inicio::timestamp at time zone 'America/Sao_Paulo') i, ((p_fim + 1)::timestamp at time zone 'America/Sao_Paulo') f
),
funis(fn, ordem) as (values ('pc',1),('bv_lista',2),('bv',3),('reativacao',4),('aplicacao',5),('isca',6),('outro',7)),
ops as (
  select o.*, crm_funil_norm(o.funil) fn, p.nome from crm_oportunidades o left join crm_pessoas p on p.id = o.pessoa_id
),
j as (select * from crm_jornada),
entrada as (select oportunidade_id, min(em) em from j where tipo in ('criacao','etapa') group by 1),
prim_ag as (select oportunidade_id, min(em) em from j where para = 'agendado' group by 1),
contato_ini as (
  select o.id, least(entrada.em, o.data_entrada::timestamp at time zone 'America/Sao_Paulo',
                     (select min(pp.abordado_em) from prospeccao_perfis pp where pp.oportunidade_id = o.id)) em
  from ops o left join entrada on entrada.oportunidade_id = o.id
),
contatos as (
  select o.id,
    (select count(*) from j where j.oportunidade_id = o.id and j.tipo = 'contato'
        and j.em <= coalesce(o.data_ganho, o.data_perda, now())) +
    coalesce((select (pp.abordado_em is not null)::int + (pp.fu1_enviado_em is not null)::int + (pp.fu2_enviado_em is not null)::int
              from prospeccao_perfis pp where pp.oportunidade_id = o.id limit 1), 0) n
  from ops o
),
manual as (
  select coalesce(sum(pc) filter (where data_reg < date '2026-12-17'),0) pc, coalesce(sum(reativacao),0) reat, coalesce(sum(isca),0) isca,
         coalesce(sum(pc_fu) filter (where data_reg < date '2026-12-17'),0) pc_fu, coalesce(sum(reat_fu),0) reat_fu, coalesce(sum(isca_fu),0) isca_fu, count(*) dias
  from crm_abordagens, lim where data_reg between p_inicio and p_fim
),
prosp as (
  select case when tipo = 'boas_vindas' then 'bv_lista' else 'pc' end fn,
    count(*) filter (where abordado_em >= lim.i and abordado_em < lim.f) abord,
    count(*) filter (where respondeu_em >= lim.i and respondeu_em < lim.f) resp,
    count(*) filter (where agendou_em >= lim.i and agendou_em < lim.f) agend,
    count(*) filter (where fu1_enviado_em >= lim.i and fu1_enviado_em < lim.f)
      + count(*) filter (where fu2_enviado_em >= lim.i and fu2_enviado_em < lim.f) fu
  from prospeccao_perfis, lim group by 1
),
forms as (
  select case when tipo = 'bv' then 'bv' else 'reativacao' end fn, count(*) n,
         count(*) filter (where qualificacao = 'qualificado') q
  from crm_formularios, lim where criado_em >= lim.i and criado_em < lim.f group by 1
),
por_funil as (
  select f.fn, f.ordem,
    case f.fn when 'pc' then m.pc when 'reativacao' then m.reat when 'isca' then m.isca else 0 end abord_manual,
    coalesce(pr.abord, 0) abord_sistema,
    case f.fn when 'pc' then m.pc_fu when 'reativacao' then m.reat_fu when 'isca' then m.isca_fu else 0 end
      + coalesce(pr.fu, 0)
      + (select count(*) from j, lim where j.tipo = 'contato' and j.funil = f.fn and j.em >= lim.i and j.em < lim.f) followups,
    coalesce(pr.resp, 0) responderam,
    coalesce(fo.n, 0) formularios, coalesce(fo.q, 0) form_qualif,
    (select count(*) from ops o join entrada e on e.oportunidade_id = o.id, lim where o.fn = f.fn and e.em >= lim.i and e.em < lim.f) entraram,
    (select count(distinct j.oportunidade_id) from j, lim where j.funil = f.fn and j.tipo = 'etapa'
        and j.para in ('bv_convite','reat_convite','convite_enviado','isca_convite') and j.em >= lim.i and j.em < lim.f) convites,
    (select count(*) from prim_ag a join ops o on o.id = a.oportunidade_id, lim where o.fn = f.fn and a.em >= lim.i and a.em < lim.f) agendaram,
    (select count(*) from j, lim where j.funil = f.fn and ((j.tipo = 'etapa' and j.de = 'nao_compareceu' and j.para = 'agendado') or j.tipo = 'remarcou')
        and j.em >= lim.i and j.em < lim.f) remarcacoes,
    (select count(*) from ops o, lim where o.fn = f.fn and o.data_realizada >= lim.i and o.data_realizada < lim.f) compareceram,
    (select count(distinct j.oportunidade_id) from j, lim where j.funil = f.fn and j.tipo = 'etapa' and j.para = 'nao_compareceu'
        and coalesce(j.de,'') <> 'nao_compareceu' and j.em >= lim.i and j.em < lim.f) no_show,
    (select count(*) from ops o, lim where o.fn = f.fn and o.status = 'ganho' and o.data_ganho >= lim.i and o.data_ganho < lim.f) ganhos,
    (select coalesce(sum(o.valor_venda),0) from ops o, lim where o.fn = f.fn and o.status = 'ganho' and o.data_ganho >= lim.i and o.data_ganho < lim.f) faturamento,
    (select count(*) from ops o, lim where o.fn = f.fn and o.data_perda >= lim.i and o.data_perda < lim.f) perdidos,
    (select round(avg(extract(epoch from o.data_ganho - ci.em) / 86400)) from ops o join contato_ini ci on ci.id = o.id, lim
        where o.fn = f.fn and o.status = 'ganho' and o.data_ganho >= lim.i and o.data_ganho < lim.f) dias_ate_comprar,
    (select round(avg(extract(epoch from o.data_ganho - o.data_negociacao) / 86400)) from ops o, lim
        where o.fn = f.fn and o.status = 'ganho' and o.data_negociacao is not null and o.data_ganho >= lim.i and o.data_ganho < lim.f) dias_negociacao,
    (select round(avg(c.n), 1) from ops o join contatos c on c.id = o.id, lim
        where o.fn = f.fn and o.status = 'ganho' and o.data_ganho >= lim.i and o.data_ganho < lim.f) contatos_ganho,
    (select round(avg(c.n), 1) from ops o join contatos c on c.id = o.id, lim
        where o.fn = f.fn and o.data_perda >= lim.i and o.data_perda < lim.f) contatos_perdido
  from funis f cross join manual m left join prosp pr on pr.fn = f.fn left join forms fo on fo.fn = f.fn
)
select jsonb_build_object(
  'inicio', p_inicio, 'fim', p_fim,
  'dias_registro_manual', (select dias from manual),
  'funis', (select jsonb_agg(to_jsonb(pf) - 'ordem' order by pf.ordem) from por_funil pf),
  'ganhos', (select coalesce(jsonb_agg(jsonb_build_object(
        'nome', o.nome, 'funil', o.fn, 'valor', o.valor_venda, 'data', (o.data_ganho at time zone 'America/Sao_Paulo')::date,
        'dias', round(extract(epoch from o.data_ganho - ci.em) / 86400), 'contatos', c.n,
        'remarcacoes', coalesce(o.reagendamento_count, 0)) order by o.data_ganho), '[]'::jsonb)
      from ops o join contato_ini ci on ci.id = o.id join contatos c on c.id = o.id, lim
      where o.status = 'ganho' and o.data_ganho >= lim.i and o.data_ganho < lim.f),
  'negociacoes', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', o.id, 'nome', o.nome, 'funil', o.fn, 'status', o.status,
        'dias', round(extract(epoch from now() - coalesce(o.data_negociacao, o.data_realizada, o.criado_em)) / 86400),
        'sem_contato', round(extract(epoch from now() - greatest(
            (select max(em) from j where j.oportunidade_id = o.id), o.atualizado_em, o.data_negociacao)) / 86400),
        'contatos', c.n, 'proxima', o.data_proxima_acao) order by o.data_negociacao nulls last), '[]'::jsonb)
      from ops o join contatos c on c.id = o.id
      where o.status in ('negociacao','proposta_apresentada','bv_proposta_dm','reat_proposta_dm'))
)
$function$
;
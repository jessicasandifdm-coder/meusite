-- Jornada: cada passo real de cada oportunidade (etapa, remarcação, contato)
create table if not exists public.crm_jornada (
  id bigserial primary key,
  oportunidade_id text not null references public.crm_oportunidades(id) on delete cascade,
  pessoa_id text,
  funil text,
  tipo text not null check (tipo in ('criacao','etapa','remarcou','contato')),
  de text,
  para text,
  descricao text,
  em timestamptz not null default now(),
  origem text not null default 'sistema'
);
create index if not exists crm_jornada_op on public.crm_jornada(oportunidade_id, em);
create index if not exists crm_jornada_em on public.crm_jornada(em);
alter table public.crm_jornada enable row level security;
drop policy if exists crm_jornada_all on public.crm_jornada;
create policy crm_jornada_all on public.crm_jornada for all using (true) with check (true);

create or replace function public.crm_funil_norm(f text) returns text language sql immutable as $$
  select case when f in ('novo_seguidor','bv') then 'bv'
              when f in ('pc','reativacao','aplicacao','isca') then f
              else 'outro' end $$;

-- ANTES de salvar: não deixa um "salvar ficha" sobrescrever datas, e conta remarcação
create or replace function public.crm_op_protege_datas() returns trigger language plpgsql as $$
declare remarcou boolean := false;
begin
  if new.status is distinct from old.status then
    if new.status = 'agendado' then
      new.data_agendamento := coalesce(old.data_agendamento, new.data_agendamento, now());
      remarcou := old.status = 'nao_compareceu';
    elsif new.status = 'nao_compareceu' then
      new.data_no_show := coalesce(new.data_no_show, now());
    elsif new.status = 'ganho' then
      new.data_ganho := coalesce(new.data_ganho, now());
    elsif new.status = 'perdido' then
      new.data_perda := coalesce(new.data_perda, now());
    elsif new.status in ('negociacao','proposta_apresentada') then
      new.data_negociacao := coalesce(old.data_negociacao, new.data_negociacao, now());
    end if;
    new.data_realizada := coalesce(old.data_realizada, new.data_realizada);
  else
    new.data_agendamento := coalesce(old.data_agendamento, new.data_agendamento);
    new.data_no_show    := coalesce(old.data_no_show, new.data_no_show);
    new.data_negociacao := coalesce(old.data_negociacao, new.data_negociacao);
    new.data_ganho      := coalesce(old.data_ganho, new.data_ganho);
    new.data_perda      := coalesce(old.data_perda, new.data_perda);
    new.data_realizada  := coalesce(old.data_realizada, new.data_realizada);
    if new.status = 'agendado' and old.reuniao_data is not null and new.reuniao_data is not null
       and date_trunc('minute', old.reuniao_data) <> date_trunc('minute', new.reuniao_data) then
      remarcou := true;
    end if;
  end if;
  new.reagendamento_count := coalesce(old.reagendamento_count, 0) + case when remarcou then 1 else 0 end;
  return new;
end $$;
drop trigger if exists crm_op_protege_datas on public.crm_oportunidades;
create trigger crm_op_protege_datas before update on public.crm_oportunidades
  for each row execute function public.crm_op_protege_datas();

-- DEPOIS de salvar: registra o passo na jornada
create or replace function public.crm_op_jornada() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    insert into crm_jornada(oportunidade_id, pessoa_id, funil, tipo, de, para, descricao)
    values (new.id, new.pessoa_id, crm_funil_norm(new.funil), 'criacao', null, new.status, 'Entrou no funil');
    return new;
  end if;
  if new.status is distinct from old.status then
    insert into crm_jornada(oportunidade_id, pessoa_id, funil, tipo, de, para)
    values (new.id, new.pessoa_id, crm_funil_norm(new.funil), 'etapa', old.status, new.status);
  end if;
  if new.status = old.status and coalesce(new.reagendamento_count,0) > coalesce(old.reagendamento_count,0) then
    insert into crm_jornada(oportunidade_id, pessoa_id, funil, tipo, de, para, descricao)
    values (new.id, new.pessoa_id, crm_funil_norm(new.funil), 'remarcou', 'agendado', 'agendado',
            'Reunião remarcada para ' || to_char(new.reuniao_data at time zone 'America/Sao_Paulo', 'DD/MM HH24:MI'));
  end if;
  if new.funil is distinct from old.funil then
    update crm_jornada set funil = crm_funil_norm(new.funil) where oportunidade_id = new.id;
  end if;
  return new;
end $$;
drop trigger if exists crm_op_jornada on public.crm_oportunidades;
create trigger crm_op_jornada after insert or update on public.crm_oportunidades
  for each row execute function public.crm_op_jornada();

-- Contato feito pela ficha ("Marcar como feita") vira contato na jornada
create or replace function public.crm_evento_contato() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.tipo = 'contato' and new.oportunidade_id is not null then
    insert into crm_jornada(oportunidade_id, pessoa_id, funil, tipo, descricao, em)
    select o.id, o.pessoa_id, crm_funil_norm(o.funil), 'contato', new.descricao, coalesce(new.criado_em, now())
    from crm_oportunidades o where o.id = new.oportunidade_id;
  end if;
  return new;
end $$;
drop trigger if exists crm_evento_contato on public.crm_eventos;
create trigger crm_evento_contato after insert on public.crm_eventos
  for each row execute function public.crm_evento_contato();

-- Follow-up de WhatsApp marcado como enviado vira contato
create or replace function public.followup_msg_contato() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.enviado and not coalesce(old.enviado, false) then
    insert into crm_jornada(oportunidade_id, pessoa_id, funil, tipo, descricao, em)
    select o.id, o.pessoa_id, crm_funil_norm(o.funil), 'contato',
           'Follow-up WhatsApp ' || new.ordem || coalesce(': ' || new.objetivo, ''), coalesce(new.enviado_em, now())
    from followup_contatos c join crm_oportunidades o on o.id = c.oportunidade_id where c.id = new.contato_id;
  elsif not new.enviado and coalesce(old.enviado, false) then
    delete from crm_jornada where id = (
      select j.id from crm_jornada j join followup_contatos c on c.oportunidade_id = j.oportunidade_id
      where c.id = new.contato_id and j.tipo = 'contato' and j.descricao like 'Follow-up WhatsApp ' || new.ordem || '%'
      order by j.em desc limit 1);
  end if;
  return new;
end $$;
drop trigger if exists followup_msg_contato on public.followup_mensagens;
create trigger followup_msg_contato after update of enviado on public.followup_mensagens
  for each row execute function public.followup_msg_contato();

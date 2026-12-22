-- Reuniões do Google Agenda viram tarefas no VertaTask (pedido do Matheus em 22/12/2026: "quero que elas entrem como
-- tarefa mesmo"). Cada reunião de agenda_reunioes (migration 186) vira uma tarefa na Lista pessoal da pessoa (145):
-- só ela vê, não vai para o ClickUp (a outbox descarta tarefa pessoal) e não entra na carga do time nem em
-- Colaboradores (os dois ignoram lista pessoal). Quem grava é a chave de serviço, então não há histórico, outbox nem
-- notificação de "atribuiu uma tarefa a você" (os gatilhos saem sem auth.uid()).
--
-- agenda_tarefas_sincronizar(pessoa, de, ate) roda depois de cada leitura boa da agenda (api/_agenda.js):
--   * reunião nova na janela        -> tarefa nova (status "a fazer", início e fim da reunião com hora, estimativa =
--                                      duração, tipo "Reunião", links da chamada e do evento na descrição);
--   * reunião que mudou             -> título, descrição, datas e estimativa acompanham (só quando a reunião muda: o
--                                      que a pessoa editou na tarefa fica até a reunião mudar de novo);
--   * reunião que sumiu da agenda   -> tarefa arquivada, se ainda aberta (volta se a reunião voltar);
--   * reunião que acabou            -> tarefa concluída, uma vez só (reabrir à mão não é desfeito);
--   * tarefa apagada pela pessoa    -> não volta.
-- A pessoa sem Lista pessoal ganha uma na primeira reunião.

create table if not exists public.agenda_tarefas (
  reuniao_id        text primary key,            -- agenda_reunioes.id ('<profile_id>:<id do evento>')
  tarefa_id         uuid references public.tarefas_itens(id) on delete set null,  -- null = a pessoa apagou
  profile_id        uuid not null references public.profiles(id) on delete cascade,
  inicio            timestamptz not null,
  fim               timestamptz not null,
  assinatura        text not null,               -- md5 do que a tarefa copia da reunião
  concluida_auto_em timestamptz,                 -- quando a sincronização concluiu (ou viu concluída)
  removida_em       timestamptz,                 -- quando a reunião sumiu da agenda
  created_at        timestamptz not null default now()
);
create index if not exists agenda_tarefas_pessoa_idx on public.agenda_tarefas (profile_id, inicio);
create index if not exists agenda_tarefas_tarefa_idx on public.agenda_tarefas (tarefa_id);

alter table public.agenda_tarefas enable row level security;
-- Sem política: só a chave de serviço lê e grava.

create or replace function public.agenda_tarefas_sincronizar(p_profile uuid, p_de timestamptz, p_ate timestamptz)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_lista     uuid;
  v_statuses  jsonb;
  v_aberto    jsonb;
  v_fechado   jsonb;
  r           record;
  m           record;
  v_titulo    text;
  v_desc      text;
  v_assin     text;
  v_min       int;
  v_id        uuid;
  n_criadas   int := 0;
  n_mudadas   int := 0;
  n_arquiv    int := 0;
  n_concl     int := 0;
begin
  -- Lista pessoal da pessoa; só cria quando há reunião para pôr nela
  select id, statuses into v_lista, v_statuses from tarefas_listas where dono_id = p_profile;
  if v_lista is null then
    if not exists (select 1 from agenda_reunioes where profile_id = p_profile and inicio >= p_de and inicio < p_ate) then
      return jsonb_build_object('criadas', 0, 'mudadas', 0, 'arquivadas', 0, 'concluidas', 0);
    end if;
    insert into tarefas_listas (nome, dono_id, pasta_id, posicao, statuses)
    values ('Lista pessoal', p_profile, null, 0, '[
      {"key": "💡 backlog", "label": "💡 Backlog", "cor": "#87909e", "tipo": "open", "ordem": 0},
      {"key": "a fazer", "label": "A fazer", "cor": "#4466ff", "tipo": "custom", "ordem": 1},
      {"key": "em progresso", "label": "Em progresso", "cor": "#b660e0", "tipo": "custom", "ordem": 2},
      {"key": "em revisão", "label": "Em revisão", "cor": "#aa8d80", "tipo": "custom", "ordem": 3},
      {"key": "complete", "label": "Concluído", "cor": "#008844", "tipo": "closed", "ordem": 4}]'::jsonb)
    on conflict do nothing;
    select id, statuses into v_lista, v_statuses from tarefas_listas where dono_id = p_profile;
  end if;
  if jsonb_typeof(v_statuses) <> 'array' or jsonb_array_length(v_statuses) = 0 then
    v_statuses := '[{"key": "a fazer", "tipo": "custom", "ordem": 1}, {"key": "complete", "tipo": "closed", "ordem": 4}]'::jsonb;
  end if;
  -- status da tarefa nova: "a fazer" se a lista tiver, senão o 1º aberto (regra do statusInicial)
  select s into v_aberto from jsonb_array_elements(v_statuses) s
   order by (s ->> 'key' = 'a fazer') desc, (s ->> 'tipo' = 'open') desc, coalesce((s ->> 'ordem')::numeric, 0) limit 1;
  select s into v_fechado from jsonb_array_elements(v_statuses) s
   where s ->> 'tipo' = 'closed' order by coalesce((s ->> 'ordem')::numeric, 0) limit 1;

  -- 1. reuniões da janela: cria ou acompanha
  for r in
    select * from agenda_reunioes where profile_id = p_profile and inicio >= p_de and inicio < p_ate order by inicio
  loop
    v_titulo := case when r.privado then 'Evento particular' else coalesce(r.titulo, 'Reunião sem título') end;
    v_desc := concat_ws(E'\n\n',
      case when r.link_meet is not null then '**Entrar na chamada:** ' || r.link_meet end,
      case when r.link_evento is not null then '**Abrir na agenda:** ' || r.link_evento end,
      case when r.local is not null then '**Local:** ' || r.local end,
      case when r.convidados > 0 then r.convidados || case when r.convidados = 1 then ' convidado' else ' convidados' end
        || case when r.externo then ', com gente de fora da empresa' else '' end end,
      '_Tarefa criada pela agenda do Google: muda junto com a reunião e é concluída quando ela acaba._');
    v_min := greatest(0, round(extract(epoch from (r.fim - r.inicio)) / 60))::int;
    v_assin := md5(concat_ws('|', v_titulo, v_desc, r.inicio::text, r.fim::text));

    select * into m from agenda_tarefas where reuniao_id = r.id;
    if not found then
      insert into tarefas_itens
        (lista_id, titulo, descricao, status, status_tipo, responsaveis, data_inicio, data_vencimento,
         inicio_com_hora, vencimento_com_hora, estimativa_min, tipo_tarefa, posicao, criado_por, criador_nome)
      values
        (v_lista, left(v_titulo, 500), v_desc, coalesce(v_aberto ->> 'key', 'a fazer'), coalesce(v_aberto ->> 'tipo', 'custom'),
         array[p_profile], r.inicio, r.fim, true, true, nullif(v_min, 0), 'Reunião',
         floor(extract(epoch from clock_timestamp()) * 1000), p_profile, 'Google Agenda')
      returning id into v_id;
      insert into agenda_tarefas (reuniao_id, tarefa_id, profile_id, inicio, fim, assinatura)
      values (r.id, v_id, p_profile, r.inicio, r.fim, v_assin);
      n_criadas := n_criadas + 1;
    elsif m.tarefa_id is null then
      null;  -- a pessoa apagou a tarefa: não volta
    elsif m.assinatura is distinct from v_assin or m.removida_em is not null then
      update tarefas_itens t set
        titulo = left(v_titulo, 500), descricao = v_desc, data_inicio = r.inicio, data_vencimento = r.fim,
        inicio_com_hora = true, vencimento_com_hora = true, estimativa_min = nullif(v_min, 0),
        arquivada = case when m.removida_em is not null then false else t.arquivada end,
        -- concluída pela sincronização e a reunião foi para a frente: volta a ficar aberta
        status = case when m.concluida_auto_em is not null and r.fim > now() and t.status_tipo = 'closed'
                      then coalesce(v_aberto ->> 'key', t.status) else t.status end,
        status_tipo = case when m.concluida_auto_em is not null and r.fim > now() and t.status_tipo = 'closed'
                      then coalesce(v_aberto ->> 'tipo', t.status_tipo) else t.status_tipo end
       where t.id = m.tarefa_id;
      update agenda_tarefas set inicio = r.inicio, fim = r.fim, assinatura = v_assin, removida_em = null,
             concluida_auto_em = case when r.fim > now() then null else concluida_auto_em end
       where reuniao_id = r.id;
      n_mudadas := n_mudadas + 1;
    end if;
  end loop;

  -- 2. reunião que sumiu da janela lida (apagada, recusada, movida para fora): arquiva a tarefa ainda aberta
  for m in
    select a.* from agenda_tarefas a
     where a.profile_id = p_profile and a.inicio >= p_de and a.inicio < p_ate and a.removida_em is null
       and not exists (select 1 from agenda_reunioes x where x.id = a.reuniao_id)
  loop
    if m.tarefa_id is not null then
      update tarefas_itens set arquivada = true where id = m.tarefa_id and status_tipo <> 'closed' and not arquivada;
      if found then n_arquiv := n_arquiv + 1; end if;
    end if;
    update agenda_tarefas set removida_em = now() where reuniao_id = m.reuniao_id;
  end loop;

  -- 3. reunião que acabou: conclui a tarefa uma vez (reabrir à mão não é desfeito)
  for m in
    select a.* from agenda_tarefas a
     where a.profile_id = p_profile and a.fim <= now() and a.concluida_auto_em is null and a.removida_em is null
  loop
    if m.tarefa_id is not null and v_fechado is not null then
      update tarefas_itens set status = v_fechado ->> 'key', status_tipo = 'closed'
       where id = m.tarefa_id and status_tipo <> 'closed' and not arquivada;
      if found then n_concl := n_concl + 1; end if;
    end if;
    update agenda_tarefas set concluida_auto_em = now() where reuniao_id = m.reuniao_id;
  end loop;

  return jsonb_build_object('criadas', n_criadas, 'mudadas', n_mudadas, 'arquivadas', n_arquiv, 'concluidas', n_concl);
end $$;

revoke all on function public.agenda_tarefas_sincronizar(uuid, timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.agenda_tarefas_sincronizar(uuid, timestamptz, timestamptz) to service_role;

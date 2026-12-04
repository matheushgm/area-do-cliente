-- 152: Tarefas recorrentes no VertaTask (pedido do Matheus em 04/12/2026), no modelo do ClickUp.
--
-- A regra fica em tarefas_itens.recorrencia (jsonb; null = não repete):
--   freq        'diaria' | 'semanal' | 'mensal' | 'anual' | 'dias_depois' | 'personalizada'
--   intervalo   N de "a cada N" (personalizada) ou de "N dias depois de concluir" (dias_depois)
--   unidade     'dia' | 'semana' | 'mes' | 'ano' (personalizada)
--   dias_semana [0..6] (domingo = 0) para personalizada por semana
--   mensal      'mesmo_dia' | 'primeiro_dia' | 'ultimo_dia' | 'dia_semana' (ex.: 2ª quarta do mês)
--   ancora      'yyyy-mm-dd': o vencimento quando a regra foi salva (dia do mês/da semana de referência)
--   pular_fds   bool: nunca cai em sábado ou domingo (vai para a segunda)
--   gatilho     'concluir' (recorre ao concluir) | 'agendado' (recorre no dia do vencimento, mesmo aberta;
--               concluída antes, recorre na hora, como no ClickUp)
--   criar_nova  bool: true = cria uma tarefa nova; false = reabre a mesma com as datas novas
--   fim         { tipo: 'nunca' | 'vezes' | 'data', vezes, data }
--   feitas      quantas vezes já recorreu
--   status_novo status da próxima (null = o primeiro status aberto da lista)
--   levar       o que vai para a tarefa nova: descricao, responsaveis, checklists, manter_marcados,
--               subtarefas, remapear_subtarefas, etiquetas, campos, seguidores, relacoes, anexos
--
-- tarefas_itens.recorrencia_gerou: a tarefa que esta instância já criou. Cada instância recorre uma
-- vez só (reabrir e concluir de novo não duplica); o Desfazer da tela apaga a nova e limpa o campo.
--
-- A regra roda num trigger: vale para qualquer caminho que conclua a tarefa (lista, quadro, em
-- massa, Google Chat, MCP, sincronização do ClickUp). O "no cronograma" roda em
-- tarefas_recorrencia_agendada(), chamada pelo cron diário da sincronização e ao abrir o /tarefas.
-- Escrita sem pessoa logada (sincronização, cron) não passa pela outbox por trigger: aqui ela é
-- enfileirada à mão, para a tarefa nova (ou as datas novas) chegar ao ClickUp.
-- As datas são calculadas no fuso de São Paulo; a hora do vencimento é mantida e o início anda
-- os mesmos dias (fica sempre a mesma distância antes do vencimento). Espelho em src/lib/recorrencia.js.

alter table public.tarefas_itens add column if not exists recorrencia jsonb;
alter table public.tarefas_itens add column if not exists recorrencia_gerou uuid references public.tarefas_itens(id) on delete set null;
create index if not exists tarefas_itens_recorrencia_idx on public.tarefas_itens ((recorrencia->>'gatilho'))
  where recorrencia is not null and recorrencia_gerou is null;

-- ── datas ───────────────────────────────────────────────────────────────────
create or replace function public.tarefas_rec_dia_no_mes(y int, m int, dia int)
returns date language sql immutable as $$
  select make_date(y, m, least(dia, extract(day from (make_date(y, m, 1) + interval '1 month - 1 day'))::int))
$$;

-- n-ésimo dia da semana `dow` do mês (n >= 5 = o último)
create or replace function public.tarefas_rec_nesimo(y int, m int, dow int, n int)
returns date language plpgsql immutable as $$
declare
  primeiro date := make_date(y, m, 1);
  ultimo date := (make_date(y, m, 1) + interval '1 month - 1 day')::date;
  d date;
begin
  if n >= 5 then
    d := ultimo - ((extract(dow from ultimo)::int - dow + 7) % 7);
  else
    d := primeiro + ((dow - extract(dow from primeiro)::int + 7) % 7) + (n - 1) * 7;
  end if;
  return d;
end $$;

create or replace function public.tarefas_rec_soma_meses(d date, n int, dia int)
returns date language sql immutable as $$
  select public.tarefas_rec_dia_no_mes(extract(year from x)::int, extract(month from x)::int, dia)
  from (select (date_trunc('month', d::timestamp) + make_interval(months => n))::date as x) s
$$;

create or replace function public.tarefas_rec_pula_fds(regra jsonb, d date)
returns date language sql immutable as $$
  select case
    when coalesce((regra->>'pular_fds')::boolean, false) and extract(dow from d) = 6 then d + 2
    when coalesce((regra->>'pular_fds')::boolean, false) and extract(dow from d) = 0 then d + 1
    else d end
$$;

-- um passo da agenda a partir de `d`
create or replace function public.tarefas_rec_passo(regra jsonb, d date)
returns date language plpgsql immutable as $$
declare
  freq text := coalesce(regra->>'freq', 'semanal');
  n int := greatest(coalesce((regra->>'intervalo')::int, 1), 1);
  unidade text := coalesce(regra->>'unidade', 'dia');
  ancora date := coalesce((regra->>'ancora')::date, d);
  dia_anc int := extract(day from ancora)::int;
  dias int[];
  inicio_semana date;
  x date;
  i int;
begin
  if freq = 'diaria' then return d + 1; end if;
  if freq = 'semanal' then return d + 7; end if;
  if freq = 'anual' then
    return public.tarefas_rec_dia_no_mes(extract(year from d)::int + 1, extract(month from ancora)::int, dia_anc);
  end if;
  if freq = 'mensal' then
    x := (date_trunc('month', d::timestamp) + interval '1 month')::date;
    case coalesce(regra->>'mensal', 'mesmo_dia')
      when 'primeiro_dia' then return x;
      when 'ultimo_dia' then return (x + interval '1 month - 1 day')::date;
      when 'dia_semana' then
        return public.tarefas_rec_nesimo(extract(year from x)::int, extract(month from x)::int,
          extract(dow from ancora)::int, ((dia_anc - 1) / 7) + 1);
      else return public.tarefas_rec_dia_no_mes(extract(year from x)::int, extract(month from x)::int, dia_anc);
    end case;
  end if;
  -- personalizada
  if unidade = 'semana' then
    select coalesce(array_agg(v::int order by v::int), '{}') into dias from jsonb_array_elements_text(coalesce(regra->'dias_semana', '[]')) v;
    if cardinality(dias) = 0 then return d + 7 * n; end if;
    -- ainda nesta semana (domingo a sábado), depois de d
    for i in extract(dow from d)::int + 1 .. 6 loop
      if i = any(dias) then return d + (i - extract(dow from d)::int); end if;
    end loop;
    inicio_semana := d - extract(dow from d)::int;
    return inicio_semana + 7 * n + dias[1];
  end if;
  if unidade = 'mes' then return public.tarefas_rec_soma_meses(d, n, dia_anc); end if;
  if unidade = 'ano' then
    return public.tarefas_rec_dia_no_mes(extract(year from d)::int + n, extract(month from ancora)::int, dia_anc);
  end if;
  return d + n;
end $$;

-- próximo vencimento: um passo depois do vencimento atual; se cair no passado (concluída com
-- atraso), segue a agenda até hoje ou depois ("não cria instâncias no passado").
-- Sem vencimento, conta a partir do dia da conclusão. 'dias_depois' conta sempre da conclusão.
create or replace function public.tarefas_rec_proxima(regra jsonb, venc date, concluida date, hoje date)
returns date language plpgsql immutable as $$
declare
  c date;
  i int := 0;
begin
  if regra is null then return null; end if;
  if regra->>'freq' = 'dias_depois' then
    return public.tarefas_rec_pula_fds(regra, coalesce(concluida, hoje) + greatest(coalesce((regra->>'intervalo')::int, 1), 1));
  end if;
  c := public.tarefas_rec_pula_fds(regra, public.tarefas_rec_passo(regra, coalesce(venc, concluida, hoje)));
  while c < hoje and i < 2000 loop
    c := public.tarefas_rec_pula_fds(regra, public.tarefas_rec_passo(regra, c));
    i := i + 1;
  end loop;
  return c;
end $$;

-- ── status ──────────────────────────────────────────────────────────────────
create or replace function public.tarefas_rec_status(lista uuid, preferido text, out key text, out tipo text)
language plpgsql stable as $$
declare
  st jsonb := (select statuses from public.tarefas_listas where id = lista);
begin
  if st is null or jsonb_typeof(st) <> 'array' or jsonb_array_length(st) = 0 then
    st := '[{"key":"💡 backlog","tipo":"open","ordem":0},{"key":"a fazer","tipo":"custom","ordem":1},{"key":"em progresso","tipo":"custom","ordem":2},{"key":"em revisão","tipo":"custom","ordem":3},{"key":"complete","tipo":"closed","ordem":4}]';
  end if;
  if preferido is not null then
    select s->>'key', coalesce(s->>'tipo', 'custom') into key, tipo from jsonb_array_elements(st) s
      where s->>'key' = preferido and coalesce(s->>'tipo', '') <> 'closed' limit 1;
    if key is not null then return; end if;
  end if;
  select s->>'key', coalesce(s->>'tipo', 'custom') into key, tipo from jsonb_array_elements(st) s
    order by (s->>'tipo' = 'open') desc nulls last, coalesce((s->>'ordem')::numeric, 0) limit 1;
end $$;

-- ── cópia (tarefa nova) ─────────────────────────────────────────────────────
create or replace function public.tarefas_rec_levar(regra jsonb, chave text)
returns boolean language sql immutable as $$
  select coalesce((regra->'levar'->>chave)::boolean, chave not in ('manter_marcados'))
$$;

-- checklists com ids novos (senão o push acharia que são os do ClickUp da tarefa antiga)
create or replace function public.tarefas_rec_checklists(cl jsonb, manter boolean)
returns jsonb language sql volatile as $$
  select coalesce(jsonb_agg(c || jsonb_build_object('id', gen_random_uuid(), 'itens', (
    select coalesce(jsonb_agg(i || jsonb_build_object('id', gen_random_uuid(), 'feito', manter and coalesce((i->>'feito')::boolean, false))), '[]'::jsonb)
    from jsonb_array_elements(coalesce(c->'itens', '[]')) i
  ))), '[]'::jsonb)
  from jsonb_array_elements(coalesce(cl, '[]')) c
$$;

-- copia `src` (e as subtarefas, se a regra levar) para a próxima instância; devolve o id novo.
-- `desloc` = dias que as datas andam; `raiz` = a tarefa que recorre (as subtarefas são cópias simples).
create or replace function public.tarefas_rec_copiar(src public.tarefas_itens, pai uuid, desloc int, regra jsonb, raiz boolean, status_key text, status_tipo text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  novo uuid := gen_random_uuid();
  mover boolean := raiz or tarefas_rec_levar(regra, 'remapear_subtarefas');
  sub public.tarefas_itens;
  st record;
  ator uuid := auth.uid();
begin
  insert into tarefas_itens (
    id, lista_id, parent_id, titulo, descricao, status, status_tipo, prioridade, responsaveis, responsaveis_extra,
    data_inicio, data_vencimento, vencimento_com_hora, inicio_com_hora, estimativa_min, tipo_tarefa, dificuldade,
    departamento, campos, tags, etiquetas, checklists, anexos, posicao, criado_por, criador_nome, recorrencia
  ) values (
    novo, src.lista_id, pai, src.titulo,
    case when tarefas_rec_levar(regra, 'descricao') then src.descricao end,
    status_key, status_tipo,
    case when tarefas_rec_levar(regra, 'campos') then src.prioridade end,
    case when tarefas_rec_levar(regra, 'responsaveis') then src.responsaveis else '{}' end,
    case when tarefas_rec_levar(regra, 'responsaveis') then src.responsaveis_extra end,
    case when mover then src.data_inicio + make_interval(days => desloc) else src.data_inicio end,
    case when mover then src.data_vencimento + make_interval(days => desloc) else src.data_vencimento end,
    src.vencimento_com_hora, src.inicio_com_hora,
    case when tarefas_rec_levar(regra, 'campos') then src.estimativa_min end,
    case when tarefas_rec_levar(regra, 'campos') then src.tipo_tarefa end,
    case when tarefas_rec_levar(regra, 'campos') then src.dificuldade end,
    case when tarefas_rec_levar(regra, 'campos') then src.departamento else '{}' end,
    case when tarefas_rec_levar(regra, 'campos') then src.campos end,
    case when tarefas_rec_levar(regra, 'etiquetas') then src.tags else '{}' end,
    case when tarefas_rec_levar(regra, 'etiquetas') then src.etiquetas else '{}' end,
    case when tarefas_rec_levar(regra, 'checklists') then tarefas_rec_checklists(src.checklists, tarefas_rec_levar(regra, 'manter_marcados')) else '[]' end,
    case when tarefas_rec_levar(regra, 'anexos') then coalesce(src.anexos, '[]') else '[]' end,
    src.posicao,
    coalesce(ator, src.criado_por),
    coalesce((select name from profiles where id = ator), src.criador_nome),
    case when raiz then jsonb_set(regra, '{feitas}', to_jsonb(coalesce((regra->>'feitas')::int, 0) + 1)) end
  );

  if ator is null and (select privada_de from tarefas_itens where id = novo) is null then
    insert into tarefas_outbox (tarefa_id, operacao) values (novo, 'criar');
  end if;

  if raiz then
    if tarefas_rec_levar(regra, 'seguidores') then
      insert into tarefas_seguidores (tarefa_id, user_id)
        select novo, s.user_id from tarefas_seguidores s where s.tarefa_id = src.id on conflict do nothing;
    end if;
    if tarefas_rec_levar(regra, 'relacoes') then
      insert into tarefas_relacoes (tarefa_id, relacionada_id, tipo, criado_por)
        select novo, r.relacionada_id, r.tipo, ator from tarefas_relacoes r where r.tarefa_id = src.id and r.relacionada_id <> src.id
        on conflict do nothing;
      insert into tarefas_relacoes (tarefa_id, relacionada_id, tipo, criado_por)
        select r.tarefa_id, novo, r.tipo, ator from tarefas_relacoes r where r.relacionada_id = src.id and r.tarefa_id <> src.id
        on conflict do nothing;
    end if;
  end if;

  if tarefas_rec_levar(regra, 'subtarefas') then
    for sub in select * from tarefas_itens where parent_id = src.id and not coalesce(arquivada, false) order by posicao loop
      select * into st from tarefas_rec_status(sub.lista_id, null);
      perform tarefas_rec_copiar(sub, novo, desloc, regra, false, st.key, st.tipo);
    end loop;
  end if;
  return novo;
end $$;

-- ── aplicar a recorrência numa instância ─────────────────────────────────────
-- Devolve a linha como deve ficar: com recorrencia_gerou (criou a nova) ou reaberta com as datas
-- novas (criar_nova = false). Sem próxima (fim da repetição), devolve como veio.
create or replace function public.tarefas_rec_aplicar(r public.tarefas_itens, concluida date)
returns public.tarefas_itens language plpgsql security definer set search_path = public as $$
declare
  regra jsonb := r.recorrencia;
  hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  venc date := (r.data_vencimento at time zone 'America/Sao_Paulo')::date;
  prox date;
  desloc int;
  feitas int := coalesce((regra->>'feitas')::int, 0);
  st record;
  novo uuid;
  molde public.tarefas_itens;
begin
  if regra is null or r.recorrencia_gerou is not null or coalesce(r.arquivada, false) then return r; end if;
  if regra->'fim'->>'tipo' = 'vezes' and feitas >= coalesce((regra->'fim'->>'vezes')::int, 0) then return r; end if;

  prox := tarefas_rec_proxima(regra, venc, concluida, hoje);
  if prox is null then return r; end if;
  if regra->'fim'->>'tipo' = 'data' and prox > (regra->'fim'->>'data')::date then return r; end if;

  molde := r;
  if venc is null then
    -- sem vencimento: a próxima ganha um, só de data (07:00 UTC = 04:00 em São Paulo, como os do ClickUp)
    molde.data_vencimento := (prox::timestamp + interval '4 hours') at time zone 'America/Sao_Paulo';
    molde.vencimento_com_hora := false;
    desloc := 0;
  else
    desloc := prox - venc;
  end if;

  select * into st from tarefas_rec_status(r.lista_id, regra->>'status_novo');

  if coalesce((regra->>'criar_nova')::boolean, true) then
    novo := tarefas_rec_copiar(molde, r.parent_id, desloc, regra, true, st.key, st.tipo);
    r.recorrencia_gerou := novo;
    return r;
  end if;

  -- reabre a mesma tarefa com as datas novas
  r.data_vencimento := molde.data_vencimento;
  r.vencimento_com_hora := molde.vencimento_com_hora;
  r.status := st.key;
  r.status_tipo := st.tipo;
  r.data_conclusao := null;
  r.data_fechamento := null;
  r.data_vencimento := r.data_vencimento + make_interval(days => desloc);
  r.data_inicio := r.data_inicio + make_interval(days => desloc);
  r.recorrencia := jsonb_set(regra, '{feitas}', to_jsonb(feitas + 1));
  return r;
end $$;

-- ── gatilho: concluir uma instância recorrente ──────────────────────────────
create or replace function public.tarefas_itens_recorrencia()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  depois public.tarefas_itens;
begin
  if new.recorrencia is null or new.recorrencia_gerou is not null then return new; end if;
  if new.status_tipo is distinct from 'closed' or old.status_tipo = 'closed' then return new; end if;
  depois := tarefas_rec_aplicar(new, (coalesce(new.data_conclusao, now()) at time zone 'America/Sao_Paulo')::date);
  -- reaberta por quem não está logado (sincronização): as datas e o status novos vão ao ClickUp
  if auth.uid() is null and depois.status_tipo is distinct from 'closed' and depois.clickup_task_id is not null and depois.privada_de is null then
    insert into tarefas_outbox (tarefa_id, operacao, clickup_task_id, campos)
      values (depois.id, 'atualizar', depois.clickup_task_id, array['status', 'data_inicio', 'data_vencimento']);
  end if;
  return depois;
end $$;

drop trigger if exists trg_tarefas_itens_recorrencia on public.tarefas_itens;
create trigger trg_tarefas_itens_recorrencia
  before update of status_tipo on public.tarefas_itens
  for each row execute function public.tarefas_itens_recorrencia();

-- ── "no cronograma": recorre no dia do vencimento, às 23 h de São Paulo, mesmo aberta ──
-- Chamada pelo cron diário (api/tarefas-sync.js) e ao abrir o /tarefas; idempotente
-- (cada instância recorre uma vez). Devolve quantas recorreram.
create or replace function public.tarefas_recorrencia_agendada()
returns int language plpgsql security definer set search_path = public as $$
declare
  agora_sp timestamp := now() at time zone 'America/Sao_Paulo';
  r public.tarefas_itens;
  depois public.tarefas_itens;
  n int := 0;
begin
  if public.acesso_restrito() then return 0; end if;
  for r in
    select * from tarefas_itens t
    where t.recorrencia is not null and t.recorrencia_gerou is null
      and t.recorrencia->>'gatilho' = 'agendado'
      and t.status_tipo is distinct from 'closed' and not coalesce(t.arquivada, false)
      and t.data_vencimento is not null
      and ((t.data_vencimento at time zone 'America/Sao_Paulo')::date + interval '23 hours') <= agora_sp
    order by t.data_vencimento
    limit 500
    for update skip locked
  loop
    depois := tarefas_rec_aplicar(r, agora_sp::date);
    if depois.recorrencia_gerou is not null then
      update tarefas_itens set recorrencia_gerou = depois.recorrencia_gerou where id = r.id;
      n := n + 1;
    elsif depois.data_vencimento is distinct from r.data_vencimento or depois.status is distinct from r.status then
      update tarefas_itens set status = depois.status, status_tipo = depois.status_tipo, data_conclusao = null,
        data_inicio = depois.data_inicio, data_vencimento = depois.data_vencimento,
        vencimento_com_hora = depois.vencimento_com_hora, recorrencia = depois.recorrencia
      where id = r.id;
      if auth.uid() is null and r.clickup_task_id is not null and r.privada_de is null then
        insert into tarefas_outbox (tarefa_id, operacao, clickup_task_id, campos)
          values (r.id, 'atualizar', r.clickup_task_id, array['status', 'data_inicio', 'data_vencimento']);
      end if;
      n := n + 1;
    else
      -- chegou ao fim da repetição: deixa de ser recorrente para não ser olhada de novo todo dia
      update tarefas_itens set recorrencia = null where id = r.id;
    end if;
  end loop;
  return n;
end $$;

-- as peças internas não são chamadas pelo front (security definer copiaria qualquer tarefa)
revoke execute on function public.tarefas_rec_copiar(public.tarefas_itens, uuid, int, jsonb, boolean, text, text) from public, anon, authenticated;
revoke execute on function public.tarefas_rec_aplicar(public.tarefas_itens, date) from public, anon, authenticated;
revoke execute on function public.tarefas_itens_recorrencia() from public, anon, authenticated;
revoke execute on function public.tarefas_recorrencia_agendada() from public, anon;
grant execute on function public.tarefas_recorrencia_agendada() to authenticated, service_role;

-- 154: duas correções na fila de envio ao ClickUp (auditoria de 04/12/2026).
--
-- 1. Edição feita enquanto a tarefa está sendo criada no ClickUp. Sem `clickup_task_id`, o
--    gatilho não enfileirava nada se houvesse um 'criar' pendente OU em andamento. Com o
--    'criar' em andamento o push já leu a linha e manda aquela foto: o que mudou durante o
--    POST (responsável, prazo, arquivar) nunca chegava ao ClickUp, e a próxima edição feita lá
--    apagava a daqui. Agora, com o 'criar' em andamento, entra um 'atualizar' com os campos;
--    o push o devolve à fila até a criação terminar e então manda só esses campos.
--    (Igual ao definido na 127, salvo esse trecho.)
--
-- 2. Item que falhou voltava a 'pendente' e era pego de novo na hora: 30 s de 502 no ClickUp
--    gastavam as 5 tentativas e o item parava em 'erro'. A reivindicação agora espera
--    `tentativas` minutos (até 10) desde a última tentativa (`processed_at`, gravado pelo push).
--    O "Tentar de novo" do painel zera `tentativas` e não espera.

create or replace function public.tarefas_outbox_enfileira()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  ator uuid := auth.uid();
  mudados text[] := '{}'; -- array_append: text[] || 'x' seria lido como literal de array
  novo jsonb;
begin
  -- sem pessoa logada = sincronização / push / script: não enfileira
  if ator is null then return null; end if;

  if tg_table_name = 'tarefas_itens' then
    if tg_op = 'INSERT' then
      insert into tarefas_outbox (tarefa_id, operacao, ator_id) values (new.id, 'criar', ator);
    elsif tg_op = 'DELETE' then
      update tarefas_outbox set status = 'cancelado', processed_at = now()
        where tarefa_id = old.id and status = 'pendente';
      if old.clickup_task_id is not null then
        insert into tarefas_outbox (tarefa_id, operacao, clickup_task_id, ator_id) values (old.id, 'excluir', old.clickup_task_id, ator);
      end if;
    else
      if new.anexos is distinct from old.anexos then
        for novo in
          select e from jsonb_array_elements(coalesce(new.anexos, '[]'::jsonb)) e
           where e ? 'path' and e->>'source' is distinct from 'clickup'
             and not exists (select 1 from jsonb_array_elements(coalesce(old.anexos, '[]'::jsonb)) o where o->>'path' = e->>'path')
        loop
          insert into tarefas_outbox (tarefa_id, operacao, clickup_task_id, payload, ator_id)
          values (new.id, 'anexar', new.clickup_task_id, jsonb_build_object('path', novo->>'path', 'name', novo->>'name'), ator);
        end loop;
      end if;
      if new.titulo          is distinct from old.titulo          then mudados := array_append(mudados, 'titulo'); end if;
      if new.descricao       is distinct from old.descricao       then mudados := array_append(mudados, 'descricao'); end if;
      if new.status          is distinct from old.status          then mudados := array_append(mudados, 'status'); end if;
      if new.prioridade      is distinct from old.prioridade      then mudados := array_append(mudados, 'prioridade'); end if;
      if new.responsaveis    is distinct from old.responsaveis    then mudados := array_append(mudados, 'responsaveis'); end if;
      if new.data_inicio     is distinct from old.data_inicio     then mudados := array_append(mudados, 'data_inicio'); end if;
      if new.data_vencimento is distinct from old.data_vencimento then mudados := array_append(mudados, 'data_vencimento'); end if;
      if new.estimativa_min  is distinct from old.estimativa_min  then mudados := array_append(mudados, 'estimativa_min'); end if;
      if new.tipo_tarefa     is distinct from old.tipo_tarefa     then mudados := array_append(mudados, 'tipo_tarefa'); end if;
      if new.dificuldade     is distinct from old.dificuldade     then mudados := array_append(mudados, 'dificuldade'); end if;
      if new.departamento    is distinct from old.departamento    then mudados := array_append(mudados, 'departamento'); end if;
      if new.tags            is distinct from old.tags            then mudados := array_append(mudados, 'tags'); end if;
      if new.checklists      is distinct from old.checklists      then mudados := array_append(mudados, 'checklists'); end if;
      if new.parent_id       is distinct from old.parent_id       then mudados := array_append(mudados, 'parent_id'); end if;
      if new.lista_id        is distinct from old.lista_id        then mudados := array_append(mudados, 'lista_id'); end if;
      if new.arquivada       is distinct from old.arquivada       then mudados := array_append(mudados, 'arquivada'); end if;
      if cardinality(mudados) = 0 then return null; end if;
      if new.clickup_task_id is null then
        if exists (select 1 from tarefas_outbox where tarefa_id = new.id and status = 'pendente' and operacao = 'criar') then
          null; -- a criação ainda não começou: vai ler a linha inteira, já com esta mudança
        elsif exists (select 1 from tarefas_outbox where tarefa_id = new.id and status = 'processando' and operacao = 'criar') then
          -- a criação já leu a linha: esta mudança vai depois, como atualização
          insert into tarefas_outbox (tarefa_id, operacao, campos, ator_id) values (new.id, 'atualizar', mudados, ator);
        else
          insert into tarefas_outbox (tarefa_id, operacao, ator_id) values (new.id, 'criar', ator);
        end if;
      else
        insert into tarefas_outbox (tarefa_id, operacao, clickup_task_id, campos, ator_id) values (new.id, 'atualizar', new.clickup_task_id, mudados, ator);
      end if;
    end if;
  elsif tg_table_name = 'tarefas_comentarios' then
    if new.clickup_comment_id is null then
      insert into tarefas_outbox (tarefa_id, comentario_id, operacao, ator_id) values (new.tarefa_id, new.id, 'comentar', ator);
    end if;
  end if;
  return null;
end $function$;

create or replace function public.tarefas_outbox_reivindicar(p_limite integer default 40, p_ttl_s integer default 300)
 returns setof tarefas_outbox
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
begin
  -- rodada anterior que não terminou: devolve os itens dela à fila
  update tarefas_outbox
     set status = 'pendente', reivindicado_em = null
   where status = 'processando'
     and reivindicado_em < now() - make_interval(secs => p_ttl_s);

  return query
    with alvo as (
      select id from tarefas_outbox
       where status = 'pendente'
         and (tentativas = 0 or processed_at is null
              or processed_at < now() - make_interval(mins => least(tentativas, 10)))
       order by id
       limit p_limite
       for update skip locked
    )
    update tarefas_outbox o
       set status = 'processando', reivindicado_em = now()
      from alvo
     where o.id = alvo.id
    returning o.*;
end $function$;

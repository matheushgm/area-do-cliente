-- 155: duas correções nas tarefas recorrentes (revisão de 04/12/2026). Só tarefas_rec_copiar muda;
-- o resto é igual ao definido na 152.
--
-- 1. Relações da tarefa nova quando a recorrência roda sem pessoa logada (concluída no ClickUp e
--    trazida pela sincronização, ou o "no cronograma" do cron): o gatilho de relações (126) só
--    enfileira com auth.uid(), então a relação nunca ia ao ClickUp e a reconciliação a apagava na
--    1ª leitura da tarefa. Agora a cópia põe 'relacionar' na fila ela mesma.
-- 2. Anexos não são mais copiados: os do ClickUp eram trocados pelos da tarefa nova lá (nenhum) na
--    1ª leitura, e os locais apontavam para o arquivo que o push apaga depois de enviar o original.
--    A opção saiu da tela; regra gravada com levar.anexos é ignorada.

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
    '[]'::jsonb,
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
      with novas as (
        insert into tarefas_relacoes (tarefa_id, relacionada_id, tipo, criado_por)
          select novo, r.relacionada_id, r.tipo, ator from tarefas_relacoes r where r.tarefa_id = src.id and r.relacionada_id <> src.id
          union all
          select r.tarefa_id, novo, r.tipo, ator from tarefas_relacoes r where r.relacionada_id = src.id and r.tarefa_id <> src.id
          on conflict do nothing
          returning id, tarefa_id, relacionada_id, tipo
      )
      -- sem pessoa logada o gatilho de relações não enfileira; sem o pedido, a reconciliação apagaria a
      -- relação na 1ª leitura (não está no ClickUp). Com pessoa logada o gatilho já põe na fila.
      insert into tarefas_outbox (tarefa_id, operacao, payload)
        select n.tarefa_id, 'relacionar',
               jsonb_build_object('relacao_id', n.id, 'tarefa_id', n.tarefa_id, 'relacionada_id', n.relacionada_id, 'tipo', n.tipo)
          from novas n where ator is null and n.tipo <> 'duplica';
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

revoke execute on function public.tarefas_rec_copiar(public.tarefas_itens, uuid, int, jsonb, boolean, text, text) from public, anon, authenticated;

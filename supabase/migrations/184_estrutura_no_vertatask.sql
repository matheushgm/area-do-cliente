-- 184: pastas e listas nascem no VertaTask (21/12/2026).
--
-- * Criar, renomear e arquivar pasta/lista por pessoa logada entra na tarefas_outbox
--   (operacao 'pasta' | 'lista', payload { pasta_id | lista_id }, campos 'criar' | 'nome' |
--   'arquivada'), e o push replica no ClickUp enquanto ele existir. Antes a lista só ia ao
--   ClickUp com a primeira tarefa, e renomear aqui era desfeito pela próxima sincronização.
-- * Arquivar pasta não vai ao ClickUp (a API v2 ignora `archived` na pasta; conferido em
--   21/12/2026): o gatilho não enfileira, e a sincronização não desarquiva pasta arquivada aqui.
-- * tarefas_listas.statuses_local: os status da lista foram editados no VertaTask; a
--   sincronização e o webhook param de regravá-los com os do ClickUp (a API não edita status).
-- Lista pessoal (dono_id) nunca entra na fila.

alter table public.tarefas_outbox drop constraint tarefas_outbox_operacao_check;
alter table public.tarefas_outbox add constraint tarefas_outbox_operacao_check
  check (operacao = any (array['criar','atualizar','excluir','comentar','relacionar','desrelacionar','anexar','pasta','lista']));

alter table public.tarefas_listas add column if not exists statuses_local boolean not null default false;

create or replace function public.tarefas_outbox_estrutura()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_campos text[] := '{}';
  v_op text := case when tg_table_name = 'tarefas_pastas' then 'pasta' else 'lista' end;
  v_chave text := case when tg_table_name = 'tarefas_pastas' then 'pasta_id' else 'lista_id' end;
begin
  if auth.uid() is null then return new; end if; -- sincronização, push e scripts não voltam ao ClickUp
  if tg_table_name = 'tarefas_listas' and new.dono_id is not null then return new; end if;
  if tg_op = 'INSERT' then
    v_campos := array['criar'];
  else
    if new.nome is distinct from old.nome then v_campos := v_campos || 'nome'; end if;
    if tg_table_name = 'tarefas_listas' and new.arquivada is distinct from old.arquivada then v_campos := v_campos || 'arquivada'; end if;
    if cardinality(v_campos) = 0 then return new; end if;
  end if;
  insert into tarefas_outbox (operacao, campos, payload, ator_id)
  values (v_op, v_campos, jsonb_build_object(v_chave, new.id), auth.uid());
  return new;
end $$;

drop trigger if exists trg_tarefas_pastas_outbox on public.tarefas_pastas;
create trigger trg_tarefas_pastas_outbox after insert or update of nome on public.tarefas_pastas
  for each row execute function public.tarefas_outbox_estrutura();
drop trigger if exists trg_tarefas_listas_outbox on public.tarefas_listas;
create trigger trg_tarefas_listas_outbox after insert or update of nome, arquivada on public.tarefas_listas
  for each row execute function public.tarefas_outbox_estrutura();

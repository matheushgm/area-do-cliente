-- Card "X criou uma tarefa no VertaTask" do Google Chat acompanha a tarefa (pedido do Matheus em 07/12/2026).
--
-- Até aqui a resposta ia como createMessageAction e o Google não devolve o nome da mensagem: o card
-- ficava parado no status de quando a tarefa nasceu (tarefa concluída pelo ClickUp seguia BACKLOG no Chat).
-- Agora api/gworkspace.js publica a resposta pela Chat API e guarda o nome em `card_mensagem`; mudou
-- a tarefa (ou uma subtarefa dela), o gatilho marca `card_pendente` e api/_gworkspace_cards.js
-- (chamado junto das notificações: push, webhook do ClickUp e rodada) edita o card.

alter table public.gworkspace_tarefas
  add column if not exists card_mensagem text,                       -- spaces/AAAA/messages/BBBB (resposta do app)
  add column if not exists card_resumido boolean not null default true, -- espaço com gente de fora: só título e status
  add column if not exists card_idioma   text,
  add column if not exists card_pendente boolean not null default false;

create index if not exists gworkspace_tarefas_card_tarefa_idx
  on public.gworkspace_tarefas (tarefa_id) where card_mensagem is not null;
create index if not exists gworkspace_tarefas_card_pendente_idx
  on public.gworkspace_tarefas (card_pendente) where card_pendente;

-- security definer: a escrita vem de quem edita a tarefa, e a gworkspace_tarefas não tem política.
create or replace function public.gworkspace_card_marcar()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  -- a própria tarefa e a mãe (o card mostra a contagem de subtarefas); no insert OLD é nulo, no delete NEW
  update public.gworkspace_tarefas set card_pendente = true
   where card_mensagem is not null and not card_pendente
     and tarefa_id in (new.id, new.parent_id, old.id, old.parent_id);
  return null;
end $$;
revoke execute on function public.gworkspace_card_marcar() from public, anon, authenticated;

drop trigger if exists trg_gworkspace_card_upd on public.tarefas_itens;
create trigger trg_gworkspace_card_upd
  after update on public.tarefas_itens
  for each row
  when (old.titulo is distinct from new.titulo
     or old.status is distinct from new.status
     or old.status_tipo is distinct from new.status_tipo
     or old.prioridade is distinct from new.prioridade
     or old.data_vencimento is distinct from new.data_vencimento
     or old.vencimento_com_hora is distinct from new.vencimento_com_hora
     or old.data_conclusao is distinct from new.data_conclusao
     or old.responsaveis is distinct from new.responsaveis
     or old.responsaveis_extra is distinct from new.responsaveis_extra
     or old.arquivada is distinct from new.arquivada
     or old.lista_id is distinct from new.lista_id
     or old.parent_id is distinct from new.parent_id
     or old.privada_de is distinct from new.privada_de)
  execute function public.gworkspace_card_marcar();

drop trigger if exists trg_gworkspace_card_ins_del on public.tarefas_itens;
create trigger trg_gworkspace_card_ins_del
  after insert or delete on public.tarefas_itens
  for each row
  execute function public.gworkspace_card_marcar();

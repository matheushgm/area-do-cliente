-- 156: notificações vão para o Google Chat (pedido do Matheus em 04/12/2026); o popup e o botão
-- Menções saem do app.
--
-- Os gatilhos continuam gravando em notifications (tarefa_mencao, tarefa_comentario,
-- tarefa_atribuida); a tabela vira a fila do envio. api/_notificacoes_chat.js reivindica as linhas
-- com chat_status nulo e manda cada uma como mensagem direta do app VertaTask para a pessoa.
--   chat_status: null = a enviar | enviando | enviada | desligada (preferência) | sem_chat (pessoa
--                sem id do Chat ou sem conversa com o app) | expirada (mais de 2 h na fila) | erro | antiga
--
-- profiles.google_chat_id: o id da pessoa no Google ('users/…' sem o prefixo). Com autenticação de
-- app a Chat API não aceita e-mail; o id é gravado pelo add-on a cada evento da pessoa (o evento traz
-- e-mail e id) e, para quem já existia, à mão.
-- profiles.notificacoes: { tarefa_mencao, tarefa_comentario, tarefa_atribuida } com true/false;
-- chave ausente = ligado.

alter table public.profiles add column if not exists google_chat_id text;
alter table public.profiles add column if not exists notificacoes jsonb;

alter table public.notifications add column if not exists chat_status text;
alter table public.notifications add column if not exists chat_em timestamptz;
alter table public.notifications add column if not exists chat_erro text;

-- o que já existe não é mandado
update public.notifications set chat_status = 'antiga' where chat_status is null;

create index if not exists notifications_chat_fila_idx on public.notifications (created_at)
  where chat_status is null or chat_status = 'enviando';

-- Reivindica até p_limite notificações para envio (várias invocações em paralelo não pegam a mesma).
-- 'enviando' há mais de 5 min = envio que morreu: volta a ser pega.
create or replace function public.notificacoes_chat_reivindicar(p_limite integer default 30)
returns setof public.notifications
language plpgsql security definer set search_path = public
as $$
begin
  return query
    with alvo as (
      select id from notifications
       where chat_status is null or (chat_status = 'enviando' and chat_em < now() - interval '5 minutes')
       order by created_at
       limit p_limite
       for update skip locked
    )
    update notifications n set chat_status = 'enviando', chat_em = now()
      from alvo where n.id = alvo.id
    returning n.*;
end $$;

revoke execute on function public.notificacoes_chat_reivindicar(integer) from public, anon, authenticated;
grant execute on function public.notificacoes_chat_reivindicar(integer) to service_role;

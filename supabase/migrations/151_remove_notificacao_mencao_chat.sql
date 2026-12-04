-- 151: o chat deixa de gerar notificação de @menção (pedido do Matheus em 04/12/2026).
-- O botão Menções da sidebar fica só com as menções em comentários de tarefa ('tarefa_mencao').
-- As contagens do próprio chat (não lidas e @n por canal, `chat_unread_counts`) continuam:
-- vêm de `chat_messages.mentioned_user_ids`, não de `notifications`.
-- O gatilho nasceu na 043 e foi refeito na 086 e na 139.

drop trigger if exists trg_chat_mention_notify on public.chat_messages;
drop function if exists public.fn_chat_mention_notify();

-- As notificações de menção do chat que já existiam (714 em 04/12/2026) não aparecem em mais
-- nenhum lugar.
delete from public.notifications where type = 'mention';

-- 157: travas da fila de notificações do Google Chat (156), achadas na revisão de segurança de 04/12/2026.
--
-- 1. notifications: a policy notifications_update deixava a pessoa editar a própria linha inteira. Com a
--    fila do Chat isso vazava dado: trocar data.tarefa_id por uma tarefa que ela não vê e zerar chat_status
--    fazia o envio mandar o título, o cliente e o vencimento dessa tarefa. Desde a 156 o app não altera
--    notificação nenhuma (o popup e o botão Menções saíram); só os gatilhos (security definer) e a chave de
--    serviço escrevem. Apagar a própria continua liberado.
revoke update on public.notifications from authenticated, anon;

-- 2. profiles.google_chat_id: profiles_upsert deixa a pessoa alterar a própria linha, e trocar o id mandaria
--    os avisos dela para a conversa de outra pessoa. Só a chave de serviço (api/gworkspace.js) e o SQL direto
--    mudam o id; a edição feita com o token do usuário mantém o valor anterior.
create or replace function public.profiles_google_chat_id_trava()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.google_chat_id is distinct from old.google_chat_id and auth.role() in ('authenticated', 'anon') then
    new.google_chat_id := old.google_chat_id;
  end if;
  return new;
end $$;

drop trigger if exists trg_profiles_google_chat_id_trava on public.profiles;
create trigger trg_profiles_google_chat_id_trava before update of google_chat_id on public.profiles
  for each row execute function public.profiles_google_chat_id_trava();

-- 158: a trava da 157 também no INSERT. profiles_upsert deixa quem ainda não tem perfil criar a própria linha
-- com o token dele, e o google_chat_id dessa linha mandaria os avisos para a conversa de outra pessoa. Com o
-- token do usuário o id nasce vazio; o add-on (chave de serviço) grava o certo no primeiro evento da pessoa.
create or replace function public.profiles_google_chat_id_trava()
returns trigger language plpgsql set search_path = public as $$
begin
  if auth.role() in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then
      new.google_chat_id := null;
    elsif new.google_chat_id is distinct from old.google_chat_id then
      new.google_chat_id := old.google_chat_id;
    end if;
  end if;
  return new;
end $$;

drop trigger if exists trg_profiles_google_chat_id_trava on public.profiles;
create trigger trg_profiles_google_chat_id_trava before insert or update of google_chat_id on public.profiles
  for each row execute function public.profiles_google_chat_id_trava();

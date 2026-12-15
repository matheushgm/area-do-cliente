-- Busca automática das reuniões do Meet a cada 10 min (GET /api/ata-ia, api/_meet_varrer.js). O cron da Vercel no plano
-- Hobby é só diário, então quem chama é o pg_cron do Supabase, pelo pg_net.
--
-- Aplicar SÓ depois de: (1) o deploy com api/ata-ia.js; (2) a delegação para o domínio aprovada no
-- Admin Console para a conta de serviço do GCHAT_SA_KEY com os escopos de api/_meet.js (ESCOPOS_MEET);
-- (3) guardar o CRON_SECRET da Vercel no Vault, uma vez, fora desta migration (é segredo):
--      select vault.create_secret('<valor do CRON_SECRET>', 'cron_secret');
-- Desligar: select cron.unschedule('meet-varrer');

create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule('meet-varrer', '*/10 * * * *', $$
  select net.http_get(
    url := 'https://app.revenuelab.com.br/api/ata-ia',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')
    ),
    timeout_milliseconds := 5000
  );
$$);

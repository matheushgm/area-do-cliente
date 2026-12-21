-- Leitura das agendas do time (GET /api/agenda, api/_agenda.js) a cada 15 min, das 7h às 20h de São Paulo
-- (10h a 23h UTC), de segunda a sábado. O cron da Vercel no plano Hobby é só diário, então quem chama é o pg_cron,
-- pelo pg_net, com o mesmo cron_secret do Vault que a busca do Meet usa (migration 177).
--
-- Aplicar SÓ depois do deploy com api/agenda.js na produção.
-- Desligar: select cron.unschedule('agenda-sync');

create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule('agenda-sync', '*/15 10-23 * * 1-6', $$
  select net.http_get(
    url := 'https://app.revenuelab.com.br/api/agenda',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')
    ),
    timeout_milliseconds := 20000
  );
$$);

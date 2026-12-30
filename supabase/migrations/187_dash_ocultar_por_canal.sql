-- 187: ocultar só um canal da conta no dashboard.
-- dashboard_accounts é indexada só pelo NOME da conta, e o mesmo cliente costuma
-- ter contas homônimas no Meta e no Google (Nomus, Nacional Kart, Cical Honda...).
-- Com só o `hidden`, ocultar o Google sumia com o Meta junto. `hidden_channels`
-- guarda os canais ocultos ('meta', 'google'); `hidden` continua valendo para a
-- conta inteira (cliente que saiu), que é o que o resto do app lê.
ALTER TABLE dashboard_accounts
  ADD COLUMN IF NOT EXISTS hidden_channels text[] NOT NULL DEFAULT '{}';

CREATE OR REPLACE VIEW dashboard_accounts_public AS
SELECT account_name, project_id, squad_id, clickup_folder_id, hidden, hidden_channels
FROM dashboard_accounts;
GRANT SELECT ON dashboard_accounts_public TO anon, authenticated;

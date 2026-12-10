-- Contratação: classificação manual da triagem no banco de talentos.
--
-- triagem_manual vence o resultado automático do formulário da vaga (triagem->>'resultado')
-- na tabela, no filtro e na ordenação. Coluna própria porque api/vaga-publica.js regrava
-- `triagem` inteira quando a pessoa responde de novo. Null = vale a do formulário.

alter table public.contratacao_candidatos
  add column if not exists triagem_manual text
    check (triagem_manual in ('avanca', 'talvez', 'nao_avanca')),
  add column if not exists triagem_manual_em timestamptz;

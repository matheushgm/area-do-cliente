-- 180: grupo do Google Chat ligado ao cliente pelo id, como a pasta do ClickUp.
--
-- O aviso de ata pronta vai para este grupo (api/_meet.js); sem vínculo, continua valendo o nome do grupo.
-- Vários projetos podem ter o mesmo grupo. `gchat_espaco_nome` é só o nome para mostrar na tela.

alter table public.projects_v2
  add column if not exists gchat_espaco text
    constraint projects_v2_gchat_espaco_formato check (gchat_espaco ~ '^spaces/[A-Za-z0-9_-]+$'),
  add column if not exists gchat_espaco_nome text;

-- 182: tom de voz e regras da marca, por cliente.
--
-- Texto livre que o time preenche com o que a marca é e o que nunca pode sair
-- num texto gerado (palavras proibidas, público fora, como chamar o
-- atendimento). Entra no topo do contexto de toda geração de IA
-- (src/lib/buildContext.js) e vence a metodologia quando as duas brigam.
-- Nasceu da reclamação da Empório Kids e Teen em 21/12/2026 sobre os roteiros
-- de janeiro ("queima de estoque", ganchos de aperto, roteiro teen).

alter table public.projects_v2
  add column if not exists regras_marca text;

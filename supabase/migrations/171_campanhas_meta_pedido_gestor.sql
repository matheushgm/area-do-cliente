-- Campanha pré-estruturada para o gestor de tráfego do Escritório (pedido do Matheus em 10/12/2026).
--
-- A seção "Criar campanha" deixa de subir direto: o último passo grava um PEDIDO com a campanha
-- inteira montada (`plano`: conta, nomes, verba, segmentação, conjuntos e anúncios com os arquivos
-- do Drive). O gestor de tráfego do Escritório dos Agentes (lib/campanhasMeta.mjs) pega o pedido,
-- confere, sobe PAUSADA pela mesma rotina da tela (api/_meta_campanha_core.js) e escreve o que
-- fez em `gestor_log`. Se algo impede, devolve com o motivo em `gestor_nota` (status 'devolvida').
--
-- status: 'pedido' (na fila do gestor) → 'criando' → 'pausada' | 'erro'; 'devolvida' (gestor
-- devolveu para quem pediu ajustar); 'ativa' continua sendo ligada por uma pessoa na tela.

alter table public.campanhas_meta_criadas drop constraint if exists campanhas_meta_criadas_status_check;
alter table public.campanhas_meta_criadas add constraint campanhas_meta_criadas_status_check
  check (status in ('pedido', 'criando', 'pausada', 'ativa', 'erro', 'devolvida'));

alter table public.campanhas_meta_criadas
  add column if not exists plano jsonb,
  add column if not exists pedido_por text,
  add column if not exists subida_por text,          -- 'pessoa' (botão da tela) ou 'gestor' (agente)
  add column if not exists gestor_tarefa_id text,     -- tarefa do gestor-trafego no Escritório
  add column if not exists gestor_nota text,          -- motivo da devolução ou resumo final do agente
  add column if not exists gestor_log jsonb not null default '[]'::jsonb;

create index if not exists campanhas_meta_criadas_fila_idx
  on public.campanhas_meta_criadas (created_at) where status = 'pedido';

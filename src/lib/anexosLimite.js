// Limites de anexo, sem dependências (lidos pelo painel da tarefa e pelas funções /api).
// Anexo enviado pelo painel vai direto ao Storage: o limite global do projeto no Supabase é 500 MB (22/12/2026).
export const LIMITE_ANEXO_MB = 500
export const LIMITE_ANEXO_BYTES = LIMITE_ANEXO_MB * 1048576
// Trazer do ClickUp ao clicar roda numa função de 60 s (download + upload): até 50 MB. Acima disso,
// scripts/migrar_anexos_clickup.mjs --limite-mb=500.
export const LIMITE_MIGRAR_MB = 50
export const LIMITE_MIGRAR_BYTES = LIMITE_MIGRAR_MB * 1048576

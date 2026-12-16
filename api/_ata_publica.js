// Próximos passos da ata para quem é de fora do time (link público e portal): sem `tarefa`, os campos
// internos do rascunho da tarefa (src/lib/atasTarefas.js).
export const passosPublicos = (passos) => (Array.isArray(passos) ? passos : [])
  .map((p) => (p && typeof p === 'object' ? { ...p, tarefa: undefined } : p))

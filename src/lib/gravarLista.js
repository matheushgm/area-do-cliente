// O que vai ao banco quando uma lista filha (personas, criativos, produtos…) é salva: só o que mudou
// desde a versão lida (`antes`). Antes ia a lista inteira, e a cópia velha de um item que um colega
// editou nesse meio tempo voltava por cima da edição dele. Puro; `scripts/gravar_lista.check.mjs`.
// `rows` e `antes` já no formato da tabela (a mesma função mapeia os dois); `antes` null = sem base
// conhecida: regrava tudo sem ordem nova e não apaga nada.
export function mudancasDaLista(rows, antes) {
  if (!Array.isArray(antes)) return { novos: [], alterados: rows, apagar: [] };
  const antesPorId = new Map(antes.filter((x) => x?.id).map((x) => [x.id, JSON.stringify(x)]));
  const ficam = new Set(rows.map((r) => r.id));
  return {
    novos: rows.filter((r) => !antesPorId.has(r.id)),
    alterados: rows.filter((r) => antesPorId.has(r.id) && antesPorId.get(r.id) !== JSON.stringify(r)),
    apagar: [...antesPorId.keys()].filter((id) => !ficam.has(id)),
  };
}

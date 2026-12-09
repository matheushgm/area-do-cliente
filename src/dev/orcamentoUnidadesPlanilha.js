// Planilha "Projeção de Orçamento - Nacional Kart" (recebida em 09/12/2026), no
// formato de `orcamento_unidades.dados`. É a carga inicial do projeto e a base do
// teste das contas. Os ids são fixos para o histórico reconhecer cada unidade.
// Tietê veio sem disparo e sem atendimento na planilha: quantidade 0, não automática.
const unidade = (id, nome, meta, metaImposto, google, contaGoogle, extra = {}) => ({
  id, nome,
  meta, metaImposto, metaCpl: 3,
  google, googleImposto: 13, googleCpl: 3, contaGoogle,
  disparoQtd: null, disparoUnit: 0.32,
  atendimentoQtd: null,
  ...extra,
})

export const PLANILHA_NACIONAL_KART = {
  versao: 1,
  custoWhatsapp: 0.33,
  custoToken: 0.6,
  contaMeta: 'Nacional Kart',
  unidades: [
    unidade('nk-goiania', 'Goiânia', 4000, 13.5, 1000, 'Nacional Kart - Goiânia'),
    unidade('nk-penha', 'Penha', 6000, 13, 2000, 'Nacional Kart - São Paulo'),
    unidade('nk-morumbi', 'Morumbi', 6000, 13, 2000, 'Nacional Kart - Morumbi'),
    unidade('nk-tiete', 'Tietê', 3000, 13, 1000, 'Nacional Kart - Tietê', { disparoQtd: 0, atendimentoQtd: 0 }),
    unidade('nk-osasco', 'Osasco', 2500, 13, 1000, 'Nacional Kart - Osasco'),
  ],
}

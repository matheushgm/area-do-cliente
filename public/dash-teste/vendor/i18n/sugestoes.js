// GERADO por scripts/sync-playbook-vendor.mjs a partir de src/i18n/locales/{pt,en}/sugestoes.js.
// NÃO EDITE AQUI: a alteração se perde na próxima geração. Edite o original.
// Onde está, regra e link do gerenciador nas telas de otimizações (Central, aba Sugestões do cliente e painel do Dashboard de Tráfego).
const pt = {
  regra: 'Regra do playbook: {regra}',
  ondeEsta: 'Onde está',
  gerenciador: 'Gerenciador',
  abrirNo: 'Abrir no {nome}',
  abrirGoogleTitle: 'Abre o Google Ads. Se aparecer o seletor de contas, busque o CID {cid}',
  abrirTitle: 'Abre o {nome} direto no {nivel} (precisa estar logado num perfil com acesso à conta)',
  nivelLink: { anuncio: 'anúncio', conjunto: 'conjunto', campanha: 'campanha', conta: 'conta' },
  niveis: { campanha: 'Campanha', conjunto: 'Conjunto', anuncio: 'Anúncio' },
  coleNoSeletor: '(cole na busca do seletor de contas)',
  idAnuncioTitle: 'ID do anúncio no Meta (único, mesmo que o nome se repita)',
  abrirAnuncio: 'Abrir o anúncio',
  semConta: 'Nenhuma conta de anúncio vinculada a este projeto no dashboard.',
  semContaDica: 'Vincule a conta em Dashboard de Tráfego → conta → projeto pra gerar sugestões.',
}

const en = {
  regra: 'Playbook rule: {regra}',
  ondeEsta: 'Where it is',
  gerenciador: 'Ads Manager',
  abrirNo: 'Open in {nome}',
  abrirGoogleTitle: 'Opens Google Ads. If the account picker shows up, search for CID {cid}',
  abrirTitle: 'Opens {nome} straight at the {nivel} (you need to be signed in to a profile with access to the account)',
  nivelLink: { anuncio: 'ad', conjunto: 'ad set', campanha: 'campaign', conta: 'account' },
  niveis: { campanha: 'Campaign', conjunto: 'Ad set', anuncio: 'Ad' },
  coleNoSeletor: '(paste it into the account picker search)',
  idAnuncioTitle: 'Meta ad ID (unique, even if the name repeats)',
  abrirAnuncio: 'Open the ad',
  semConta: 'No ad account is linked to this project in the dashboard.',
  semContaDica: 'Link the account in Traffic Dashboard → account → project to generate suggestions.',
}

export default { pt, en }

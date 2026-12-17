// Cliente › Cadastro › Dados do cliente (src/components/DadosCliente/). Os rótulos dos
// campos do formulário continuam em `cliente.dados`.
export default {
  intro: 'O que foi vendido, para quem e em que condições. Cada bloco se edita no lugar.',
  adicionar: 'Adicionar',
  clienteDesde: 'Cliente desde',
  renovacao: 'renovação',
  pessoas: 'Pessoas',
  concorrentes: 'Concorrentes',
  salvasSozinhas: 'salvas sozinhas',

  blocos: {
    contrato: 'Contrato',
    empresa: 'Empresa e contatos',
    contexto: 'Contexto comercial',
  },

  escopo: {
    titulo: 'Escopo contratado',
    subtitulo: { zero: 'Nenhum serviço', one: '{count} serviço', other: '{count} serviços' },
    editar: 'Editar escopo',
    vazio: 'Nenhum serviço contratado registrado.',
    adicionar: 'Adicionar serviços',
    semConta: 'Contratado, mas sem conta de anúncio vinculada.',
    vincular: 'Vincular',
    contas: { one: '{count} conta', other: '{count} contas' },
    semQuantidade: 'Quantidade não definida. O time não sabe quanto entregar.',
    definir: 'Definir',
    periodo: 'Período',
  },

  periodo: {
    mes: 'por mês',
    contrato: 'no contrato',
  },

  grupo: {
    midia: 'Mídia paga',
    producao: 'Produção',
    outros: 'Estratégia e outros',
  },

  cadastro: {
    titulo: 'Cadastro',
    de: '{feitos} de {total}',
    falta: 'Falta preencher',
    completo: 'Tudo preenchido.',
  },

  pendencia: {
    servicos: 'Serviços contratados',
    modelo: 'Modelo de contrato',
    valor: 'Valor do contrato',
    dataContrato: 'Data de assinatura',
    raioX: 'Raio-X do cliente',
    sla: 'SLA de passagem',
    tipoNegocio: 'Tipo de negócio',
    segmento: 'Segmento',
    cnpj: 'CNPJ',
    responsavel: 'Responsável',
    timeVendas: 'Time de vendas interno',
    maturidade: 'Maturidade digital',
    quantidade: 'Quantidade de {servico}',
    conta: 'Conta de {servico}',
  },

  formulario: {
    titulo: 'Formulário do cliente',
    texto: 'Perguntas de produto e persona para o cliente responder, sem login.',
    copiar: 'Copiar link',
  },

  pdf: {
    titulo: 'Dados do cliente',
    naoInformado: 'Não informado',
    semQuantidade: 'Quantidade não definida',
    anexado: 'Anexado',
  },
}

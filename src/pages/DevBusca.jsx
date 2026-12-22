// Harness DEV (só import.meta.env.DEV): a paleta da busca geral sem login, com um índice fictício.
import { Paleta } from '../components/BuscaGeral'
import { montarIndice } from '../lib/buscaGeral'

const indice = montarIndice({
  projetos: [{ id: 'p1', companyName: 'Nomus Indústria' }, { id: 'p2', companyName: 'Bio Cosméticos' }, { id: 'p3', companyName: 'Nômade Viagens', momento: 'churn' }],
  secoes: [{ slug: 'personas', titulo: 'Personas' }, { slug: 'atas', titulo: 'Reuniões' }, { slug: 'resultados-de-trafego', titulo: 'Tráfego' }],
  paginas: [{ titulo: 'VertaTask', to: '/tarefas' }, { titulo: 'Otimizações', to: '/otimizacoes' }],
  pessoas: [{ id: 'u1', name: 'João Pereira' }, { id: 'u2', name: 'Ana Nomura' }],
  contas: [{ channel: 'meta', account: 'Nomus' }, { channel: 'google', account: 'Nomus' }, { channel: 'meta', account: 'Bio Cosméticos' }],
  pastas: [{ id: 'f1', nome: 'NOMUS', project_id: 'p1' }, { id: 'f2', nome: 'Financeiro', espaco: 'Operações' }],
  listas: [{ id: 'l1', nome: 'Geral', pasta_id: 'f1' }, { id: 'l2', nome: 'Social Media', pasta_id: 'f1' }, { id: 'l3', nome: 'Contas a pagar', pasta_id: 'f2' }],
  vinculos: [{ account_name: 'Nomus', project_id: 'p1' }, { account_name: 'Bio Cosméticos', project_id: 'p2' }],
})

export default function DevBusca() {
  return <div className="min-h-screen bg-gradient-dark"><Paleta indice={indice} onClose={() => {}} /></div>
}

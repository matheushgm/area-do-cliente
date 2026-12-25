// Harness DEV (só import.meta.env.DEV): a Central de Otimizações sem login, com a fixture gitignored
// src/dev/fixtures/otimizacoes.json ({ janela, pendentes, vigentes, analisados, decisoes, projetosDev,
// comentarios? }). Gerar: node scripts/fixture_otimizacoes.mjs. Decidir muda só a memória.
import { useMemo, useState } from 'react'
import { AppContext } from '../context/AppContext'
import { linhaDecisao, patchAprovar, patchDispensarGravacao } from '../hooks/useSugestoesGlobais'
import Central from '../components/Otimizacoes/Central'

const fixtures = import.meta.glob('../dev/fixtures/otimizacoes.json', { eager: true, import: 'default' })
const fx = fixtures['../dev/fixtures/otimizacoes.json'] || null
const user = { id: 'dev', name: 'Dev' }

export default function DevOtimizacoes() {
  const [decisoes, setDecisoes] = useState(fx?.decisoes || [])
  const [comentarios, setComentarios] = useState(new Map())
  const ctx = useMemo(() => ({ user, projects: fx?.projetosDev || [], squads: [], teamMembers: [] }), [])
  const vigentes = useMemo(() => new Map(fx?.vigentes || []), [])
  const analisados = useMemo(() => new Map((fx?.analisados || []).map((id) => [id, true])), [])
  if (!fx) return <p className="p-6">Sem fixture: node scripts/fixture_otimizacoes.mjs</p>
  const nome = new Map(ctx.projects.map((p) => [p.id, p.companyName]))
  const comNome = decisoes.map((d) => ({ ...d, nomeCliente: nome.get(d.project_id) || '-' }))
  const ja = new Set(decisoes.map((d) => `${d.project_id}|${d.chave}`))
  const mudar = async (d, patch) => setDecisoes((l) => l.map((x) => (x.id === d.id ? { ...x, ...patch } : x)))
  const sg = {
    pendentes: fx.pendentes.filter((s) => !ja.has(`${s.projectId}|${s.chave}`)),
    criticas: comNome.filter((d) => d.status === 'critica'), historico: comNome.filter((d) => d.status !== 'critica'),
    vigentes, projetosComDados: analisados, clientesComDados: analisados.size, comentariosPorChave: comentarios, loading: false, erro: null,
    decidir: async (s, status, { motivo, extra } = {}) => { const d = { id: crypto.randomUUID(), ...linhaDecisao(s, status, { projectId: s.projectId, user, motivo, extra }) }; setDecisoes((l) => [d, ...l]); return d },
    aprovarCritica: (d, escolha, motivo, vista) => mudar(d, patchAprovar(user, d, escolha, motivo, vista)),
    dispensarGravacao: (d, motivo) => mudar(d, patchDispensarGravacao(user, d, motivo)),
    reprovarCritica: (d, motivo) => mudar(d, { status: 'recusada', execucao_status: null, motivo }),
    atualizarDecisao: mudar,
    reabrir: async (d) => setDecisoes((l) => l.filter((x) => x.id !== d.id)),
    arquivar: async (ids, motivo) => { setDecisoes((l) => l.map((x) => (ids.includes(x.id) ? { ...x, status: 'descartada', execucao_status: null, motivo } : x))); return ids.length },
    comentar: async (pid, chave, texto) => setComentarios((m) => new Map(m).set(`${pid}|${chave}`, [...(m.get(`${pid}|${chave}`) || []), { id: crypto.randomUUID(), autor_tipo: 'pessoa', autor_nome: 'Dev', texto, created_at: new Date().toISOString() }])),
  }
  return <AppContext.Provider value={ctx}><div className="min-h-screen flex"><Central sg={sg} janela={fx.janela} onRecarregar={() => {}} onMenu={() => {}} /></div></AppContext.Provider>
}

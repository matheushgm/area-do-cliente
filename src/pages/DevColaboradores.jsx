// Harness DEV (só import.meta.env.DEV): o painel de Colaboradores sem login, com as fixtures
// gitignored de src/dev/fixtures/:
//   colaboradores.json            → tarefas abertas, listas, pastas, config de horas e, no lugar do
//                                   AppContext e do motor de carga, `membrosDev`, `squadsDev`,
//                                   `projetosDev` e `cargaDev`
//   colaboradores-concluidas.json → `{ concluidas, recentes }` (a segunda leitura do hook)
// Os dois são buscados por URL, como dado de rede, para a tela carregar em duas partes como em
// produção. O useColaboradores lê window.__DEV_COLABORADORES, preenchido aqui.
import { useEffect, useState } from 'react'
import Colaboradores from './Colaboradores'

// Via glob para o build da Vercel (clone limpo, sem a pasta) não quebrar.
const urls = import.meta.glob('../dev/fixtures/colaboradores*.json', { eager: true, query: '?url', import: 'default' })
const urlBase = urls['../dev/fixtures/colaboradores.json'] || null
const urlConcluidas = urls['../dev/fixtures/colaboradores-concluidas.json'] || null
const json = (url) => fetch(url).then((r) => r.json())

export default function DevColaboradores() {
  const [pronto, setPronto] = useState(() => typeof window !== 'undefined' && !!window.__DEV_COLABORADORES)
  useEffect(() => {
    if (pronto || !urlBase) return
    json(urlBase).then((base) => {
      window.__DEV_COLABORADORES = { ...base, lerConcluidas: () => (urlConcluidas ? json(urlConcluidas) : Promise.resolve({ concluidas: [], recentes: [] })) }
      setPronto(true)
    })
  }, [pronto])
  if (!urlBase) return <p style={{ padding: 24 }}>Sem fixture: gere src/dev/fixtures/colaboradores.json.</p>
  if (!pronto) return null
  return <div className="min-h-screen flex"><Colaboradores /></div>
}

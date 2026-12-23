// As duas telas do Modo Apresentação que o portal mostra: "O que mudou nas campanhas" e
// "Tarefas e entregas". As telas são as mesmas do backoffice (ModoApresentacao/Telas.jsx);
// aqui só entram os dados que api/portal.js liberou para a chave.
import { useCallback } from 'react'
import { TelaOtimizacoes, TelaTarefas, usePeriodo } from '../ModoApresentacao/Telas'
import { portalAtividades } from '../../lib/portal'

export function PortalOtimizacoes({ data, dash, projectId, token }) {
  const buscarLog = useCallback((qs) => portalAtividades(projectId, token, qs), [projectId, token])
  return (
    <TelaOtimizacoes
      raw={dash?.raw} carregando={!!dash?.loading} contas={data?.contas || []}
      registradas={data?.registradas} buscarLog={buscarLog} semOutro
    />
  )
}

const ehDoCliente = (t) => !!t.doCliente
const respDe = (t) => t.resp
export function PortalTarefas({ data }) {
  const per = usePeriodo('7')
  return <TelaTarefas abertas={data?.abertas} concluidas={data?.concluidas} per={per} ehDoCliente={ehDoCliente} respDe={respDe} semOutro />
}

// /dev/agenda (só em DEV): as três formas das reuniões do Google Agenda (src/components/Agenda/Reunioes.jsx) com
// reuniões de exemplo em volta de agora, sem login: a faixa de Minhas tarefas, o bloco da daily e a linha do cartão.
import { useState } from 'react'
import { CartaoReunioes, FaixaReunioes, ResumoReunioes } from '../components/Agenda/Reunioes'
import { CARTAO, FUNDO } from '../components/Inicial/bento'

const em = (min) => new Date(Date.now() + min * 60e3).toISOString()
const base = { profile_id: 'dev', link_evento: 'https://calendar.google.com', sou_organizador: false, resposta: 'accepted', externo: false, privado: false, link_meet: null, local: null }

function exemplos() {
  return [
    { ...base, id: '1', inicio: em(-180), fim: em(-150), titulo: 'Daily do time', convidados: 6, link_meet: 'https://meet.google.com/aaa' },
    { ...base, id: '2', inicio: em(-20), fim: em(25), titulo: 'Kickoff Nomus: estrutura de campanhas', convidados: 3, externo: true, link_meet: 'https://meet.google.com/bbb' },
    { ...base, id: '3', inicio: em(60), fim: em(90), titulo: null, privado: true, link_evento: null, convidados: 0 },
    { ...base, id: '4', inicio: em(120), fim: em(180), titulo: 'Revisão de criativos com a Bio Cosméticos', convidados: 2, externo: true, resposta: 'tentative', link_meet: 'https://meet.google.com/ccc' },
    { ...base, id: '5', inicio: em(240), fim: em(255), titulo: 'Bloco: responder o Intake', convidados: 0 },
  ]
}

export default function DevAgenda() {
  const [{ reunioes, agora, sync }] = useState(() => ({ reunioes: exemplos(), agora: new Date(), sync: { lido_em: em(-4), ok: true } }))
  return (
    <div className={`min-h-screen flex-1 p-6 space-y-6 ${FUNDO.className}`} style={FUNDO.style}>
      <div className="ln vt rounded-xl overflow-hidden border border-ln-ink/10">
        <FaixaReunioes reunioes={reunioes} sync={sync} agora={agora} carregando={false} onAtualizar={() => {}} />
        <FaixaReunioes reunioes={[]} sync={sync} agora={agora} carregando={false} />
        <FaixaReunioes reunioes={[]} sync={{ ok: false, erro: 'Agenda 403: Not Authorized', lido_em: em(-2) }} agora={agora} carregando={false} />
      </div>
      <CartaoReunioes reunioes={reunioes} sync={sync} agora={agora} carregando={false} />
      <CartaoReunioes reunioes={[]} sync={undefined} agora={agora} carregando={false} />
      <div className={`${CARTAO} p-5 max-w-sm`}><ResumoReunioes reunioes={reunioes} agora={agora} /></div>
    </div>
  )
}

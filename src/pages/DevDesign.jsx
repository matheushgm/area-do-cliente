// Catálogo do design system (só em DEV): /dev/design
// Mostra lado a lado a base rl, a variante densa ln (Atividades, VertaTask) e o bento da Inicial,
// com a paleta Verta, nos dois temas. O fx (Fynix) e o vt sumiram: viraram a base e o ln nas ondas
// 2 e 3. Serve para aprovar o visual antes de qualquer tela mudar. As cores de cada estilo são lidas do CSS real (getComputedStyle no
// escopo), então a página acompanha o que estiver no src/index.css. Ver docs/design-system.md.
import { useEffect, useRef, useState } from 'react'
import { Inbox, Plus, Target, Trash2, Wallet } from 'lucide-react'
import { useTheme } from '../hooks/useTheme'
import EmptyState from '../components/UI/EmptyState'
import Field from '../components/UI/Field'
import Kpi from '../components/UI/Kpi'
import Pill from '../components/UI/Pill'
import Section from '../components/UI/Section'
import Tabs from '../components/UI/Tabs'

// Papel → variável de cada estilo. Mesma ordem em todos, para comparar linha a linha.
const PAPEIS = ['Fundo', 'Superfície', 'Cartão', 'Borda', 'Texto 1', 'Texto 2', 'Texto 3', 'Marca', 'Sucesso', 'Alerta', 'Erro']
// A proposta tem um papel a mais: a marca de preenchimento (botão), separada no escuro por contraste.
const RL = ['--rl-bg', '--rl-surface', '--rl-card', '--rl-border', '--rl-text', '--rl-subtle', '--rl-muted', '--rl-purple', '--rl-green', '--rl-gold', '--rl-red']
const LN = ['--ln-bg', '--ln-panel', '--ln-card', '--ln-line', '--ln-t1', '--ln-t2', '--ln-t4', '--ln-brand', '--ln-green', '--ln-yellow', '--ln-red']

const ESTILOS = [
  { id: 'rl', nome: 'Base rl', onde: 'todo o app', classe: '', vars: RL, fonte: 'Sora + Manrope' },
  { id: 'ln', nome: 'Densa ln', onde: 'Atividades, VertaTask', classe: 'ln', vars: LN, fonte: 'mesma fonte, 13px' },
]
// Bento da Inicial: hex direto no JSX (src/pages/Inicial.jsx), sem tema. Claro = escuro.
// null = papel que o bento resolve com paleta crua do Tailwind (white/xx, gray-…), sem hex.
const BENTO = ['#020027', '#141416', '#FFFFFF', null, null, null, null, '#2A25F0', '#1F8A5B', '#F6C344', '#DC3F45']

// Paleta Verta (docs/design-system.md, "Paleta"), a mesma do :root / .dark. Fica escrita aqui
// para a coluna de referência; se o CSS mudar, as outras colunas mostram a diferença.
const ALVO = {
  claro: ['#F8F9FC', '#F2F4FA', '#FFFFFF', '#E4E7F0', '#0B0B14', '#3D4254', '#646A7C', '#2A25F0', '#1B7A50', '#8A6310', '#B83F36'],
  escuro: ['#0D1117', '#141A23', '#1A212C', '#2A3340', '#E6EAF2', '#AEB8CC', '#848EA1', '#6C82FF', '#3CC27A', '#F0A641', '#F2585F'],
  preenchimento: { claro: '#2A25F0', escuro: '#4362FE' },
}

// As mesmas classes do JSX, para a amostra acompanhar o tailwind.config.js.
const ESCALA = [
  { classe: 'text-3xs', px: 9, uso: 'só iniciais e números dentro de um círculo pequeno' },
  { classe: 'text-2xs', px: 11, uso: 'rótulo, selo, legenda' },
  { classe: 'text-xs', px: 12, uso: 'texto auxiliar' },
  { classe: 'text-13', px: 13, uso: 'tabela e lista densa' },
  { classe: 'text-sm', px: 14, uso: 'corpo' },
  { classe: 'text-base', px: 16, uso: 'título de cartão' },
  { classe: 'text-xl font-semibold', px: 20, uso: 'título de seção' },
  { classe: 'text-2xl font-semibold', px: 24, uso: 'título de página' },
]

function rgbDe(el, v) {
  const s = getComputedStyle(el).getPropertyValue(v).trim()
  return s ? `rgb(${s.split(/\s+/).join(',')})` : 'transparent'
}

// Altura fixa (h-16 + mb-2 = 72px): a coluna de papéis desce o mesmo tanto.
function Cabecalho({ nome, sub }) {
  return (
    <div className="h-16 mb-2 overflow-hidden">
      <p className="text-sm font-semibold">{nome}</p>
      <p className="text-2xs opacity-60 leading-snug">{sub}</p>
    </div>
  )
}

function Amostra({ cor, rotulo }) {
  if (!cor) return <div className="h-7 flex items-center text-2xs opacity-50">— paleta crua</div>
  return (
    <div className="flex items-center gap-2 h-7">
      <span className="w-6 h-6 rounded-md shrink-0" style={{ background: cor, boxShadow: 'inset 0 0 0 1px rgba(127,127,127,.35)' }} />
      <span className="text-2xs font-mono opacity-70 truncate">{rotulo}</span>
    </div>
  )
}

// Lê as variáveis do próprio escopo. No quadro seguinte: o useTheme troca o `.dark` do <html>
// num efeito do pai, que roda depois do efeito do filho.
function ColunaEstilo({ estilo, tema }) {
  const ref = useRef(null)
  const [cores, setCores] = useState([])
  useEffect(() => {
    const id = requestAnimationFrame(() => { if (ref.current) setCores(estilo.vars.map((v) => rgbDe(ref.current, v))) })
    return () => cancelAnimationFrame(id)
  }, [estilo, tema])
  return (
    <div ref={ref} className={`${estilo.classe} rounded-xl p-3 border border-black/10 dark:border-white/10`}>
      <Cabecalho nome={estilo.nome} sub={`${estilo.onde} · ${estilo.fonte}`} />
      {cores.map((c, i) => <Amostra key={i} cor={c} rotulo={estilo.vars[i]} />)}
    </div>
  )
}

function ColunaFixa({ nome, onde, cores }) {
  return (
    <div className="rounded-xl p-3 border border-black/10 dark:border-white/10">
      <Cabecalho nome={nome} sub={onde} />
      {cores.map((c, i) => <Amostra key={i} cor={c} rotulo={c} />)}
    </div>
  )
}

// Os controles como cada estilo desenha hoje, com as classes reais.
function Controles({ estilo }) {
  if (estilo.id === 'ln') {
    return (
      <div className={`${estilo.classe} rounded-xl p-4 space-y-3 bg-ln-bg`}>
        <p className="text-sm font-semibold text-ln-t1">{estilo.nome}</p>
        <div className="flex flex-wrap gap-2">
          <button className="ln-primary">Primário</button>
          <button className="ln-pill">Pílula</button>
          <button className="ln-tab ln-tab-active">Aba ativa</button>
          <button className="ln-tab">Aba</button>
        </div>
        <label className="ln-label">Rótulo</label>
        <input className="ln-input" placeholder="Campo de texto" />
        <div className="ln-card p-3 text-ln-t2">Cartão: texto secundário com <b className="text-ln-t1">destaque</b>.</div>
      </div>
    )
  }
  return (
    <div className={`${estilo.classe} rounded-xl p-4 space-y-3 bg-rl-bg`}>
      <p className="text-sm font-semibold text-rl-text">{estilo.nome}</p>
      <div className="flex flex-wrap items-center gap-2">
        <button className="btn-primary">Primário</button>
        <button className="btn-secondary">Secundário</button>
        <button className="btn-ghost">Fantasma</button>
        <span className="tag-chip">Selo</span>
      </div>
      <label className="label-field">Rótulo</label>
      <input className="input-field" placeholder="Campo de texto" />
      <div className="glass-card p-4 text-rl-subtle">Cartão: texto secundário com <b className="text-rl-text">destaque</b>.</div>
    </div>
  )
}

function Secao({ titulo, texto, children }) {
  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-xl font-semibold">{titulo}</h2>
        {texto && <p className="text-sm opacity-70 max-w-3xl">{texto}</p>}
      </div>
      {children}
    </section>
  )
}

const BOTOES = [['btn-primary', 'a ação da tela'], ['btn-secondary', 'as outras'], ['btn-ghost', 'cancelar, fechar'], ['btn-soft', 'IA, atalho'], ['btn-danger', 'apagar, recusar']]

function Pecas() {
  const [aba, setAba] = useState('a')
  const opcoes = [{ id: 'a', label: 'Pendentes', n: 12 }, { id: 'b', label: 'Aprovados', n: 48 }, { id: 'c', label: 'Histórico' }]
  return (
    <>
      <Secao titulo="Botões" texto="Classes do index.css (valem em <button>, <a> e <label>). Três tamanhos: btn-sm 30px, normal 38px, btn-lg 46px (a altura do campo). Classe extra só de layout: w-full, flex-1, shrink-0, mt-2.">
        <div className="glass-card p-4 space-y-3">
          {BOTOES.map(([classe, uso]) => (
            <div key={classe} className="flex flex-wrap items-center gap-3">
              <button className={`${classe} btn-sm`}><Plus className="w-3.5 h-3.5" /> Pequeno</button>
              <button className={classe}><Plus className="w-4 h-4" /> Normal</button>
              <button className={`${classe} btn-lg`}>Grande</button>
              <button className={classe} disabled>Desabilitado</button>
              <span className="text-xs text-rl-muted"><code>{classe}</code> · {uso}</span>
            </div>
          ))}
        </div>
      </Secao>

      <Secao titulo="Kpi" texto="UI/Kpi: um número com rótulo. cartao (solto na página), interno (dentro de cartão), denso (VertaTask, Atividades). Com onClick vira botão.">
        <div className="grid gap-3 sm:grid-cols-3">
          <Kpi icon={Wallet} label="Investimento" valor="R$ 12.480" extra="+8%" sub="Meta R$ 9.100 · Google R$ 3.380" />
          <Kpi tipo="interno" label="Conversões" valor="342">Meta do mês: 400</Kpi>
          <Kpi tipo="denso" icon={Target} label="Em atraso" valor="7" cor="text-rl-red" sub="3 de ontem" onClick={() => {}} ativo />
        </div>
      </Secao>

      <Secao titulo="Tabs" texto="UI/Tabs: grupo em que uma opção fica ativa (abas, modo, filtro rápido).">
        <div className="flex flex-wrap items-center gap-4">
          <Tabs label="Exemplo" valor={aba} onChange={setAba} opcoes={opcoes} />
          <Tabs label="Exemplo pequeno" pequeno valor={aba} onChange={setAba} opcoes={opcoes} />
        </div>
      </Secao>

      <Secao titulo="Pill" texto="UI/Pill: selo de status.">
        <div className="flex flex-wrap gap-2">
          {['muted', 'purple', 'green', 'gold', 'red', 'cyan'].map((c) => <Pill key={c} cor={c}>{c}</Pill>)}
        </div>
      </Secao>

      <Secao titulo="Field, Section e EmptyState" texto="Campo com rótulo em cima e dica embaixo; cartão com título; lista vazia.">
        <div className="grid gap-4 md:grid-cols-2">
          <Section title="Dados da campanha" subtitle="Section" right={<button className="btn-danger btn-sm"><Trash2 className="w-3.5 h-3.5" /> Apagar</button>}>
            <Field envolve required label="Nome" hint="Aparece no relatório do cliente.">
              <input className="input-field" placeholder="Campo de texto" />
            </Field>
          </Section>
          <EmptyState caixa icon={<Inbox className="w-8 h-8" />} title="Nenhum anúncio ainda" subtitle="Cadastre o primeiro para enviar ao cliente." action={<button className="btn-primary"><Plus className="w-4 h-4" /> Novo anúncio</button>} />
        </div>
      </Secao>
    </>
  )
}

export default function DevDesign() {
  const { theme, toggleTheme } = useTheme()
  const escuro = theme === 'dark'
  return (
    <div className="min-h-screen bg-rl-bg text-rl-text p-6 lg:p-10 space-y-12">
      <header className="flex items-start justify-between gap-4">
        <div>
          <p className="text-2xs uppercase tracking-widest opacity-60">/dev/design</p>
          <h1 className="text-2xl font-bold">Design system: estilos × paleta Verta</h1>
          <p className="text-sm opacity-70 max-w-3xl">
            Cada coluna lê as cores do CSS real do estilo; a última é a paleta Verta, aplicada em 14/12/2026.
            Colunas iguais à última = estilo já unificado. Detalhes em <code>docs/design-system.md</code>.
          </p>
        </div>
        <button className="btn-secondary shrink-0" onClick={toggleTheme}>{escuro ? 'Ver no claro' : 'Ver no escuro'}</button>
      </header>

      <Secao titulo="Paletas, papel a papel" texto="Mesma linha = mesmo papel. O bento da Inicial ainda usa hex próprio e ignora o tema.">
        <div className="grid gap-3 grid-cols-[110px_repeat(4,minmax(150px,1fr))] overflow-x-auto">
          <div className="pt-[85px]">
            {PAPEIS.map((p) => <div key={p} className="h-7 flex items-center text-xs font-medium">{p}</div>)}
          </div>
          {ESTILOS.map((e) => <ColunaEstilo key={e.id} estilo={e} tema={theme} />)}
          <ColunaFixa nome="Bento (hex)" onde="Inicial, Colaboradores · sem tema" cores={BENTO} />
          <div className="rounded-xl p-3 ring-2 ring-rl-purple">
            <Cabecalho nome="Paleta Verta" sub={`${escuro ? 'escuro único' : 'claro'} · aplicada`} />
            {(escuro ? ALVO.escuro : ALVO.claro).map((c, i) => <Amostra key={i} cor={c} rotulo={c} />)}
            <p className="text-2xs opacity-60 mt-2 mb-1">Marca em botão</p>
            <button className="h-8 px-3.5 rounded-lg text-white text-sm font-semibold" style={{ background: escuro ? ALVO.preenchimento.escuro : ALVO.preenchimento.claro }}>
              Primário
            </button>
          </div>
        </div>
      </Secao>

      <Secao titulo="Controles de cada estilo" texto="Os mesmos controles com as classes de cada estilo. Cor, fonte e raio dos controles são iguais; muda a densidade (altura e tamanho do texto).">
        <div className="grid gap-4 md:grid-cols-2">
          {ESTILOS.map((e) => <Controles key={e.id} estilo={e} />)}
        </div>
      </Secao>

      <Pecas />

      <Secao titulo="Fontes" texto="Sora em h1–h3 e nos números grandes (text-xl ou maior, em negrito); Manrope em todo o resto.">
        <div className="grid gap-3 md:grid-cols-2">
          {['font-display', 'font-sans'].map((f) => (
            <div key={f} className={`glass-card p-4 ${f}`}>
              <p className="text-2xs opacity-60">{f}</p>
              <p className="text-lg font-semibold">Resultados do mês</p>
              <p className="text-sm tabular-nums">Investimento R$ 12.480 · 342 conversões · CPL R$ 36,49</p>
            </div>
          ))}
        </div>
      </Secao>

      <Secao titulo="Tamanhos de texto" texto="Nada de text-[Npx] no JSX: use uma destas classes.">
        <div className="glass-card p-4 space-y-1">
          {ESCALA.map((e) => (
            <p key={e.classe} className={e.classe}>
              <span className="font-mono font-normal text-2xs opacity-60 mr-2">{e.classe.split(' ')[0]} · {e.px}px</span>{e.uso}
            </p>
          ))}
        </div>
      </Secao>

      <Secao titulo="Raios" texto="8 controle, 12 cartão denso e bloco interno, 16 cartão e painel, cheio para pílula e avatar.">
        <div className="flex flex-wrap gap-4">
          {['rounded-lg', 'rounded-xl', 'rounded-2xl', 'rounded-full'].map((r) => (
            <div key={r} className={`w-28 h-16 bg-rl-card border border-rl-border flex items-center justify-center text-xs ${r}`}>{r}</div>
          ))}
        </div>
      </Secao>

      <Secao titulo="Sombras" texto="shadow-card no cartão; shadow-xl em menu, popover, modal e painel (lg e 2xl dão o mesmo valor). Botão não tem brilho.">
        <div className="flex flex-wrap gap-8">
          {['shadow-card', 'shadow-xl'].map((r) => (
            <div key={r} className={`w-40 h-20 rounded-2xl bg-rl-card border border-rl-border flex items-center justify-center text-xs ${r}`}>{r}</div>
          ))}
        </div>
      </Secao>
    </div>
  )
}

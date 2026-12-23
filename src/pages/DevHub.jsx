// Preview sem login da página do cliente (só em DEV): /dev/hub (?secao=kickoff abre um módulo)
// Injeta um projeto fictício, a timeline e o dash (fixture real de uma conta)
// e renderiza o ClientProfile com um AppContext falso.
import { useMemo, useState } from 'react'
import { AppContext } from '../context/AppContext'
import ClientProfile from './ClientProfile'
// Fixture gitignored (dados reais de uma conta): import opcional, pra não quebrar o
// build da Vercel (clone limpo, sem o arquivo). Sem ela a aba Resultados/Sugestões fica vazia.
const fixtures = import.meta.glob('../dev/fixtures/hub_meta.json', { eager: true, import: 'default' })
const hubMeta = fixtures['../dev/fixtures/hub_meta.json'] || []

const PROJECT_ID = '00000000-0000-4000-8000-000000000001'
const SQUAD_ID = '00000000-0000-4000-8000-0000000000aa'
const P1 = '00000000-0000-4000-8000-0000000000b1'
const P2 = '00000000-0000-4000-8000-0000000000b2'

// Produto / Serviço e Personas: pronto, falta gerar e incompleto (formatos reais do briefing e do perfil)
const respostasProduto = Object.fromEntries(Array.from({ length: 17 }, (_, i) => [`q${i + 1}`, `Resposta fictícia da pergunta ${i + 1}: o casal acorda com dor nas costas e troca de lado a noite toda.`]))
const respostasPersona = {
  sonhos: ['Acordar descansado', 'Montar o quarto dos dois'], resultado: ['Dor nas costas sumiu em um mês'], tempo: ['30 noites'],
  sinais: ['Afunda no meio', 'Acorda cansado'], medos: ['Gastar e continuar com dor'], objecoes: ['Está caro', 'Quero deitar antes', 'Vou esperar a promoção'],
  erros: ['Comprar pelo preço'], acoes: ['Medir a cama'], habitos: ['Pesquisa no celular à noite'],
}
const briefingDev = ['O Produto / Serviço', 'Para Quem é Este Produto', 'Transformação: Antes e Depois', 'Objeções e Como Quebrá-las', 'Garantias e Segurança']
  .map((x, i) => `## ${['📦', '🎯', '✨', '🚧', '🛡️'][i]} ${x}\n\nTexto fictício do briefing, com **destaque** e detalhes para quem cria anúncio e página. O colchão de mola ensacada separa o movimento de cada lado da cama.\n\n- Primeiro ponto\n- Segundo ponto`).join('\n\n---\n\n')
const perfilDev = `PERFIL GERAL
- Nome: Bruna e Caio
- Idade: 28 a 34 anos
- Rotina: Trabalham o dia todo e só conversam sobre a casa à noite.

---

PRINCIPAIS DORES
- Dor: Acordam com dor nas costas
  - Por que isso trava ela: Começa o dia irritada e adia o que planejou
- Dor: Um acorda quando o outro se mexe
  - Por que isso trava ela: O casal passa a dormir separado

---

FRASES QUE ELA DIZ (crenças e senso comum)
- "Colchão é tudo igual"
- "Depois do décimo terceiro a gente vê"

---

O QUE ELA JÁ TENTOU (E NÃO FUNCIONOU)
- Pillow top barato → Por que falhou: afundou em seis meses
- Virar o colchão → Por que falhou: o meio continuou fundo

---

INSIGHT ESTRATÉGICO
Quem decide é o casal, à noite, no celular. O anúncio precisa falar da noite de sono dos dois, e não da mola.`

const project = {
  id: PROJECT_ID,
  companyName: 'Boa Noite Colchões e Estofados',
  businessType: 'b2c',
  segmento: 'Varejo de móveis e colchões',
  responsibleName: 'Leandro Martins',
  responsibleRole: 'CEO',
  contractDate: '2026-07-28',
  contractModel: 'assessoria',
  contractPaymentType: 'mensal',
  contractValue: 3002,
  createdAt: '2026-07-28T12:00:00Z',
  momento: 'aceleracao',
  riskLevel: 'em_risco',
  squad: SQUAD_ID,
  clickupFolderId: '90090000001',
  clickupListUrl: 'https://app.clickup.com/9009170774/v/f/90090000001',
  dashboardUrl: 'https://app.revenuelab.com.br/dashboard-teste',
  links: { website: 'https://www.boanoitecolchoes.com.br', instagram: 'https://instagram.com/boanoitecolchoes', googleDrive: 'https://drive.google.com/drive/folders/x', outros: [] },
  observacoes: [
    'ORÇAMENTOS E METAS POR UNIDADE (alinhado em 16/07/2026)',
    '',
    'Cliente PRÉ-PAGO. Verba entra por boleto. O valor abaixo é o orçamento MENSAL de cada conta.',
    '',
    'Unidade | Meta Ads | Google Ads | CPL alvo',
    '- Loja Centro: R$ 1.200 | R$ 600 | até R$ 10',
    '- Loja Norte: R$ 3.000 | R$ 800 | até R$ 10',
    '- Loja Sul: R$ 1.200 | R$ 500 | até R$ 10',
    '- Outlet: R$ 1.500 | R$ 600 | até R$ 10',
    '',
    'Regra de saldo: toda conta abaixo de R$ 200 gera boleto automático no valor do orçamento mensal.',
    'Prazo para gerar boleto: 1 dia útil. SLA de resposta no grupo: 4 horas.',
    'Feirão de colchões toda última semana do mês.',
  ].join('\n'),
  kickoff: { completedAt: '2026-08-02' },
  personas: [
    { id: 'pe1', name: 'Casal jovem', nome: 'Casal jovem', answers: respostasPersona, generatedProfile: perfilDev },
    { id: 'pe2', name: 'Dona de pousada', answers: { ...respostasPersona, habitos: [] }, generatedProfile: null },
    { id: 'pe3', name: 'Persona 3', answers: {}, generatedProfile: null },
  ],
  produtos: [
    { id: 'pr1', nome: 'Colchão mola ensacada', tipo: 'produto', answers: respostasProduto, summary: briefingDev },
    { id: 'pr2', nome: 'Entrega e montagem', tipo: 'servico', answers: { ...respostasProduto, q16: '', q17: '' } },
    { id: 'pr3', nome: 'Travesseiro', tipo: 'produto', answers: { q1: 'Dor no pescoço', q4: 'Altura regulável' } },
  ],
  landingPages: [{ id: 'lp1', name: 'Feirão', productId: 'pr1', personaId: 'pe1' }],
  ofertas: [
    { id: 'of1', nome: 'Feirão', principal: true },
    { id: 'of2', nome: 'Troca do colchão velho', resultadoSonho: 'Dormir sem dor nas costas' },
  ],
  ofertaData: { id: 'of1', nome: 'Feirão', principal: true },
  services: ['Gestão de Meta Ads', 'Gestão de Google Ads', 'Criação de Roteiros de Criativos', 'Criação de Landing Page'],
  servicesData: { criacao_roteiros: { imagemQty: '6', videoQty: '4' }, landing_page: { qty: '2' } },
  clientSince: '2026-03-02',
  roiCalc: { mediaOrcamento: 4500, custoMarketing: 3002, ticketMedio: 1800, qtdCompras: 1, margemBruta: 35, roiDesejado: 50, taxaLead2MQL: 40, taxaMQL2SQL: 50, taxaSQL2Venda: 20 },
  roiResult: { ok: true },
  campaignPlan: { totalBudget: 4500, orcamentoTotal: 4500, accounts: [{ name: 'Conta Principal', orcamentoTotal: 4500, valorJaUsado: 0, channels: [{ name: 'Meta Ads', percentage: 70 }, { name: 'Google Ads', percentage: 30 }] }], channels: [{ name: 'Meta Ads' }, { name: 'Google Ads' }] },
  copyAprovacoes: { levas: [{ id: 'dev-l1', token: 'dev-leva-1', nome: 'Roteiros de dezembro', revisaoInterna: true, itens: [{ id: 'dev-i9', adId: 9, titulo: '07.12_VID_ROT06_VisitaALoja' }] }] },
  // Um anúncio em cada etapa da Central (src/lib/etapasCentral.js), em semanas diferentes.
  debriefing: { ads: [
    { id: 1, nome: 'AD001', status: 'finalizado', createdAt: '2026-10-06', url: 'https://drive.google.com/file/d/ad001', startedAt: '2026-10-08', finishedAt: '2026-10-30' },
    { id: 2, nome: 'AD002', status: 'em_andamento', createdAt: '2026-10-20', url: 'https://drive.google.com/file/d/ad002', pasta: 'Feirão', startedAt: '2026-12-02' },
    { id: 3, nome: 'AD003', status: 'para_subir', createdAt: '2026-10-21', url: 'https://drive.google.com/file/d/ad003', pasta: 'Feirão', aprovacao: { status: 'aprovado', decididoEm: '2026-12-12T15:00:00Z' } },
    { id: 4, nome: 'AD004', status: 'para_subir', createdAt: '2026-11-02', url: 'https://drive.google.com/file/d/ad004' },
    { id: 5, nome: '14.12_VID_ROT01_FeiraoDeSabado', tipo: 'video', status: 'rascunho', createdAt: '2026-12-14', copy: '# ROT01 | Topo | Gancho: Pergunta\n**Quem:** quem dorme mal\n\n**GANCHO:** Seu colchão tem mais de 8 anos? Então você dorme mal e nem sabe.\n\n**MENSAGEM:** No feirão de sábado, troca com até 40% de desconto.' },
    { id: 6, nome: '14.12_VID_ROT02_TrocaDoColchao', tipo: 'video', status: 'rascunho', createdAt: '2026-12-14', copy: '**Etapa:** Fundo | **Gancho:** Oferta\n\n**GANCHO (0 a 3s):** Traz o velho, leva o novo com até 40% de desconto.' },
    { id: 7, nome: '14.12_VID_ROT03_DorNasCostas', tipo: 'video', status: 'rascunho', createdAt: '2026-12-15', copy: '## ROT03 · Meio · Gancho: Dor\n\n**GANCHO (0 a 5s)**\nSe você acorda com dor na lombar, o problema pode não ser a coluna.' },
    { id: 8, nome: '07.12_VID_ROT05_CasalNaPromocao', tipo: 'video', status: 'rascunho', createdAt: '2026-12-07', copy: '# ROT05 | Meio | Gancho: Humor\n\n**GANCHO:** Casal que divide colchão ruim divide também o mau humor.', copyAprovacao: { status: 'revisao', token: 'dev-leva-1', enviadoEm: '2026-12-15T12:00:00Z' } },
    { id: 9, nome: '07.12_VID_ROT06_VisitaALoja', tipo: 'video', status: 'rascunho', createdAt: '2026-12-07', copy: '# ROT06 | Fundo\n\n**GANCHO:** Deita, testa e só leva se gostar.', copyAprovacao: { status: 'pendente', etapa: 'interna', token: 'dev-leva-1', levaId: 'dev-l1', levaNome: 'Roteiros de dezembro', enviadoEm: '2026-12-15T12:00:00Z', revisao: { decididoEm: '2026-12-16T09:00:00Z', por: { nome: 'Ana Souza' } } } },
    { id: 10, nome: '30.11_VID_ROT07_EntregaRapida', tipo: 'video', status: 'rascunho', createdAt: '2026-11-30', copy: '# ROT07 | Fundo\n\n**GANCHO:** Comprou hoje, dorme nele amanhã.', copyAprovacao: { status: 'reprovado', token: 'dev-leva-0', decididoEm: '2026-12-10T12:00:00Z', motivo: 'Não fazemos entrega no mesmo dia fora de Goiânia.' } },
    { id: 11, nome: '30.11_VID_ROT08_Garantia', tipo: 'video', status: 'aprovado_edicao', createdAt: '2026-11-30', copy: '# ROT08 | Remarketing | Gancho: Prova\n**Mensagem:** Prova · **Gancho:** Garantia\n**Quem:** quem já visitou a loja\n\n**GANCHO (0 a 3s)**\nDez anos de garantia, por escrito.\n\n**MENSAGEM (3 a 25s):** Se a mola ceder, a gente troca. Está no contrato que você leva pra casa.\n\n**CTA:** Chama no WhatsApp e pede o seu.', copyAprovacao: { status: 'aprovado', editado: true, copyOriginal: '**GANCHO:** Dez anos de garantia.', etapa: 'interna', token: 'dev-leva-0', enviadoEm: '2026-12-05T12:00:00Z', decididoEm: '2026-12-09T12:00:00Z', revisao: { decididoEm: '2026-12-06T12:00:00Z', por: { nome: 'Ana Souza' } } } },
    { id: 12, nome: '23.11_IMG_ROT02_PoltronaReclinavel', tipo: 'imagem', status: 'aprovado_edicao', createdAt: '2026-11-23', url: 'https://drive.google.com/file/d/ad012', copy: 'Poltrona reclinável com 30% off só esta semana.' },
    { id: 13, nome: '16.11_IMG_ROT01_Travesseiro', tipo: 'imagem', status: 'para_subir', createdAt: '2026-11-16', url: 'https://drive.google.com/file/d/ad013', aprovacao: { status: 'pendente', enviadoEm: '2026-12-11T12:00:00Z' } },
  ] },
  lpCentral: { lps: [{ id: 1, nome: 'LP Feirão', status: 'no_ar', funilId: 'vsl', url: 'https://lp.exemplo.com/feirao' }, { id: 2, nome: 'LP Poltrona', status: 'em_producao', url: 'https://lp.exemplo.com/poltrona', createdAt: '2026-12-10' }, { id: 3, nome: 'LP Dia das Mães', status: 'em_producao', url: 'https://lp.exemplo.com/maes', createdAt: '2026-12-01', aprovacao: { status: 'reprovado', decididoEm: '2026-12-12T12:00:00Z', motivo: 'Trocar a foto do topo', sugestao: 'Usar a foto da loja' } }] },
  attachments: [{ id: 1, name: 'Contrato assinado.pdf' }, { id: 2, name: 'Logo.png' }],
  npsMarcos: [{ nome: '30 dias', respostas: [{ score: 9 }, { score: 8 }] }],
}

const squads = [{ id: SQUAD_ID, name: 'Caça ROI', emoji: '🏹', members: [{ profile_id: P1, role: 'Account Manager' }, { profile_id: P2, role: 'Gestor de Tráfego' }], department_assignments: { 'Gestor de tráfego': P2, 'Account Manager': P1 } }]
const teamMembers = [
  { id: P1, name: 'Matheus Martins', avatar: 'MM', clickup_user_id: 1, clickupUserId: 1 },
  { id: P2, name: 'Bárbara Luiza', avatar: 'BL', clickup_user_id: 2, clickupUserId: 2 },
  { id: '00000000-0000-4000-8000-0000000000c1', name: 'Cliente', avatar: 'CL', clickup_user_id: 84048101, clickupUserId: 84048101 }, // recebe os passos do cliente
]
const user = { id: P1, name: 'Matheus Martins', email: 'matheus@revenuelab.com.br', role: 'admin' }

const hub = {
  otimizacoes: [
    { id: 'o1', project_id: PROJECT_ID, tipo: 'otimizacao', data: '2026-09-27', canal: 'meta', campanha: 'Concept-fundo-abo-whattsapp-tel6947', acao: 'Desliguei o AD "ad 01 - 06/06" e subi 3 criativos novos de mola ensacada', motivo: 'R$ 36 gastos em 7 dias sem conversão; CTR de link em 0%.', metricas_antes: { gasto: 36.49, conv: 0, ctr: 0 }, resultado: null, origem: 'sugestao', autor_nome: 'Bárbara Luiza', created_at: '2026-09-27T14:10:00Z' },
    { id: 'o2', project_id: PROJECT_ID, tipo: 'anotacao', data: '2026-09-25', acao: 'Cliente pediu pra segurar a verba do topo até o feirão', motivo: 'Vai concentrar tudo no WhatsApp na última semana do mês.', autor_nome: 'Matheus Martins', created_at: '2026-09-25T10:00:00Z' },
    { id: 'o3', project_id: PROJECT_ID, tipo: 'otimizacao', data: '2026-09-20', canal: 'meta', campanha: 'Boa_colchoes_Whatsapp_abo_lojas_tel1926', acao: 'Aumentei o orçamento do conjunto [colchões] de R$ 100 para R$ 120/dia', motivo: 'CPL de R$ 12 estável há 4 dias, bem abaixo da meta de R$ 40.', metricas_antes: { cpl: 12.09, conv: 70 }, resultado: 'CPL se manteve em R$ 14 com +18% de conversas', origem: 'manual', autor_nome: 'Bárbara Luiza', created_at: '2026-09-20T16:30:00Z' },
  ],
  sugestoesStatus: [
    { id: 's1', project_id: PROJECT_ID, chave: 'meta:ad_sem_conv:ad 01 - 06/06', status: 'aceita', titulo: 'Desligar o anúncio "ad 01 - 06/06" (R$ 36,49 sem conversão)', clickup_task_url: 'https://app.clickup.com/t/abc123', created_at: '2026-09-27T14:00:00Z' },
  ],
  planejadas: [
    { id: 'p1', project_id: PROJECT_ID, titulo: 'Desligar o anúncio "ad 01 - 06/06" (R$ 36,49 sem conversão)', descricao: 'Gerado a partir da sugestão do playbook.', tipo_tarefa: 'Otimização', responsavel_profile_id: P2, horas_estimadas: 0.5, data_escolhida: '2026-09-28', clickup_task_url: 'https://app.clickup.com/t/abc123', status: 'criada', created_at: '2026-09-27T14:00:00Z' },
  ],
  tarefas: [
    { id: 't1', titulo: 'Relatório semanal de tráfego', status: 'em andamento', status_tipo: 'custom', prioridade: 'normal', responsaveis: [P2], responsaveis_extra: [], data_vencimento: '2026-09-30T12:00:00Z', clickup_url: 'https://app.clickup.com/t/t1', created_at: '2026-09-26T09:00:00Z', lista: { nome: 'Geral' } },
    { id: 't2', titulo: 'Criar 3 artes do feirão de setembro', status: 'concluído', status_tipo: 'closed', prioridade: 'high', responsaveis: [], responsaveis_extra: [{ nome: 'Designer' }], data_vencimento: '2026-09-22T12:00:00Z', data_conclusao: '2026-09-22T18:00:00Z', clickup_url: 'https://app.clickup.com/t/t2', created_at: '2026-09-18T09:00:00Z', lista: { nome: 'Geral' } },
  ],
  atas: [
    { id: 'a1', title: 'Alinhamento mensal de setembro', meeting_date: '2026-09-15', next_actions: ['Subir LP do feirão até 25/09', 'Enviar relatório de agosto'], created_at: '2026-09-15T20:00:00Z' },
  ],
}

const dash = {
  raw: { meta: hubMeta, google: [] },
  accounts: { 'Boa Noite Colchões e Estofados': { projectId: PROJECT_ID, cplTarget: { value: 40, acName: 'Boa Noite Colchões e Estofados' } } },
  accountChannels: { 'Boa Noite Colchões e Estofados': ['meta'] },
  metaStatus: new Map(), loading: false, error: null, reload: () => {},
}

// Pasta do VertaTask do cliente (Cliente › Links › Softwares conectados), mesma pasta do ClickUp do projeto.
const pasta = { id: '00000000-0000-4000-8000-0000000000f1', nome: 'Boa Noite Colchões', clickup_folder_id: '90090000001' }

// Central de LPs: entradas de tráfego fictícias (formato de src/lib/lpsTrafego.js), com datas relativas a hoje.
const diaDev = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return d.toISOString().slice(0, 10) }
const lpsTrafego = [
  { canal: 'meta', url: 'https://lp.exemplo.com/feirao?utm_source=meta', dia: diaDev(1), gasto: 1840, cliques: 920, visitas: 790, conv: 61, adId: '1' },
  { canal: 'meta', url: 'https://lp.exemplo.com/feirao', dia: diaDev(3), gasto: 960, cliques: 410, visitas: 350, conv: 22, adId: '2' },
  { canal: 'google', url: 'https://www.lp.exemplo.com/feirao/', dia: diaDev(2), gasto: 730, cliques: 190, conv: 17 },
  { canal: 'google', url: 'https://exemplo.com/colchoes/casal', dia: diaDev(1), gasto: 412, cliques: 133, conv: 4 },
  { canal: 'meta', url: 'https://lp.exemplo.com/travesseiro', dia: diaDev(2), gasto: 280, cliques: 150, visitas: 120, conv: 2, adId: '3' },
  { canal: 'google', url: 'https://exemplo.com/', dia: diaDev(40), gasto: 510, cliques: 240, conv: 9 },
  { canal: 'meta', url: 'https://lp.exemplo.com/black-friday', dia: diaDev(22), gasto: 3200, cliques: 1500, visitas: 1310, conv: 140, adId: '4' },
]

if (typeof window !== 'undefined') window.__DEV_HUB = { hub, dash, pasta, lpsTrafego }

export default function DevHub() {
  // O que a tela grava fica em memória (some no reload), pra testar fluxos como a
  // leva de aprovação da Central sem banco.
  const [proj, setProj] = useState(project)
  const [secao, setSecao] = useState(() => new URLSearchParams(window.location.search).get('secao') || 'hub')
  const value = useMemo(() => ({
    user, projects: [proj], squads, teamMembers,
    loadingProjects: false, loadingAuth: false, isSupabaseReady: true,
    updateProject: (id, patch) => {
      console.log('[dev] updateProject', id, patch)
      setProj((p) => ({ ...p, ...(typeof patch === 'function' ? patch(p) : patch) }))
    },
  }), [proj])
  return (
    <AppContext.Provider value={value}>
      <div className="min-h-screen bg-gradient-dark">
        {/* como o ProjectDetail: sem barra superior */}
        <span className="fixed top-2 right-3 z-50 text-xs text-rl-gold">preview local (fixture)</span>
        <div className="w-full min-w-0 px-4 sm:px-6 2xl:px-8 py-6">
          <ClientProfile project={proj} section={secao} onSectionChange={setSecao} onVoltar={() => console.log('[dev] voltar')} />
        </div>
      </div>
    </AppContext.Provider>
  )
}

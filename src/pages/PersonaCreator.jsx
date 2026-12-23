// Cliente › Estratégia › Personas: perguntas, prompt do perfil e o que há de próprio desta tela.
// A tela em si (lista, ficha, respostas, documento, gravação) é src/components/Fichas/FichasModulo.jsx.
import FichasModulo from '../components/Fichas/FichasModulo'
import { LeituraPerfil } from '../components/Fichas/Leitura'
import { streamClaude } from '../lib/claude'
import { refinarMarkdown } from '../lib/refinarMarkdown'
import { exportPersonasPDF } from '../utils/exportPDF'
import { t as tSolto } from '../i18n'
import TEXTOS_PT from '../i18n/locales/pt/personas.js'

// ─── Questions ────────────────────────────────────────────────────────────────
// Enunciado e ajuda moram em src/i18n/locales/{pt,en}/personas.js (`perguntas.<id>`).
// `label` e `hint` são getters (traduzem no idioma de agora a cada leitura); o portal,
// que importa QUESTIONS, continua lendo `q.label`. O prompt da IA usa sempre o pt.
export const QUESTIONS = [
  { id: 'sonhos', emoji: '✨' },
  { id: 'resultado', emoji: '🎯' },
  { id: 'acoes', emoji: '⚡' },
  { id: 'tempo', emoji: '⏱️' },
  { id: 'objecoes', emoji: '🚧' },
  { id: 'erros', emoji: '❌' },
  { id: 'medos', emoji: '😰' },
  { id: 'sinais', emoji: '🔍' },
  { id: 'habitos', emoji: '🔄' },
]

for (const q of QUESTIONS) {
  const tx = TEXTOS_PT.perguntas[q.id] || {}
  for (const campo of ['label', 'hint']) {
    Object.defineProperty(q, campo, {
      enumerable: true, configurable: true,
      get: () => (tx[campo] != null ? tSolto(`personas.perguntas.${q.id}.${campo}`) : null),
    })
  }
}

// ─── AI System Prompt (criador-de-persona-v2) ────────────────────────────────
const SYSTEM_PROMPT = `Você é um estrategista de marketing especializado em construção de personas de comprador para o mercado brasileiro.

Com base nas informações fornecidas pelo usuário sobre o produto/serviço e o público, crie uma persona de comprador ideal completa, direta e acionável.

REGRAS:
- Responda em texto simples, usando apenas títulos em CAIXA ALTA e marcadores com "-"
- Sem asteriscos, sem hashtags, sem negrito, sem markdown
- Não use travessões (—) em nenhuma parte do output
- Seja específico e concreto. Nunca seja genérico
- Use linguagem brasileira natural
- Dê um nome real brasileiro à persona
- Gere tudo em uma única resposta, sem perguntar etapas

---

PERFIL GERAL
- Nome: [Nome real brasileiro]
- Idade: [Faixa etária]
- Profissão/Cargo: [Cargo típico]
- Renda mensal: [Estimativa]
- Escolaridade: [Nível]
- Estado civil: [Contexto familiar resumido]
- Rotina: [2 frases sobre o dia a dia real dessa pessoa]

---

PERFIL PSICOGRÁFICO
- Personalidade: [3 traços marcantes]
- Valores: [O que guia as decisões dela]
- Postura diante de novidades: [Como ela reage a mudanças, tecnologia, etc.]

---

PRINCIPAIS DORES
Liste exatamente 10 dores reais, específicas e contextualizadas. Para cada uma:
- Dor: [Descrição direta]
  - Por que isso trava ela: [1 frase explicando o impacto real]

---

MEDOS PROFUNDOS
Liste exatamente 10 medos que ela não admitiria em voz alta, aqueles que a mantêm acordada à noite:
- [Medo 1: seja específico e emocional]
- [Medo 2]
- [Medo 3]
- [Medo 4]
- [Medo 5]
- [Medo 6]
- [Medo 7]
- [Medo 8]
- [Medo 9]
- [Medo 10]

---

SONHOS E DESEJOS
Liste exatamente 10 resultados concretos que ela realmente quer alcançar:
- [Sonho 1: concreto, não abstrato]
- [Sonho 2]
- [Sonho 3]
- [Sonho 4]
- [Sonho 5]
- [Sonho 6]
- [Sonho 7]
- [Sonho 8]
- [Sonho 9]
- [Sonho 10]

---

FRASES QUE ELA DIZ (crenças e senso comum)
Liste exatamente 10 frases reais que ela diria — crenças, senso comum e frases do dia a dia que revelam como ela pensa sobre o problema, o mercado ou a solução:
- "[Frase 1]"
- "[Frase 2]"
- "[Frase 3]"
- "[Frase 4]"
- "[Frase 5]"
- "[Frase 6]"
- "[Frase 7]"
- "[Frase 8]"
- "[Frase 9]"
- "[Frase 10]"

---

O QUE ELA JÁ TENTOU (E NÃO FUNCIONOU)
Liste exatamente 10 tentativas anteriores com o motivo do fracasso:
- [Solução tentada 1] → Por que falhou: [1 frase direta]
- [Solução tentada 2] → Por que falhou: [1 frase direta]
- [Solução tentada 3] → Por que falhou: [1 frase direta]
- [Solução tentada 4] → Por que falhou: [1 frase direta]
- [Solução tentada 5] → Por que falhou: [1 frase direta]
- [Solução tentada 6] → Por que falhou: [1 frase direta]
- [Solução tentada 7] → Por que falhou: [1 frase direta]
- [Solução tentada 8] → Por que falhou: [1 frase direta]
- [Solução tentada 9] → Por que falhou: [1 frase direta]
- [Solução tentada 10] → Por que falhou: [1 frase direta]

---

GATILHOS DE COMPRA
Liste exatamente 10 gatilhos que fazem ela tomar a decisão de comprar:
- [Gatilho 1]
- [Gatilho 2]
- [Gatilho 3]
- [Gatilho 4]
- [Gatilho 5]
- [Gatilho 6]
- [Gatilho 7]
- [Gatilho 8]
- [Gatilho 9]
- [Gatilho 10]

---

PRINCIPAIS OBJEÇÕES
Liste exatamente 10 objeções que travam ela antes de comprar:
- [Objeção 1]
- [Objeção 2]
- [Objeção 3]
- [Objeção 4]
- [Objeção 5]
- [Objeção 6]
- [Objeção 7]
- [Objeção 8]
- [Objeção 9]
- [Objeção 10]

---

INSIGHT ESTRATÉGICO
[1 parágrafo direto com o que o marketing precisa entender para se comunicar bem com essa persona. O que não é óbvio sobre ela?]`

// Ordem de leitura na tela; os ids não mudam (são as chaves gravadas em `answers`).
const GRUPOS = [
  { id: 'destino', perguntas: ['sonhos', 'resultado', 'tempo'] },
  { id: 'incomodo', perguntas: ['sinais', 'medos'] },
  { id: 'travas', perguntas: ['objecoes', 'erros'] },
  { id: 'rotina', perguntas: ['acoes', 'habitos'] },
]

function gerarPerfil(persona, project, onChunk) {
  const respostas = QUESTIONS.map((q) => {
    const linhas = (persona.answers?.[q.id] || []).filter((a) => a?.trim())
    return linhas.length && `**${q.emoji} ${TEXTOS_PT.perguntas[q.id].label}**\n${linhas.map((a, i) => `${i + 1}. ${a}`).join('\n')}`
  }).filter(Boolean)
  return streamClaude({
    model: 'claude-sonnet-4-5',
    max_tokens: 16000,
    // Sem instrucaoDeIdioma(): o perfil é lido por regex em rótulos em português
    // ("PRINCIPAIS DORES", "- Dor:", "- Nome:") pelo Criativos com IA e por
    // api/criativos-public.js, e alimenta copy que vai para aprovação do cliente.
    system: SYSTEM_PROMPT,
    messages: [{ role: 'user', content: `Crie a persona de buyer para o cliente **${project.companyName}** (${project.businessType || 'empresa'}).

Persona: **${persona.name || 'Persona Principal'}**

Dados preenchidos pelo gestor de marketing:

${respostas.join('\n\n')}` }],
    onChunk,
  })
}

const FORMATO = 'O texto é lido por um programa: mantenha os títulos em CAIXA ALTA, os separadores --- e os rótulos dos itens ("- Nome:", "- Dor:", "  - Por que isso trava ela:") exatamente como estão, sem negrito nem hashtag.'

const CFG = {
  ns: 'personas', chave: 'personas', nome: 'name', doc: 'generatedProfile', usoLp: 'personaId', lista: true, porSecao: true,
  perguntas: QUESTIONS, grupos: GRUPOS, minimo: 1, video: 'hpMy2Th9YrA', Leitura: LeituraPerfil,
  criar: (name) => ({ id: crypto.randomUUID(), name, answers: Object.fromEntries(QUESTIONS.map((q) => [q.id, []])), generatedProfile: null }),
  gerar: gerarPerfil,
  refinar: (p) => refinarMarkdown({ ...p, instrucao: `${p.instrucao}\n\n${FORMATO}`, maxTokens: 16000 }),
  exportar: (project, personas) => exportPersonasPDF(personas, project),
}

export default function PersonaCreator({ project, showToast }) {
  return <FichasModulo project={project} showToast={showToast} cfg={CFG} />
}

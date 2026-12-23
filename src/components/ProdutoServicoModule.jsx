// Cliente › Estratégia › Produto / Serviço: perguntas, prompt do briefing e o que há de próprio desta tela.
// A tela em si (lista, ficha, respostas, documento, gravação) é src/components/Fichas/FichasModulo.jsx.
import FichasModulo from './Fichas/FichasModulo'
import { LeituraBriefing } from './Fichas/Leitura'
import { temResposta } from './Fichas/Respostas'
import Tabs from './UI/Tabs'
import { streamClaude, instrucaoDeIdioma } from '../lib/claude'
import { refinarMarkdown } from '../lib/refinarMarkdown'
import { exportProdutoServicoPDF } from '../utils/exportPDF'
import { t as tSolto, useI18n } from '../i18n'
import TEXTOS_PT from '../i18n/locales/pt/produto.js'

// ─── System Prompt ─────────────────────────────────────────────────────────────
const SUMMARY_SYSTEM = `Você é um especialista em marketing e estratégia de produto. Sua função é transformar respostas brutas sobre um produto ou serviço em um documento de briefing claro, completo e altamente persuasivo.

O documento gerado deve educar qualquer pessoa envolvida no projeto — gestores de tráfego, designers, copywriters e estrategistas — sobre tudo o que precisam saber para trabalhar com este produto ou serviço.

Gere o documento seguindo EXATAMENTE esta estrutura:

## 📦 O Produto / Serviço

[Descrição clara e objetiva do que é e o que resolve — 2 a 3 parágrafos]

---

## 🎯 Para Quem é Este Produto

[Perfil detalhado do cliente ideal: quando precisa, em que momento da vida, qual dor resolve]

---

## ✨ Transformação: Antes e Depois

**Antes:** [Como é a vida do cliente sem o produto — seja específico e emocional]

**Depois:** [Como é a vida do cliente após usar — resultados concretos e mensuráveis]

---

## 🏆 Por Que Este e Não o do Concorrente

[Diferenciais competitivos claros e específicos — o que ninguém mais faz ou consegue copiar]

---

## 🚧 Objeções e Como Quebrá-las

[Liste as principais objeções com resposta direta para cada uma — formato: **Objeção:** → **Resposta:**]

---

## 📊 Provas e Resultados

[Cases, números, depoimentos, tempo de resultado — tudo que gera credibilidade]

---

## 🔥 Urgência e Escassez

[Por que agora? O que acontece se o cliente esperar? Janelas de oportunidade]

---

## 🛡️ Garantias e Segurança

[Garantias oferecidas e como lidar se der errado]

---

## 💡 Pontos de Atenção para a Equipe

[Insights estratégicos importantes para gestores, designers e copywriters — o que NÃO fazer, tons a evitar, palavras que convertem, etc.]

---

Diretrizes obrigatórias:
- Português brasileiro claro, direto e profissional
- Seja extremamente específico — zero generalidades
- Use os dados fornecidos literalmente sempre que possível
- Não use travessões (—) em nenhuma parte do output
- O documento deve ser acionável: qualquer pessoa que ler deve saber exatamente como comunicar este produto`

// ─── Questions ────────────────────────────────────────────────────────────────
// Enunciado, orientação e exemplo moram em src/i18n/locales/{pt,en}/produto.js
// (`perguntas.qN`). `label` é getter: traduz no idioma de agora a cada leitura, e o portal
// (que importa QUESTIONS) continua lendo `q.label`. O prompt da IA usa sempre o pt.
export const QUESTIONS = [
  { id: 'q1',  emoji: '🎯' },
  { id: 'q2',  emoji: '⏰' },
  { id: 'q3',  emoji: '✨' },
  { id: 'q4',  emoji: '🏆' },
  { id: 'q5',  emoji: '🔥' },
  { id: 'q6',  emoji: '😔' },
  { id: 'q7',  emoji: '🚧' },
  { id: 'q8',  emoji: '🔄' },
  { id: 'q9',  emoji: '🤔' },
  { id: 'q10', emoji: '📊' },
  { id: 'q11', emoji: '⏱️' },
  { id: 'q12', emoji: '💬' },
  { id: 'q13', emoji: '💡' },
  { id: 'q14', emoji: '⚠️' },
  { id: 'q15', emoji: '📅' },
  { id: 'q16', emoji: '🛡️' },
  { id: 'q17', emoji: '🤝' },
]

for (const q of QUESTIONS) {
  Object.defineProperty(q, 'label', {
    enumerable: true, configurable: true, get: () => tSolto(`produto.perguntas.${q.id}.label`),
  })
}

// Ordem de leitura na tela; os ids não mudam (são as chaves gravadas em `answers`).
const GRUPOS = [
  { id: 'problema', perguntas: ['q1', 'q6', 'q3'] },
  { id: 'momento', perguntas: ['q2', 'q5', 'q14', 'q15'] },
  { id: 'diferencial', perguntas: ['q4', 'q13', 'q12'] },
  { id: 'objecoes', perguntas: ['q7', 'q8', 'q9'] },
  { id: 'prova', perguntas: ['q10', 'q11', 'q16', 'q17'] },
]

function gerarBriefing(produto, _project, onChunk) {
  const respostas = QUESTIONS
    .filter((q) => temResposta(produto.answers?.[q.id]))
    .map((q) => `**${q.emoji} ${TEXTOS_PT.perguntas[q.id].label}**\n${produto.answers[q.id].trim()}`)
    .join('\n\n')
  return streamClaude({
    model: 'claude-sonnet-4-6',
    max_tokens: 8000,
    // O briefing só é exibido (markdown, PDF, portal e contexto da IA, sem leitura por
    // rótulo): o idioma vale também para os títulos.
    system: SUMMARY_SYSTEM + instrucaoDeIdioma({ rotulos: true }),
    messages: [{ role: 'user', content: `Produto / Serviço: ${produto.nome || 'Sem nome'}
Tipo: ${produto.tipo === 'servico' ? 'Serviço' : 'Produto Físico'}

${respostas}

Gere o documento de briefing completo baseado nessas informações.` }],
    onChunk,
  })
}

const CFG = {
  ns: 'produto', chave: 'produtos', nome: 'nome', doc: 'summary', usoLp: 'productId',
  perguntas: QUESTIONS, grupos: GRUPOS, minimo: 5, video: 'awwUFJhqHOE', Leitura: LeituraBriefing,
  criar: (nome) => ({ id: crypto.randomUUID(), nome, tipo: 'produto', answers: Object.fromEntries(QUESTIONS.map((q) => [q.id, ''])) }),
  gerar: gerarBriefing,
  refinar: refinarMarkdown,
  exportar: (project) => exportProdutoServicoPDF(project),
}

export default function ProdutoServicoModule({ project, showToast }) {
  const { t } = useI18n()
  return (
    <FichasModulo
      project={project} showToast={showToast} cfg={CFG}
      extras={(produto, mudar) => (
        <Tabs
          pequeno label={t('produto.tipo')} valor={produto.tipo || 'produto'} onChange={(tipo) => mudar({ tipo })}
          opcoes={[{ id: 'produto', label: t('produto.produtoFisico') }, { id: 'servico', label: t('produto.servico') }]}
        />
      )}
    />
  )
}

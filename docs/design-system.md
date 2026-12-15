# Design system da Área do Cliente

Estado em 15/12/2026: **ondas 0 a 3 feitas** (paleta Verta, `ln`/`vt` ligados a ela, `fx` virou o
padrão do app e há uma fonte só). Este documento registra os estilos que conviviam, o alvo e a ordem da unificação. O catálogo visual fica em `/dev/design` (só em DEV:
`npm run dev` e abrir a rota); ele lê as cores do CSS real, então mostra o efeito de cada mudança.

## Por que há tantos estilos

Cada funcionalidade nasceu com uma referência própria ("visual do Linear" no Atividades, "tema
Fynix" na página do cliente, "bento cool-dashboard" na Inicial, a paleta da Verta no VertaTask), e
o CLAUDE.md registrou cada uma como regra daquela tela. Ninguém dizia qual era o padrão do produto,
então cada sessão nova escolhia um.

## Os estilos que havia (retrato de 14/12/2026, antes da onda 1)

Hoje restam a base `rl`, a variante densa `ln` (Atividades, VertaTask), o bento e as telas sem tema;
o viewer do Dashboard segue os mesmos valores numa cópia.

| Estilo | Escopo | Tokens | Fonte | Onde |
|---|---|---|---|---|
| Base `rl` | `:root` / `.dark` | `--rl-*` + `glass-card`, `btn-primary`, `btn-secondary`, `btn-ghost`, `input-field`, `label-field`, `tag-chip` | Inter | a maior parte do app |
| Fynix `fx` | `.fx` (`usaFx` no `AppLayout`) | redefine `--rl-*` só no claro + `--fx-*` | Urbanist | `/clientes`, `/cliente/*`, login, portal, páginas públicas |
| Linear `ln` | `.ln` | `--ln-*` + `ln-card`, `ln-pill`, `ln-tab`, `ln-primary`, `ln-input`… | Inter 13px | Atividades |
| Verta `vt` | `.ln.vt` | redefine `--ln-*` | Sora + Manrope | VertaTask |
| Bento | nenhum | hex no JSX + paleta crua do Tailwind | herdada | Inicial, Colaboradores |
| Viewer do Dashboard | `public/dash-teste/vendor/` | `dashboard.css` (= `rl`) + `theme-fynix.css` (= `fx`) | Urbanist | Dashboard de Tráfego |
| Sem tema | nenhum | paleta crua + hex | herdada | formulários públicos (NPS, Pedido, Vaga, CRM, Banco de dados), `FunilCanvas`, `Wireframes/` |

**Cinco azuis de marca:** `#164496` (`rl`), `#154490` (`fx`), `#2A25F0` (`vt` e bento), `#7070FF`
(`ln`, o do Linear) e o gradiente `#164496 → #1B5DD6` do `btn-primary`.

**Quatro fontes** carregadas no `index.html`: Inter, Urbanist, Sora e Manrope.

**Escuros:** `rl` e `fx` dividem o "escuro único" azulado do `.dark`; o `ln`/`vt` tem outro (quase
preto, do Linear); o bento não tem escuro.

## Medir

```bash
node scripts/design_inventario.mjs --resumo                 # totais do projeto
node scripts/design_inventario.mjs src/pages                # arquivos com desvio, do pior ao melhor
node scripts/design_inventario.mjs --arquivo src/pages/Inicial.jsx   # cada desvio com a linha
node scripts/design_inventario.mjs --check                  # autoteste das regras
```

Conta cor em hex, paleta crua do Tailwind (`gray-500`, `blue-600`…), `text-[Npx]`, `rounded-[Npx]`
e modal montado à mão (`fixed inset-0`), e diz qual estilo o arquivo usa. Comentários não contam.
Medido em 14/12/2026 (429 arquivos de `src/`, sem `dev/` e `Dev*`):

| Desvio | Usos | Arquivos |
|---|---|---|
| cor em hex | 1.394 | 81 |
| paleta crua | 1.827 | 113 |
| texto fora da escala | 1.947 | 211 |
| raio fora da escala | 16 | 11 |
| modal à mão | 19 | 19 |

166 arquivos já não têm desvio. Hex que **não** é desvio de tela e fica de fora da meta: cor de
dado (status e prioridade do ClickUp em `src/lib/tarefas.js`, cores de canal), e os PDFs
(`src/utils/exportPDF.js`, `src/lib/*PDF.js`), que são HTML impresso e terão a sua própria etapa.

## O alvo

**Uma marca: Verta.** É a identidade atual (o `vt` diz "design system da Verta", e o bento e o
Dashboard já usam o navy `#020027` e o azul `#2A25F0`). O claro é o do VertaTask; o escuro é o
escuro único do app (`.dark`), com o azul Verta clareado para dar contraste.

### Paleta (aplicada em 14/12/2026)

| Papel | Claro | Escuro | Hoje em `rl` | Hoje em `ln` |
|---|---|---|---|---|
| Fundo | `#F8F9FC` | `#0D1117` | `--rl-bg` | `--ln-bg` |
| Superfície | `#F2F4FA` | `#141A23` | `--rl-surface` | `--ln-panel` / `--ln-level2` |
| Cartão | `#FFFFFF` | `#1A212C` | `--rl-card` | `--ln-card` |
| Borda | `#E4E7F0` | `#2A3340` | `--rl-border` | `--ln-line` / `--ln-border` |
| Texto 1 | `#0B0B14` | `#E6EAF2` | `--rl-text` | `--ln-t1` |
| Texto 2 | `#3D4254` | `#AEB8CC` | `--rl-subtle` | `--ln-t2` / `--ln-t3` |
| Texto 3 | `#646A7C` | `#848EA1` | `--rl-muted` | `--ln-t4` |
| Marca (texto, link, foco) | `#2A25F0` | `#6C82FF` | `--rl-purple` | `--ln-accent` |
| Marca (preenchimento) | `#2A25F0` | `#4362FE` | gradiente do `btn-primary` | `--ln-brand` |
| Sucesso | `#1B7A50` | `#3CC27A` | `--rl-green` | `--ln-green` |
| Alerta | `#8A6310` | `#F0A641` | `--rl-gold` | `--ln-yellow` |
| Erro | `#B83F36` | `#F2585F` | `--rl-red` | `--ln-red` |

Contraste conferido (WCAG AA, 4.5:1 para texto): todas as cores de texto passam sobre cartão e
superfície nos dois temas (a pior é sucesso claro sobre a superfície, 4.8:1). A marca tem dois
valores no escuro porque o `#6C82FF` legível sobre o cartão escuro (4.8:1) deixa o texto branco de
um botão em 3.4:1; o preenchimento usa `#4362FE` (branco por cima: 4.8:1). Os tons de sucesso,
alerta e erro do claro escureceram em relação ao `vt` pelo mesmo motivo: o `#C99A2E` dava 2.6:1
como texto.

### Nomes dos tokens

Os tokens `rl-*` continuam sendo os nomes oficiais: estão em 184 arquivos, e renomear não muda
nada para quem usa. Entraram dois: `rl-fill` (fundo de botão com texto branco; `#2A25F0` no claro,
`#4362FE` no escuro, com `--rl-fill-hover`) e `rl-navy` (`#020027`). Os 67 `bg-rl-purple` que
tinham `text-white` na mesma linha viraram `bg-rl-fill`, e o `bg-gradient-rl` virou a cor lisa do
`rl-fill`. O `rl-blue` ficou `#2563EB` no claro (o `#518CFF` dava 3.2:1 como texto).

O `ln` aponta para eles (`--ln-card: var(--rl-card)` etc.), o que unificou as cores do Atividades e
do VertaTask sem tocar em JSX. Ficaram próprios do `ln` a densidade (13px, controles de 28px) e as
cores de status sem par no `rl` (`--ln-yellow`, `--ln-orange`, `--ln-teal`), que preenchem ícone e
não são texto. `--ln-t3` e `--ln-t4` são ambos `--rl-muted`.

### Fontes

Aplicadas em 15/12/2026: **Sora** em `h1`–`h3` e em texto `text-xl` ou maior com peso semibold ou
mais (regra no `@layer base` do `src/index.css`, sem classe no JSX; `font-display` força), **Manrope**
em todo o resto (`font-sans`). Inter e Urbanist saíram do `index.html` e do viewer. Continuam com
fonte própria, de propósito: os modelos de criativo e wireframes baixáveis (iframe ou arquivo à
parte) e os PDFs.

### Escalas

- **Texto:** 11, 12, 13, 14, 16, 20 e 24 px. `text-[11px]` (783 usos) vira `text-2xs`, criado no
  `tailwind.config.js`; `text-[10px]` e `text-[9px]` sobem para 11. `text-[13px]` vira `text-13`.
- **Raio:** 8 (controle: botão, campo, pílula quadrada), 12 (cartão denso `ln-card` e bloco dentro de
  cartão), 16 (cartão `glass-card` e painel), `full` (pílula, avatar). Já valem nas classes base.
- **Sombra:** uma de cartão (`shadow-card` = `--rl-shadow-card`, aplicada) e uma de painel flutuante
  (hoje `shadow-glow`, 62 usos, a decidir na onda 4).

### Componentes (`src/components/UI/`)

Hoje: `Modal`, `Toast`, `EmptyState`, `PessoaAvatar` e campos de valor. Entram, no lugar das
cópias locais (medido em 14/12: `Cartao` em 10 arquivos, `Field` 8, `Tile` 7, `Campo` 7, `Kpi` 6,
`Bloco` 6, `EmptyState` 5 cópias além da de `UI/`, `Chip` 4):

`Botao` (primário, secundário, fantasma, perigo; tamanhos normal e denso), `Cartao`, `Campo`
(rótulo + controle + erro), `Selo` (pílula de status com as cores semânticas), `Abas`, `Kpi`.
Cada um aparece no `/dev/design` antes de ser usado.

## Ordem da unificação

Cada onda é um PR, conferido no claro e no escuro, com o `--resumo` antes e depois na descrição.

0. ✅ **Fundação:** este documento, o `design_inventario.mjs` e o `/dev/design`.
1. ✅ **Paleta** no `:root` / `.dark`, sem as cores próprias do `.fx` (ficaram só os extras
   `--fx-*`) e espelhada no viewer (`dashboard.css`, `theme-fynix.css`). Os PDFs continuam com o
   azul antigo `#164496` (etapa própria).
2. ✅ **`ln` aponta para `rl`** e o visual do `vt` virou o padrão de todo `.ln` (a classe `vt`
   ficou no JSX, sem efeito). Atividades e VertaTask ganharam o escuro único.
3. ✅ **`fx` virou o padrão** (15/12/2026): raio, sombra e hover do `.fx` estão nas classes base, os
   `--fx-*` (fundo suave, hero, pílulas de variação) no `:root` / `.dark`, Sora + Manrope no app e no
   viewer. Saíram o `usaFx` do `AppLayout` e a classe `fx` do JSX (sobram os utilitários `fx-hero` e
   `fx-soft`). `glass-card` agora aceita borda e fundo por utilitário, que o `.fx` anulava.
4. **Escalas:** `text-2xs`/`text-13` no Tailwind e troca mecânica dos `text-[Npx]` e `rounded-[Npx]`.
5. **Componentes de `UI/`** e troca das cópias locais, arquivo a arquivo.
6. **Ilhas:** os arquivos do topo do inventário (`FunilCanvas`, `Inicial`, `NPSClientForm`,
   `PedidoPublico`, `Wireframes/`, `Colaboradores/`, `CRMPublico`, `BancoDadosPublico`…).
7. **Guarda:** regra de ESLint contra hex e paleta crua em `className` e `style` (aviso primeiro,
   erro quando o inventário zerar).

## Regra para tela nova (já vale)

- Cor só por token (`rl-*`); nada de hex nem `gray-500`/`blue-600` no JSX.
- Botão, cartão, campo e modal pelas classes base (`btn-*`, `glass-card`, `input-field`) ou por
  `src/components/UI/`; modal sempre pelo `<Modal>`.
- Tamanho de texto e raio da escala acima.
- Antes de terminar: `node scripts/design_inventario.mjs <arquivos alterados>` sem desvio novo.

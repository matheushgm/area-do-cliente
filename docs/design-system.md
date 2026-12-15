# Design system da Área do Cliente

Estado em 15/12/2026: **todas as ondas (0 a 7) feitas** (paleta Verta, `ln`/`vt` ligados a ela, `fx` virou o
padrão do app, uma fonte só, uma escala de texto, raio e sombra, um jogo só de botões e componentes, nenhuma
cor fixa nas telas e o lint barrando a volta). Este documento registra os estilos que conviviam, o alvo e a ordem da unificação. O catálogo visual fica em `/dev/design` (só em DEV:
`npm run dev` e abrir a rota); ele lê as cores do CSS real, então mostra o efeito de cada mudança.

## Por que há tantos estilos

Cada funcionalidade nasceu com uma referência própria ("visual do Linear" no Atividades, "tema
Fynix" na página do cliente, "bento cool-dashboard" na Inicial, a paleta da Verta no VertaTask), e
o CLAUDE.md registrou cada uma como regra daquela tela. Ninguém dizia qual era o padrão do produto,
então cada sessão nova escolhia um.

## Os estilos que havia (retrato de 14/12/2026, antes da onda 1)

Hoje restam a base `rl` e a variante densa `ln` (Atividades, VertaTask); o bento é só um layout, com as
mesmas cores; o viewer do Dashboard segue os mesmos valores numa cópia.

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

Em 15/12/2026, depois da onda 6: **zero** hex, paleta crua, texto e raio fora da escala; e zero janela montada
à mão desde que as 12 que existiam passaram para o `<Modal>` (os outros 7 `fixed inset-0` não são janela: tela cheia e
fundo de menu, lista `SEM_MODAL`). Cor fixa que **não** é desvio está na lista `ISENTOS` de `scripts/design_regras.mjs`, cada grupo com o motivo: PDF,
arte e wireframe do cliente, cor do ClickUp ou do canal, paleta que a pessoa escolhe, cor gravada no banco,
escala de nota e o logo do Google.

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

A onda 6 trouxe mais quatro, iguais nos dois temas: `rl-red-fill` (`#C83439`), `rl-green-fill` (`#1B7A50`) e
`rl-gold-fill` (`#8A6310`), para fundo com texto branco (todos acima de 5:1), e `rl-yellow` (`#F6C344`), para cartão
amarelo com texto navy e para barra ou ponto de atenção. **Regra:** texto branco só sobre `*-fill` ou `rl-navy`;
`rl-red`, `rl-green`, `rl-gold` e `rl-purple` são cor de texto e de fundo suave (`/10`), porque clareiam no escuro.

Em `style` e atributo de SVG, `corToken('purple', 0.12)` (`src/lib/utils.js`) devolve o token com alfa. Não
concatene alfa em hex (`${cor}15`).

### Fontes

Aplicadas em 15/12/2026: **Sora** em `h1`–`h3` e em texto `text-xl` ou maior com peso semibold ou
mais (regra no `@layer base` do `src/index.css`, sem classe no JSX; `font-display` força), **Manrope**
em todo o resto (`font-sans`). Inter e Urbanist saíram do `index.html` e do viewer. Continuam com
fonte própria, de propósito: os modelos de criativo e wireframes baixáveis (iframe ou arquivo à
parte) e os PDFs.

### Escalas

- **Texto:** `text-2xs` 11 (rótulo, selo), `text-xs` 12, `text-13` 13 (tabela e lista densa), `text-sm`
  14 (corpo), `text-base` 16, `text-xl` 20, `text-2xl` 24. `text-3xs` (9) é só para iniciais e números
  dentro de um círculo de até 20 px. `2xs`, `3xs` e `13` são do `tailwind.config.js` e não mexem na
  altura da linha. `text-lg` (18) e `text-3xl` (30) ainda existem em telas antigas: não use em tela nova.
- **Raio:** 8 (controle: botão, campo, pílula quadrada), 12 (cartão denso `ln-card` e bloco dentro de
  cartão), 16 (cartão `glass-card` e painel), `full` (pílula, avatar). Já valem nas classes base.
- **Sombra:** `shadow-card` (`--rl-shadow-card`) no cartão e `shadow-xl` (`--rl-shadow-float`) em menu,
  popover, modal e painel; `shadow-lg` e `shadow-2xl` dão o mesmo valor. O brilho azul `shadow-glow`
  acabou: botão preenchido não tem sombra.

### Componentes (`src/components/UI/`)

**Botão é classe, não componente** (`src/index.css`), porque a mesma aparência vale em `<button>`,
`<a>`, `<Link>` e `<label>`: `btn-primary` (a ação da tela), `btn-secondary`, `btn-ghost` (cancelar),
`btn-soft` (IA, atalho) e `btn-danger` (apagar, recusar). Três tamanhos: normal (38 px), `btn-sm` (30 px) e
`btn-lg` (46 px, a altura do `input-field`). A classe já traz flex, espaço do ícone, peso, foco e
desabilitado: no JSX só entra layout (`w-full`, `flex-1`, `shrink-0`, `mt-2`).

| Componente | Para quê |
|---|---|
| `Kpi` | número com rótulo: `tipo` `cartao`, `interno` (dentro de cartão) ou `denso` (`ln`); `extra`, `sub`, `cor`, `onClick` |
| `Field` | rótulo + controle + dica embaixo; `required`, `envolve` (um controle só), `id`, `denso` |
| `Tabs` | grupo com uma opção ativa: abas, modo, filtro rápido; `opcoes=[{ id, label, icon, n, title }]` |
| `Pill` | selo de status: `cor` `muted`, `purple`, `green`, `gold`, `red`, `cyan` |
| `Section` | cartão com título, subtítulo e ação à direita; `denso` para o `ln` |
| `EmptyState` | lista vazia; `caixa` põe a moldura tracejada |
| `Modal` | toda janela: `tipo` `centro` (padrão), `lado` (painel à direita), `gaveta` (menu à esquerda) ou `visor` (tela cheia escura); ver "Janelas" |
| `Toast`, `PessoaAvatar`, `MoneyInput`, `PercentInput` | já existiam |

Todos estão no `/dev/design`. Ficaram locais, de propósito: botão tracejado ("+ adicionar"), opção em forma
de cartão, seletor redondo, "aceitar" verde, as abas `ln-tab` e as abas sublinhadas; e as funções que só têm o
mesmo nome (`Field` que exibe um dado, `Bloco` e `Cartao` de um item de lista).

### Janelas

O `Modal` cuida do fundo escuro, do clique fora, da rolagem da página atrás e do Esc, que fecha **só a janela de cima**.
Não ouça Esc nem mexa em `document.body.style.overflow` por conta própria. Janela sem título ligado por
`aria-labelledby` leva `aria-label`. `acima` põe a janela num portal, sobre as outras, e segura o Esc antes dos
atalhos da tela (confirmação; o `visor` já é assim). Para mudar largura ou fundo do painel, `className` com `!`.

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
4. ✅ **Escalas** (15/12/2026): todo `text-[Npx]`, `rounded-[Npx]` e `shadow-glow` trocado pelas classes
   acima (texto fora da escala: 1.947 → 64). Os textos de 9 e 10 px subiram para 11. Os 64 que restam são
   dos `Wireframes/` (miniatura de página, onda 6). O viewer do Dashboard tem CSS próprio e ficou de fora.
5. ✅ **Componentes de `UI/`** (15/12/2026): mais de 100 combinações de tamanho de `btn-*` viraram três, 129 botões
   montados à mão passaram para as classes, e as cópias locais de campo, número, selo, seção, abas e
   lista vazia saíram. O botão sem tamanho ficou mais baixo (48 → 38 px). As ilhas da onda 6 ficaram de fora.
6. ✅ **Ilhas** (15/12/2026): mais de 130 arquivos sem cor fixa (hex e paleta crua a zero, fora os isentos).
   `FunilCanvas`, NPS, Pedido, Vaga, CRM, Banco de dados e os bancos públicos passaram a ter tema escuro: as
   páginas públicas seguem o tema do aparelho do cliente. Inicial e Colaboradores dividem as peças de
   `src/components/Inicial/bento.jsx`. O violeta saiu: o que era violeta é o azul da marca. `Wireframes/` ficou
   isento, porque desenha a página do cliente.
7. ✅ **Guarda** (15/12/2026): `npm run lint` dá erro em hex, `rgb()` com número (preto e branco puros passam),
   paleta crua, `text-[Npx]`, `rounded-[Npx]` e janela montada à mão. Regra nativa `no-restricted-syntax` no `eslint.config.js`, com os
   padrões e as exceções de `scripts/design_regras.mjs`, os mesmos do inventário. Ficam de fora `src/dev/`,
   `src/i18n/` e `Dev*.jsx`. O GitHub Actions (`.github/workflows/lint.yml`) roda o lint em todo PR e no push da
   `main`; só avisa, não segura o deploy. Cor em CSS e o viewer do Dashboard o lint não vê.

## Regra para tela nova (já vale)

- Cor só por token (`rl-*`); nada de hex nem `gray-500`/`blue-600` no JSX.
- Botão pelas classes `btn-*`, sem `px-`, `py-` nem `text-` por cima; número, campo, abas, selo, seção e lista
  vazia pelos componentes de `src/components/UI/`; modal sempre pelo `<Modal>`.
- Tamanho de texto e raio da escala acima.
- Antes de terminar: `npm run lint` sem erro. Exceção nova vai em `ISENTOS` (`scripts/design_regras.mjs`), com o motivo.

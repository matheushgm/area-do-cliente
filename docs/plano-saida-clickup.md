# Plano de saída do ClickUp (usar só o VertaTask)

Análise de 21/12/2026, pedida pelo Matheus. Números lidos do banco (Supabase) e do próprio ClickUp (CQL do conector) no mesmo dia, sem nenhuma alteração. Para reconferir, as consultas estão no fim.

## Conclusão

Ainda não dá para desligar. O VertaTask já é onde a maior parte do trabalho acontece, mas o app ainda depende do ClickUp em cinco pontos de código. Também falta migrar o que só existe lá: recorrências, anexos, Docs e os avisos do n8n.

## Números

| | ClickUp | VertaTask |
|---|---|---|
| Tarefas (todas) | 22.402 | 16.828 (o resto está em pastas arquivadas e em espaços não sincronizados) |
| Abertas nas listas ativas do espaço Clientes | 1.928 | 1.913 |
| Recorrentes abertas, listas ativas | 95 (282 contando as arquivadas) | 8 |
| Comentários | 8.908, em 3.662 tarefas | 1.973, em 1.277 (a importação trouxe só os das tarefas abertas) |
| Anexos | 929 arquivos, em 307 tarefas | 0 no Storage |
| Tarefas com tempo rastreado | 355 | 67 registros do timer |
| Tarefas com Doc vinculado | 154 | não existe |

- **Onde a tarefa nasce** (listas que existem no ClickUp): em 30 dias, 755 no VertaTask e 612 no ClickUp; em 7 dias, 201 e 85.
  - Quem mais cria no ClickUp (30 dias): Mario 264, Matheus Martins 178, Victor 83, André 36, Eduardo 20 e Bárbara 17.
  - Cerca de 74 dessas são das próprias telas do app que gravam primeiro no ClickUp (Atividades e Otimizações).
- **O que nasce no ClickUp:** séries recorrentes. Em 60 dias foram 58 séries e 446 tarefas, como "Análise e Repport: X <> Verta", "Análise e Otimização - Nectar CRM" (36), "Revisar os erros do n8n da semana" e reuniões semanais.
- **Edições feitas no VertaTask** em 14 dias: 4.280 itens na outbox (Mario 1.158, Victor 1.144, Bárbara 829, Matheus Martins 505…).
- **Fila:** 75 itens pendentes ou com erro na outbox em 21/12.

## Bloqueadores no código

1. **Anexos (risco de perder arquivos).**
   - Hoje: desde a migration 127, o arquivo anexado no VertaTask vai ao ClickUp e a cópia do Storage é apagada (`anexar` em `api/_tarefas_push_core.js`). Os 929 anexos existem só como URL do ClickUp.
   - O que fazer: manter o arquivo no Storage, baixar os antigos para lá e permitir excluir no VertaTask.
   - Não conferido: se as URLs continuam abrindo depois de cancelar a conta.
2. **Funções que exigem o token do ClickUp.**
   - `api/atividades.js` recusa `sugerir`, `carga`, `listas` e `concluidas` sem `CLICKUP_API_TOKEN`, embora essas ações só leiam o espelho. Param a Capacidade do time, o planejador e o relatório de concluídas.
   - `api/tarefas-push.js` e `api/tarefas-sync.js` também exigem o token antes de chegar em tarefas que nada têm a ver com o ClickUp:
     - notificações no Google Chat;
     - atualização dos cards do `/tarefa`;
     - recorrência agendada (a rotina diária);
     - fotos de perfil (`api/_clickup_fotos.js` é o único que grava `profiles.foto_url`).
3. **Telas que gravam direto no ClickUp e só depois espelham.**
   - `api/atividades.js` `criar`, `estimar` e `tipar`.
   - `criarTarefaDaSugestao` (Otimizações e `OtimizacoesBridge`).
   - `NovaTarefaClickUpModal` (hub do cliente e Modo Apresentação).
   - O `estimar` manda o uuid ao ClickUp quando a tarefa só existe no VertaTask.
4. **Ids do ClickUp usados como chave de negócio.**
   - Pessoas: `profiles.clickup_user_id` decide quem aparece no planejador, na Capacidade, no `ConfigModal` e em quem aceita Otimização. `atividades_config.capacidade_por_pessoa` também é indexada por esse id. Pessoa nova nunca terá esse id.
   - Clientes: `projects_v2.clickup_folder_id` decide quais clientes aparecem no planejador, nas Otimizações ("semPasta"), no Modo Apresentação e no relatório de concluídas.
   - Listas: o motor (`listasDaPasta`) ignora lista sem `clickup_list_id`.
5. **Estrutura.**
   - Não há "Nova lista" (`TarefasSidebar.jsx`) nem editor de status (os status vêm do ClickUp por `mapStatuses`).
   - O onboarding (`NewOnboarding.jsx` → `api/clickup.js` `create_client_folder`) cria pasta e lista no ClickUp a partir do template "ONBOARDING (LISTA GERAL)". A pasta do VertaTask só aparece quando o espelho a traz.

## O que o ClickUp faz e o VertaTask não

- **Recorrências:** o VertaTask tem (migration 152), mas as 95 séries estão configuradas no ClickUp, e a sincronização não lê a regra de lá. É preciso recriar cada série e desligar a do ClickUp no mesmo dia, senão duplica.
- **Automações do espaço Clientes:** são 6, todas ativas.
  - "[TASKSCORE]": a Dificuldade preenche o campo TaskScore, que não existe no VertaTask.
  - "[TEMPO]": o Tipo preenche a estimativa. O motor do VertaTask já usa as horas pelo tipo quando falta estimativa.
  - Conferido só o nível do espaço e do workspace; as pastas não.
- **Lembretes:** o VertaTask avisa no Google Chat só menção, comentário e atribuição. Não avisa vencimento nem atraso.
- **Docs:** o ADS Roadmap lê um Doc do ClickUp (`api/ads-roadmap.js`), o Playbook do menu é um Doc de lá (`AppSidebar.jsx`) e 154 tarefas têm Doc vinculado.
- **Celular:** o VertaTask é web, sem app nem notificação no celular (o Google Chat cobre uma parte).
- **Histórico:** ficam só no ClickUp cerca de 7 mil comentários antigos, as imagens e os arquivos de comentários (a importação guarda só o texto) e o tempo rastreado.

## Integrações fora do app

- **n8n:** nenhum workflow mexe nas tabelas `tarefas_*`.
  - **Postam no Chat do ClickUp (canal `8cfu2ap-80233`), ativos:**
    - [Verta] - LP para leadboard
    - Boa Vista Stays (alerta da Z-API)
    - [Rev / Verta] - Preenchimento de CRM + Gemini (Automático)
    - [Rev / Verta] - Preenchimento de CRM + Gemini
    - [Rev] MVP - Preenchimento de CRM
    - [Revenue Lab] - Great pages para leadboard
    - Destino natural na troca: o Google Chat.
  - **Mexe em tarefa do ClickUp:** "[RevTech] ClickUp > Copy para Imagem e Vídeo" (webhook `click-up-criativo-img`: lê a tarefa e anexa arquivo). Não tem execução registrada.
  - **Sem efeito hoje:** "Rascunho" (nós do ClickUp desconectados) e "[RevBot] Relatório de saldo" (inativo desde 08/2025).
  - **Atenção:** o workflow "Boa Vista Stays" guarda uma credencial da Z-API em texto puro.
- **Skill `registrar-task`:** cria a tarefa concluída no ClickUp pelo conector MCP, e a linha `Board ClickUp:` do CLAUDE.md aponta para a lista de lá.
- **Não conferido:**
  - Escritório dos Agentes: não estava nesta máquina. As tarefas dele já vão para as listas "🤖 Agentes" do VertaTask, sem ClickUp (704 tarefas).
  - `dashboard-trafego` antigo: tem um proxy para o ClickUp; não sei se o deploy está no ar.
  - `clickup-fast`: experimento parado desde 28/09; basta aposentar.
  - `dashboard-api`: não chama o ClickUp (o README cita um fluxo de saldo que já está inativo).

## Plano em fases

1. **VertaTask independente, com a sincronização ainda ligada.** Frentes iniciadas em 21/12 (sessões próprias):
   - anexos no Storage e migração dos 929;
   - Atividades, Otimizações e "Nova tarefa" do hub gravando no VertaTask, com pessoas e clientes identificados sem o ClickUp e sem exigir token para o que só lê o espelho;
   - "Nova lista", editor de status e onboarding criando pasta, lista e o template "Onboarding do cliente (Geral) v2" no VertaTask.
   - Feito em 22/12: notificações, cards do Chat e recorrência agendada rodam sem o token do ClickUp (push e sync não exigem mais o token), e a foto do perfil vem do Google pelo add-on do Chat. Lembretes de vencimento e atraso: decidido que não serão feitos.
2. **Migrar o que vive no ClickUp** (situação em 22/12/2026):
   - feito: os 6 workflows do n8n postam no espaço do Google Chat do time comercial, pelo sub-workflow
     "[Verta] Aviso no Google Chat · time comercial"; a skill `registrar-task` grava a tarefa no VertaTask (Supabase);
     os anexos das tarefas abertas estão no Storage e os antigos vêm ao clicar;
   - fora do plano, por decisão do Matheus: os Docs do ClickUp e o TaskScore (ninguém usa);
   - recorrências: o script `scripts/recorrencias_clickup.mjs` liga as regras no VertaTask no dia do desligamento
     (levantamento de 22/12: 91 séries ativas, 90 traduzidas direto; a da Óticas Brasil fica no dia 4, o do vencimento).

   Lista original:
   - as 95 recorrências, uma a uma, desligando a do ClickUp no mesmo dia;
   - os Docs (ADS Roadmap e Playbook);
   - os 6 workflows do n8n para o Google Chat e o de copy para o VertaTask;
   - a skill `registrar-task`;
   - o TaskScore, se alguém usa.
3. **Congelar o ClickUp:** pulado. Em 22/12 o Matheus decidiu desligar direto.
4. **Desligar** (PR "Desliga o ClickUp", 22/12/2026). Decisões: o ClickUp fica no plano Free só para consulta; o token
   fica guardado para os anexos antigos (vêm ao clicar) e para a tela ADS Roadmap, que continua lendo o Doc de lá;
   comentários das concluídas, tempo rastreado e Docs ficam lá, sem backup por enquanto. No código: a rotina diária e o
   push não falam mais com o ClickUp, o webhook (`api/clickup-webhook.js`) e o `/api/clickup` saíram, a fila descarta
   tudo (migration 188), e a tela perdeu o painel Sincronização, o botão "ClickUp há X min", o selo "Aguardando ClickUp",
   "Abrir no ClickUp", os links de pasta e lista, o cartão do ClickUp em Cliente › Links e o vínculo em Usuários. O
   anexo enviado pelo painel passou a 500 MB.

   No dia, nesta ordem:
   1. o time para de criar tarefas no ClickUp;
   2. última leitura: `node scripts/sincronizar_clickup.mjs --completo --reconciliar`;
   3. merge do PR (deploy), migration 188 e `node scripts/registrar_webhook_clickup.mjs apagar --id=<id>`;
   4. refazer a consulta CQL das recorrências (cabeçalho do script) e rodar
      `node --env-file=.env scripts/recorrencias_clickup.mjs <dump.json> --aplicar`;
   5. rebaixar a conta do ClickUp para o Free.

## Decisões em aberto (Matheus)

- O time precisa de app no celular?
- Algum cliente tem acesso de convidado no ClickUp?
- ~~O histórico antigo (comentários e tempo rastreado) é migrado ou fica só no backup?~~ Fica no ClickUp Free (22/12/2026).
- ~~Para onde vão os Docs do ClickUp?~~ Ficam no ClickUp; o ADS Roadmap continua lendo de lá (22/12/2026).
- ~~O VertaTask deve ganhar lembrete de vencimento e de atraso no Google Chat?~~ Não (22/12/2026).

## Consultas para reconferir

```sql
-- onde a tarefa nasce (listas que existem no ClickUp), últimos 7 dias
select count(*) filter (where exists (select 1 from tarefas_outbox o where o.tarefa_id = i.id and o.operacao = 'criar')) vertatask,
       count(*) filter (where not exists (select 1 from tarefas_outbox o where o.tarefa_id = i.id and o.operacao = 'criar')) clickup
from tarefas_itens i join tarefas_listas l on l.id = i.lista_id
where i.created_at > now() - interval '7 days' and l.clickup_list_id is not null;

-- anexos que ainda são só do ClickUp
select count(*) from tarefas_itens i, jsonb_array_elements(coalesce(i.anexos, '[]')) a where a->>'source' = 'clickup';
```

No ClickUp (CQL, `cu.core.task`): recorrentes abertas nas listas ativas do espaço Clientes =
`is_recurring and status_type <> 'closed' and not is_archived`, com lista e pasta não arquivadas, `home_space_id = 90090377342`.

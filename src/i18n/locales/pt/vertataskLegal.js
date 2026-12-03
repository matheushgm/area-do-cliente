// Páginas públicas do VertaTask para Google Workspace (src/pages/VertaTaskLegal.jsx), exigidas pelo
// Google Workspace Marketplace. Modelo: Política de Privacidade e Termos de Uso da Verta (Drive,
// pasta de políticas), reduzidos ao que o app faz. Variáveis de src/lib/empresa.js.
export default {
  marca: 'VertaTask para Google Workspace',
  atualizado: 'Última atualização: {data}',
  nav: {
    privacidade: 'Privacidade',
    termos: 'Termos de uso',
    suporte: 'Suporte',
  },
  rodape: '{fantasia} · CNPJ {cnpj}',

  privacidade: {
    titulo: 'Política de Privacidade',
    corpo: `## 1. Sobre esta Política

Esta Política explica como a {razao}, inscrita no CNPJ sob o nº {cnpj}, com sede em {endereco}, que atua sob o nome fantasia {fantasia} ("nós"), trata dados no aplicativo **VertaTask para Google Workspace** ("App"), em conformidade com a Lei Geral de Proteção de Dados (Lei nº 13.709/2018, "LGPD").

O App é de uso interno: só pode ser instalado por contas do domínio da empresa e serve para mostrar, no Google Chat e no Google Docs, um resumo das tarefas do VertaTask, o sistema de gestão de tarefas da própria empresa.

## 2. O que o App faz

Quando alguém cola o link de uma tarefa do VertaTask (\`app.revenuelab.com.br/tarefas?tarefa=...\`) numa conversa do Google Chat ou num documento do Google Docs, o Google avisa o App, e o App devolve um card com o título, o status, os responsáveis, o vencimento, a prioridade e as subtarefas da tarefa, com um botão para abri-la no VertaTask.

## 3. Dados que o App recebe do Google

A cada link colado, o Google envia ao App:

- o link colado;
- o idioma da conta de quem colou, para escrever o card em português ou inglês;
- informações sobre a conversa do Chat: o tipo (conversa direta ou espaço) e se ela aceita pessoas de fora da empresa;
- um token assinado pelo Google, que usamos só para confirmar que a chamada veio do Google.

O App **não** lê outras mensagens da conversa, o conteúdo do documento, arquivos do Drive, e-mails, agenda ou contatos.

## 4. Dados que o App mostra

O card mostra dados da própria tarefa no VertaTask (título, status, cliente e lista, responsáveis, vencimento, prioridade e quantidade de subtarefas). Para proteger essas informações:

- tarefas da lista pessoal de alguém nunca aparecem: o card diz apenas "Tarefa privada";
- em conversas com convidados de fora da empresa, quando o Google não informa quem participa da conversa, e no Google Docs (que pode estar compartilhado com pessoas de fora), o card mostra só o título, o status e o botão.

## 5. Como usamos os dados

Usamos os dados recebidos do Google **apenas para montar o card** daquele link. Não guardamos o conteúdo das chamadas. Nossa hospedagem registra informações técnicas (data, endereço da chamada, tipo da conversa e erros) por alguns dias, para segurança e diagnóstico.

Não vendemos dados, não os usamos para publicidade e não treinamos modelos de inteligência artificial com eles.

## 6. Uso Limitado das APIs do Google

O uso e a transferência de informações recebidas das APIs do Google seguem a [Política de Dados do Usuário dos Serviços de API do Google](https://developers.google.com/terms/api-services-user-data-policy) e a [Política de Dados do Usuário das APIs do Google Workspace](https://developers.google.com/workspace/workspace-api-user-data-developer-policy), incluindo os requisitos de Uso Limitado.

## 7. Compartilhamento e transferência internacional

Os dados passam apenas pelos fornecedores necessários para o App funcionar: o Google (Chat, Docs e Workspace), a Vercel (hospedagem) e a Supabase (banco de dados do VertaTask). Eles tratam os dados conforme nossas instruções e suas próprias políticas, e alguns armazenam ou processam dados fora do Brasil; nesses casos, a transferência segue o art. 33 da LGPD.

Podemos compartilhar dados com autoridades quando a lei exigir.

## 8. Segurança

Toda chamada ao App é conferida pela assinatura do Google; chamada sem token válido é recusada. A comunicação é criptografada, e o acesso aos dados do VertaTask segue o princípio do menor privilégio.

## 9. Seus direitos

Nos termos dos arts. 18 e 20 da LGPD, você pode pedir confirmação e acesso aos seus dados, correção, anonimização, bloqueio ou eliminação, informações sobre compartilhamento e revisão de decisões automatizadas. Você também pode apresentar reclamação à Autoridade Nacional de Proteção de Dados (ANPD).

Para deixar de usar o App, desinstale-o no Google Chat (ou peça ao administrador do Workspace). Os dados das tarefas continuam no VertaTask, conforme as regras internas da empresa.

## 10. Alterações

Podemos atualizar esta Política para acompanhar mudanças no App, na lei ou nos fornecedores. A versão vigente fica nesta página, com a data no topo.

## 11. Contato

Encarregado pelo tratamento de dados pessoais: **{dpo}**, pelo e-mail [{emailPrivacidade}](mailto:{emailPrivacidade}).`,
  },

  termos: {
    titulo: 'Termos de Uso',
    corpo: `## 1. Aceite

Estes Termos regem o uso do aplicativo **VertaTask para Google Workspace** ("App"), oferecido pela {razao}, inscrita no CNPJ sob o nº {cnpj}, com sede em {endereco}, que atua sob o nome fantasia {fantasia} ("nós"). Ao instalar ou usar o App, você concorda com estes Termos e com a [Política de Privacidade](/vertatask/privacidade).

## 2. Para quem é o App

O App é de uso interno. Só pode ser instalado e usado por colaboradores da empresa com conta do domínio da empresa no Google Workspace, para trabalhar com as tarefas do VertaTask.

## 3. O que o App faz

Ao colar o link de uma tarefa do VertaTask no Google Chat ou no Google Docs, o App mostra um card com o resumo da tarefa e um botão para abri-la. O App não cria, altera nem apaga tarefas.

## 4. Licença de uso

Concedemos a você uma licença limitada, revogável, não exclusiva e intransferível para usar o App enquanto for colaborador da empresa. Não é permitido copiar, modificar, fazer engenharia reversa ou tentar acessar dados ou partes do App que não estejam disponíveis a você.

## 5. Suas responsabilidades

- As informações das tarefas são confidenciais da empresa e dos clientes dela. Não cole links de tarefas em conversas ou documentos com pessoas de fora sem necessidade.
- Use o App de acordo com as políticas internas da empresa, com as políticas do Google e com a lei.
- Avise o suporte se notar qualquer informação exibida a quem não deveria vê-la.

## 6. Serviços do Google

O App funciona dentro do Google Chat e do Google Docs e depende deles. Mudanças, limites ou indisponibilidade desses serviços podem afetar o App, e o uso deles segue os termos do Google.

## 7. Disponibilidade e garantias

O App é oferecido no estado em que se encontra, sem garantia de funcionamento ininterrupto ou livre de erros. Podemos alterar, suspender ou encerrar o App a qualquer momento, inclusive para corrigir falhas de segurança.

## 8. Limitação de responsabilidade

Na medida permitida pela lei, não respondemos por danos indiretos, lucros cessantes ou perda de dados decorrentes do uso ou da impossibilidade de uso do App.

## 9. Alterações destes Termos

Podemos atualizar estes Termos. A versão vigente fica nesta página, com a data no topo, e continuar usando o App depois de uma alteração significa aceitar a nova versão.

## 10. Lei e foro

Estes Termos são regidos pelas leis do Brasil. Fica eleito o foro da Comarca de Goiânia/GO.

## 11. Contato

Dúvidas sobre estes Termos: [{emailSuporte}](mailto:{emailSuporte}).`,
  },

  suporte: {
    titulo: 'Suporte',
    corpo: `## Como instalar

**Google Chat:** clique em **Novo chat**, busque **VertaTask** e escolha **Instalar aplicativo**. Se o administrador do Workspace já instalou para toda a empresa, não é preciso fazer nada.

**Google Docs:** o mesmo app instalado pelo Google Workspace Marketplace (menu **Extensões → Complementos**) vale para o Docs.

## Como usar

Cole o link de uma tarefa do VertaTask (\`app.revenuelab.com.br/tarefas?tarefa=...\`) numa mensagem do Chat ou num documento do Docs. No Chat, o card aparece abaixo da mensagem; no Docs, o link vira um chip: passe o mouse por cima para ver o resumo.

## O card não apareceu

- Confira se o app está instalado na sua conta do Chat (passo acima).
- O link precisa ser de uma tarefa (com \`?tarefa=\` no endereço).
- Em conversas com pessoas de fora da empresa e no Docs, o card mostra só o título e o status, de propósito.
- Tarefas da sua lista pessoal aparecem como "Tarefa privada".

## Falar com o suporte

Escreva para [{emailSuporte}](mailto:{emailSuporte}) com o link da tarefa, onde você colou (Chat ou Docs) e um print, se possível.`,
  },
}

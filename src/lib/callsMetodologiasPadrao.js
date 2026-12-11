// Metodologias padrão de SDR e Closer que todo projeto vê (análise de calls, editor de metodologia e
// extensão do Chrome). Base: "[SDR] Script de Aplicação" e "Método Rev [1CC] - OFICIAL" do
// sales-coach-ai (10/12/2026), reescritas sem citar a Revenue Lab nem o serviço dela, a pedido do
// Matheus. Não são editáveis: o cliente duplica e adapta (a cópia vira linha de calls_metodologias).
// Ficam em src/ porque api/ também importa (sob `vercel dev` tudo em api/ vira rota).
// Mesmo formato validado por api/_calls_metodologia.js. Os ids são fixos: vão na URL da extensão
// (`?metodologia=`) e na escolha da Nova análise. O texto é conteúdo de vendas, só em português.

const rub = (band1_3, band4_6, band7_8, band9_10) => ({ band1_3, band4_6, band7_8, band9_10 })
const maiuscula = (s) => s.charAt(0).toUpperCase() + s.slice(1)
const desc = (sinais, erros) => ({ sinais: maiuscula(sinais), erros: maiuscula(erros) })

const SDR = {
  id: 'padrao-sdr',
  padrao: true,
  nome: 'SDR — Qualificação e agendamento (padrão)',
  descricao: 'Ligação do SDR com um lead que pediu contato (fundo de funil): conectar, qualificar, mostrar que há o que melhorar e agendar a reunião com os decisores.',
  tipo: 'sdr',
  duracao_ideal_min: 15,
  etapas: [
    {
      id: 'sdr-conexao', nome: 'Conexão', duracao_min: null,
      objetivo: 'Abrir a ligação com simpatia, energia e contexto: quem fala, de onde e por que está ligando.',
      roteiro: [
        '"Oi, [NOME DO LEAD]! Tudo bem? Como você está?"',
        '"Aqui é o [SEU NOME], da [SUA EMPRESA]!"',
        '"Vi que você se interessou em falar com a gente sobre [ASSUNTO DO CONTATO]."',
        '"Te liguei para entender um pouco melhor o seu cenário!"',
      ],
      perguntas: [],
    },
    {
      id: 'sdr-qualificacao', nome: 'Qualificação', duracao_min: null,
      objetivo: 'Mapear a dor principal, o porte, quem decide e a urgência do lead.',
      roteiro: [
        '"Me conta, o que te fez entrar em contato com a gente agora? O que está pegando aí?"',
        '"E me conta um pouco mais: o que vocês fazem hoje e para quem?"',
        '"Existem caminhos diferentes dependendo do momento de cada empresa. Até para eu entender isso: hoje vocês faturam quanto por mês, em média?"',
        '"Hoje a decisão é só sua ou tem mais pessoas que decidem com você?"',
        '"Então hoje um grande gargalo é [PROBLEMA], certo? Resolver isso é prioridade agora?"',
      ],
      perguntas: [
        'O que te fez entrar em contato com a gente agora? O que está pegando aí?',
        'Hoje vocês faturam quanto por mês, em média?',
        'Hoje a decisão é só sua ou tem mais pessoas que decidem com você?',
        'Então hoje um grande gargalo é [PROBLEMA], certo? Resolver isso é prioridade agora?',
      ],
    },
    {
      id: 'sdr-ferida', nome: 'Pontos de melhoria (aperto de ferida)', duracao_min: null,
      objetivo: 'Amplificar o problema e mostrar que há como resolver.',
      roteiro: [
        '"Só para ver se eu entendi: hoje você tem [PROBLEMA(S)], certo?"',
        '"Esses pontos são importantes de melhorar, e pelo que você me contou já vejo algumas oportunidades no seu caso."',
      ],
      perguntas: ['Só para ver se eu entendi: hoje você tem [PROBLEMA(S)], certo?'],
    },
    {
      id: 'sdr-agendamento', nome: 'Agendamento', duracao_min: null,
      objetivo: 'Marcar a reunião, gerando valor no próximo passo e escassez na agenda.',
      roteiro: [
        '"O próximo passo é um diagnóstico personalizado numa reunião por vídeo com [ESPECIALISTA]. A ideia é aprofundar o que conversamos e já te mostrar caminhos concretos para resolver [PROBLEMA]."',
        '"As agendas estão bem cheias, tenho só estes horários:\nDia 01 - Horário X\nDia 02 - Horário Y\nDia 03 - Horário Z\nQual deles encaixa melhor para você?"',
      ],
      perguntas: ['Qual desses horários encaixa melhor para você?'],
    },
    {
      id: 'sdr-decisores', nome: 'Garantindo os decisores', duracao_min: null,
      objetivo: 'Garantir que quem decide vai estar na reunião.',
      roteiro: [
        '"Para essa reunião gerar um direcionamento de verdade e a melhor solução para vocês, é essencial que todas as pessoas que participam da decisão estejam presentes."',
        '"Quando falta alguém importante, quase sempre é preciso marcar outro encontro, e isso atrasa tudo e toma mais tempo de vocês."',
        '"Quem, além de você, precisaria estar presente para aproveitarmos ao máximo essa conversa? Algum sócio, cônjuge ou responsável financeiro?"',
      ],
      perguntas: ['Quem, além de você, precisaria estar presente para aproveitarmos ao máximo essa conversa?'],
    },
    {
      id: 'sdr-confirmacao', nome: 'Confirmação e follow-up', duracao_min: null,
      objetivo: 'Garantir que o lead recebeu a confirmação e vai estar na reunião.',
      roteiro: [
        '"Perfeito, [NOME DO LEAD]! Vou te mandar agora pelo WhatsApp (ou e-mail) a confirmação com o link da reunião e o que for preciso para ela."',
        '"Me confirma que recebeu, por favor?"',
        '"Obrigado pelo seu tempo! Até dia XX às XXh!"',
      ],
      perguntas: ['Me confirma que recebeu, por favor?'],
    },
  ],
  criterios: [
    {
      id: 'sdr-tom', etapa_id: 'sdr-conexao', nome: 'Tom de voz', peso: 1, critico: false,
      ...desc('falar com energia e segurança e contextualizar quem é, de onde é e o motivo da ligação.', 'tom apático, truncado ou inseguro; não dizer claramente quem é, de onde é e por que está ligando.'),
      rubrica: rub(
        'O SDR fala com tom de voz apático, desinteressado ou inseguro, transmitindo falta de confiança. Não contextualiza claramente quem é, de onde é ou o motivo da ligação, deixando o lead confuso. A comunicação é truncada, dificultando a compreensão da mensagem inicial.',
        'O SDR demonstra alguma empolgação, mas o tom de voz oscila ou não é consistente durante a chamada. A contextualização é feita, mas de forma genérica ou pouco envolvente. O motivo da ligação é mencionado, mas sem gerar interesse imediato ou conexão clara com o lead.',
        'O SDR mantém um tom de voz geralmente empolgado e seguro, transmitindo profissionalismo. Contextualiza bem o motivo da ligação, mas há momentos pontuais em que a energia diminui. A introdução é clara e objetiva, mas poderia ser mais cativante.',
        'O SDR usa um tom de voz consistentemente animado e seguro, transmitindo confiança e profissionalismo. Contextualiza de forma impecável quem é, de onde é e o motivo da ligação, gerando conexão imediata e interesse. A comunicação é fluida e envolvente desde o início.',
      ),
    },
    {
      id: 'sdr-dor', etapa_id: 'sdr-qualificacao', nome: 'Descoberta da dor principal', peso: 1, critico: false,
      ...desc('mapear o principal problema do lead hoje.', 'ficar genérico e no campo do desejo, sem mapear exatamente o que está doendo.'),
      rubrica: rub(
        "O SDR não faz perguntas de descoberta ou as faz de forma superficial, sem identificar a dor principal do lead. As perguntas são genéricas e não aprofundam os desafios específicos. A conversa fica no campo do desejo ou de problemas vagos, sem mapear o que realmente 'dói'.",
        'O SDR faz algumas perguntas de descoberta, mas não consegue focar na dor principal. As informações coletadas são insuficientes ou dispersas, misturando problemas reais com desejos superficiais. O mapeamento é parcial, sem clareza sobre o impacto para o lead.',
        'O SDR identifica uma dor relevante, mas deixa de aprofundar seus impactos ou sua prioridade para o lead. O mapeamento é feito, mas ainda há espaço para explorar a gravidade do problema. A pergunta é contextualizada, mas poderia ser mais assertiva.',
        'O SDR mapeia com precisão a principal dor do lead, com perguntas estratégicas e contextualizadas. Identifica o problema exato, diferenciando-o de meros desejos, e aprofunda os detalhes e o impacto da dor, mostrando compreensão aguçada do cenário.',
      ),
    },
    {
      id: 'sdr-porte', etapa_id: 'sdr-qualificacao', nome: 'Mapeamento do faturamento ou porte', peso: 1, critico: false,
      ...desc('levantar o faturamento médio mensal (ou o porte e a capacidade de investimento), contextualizando a pergunta para não soar agressiva.', 'não perguntar, ou perguntar de forma abrupta.'),
      rubrica: rub(
        'O SDR não pergunta sobre faturamento, porte ou capacidade de investimento, ignorando essa informação. A qualificação financeira é negligenciada e não há tentativa de entender o potencial do lead.',
        'O SDR pergunta sobre faturamento ou porte, mas de forma abrupta e sem contexto, soando invasivo. A informação é pedida, mas o lead pode se sentir desconfortável para responder.',
        'O SDR pergunta sobre o faturamento ou porte explicando por que a informação importa. A pergunta é educada e profissional, mas a transição poderia ser mais fluida. O lead entende o propósito.',
        'O SDR mapeia o faturamento ou porte de forma natural e contextualizada, explicando a relevância para indicar o melhor caminho. A pergunta é fluida, não soa agressiva e o lead responde à vontade.',
      ),
    },
    {
      id: 'sdr-decisao', etapa_id: 'sdr-qualificacao', nome: 'Mapeamento de quem decide', peso: 1, critico: false,
      ...desc('descobrir se há sócios ou outras pessoas importantes na decisão.', 'não mapear essa informação.'),
      rubrica: rub(
        'O SDR não pergunta sobre outros decisores, assumindo que o contato atual decide sozinho. A estrutura de decisão é ignorada.',
        'O SDR pergunta sobre decisores de forma superficial ou genérica e não consegue identificar sócios ou pessoas-chave. O mapeamento fica incompleto.',
        'O SDR pergunta se há sócios ou pessoas importantes na decisão e mapeia a maioria dos envolvidos. Falta explorar um pouco mais o papel de cada um.',
        'O SDR mapeia com clareza a estrutura de decisão, identificando todas as pessoas relevantes e garantindo que o próximo passo envolva as pessoas certas.',
      ),
    },
    {
      id: 'sdr-urgencia', etapa_id: 'sdr-qualificacao', nome: 'Mapeamento de urgência e prioridade', peso: 1, critico: false,
      ...desc('confirmar que o problema citado é importante e urgente para o lead.', 'não mapear isso.'),
      rubrica: rub(
        'O SDR não pergunta sobre a urgência e a prioridade do problema, tratando-o como algo de baixa relevância. Não há tentativa de criar senso de urgência.',
        'O SDR tenta mapear a urgência, mas as perguntas são superficiais e não revelam o impacto real nem a necessidade de resolver agora. O problema não é estabelecido como prioridade clara.',
        'O SDR mapeia que o problema é importante, mas falta aprofundar a urgência ou as consequências de não resolvê-lo. O lead entende a importância, mas talvez não a urgência.',
        'O SDR mapeia muito bem a urgência e a prioridade, fazendo o lead reconhecer a importância e a necessidade de resolver logo, conectando o problema a impactos críticos.',
      ),
    },
    {
      id: 'sdr-entendeu', etapa_id: 'sdr-ferida', nome: 'Confirmou que entendeu o problema', peso: 1, critico: false,
      ...desc('retomar o problema do lead com as próprias palavras.', 'não parafrasear, parecendo que não ouviu ou não entendeu o lead.'),
      rubrica: rub(
        'O SDR não parafraseia o problema do lead ou o faz de forma incorreta, demonstrando falta de escuta ativa. O lead percebe que não foi compreendido.',
        'O SDR tenta parafrasear, mas a reformulação é imprecisa ou incompleta, sem capturar toda a dor do lead. A confirmação de entendimento é superficial.',
        'O SDR parafraseia o problema de forma clara e concisa, demonstrando bom entendimento. Falta um toque de personalização ou aprofundamento.',
        'O SDR retoma o problema com as próprias palavras de forma precisa e empática, validando a dor do lead, que se sente plenamente compreendido.',
      ),
    },
    {
      id: 'sdr-oportunidades', etapa_id: 'sdr-ferida', nome: 'Mostrou que há pontos de melhoria', peso: 1, critico: false,
      ...desc('adiantar que há pontos que podem ser melhorados, gerando curiosidade para a reunião.', 'pular direto para o agendamento sem comentar que vê oportunidades.'),
      rubrica: rub(
        'O SDR não menciona que há pontos de melhoria e pula direto para o agendamento. Não gera curiosidade nem expectativa sobre o próximo passo.',
        'O SDR menciona que há pontos de melhoria, mas de forma genérica ou pouco convincente, sem conectar com a dor do lead.',
        'O SDR adianta que há pontos específicos a melhorar, conectando com a dor principal e gerando curiosidade. Faltou um pouco mais de impacto ou personalização.',
        'O SDR adianta de forma estratégica as oportunidades de melhoria, conectadas à dor mapeada, fazendo o lead querer a reunião para saber mais.',
      ),
    },
    {
      id: 'sdr-proximo', etapa_id: 'sdr-agendamento', nome: 'Explicou o próximo passo', peso: 1, critico: false,
      ...desc('gerar valor no próximo passo e no que o lead ganha, criar escassez na agenda e oferecer opções fechadas de horário.', 'não gerar valor no próximo passo, não criar escassez, deixar a agenda em aberto.'),
      rubrica: rub(
        'O SDR menciona o próximo passo de forma burocrática, sem gerar valor. Não cria escassez nem oferece opções fechadas, deixando a decisão toda com o lead.',
        'O SDR menciona o próximo passo, mas o valor é pouco claro. Tenta criar escassez de forma pouco convincente ou sem opções fechadas de horário.',
        'O SDR gera valor no próximo passo e oferece opções de horário, mas a escassez poderia ser mais forte e as opções mais fechadas.',
        'O SDR gera muito valor no próximo passo, com ganhos claros para o lead, cria escassez genuína e conduz com opções fechadas e assertivas de horário.',
      ),
    },
    {
      id: 'sdr-mais-decisores', etapa_id: 'sdr-decisores', nome: 'Garantiu os decisores na reunião', peso: 1, critico: false,
      ...desc('perguntar quem mais precisa estar na reunião, explicando por quê.', 'pular essa etapa.'),
      rubrica: rub(
        'O SDR não pergunta se outros decisores devem participar da reunião e assume que o lead decide sozinho.',
        'O SDR pergunta sobre outros participantes de forma superficial, sem explicar a importância da presença deles.',
        'O SDR pergunta quem mais precisa estar na reunião e explica por quê, mas poderia ser mais persuasivo.',
        'O SDR pergunta de forma proativa e bem contextualizada quem precisa estar presente, garantindo todos os decisores no próximo passo.',
      ),
    },
  ],
}

const CLOSER = {
  id: 'padrao-closer',
  padrao: true,
  nome: 'Closer — Fechamento em uma reunião (padrão)',
  descricao: 'Reunião de vendas conduzida para fechar na própria call: conexão, compromisso, diagnóstico (SPIN), aula, apresentação, ancoragem, investimento e próximo passo.',
  tipo: 'closer',
  duracao_ideal_min: 60,
  etapas: [
    {
      id: 'closer-conexao', nome: 'Conexão e rapport', duracao_min: 4,
      objetivo: 'Quebrar o gelo e entrar na zona de confiança do lead.',
      roteiro: [
        '"Oi, [LEAD]! Como estão as coisas por aí? Muita correria?"',
        '"Vi que você é de [CIDADE], nasceu aí mesmo?" (tempo, cenário, cidade do lead)',
      ],
      perguntas: [],
    },
    {
      id: 'closer-compromisso', nome: 'Compromisso e agenda', duracao_min: 5,
      objetivo: 'Se apresentar, apresentar a empresa, gerar autoridade, combinar a agenda da reunião e o compromisso mútuo.',
      roteiro: [
        '"Parabéns por reservar esse tempo para pensar no seu [NEGÓCIO / PROJETO]."',
        '"O objetivo desta reunião é entender a fundo o seu cenário e os seus desafios e montar juntos um plano de ação."',
        '"Só me apresentando: meu nome é [NOME], trabalho com [ÁREA] há [XX] anos e hoje, na [SUA EMPRESA], ajudamos [PÚBLICO] a [RESULTADO]."',
        '"Já ajudamos [NÚMERO] clientes a [RESULTADO COM NÚMEROS]. Por isso vamos ter esse papo: para encurtar o seu caminho."',
      ],
      perguntas: [
        '"Só para eu entender: hoje as decisões financeiras e de estratégia ficam com você ou passam por mais alguém?"',
        '"Quero combinar uma coisa: vamos analisar juntos o seu momento e, se alguma solução nossa fizer sentido, eu te mostro. Se fizer sentido para você, já começamos o próximo passo hoje. Se não fizer, você me fala que não rola. Combinado?"',
      ],
    },
    {
      id: 'closer-spin', nome: 'SPIN (perguntas)', duracao_min: 10,
      objetivo: 'Mapear o cenário atual, entender o principal problema e implicar na dor.',
      roteiro: [
        '"(S) Me conta a sua história e como está o seu cenário hoje."',
        '"(S) Como vocês lidam hoje com [TEMA QUE A SOLUÇÃO RESOLVE]?"',
        '"(S) Quais números mostram esse cenário hoje? ([MÉTRICA PRINCIPAL])"',
        '"(P) Qual é o principal problema hoje? Por que isso é urgente?"',
        '"(P) O que você já tentou fazer para resolver isso?"',
        '"(P) Onde você está hoje e onde seria excelente estar daqui a 90 dias?"',
        '"(I) Se daqui a 90 dias tudo seguir como está, o que acontece? (receita cai, margem diminui, sobrecarga, oportunidade perdida)"',
        '"(I) Esse é o principal ponto a resolver ou existem outros? De 0 a 10, qual é a prioridade?"',
        '"(N) Se o investimento hoje fosse zero, você começaria hoje?"',
        '"(N) Qual resultado faria você dizer que valeu a pena?"',
      ],
      perguntas: [
        '"(P) Qual é o principal problema hoje? Por que isso é urgente?"',
        '"(N) Qual resultado faria você dizer que valeu a pena?"',
        '"(S) Quais números mostram esse cenário hoje?"',
      ],
    },
    {
      id: 'closer-aula', nome: 'Aula e auditoria', duracao_min: 10,
      objetivo: 'Demonstrar autoridade e gerar valor imediato, adaptando a explicação ao nível de consciência do lead para que ele entenda melhor o problema e avance na decisão.',
      roteiro: [
        'Identificar rápido o nível de maturidade do lead durante o diagnóstico',
        'Evitar explicações genéricas ou padrão',
        'Ensinar algo novo que o cliente ainda não percebeu',
        'Conectar a explicação diretamente com o problema do cliente',
        'Gerar clareza sobre o que está errado (ou faltando)',
        'Não transformar em palestra longa',
        'Fechar com uma conclusão clara de impacto',
      ],
      perguntas: ['"Isso que eu te mostrei faz sentido para você?"'],
    },
    {
      id: 'closer-pitch', nome: 'Apresentação da solução (pitch)', duracao_min: 10,
      objetivo: 'Mostrar a solução que mais se encaixa no contexto do cliente e gerar muito valor.',
      roteiro: [
        'Mostrar que a empresa já resolveu esse mesmo problema para outros clientes',
        'Explicar o diferencial da [SUA EMPRESA]: [O QUE VOCÊS FAZEM QUE OS OUTROS NÃO FAZEM]',
        'Gerar valor com exemplos reais das entregas',
      ],
      perguntas: [
        '"Essa solução que eu te mostrei é o que você também acha que precisa para resolver o problema?"',
        '"O que você mais gostou na solução?"',
        '"Então, tirando o preço, você implementaria essa solução com a gente, certo?"',
      ],
    },
    {
      id: 'closer-ancoragem', nome: 'Ancoragem', duracao_min: 2,
      objetivo: 'Mostrar as outras formas de resolver o problema e quanto elas custam.',
      roteiro: [
        '"Você tem os caminhos X, Y e Z para resolver isso."',
        '"O custo de X é R$..., de Y é R$... e de Z é R$..."',
        '"Ou você pode tentar sozinho, o que também tem um custo e um risco."',
      ],
      perguntas: ['"Se o investimento não fosse um fator, você começaria hoje com a gente?"'],
    },
    {
      id: 'closer-investimento', nome: 'Investimento', duracao_min: 2,
      objetivo: 'Apresentar o investimento com segurança.',
      roteiro: [
        '"Tudo isso que eu te mostrei custa R$..."',
        '"Quero combinar uma coisa: tempo vale mais que dinheiro, porque não volta. Se sairmos daqui sem decisão, os dois lados gastam mais tempo com novas conversas. Decidir antes traz a solução antes."',
        '"Por isso, se você me der o sim e fecharmos agora, faço de R$... por R$... (X% de desconto)."',
      ],
      perguntas: ['"Vale a pena o investimento?"'],
    },
    {
      id: 'closer-proximo', nome: 'Próximo passo', duracao_min: 10,
      objetivo: 'Combinar um próximo passo claro.',
      roteiro: ['"Ótimo! Então o próximo passo é [AÇÃO] no dia [DATA]."'],
      perguntas: ['"Qual é o seu receio? Me conta o que faria você não seguir com a gente."'],
    },
  ],
  criterios: [
    {
      id: 'closer-rapport', etapa_id: 'closer-conexao', nome: 'Conexão e rapport', peso: 1, critico: false,
      ...desc('o lead responde com contexto, explica, sorri, fica menos formal.', 'pular essa etapa e não se conectar com o lead.'),
      rubrica: rub(
        'O vendedor pula a conexão e o rapport, indo direto ao ponto sem estabelecer uma relação. O lead permanece formal, não se abre e não demonstra engajamento.',
        'O vendedor tenta criar conexão, mas de forma superficial ou forçada. O lead responde, mas mantém certa formalidade e o engajamento não é profundo.',
        'O vendedor cria uma boa conexão e o lead se sente à vontade para compartilhar contexto, com abertura e alguma informalidade. Pequenos ajustes aprofundariam a conexão.',
        'O vendedor cria uma conexão excepcional: o lead fica totalmente à vontade, compartilha contexto e explicações detalhadas e demonstra engajamento, com sorrisos e quebra de formalidade.',
      ),
    },
    {
      id: 'closer-agenda', etapa_id: 'closer-compromisso', nome: 'Compromisso e agenda', peso: 1, critico: false,
      ...desc('gerar autoridade no vendedor e na empresa, combinar a agenda da reunião, descobrir quem decide e combinar o compromisso de "sim ou não" ao final.', 'pular a etapa, não gerar autoridade, não descobrir o fluxo de decisão, não combinar o compromisso.'),
      rubrica: rub(
        "O vendedor pula o compromisso e a agenda: não gera autoridade, não identifica quem decide e não combina o 'sim ou não' ao final. A reunião segue sem direção clara.",
        'O vendedor aborda a agenda e o compromisso de forma superficial. A autoridade não é estabelecida, a identificação do decisor é fraca ou o compromisso final não é combinado de forma assertiva.',
        "O vendedor combina a agenda, gera autoridade, identifica o decisor e combina o 'sim ou não' ao final. Pequenos ajustes tornariam a autoridade ou o compromisso mais explícitos.",
        "O vendedor combina a agenda com clareza, gera autoridade inquestionável para si e para a empresa, identifica o decisor de forma proativa e combina explicitamente o 'sim ou não' ao final.",
      ),
    },
    {
      id: 'closer-cenario', etapa_id: 'closer-spin', nome: 'Exploração do cenário atual', peso: 1, critico: false,
      ...desc('perguntar sobre o contexto do cliente, entender o que ele busca e levantar os números básicos.', 'pular para a solução sem entender o cliente, fazer perguntas genéricas demais ("como estão as coisas?"), não aprofundar respostas superficiais, ignorar números básicos.'),
      rubrica: rub(
        'O vendedor pula a exploração do cenário e vai direto para a solução, ou faz perguntas genéricas sem aprofundar. Não busca entender o contexto, os objetivos nem os números básicos do cliente.',
        'O vendedor faz algumas perguntas sobre o cenário, mas não aprofunda as respostas superficiais, deixa pontos importantes de fora ou não conecta as informações num entendimento completo.',
        'O vendedor explora o cenário de forma consistente, entendendo contexto, objetivos e números. Um ou outro ponto poderia ter sido mais aprofundado ou mais bem conectado.',
        'O vendedor explora o cenário de forma completa e estratégica: entende a fundo o contexto, os objetivos e os números do cliente, aprofunda as respostas e conecta as informações.',
      ),
    },
    {
      id: 'closer-problema', etapa_id: 'closer-spin', nome: 'Identificação clara do problema principal', peso: 1, critico: false,
      ...desc('o cliente verbaliza um problema específico, que o vendedor aprofunda sem ficar no genérico.', 'aceitar respostas vagas, não perguntar "por quê?" ou "me explica melhor", assumir o problema sem validar, tratar sintomas e não a causa, deixar vários problemas sem priorizar.'),
      rubrica: rub(
        "O vendedor aceita respostas vagas como 'quero melhorar' sem aprofundar. Não pergunta 'por quê?' ou 'me explica melhor', assume o problema sem validar e trabalha em sintomas, não na causa.",
        'O vendedor tenta aprofundar, mas não leva o cliente a verbalizar um problema específico e claro. Aceita respostas vagas ou não prioriza o problema principal entre vários.',
        'O vendedor identifica o problema principal com clareza, fazendo o cliente verbalizá-lo e aprofundando. Poderia explorar mais as nuances ou garantir que nenhum problema secundário esteja mascarando o principal.',
        "O vendedor identifica o problema principal de forma impecável, levando o cliente a verbalizá-lo e aprofundando de forma cirúrgica. Não aceita respostas vagas e mantém o foco na causa, não nos sintomas.",
      ),
    },
    {
      id: 'closer-tentativas', etapa_id: 'closer-spin', nome: 'Investigação de tentativas anteriores', peso: 1, critico: false,
      ...desc('perguntar o que já foi tentado, identificar frustrações e falhas e usar isso no diagnóstico.', 'não perguntar o que já foi tentado, não explorar por que não deu certo, repetir soluções que já falharam.'),
      rubrica: rub(
        'O vendedor não pergunta o que o cliente já tentou, ignora experiências passadas e perde a chance de gerar contraste. Pode repetir soluções que já falharam.',
        'O vendedor pergunta superficialmente sobre tentativas anteriores, mas não aprofunda por que não deram certo nem usa isso para gerar contraste e valor.',
        'O vendedor investiga as tentativas anteriores, identifica frustrações e falhas e usa isso no diagnóstico. Poderia usar de forma mais estratégica para posicionar a solução.',
        'O vendedor investiga de forma proativa as tentativas anteriores e por que falharam, e usa isso para aprofundar o diagnóstico, gerar contraste e posicionar a solução.',
      ),
    },
    {
      id: 'closer-numeros', etapa_id: 'closer-spin', nome: 'Clareza de números e metas', peso: 1, critico: false,
      ...desc('números atuais, meta para 90 dias e a diferença entre o atual e o desejado.', 'não perguntar números, aceitar respostas vagas ("estamos crescendo"), não comparar o atual com o desejado, não usar os números para gerar urgência.'),
      rubrica: rub(
        "O vendedor não pergunta números, aceita respostas vagas como 'estamos crescendo' e não compara o cenário atual com o desejado. Não quantifica o problema.",
        'O vendedor pergunta alguns números, mas não obtém clareza sobre os números atuais ou as metas. A comparação entre o atual e o desejado é superficial.',
        'O vendedor busca os números atuais e a meta para 90 dias e compara o atual com o desejado. Poderia obter dados mais precisos ou usá-los melhor para gerar urgência.',
        'O vendedor obtém clareza total dos números atuais, da meta para 90 dias e da distância entre os dois, e usa esses números para quantificar o problema e gerar urgência.',
      ),
    },
    {
      id: 'closer-implicacao', etapa_id: 'closer-spin', nome: 'Implicação da dor', peso: 1, critico: true,
      ...desc('perguntar o que acontece se nada mudar e o cliente verbalizar consequências reais (perda de receita, estagnação, sobrecarga, risco).', 'não perguntar sobre consequências, não tensionar o cenário, ir para o pitch cedo demais, deixar o cliente confortável com o problema.'),
      rubrica: rub(
        'O vendedor não pergunta o que acontece se nada mudar e aceita o problema sem gerar impacto emocional. Vai para o pitch cedo demais e deixa o cliente confortável com o problema.',
        'O vendedor pergunta superficialmente sobre as consequências, mas não leva o cliente a verbalizar consequências reais. A tensão é parcial e o cliente não sente a urgência.',
        'O vendedor implica a dor de forma eficaz: pergunta o que acontece se nada mudar e o cliente verbaliza consequências reais. Poderia tensionar mais ou conectar a riscos mais profundos.',
        'O vendedor implica a dor de forma forte: o cliente verbaliza consequências reais e profundas, e o vendedor tensiona o cenário, conectando o problema a riscos reais e gerando necessidade de mudança.',
      ),
    },
    {
      id: 'closer-prioridade', etapa_id: 'closer-spin', nome: 'Validação de prioridade', peso: 1, critico: false,
      ...desc('perguntar a prioridade (0 a 10), validar se é o principal problema e não seguir com um problema secundário.', 'não validar a prioridade, não diferenciar "importante" de "urgente", avançar na venda sem clareza de prioridade.'),
      rubrica: rub(
        "O vendedor não valida a prioridade, assume que o problema é importante e não diferencia 'importante' de 'urgente', avançando sem clareza.",
        'O vendedor tenta validar a prioridade, mas de forma superficial ou sem levar o cliente a dar uma nota clara (0 a 10). Fica a dúvida se é mesmo o principal problema.',
        'O vendedor valida a prioridade, pede a nota de 0 a 10 e confirma que é o principal desafio. Pequenos ajustes deixariam o cliente 100% alinhado com a urgência.',
        'O vendedor valida a prioridade de forma assertiva, com a nota de 0 a 10, e garante que o problema é o principal e o mais urgente, evitando seguir com problemas secundários.',
      ),
    },
    {
      id: 'closer-consciencia', etapa_id: 'closer-aula', nome: 'Identificação do nível de consciência', peso: 1, critico: false,
      ...desc('adaptar a explicação ao nível do cliente, sem linguagem avançada para iniciante nem o básico para quem já sabe.', 'tratar todos os leads iguais, explicação padrão, técnica demais para leigo ou simples demais para quem é avançado.'),
      rubrica: rub(
        'O vendedor trata todos os leads da mesma forma, com explicação padrão que não se adequa ao nível do cliente: linguagem avançada para iniciantes ou o básico para quem já sabe.',
        'O vendedor tenta adaptar a explicação, mas não capta todos os sinais do cliente. Em alguns momentos fica técnico demais ou simples demais.',
        'O vendedor adapta a explicação ao nível do cliente na maior parte do tempo, percebendo os sinais de maturidade. Em alguns momentos a adaptação poderia ser mais precisa.',
        'O vendedor identifica com precisão o nível de consciência do cliente e adapta linguagem e profundidade, reagindo aos sinais do cliente durante toda a explicação.',
      ),
    },
    {
      id: 'closer-contexto', etapa_id: 'closer-aula', nome: 'Explicação ligada ao contexto do cliente', peso: 1, critico: false,
      ...desc('usar informações da própria call e conectar com o problema citado, com lógica aplicável ao cliente.', 'aula genérica, ignorar o que foi levantado no SPIN, exemplos desconectados da realidade do cliente, discurso decorado.'),
      rubrica: rub(
        "O vendedor dá uma 'aula' genérica, com exemplos desconectados da realidade do cliente, ignorando o que foi levantado na call. Repete um discurso decorado.",
        'O vendedor tenta conectar a explicação ao contexto do cliente, mas os exemplos são genéricos ou a conexão com a dor principal é superficial.',
        'O vendedor adequa a explicação ao contexto, usando informações da call e conectando com os problemas citados. Poderia aprofundar a lógica aplicada ao caso do cliente.',
        'O vendedor adequa a explicação de forma brilhante, usando o que foi levantado na call e trazendo uma lógica personalizada e aplicável ao cliente, sem exemplos genéricos.',
      ),
    },
    {
      id: 'closer-didatica', etapa_id: 'closer-aula', nome: 'Clareza na explicação (didática)', peso: 1, critico: false,
      ...desc('linguagem clara e objetiva, estrutura lógica (início, meio e fim) e o cliente demonstra entender.', 'explicação confusa, jargões sem contexto, falar rápido demais, perder o cliente.'),
      rubrica: rub(
        'O vendedor explica de forma confusa, usa jargões sem contexto, fala rápido demais ou não estrutura o raciocínio. O cliente não entende.',
        'O vendedor tenta ser claro, mas em alguns momentos fica confuso ou usa jargões sem explicar. O cliente tem dificuldade de acompanhar em certos pontos.',
        'O vendedor explica com clareza e boa estrutura e o cliente entende. Em raros momentos um termo poderia ter sido mais bem explicado.',
        'O vendedor explica com clareza e didática impecáveis, linguagem objetiva e estrutura lógica, e o cliente absorve a mensagem com facilidade.',
      ),
    },
    {
      id: 'closer-insight', etapa_id: 'closer-aula', nome: 'Geração de insight (valor percebido)', peso: 1, critico: false,
      ...desc('algo novo é apresentado, o cliente reage com entendimento ou surpresa e passa a enxergar a causa real.', 'falar o óbvio, repetir o que o cliente já sabe, não mudar a percepção do problema.'),
      rubrica: rub(
        'O vendedor fala o óbvio ou repete o que o cliente já sabe. Não há mudança de percepção sobre o problema nem valor real.',
        'O vendedor tenta gerar insights, mas eles são superficiais e não mudam a percepção do cliente de forma significativa.',
        'O vendedor gera insights relevantes que mudam a percepção do cliente sobre o problema; o cliente reage com entendimento ou surpresa. Poderia aprofundar mais.',
        'O vendedor gera insights fortes: o cliente reage com surpresa e entendimento profundo e passa a ver o problema e a causa real de outro jeito.',
      ),
    },
    {
      id: 'closer-causa', etapa_id: 'closer-aula', nome: 'Direcionamento para a causa raiz', peso: 1, critico: false,
      ...desc('sair do sintoma, apontar a causa e estruturar a lógica do problema.', 'ficar preso no sintoma, aceitar a explicação superficial do cliente, não organizar o problema com clareza.'),
      rubrica: rub(
        'O vendedor fica preso no sintoma, não aprofunda a análise e aceita a explicação superficial do cliente. Não estrutura a causa do problema.',
        'O vendedor tenta chegar à causa raiz, mas a análise é superficial e não sai totalmente do sintoma.',
        'O vendedor leva a conversa à causa raiz, aponta a origem do problema e estrutura a lógica. Poderia aprofundar ou conectar melhor com outros pontos.',
        'O vendedor leva a conversa à causa raiz de forma brilhante, com uma lógica clara e acionável que o cliente ainda não tinha percebido.',
      ),
    },
    {
      id: 'closer-objetividade', etapa_id: 'closer-aula', nome: 'Controle da duração e objetividade', peso: 1, critico: false,
      ...desc('explicação objetiva, sem virar palestra, respeitando o tempo e o ritmo da reunião.', 'aula longa, falar demais e perder a atenção, fugir do foco, perder o momento de avançar.'),
      rubrica: rub(
        'O vendedor transforma a reunião numa palestra longa, fala demais, foge do foco e perde o momento de avançar.',
        'O vendedor tenta ser objetivo, mas se estende em algumas explicações ou foge do foco. O ritmo é irregular.',
        'O vendedor é objetivo, respeita o tempo e mantém o ritmo. Em raros momentos poderia ser mais conciso.',
        'O vendedor controla a duração de forma impecável, com explicações concisas e focadas, ritmo dinâmico e cada minuto direcionado ao fechamento.',
      ),
    },
    {
      id: 'closer-ponte', etapa_id: 'closer-aula', nome: 'Conexão com o próximo passo', peso: 1, critico: false,
      ...desc('criar a lógica para a próxima etapa, preparar o terreno para a apresentação e aumentar o valor percebido.', 'explicar sem conectar com a solução, deixar a explicação solta, não preparar o cliente para a apresentação.'),
      rubrica: rub(
        "O vendedor explica sem conectar com a solução e não prepara o cliente para a apresentação. A explicação fica 'solta'.",
        'O vendedor tenta conectar a explicação com o próximo passo, mas a lógica não é clara ou a transição é abrupta.',
        'O vendedor cria uma lógica clara para a próxima etapa e prepara o terreno para a apresentação. A transição poderia ser mais fluida.',
        'O vendedor conecta cada ponto da explicação com a solução e prepara a apresentação de forma estratégica; o cliente fica aberto e pronto para a proposta.',
      ),
    },
    {
      id: 'closer-entregas', etapa_id: 'closer-pitch', nome: 'Exemplificou as entregas da solução', peso: 1, critico: false,
      ...desc('mostrar exemplos e evidências reais das entregas, como a solução funciona na prática.', 'só ler o material, sem exemplificar.'),
      rubrica: rub(
        "O vendedor só lê o material ou descreve a solução de forma genérica, sem exemplos práticos nem evidências das entregas. Não mostra como funciona 'por dentro'.",
        'O vendedor tenta exemplificar, mas os exemplos são superficiais, pouco claros ou desconectados do cenário do cliente.',
        "O vendedor mostra exemplos das entregas e como a solução funciona 'por dentro', mas poderia personalizar mais para o contexto do cliente.",
        'O vendedor exemplifica as entregas de forma clara e impactante, com exemplos práticos e evidências conectadas às necessidades do cliente, gerando alto valor percebido.',
      ),
    },
    {
      id: 'closer-diferencial', etapa_id: 'closer-pitch', nome: 'Deixou claro o diferencial da empresa', peso: 1, critico: false,
      ...desc('deixar claro por que a solução é diferente das outras do mercado.', 'se colocar na vala comum do mercado, como "mais um fornecedor".'),
      rubrica: rub(
        "O vendedor não explica o diferencial ou se coloca na vala comum do mercado. O cliente não percebe o que torna a solução única.",
        "O vendedor tenta explicar o diferencial, mas de forma superficial ou pouco convincente. O cliente ainda vê a empresa como 'mais uma'.",
        'O vendedor explica o diferencial com clareza. Poderia reforçar com mais evidências ou conectar melhor com a dor do cliente.',
        'O vendedor deixa o diferencial claro, contundente e memorável; o cliente entende o que torna a empresa diferente e por que isso importa para ele.',
      ),
    },
    {
      id: 'closer-encaixe', etapa_id: 'closer-pitch', nome: 'Reforço de encaixe', peso: 1, critico: false,
      ...desc('perguntar o que o cliente mais gostou na solução, para ele mesmo reforçar o valor.', 'não perguntar o que o cliente mais gostou.'),
      rubrica: rub(
        'O vendedor não pergunta o que o cliente mais gostou na solução e perde a chance de o próprio cliente reforçar o valor.',
        'O vendedor pergunta o que o cliente mais gostou, mas de forma superficial ou fora de hora, sem gerar uma resposta clara.',
        'O vendedor pergunta diretamente o que o cliente mais gostou e o cliente reforça os pontos positivos. Poderia aprofundar a resposta ou ligá-la ao próximo passo.',
        'O vendedor pergunta de forma estratégica o que o cliente mais gostou, o cliente verbaliza o valor percebido e o encaixe da solução fica consolidado.',
      ),
    },
    {
      id: 'closer-ancorou', etapa_id: 'closer-ancoragem', nome: 'Ancoragem de valor', peso: 1, critico: false,
      ...desc('mostrar quanto custa resolver isso de outras formas, ou quanto valeria cada parte da solução cobrada à parte.', 'pular a etapa e apresentar o preço sem âncora.'),
      rubrica: rub(
        "O vendedor pula a ancoragem e apresenta o preço sem contexto: não mostra o custo das alternativas nem o valor de cada parte da solução. O preço parece 'solto'.",
        'O vendedor tenta ancorar, mas a âncora é fraca, pouco convincente ou desconectada do cenário do cliente.',
        'O vendedor faz uma ancoragem eficaz, com o custo das alternativas ou o valor das partes da solução. Poderia ser mais forte ou mais personalizada.',
        'O vendedor faz uma ancoragem impecável e conectada ao cenário do cliente, justificando o investimento e aumentando muito o valor percebido.',
      ),
    },
    {
      id: 'closer-preco', etapa_id: 'closer-investimento', nome: 'Confiança no valor', peso: 1, critico: false,
      ...desc('apresentar o preço com confiança e deixar o silêncio depois do valor.', 'demonstrar insegurança no preço, encher o silêncio depois do valor com justificativas.'),
      rubrica: rub(
        'O vendedor demonstra insegurança ao apresentar o preço, hesita ou não deixa o silêncio depois do valor.',
        'O vendedor apresenta o preço, mas sem total confiança, ou preenche o silêncio com justificativas desnecessárias.',
        'O vendedor apresenta o preço com confiança e deixa o silêncio para o cliente processar. Em raros momentos quebra o silêncio sem necessidade.',
        'O vendedor apresenta o preço com total convicção e mantém o silêncio estratégico depois do valor, sem qualquer sinal de insegurança.',
      ),
    },
    {
      id: 'closer-passo', etapa_id: 'closer-proximo', nome: 'Próximo passo claro', peso: 1, critico: false,
      ...desc('sair da reunião com um próximo passo combinado.', 'não combinar o próximo passo e deixar solto.'),
      rubrica: rub(
        'O vendedor não combina um próximo passo e a reunião termina sem direção. O cliente sai sem saber o que acontece depois.',
        'O vendedor tenta combinar um próximo passo, mas ele fica vago, condicional ou sem compromisso claro do cliente.',
        'O vendedor combina um próximo passo claro e acionável, com compromisso do cliente. Poderia ser mais específico.',
        'O vendedor combina um próximo passo específico, com data e compromisso explícito do cliente, que entende exatamente o que acontece em seguida.',
      ),
    },
  ],
}

export const METODOLOGIAS_PADRAO = [SDR, CLOSER]
export const PADRAO_POR_TIPO = { sdr: SDR, closer: CLOSER }
export const ehPadrao = (id) => METODOLOGIAS_PADRAO.some((m) => m.id === id)
export const metodologiaPadrao = (id) => METODOLOGIAS_PADRAO.find((m) => m.id === id) || null

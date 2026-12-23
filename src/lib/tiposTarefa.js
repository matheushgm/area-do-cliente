// Tipo de tarefa → departamento → pessoa do squad. Sem imports: também roda na /api (ata de reunião pela IA).

export const TIPO_PARA_DEPARTAMENTO = {
  'Criação de Arte Estática':     'Designer',
  'Criação de Landing Page':      'Web Designer',
  'Relatório':                    'Gestor de tráfego',
  'Edição de vídeo':              'Designer',
  'Integração':                   'Tecnologia',
  'Copy de anúncio':              'Copywriter',
  'Copy de Landing Page':         'Copywriter',
  'Estratégia':                   'Estrategista',
  'Traqueamento':                 'Tecnologia',
  'Reunião':                      'Account Manager',
  'Preenchimento de resultado':   'Gestor de tráfego',
  'Otimização':                   'Gestor de tráfego',
  'Subir Criativo':               'Gestor de tráfego',
  'Criar Campanha':               'Gestor de tráfego',
  'Gravação de vídeo':            'Designer',
  'Fotografia':                   'Designer',
  'Edição de fotografia':         'Designer',
  'Mídia Offline':                'Designer',
  'Motion design':                'Designer',
  'Projeto de identidade visual': 'Designer',
  'Branding (estratégia)':        'Estrategista',
}

// Departamento da tarefa (DEPARTAMENTOS em src/lib/tarefas.js) → nome usado em
// squads.department_assignments, quando os dois divergem.
export const DEPARTAMENTO_ALIAS_SQUAD = { 'Tecnologia': 'Automação / Integração' }

/** Id da pessoa que o squad designou ao departamento, ou null. */
export function pessoaDoDepartamento(squad, departamento) {
  const asg = squad?.department_assignments || {}
  return asg[departamento] || asg[DEPARTAMENTO_ALIAS_SQUAD[departamento]] || null
}

const ehCliente = (v) => String(v || '').trim().toLowerCase() === 'cliente'

/**
 * Tarefa aguardando o cliente: responsável é o usuário "Cliente" (perfil ou
 * usuário do ClickUp sem perfil), ou departamento "Cliente", ou tag "cliente".
 * `nomePorId` traduz os ids de perfil em responsaveis para nomes.
 */
export const dependeDoCliente = (t, nomePorId = new Map()) =>
  (t.responsaveis || []).some((id) => ehCliente(nomePorId.get(id)))
  || (t.responsaveis_extra || []).some((x) => ehCliente(x?.nome))
  || (t.departamento || []).some(ehCliente)
  || (t.tags || []).some(ehCliente)

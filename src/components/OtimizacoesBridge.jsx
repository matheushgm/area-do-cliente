// Ponte entre o dashboard de tráfego e a Central de Otimizações.
//
// O dashboard é um viewer HTML estático (public/dash-teste/viewer.html) que roda
// num iframe da mesma origem e não tem acesso ao que o app já sabe: o usuário,
// os projetos, os squads e quem tem ClickUp vinculado. Aceitar uma sugestão
// depende de tudo isso (cria a atividade no ClickUp do cliente, no responsável
// do squad), então o viewer chama estas funções em `window.parent` em vez de
// reimplementar o fluxo. Assim aceitar/recusar/reabrir no dashboard é o MESMO
// código da página /otimizacoes. Sem a ponte (viewer aberto direto, link
// compartilhado) o painel do dashboard fica só de leitura.
import { useEffect } from 'react'
import { useApp } from '../context/AppContext'
import { supabase } from '../lib/supabase'
import { gravarArquivadas, gravarComentario, gravarPatch, linhaDecisao, patchAprovar, patchDispensarGravacao, patchReprovar, patchTarefa } from '../hooks/useSugestoesGlobais'
import { aceitarComTarefa, criarTarefaDaSugestao } from '../lib/aceitarSugestao'
import { t } from '../i18n'

// O que o painel precisa saber da tarefa criada (o resto fica no registro).
const resumoTarefa = (t, titulo) => (t ? { titulo, responsavel: t.responsavel, data: t.data, url: t.url, aviso: t.aviso || null } : null)

export default function OtimizacoesBridge() {
  const { user, projects, squads, teamMembers } = useApp()

  // Reregistra quando o contexto muda, assim a ponte sempre enxerga o valor novo.
  useEffect(() => {
    const projetoDe = (id) => (projects || []).find((p) => p.id === id)
    const ctxTarefa = () => ({ squads, teamMembers, user, config: null })

    async function gravar(sug, status, { motivo = null, extra = {} } = {}) {
      const row = linhaDecisao(sug, status, { projectId: sug.projectId, user, motivo, extra })
      const { data, error } = await supabase
        .from('projeto_sugestoes')
        .upsert(row, { onConflict: 'project_id,chave' })
        .select()
        .single()
      if (error) throw new Error(error.message)
      return data
    }

    const api = {
      versao: 2,

      /** Aceita: cria a atividade no ClickUp e grava a decisão (entra na fila da automação). */
      async aceitar(sug) {
        const { tarefa, erroTarefa, decisao, agente } = await aceitarComTarefa({
          sug, projeto: projetoDe(sug.projectId), ctx: ctxTarefa(), gravarDecisao: gravar,
        })
        return { decisao, tarefa: resumoTarefa(tarefa, sug.titulo), erroTarefa, agente: !!agente }
      },

      /** Recusa com motivo (obrigatório, fica no histórico). */
      async recusar(sug, motivo) {
        if (!String(motivo || '').trim()) throw new Error(t('ui.otimizacao.informeMotivo'))
        return { decisao: await gravar(sug, 'recusada', { motivo: String(motivo).trim() }) }
      },

      /** Nova tentativa de criar a tarefa de uma decisão aceita que ficou sem ela. */
      async criarTarefa(decisao) {
        // Gravação de topo: título e texto vêm do que o agente deixou no pedido, como na aba Fazer.
        const g = decisao.execucao_log?.gravar
        const sug = { ...(decisao.payload || {}), projectId: decisao.project_id, titulo: g?.titulo || decisao.titulo || decisao.payload?.titulo, ...(g && { descricao: `${g.acao}\n\n${g.motivo}` }) }
        const tarefa = await criarTarefaDaSugestao({ sug, projeto: projetoDe(decisao.project_id), ...ctxTarefa() })
        const nova = await gravarPatch(decisao.id, patchTarefa(decisao, tarefa))
          .catch((e) => { throw new Error(t('ui.otimizacao.tarefaCriada', { erro: e.message, url: tarefa.url })) })
        return { decisao: nova, tarefa: resumoTarefa(tarefa, sug.titulo) }
      },

      /** Pedido que o agente mandou para aprovação (aba Aprovar) ou item já na fila dele. */
      async aprovar(decisao, escolha, vista) { return { decisao: await gravarPatch(decisao.id, patchAprovar(user, decisao, escolha, null, vista)) } },
      async dispensarGravacao(decisao) { return { decisao: await gravarPatch(decisao.id, patchDispensarGravacao(user, decisao)) } },
      async reprovar(decisao, motivo) {
        if (!String(motivo || '').trim()) throw new Error(t('ui.otimizacao.informeMotivo'))
        return { decisao: await gravarPatch(decisao.id, patchReprovar(user, String(motivo).trim())) }
      },
      /** Pedidos e falhas que a regra não sugere mais saem da lista (ficam no histórico). */
      async arquivar(ids, motivo) { return { decisoes: await gravarArquivadas(user, ids, motivo) } },
      async comentar(projectId, chave, texto) { return { comentario: await gravarComentario(user, projectId, chave, texto) } },

      /**
       * Pedido de negativa feito na aba Termos do dashboard: uma decisão por termo e
       * campanha, já aceita e na fila do agente (regra google:negativar_termo, modo auto).
       * Sem tarefa no ClickUp: quem executa é o gestor de tráfego do Escritório.
       */
      async negativar(sugs = []) {
        const decisoes = []
        for (const sug of sugs) decisoes.push(await gravar(sug, 'aceita'))
        return { decisoes }
      },

      /**
       * Pedido de pausa feito na tabela de anúncios do dashboard (Meta): uma decisão já
       * aceita e na fila do agente (regra meta:ad_pausar, modo auto). Sem tarefa no
       * ClickUp: o gestor de tráfego do Escritório pausa no Meta em até ~2 min.
       */
      async pausar(sug) {
        return { decisao: await gravar(sug, 'aceita') }
      },

      /** Apaga a decisão: a sugestão volta a aparecer se a regra ainda valer. */
      async reabrir(decisao) {
        const { error } = await supabase.from('projeto_sugestoes').delete().eq('id', decisao.id)
        if (error) throw new Error(error.message)
      },
    }

    window.__rlOtimizacoes = api
    return () => { if (window.__rlOtimizacoes === api) delete window.__rlOtimizacoes }
  }, [user, projects, squads, teamMembers])

  return null
}

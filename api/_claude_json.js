// Chamada à Claude API com saída em JSON garantida (structured outputs), usada pela análise de
// calls (api/calls-analise-public.js) e pela geração de rubricas (api/calls-metodologia.js).
// Sempre em stream: resposta longa sem stream arrisca a conexão cair parada.
// Devolve { ok: true, texto } ou { ok: false, codigo }, com os códigos que a tela traduz:
// sobrecarga, anthropic_<status>, stream_<tipo>, recusa, max_tokens.
export async function claudeJson({ model, system, user, schema, maxTokens = 32000, effort = 'high' }) {
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'x-api-key': process.env.ANTHROPIC_API_KEY,
      'anthropic-version': '2023-06-01',
      // Recusa do classificador de segurança: a API refaz no modelo de reserva, no mesmo stream.
      'anthropic-beta': 'server-side-fallback-2026-07-01',
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      model,
      max_tokens: maxTokens,
      system,
      messages: [{ role: 'user', content: user }],
      output_config: { effort, format: { type: 'json_schema', schema } },
      fallbacks: 'default',
      stream: true,
    }),
  })
  if (!r.ok || !r.body) {
    console.error('[claudeJson] anthropic', r.status, (await r.text().catch(() => '')).slice(0, 300))
    return { ok: false, codigo: r.status === 429 || r.status === 529 ? 'sobrecarga' : `anthropic_${r.status}` }
  }

  // SSE: junta os text_delta (o JSON da resposta). Depois de uma recusa no meio, o modelo de
  // reserva continua o mesmo texto, então concatenar tudo dá o JSON inteiro.
  const reader = r.body.getReader()
  const dec = new TextDecoder()
  let buffer = ''
  let texto = ''
  let stopReason = null
  let erroStream = null
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    buffer += dec.decode(value, { stream: true })
    let corte
    while ((corte = buffer.indexOf('\n\n')) >= 0) {
      const evento = buffer.slice(0, corte)
      buffer = buffer.slice(corte + 2)
      const dado = evento.split('\n').find((l) => l.startsWith('data:'))
      if (!dado) continue
      let ev
      try { ev = JSON.parse(dado.slice(5)) } catch { continue }
      if (ev.type === 'content_block_delta' && ev.delta?.type === 'text_delta') texto += ev.delta.text
      else if (ev.type === 'message_delta' && ev.delta?.stop_reason) stopReason = ev.delta.stop_reason
      else if (ev.type === 'error') erroStream = ev.error?.type || 'erro'
    }
  }

  if (erroStream) return { ok: false, codigo: erroStream === 'overloaded_error' ? 'sobrecarga' : `stream_${erroStream}` }
  if (stopReason === 'refusal') return { ok: false, codigo: 'recusa' }
  if (stopReason === 'max_tokens') return { ok: false, codigo: 'max_tokens' }
  return { ok: true, texto }
}

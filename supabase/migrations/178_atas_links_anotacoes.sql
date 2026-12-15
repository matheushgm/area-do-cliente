-- Anotações do Gemini guardadas com a ata, para usar na íntegra (15/12/2026, pedido do Matheus).
--   meeting_transcricoes.anotacoes  texto do documento das anotações (nulo = não houve ou não deu para ler)
--   meet_reunioes.anotacoes/links   o mesmo, enquanto a reunião espera alguém escolher o cliente;
--                                   links = { documentos: [{ tipo, url }], gravacao: url | null }
-- Na ata, o vídeo vai em recording_url e os documentos em ia.documentos (só o time vê `ia`).
alter table public.meeting_transcricoes add column if not exists anotacoes text;
alter table public.meet_reunioes
  add column if not exists anotacoes text,
  add column if not exists links jsonb;

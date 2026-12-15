-- Ata de reunião preenchida pela IA a partir da transcrição (14/12/2026, pedido do Matheus).
--
-- meeting_minutes ganha:
--   status  'rascunho' (gerada pela IA, ninguém revisou) | 'revisada' (padrão: toda ata antiga e as feitas à mão)
--   origem  'manual' | 'transcricao' (colada ou em arquivo no editor) | 'meet' (busca automática do Meet)
--   ia      o que a IA devolveu, para comparar com a versão revisada: { modelo, gerada_em, mudancas[] }
-- Cada item de next_actions pode ganhar `tarefa_id` (tarefas_itens), gravado pelo "Criar tarefas".
--
-- A transcrição fica em tabela à parte, nunca em meeting_minutes: o portal (api/portal.js) e a lista
-- do módulo leem meeting_minutes com select=*, e o cliente não vê a transcrição.
--
-- meet_reunioes e meet_dominios são da busca automática (api/_meet_varrer.js) e só a chave de serviço
-- lê e grava (RLS ligada sem policies): guardam transcrição de reunião ainda sem cliente.

alter table public.meeting_minutes
  add column if not exists status text not null default 'revisada' check (status in ('rascunho', 'revisada')),
  add column if not exists origem text not null default 'manual' check (origem in ('manual', 'transcricao', 'meet')),
  add column if not exists ia jsonb;

create table if not exists public.meeting_transcricoes (
  minute_id   uuid primary key references public.meeting_minutes(id) on delete cascade,
  project_id  uuid not null references public.projects_v2(id) on delete cascade,
  texto       text not null,
  fonte       text not null default 'manual' check (fonte in ('manual', 'meet')),
  created_at  timestamptz not null default now()
);

alter table public.meeting_transcricoes enable row level security;

-- Mesmas regras da meeting_minutes: admin, ou membro do squad do projeto.
create policy meeting_transcricoes_admin on public.meeting_transcricoes for all
  using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  with check ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');
create policy meeting_transcricoes_member on public.meeting_transcricoes for all
  using (exists (select 1 from public.projects_v2 p where p.id = meeting_transcricoes.project_id and p.squad is not null and public.is_squad_member(p.squad)))
  with check (exists (select 1 from public.projects_v2 p where p.id = meeting_transcricoes.project_id and p.squad is not null and public.is_squad_member(p.squad)));

-- Uma linha por reunião do Meet vista pela busca (conferenceRecords/… é único: a busca roda de novo
-- sem duplicar). status:
--   aguardando      transcrição ainda não ficou pronta (tenta de novo na próxima rodada, até 24 h)
--   sem_transcricao ninguém ligou a transcrição, ou passou de 24 h sem ficar pronta
--   interna         só gente do domínio e título sem nome de cliente: não vira ata
--   sem_cliente     transcrição pronta, cliente não identificado: alguém do time escolhe na tela de atas
--   ata             ata criada (minute_id)
--   erro            falhou ao gerar (erro); tenta de novo até 3 vezes
create table if not exists public.meet_reunioes (
  id                 uuid primary key default gen_random_uuid(),
  conferencia        text not null unique,
  codigo             text,
  organizador_id     uuid references public.profiles(id) on delete set null,
  organizador_email  text,
  titulo             text,
  inicio             timestamptz,
  fim                timestamptz,
  convidados         jsonb not null default '[]',
  project_id         uuid references public.projects_v2(id) on delete set null,
  minute_id          uuid references public.meeting_minutes(id) on delete set null,
  status             text not null default 'aguardando'
                     check (status in ('aguardando', 'sem_transcricao', 'interna', 'sem_cliente', 'ata', 'erro')),
  transcricao        text,
  erro               text,
  tentativas         int not null default 0,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index if not exists meet_reunioes_status_idx on public.meet_reunioes (status, fim desc);
alter table public.meet_reunioes enable row level security;

-- Domínio de e-mail de convidado → cliente. Aprendido quando alguém do time escolhe o cliente de uma
-- reunião sem cliente; gmail.com e afins nunca entram (api/_meet.js, DOMINIOS_GENERICOS).
create table if not exists public.meet_dominios (
  dominio     text primary key,
  project_id  uuid not null references public.projects_v2(id) on delete cascade,
  created_at  timestamptz not null default now()
);
alter table public.meet_dominios enable row level security;

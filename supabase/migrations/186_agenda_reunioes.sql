-- Reuniões do Google Agenda de cada pessoa do time, para o VertaTask (Minhas tarefas e Colaboradores).
-- Pedido do Matheus em 21/12/2026. Quem grava é api/agenda.js (chave de serviço), lendo a agenda de cada
-- perfil ativo com google_chat_id pela conta de serviço do GCHAT_SA_KEY (a mesma delegação para o domínio da
-- busca do Meet, escopo calendar.events.readonly, já aprovada no Admin Console). Janela: hoje e os próximos
-- 7 dias, regravada a cada leitura (o que sumiu da agenda some daqui).
--
-- Evento particular ou confidencial chega sem título e sem links (privado = true): o time vê só "Ocupado".
-- O usuário "só VertaTask" não lê nada (as políticas restritivas da migration 142 entram sozinhas).

create table if not exists public.agenda_reunioes (
  id text primary key,                         -- '<profile_id>:<id do evento>'
  profile_id uuid not null references public.profiles(id) on delete cascade,
  evento_id text not null,
  dia date not null,                           -- dia de São Paulo do início
  inicio timestamptz not null,
  fim timestamptz not null,
  titulo text,                                 -- null quando privado
  privado boolean not null default false,
  link_meet text,
  link_evento text,
  local text,
  organizador text,                            -- e-mail de quem organizou
  sou_organizador boolean not null default false,
  resposta text,                               -- accepted | tentative | needsAction (recusadas não entram)
  convidados int not null default 0,
  externo boolean not null default false,      -- algum convidado de fora da empresa
  atualizado_em timestamptz not null default now()
);

create index if not exists agenda_reunioes_dia_idx on public.agenda_reunioes (dia, profile_id, inicio);

-- Última leitura de cada pessoa: a tela mostra "agenda lida há X min" e o motivo quando falha.
create table if not exists public.agenda_sync (
  profile_id uuid primary key references public.profiles(id) on delete cascade,
  lido_em timestamptz,
  ok boolean,
  erro text,
  eventos int
);

alter table public.agenda_reunioes enable row level security;
alter table public.agenda_sync enable row level security;

drop policy if exists agenda_reunioes_ler on public.agenda_reunioes;
create policy agenda_reunioes_ler on public.agenda_reunioes for select to authenticated using (true);
drop policy if exists agenda_sync_ler on public.agenda_sync;
create policy agenda_sync_ler on public.agenda_sync for select to authenticated using (true);
-- Sem política de escrita: só a chave de serviço grava.

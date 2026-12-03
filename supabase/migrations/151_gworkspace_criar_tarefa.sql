-- Add-on do Google Workspace: ação "Criar tarefa no VertaTask" no menu da mensagem do Google Chat
-- (api/gworkspace.js). Pedido do Matheus em 03/12/2026.
--
-- A tarefa é gravada pela função com a chave de serviço, mas COMO A PESSOA que clicou: a função
-- põe o `sub` dela em request.jwt.claims antes do insert, então auth.uid() vale a pessoa nos
-- triggers. Sem isso a tarefa não entrava na tarefas_outbox (que exige auth.uid()) e nunca chegava
-- ao ClickUp, e o histórico e as notificações ficavam sem autor.
--
--   gworkspace_espacos  espaço do Chat → pasta do cliente que o time usa nele (a última escolhida);
--                       sugere a lista no próximo formulário desse espaço.
--   gworkspace_tarefas  tarefas criadas pelo Chat; a `chave` (md5) evita tarefa duplicada quando
--                       o Google reenvia o mesmo envio do formulário.
--
-- As duas tabelas e as duas funções são só da chave de serviço (RLS sem políticas, execute só
-- para service_role).

create table if not exists public.gworkspace_espacos (
  espaco         text primary key,              -- spaces/AAAA…
  nome           text,                          -- nome do espaço quando foi gravado
  pasta_id       uuid references public.tarefas_pastas(id) on delete cascade,
  atualizado_por uuid,
  updated_at     timestamptz not null default now()
);
alter table public.gworkspace_espacos enable row level security;

create table if not exists public.gworkspace_tarefas (
  chave      text primary key,
  tarefa_id  uuid not null references public.tarefas_itens(id) on delete cascade,
  user_id    uuid,
  espaco     text,
  mensagem   text,                              -- spaces/AAAA/messages/BBBB
  created_at timestamptz not null default now()
);
alter table public.gworkspace_tarefas enable row level security;

-- Perfil ativo pelo e-mail do Google (o do Auth manda). restrito = usuário só VertaTask.
create or replace function public.gworkspace_usuario(p_email text)
returns table (id uuid, nome text, restrito boolean, papel text)
language sql stable security definer set search_path = public, auth
as $$
  select p.id, p.name,
         coalesce(u.raw_app_meta_data ->> 'role', '') = 'vertatask',
         coalesce(u.raw_app_meta_data ->> 'role', '')
    from auth.users u
    join public.profiles p on p.id = u.id
   where lower(u.email) = lower(trim(p_email))
     and not coalesce(p.disabled, false)
   limit 1
$$;

create or replace function public.gworkspace_criar_tarefa(
  p_email        text,
  p_lista        uuid,
  p_titulo       text,
  p_descricao    text,
  p_responsaveis uuid[],
  p_vencimento   timestamptz,
  p_chave        text,
  p_espaco       text,
  p_espaco_nome  text,
  p_mensagem     text
) returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  v_user     uuid;
  v_nome     text;
  v_restrito boolean;
  v_papel    text;
  v_lista    record;
  v_status   jsonb;
  v_resp     uuid[];
  v_id       uuid;
  v_chave    text := md5(coalesce(p_chave, ''));
begin
  select g.id, g.nome, g.restrito, g.papel into v_user, v_nome, v_restrito, v_papel
    from public.gworkspace_usuario(p_email) g;
  if v_user is null then raise exception 'usuario_nao_encontrado'; end if;
  if v_restrito then raise exception 'usuario_restrito'; end if;
  if coalesce(trim(p_titulo), '') = '' then raise exception 'titulo_vazio'; end if;

  -- mesmo envio repetido pelo Google: devolve a tarefa já criada
  select t.tarefa_id into v_id from public.gworkspace_tarefas t
   where t.chave = v_chave and t.created_at > now() - interval '30 minutes';
  if v_id is not null then return v_id; end if;

  select l.id, l.statuses, l.dono_id, l.pasta_id, l.arquivada, coalesce(pa.arquivada, false) as pasta_arquivada
    into v_lista
    from public.tarefas_listas l left join public.tarefas_pastas pa on pa.id = l.pasta_id
   where l.id = p_lista;
  if v_lista.id is null or v_lista.arquivada or v_lista.pasta_arquivada then raise exception 'lista_invalida'; end if;
  -- lista pessoal só a do próprio dono
  if v_lista.dono_id is not null and v_lista.dono_id <> v_user then raise exception 'lista_invalida'; end if;

  -- status inicial = statusInicial() de src/lib/tarefas.js: o 1º "open" na ordem, senão o 1º
  select s into v_status
    from jsonb_array_elements(
           case when jsonb_typeof(v_lista.statuses) = 'array' and jsonb_array_length(v_lista.statuses) > 0
                then v_lista.statuses
                else '[{"key":"💡 backlog","tipo":"open","ordem":0}]'::jsonb end) s
   order by (s ->> 'tipo' = 'open') desc, coalesce((s ->> 'ordem')::numeric, 0)
   limit 1;

  select coalesce(array_agg(p.id), '{}') into v_resp
    from public.profiles p
   where p.id = any(coalesce(p_responsaveis, '{}')) and not coalesce(p.disabled, false);

  -- daqui em diante auth.uid() = quem clicou (outbox, histórico, seguidores e notificações)
  perform set_config('request.jwt.claims', json_build_object(
    'sub', v_user, 'role', 'authenticated', 'email', lower(trim(p_email)),
    'app_metadata', json_build_object('role', v_papel))::text, true);

  insert into public.tarefas_itens
    (lista_id, titulo, descricao, status, status_tipo, responsaveis, data_vencimento, posicao, criado_por, criador_nome)
  values
    (p_lista, left(trim(p_titulo), 500), nullif(trim(coalesce(p_descricao, '')), ''),
     coalesce(v_status ->> 'key', '💡 backlog'), coalesce(v_status ->> 'tipo', 'open'),
     v_resp, p_vencimento, floor(extract(epoch from clock_timestamp()) * 1000), v_user, v_nome)
  returning id into v_id;

  insert into public.gworkspace_tarefas (chave, tarefa_id, user_id, espaco, mensagem)
  values (v_chave, v_id, v_user, p_espaco, p_mensagem)
  on conflict (chave) do update set tarefa_id = excluded.tarefa_id, created_at = now();

  if p_espaco is not null and v_lista.pasta_id is not null and v_lista.dono_id is null then
    insert into public.gworkspace_espacos (espaco, nome, pasta_id, atualizado_por, updated_at)
    values (p_espaco, p_espaco_nome, v_lista.pasta_id, v_user, now())
    on conflict (espaco) do update
      set nome = coalesce(excluded.nome, gworkspace_espacos.nome), pasta_id = excluded.pasta_id,
          atualizado_por = excluded.atualizado_por, updated_at = now();
  end if;

  return v_id;
end
$$;

revoke all on function public.gworkspace_usuario(text) from public, anon, authenticated;
revoke all on function public.gworkspace_criar_tarefa(text, uuid, text, text, uuid[], timestamptz, text, text, text, text) from public, anon, authenticated;
grant execute on function public.gworkspace_usuario(text) to service_role;
grant execute on function public.gworkspace_criar_tarefa(text, uuid, text, text, uuid[], timestamptz, text, text, text, text) to service_role;

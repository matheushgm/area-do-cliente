-- Data fim do contrato (programa). Pedido do Matheus em 08/12/2026: cliente de
-- programa (contract_model = 'aceleracao' ou plan_type = 'programa') passa a ter
-- data fim obrigatória no cadastro, e a lista de clientes avisa quem termina no mês
-- e quem já passou da data e segue ativo. Os programas antigos são preenchidos à mão.
alter table public.projects_v2
  add column if not exists contract_end_date date;

comment on column public.projects_v2.contract_end_date is
  'Data fim do contrato. Obrigatória para programa (aceleração); o aviso da lista de clientes lê daqui.';

-- =============================================================================
-- SISTEMA RDO CASAGRANDE / CONTRATO ARAUCO (Proposta 11.136 Rev 006)
-- Schema completo PostgreSQL + RLS endurecido + Índices + Realtime + Seed
-- =============================================================================

-- 1. Perfis de usuário
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  nome text not null,
  matricula text unique,
  email text,
  role text not null check (role in ('encarregado', 'gestor', 'admin')),
  frente_padrao_id uuid,
  equipamentos_permitidos uuid[] default null,
  ativo boolean not null default true,
  created_at timestamptz not null default now()
);

-- 2. Cadastros auxiliares gerenciados pelo ADM
create table if not exists public.cadastros_auxiliares (
  id uuid primary key default gen_random_uuid(),
  tipo text not null check (tipo in ('frente', 'fazenda', 'tecnico', 'tst', 'equipamento')),
  nome text not null,
  codigo text,
  ativo boolean not null default true,
  created_at timestamptz not null default now(),
  constraint cadastros_auxiliares_tipo_nome_key unique (tipo, nome)
);

-- 3. Atividades (dados visíveis ao campo — SEM PREÇO)
create table if not exists public.atividades (
  id uuid primary key default gen_random_uuid(),
  codigo_sap text not null unique,
  nome_amigavel text not null,
  nome_tecnico_sap text not null,
  unidade text not null check (unidade in ('UN', 'M²', 'M³', 'HT', 'HD', 'KM', 'DIÁRIA')),
  tipo_calculo text not null check (tipo_calculo in ('volume', 'area', 'hourmeter', 'unit_batch', 'direct')),
  grupo_dmt text,
  dmt_faixa text,
  equipamentos_permitidos uuid[] default null,
  ativo boolean not null default true,
  updated_at timestamptz not null default now()
);

-- 4. Tarifas Financeiras (TABELA ISOLADA — ACESSO EXCLUSIVO ADM VIA RLS)
create table if not exists public.atividade_tarifas (
  atividade_id uuid primary key references public.atividades(id) on delete cascade,
  preco_1_50 numeric(12,2) not null,
  updated_at timestamptz not null default now()
);

-- 5. Cabeçalho do RDO
create table if not exists public.rdos (
  id uuid primary key default gen_random_uuid(),
  data_rdo date not null,
  empresa text not null default 'Casagrande',
  frente_id uuid references public.cadastros_auxiliares(id) on delete set null,
  fazenda_id uuid references public.cadastros_auxiliares(id) on delete set null,
  encarregado_id uuid not null references public.profiles(id) on delete restrict,
  tecnico_id uuid references public.cadastros_auxiliares(id) on delete set null,
  tst_id uuid references public.cadastros_auxiliares(id) on delete set null,
  status_conferencia text not null default 'pendente' check (status_conferencia in ('pendente', 'conferido', 'aprovado')),
  travado boolean not null default true,
  client_sync_id text unique, -- evita duplicidade na sincronização offline
  conferido_por uuid references public.profiles(id) on delete set null,
  conferido_em timestamptz,
  created_at timestamptz not null default now()
);

-- 6. Itens do RDO (lançamentos)
create table if not exists public.rdo_itens (
  id uuid primary key default gen_random_uuid(),
  rdo_id uuid not null references public.rdos(id) on delete cascade,
  atividade_id uuid not null references public.atividades(id) on delete restrict,
  equipamentos text,
  talhao text,
  trecho text,
  dmt text,
  comprimento numeric(12,3),
  largura numeric(12,3),
  espessura_fator numeric(12,3),
  horimetro_inicial numeric(12,2),
  horimetro_final numeric(12,2),
  quantidade_calculada numeric(14,3) not null,
  observacao text,
  editado_por_adm boolean not null default false,
  created_at timestamptz not null default now()
);

-- 7. Log de Auditoria (alterações do ADM)
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  tabela text not null,
  registro_id text not null,
  usuario_id uuid references public.profiles(id) on delete set null,
  usuario_nome text,
  acao text not null,
  dados_anteriores jsonb,
  dados_novos jsonb,
  created_at timestamptz not null default now()
);

-- 8. Configurações gerais (ex.: empresa_padrao)
create table if not exists public.configuracoes (
  chave text primary key,
  valor text not null,
  updated_at timestamptz not null default now()
);

-- =============================================================================
-- ÍNDICES (Performance em consultas e chaves estrangeiras)
-- =============================================================================

create index if not exists idx_rdos_data_rdo on public.rdos (data_rdo desc);
create index if not exists idx_rdos_data_created_id on public.rdos (data_rdo desc, created_at desc, id desc);
create index if not exists idx_rdos_pendentes on public.rdos (status_conferencia) where status_conferencia = 'pendente';
create index if not exists idx_rdos_encarregado_id on public.rdos (encarregado_id);
create index if not exists idx_rdos_frente_id on public.rdos (frente_id);
create index if not exists idx_rdos_fazenda_id on public.rdos (fazenda_id);
create index if not exists idx_rdos_tecnico_id on public.rdos (tecnico_id);
create index if not exists idx_rdos_tst_id on public.rdos (tst_id);
create index if not exists idx_rdos_conferido_por on public.rdos (conferido_por);
create index if not exists idx_rdo_itens_rdo_id on public.rdo_itens (rdo_id);
create index if not exists idx_rdo_itens_atividade_id on public.rdo_itens (atividade_id);
create index if not exists idx_audit_logs_usuario_id on public.audit_logs (usuario_id);
create index if not exists idx_audit_logs_created_at on public.audit_logs (created_at desc);

-- =============================================================================
-- FUNÇÃO AUXILIAR E ROW LEVEL SECURITY (RLS)
-- =============================================================================

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

create or replace function private.is_admin()
returns boolean
language sql
security definer
stable
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles
    where id = (select auth.uid())
      and role = 'admin'
      and ativo = true
  );
$$;

revoke all on function private.is_admin() from public;
grant execute on function private.is_admin() to authenticated;

create or replace function private.is_admin_or_gestor()
returns boolean
language sql
security definer
stable
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles
    where id = (select auth.uid())
      and role in ('admin', 'gestor')
      and ativo = true
  );
$$;

revoke all on function private.is_admin_or_gestor() from public;
grant execute on function private.is_admin_or_gestor() to authenticated;

alter table public.profiles enable row level security;
alter table public.cadastros_auxiliares enable row level security;
alter table public.atividades enable row level security;
alter table public.atividade_tarifas enable row level security;
alter table public.rdos enable row level security;
alter table public.rdo_itens enable row level security;
alter table public.audit_logs enable row level security;
alter table public.configuracoes enable row level security;

-- Permissões explícitas na Data API (controladas pelas políticas RLS abaixo)
grant select, insert, update, delete on
  public.profiles,
  public.cadastros_auxiliares,
  public.atividades,
  public.atividade_tarifas,
  public.rdos,
  public.rdo_itens,
  public.audit_logs,
  public.configuracoes
to authenticated, service_role;

revoke truncate on all tables in schema public from anon, authenticated;

-- 1) profiles: usuário lê próprio perfil; admin e gestor leem todos; somente admin gerencia
drop policy if exists "profiles_select" on public.profiles;
create policy "profiles_select" on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or private.is_admin_or_gestor());

drop policy if exists "profiles_insert_admin" on public.profiles;
create policy "profiles_insert_admin" on public.profiles
  for insert to authenticated
  with check (private.is_admin());

drop policy if exists "profiles_update_admin" on public.profiles;
create policy "profiles_update_admin" on public.profiles
  for update to authenticated
  using (private.is_admin())
  with check (private.is_admin());

drop policy if exists "profiles_delete_admin" on public.profiles;
create policy "profiles_delete_admin" on public.profiles
  for delete to authenticated
  using (private.is_admin());

-- 2) atividade_tarifas: ADM e Gestor leem; SOMENTE ADMIN escreve (NUNCA exposto ao campo)
drop policy if exists "tarifas_apenas_admin" on public.atividade_tarifas;
drop policy if exists "tarifas_select_gestao" on public.atividade_tarifas;
create policy "tarifas_select_gestao" on public.atividade_tarifas
  for select to authenticated
  using (private.is_admin_or_gestor());

drop policy if exists "tarifas_insert_admin" on public.atividade_tarifas;
create policy "tarifas_insert_admin" on public.atividade_tarifas
  for insert to authenticated
  with check (private.is_admin());

drop policy if exists "tarifas_update_admin" on public.atividade_tarifas;
create policy "tarifas_update_admin" on public.atividade_tarifas
  for update to authenticated
  using (private.is_admin())
  with check (private.is_admin());

drop policy if exists "tarifas_delete_admin" on public.atividade_tarifas;
create policy "tarifas_delete_admin" on public.atividade_tarifas
  for delete to authenticated
  using (private.is_admin());

-- 3) atividades: autenticados leem; somente admin escreve
drop policy if exists "atividades_leitura_autenticados" on public.atividades;
create policy "atividades_leitura_autenticados" on public.atividades
  for select to authenticated
  using (true);

drop policy if exists "atividades_insert_admin" on public.atividades;
create policy "atividades_insert_admin" on public.atividades
  for insert to authenticated
  with check (private.is_admin());

drop policy if exists "atividades_update_admin" on public.atividades;
create policy "atividades_update_admin" on public.atividades
  for update to authenticated
  using (private.is_admin())
  with check (private.is_admin());

drop policy if exists "atividades_delete_admin" on public.atividades;
create policy "atividades_delete_admin" on public.atividades
  for delete to authenticated
  using (private.is_admin());

-- 4) cadastros_auxiliares: autenticados leem; somente admin escreve
drop policy if exists "aux_leitura_autenticados" on public.cadastros_auxiliares;
create policy "aux_leitura_autenticados" on public.cadastros_auxiliares
  for select to authenticated
  using (true);

drop policy if exists "aux_insert_admin" on public.cadastros_auxiliares;
create policy "aux_insert_admin" on public.cadastros_auxiliares
  for insert to authenticated
  with check (private.is_admin());

drop policy if exists "aux_update_admin" on public.cadastros_auxiliares;
create policy "aux_update_admin" on public.cadastros_auxiliares
  for update to authenticated
  using (private.is_admin())
  with check (private.is_admin());

drop policy if exists "aux_delete_admin" on public.cadastros_auxiliares;
create policy "aux_delete_admin" on public.cadastros_auxiliares
  for delete to authenticated
  using (private.is_admin());

-- 5) configuracoes: autenticados leem; somente admin escreve
drop policy if exists "configuracoes_select" on public.configuracoes;
create policy "configuracoes_select" on public.configuracoes
  for select to authenticated
  using (true);

drop policy if exists "configuracoes_insert_admin" on public.configuracoes;
create policy "configuracoes_insert_admin" on public.configuracoes
  for insert to authenticated
  with check (private.is_admin());

drop policy if exists "configuracoes_update_admin" on public.configuracoes;
create policy "configuracoes_update_admin" on public.configuracoes
  for update to authenticated
  using (private.is_admin())
  with check (private.is_admin());

drop policy if exists "configuracoes_delete_admin" on public.configuracoes;
create policy "configuracoes_delete_admin" on public.configuracoes
  for delete to authenticated
  using (private.is_admin());

-- 6) rdos: encarregado cria e lê apenas os seus; IMUTÁVEL pós-envio; admin e gestor conferem; somente admin exclui
drop policy if exists "rdos_select" on public.rdos;
create policy "rdos_select" on public.rdos
  for select to authenticated
  using (private.is_admin_or_gestor() or encarregado_id = (select auth.uid()));

drop policy if exists "rdos_insert_encarregado" on public.rdos;
create policy "rdos_insert_encarregado" on public.rdos
  for insert to authenticated
  with check (encarregado_id = (select auth.uid()) or private.is_admin());

drop policy if exists "rdos_update_admin" on public.rdos;
create policy "rdos_update_admin" on public.rdos
  for update to authenticated
  using (private.is_admin_or_gestor())
  with check (private.is_admin_or_gestor());

drop policy if exists "rdos_delete_admin" on public.rdos;
create policy "rdos_delete_admin" on public.rdos
  for delete to authenticated
  using (private.is_admin());

-- 7) rdo_itens: encarregado insere nos próprios RDOs e lê os seus; admin e gestor conferem/editam
drop policy if exists "rdo_itens_select" on public.rdo_itens;
create policy "rdo_itens_select" on public.rdo_itens
  for select to authenticated
  using (
    private.is_admin_or_gestor() or exists (
      select 1 from public.rdos r
      where r.id = rdo_id and r.encarregado_id = (select auth.uid())
    )
  );

drop policy if exists "rdo_itens_insert" on public.rdo_itens;
create policy "rdo_itens_insert" on public.rdo_itens
  for insert to authenticated
  with check (
    private.is_admin_or_gestor() or exists (
      select 1 from public.rdos r
      where r.id = rdo_id and r.encarregado_id = (select auth.uid())
    )
  );

drop policy if exists "rdo_itens_update_admin" on public.rdo_itens;
create policy "rdo_itens_update_admin" on public.rdo_itens
  for update to authenticated
  using (private.is_admin_or_gestor())
  with check (private.is_admin_or_gestor());

drop policy if exists "rdo_itens_delete_admin" on public.rdo_itens;
create policy "rdo_itens_delete_admin" on public.rdo_itens
  for delete to authenticated
  using (private.is_admin_or_gestor());

-- 8) audit_logs: admin e gestor leem e registram conferências; somente admin altera/exclui
drop policy if exists "audit_apenas_admin" on public.audit_logs;
drop policy if exists "audit_select_gestao" on public.audit_logs;
create policy "audit_select_gestao" on public.audit_logs
  for select to authenticated
  using (private.is_admin_or_gestor());

drop policy if exists "audit_insert_gestao" on public.audit_logs;
create policy "audit_insert_gestao" on public.audit_logs
  for insert to authenticated
  with check (private.is_admin_or_gestor());

drop policy if exists "audit_update_admin" on public.audit_logs;
create policy "audit_update_admin" on public.audit_logs
  for update to authenticated
  using (private.is_admin())
  with check (private.is_admin());

drop policy if exists "audit_delete_admin" on public.audit_logs;
create policy "audit_delete_admin" on public.audit_logs
  for delete to authenticated
  using (private.is_admin());

-- =============================================================================
-- VIEW FINANCEIRA EXCLUSIVA ADM (security_invoker respeita RLS de atividade_tarifas)
-- =============================================================================

create or replace view public.vw_producao_financeira
with (security_invoker = true) as
select
  i.id as item_id,
  r.id as rdo_id,
  r.data_rdo,
  r.encarregado_id,
  p.nome as encarregado_nome,
  r.status_conferencia,
  a.codigo_sap,
  a.nome_amigavel,
  a.nome_tecnico_sap,
  a.unidade,
  i.talhao,
  i.trecho,
  i.equipamentos,
  i.quantidade_calculada,
  t.preco_1_50,
  round((i.quantidade_calculada * t.preco_1_50)::numeric, 2) as valor_total_1_50
from public.rdo_itens i
join public.rdos r on r.id = i.rdo_id
join public.profiles p on p.id = r.encarregado_id
join public.atividades a on a.id = i.atividade_id
join public.atividade_tarifas t on t.atividade_id = a.id;

grant select on public.vw_producao_financeira to authenticated, service_role;

-- =============================================================================
-- REALTIME (Habilita atualização instantânea na fila de conferência do ADM)
-- =============================================================================

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'rdos'
  ) then
    alter publication supabase_realtime add table public.rdos;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'rdo_itens'
  ) then
    alter publication supabase_realtime add table public.rdo_itens;
  end if;
end $$;

-- =============================================================================
-- SEED INICIAL: CATÁLOGO DE REFERÊNCIA (Proposta 11.136 Rev 006 — TARIFAS_ARAUCO)
-- =============================================================================

insert into public.configuracoes (chave, valor)
values ('empresa_padrao', 'Casagrande')
on conflict (chave) do nothing;

with seed_atividades (codigo_sap, nome_amigavel, nome_tecnico_sap, unidade, tipo_calculo, grupo_dmt, dmt_faixa, preco_1_50) as (
  values
    ('4000584', 'Construção de Caixa de Contenção', 'T1-CONST DE CAIXA DE CONTENCAO', 'UN', 'unit_batch', null, null, 254.42),
    ('4000585', 'Limpeza de Caixa de Contenção', 'T1-LIMPEZA DE CAIXA DE CONTENCAO', 'UN', 'unit_batch', null, null, 200.41),
    ('4000586', 'Construção de Saída d''Água', 'T1-CONST DE SAIDAS DAGUA', 'UN', 'unit_batch', null, null, 175.30),
    ('4000587', 'Limpeza de Saída d''Água', 'T1-LIMPEZA DE SAIDAS DAGUA', 'UN', 'unit_batch', null, null, 147.91),
    ('4000588', 'Construção de Bacia de Acumulação', 'T1-CONST DE BACIA DE ACUMULACAO', 'UN', 'unit_batch', null, null, 312.80),
    ('4000609', 'Patrolamento de Estrada', 'T1-PATROLAMENTO', 'M²', 'area', null, null, 0.15),
    ('4000613', 'Escavação e Carregamento', 'T1-ESCAVACAO E CARREGAMENTO', 'M³', 'volume', null, null, 5.57),
    ('4000614', 'Preparo de Leito com Solo (10cm)', 'T1-PREPARO LEITO C/ SOLO N1 10cm', 'M³', 'volume', null, null, 9.84),
    ('4000615', 'Preparo de Leito com Solo (15cm)', 'T1-PREPARO LEITO C/ SOLO N1 15cm', 'M³', 'volume', null, null, 12.95),
    ('4000616', 'Preparo de Leito com Solo (20cm)', 'T1-PREPARO LEITO C/ SOLO N1 20cm', 'M³', 'volume', null, null, 12.90),
    ('4000617', 'Preparo de Leito com Solo (25cm)', 'T1-PREPARO LEITO C/ SOLO N1 25cm', 'M³', 'volume', null, null, 18.48),
    ('4000622', 'Serviço de Caminhão Prancha', 'T1-SERVICO DE CAMINHAO PRANCHA', 'KM', 'direct', null, null, 16.20),
    ('4000623', 'Transporte de Solos (DMT 0 a 2,5 km)', 'T01-TRANSP SOLOS DMT 0 - 2,5 km', 'M³', 'volume', 'transporte_solos', '0 - 2,5 km', 13.31),
    ('4000624', 'Transporte de Solos (DMT 2,5 a 5 km)', 'T02-TRANSP SOLOS DMT 2,5 - 5 km', 'M³', 'volume', 'transporte_solos', '2,5 - 5 km', 16.08),
    ('4000661', 'Hora Máquina — Motoniveladora', 'T1-MOTONIVELADORA (HT)', 'HT', 'hourmeter', null, null, 635.71),
    ('4000662', 'Hora Máquina — Escavadeira Hidráulica', 'T1-ESCAVADEIRA HIDRAULICA (HT)', 'HT', 'hourmeter', null, null, 552.55),
    ('4000663', 'Hora Máquina — Retroescavadeira', 'T1-RETRO ESCAVADEIRA (HT)', 'HT', 'hourmeter', null, null, 384.32),
    ('4000664', 'Hora Máquina — Rolo Compactador', 'T1-ROLO COMPACTADOR (HT)', 'HT', 'hourmeter', null, null, 399.75),
    ('4001625', 'Derrubada de Árvores (Alargamento)', 'DERRUBADA DE ÁRVORES', 'M²', 'area', null, null, 3.58)
),
ins_atividades as (
  insert into public.atividades (codigo_sap, nome_amigavel, nome_tecnico_sap, unidade, tipo_calculo, grupo_dmt, dmt_faixa)
  select codigo_sap, nome_amigavel, nome_tecnico_sap, unidade, tipo_calculo, grupo_dmt, dmt_faixa
  from seed_atividades
  on conflict (codigo_sap) do update set
    nome_amigavel = excluded.nome_amigavel,
    nome_tecnico_sap = excluded.nome_tecnico_sap,
    unidade = excluded.unidade,
    tipo_calculo = excluded.tipo_calculo,
    grupo_dmt = excluded.grupo_dmt,
    dmt_faixa = excluded.dmt_faixa
  returning id, codigo_sap
)
insert into public.atividade_tarifas (atividade_id, preco_1_50)
select a.id, s.preco_1_50
from ins_atividades a
join seed_atividades s on s.codigo_sap = a.codigo_sap
on conflict (atividade_id) do update set preco_1_50 = excluded.preco_1_50;

-- Pack combinado: Elevação de Estrada (Preparo de Leito 10/15/20/25cm + Escavação/Carregamento + Transporte de Solos DMT)
with pack_leitos (cm, preco_leito) as (
  values
    ('10cm', 9.84::numeric(12,2)),
    ('15cm', 12.95::numeric(12,2)),
    ('20cm', 12.90::numeric(12,2)),
    ('25cm', 18.48::numeric(12,2))
),
pack_faixas (ord, label_amigavel, dmt_faixa, preco_transp) as (
  values
    ('01', '0 a 2,5 km',    '0 - 2,5 km',    13.31::numeric(12,2)),
    ('02', '2,5 a 5 km',    '2,5 - 5 km',    16.08::numeric(12,2)),
    ('03', '5 a 7,5 km',    '5 - 7,5 km',    19.31::numeric(12,2)),
    ('04', '7,5 a 10 km',   '7,5 - 10 km',   22.94::numeric(12,2)),
    ('05', '10 a 12,5 km',  '10 - 12,5 km',  27.33::numeric(12,2)),
    ('06', '12,5 a 15 km',  '12,5 - 15 km',  32.72::numeric(12,2)),
    ('07', '15 a 17,5 km',  '15 - 17,5 km',  39.31::numeric(12,2)),
    ('08', '17,5 a 20 km',  '17,5 - 20 km',  47.32::numeric(12,2)),
    ('09', '20 a 22,5 km',  '20 - 22,5 km',  56.68::numeric(12,2)),
    ('10', '22,5 a 25 km',  '22,5 - 25 km',  68.13::numeric(12,2)),
    ('11', '25 a 30 km',    '25 - 30 km',    82.93::numeric(12,2)),
    ('12', '30 a 35 km',    '30 - 35 km',    99.16::numeric(12,2)),
    ('13', '35 a 40 km',    '35 - 40 km',    117.21::numeric(12,2)),
    ('14', '40 a 45 km',    '40 - 45 km',    141.05::numeric(12,2)),
    ('15', '45 a 50 km',    '45 - 50 km',    171.18::numeric(12,2))
),
pack_rows as (
  select
    'PACK-EE' || replace(l.cm, 'cm', '') || '-' || f.ord as codigo_sap,
    'Elevação de Estrada — Leito ' || l.cm || ' (DMT ' || f.label_amigavel || ')' as nome_amigavel,
    'PACK-ELEV ESTRADA LEITO ' || l.cm || ' + ESCAV/CARREG + TRANSP DMT ' || f.dmt_faixa as nome_tecnico_sap,
    'M³'::text as unidade,
    'volume'::text as tipo_calculo,
    'elevacao_estrada_' || l.cm as grupo_dmt,
    f.dmt_faixa,
    round((l.preco_leito + 5.57 + f.preco_transp)::numeric, 2) as preco_1_50
  from pack_leitos l
  cross join pack_faixas f
),
ins_pack as (
  insert into public.atividades (codigo_sap, nome_amigavel, nome_tecnico_sap, unidade, tipo_calculo, grupo_dmt, dmt_faixa)
  select codigo_sap, nome_amigavel, nome_tecnico_sap, unidade, tipo_calculo, grupo_dmt, dmt_faixa
  from pack_rows
  on conflict (codigo_sap) do update set
    nome_amigavel = excluded.nome_amigavel,
    nome_tecnico_sap = excluded.nome_tecnico_sap,
    unidade = excluded.unidade,
    tipo_calculo = excluded.tipo_calculo,
    grupo_dmt = excluded.grupo_dmt,
    dmt_faixa = excluded.dmt_faixa
  returning id, codigo_sap
)
insert into public.atividade_tarifas (atividade_id, preco_1_50)
select a.id, p.preco_1_50
from ins_pack a
join pack_rows p on p.codigo_sap = a.codigo_sap
on conflict (atividade_id) do update set preco_1_50 = excluded.preco_1_50;

-- Cadastros auxiliares iniciais
insert into public.cadastros_auxiliares (tipo, nome, codigo)
values
  ('frente', 'Frente Construtiva 01', 'FC-01'),
  ('frente', 'Frente Construtiva 02', 'FC-02'),
  ('fazenda', 'Fazenda Savana', 'FAZ-01'),
  ('fazenda', 'Fazenda São Gabriel', 'FAZ-02'),
  ('fazenda', 'Fazenda Horizonte', 'FAZ-03'),
  ('tecnico', 'Ricardo', 'TEC-01'),
  ('tecnico', 'Fábio Antunes', 'TEC-02'),
  ('tst', 'César Márcio', 'TST-01'),
  ('tst', 'Juliana Rocha', 'TST-02'),
  ('equipamento', 'MN-13 — Motoniveladora CAT 120K', 'MN-13'),
  ('equipamento', 'PC-13 — Escavadeira Hidráulica', 'PC-13'),
  ('equipamento', 'RE-04 — Retroescavadeira 4x4', 'RE-04'),
  ('equipamento', 'RC-08 — Rolo Compactador Vibratório', 'RC-08'),
  ('equipamento', 'CB-21 — Caminhão Basculante Traçado', 'CB-21'),
  ('equipamento', 'PR-02 — Caminhão Prancha', 'PR-02')
on conflict (tipo, nome) do nothing;

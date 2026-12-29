# Prompt Mestre — Google AI Studio (Sistema RDO Casagrande / Arauco)

> **Como usar este arquivo:** Copie o conteúdo a partir da seção **INÍCIO DO PROMPT PARA O GOOGLE AI STUDIO** e cole no Google AI Studio. Antes de enviar, substitua o bloco marcado com **`[]** pelas suas regras de cores e identidade visual.

---

## INÍCIO DO PROMPT PARA O GOOGLE AI STUDIO

### 1. Papel e Objetivo do Projeto

Atue como um Engenheiro de Software Sênior Full-Stack (React, TypeScript, Tailwind CSS, Supabase). Crie uma aplicação web responsiva, moderna e segura para **Apontamento Diário de Produção de Estradas Florestais (RDO — Relatório Diário de Obra)** da empresa **Casagrande** (Contrato Arauco — Proposta 11.136 Rev 006).

O sistema opera com **comunicação em tempo real online** entre a operação de campo (encarregados via celular, usando internet Starlink nos veículos com fallback offline) e o escritório administrativo (gestão e conferência via computador).

---

### 2. Identidade Visual e Design System

> **\[COLAR AQUI O CONTEÚDO DO SEU ARQUIVO DESIGN.MD\]**

Diretrizes complementares de UX/UI (respeitando rigorosamente a paleta e tipografia definidas acima):

* **Duas experiências adaptativas distintas:**
  * **Mobile (Encarregado em campo):** Interface ultra-limpa, alto contraste para leitura sob sol forte, botões grandes com alvo de toque mínimo de `48px`, fluxo guiado passo a passo estilo carrinho de compras, sem poluição visual.
  * **Desktop (ADM no escritório):** Layout estruturado com barra lateral (sidebar), cabeçalho com filtros rápidos, cartões de KPIs macro, gráficos comparativos e tabelas de conferência bem distribuídas.
* **Micro-interações e transições leves:** Animações suaves de entrada de cartões, adição de itens ao carrinho, feedback visual em botões, skeletons de carregamento e notificações toast (sem pesar a performance em celulares intermediários).

---

### 3. Autenticação, Perfis e Segurança (Obrigatório)

Implemente login via **Supabase Auth** (e-mail/senha ou matrícula + senha) com controle de acesso rigoroso baseado em função (**RBAC**) e **Row Level Security (RLS)** no PostgreSQL:

1. **Perfil `encarregado` (Operação em Campo):**

   * Acessa **apenas** a tela de lançamento de RDO (mobile-first) e seu próprio histórico de RDOs enviados (somente leitura).
   * **REGRA CRÍTICA DE SEGURANÇA:** Dados de tarifa (`preco_1_50`), valores financeiros calculados, totais em R\$, painéis de indicadores e métricas de premiação **NUNCA podem ser expostos** ao perfil `encarregado` — nem na interface, nem nas respostas JSON da API (proteger via RLS e views separadas no Supabase).
   * **Imutabilidade pós-envio:** Depois que o encarregado finaliza e envia o RDO, o registro fica **travado**. O encarregado não pode editar nem excluir itens já enviados; **somente o ADM** possui permissão de edição.
   * **Totais bloqueados:** Todas as quantidades derivadas de fórmulas (`M³`, `M²`, `HT`) são calculadas automaticamente pelo sistema em campos somente leitura (`readOnly`), sem permitir edição manual do resultado pelo encarregado.

2. **Perfil `admin` (Escritório / Gestão):**

   * Acesso completo ao Painel de Indicadores, Fila de Conferência de RDOs, Edição de lançamentos (com registro de auditoria), Exportação (Excel e PDF) e Gestão de Cadastros (Atividades, Tarifas, Técnicos, TSTs, Fazendas, Frentes, Equipamentos e Usuários).

---

### 4. Fluxo do Encarregado (Mobile-First + Carrinho + Rascunho Offline)

#### 4.1. Proteção Offline e Sincronização Automática

* O app deve monitorar o estado da rede (`navigator.onLine` + heartbeat leve no Supabase) exibindo um indicador discreto no topo (`Online • Sincronizado` ou `Offline • Salvando rascunho no aparelho`).
* Todo item adicionado ao carrinho é salvo automaticamente em **localStorage / IndexedDB** como rascunho vinculado ao usuário logado.
* Se o encarregado finalizar o RDO sem sinal, o RDO entra em uma **Fila de Envio Pendente** local e é enviado automaticamente para o Supabase assim que a conexão (Starlink/4G/Wi-Fi) for restabelecida, com aviso visual de confirmação.

#### 4.2. Cabeçalho do RDO

Antes de adicionar atividades, o encarregado confirma o cabeçalho do dia (com valores pré-preenchidos do último RDO para agilizar):

* **Empresa:** `Casagrande` (padrão configurável pelo ADM)
* **Frente Construtiva:** lista gerenciada pelo ADM (ex.: `Frente Construtiva 01`, `Frente Construtiva 02`)
* **Fazenda:** lista gerenciada pelo ADM (ex.: `Fazenda Savana`)
* **Data do RDO:** padrão data atual
* **Encarregado:** preenchido automaticamente pelo usuário logado (ex.: `Edinei Alves`)
* **Técnico Arauco:** lista gerenciada pelo ADM (ex.: `Ricardo`)
* **TST CG:** lista gerenciada pelo ADM (ex.: `César Márcio`)

#### 4.3. Carrinho de Atividades (Item por Item)

O preenchimento funciona exatamente como um **carrinho de compras**:

1. O encarregado clica em **"+ Adicionar Atividade"**.
2. Seleciona a atividade em uma lista pesquisável exibindo **nomes simplificados do dia a dia** (ex.: *"Preparo de Leito com Argila (20cm)"*, *"Limpeza de Saída d'Água"*, *"Derrubada de Árvores"*, *"Hora Máquina — Motoniveladora"*). O sistema mantém internamente o vínculo com o **Código SAP** correspondente (invisível ou discreto para o encarregado, obrigatório para o ADM).
3. Conforme o `tipo_calculo` da atividade escolhida, o formulário adapta automaticamente os campos:
   * **`volume` (M³):** Solicita `Comprimento (m)`, `Largura (m)` e `Espessura (m)` → calcula `Comprimento × Largura × Espessura = Total M³` (campo total bloqueado). Campos adicionais: `Talhão`, `Trecho`, `Equipamentos` (opcional) e `DMT` (quando aplicável para transporte de solos/brita, selecionando automaticamente a faixa/tarifa SAP correspondente).
   * **`area` (M²):** Solicita `Comprimento ou Qtd`, `Largura (m)` e `Fator/Altura (m)` (padrão `1` quando for apenas `C × L`) → calcula `Total M²` automaticamente (bloqueado). Campos adicionais: `Talhão`, `Trecho`, `Equipamentos`.
   * **`hourmeter` (HT / HD):** Solicita `Equipamento` (ex.: `MN-13`), `Horímetro Inicial (HI)` e `Horímetro Final (HF)` → valida `HF > HI` e calcula `HT = HF - HI` automaticamente (bloqueado). Campos adicionais: `Descrição/Frente do serviço` (ex.: *"Drenagem acesso principal"*), `Talhão`, `Trecho`.
   * **`unit_batch` (UN):** Permite selecionar `Equipamentos` (ex.: `PC-13 / RE-04`) uma única vez e adicionar **múltiplas linhas rápidas** de `Quantidade + Talhão + Trecho` dentro do mesmo lançamento (evitando retrabalho em atividades como *Limpeza de Saída d'Água* com 7+ trechos no mesmo dia).
   * **`direct` (KM / DIÁRIA):** Solicita `Quantidade`, `Equipamento`, `Talhão/Trecho` e `Observação`.
4. O encarregado confere o resumo do item (sem valores financeiros) e clica em **"Adicionar ao Carrinho"**.
5. Repete para quantas atividades forem realizadas no dia. Na tela do carrinho, pode revisar ou excluir itens **antes do envio**.
6. Ao clicar em **"Finalizar e Enviar RDO"**, exibe modal de confirmação avisando que após o envio somente o ADM poderá editar. Ao confirmar, grava no Supabase em tempo real (ou na fila offline) e trava o RDO.

---

### 5. Painel e Funcionalidades do ADM (Desktop)

#### 5.1. Regra Financeira Oficial

* Toda a produção financeira, premiação e indicadores do painel devem utilizar **exclusivamente a coluna `Preço 1,50%`** da tabela de tarifas Arauco (`quantidade × preco_1_50`). As demais colunas da planilha original (preço sem imposto e diferença) devem ser desconsideradas no cálculo.

#### 5.2. Painel de Indicadores (Dashboard Macro)

* **Filtros de Período:**
  * Botões pré-definidos: `Ontem`, `Semana Atual`, `15 dias`, `20 dias`, `Mês Completo`.
  * Seletor `Personalizado`: data inicial e data final.
  * Filtros adicionais opcionais: por Encarregado, Frente Construtiva, Fazenda e Status de Conferência.
* **Cartões de KPIs Macro:**
  * **Produção Total (R\$)** (base `Preço 1,50%`)
  * **Totais por Unidade de Medida** (resumo consolidado de `M³`, `M²`, `UN`, `HT`, `HD`, `KM`, `DIÁRIA`)
  * **Atividades Realizadas** (total de lançamentos no período)
  * **Dias Produtivos** (contagem de dias distintos com produção lançada no período)
* **Gráficos Interativos:**
  * **Comparação dos Dias Produzidos:** Gráfico de barras/linha mostrando a evolução diária de produção (R\$) no período filtrado.
  * **Comparação entre os dois Encarregados:** Gráfico comparativo lado a lado (produção em R\$, dias produtivos e número de atividades por encarregado).
  * **Top Atividades por Valor Produzido:** Ranking das atividades que mais contribuíram para a produção no período.

#### 5.3. Fila de Conferência, Edição ADM e Exportação (Obrigatório)

* Lista de RDOs recebidos em tempo real (com Supabase Realtime para aparecer imediatamente sem recarregar a página).
* **Fluxo de Status de Conferência:** `Pendente` → `Conferido` → `Aprovado` (com data/hora e usuário ADM que conferiu/aprovou).
* **Visão Detalhada do RDO:** Exibe cabeçalho completo, cada item com Nome Amigável + Código SAP + Fórmula utilizada (ex.: `840 × 4 × 0,20 = 672 m³`, ou `HI 5178.1 / HF 5182.4 = 4.3 HT`), Talhão, Trecho, Equipamentos, Preço Unitário (`1,50%`) e Subtotal em R\$.
* **Edição Exclusiva do ADM:** O ADM pode editar qualquer campo de um item (atividade, dimensões, quantidade, horímetro, talhão, trecho, observação) ou adicionar/remover itens, com recálculo automático do total e gravação no `audit_log`.
* **Botões de Exportação Obrigatórios:**
  * **Exportar Excel (`.xlsx`):** Gera planilha estruturada (usando `xlsx` / SheetJS) com aba de Resumo do Período e aba de Detalhamento de Itens (incluindo Código SAP, Atividade, Medida, Quantidade, Preço 1,50%, Total R\$, Encarregado, Fazenda, Talhão, Trecho, Status).
  * **Exportar PDF:** Gera relatório limpo pronto para conferência/arquivo (usando `jspdf` + `jspdf-autotable` ou layout `@media print` dedicado), contendo cabeçalho da Casagrande, RDO(s) filtrados, totais por unidade e valor total em R\$.

#### 5.4. Gestão Completa de Cadastros (ADM)

O ADM deve ter telas de CRUD completo para gerenciar toda a operação sem precisar mexer no código:

* **Atividades & Tarifas:** Criar, editar e ativar/inativar atividades alterando `nome_amigavel` (exibido ao encarregado), `nome_tecnico_sap`, `codigo_sap`, `unidade` (`UN`, `M²`, `M³`, `HT`, `HD`, `KM`, `DIÁRIA`), `tipo_calculo` (`volume`, `area`, `hourmeter`, `unit_batch`, `direct`) e `preco_1_50`.
* **Cadastros Auxiliares:** Técnicos Arauco, TSTs CG, Fazendas, Frentes Construtivas, Equipamentos e Encarregados.

---

### 6. Estrutura de Banco de Dados no Supabase (SQL + RLS)

Crie e utilize o seguinte esquema no Supabase (garantindo que `encarregado` **nunca** leia `preco_1_50`):

```sql
-- 1. Perfis de usuário
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  nome text not null,
  role text not null check (role in ('encarregado', 'admin')),
  frente_padrao_id uuid,
  ativo boolean default true,
  created_at timestamptz default now()
);

-- 2. Cadastros auxiliares gerenciados pelo ADM
create table public.cadastros_auxiliares (
  id uuid primary key default gen_random_uuid(),
  tipo text not null check (tipo in ('frente', 'fazenda', 'tecnico', 'tst', 'equipamento')),
  nome text not null,
  codigo text,
  ativo boolean default true,
  created_at timestamptz default now()
);

-- 3. Atividades (dados visíveis ao campo — SEM PREÇO)
create table public.atividades (
  id uuid primary key default gen_random_uuid(),
  codigo_sap text not null unique,
  nome_amigavel text not null,
  nome_tecnico_sap text not null,
  unidade text not null check (unidade in ('UN', 'M²', 'M³', 'HT', 'HD', 'KM', 'DIÁRIA')),
  tipo_calculo text not null check (tipo_calculo in ('volume', 'area', 'hourmeter', 'unit_batch', 'direct')),
  grupo_dmt text,
  ativo boolean default true,
  updated_at timestamptz default now()
);

-- 4. Tarifas Financeiras (TABELA ISOLADA — ACESSO EXCLUSIVO ADM VIA RLS)
create table public.atividade_tarifas (
  atividade_id uuid primary key references public.atividades(id) on delete cascade,
  preco_1_50 numeric(12,2) not null,
  updated_at timestamptz default now()
);

-- 5. Cabeçalho do RDO
create table public.rdos (
  id uuid primary key default gen_random_uuid(),
  data_rdo date not null,
  empresa text not null default 'Casagrande',
  frente_id uuid references public.cadastros_auxiliares(id),
  fazenda_id uuid references public.cadastros_auxiliares(id),
  encarregado_id uuid not null references public.profiles(id),
  tecnico_id uuid references public.cadastros_auxiliares(id),
  tst_id uuid references public.cadastros_auxiliares(id),
  status_conferencia text not null default 'pendente' check (status_conferencia in ('pendente', 'conferido', 'aprovado')),
  travado boolean not null default true,
  client_sync_id text unique, -- evita duplicidade na sincronização offline
  conferido_por uuid references public.profiles(id),
  conferido_em timestamptz,
  created_at timestamptz default now()
);

-- 6. Itens do RDO (lançamentos)
create table public.rdo_itens (
  id uuid primary key default gen_random_uuid(),
  rdo_id uuid not null references public.rdos(id) on delete cascade,
  atividade_id uuid not null references public.atividades(id),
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
  editado_por_adm boolean default false,
  created_at timestamptz default now()
);

-- 7. Log de Auditoria (alterações do ADM)
create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  tabela text not null,
  registro_id uuid not null,
  usuario_id uuid references public.profiles(id),
  acao text not null,
  dados_anteriores jsonb,
  dados_novos jsonb,
  created_at timestamptz default now()
);

-- Função auxiliar de perfil
create or replace function public.is_admin()
returns boolean language sql security definer stable as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin' and ativo = true
  );
$$;

-- Ativar RLS em todas as tabelas
alter table public.profiles enable row level security;
alter table public.cadastros_auxiliares enable row level security;
alter table public.atividades enable row level security;
alter table public.atividade_tarifas enable row level security;
alter table public.rdos enable row level security;
alter table public.rdo_itens enable row level security;
alter table public.audit_logs enable row level security;

-- Políticas críticas de segurança:
-- 1) atividade_tarifas: SOMENTE ADMIN pode ler ou escrever
create policy "tarifas_apenas_admin" on public.atividade_tarifas
  for all using (public.is_admin()) with check (public.is_admin());

-- 2) atividades e cadastros_auxiliares: todos autenticados leem; somente admin altera
create policy "atividades_leitura_autenticados" on public.atividades
  for select using (auth.role() = 'authenticated');
create policy "atividades_escrita_admin" on public.atividades
  for all using (public.is_admin()) with check (public.is_admin());

create policy "aux_leitura_autenticados" on public.cadastros_auxiliares
  for select using (auth.role() = 'authenticated');
create policy "aux_escrita_admin" on public.cadastros_auxiliares
  for all using (public.is_admin()) with check (public.is_admin());

-- 3) rdos: encarregado cria e lê apenas os seus; NÃO pode atualizar nem deletar; admin tem acesso total
create policy "rdos_select" on public.rdos
  for select using (public.is_admin() or encarregado_id = auth.uid());
create policy "rdos_insert_encarregado" on public.rdos
  for insert with check (encarregado_id = auth.uid() or public.is_admin());
create policy "rdos_update_delete_admin" on public.rdos
  for update using (public.is_admin());
create policy "rdos_delete_admin" on public.rdos
  for delete using (public.is_admin());

-- 4) rdo_itens: encarregado insere nos próprios RDOs e lê os seus; somente admin atualiza/deleta
create policy "rdo_itens_select" on public.rdo_itens
  for select using (
    public.is_admin() or exists (
      select 1 from public.rdos r where r.id = rdo_id and r.encarregado_id = auth.uid()
    )
  );
create policy "rdo_itens_insert" on public.rdo_itens
  for insert with check (
    public.is_admin() or exists (
      select 1 from public.rdos r where r.id = rdo_id and r.encarregado_id = auth.uid()
    )
  );
create policy "rdo_itens_update_admin" on public.rdo_itens
  for update using (public.is_admin());
create policy "rdo_itens_delete_admin" on public.rdo_itens
  for delete using (public.is_admin());

-- 5) View financeira exclusiva para o ADM (security_invoker respeita RLS de atividade_tarifas)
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
```

---

### 7. Catálogo Inicial de Referência (Amostra Real da Planilha `TARIFAS_ARAUCO.xlsx`)

Use esta estrutura para o seed inicial e permita que o ADM importe ou cadastre todos os 111 itens da Proposta 11.136 Rev 006 (observação: padronizar o item 5 `4000588` de `UM` para `UN`):

| Código SAP | Nome Amigável (Campo) | Nome Técnico SAP | Medida | Tipo Cálculo | Preço 1,50% (R\$) |
| :--- | :--- | :--- | :--- | :--- | ---: |
| `4000584` | Construção de Caixa de Contenção | T1-CONST DE CAIXA DE CONTENCAO | UN | `unit_batch` | 254,42 |
| `4000585` | Limpeza de Caixa de Contenção | T1-LIMPEZA DE CAIXA DE CONTENCAO | UN | `unit_batch` | 200,41 |
| `4000586` | Construção de Saída d'Água | T1-CONST DE SAIDAS DAGUA | UN | `unit_batch` | 175,30 |
| `4000587` | Limpeza de Saída d'Água | T1-LIMPEZA DE SAIDAS DAGUA | UN | `unit_batch` | 147,91 |
| `4000609` | Patrolamento de Estrada | T1-PATROLAMENTO | M² | `area` | 0,15 |
| `4000613` | Escavação e Carregamento | T1-ESCAVACAO E CARREGAMENTO | M³ | `volume` | 5,57 |
| `4000614` | Preparo de Leito com Solo (10cm) | T1-PREPARO LEITO C/ SOLO N1 10cm | M³ | `volume` | 9,84 |
| `4000615` | Preparo de Leito com Solo (15cm) | T1-PREPARO LEITO C/ SOLO N1 15cm | M³ | `volume` | 12,95 |
| `4000616` | Preparo de Leito com Solo (20cm) | T1-PREPARO LEITO C/ SOLO N1 20cm | M³ | `volume` | 12,90 |
| `4000617` | Preparo de Leito com Solo (25cm) | T1-PREPARO LEITO C/ SOLO N1 25cm | M³ | `volume` | 18,48 |
| `4000622` | Serviço de Caminhão Prancha | T1-SERVICO DE CAMINHAO PRANCHA | KM | `direct` | 16,20 |
| `4000623` | Transporte de Solos (DMT 0 a 2,5 km) | T01-TRANSP SOLOS DMT 0 - 2,5 km | M³ | `volume` | 13,31 |
| `4000624` | Transporte de Solos (DMT 2,5 a 5 km) | T02-TRANSP SOLOS DMT 2,5 - 5 km | M³ | `volume` | 16,08 |
| `4000661` | Hora Máquina — Motoniveladora | T1-MOTONIVELADORA (HT) | HT | `hourmeter` | 635,71 |
| `4000662` | Hora Máquina — Escavadeira Hidráulica | T1-ESCAVADEIRA HIDRAULICA (HT) | HT | `hourmeter` | 552,55 |
| `4000663` | Hora Máquina — Retroescavadeira | T1-RETRO ESCAVADEIRA (HT) | HT | `hourmeter` | 384,32 |
| `4000664` | Hora Máquina — Rolo Compactador | T1-ROLO COMPACTADOR (HT) | HT | `hourmeter` | 399,75 |
| `4001625` | Derrubada de Árvores (Alargamento) | DERRUBADA DE ÁRVORES | M² | `area` | 3,58 |

---

### 8. Requisitos de Entrega no Google AI Studio

1. Entregue a aplicação completa em **React + TypeScript + Tailwind CSS**, com cliente Supabase configurado via variáveis de ambiente (`VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY`) e **modo demonstração local** automático caso as credenciais ainda não estejam preenchidas, permitindo testar imediatamente o login nos dois perfis (`Encarregado` e `ADM`).
2. Garanta validação rigorosa em todos os formulários (impedindo `HF <= HI`, dimensões zeradas ou negativas e envio de carrinho vazio).
3. Implemente a exportação real em **Excel (`.xlsx`)** e **PDF** no painel do ADM.
4. Inclua um arquivo `supabase_schema.sql` pronto para colar no SQL Editor do Supabase.

## FIM DO PROMPT PARA O GOOGLE AI STUDIO
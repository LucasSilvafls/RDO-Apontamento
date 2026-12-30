import type {
  AdminActivity,
  AdminDashboardMetrics,
  AdminFinancialItem,
  AdminRdoDetail,
  AuxiliaryRecord,
  CalculationType,
  DailyEquipmentHoursPoint,
  DailyFrontVolumePoint,
  DashboardFilters,
  EquipmentHourmeterPoint,
  FieldActivity,
  FieldRdo,
  FrontVolumePoint,
  OperationalAnalytics,
  PeriodPreset,
  Profile,
  RdoHeaderInput,
  RdoItem,
  UnitMeasure,
  UserRole,
} from './types';

export interface CalculationResult {
  ok: boolean;
  value: number;
  error?: string;
}

export interface UnitBatchRowInput {
  quantidade: number;
  talhao: string;
  trecho: string;
}

export function roundTo(value: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

/**
 * Volume (M³): Comprimento × Largura × Espessura
 */
export function calculateVolume(
  comprimento: number,
  largura: number,
  espessura: number
): CalculationResult {
  if (!Number.isFinite(comprimento) || comprimento <= 0) {
    return { ok: false, value: 0, error: 'Informe um comprimento maior que zero.' };
  }
  if (!Number.isFinite(largura) || largura <= 0) {
    return { ok: false, value: 0, error: 'Informe uma largura maior que zero.' };
  }
  if (!Number.isFinite(espessura) || espessura <= 0) {
    return { ok: false, value: 0, error: 'Informe uma espessura maior que zero.' };
  }
  return { ok: true, value: roundTo(comprimento * largura * espessura, 3) };
}

/**
 * Área (M²): Comprimento/Qtd × Largura × Fator (padrão 1)
 */
export function calculateArea(
  comprimento: number,
  largura: number,
  fator = 1
): CalculationResult {
  if (!Number.isFinite(comprimento) || comprimento <= 0) {
    return { ok: false, value: 0, error: 'Informe um comprimento/quantidade maior que zero.' };
  }
  if (!Number.isFinite(largura) || largura <= 0) {
    return { ok: false, value: 0, error: 'Informe uma largura maior que zero.' };
  }
  if (!Number.isFinite(fator) || fator <= 0) {
    return { ok: false, value: 0, error: 'O fator/altura deve ser maior que zero.' };
  }
  return { ok: true, value: roundTo(comprimento * largura * fator, 3) };
}

/**
 * Horímetro (HT / HD): HF - HI com validação estrita HF > HI
 */
export function calculateHourmeter(
  horimetroInicial: number,
  horimetroFinal: number
): CalculationResult {
  if (!Number.isFinite(horimetroInicial) || horimetroInicial < 0) {
    return { ok: false, value: 0, error: 'Horímetro inicial deve ser um número válido (>= 0).' };
  }
  if (!Number.isFinite(horimetroFinal) || horimetroFinal <= 0) {
    return { ok: false, value: 0, error: 'Horímetro final deve ser maior que zero.' };
  }
  if (horimetroFinal <= horimetroInicial) {
    return {
      ok: false,
      value: 0,
      error: 'Horímetro final (HF) deve ser estritamente maior que o inicial (HI).',
    };
  }
  return { ok: true, value: roundTo(horimetroFinal - horimetroInicial, 2) };
}

/**
 * Lote de Unidades (UN): valida e soma múltiplas linhas rápidas
 */
export function calculateUnitBatch(rows: UnitBatchRowInput[]): CalculationResult {
  if (!Array.isArray(rows) || rows.length === 0) {
    return { ok: false, value: 0, error: 'Adicione pelo menos uma linha de lançamento.' };
  }
  let total = 0;
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (!Number.isFinite(row.quantidade) || row.quantidade <= 0) {
      return {
        ok: false,
        value: 0,
        error: `Linha ${i + 1}: informe uma quantidade maior que zero.`,
      };
    }
    total += row.quantidade;
  }
  return { ok: true, value: roundTo(total, 3) };
}

/**
 * Direto (KM / DIÁRIA): valida quantidade > 0
 */
export function calculateDirect(quantidade: number): CalculationResult {
  if (!Number.isFinite(quantidade) || quantidade <= 0) {
    return { ok: false, value: 0, error: 'Informe uma quantidade maior que zero.' };
  }
  return { ok: true, value: roundTo(quantidade, 3) };
}

/**
 * Regra financeira oficial (exclusiva ADM): quantidade × preco_1_50
 */
export function calculateFinancialValue(quantidade: number, preco_1_50: number): number {
  if (!Number.isFinite(quantidade) || !Number.isFinite(preco_1_50)) return 0;
  return roundTo(quantidade * preco_1_50, 2);
}

/**
 * Remove qualquer propriedade financeira antes de expor atividades ao perfil Encarregado
 */
export function stripTariffsForField(activities: AdminActivity[]): FieldActivity[] {
  return activities.map((act) => ({
    id: act.id,
    codigo_sap: act.codigo_sap,
    nome_amigavel: act.nome_amigavel,
    nome_tecnico_sap: act.nome_tecnico_sap,
    unidade: act.unidade,
    tipo_calculo: act.tipo_calculo,
    grupo_dmt: act.grupo_dmt,
    dmt_faixa: act.dmt_faixa ?? null,
    equipamentos_permitidos: act.equipamentos_permitidos ?? null,
    ativo: act.ativo,
    updated_at: act.updated_at,
  }));
}

/**
 * Normaliza papel de usuário vindo do banco ou payload HTTP
 */
export function normalizeUserRole(raw: unknown): UserRole {
  if (raw === 'admin' || raw === 'gestor' || raw === 'encarregado') {
    return raw;
  }
  return 'encarregado';
}

/**
 * Perfis com acesso aos painéis de gestão (Indicadores, Analítico e Conferência)
 */
export function isManagementRole(role: UserRole | null | undefined): boolean {
  return role === 'admin' || role === 'gestor';
}

/**
 * Guarda RBAC: valida acesso administrativo exclusivo (Cadastros, Tarifas e Usuários)
 */
export function assertAdminRole(user: Profile | null | undefined): void {
  if (!user || user.role !== 'admin' || !user.ativo) {
    throw new Error('Acesso negado: recurso exclusivo para perfil administrativo (ADM).');
  }
}

/**
 * Guarda RBAC: valida acesso aos painéis de gestão e conferência (ADM ou Gestor)
 */
export function assertManagementRole(user: Profile | null | undefined): void {
  if (!user || !isManagementRole(user.role) || !user.ativo) {
    throw new Error('Acesso negado: recurso exclusivo para perfil administrativo ou gestor.');
  }
}

/**
 * Imutabilidade pós-envio: encarregado nunca edita RDO já enviado/travado
 */
export function canEditRdo(user: Profile | null | undefined, rdo: Pick<FieldRdo, 'travado'>): boolean {
  if (!user || !user.ativo) return false;
  if (isManagementRole(user.role)) return true;
  return !rdo.travado;
}

/**
 * Seleciona automaticamente a atividade/tarifa SAP correspondente à faixa de DMT
 */
export function resolveDmtActivity<T extends FieldActivity>(
  activities: T[],
  grupoDmt: string | null,
  dmtFaixa: string
): T | null {
  if (!grupoDmt) return null;
  return (
    activities.find(
      (a) => a.ativo && a.grupo_dmt === grupoDmt && (a.dmt_faixa === dmtFaixa || a.nome_amigavel.includes(dmtFaixa))
    ) ?? null
  );
}

export const ELEVACAO_ESTRADA_PACK_PREFIX = 'elevacao_estrada_';

export interface ElevacaoLeitoOption {
  key: '10cm' | '15cm' | '20cm' | '25cm';
  label: string;
  espessuraMeters: string;
  grupoDmt: string;
}

export const ELEVACAO_LEITO_OPTIONS: ElevacaoLeitoOption[] = [
  { key: '10cm', label: '10 cm', espessuraMeters: '0.1', grupoDmt: 'elevacao_estrada_10cm' },
  { key: '15cm', label: '15 cm', espessuraMeters: '0.15', grupoDmt: 'elevacao_estrada_15cm' },
  { key: '20cm', label: '20 cm', espessuraMeters: '0.2', grupoDmt: 'elevacao_estrada_20cm' },
  { key: '25cm', label: '25 cm', espessuraMeters: '0.25', grupoDmt: 'elevacao_estrada_25cm' },
];

export function isElevacaoEstradaPackGroup(grupoDmt: string | null | undefined): boolean {
  return Boolean(grupoDmt && grupoDmt.startsWith(ELEVACAO_ESTRADA_PACK_PREFIX));
}

export function extractElevacaoLeitoKey(
  grupoDmt: string | null | undefined
): ElevacaoLeitoOption['key'] | null {
  if (!isElevacaoEstradaPackGroup(grupoDmt)) return null;
  const suffix = grupoDmt!.slice(ELEVACAO_ESTRADA_PACK_PREFIX.length);
  const found = ELEVACAO_LEITO_OPTIONS.find((opt) => opt.key === suffix);
  return found ? found.key : null;
}

export function resolveElevacaoEstradaActivity<T extends FieldActivity>(
  activities: T[],
  leitoKey: ElevacaoLeitoOption['key'],
  dmtFaixa: string
): T | null {
  return resolveDmtActivity(activities, `${ELEVACAO_ESTRADA_PACK_PREFIX}${leitoKey}`, dmtFaixa);
}

export interface ResolvedActivityEquipments {
  mode: 'manual' | 'auto' | 'all';
  equipamentos: AuxiliaryRecord[];
  matchedCategoryLabel?: string;
}

interface EquipmentCategoryRule {
  label: string;
  activityPatterns: RegExp[];
  equipmentPatterns: RegExp[];
  excludeEquipmentPatterns?: RegExp[];
}

function normalizeMatchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

const EQUIPMENT_CATEGORY_RULES: EquipmentCategoryRule[] = [
  {
    label: 'Caminhão Plataforma',
    activityPatterns: [/\bcaminhao\s+plataforma\b/, /\bplataforma\b/],
    equipmentPatterns: [/\bplataforma\b/],
  },
  {
    label: 'Caminhão / Carreta Prancha',
    activityPatterns: [/\bprancha\b/],
    equipmentPatterns: [/\bprancha\b/],
  },
  {
    label: 'Caminhão Caçamba / Basculante',
    activityPatterns: [/\bcacamba\b/, /\bbasculante\b/],
    equipmentPatterns: [/\bcacamba\b/, /\bbasculante\b/],
  },
  {
    label: 'Caminhão Pipa',
    activityPatterns: [/\bpipa\b/],
    equipmentPatterns: [/\bpipa\b/],
  },
  {
    label: 'Motoniveladora',
    activityPatterns: [/\bmotoniveladora\b/],
    equipmentPatterns: [/\bmotoniveladora\b/],
  },
  {
    // Deve vir antes de Escavadeira para não haver colisão com "retroescavadeira"
    label: 'Retroescavadeira',
    activityPatterns: [/\bretro\s*escav/],
    equipmentPatterns: [/\bretro\s*escav/],
  },
  {
    label: 'Escavadeira Hidráulica',
    activityPatterns: [/\bescavadeira\b/, /\bescav\./],
    equipmentPatterns: [/\bescavadeira\b/, /\bescav\./],
    excludeEquipmentPatterns: [/\bretro\s*escav/],
  },
  {
    label: 'Rolo Compactador',
    activityPatterns: [/\brolo\s+compactador\b/, /\brolo\b/],
    equipmentPatterns: [/\brolo\b/],
  },
  {
    label: 'Pá Carregadeira',
    activityPatterns: [/\bpa\s+carregadeira\b/, /\bcarregadeira\b/],
    equipmentPatterns: [/\bcarregadeira\b/],
  },
  {
    label: 'Trator Esteira',
    activityPatterns: [/\btrator\s+(de\s+)?esteira\b/],
    equipmentPatterns: [/\besteira\b/],
  },
  {
    label: 'Trator Grade',
    activityPatterns: [/\btrator\s+(de\s+)?grade\b/],
    equipmentPatterns: [/\bgrade\b/, /\btrator\s+agricola\b/],
  },
];

/**
 * Resolve os equipamentos permitidos para uma atividade (modo híbrido):
 * 1. Vínculo manual (equipamentos_permitidos) definido pelo ADM tem prioridade absoluta.
 * 2. Sem vínculo manual, atividades de equipamento (DIÁRIA, HD, HT, KM ou prefixo específico)
 *    usam detecção automática pelo título/nome técnico da atividade.
 * 3. Demais atividades liberam todos os equipamentos ativos.
 */
export function resolveAllowedEquipmentsForActivity(
  activity: Pick<
    FieldActivity,
    'nome_amigavel' | 'nome_tecnico_sap' | 'unidade' | 'equipamentos_permitidos'
  >,
  allEquipamentos: AuxiliaryRecord[]
): ResolvedActivityEquipments {
  const activeEquipamentos = allEquipamentos.filter(
    (eq) => eq.tipo === 'equipamento' && eq.ativo
  );

  // 1. Prioridade total ao vínculo manual definido pelo ADM
  const manualIds = Array.isArray(activity.equipamentos_permitidos)
    ? activity.equipamentos_permitidos.filter(Boolean)
    : [];
  if (manualIds.length > 0) {
    const idSet = new Set(manualIds);
    return {
      mode: 'manual',
      equipamentos: activeEquipamentos.filter((eq) => idSet.has(eq.id)),
    };
  }

  // 2. Detecção automática híbrida para atividades vinculadas a equipamento específico
  const normalizedTitle = normalizeMatchText(
    `${activity.nome_amigavel} ${activity.nome_tecnico_sap}`
  );
  const isEquipmentScopedActivity =
    activity.unidade === 'DIÁRIA' ||
    activity.unidade === 'HD' ||
    activity.unidade === 'HT' ||
    activity.unidade === 'KM' ||
    /^(diaria|a disposicao|hora maquina)\b/.test(normalizedTitle);

  if (isEquipmentScopedActivity) {
    const matchedRule = EQUIPMENT_CATEGORY_RULES.find((rule) =>
      rule.activityPatterns.some((pattern) => pattern.test(normalizedTitle))
    );

    if (matchedRule) {
      const filtered = activeEquipamentos.filter((eq) => {
        const eqText = normalizeMatchText(`${eq.nome} ${eq.codigo ?? ''}`);
        const matches = matchedRule.equipmentPatterns.some((p) => p.test(eqText));
        if (!matches) return false;
        if (
          matchedRule.excludeEquipmentPatterns &&
          matchedRule.excludeEquipmentPatterns.some((p) => p.test(eqText))
        ) {
          return false;
        }
        return true;
      });

      return {
        mode: 'auto',
        equipamentos: filtered,
        matchedCategoryLabel: matchedRule.label,
      };
    }
  }

  // 3. Atividades genéricas: libera todos os equipamentos ativos
  return {
    mode: 'all',
    equipamentos: activeEquipamentos,
  };
}

export function formatNumberBR(value: number, maxDecimals = 2): string {
  return new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxDecimals,
  }).format(value);
}

export function formatBRL(value: number): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

export function formatDateBR(isoDate: string): string {
  if (!isoDate) return '—';
  const [y, m, d] = isoDate.slice(0, 10).split('-');
  if (!y || !m || !d) return isoDate;
  return `${d}/${m}/${y}`;
}

export function formatFormulaSummary(
  item: Pick<
    RdoItem,
    | 'comprimento'
    | 'largura'
    | 'espessura_fator'
    | 'horimetro_inicial'
    | 'horimetro_final'
    | 'quantidade_calculada'
  >,
  calcType: CalculationType,
  unit: UnitMeasure
): string {
  if (calcType === 'volume' && item.comprimento != null && item.largura != null && item.espessura_fator != null) {
    return `${formatNumberBR(item.comprimento)} × ${formatNumberBR(item.largura)} × ${formatNumberBR(item.espessura_fator)} = ${formatNumberBR(item.quantidade_calculada, 3)} ${unit}`;
  }
  if (calcType === 'area' && item.comprimento != null && item.largura != null) {
    const f = item.espessura_fator ?? 1;
    if (f !== 1) {
      return `${formatNumberBR(item.comprimento)} × ${formatNumberBR(item.largura)} × ${formatNumberBR(f)} = ${formatNumberBR(item.quantidade_calculada, 3)} ${unit}`;
    }
    return `${formatNumberBR(item.comprimento)} × ${formatNumberBR(item.largura)} = ${formatNumberBR(item.quantidade_calculada, 3)} ${unit}`;
  }
  if (calcType === 'hourmeter' && item.horimetro_inicial != null && item.horimetro_final != null) {
    return `HI ${formatNumberBR(item.horimetro_inicial, 2)} / HF ${formatNumberBR(item.horimetro_final, 2)} = ${formatNumberBR(item.quantidade_calculada, 2)} ${unit}`;
  }
  return `${formatNumberBR(item.quantidade_calculada, 3)} ${unit}`;
}

function toIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Resolve intervalo [start, end] (YYYY-MM-DD) para os botões de filtro do Painel ADM
 */
export function resolveDateRange(
  preset: PeriodPreset,
  customStart: string,
  customEnd: string,
  referenceDate: Date = new Date()
): { start: string; end: string } {
  const today = new Date(referenceDate.getFullYear(), referenceDate.getMonth(), referenceDate.getDate());

  if (preset === 'personalizado') {
    const fallback = toIsoDate(today);
    return {
      start: customStart || fallback,
      end: customEnd || customStart || fallback,
    };
  }

  if (preset === 'ontem') {
    const yesterday = new Date(today);
    yesterday.setDate(today.getDate() - 1);
    const iso = toIsoDate(yesterday);
    return { start: iso, end: iso };
  }

  if (preset === 'semana_atual') {
    const day = today.getDay(); // 0 = domingo
    const diffToMonday = day === 0 ? 6 : day - 1;
    const monday = new Date(today);
    monday.setDate(today.getDate() - diffToMonday);
    return { start: toIsoDate(monday), end: toIsoDate(today) };
  }

  if (preset === '15_dias') {
    const start = new Date(today);
    start.setDate(today.getDate() - 14);
    return { start: toIsoDate(start), end: toIsoDate(today) };
  }

  if (preset === '20_dias') {
    const start = new Date(today);
    start.setDate(today.getDate() - 19);
    return { start: toIsoDate(start), end: toIsoDate(today) };
  }

  // mes_completo
  const firstDay = new Date(today.getFullYear(), today.getMonth(), 1);
  const lastDay = new Date(today.getFullYear(), today.getMonth() + 1, 0);
  return { start: toIsoDate(firstDay), end: toIsoDate(lastDay) };
}

/**
 * Monta visão detalhada financeira para o ADM e aplica filtros de período + escopo
 */
export function buildAdminRdoDetails(
  rdos: FieldRdo[],
  activities: AdminActivity[],
  auxiliaries: AuxiliaryRecord[],
  profiles: Profile[]
): AdminRdoDetail[] {
  const actMap = new Map(activities.map((a) => [a.id, a]));
  const auxMap = new Map(auxiliaries.map((x) => [x.id, x]));
  const profMap = new Map(profiles.map((p) => [p.id, p]));

  return rdos
    .map((rdo) => {
      const enrichedItens: AdminFinancialItem[] = rdo.itens.map((item) => {
        const act = actMap.get(item.atividade_id);
        const preco = act?.preco_1_50 ?? 0;
        const subtotal = calculateFinancialValue(item.quantidade_calculada, preco);
        return {
          ...item,
          codigo_sap: act?.codigo_sap ?? '—',
          nome_amigavel: act?.nome_amigavel ?? 'Atividade removida',
          nome_tecnico_sap: act?.nome_tecnico_sap ?? '—',
          unidade: act?.unidade ?? 'UN',
          tipo_calculo: act?.tipo_calculo ?? 'direct',
          preco_1_50: preco,
          valor_total_1_50: subtotal,
        };
      });

      const valorTotalRdo = roundTo(
        enrichedItens.reduce((acc, it) => acc + it.valor_total_1_50, 0),
        2
      );

      return {
        ...rdo,
        encarregado_nome: profMap.get(rdo.encarregado_id)?.nome ?? 'Encarregado',
        frente_nome: auxMap.get(rdo.frente_id)?.nome ?? '—',
        fazenda_nome: auxMap.get(rdo.fazenda_id)?.nome ?? '—',
        tecnico_nome: auxMap.get(rdo.tecnico_id)?.nome ?? '—',
        tst_nome: auxMap.get(rdo.tst_id)?.nome ?? '—',
        conferido_por_nome: rdo.conferido_por ? profMap.get(rdo.conferido_por)?.nome ?? 'ADM' : null,
        itens: enrichedItens,
        valor_total_rdo: valorTotalRdo,
      };
    })
    .sort((a, b) => b.data_rdo.localeCompare(a.data_rdo) || b.created_at.localeCompare(a.created_at));
}

export function filterAdminRdos(
  details: AdminRdoDetail[],
  filters: DashboardFilters,
  referenceDate: Date = new Date()
): AdminRdoDetail[] {
  const { start, end } = resolveDateRange(
    filters.preset,
    filters.customStart,
    filters.customEnd,
    referenceDate
  );

  return details.filter((rdo) => {
    if (rdo.data_rdo < start || rdo.data_rdo > end) return false;
    if (filters.encarregadoId !== 'all' && rdo.encarregado_id !== filters.encarregadoId) return false;
    if (filters.frenteId !== 'all' && rdo.frente_id !== filters.frenteId) return false;
    if (filters.fazendaId !== 'all' && rdo.fazenda_id !== filters.fazendaId) return false;
    if (filters.status !== 'all' && rdo.status_conferencia !== filters.status) return false;
    return true;
  });
}

export function computeAdminDashboardMetrics(filteredRdos: AdminRdoDetail[]): AdminDashboardMetrics {
  const totaisPorUnidade: Record<UnitMeasure, number> = {
    'M³': 0,
    'M²': 0,
    UN: 0,
    HT: 0,
    HD: 0,
    KM: 0,
    DIÁRIA: 0,
  };

  let producaoTotal = 0;
  let totalAtividades = 0;
  let pendentesCount = 0;
  let conferidosCount = 0;
  let aprovadosCount = 0;

  const diasDistintos = new Set<string>();
  const dailyMap = new Map<string, { valor: number; atividades: number }>();
  const foremanMap = new Map<
    string,
    { nome: string; valor: number; dias: Set<string>; atividades: number; rdos: number }
  >();
  const topActMap = new Map<
    string,
    {
      atividadeId: string;
      codigoSap: string;
      nomeAmigavel: string;
      unidade: UnitMeasure;
      quantidadeTotal: number;
      valorTotal: number;
    }
  >();

  for (const rdo of filteredRdos) {
    if (rdo.status_conferencia === 'pendente') pendentesCount++;
    else if (rdo.status_conferencia === 'conferido') conferidosCount++;
    else if (rdo.status_conferencia === 'aprovado') aprovadosCount++;

    if (rdo.itens.length > 0) {
      diasDistintos.add(rdo.data_rdo);
    }

    const daily = dailyMap.get(rdo.data_rdo) ?? { valor: 0, atividades: 0 };
    daily.valor = roundTo(daily.valor + rdo.valor_total_rdo, 2);
    daily.atividades += rdo.itens.length;
    dailyMap.set(rdo.data_rdo, daily);

    const foreman = foremanMap.get(rdo.encarregado_id) ?? {
      nome: rdo.encarregado_nome,
      valor: 0,
      dias: new Set<string>(),
      atividades: 0,
      rdos: 0,
    };
    foreman.valor = roundTo(foreman.valor + rdo.valor_total_rdo, 2);
    if (rdo.itens.length > 0) foreman.dias.add(rdo.data_rdo);
    foreman.atividades += rdo.itens.length;
    foreman.rdos += 1;
    foremanMap.set(rdo.encarregado_id, foreman);

    producaoTotal = roundTo(producaoTotal + rdo.valor_total_rdo, 2);
    totalAtividades += rdo.itens.length;

    for (const item of rdo.itens) {
      totaisPorUnidade[item.unidade] = roundTo(
        (totaisPorUnidade[item.unidade] ?? 0) + item.quantidade_calculada,
        3
      );

      const actEntry = topActMap.get(item.atividade_id) ?? {
        atividadeId: item.atividade_id,
        codigoSap: item.codigo_sap,
        nomeAmigavel: item.nome_amigavel,
        unidade: item.unidade,
        quantidadeTotal: 0,
        valorTotal: 0,
      };
      actEntry.quantidadeTotal = roundTo(actEntry.quantidadeTotal + item.quantidade_calculada, 3);
      actEntry.valorTotal = roundTo(actEntry.valorTotal + item.valor_total_1_50, 2);
      topActMap.set(item.atividade_id, actEntry);
    }
  }

  const evolucaoDiaria = Array.from(dailyMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, data]) => ({
      date,
      label: formatDateBR(date).slice(0, 5),
      valor: data.valor,
      atividades: data.atividades,
    }));

  const comparacaoEncarregados = Array.from(foremanMap.entries())
    .map(([encarregadoId, data]) => ({
      encarregadoId,
      nome: data.nome,
      valor: data.valor,
      diasProdutivos: data.dias.size,
      atividades: data.atividades,
      rdos: data.rdos,
    }))
    .sort((a, b) => b.valor - a.valor);

  const topAtividades = Array.from(topActMap.values())
    .sort((a, b) => b.valorTotal - a.valorTotal)
    .slice(0, 8);

  return {
    producaoTotal,
    totalAtividades,
    diasProdutivos: diasDistintos.size,
    totalRdos: filteredRdos.length,
    pendentesCount,
    conferidosCount,
    aprovadosCount,
    totaisPorUnidade,
    evolucaoDiaria,
    comparacaoEncarregados,
    topAtividades,
  };
}

export function normalizeEquipmentLabel(raw: string | null | undefined): string {
  const cleaned = (raw ?? '').trim().replace(/\s+/g, ' ');
  return cleaned.length > 0 ? cleaned : 'Sem Equipamento';
}

/**
 * Consolida indicadores operacionais para o Dashboard Analítico (ADM):
 * - Volume/produção executada por Frente de Serviço e evolução diária (M³)
 * - Horímetro e horas trabalhadas (HT/HD) por Equipamento e evolução diária da frota
 */
export function computeOperationalAnalytics(
  filteredRdos: AdminRdoDetail[]
): OperationalAnalytics {
  const frontMap = new Map<
    string,
    {
      frenteId: string;
      frenteNome: string;
      volumeM3: number;
      areaM2: number;
      unidadesUN: number;
      horasHT: number;
      valorTotal: number;
      lancamentos: number;
      rdos: number;
    }
  >();

  const dailyFrontM3Map = new Map<string, Map<string, number>>();

  const equipmentMap = new Map<
    string,
    {
      equipamento: string;
      horasTrabalhadas: number;
      horimetroInicialMin: number | null;
      horimetroFinalMax: number | null;
      lancamentos: number;
      frentes: Set<string>;
      valorTotal: number;
    }
  >();

  const dailyFleetMap = new Map<
    string,
    {
      horasTotais: number;
      equipamentos: Set<string>;
    }
  >();

  let totalVolumeM3 = 0;
  let totalAreaM2 = 0;
  let totalUnidadesUN = 0;
  let totalHorasHT = 0;

  for (const rdo of filteredRdos) {
    const frontEntry = frontMap.get(rdo.frente_id) ?? {
      frenteId: rdo.frente_id,
      frenteNome: rdo.frente_nome,
      volumeM3: 0,
      areaM2: 0,
      unidadesUN: 0,
      horasHT: 0,
      valorTotal: 0,
      lancamentos: 0,
      rdos: 0,
    };

    frontEntry.rdos += 1;
    frontEntry.lancamentos += rdo.itens.length;
    frontEntry.valorTotal = roundTo(frontEntry.valorTotal + rdo.valor_total_rdo, 2);
    frontMap.set(rdo.frente_id, frontEntry);

    if (!dailyFrontM3Map.has(rdo.data_rdo)) {
      dailyFrontM3Map.set(rdo.data_rdo, new Map<string, number>());
    }
    const dayFrontMap = dailyFrontM3Map.get(rdo.data_rdo)!;

    for (const item of rdo.itens) {
      if (item.unidade === 'M³') {
        frontEntry.volumeM3 = roundTo(frontEntry.volumeM3 + item.quantidade_calculada, 3);
        totalVolumeM3 = roundTo(totalVolumeM3 + item.quantidade_calculada, 3);
        const prevM3 = dayFrontMap.get(rdo.frente_nome) ?? 0;
        dayFrontMap.set(rdo.frente_nome, roundTo(prevM3 + item.quantidade_calculada, 3));
      } else if (item.unidade === 'M²') {
        frontEntry.areaM2 = roundTo(frontEntry.areaM2 + item.quantidade_calculada, 3);
        totalAreaM2 = roundTo(totalAreaM2 + item.quantidade_calculada, 3);
      } else if (item.unidade === 'UN') {
        frontEntry.unidadesUN = roundTo(frontEntry.unidadesUN + item.quantidade_calculada, 3);
        totalUnidadesUN = roundTo(totalUnidadesUN + item.quantidade_calculada, 3);
      }

      const isHourmeterItem =
        item.tipo_calculo === 'hourmeter' || item.unidade === 'HT' || item.unidade === 'HD';

      if (isHourmeterItem) {
        frontEntry.horasHT = roundTo(frontEntry.horasHT + item.quantidade_calculada, 2);
        totalHorasHT = roundTo(totalHorasHT + item.quantidade_calculada, 2);

        const eqLabel = normalizeEquipmentLabel(item.equipamentos);
        const eqEntry = equipmentMap.get(eqLabel) ?? {
          equipamento: eqLabel,
          horasTrabalhadas: 0,
          horimetroInicialMin: null,
          horimetroFinalMax: null,
          lancamentos: 0,
          frentes: new Set<string>(),
          valorTotal: 0,
        };

        eqEntry.horasTrabalhadas = roundTo(
          eqEntry.horasTrabalhadas + item.quantidade_calculada,
          2
        );
        eqEntry.lancamentos += 1;
        eqEntry.frentes.add(rdo.frente_nome);
        eqEntry.valorTotal = roundTo(eqEntry.valorTotal + item.valor_total_1_50, 2);

        if (item.horimetro_inicial != null && Number.isFinite(item.horimetro_inicial)) {
          eqEntry.horimetroInicialMin =
            eqEntry.horimetroInicialMin == null
              ? item.horimetro_inicial
              : Math.min(eqEntry.horimetroInicialMin, item.horimetro_inicial);
        }
        if (item.horimetro_final != null && Number.isFinite(item.horimetro_final)) {
          eqEntry.horimetroFinalMax =
            eqEntry.horimetroFinalMax == null
              ? item.horimetro_final
              : Math.max(eqEntry.horimetroFinalMax, item.horimetro_final);
        }

        equipmentMap.set(eqLabel, eqEntry);

        const fleetDay = dailyFleetMap.get(rdo.data_rdo) ?? {
          horasTotais: 0,
          equipamentos: new Set<string>(),
        };
        fleetDay.horasTotais = roundTo(fleetDay.horasTotais + item.quantidade_calculada, 2);
        fleetDay.equipamentos.add(eqLabel);
        dailyFleetMap.set(rdo.data_rdo, fleetDay);
      }
    }
  }

  const volumePorFrente: FrontVolumePoint[] = Array.from(frontMap.values()).sort(
    (a, b) => b.volumeM3 - a.volumeM3 || b.valorTotal - a.valorTotal
  );

  const frentesNomes = volumePorFrente.map((f) => f.frenteNome);

  const evolucaoVolumePorFrente: DailyFrontVolumePoint[] = Array.from(dailyFrontM3Map.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, fMap]) => {
      let totalM3 = 0;
      const row: DailyFrontVolumePoint = {
        date,
        label: formatDateBR(date).slice(0, 5),
        totalM3: 0,
      };
      for (const fname of frentesNomes) {
        const val = fMap.get(fname) ?? 0;
        row[fname] = val;
        totalM3 = roundTo(totalM3 + val, 3);
      }
      row.totalM3 = totalM3;
      return row;
    });

  const horimetroPorEquipamento: EquipmentHourmeterPoint[] = Array.from(equipmentMap.values())
    .map((entry) => ({
      equipamento: entry.equipamento,
      horasTrabalhadas: entry.horasTrabalhadas,
      horimetroInicialMin: entry.horimetroInicialMin,
      horimetroFinalMax: entry.horimetroFinalMax,
      lancamentos: entry.lancamentos,
      frentes: Array.from(entry.frentes).sort((a, b) => a.localeCompare(b)),
      valorTotal: entry.valorTotal,
    }))
    .sort((a, b) => b.horasTrabalhadas - a.horasTrabalhadas || a.equipamento.localeCompare(b.equipamento));

  const evolucaoHorasFrota: DailyEquipmentHoursPoint[] = Array.from(dailyFleetMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, data]) => ({
      date,
      label: formatDateBR(date).slice(0, 5),
      horasTotais: data.horasTotais,
      equipamentosCount: data.equipamentos.size,
    }));

  return {
    totalRdos: filteredRdos.length,
    totalVolumeM3,
    totalAreaM2,
    totalUnidadesUN,
    totalHorasHT,
    equipamentosAtivos: horimetroPorEquipamento.length,
    frenteLider: volumePorFrente[0] ?? null,
    equipamentoLider: horimetroPorEquipamento[0] ?? null,
    volumePorFrente,
    frentesNomes,
    evolucaoVolumePorFrente,
    horimetroPorEquipamento,
    evolucaoHorasFrota,
  };
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isValidIsoDate(value: string | null | undefined): value is string {
  if (!value || !ISO_DATE_RE.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

export interface FieldDraftDateRecord {
  data_rdo: string;
  updated_on: string;
}

export interface ResolveFieldHeaderParams {
  current: RdoHeaderInput;
  editedFields: ReadonlySet<keyof RdoHeaderInput>;
  last: RdoHeaderInput | null;
  draftDate: FieldDraftDateRecord | null;
  hasDraftItems: boolean;
  defaults: RdoHeaderInput;
}

/**
 * Hidrata o cabeçalho do RDO sem jamais sobrescrever campos já editados pelo encarregado
 * na sessão atual e preservando a data escolhida para o rascunho em andamento.
 */
export function resolveFieldHeaderHydration({
  current,
  editedFields,
  last,
  draftDate,
  hasDraftItems,
  defaults,
}: ResolveFieldHeaderParams): RdoHeaderInput {
  let resolvedDate = defaults.data_rdo;
  if (editedFields.has('data_rdo') && isValidIsoDate(current.data_rdo)) {
    resolvedDate = current.data_rdo;
  } else if (
    draftDate &&
    isValidIsoDate(draftDate.data_rdo) &&
    (hasDraftItems || draftDate.updated_on === defaults.data_rdo)
  ) {
    resolvedDate = draftDate.data_rdo;
  }

  return {
    data_rdo: resolvedDate,
    empresa: editedFields.has('empresa')
      ? current.empresa
      : last?.empresa || defaults.empresa,
    frente_id: editedFields.has('frente_id')
      ? current.frente_id
      : last?.frente_id || defaults.frente_id,
    fazenda_id: editedFields.has('fazenda_id')
      ? current.fazenda_id
      : last?.fazenda_id || defaults.fazenda_id,
    tecnico_id: editedFields.has('tecnico_id')
      ? current.tecnico_id
      : last?.tecnico_id || defaults.tecnico_id,
    tst_id: editedFields.has('tst_id')
      ? current.tst_id
      : last?.tst_id || defaults.tst_id,
  };
}

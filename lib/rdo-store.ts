import {
  assertAdminRole,
  assertManagementRole,
  buildAdminRdoDetails,
  isValidIsoDate,
  normalizeUserRole,
  stripTariffsForField,
  type FieldDraftDateRecord,
} from './calculations';
import {
  SEED_ACTIVITIES,
  SEED_AUDIT_LOGS,
  SEED_AUXILIARIES,
  SEED_PROFILES,
  buildSeedRdos,
} from './seed-data';
import { getSupabaseClient, isSupabaseConfigured } from './supabase';
import type {
  AdminActivity,
  AdminRdoDetail,
  AuditLog,
  AuxiliaryRecord,
  ConferenceStatus,
  DraftCartItem,
  FieldActivity,
  FieldRdo,
  PendingOfflineRdo,
  Profile,
  RdoHeaderInput,
  RdoItem,
} from './types';

const STORAGE_KEY = 'casagrande_rdo_db_v1';
const DRAFT_PREFIX = 'casagrande_rdo_draft_';
const DRAFT_DATE_PREFIX = 'casagrande_rdo_draft_date_';
const HEADER_PREFIX = 'casagrande_rdo_last_header_';
const OFFLINE_QUEUE_KEY = 'casagrande_rdo_offline_queue_v1';
const BROADCAST_CHANNEL = 'casagrande-rdo-realtime';

/**
 * Tamanho de lote por requisição ao PostgREST (sempre <= limite padrão de 1.000).
 */
export const SUPABASE_RDO_PAGE_SIZE = 500;
const MAX_PAGINATION_PAGES = 200; // trava de segurança: até 100.000 RDOs por consulta
export const REALTIME_DEBOUNCE_MS = 2500;
export const REALTIME_MAX_WAIT_MS = 8000;
export const REALTIME_SELF_MUTATION_SUPPRESS_MS = 3000;

export interface DebouncedSchedulerOptions {
  debounceMs?: number;
  maxWaitMs?: number;
  setTimeoutFn?: (fn: () => void, ms: number) => ReturnType<typeof setTimeout>;
  clearTimeoutFn?: (id: ReturnType<typeof setTimeout>) => void;
}

export interface DebouncedScheduler {
  schedule: () => void;
  cancel: () => void;
  flushNow: () => void;
}

/**
 * Agrupa rajadas de eventos Realtime: espera `debounceMs` de silêncio,
 * mas garante atualização periódica a cada `maxWaitMs` sob fluxo contínuo.
 */
export function createDebouncedScheduler(
  onFlush: () => void,
  options?: DebouncedSchedulerOptions
): DebouncedScheduler {
  const debounceMs = Math.max(0, options?.debounceMs ?? REALTIME_DEBOUNCE_MS);
  const maxWaitMs = Math.max(debounceMs, options?.maxWaitMs ?? REALTIME_MAX_WAIT_MS);
  const setTimer = options?.setTimeoutFn ?? ((fn, ms) => setTimeout(fn, ms));
  const clearTimer = options?.clearTimeoutFn ?? ((id) => clearTimeout(id));

  let debounceTimer: ReturnType<typeof setTimeout> | null = null;
  let maxWaitTimer: ReturnType<typeof setTimeout> | null = null;

  const clearTimers = () => {
    if (debounceTimer !== null) {
      clearTimer(debounceTimer);
      debounceTimer = null;
    }
    if (maxWaitTimer !== null) {
      clearTimer(maxWaitTimer);
      maxWaitTimer = null;
    }
  };

  const flush = () => {
    clearTimers();
    onFlush();
  };

  return {
    schedule() {
      if (debounceTimer !== null) {
        clearTimer(debounceTimer);
      }
      debounceTimer = setTimer(flush, debounceMs);

      if (maxWaitTimer === null && maxWaitMs > debounceMs) {
        maxWaitTimer = setTimer(flush, maxWaitMs);
      }
    },
    cancel: clearTimers,
    flushNow: flush,
  };
}

export interface RealtimeRefreshCoordinatorOptions {
  suppressWindowMs?: number;
  isHidden?: () => boolean;
  now?: () => number;
}

export interface RealtimeRefreshCoordinator {
  notifyRealtime: () => void;
  notifyVisible: () => void;
  markLocalMutation: () => void;
  runTracked: <T>(task: () => Promise<T>) => Promise<T>;
  hasPending: () => boolean;
}

/**
 * Coordena atualizações disparadas pelo Realtime:
 * - Evita sobreposição de requisições simultâneas (enfileira no máximo 1 atualização pós-término)
 * - Pausa recargas enquanto a aba estiver oculta e sincroniza ao voltar
 * - Suprime o eco do Realtime logo após uma mutação feita pelo próprio usuário
 */
export function createRealtimeRefreshCoordinator(
  onRefresh: () => void,
  options?: RealtimeRefreshCoordinatorOptions
): RealtimeRefreshCoordinator {
  const suppressWindowMs = Math.max(
    0,
    options?.suppressWindowMs ?? REALTIME_SELF_MUTATION_SUPPRESS_MS
  );
  const isHidden =
    options?.isHidden ??
    (() => typeof document !== 'undefined' && document.visibilityState === 'hidden');
  const now = options?.now ?? (() => Date.now());

  let inFlightCount = 0;
  let pendingAfterInFlight = false;
  let dirtyWhileHidden = false;
  let suppressUntil = 0;

  return {
    notifyRealtime() {
      if (now() < suppressUntil) return;
      if (isHidden()) {
        dirtyWhileHidden = true;
        return;
      }
      if (inFlightCount > 0) {
        pendingAfterInFlight = true;
        return;
      }
      onRefresh();
    },

    notifyVisible() {
      if (isHidden() || !dirtyWhileHidden) return;
      dirtyWhileHidden = false;
      if (inFlightCount > 0) {
        pendingAfterInFlight = true;
        return;
      }
      onRefresh();
    },

    markLocalMutation() {
      suppressUntil = now() + suppressWindowMs;
      pendingAfterInFlight = false;
      dirtyWhileHidden = false;
    },

    async runTracked<T>(task: () => Promise<T>): Promise<T> {
      inFlightCount++;
      try {
        return await task();
      } finally {
        inFlightCount = Math.max(0, inFlightCount - 1);
        if (inFlightCount === 0 && pendingAfterInFlight) {
          pendingAfterInFlight = false;
          if (isHidden()) {
            dirtyWhileHidden = true;
          } else if (now() >= suppressUntil) {
            onRefresh();
          }
        }
      }
    },

    hasPending() {
      return pendingAfterInFlight || dirtyWhileHidden;
    },
  };
}

export interface RealtimeSubscriptionOptions {
  /** Tempo de debounce em ms para agrupar rajadas (padrão: 2500ms) */
  debounceMs?: number;
  /** Janela máxima de espera sob fluxo contínuo em ms (padrão: 8000ms) */
  maxWaitMs?: number;
  /** Filtra eventos de `rdos` por encarregado no servidor (usado no campo) */
  encarregadoId?: string;
  /** Assina também alterações em `rdo_itens` (padrão: true; false no campo) */
  includeItems?: boolean;
  /** Nome customizado do canal Realtime */
  channelName?: string;
}

export interface AdminRdoQueryOptions {
  startDate?: string; // YYYY-MM-DD (inclusivo)
  endDate?: string; // YYYY-MM-DD (inclusivo)
  encarregadoId?: string; // 'all' ou uuid
  frenteId?: string; // 'all' ou uuid
  fazendaId?: string; // 'all' ou uuid
  status?: 'all' | ConferenceStatus;
  /** Cadastros já carregados (ou em carregamento) para evitar consultas duplicadas */
  activities?: AdminActivity[] | PromiseLike<AdminActivity[]>;
  auxiliaries?: AuxiliaryRecord[] | PromiseLike<AuxiliaryRecord[]>;
  profiles?: Profile[] | PromiseLike<Profile[]>;
}

export async function fetchAllPages<T>(
  fetchPage: (
    from: number,
    to: number
  ) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
  pageSize = SUPABASE_RDO_PAGE_SIZE
): Promise<T[]> {
  const safePageSize = Math.max(1, Math.floor(pageSize));
  const allRows: T[] = [];
  let from = 0;

  for (let page = 0; page < MAX_PAGINATION_PAGES; page++) {
    const to = from + safePageSize - 1;
    const { data, error } = await fetchPage(from, to);
    if (error) throw new Error(error.message);
    const batch = data ?? [];
    allRows.push(...batch);
    if (batch.length < safePageSize) break;
    from += safePageSize;
  }

  return allRows;
}

function mapAndDedupeFieldRdos(rows: Array<Record<string, unknown>>): FieldRdo[] {
  const byId = new Map<string, FieldRdo>();
  for (const row of rows) {
    const mapped = mapDbFieldRdo(row);
    if (!byId.has(mapped.id)) {
      byId.set(mapped.id, mapped);
    }
  }
  return Array.from(byId.values());
}

function filterFieldRdosByQueryOptions(
  rdos: FieldRdo[],
  options?: AdminRdoQueryOptions
): FieldRdo[] {
  if (!options) return rdos;
  const startDate =
    options.startDate && isValidIsoDate(options.startDate) ? options.startDate : null;
  const endDate =
    options.endDate && isValidIsoDate(options.endDate) ? options.endDate : null;

  return rdos.filter((rdo) => {
    if (startDate && rdo.data_rdo < startDate) return false;
    if (endDate && rdo.data_rdo > endDate) return false;
    if (
      options.encarregadoId &&
      options.encarregadoId !== 'all' &&
      rdo.encarregado_id !== options.encarregadoId
    ) {
      return false;
    }
    if (
      options.frenteId &&
      options.frenteId !== 'all' &&
      rdo.frente_id !== options.frenteId
    ) {
      return false;
    }
    if (
      options.fazendaId &&
      options.fazendaId !== 'all' &&
      rdo.fazenda_id !== options.fazendaId
    ) {
      return false;
    }
    if (
      options.status &&
      options.status !== 'all' &&
      rdo.status_conferencia !== options.status
    ) {
      return false;
    }
    return true;
  });
}

export interface LocalDatabaseState {
  empresaPadrao: string;
  profiles: Profile[];
  auxiliaries: AuxiliaryRecord[];
  activities: AdminActivity[];
  rdos: FieldRdo[];
  auditLogs: AuditLog[];
}

function generateId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function toNullableNumber(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

function mapDbProfile(row: Record<string, unknown>): Profile {
  const rawEquipIds = Array.isArray(row.equipamentos_permitidos)
    ? (row.equipamentos_permitidos as unknown[]).map((id) => String(id)).filter(Boolean)
    : null;
  return {
    id: String(row.id),
    nome: String(row.nome ?? ''),
    matricula: String(row.matricula ?? ''),
    email: String(row.email ?? ''),
    role: normalizeUserRole(row.role),
    frente_padrao_id: row.frente_padrao_id ? String(row.frente_padrao_id) : null,
    equipamentos_permitidos: rawEquipIds && rawEquipIds.length > 0 ? rawEquipIds : null,
    ativo: row.ativo !== false,
    created_at: String(row.created_at ?? new Date().toISOString()),
  };
}

function mapDbAuxiliary(row: Record<string, unknown>): AuxiliaryRecord {
  return {
    id: String(row.id),
    tipo: row.tipo as AuxiliaryRecord['tipo'],
    nome: String(row.nome ?? ''),
    codigo: row.codigo ? String(row.codigo) : null,
    ativo: row.ativo !== false,
    created_at: String(row.created_at ?? new Date().toISOString()),
  };
}

function mapDbFieldActivity(row: Record<string, unknown>): FieldActivity {
  const rawEquipIds = Array.isArray(row.equipamentos_permitidos)
    ? (row.equipamentos_permitidos as unknown[]).map((id) => String(id)).filter(Boolean)
    : null;
  return {
    id: String(row.id),
    codigo_sap: String(row.codigo_sap ?? ''),
    nome_amigavel: String(row.nome_amigavel ?? ''),
    nome_tecnico_sap: String(row.nome_tecnico_sap ?? ''),
    unidade: row.unidade as FieldActivity['unidade'],
    tipo_calculo: row.tipo_calculo as FieldActivity['tipo_calculo'],
    grupo_dmt: row.grupo_dmt ? String(row.grupo_dmt) : null,
    dmt_faixa: row.dmt_faixa ? String(row.dmt_faixa) : null,
    equipamentos_permitidos: rawEquipIds && rawEquipIds.length > 0 ? rawEquipIds : null,
    ativo: row.ativo !== false,
    updated_at: String(row.updated_at ?? new Date().toISOString()),
  };
}

function mapDbAdminActivity(row: Record<string, unknown>): AdminActivity {
  const base = mapDbFieldActivity(row);
  const tarifaRel = row.atividade_tarifas as
    | { preco_1_50?: number | string }
    | Array<{ preco_1_50?: number | string }>
    | null
    | undefined;
  const rawPrice = Array.isArray(tarifaRel)
    ? tarifaRel[0]?.preco_1_50
    : tarifaRel?.preco_1_50;
  return {
    ...base,
    preco_1_50: Number(rawPrice ?? 0),
  };
}

function mapDbRdoItem(row: Record<string, unknown>): RdoItem {
  return {
    id: String(row.id),
    rdo_id: String(row.rdo_id),
    atividade_id: String(row.atividade_id),
    equipamentos: String(row.equipamentos ?? ''),
    talhao: String(row.talhao ?? ''),
    trecho: String(row.trecho ?? ''),
    dmt: row.dmt ? String(row.dmt) : null,
    comprimento: toNullableNumber(row.comprimento),
    largura: toNullableNumber(row.largura),
    espessura_fator: toNullableNumber(row.espessura_fator),
    horimetro_inicial: toNullableNumber(row.horimetro_inicial),
    horimetro_final: toNullableNumber(row.horimetro_final),
    quantidade_calculada: Number(row.quantidade_calculada ?? 0),
    observacao: String(row.observacao ?? ''),
    editado_por_adm: Boolean(row.editado_por_adm),
    created_at: String(row.created_at ?? new Date().toISOString()),
  };
}

function mapDbFieldRdo(row: Record<string, unknown>): FieldRdo {
  const rawItems = Array.isArray(row.rdo_itens)
    ? (row.rdo_itens as Array<Record<string, unknown>>)
    : [];
  return {
    id: String(row.id),
    data_rdo: String(row.data_rdo ?? ''),
    empresa: String(row.empresa ?? 'Casagrande'),
    frente_id: String(row.frente_id ?? ''),
    fazenda_id: String(row.fazenda_id ?? ''),
    encarregado_id: String(row.encarregado_id ?? ''),
    tecnico_id: String(row.tecnico_id ?? ''),
    tst_id: String(row.tst_id ?? ''),
    status_conferencia: (row.status_conferencia as ConferenceStatus) || 'pendente',
    travado: row.travado !== false,
    client_sync_id: String(row.client_sync_id ?? ''),
    conferido_por: row.conferido_por ? String(row.conferido_por) : null,
    conferido_em: row.conferido_em ? String(row.conferido_em) : null,
    created_at: String(row.created_at ?? new Date().toISOString()),
    itens: rawItems
      .map(mapDbRdoItem)
      .sort((a, b) => a.created_at.localeCompare(b.created_at)),
  };
}

function createInitialState(): LocalDatabaseState {
  return {
    empresaPadrao: 'Casagrande',
    profiles: [...SEED_PROFILES],
    auxiliaries: [...SEED_AUXILIARIES],
    activities: [...SEED_ACTIVITIES],
    rdos: buildSeedRdos(),
    auditLogs: [...SEED_AUDIT_LOGS],
  };
}

function loadState(): LocalDatabaseState {
  if (typeof window === 'undefined') return createInitialState();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const seeded = createInitialState();
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(seeded));
      return seeded;
    }
    const parsed = JSON.parse(raw) as LocalDatabaseState;
    if (!parsed || !Array.isArray(parsed.activities) || !Array.isArray(parsed.rdos)) {
      const seeded = createInitialState();
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(seeded));
      return seeded;
    }
    return parsed;
  } catch {
    return createInitialState();
  }
}

function saveState(next: LocalDatabaseState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel(BROADCAST_CHANNEL);
      ch.postMessage({ type: 'db_updated', at: Date.now() });
      ch.close();
    }
  } catch {
    // Storage quota exceeded — ignore gracefully
  }
}

export function subscribeRealtimeUpdates(
  onUpdate: () => void,
  options?: RealtimeSubscriptionOptions
): () => void {
  if (typeof window === 'undefined') return () => {};

  const onStorage = (e: StorageEvent) => {
    if (e.key === STORAGE_KEY) onUpdate();
  };
  window.addEventListener('storage', onStorage);

  let channel: BroadcastChannel | null = null;
  if (typeof BroadcastChannel !== 'undefined') {
    channel = new BroadcastChannel(BROADCAST_CHANNEL);
    channel.onmessage = () => onUpdate();
  }

  const supabase = getSupabaseClient();
  let supaSub: ReturnType<NonNullable<typeof supabase>['channel']> | null = null;
  const scheduler = createDebouncedScheduler(onUpdate, {
    debounceMs: options?.debounceMs ?? REALTIME_DEBOUNCE_MS,
    maxWaitMs: options?.maxWaitMs ?? REALTIME_MAX_WAIT_MS,
    setTimeoutFn: (fn, ms) => window.setTimeout(fn, ms) as unknown as ReturnType<typeof setTimeout>,
    clearTimeoutFn: (id) => window.clearTimeout(id as unknown as number),
  });

  const encarregadoId = options?.encarregadoId;
  const includeItems = options?.includeItems ?? !encarregadoId;
  const channelName =
    options?.channelName ||
    (encarregadoId ? `public:rdos_realtime_field:${encarregadoId}` : 'public:rdos_realtime_admin');

  if (supabase && isSupabaseConfigured) {
    let builder = supabase.channel(channelName).on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'rdos',
        ...(encarregadoId ? { filter: `encarregado_id=eq.${encarregadoId}` } : {}),
      },
      () => scheduler.schedule()
    );

    if (includeItems) {
      builder = builder.on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'rdo_itens' },
        () => scheduler.schedule()
      );
    }

    supaSub = builder.subscribe();
  }

  return () => {
    window.removeEventListener('storage', onStorage);
    if (channel) channel.close();
    scheduler.cancel();
    if (supabase && supaSub) {
      supabase.removeChannel(supaSub);
    }
  };
}

// ============================================================================
// AUTENTICAÇÃO E SESSÃO (Supabase Auth + Modo Demonstração Automático)
// ============================================================================

export function getDemoProfiles(): Profile[] {
  return loadState().profiles.filter((p) => p.ativo);
}

export async function getCurrentUserSession(): Promise<Profile | null> {
  const supabase = getSupabaseClient();
  if (!supabase || !isSupabaseConfigured) return null;

  const { data: userData, error: userErr } = await supabase.auth.getUser();
  if (userErr || !userData.user) return null;

  const { data: profileRow, error: profileErr } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', userData.user.id)
    .single();

  if (profileErr || !profileRow) return null;
  const profile = mapDbProfile(profileRow as Record<string, unknown>);
  if (!profile.ativo) {
    await supabase.auth.signOut();
    return null;
  }
  return profile;
}

export function subscribeAuthChanges(onSessionChange: (user: Profile | null) => void): () => void {
  const supabase = getSupabaseClient();
  if (!supabase || !isSupabaseConfigured) return () => {};

  const {
    data: { subscription },
  } = supabase.auth.onAuthStateChange((event) => {
    if (event === 'SIGNED_OUT') {
      onSessionChange(null);
    } else if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') {
      void getCurrentUserSession().then((profile) => {
        if (profile) onSessionChange(profile);
      });
    }
  });

  return () => {
    subscription.unsubscribe();
  };
}

export async function signInWithCredentials(
  identifier: string,
  password: string
): Promise<{ user: Profile | null; error: string | null }> {
  const cleanId = identifier.trim().toLowerCase();
  if (!cleanId) {
    return { user: null, error: 'Informe seu e-mail ou matrícula.' };
  }
  if (!password || password.trim().length < 4) {
    return { user: null, error: 'Informe uma senha válida (mínimo 4 caracteres).' };
  }

  const supabase = getSupabaseClient();
  if (supabase && isSupabaseConfigured) {
    let email = cleanId;
    if (!cleanId.includes('@')) {
      try {
        const resp = await fetch('/api/auth/resolve-identifier', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ identifier: cleanId }),
        });
        if (resp.ok) {
          const payload = (await resp.json()) as { email?: string };
          email = payload.email || `${cleanId}@casagrande.com.br`;
        } else {
          email = `${cleanId}@casagrande.com.br`;
        }
      } catch {
        email = `${cleanId}@casagrande.com.br`;
      }
    }

    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error || !data.user) {
      return { user: null, error: error?.message || 'Credenciais inválidas.' };
    }
    const { data: profileRow, error: profileErr } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', data.user.id)
      .single();

    if (profileErr || !profileRow) {
      await supabase.auth.signOut();
      return { user: null, error: 'Perfil não encontrado na tabela public.profiles.' };
    }

    const profile = mapDbProfile(profileRow as Record<string, unknown>);
    if (!profile.ativo) {
      await supabase.auth.signOut();
      return { user: null, error: 'Usuário inativo. Contate o escritório ADM.' };
    }

    return { user: profile, error: null };
  }

  // Modo Demonstração Local
  const state = loadState();
  const matched = state.profiles.find(
    (p) =>
      p.ativo &&
      (p.email.toLowerCase() === cleanId ||
        p.matricula.toLowerCase() === cleanId ||
        p.nome.toLowerCase() === cleanId)
  );
  if (!matched) {
    return {
      user: null,
      error:
        'Usuário não encontrado. Em modo demonstração use adm@casagrande.com.br, matrícula 1042 (Edinei) ou 1087 (Marcos).',
    };
  }
  return { user: matched, error: null };
}

export async function signOutUser(): Promise<void> {
  const supabase = getSupabaseClient();
  if (supabase && isSupabaseConfigured) {
    await supabase.auth.signOut();
  }
}

// ============================================================================
// LEITURAS SEGURAS POR PERFIL (ISOLAMENTO FINANCEIRO ESTRITO)
// ============================================================================

export async function getEmpresaPadrao(): Promise<string> {
  const supabase = getSupabaseClient();
  if (supabase && isSupabaseConfigured) {
    const { data, error } = await supabase
      .from('configuracoes')
      .select('valor')
      .eq('chave', 'empresa_padrao')
      .maybeSingle();
    if (!error && data?.valor) return String(data.valor);
    return 'Casagrande';
  }
  return loadState().empresaPadrao;
}

export async function getAuxiliaries(): Promise<AuxiliaryRecord[]> {
  const supabase = getSupabaseClient();
  if (supabase && isSupabaseConfigured) {
    const { data, error } = await supabase
      .from('cadastros_auxiliares')
      .select('*')
      .order('nome', { ascending: true });
    if (error) throw new Error(error.message);
    return (data ?? []).map((r) => mapDbAuxiliary(r as Record<string, unknown>));
  }
  return loadState().auxiliaries;
}

/**
 * Catálogo do Encarregado: NUNCA consulta atividade_tarifas nem inclui preco_1_50
 */
export async function getFieldActivities(): Promise<FieldActivity[]> {
  const supabase = getSupabaseClient();
  if (supabase && isSupabaseConfigured) {
    const { data, error } = await supabase
      .from('atividades')
      .select(
        'id, codigo_sap, nome_amigavel, nome_tecnico_sap, unidade, tipo_calculo, grupo_dmt, dmt_faixa, equipamentos_permitidos, ativo, updated_at'
      )
      .eq('ativo', true)
      .order('codigo_sap', { ascending: true });
    if (error) throw new Error(error.message);
    return (data ?? []).map((r) => mapDbFieldActivity(r as Record<string, unknown>));
  }
  return stripTariffsForField(loadState().activities.filter((a) => a.ativo));
}

/**
 * RDOs visíveis ao Encarregado (somente os próprios, sem campos financeiros).
 * Paginado em lotes para nunca sofrer corte silencioso após 1.000 registros.
 */
export async function getFieldRdosForUser(user: Profile): Promise<FieldRdo[]> {
  const supabase = getSupabaseClient();
  if (supabase && isSupabaseConfigured) {
    const rows = await fetchAllPages<Record<string, unknown>>((from, to) =>
      supabase
        .from('rdos')
        .select('*, rdo_itens(*)')
        .eq('encarregado_id', user.id)
        .order('data_rdo', { ascending: false })
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .range(from, to)
    );
    return mapAndDedupeFieldRdos(rows);
  }

  const state = loadState();
  return state.rdos
    .filter((r) => r.encarregado_id === user.id)
    .sort((a, b) => b.data_rdo.localeCompare(a.data_rdo) || b.created_at.localeCompare(a.created_at));
}

/**
 * Catálogo completo com tarifas Preço 1,50% — ADM e Gestor
 */
export async function getAdminActivities(user: Profile): Promise<AdminActivity[]> {
  assertManagementRole(user);
  const supabase = getSupabaseClient();
  if (supabase && isSupabaseConfigured) {
    const { data, error } = await supabase
      .from('atividades')
      .select('*, atividade_tarifas(preco_1_50)')
      .order('codigo_sap', { ascending: true });
    if (error) throw new Error(error.message);
    return (data ?? []).map((r) => mapDbAdminActivity(r as Record<string, unknown>));
  }
  return [...loadState().activities].sort((a, b) => a.codigo_sap.localeCompare(b.codigo_sap));
}

/**
 * Perfis de usuário — ADM e Gestor (leitura para filtros e identificação de encarregados)
 */
export async function getAdminProfiles(user: Profile): Promise<Profile[]> {
  assertManagementRole(user);
  const supabase = getSupabaseClient();
  if (supabase && isSupabaseConfigured) {
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .order('nome', { ascending: true });
    if (error) throw new Error(error.message);
    return (data ?? []).map((r) => mapDbProfile(r as Record<string, unknown>));
  }
  return [...loadState().profiles];
}

/**
 * Logs de auditoria — ADM e Gestor
 */
export async function getAdminAuditLogs(user: Profile): Promise<AuditLog[]> {
  assertManagementRole(user);
  const supabase = getSupabaseClient();
  if (supabase && isSupabaseConfigured) {
    const { data, error } = await supabase
      .from('audit_logs')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(200);
    if (error) throw new Error(error.message);
    return (data ?? []).map((row) => ({
      id: String(row.id),
      tabela: String(row.tabela ?? ''),
      registro_id: String(row.registro_id ?? ''),
      usuario_id: String(row.usuario_id ?? ''),
      usuario_nome: String(row.usuario_nome ?? 'ADM'),
      acao: String(row.acao ?? ''),
      dados_anteriores: (row.dados_anteriores as Record<string, unknown> | null) ?? null,
      dados_novos: (row.dados_novos as Record<string, unknown> | null) ?? null,
      created_at: String(row.created_at ?? new Date().toISOString()),
    }));
  }
  return [...loadState().auditLogs].sort((a, b) => b.created_at.localeCompare(a.created_at));
}

/**
 * Contagem global de RDOs pendentes de conferência (independente do período filtrado).
 * Usa HEAD + count=exact (zero payload) e não sofre o limite de 1.000 linhas do PostgREST.
 */
export async function getAdminPendingRdosCount(user: Profile): Promise<number> {
  assertManagementRole(user);
  const supabase = getSupabaseClient();
  if (supabase && isSupabaseConfigured) {
    const { count, error } = await supabase
      .from('rdos')
      .select('id', { count: 'exact', head: true })
      .eq('status_conferencia', 'pendente');
    if (error) throw new Error(error.message);
    return count ?? 0;
  }
  return loadState().rdos.filter((r) => r.status_conferencia === 'pendente').length;
}

/**
 * RDOs completos com cálculo financeiro oficial (Preço 1,50%) — ADM e Gestor.
 * Aplica filtros diretamente no SQL e pagina automaticamente em lotes de 500 registros
 * para eliminar o corte silencioso de 1.000 linhas do Supabase/PostgREST.
 */
export async function getAdminRdoDetails(
  user: Profile,
  options?: AdminRdoQueryOptions
): Promise<AdminRdoDetail[]> {
  assertManagementRole(user);
  const supabase = getSupabaseClient();
  if (supabase && isSupabaseConfigured) {
    const startDate =
      options?.startDate && isValidIsoDate(options.startDate) ? options.startDate : null;
    const endDate =
      options?.endDate && isValidIsoDate(options.endDate) ? options.endDate : null;

    const [rawRows, activities, auxiliaries, profiles] = await Promise.all([
      fetchAllPages<Record<string, unknown>>((from, to) => {
        let query = supabase
          .from('rdos')
          .select('*, rdo_itens(*)')
          .order('data_rdo', { ascending: false })
          .order('created_at', { ascending: false })
          .order('id', { ascending: false });

        if (startDate) {
          query = query.gte('data_rdo', startDate);
        }
        if (endDate) {
          query = query.lte('data_rdo', endDate);
        }
        if (options?.encarregadoId && options.encarregadoId !== 'all') {
          query = query.eq('encarregado_id', options.encarregadoId);
        }
        if (options?.frenteId && options.frenteId !== 'all') {
          query = query.eq('frente_id', options.frenteId);
        }
        if (options?.fazendaId && options.fazendaId !== 'all') {
          query = query.eq('fazenda_id', options.fazendaId);
        }
        if (options?.status && options.status !== 'all') {
          query = query.eq('status_conferencia', options.status);
        }

        return query.range(from, to);
      }),
      options?.activities ? Promise.resolve(options.activities) : getAdminActivities(user),
      options?.auxiliaries ? Promise.resolve(options.auxiliaries) : getAuxiliaries(),
      options?.profiles ? Promise.resolve(options.profiles) : getAdminProfiles(user),
    ]);

    const rdos = mapAndDedupeFieldRdos(rawRows);
    return buildAdminRdoDetails(rdos, activities, auxiliaries, profiles);
  }

  const state = loadState();
  const scopedRdos = filterFieldRdosByQueryOptions(state.rdos, options);
  const [activities, auxiliaries, profiles] = await Promise.all([
    options?.activities ? Promise.resolve(options.activities) : Promise.resolve(state.activities),
    options?.auxiliaries ? Promise.resolve(options.auxiliaries) : Promise.resolve(state.auxiliaries),
    options?.profiles ? Promise.resolve(options.profiles) : Promise.resolve(state.profiles),
  ]);
  return buildAdminRdoDetails(scopedRdos, activities, auxiliaries, profiles);
}

// ============================================================================
// FLUXO DO ENCARREGADO: RASCUNHO OFFLINE, FILA PENDENTE E ENVIO TRAVADO
// ============================================================================

export function saveFieldDraft(userId: string, items: DraftCartItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`${DRAFT_PREFIX}${userId}`, JSON.stringify(items));
  } catch {
    // ignore
  }
}

export function loadFieldDraft(userId: string): DraftCartItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(`${DRAFT_PREFIX}${userId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function clearFieldDraft(userId: string): void {
  if (typeof window === 'undefined') return;
  window.localStorage.removeItem(`${DRAFT_PREFIX}${userId}`);
  window.localStorage.removeItem(`${DRAFT_DATE_PREFIX}${userId}`);
}

export function saveFieldDraftDate(userId: string, dataRdo: string, updatedOn: string): void {
  if (typeof window === 'undefined') return;
  if (!isValidIsoDate(dataRdo) || !isValidIsoDate(updatedOn)) return;
  try {
    const payload: FieldDraftDateRecord = { data_rdo: dataRdo, updated_on: updatedOn };
    window.localStorage.setItem(`${DRAFT_DATE_PREFIX}${userId}`, JSON.stringify(payload));
  } catch {
    // ignore
  }
}

export function loadFieldDraftDate(userId: string): FieldDraftDateRecord | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(`${DRAFT_DATE_PREFIX}${userId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<FieldDraftDateRecord>;
    if (!parsed || !isValidIsoDate(parsed.data_rdo) || !isValidIsoDate(parsed.updated_on)) {
      return null;
    }
    return { data_rdo: parsed.data_rdo, updated_on: parsed.updated_on };
  } catch {
    return null;
  }
}

export function clearFieldDraftDate(userId: string): void {
  if (typeof window === 'undefined') return;
  window.localStorage.removeItem(`${DRAFT_DATE_PREFIX}${userId}`);
}

export function saveLastHeader(userId: string, header: RdoHeaderInput): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`${HEADER_PREFIX}${userId}`, JSON.stringify(header));
  } catch {
    // ignore
  }
}

export function loadLastHeader(userId: string): RdoHeaderInput | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(`${HEADER_PREFIX}${userId}`);
    if (!raw) return null;
    return JSON.parse(raw) as RdoHeaderInput;
  } catch {
    return null;
  }
}

export function loadOfflineQueue(userId?: string): PendingOfflineRdo[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(OFFLINE_QUEUE_KEY);
    const list: PendingOfflineRdo[] = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(list)) return [];
    return userId ? list.filter((x) => x.encarregado_id === userId) : list;
  } catch {
    return [];
  }
}

function saveOfflineQueue(list: PendingOfflineRdo[]): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(list));
}

export function enqueueOfflineRdo(
  user: Profile,
  header: RdoHeaderInput,
  draftItems: DraftCartItem[]
): PendingOfflineRdo {
  if (draftItems.length === 0) {
    throw new Error('Adicione pelo menos uma atividade ao RDO antes de enviar.');
  }
  const entry: PendingOfflineRdo = {
    client_sync_id: generateId('sync'),
    encarregado_id: user.id,
    header,
    itens: draftItems,
    queued_at: new Date().toISOString(),
  };
  const current = loadOfflineQueue();
  saveOfflineQueue([...current, entry]);
  clearFieldDraft(user.id);
  saveLastHeader(user.id, header);
  return entry;
}

export async function submitFieldRdoOnline(
  user: Profile,
  header: RdoHeaderInput,
  draftItems: DraftCartItem[],
  existingClientSyncId?: string
): Promise<FieldRdo> {
  if (draftItems.length === 0) {
    throw new Error('Não é possível enviar um RDO sem atividades lançadas.');
  }

  const clientSyncId = existingClientSyncId || generateId('sync');

  const supabase = getSupabaseClient();
  if (supabase && isSupabaseConfigured) {
    const { data: existing } = await supabase
      .from('rdos')
      .select('*, rdo_itens(*)')
      .eq('client_sync_id', clientSyncId)
      .maybeSingle();

    if (existing) {
      clearFieldDraft(user.id);
      saveLastHeader(user.id, header);
      return mapDbFieldRdo(existing as Record<string, unknown>);
    }

    const { data: insertedRdo, error: rdoErr } = await supabase
      .from('rdos')
      .insert({
        data_rdo: header.data_rdo,
        empresa: header.empresa || 'Casagrande',
        frente_id: header.frente_id || null,
        fazenda_id: header.fazenda_id || null,
        encarregado_id: user.id,
        tecnico_id: header.tecnico_id || null,
        tst_id: header.tst_id || null,
        status_conferencia: 'pendente',
        travado: true,
        client_sync_id: clientSyncId,
      })
      .select('*')
      .single();

    if (rdoErr || !insertedRdo) {
      throw new Error(rdoErr?.message || 'Erro ao gravar cabeçalho do RDO no Supabase.');
    }

    const itemRows = draftItems.map((it) => ({
      rdo_id: insertedRdo.id,
      atividade_id: it.atividade_id,
      equipamentos: it.equipamentos || null,
      talhao: it.talhao || null,
      trecho: it.trecho || null,
      dmt: it.dmt || null,
      comprimento: it.comprimento,
      largura: it.largura,
      espessura_fator: it.espessura_fator,
      horimetro_inicial: it.horimetro_inicial,
      horimetro_final: it.horimetro_final,
      quantidade_calculada: it.quantidade_calculada,
      observacao: it.observacao || null,
      editado_por_adm: false,
    }));

    const { data: insertedItems, error: itemsErr } = await supabase
      .from('rdo_itens')
      .insert(itemRows)
      .select('*');

    if (itemsErr) {
      throw new Error(itemsErr.message);
    }

    clearFieldDraft(user.id);
    saveLastHeader(user.id, header);
    return mapDbFieldRdo({
      ...(insertedRdo as Record<string, unknown>),
      rdo_itens: insertedItems ?? [],
    });
  }

  // Modo Demonstração Local
  const now = new Date().toISOString();
  const rdoId = generateId('rdo');
  const state = loadState();
  const alreadySynced = state.rdos.find((r) => r.client_sync_id === clientSyncId);
  if (alreadySynced) {
    clearFieldDraft(user.id);
    return alreadySynced;
  }

  const itens: RdoItem[] = draftItems.map((it) => ({
    id: generateId('item'),
    rdo_id: rdoId,
    atividade_id: it.atividade_id,
    equipamentos: it.equipamentos,
    talhao: it.talhao,
    trecho: it.trecho,
    dmt: it.dmt,
    comprimento: it.comprimento,
    largura: it.largura,
    espessura_fator: it.espessura_fator,
    horimetro_inicial: it.horimetro_inicial,
    horimetro_final: it.horimetro_final,
    quantidade_calculada: it.quantidade_calculada,
    observacao: it.observacao,
    editado_por_adm: false,
    created_at: now,
  }));

  const newRdo: FieldRdo = {
    id: rdoId,
    data_rdo: header.data_rdo,
    empresa: header.empresa || state.empresaPadrao,
    frente_id: header.frente_id,
    fazenda_id: header.fazenda_id,
    encarregado_id: user.id,
    tecnico_id: header.tecnico_id,
    tst_id: header.tst_id,
    status_conferencia: 'pendente',
    travado: true,
    client_sync_id: clientSyncId,
    conferido_por: null,
    conferido_em: null,
    created_at: now,
    itens,
  };

  saveState({
    ...state,
    rdos: [newRdo, ...state.rdos],
  });

  clearFieldDraft(user.id);
  saveLastHeader(user.id, header);
  return newRdo;
}

export async function flushOfflineQueue(user: Profile): Promise<number> {
  const allQueued = loadOfflineQueue();
  const mine = allQueued.filter((q) => q.encarregado_id === user.id);
  if (mine.length === 0) return 0;

  let syncedCount = 0;
  const remaining: PendingOfflineRdo[] = allQueued.filter((q) => q.encarregado_id !== user.id);

  for (const pending of mine) {
    try {
      await submitFieldRdoOnline(user, pending.header, pending.itens, pending.client_sync_id);
      syncedCount++;
    } catch {
      remaining.push(pending);
    }
  }

  saveOfflineQueue(remaining);
  return syncedCount;
}

// ============================================================================
// MUTAÇÕES EXCLUSIVAS DO ADM (COM AUDITORIA OBRIGATÓRIA)
// ============================================================================

async function recordSupabaseAudit(
  admin: Profile,
  tabela: string,
  registro_id: string,
  acao: string,
  dados_anteriores: Record<string, unknown> | null,
  dados_novos: Record<string, unknown> | null
): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase || !isSupabaseConfigured) return;
  await supabase.from('audit_logs').insert({
    tabela,
    registro_id,
    usuario_id: admin.id,
    usuario_nome: admin.nome,
    acao,
    dados_anteriores,
    dados_novos,
  });
}

function appendAudit(
  state: LocalDatabaseState,
  admin: Profile,
  tabela: string,
  registro_id: string,
  acao: string,
  dados_anteriores: Record<string, unknown> | null,
  dados_novos: Record<string, unknown> | null
): AuditLog[] {
  const entry: AuditLog = {
    id: generateId('audit'),
    tabela,
    registro_id,
    usuario_id: admin.id,
    usuario_nome: admin.nome,
    acao,
    dados_anteriores,
    dados_novos,
    created_at: new Date().toISOString(),
  };
  return [entry, ...state.auditLogs];
}

export async function updateRdoStatusAsAdmin(
  admin: Profile,
  rdoId: string,
  nextStatus: ConferenceStatus
): Promise<void> {
  assertManagementRole(admin);
  const now = new Date().toISOString();

  const supabase = getSupabaseClient();
  if (supabase && isSupabaseConfigured) {
    const { data: prev, error: fetchErr } = await supabase
      .from('rdos')
      .select('status_conferencia')
      .eq('id', rdoId)
      .single();
    if (fetchErr || !prev) throw new Error('RDO não encontrado.');

    const { error: updErr } = await supabase
      .from('rdos')
      .update({
        status_conferencia: nextStatus,
        conferido_por: nextStatus === 'pendente' ? null : admin.id,
        conferido_em: nextStatus === 'pendente' ? null : now,
      })
      .eq('id', rdoId);
    if (updErr) throw new Error(updErr.message);

    await recordSupabaseAudit(
      admin,
      'rdos',
      rdoId,
      `Status alterado de ${prev.status_conferencia} para ${nextStatus}`,
      { status_conferencia: prev.status_conferencia },
      { status_conferencia: nextStatus, conferido_em: now }
    );
    return;
  }

  const state = loadState();
  const target = state.rdos.find((r) => r.id === rdoId);
  if (!target) throw new Error('RDO não encontrado.');
  const prevStatus = target.status_conferencia;

  saveState({
    ...state,
    rdos: state.rdos.map((r) =>
      r.id === rdoId
        ? {
            ...r,
            status_conferencia: nextStatus,
            conferido_por: nextStatus === 'pendente' ? null : admin.id,
            conferido_em: nextStatus === 'pendente' ? null : now,
          }
        : r
    ),
    auditLogs: appendAudit(
      state,
      admin,
      'rdos',
      rdoId,
      `Status alterado de ${prevStatus} para ${nextStatus}`,
      { status_conferencia: prevStatus },
      { status_conferencia: nextStatus, conferido_em: now }
    ),
  });
}

export async function updateRdoItemAsAdmin(
  admin: Profile,
  rdoId: string,
  itemId: string,
  patch: Partial<
    Pick<
      RdoItem,
      | 'atividade_id'
      | 'equipamentos'
      | 'talhao'
      | 'trecho'
      | 'dmt'
      | 'comprimento'
      | 'largura'
      | 'espessura_fator'
      | 'horimetro_inicial'
      | 'horimetro_final'
      | 'quantidade_calculada'
      | 'observacao'
    >
  >
): Promise<void> {
  assertManagementRole(admin);

  const supabase = getSupabaseClient();
  if (supabase && isSupabaseConfigured) {
    const { data: prevItem, error: fetchErr } = await supabase
      .from('rdo_itens')
      .select('*')
      .eq('id', itemId)
      .single();
    if (fetchErr || !prevItem) throw new Error('Item do RDO não encontrado.');

    const { data: updatedItem, error: updErr } = await supabase
      .from('rdo_itens')
      .update({
        ...patch,
        editado_por_adm: true,
      })
      .eq('id', itemId)
      .select('*')
      .single();
    if (updErr) throw new Error(updErr.message);

    await recordSupabaseAudit(
      admin,
      'rdo_itens',
      itemId,
      `Item editado pelo ADM no RDO ${rdoId}`,
      prevItem as Record<string, unknown>,
      updatedItem as Record<string, unknown>
    );
    return;
  }

  const state = loadState();
  const rdo = state.rdos.find((r) => r.id === rdoId);
  if (!rdo) throw new Error('RDO não encontrado.');
  const prevItem = rdo.itens.find((it) => it.id === itemId);
  if (!prevItem) throw new Error('Item do RDO não encontrado.');

  const updatedItem: RdoItem = {
    ...prevItem,
    ...patch,
    editado_por_adm: true,
  };

  saveState({
    ...state,
    rdos: state.rdos.map((r) =>
      r.id === rdoId
        ? { ...r, itens: r.itens.map((it) => (it.id === itemId ? updatedItem : it)) }
        : r
    ),
    auditLogs: appendAudit(
      state,
      admin,
      'rdo_itens',
      itemId,
      `Item editado pelo ADM no RDO ${rdo.data_rdo}`,
      prevItem as unknown as Record<string, unknown>,
      updatedItem as unknown as Record<string, unknown>
    ),
  });
}

export async function addRdoItemAsAdmin(
  admin: Profile,
  rdoId: string,
  itemInput: Omit<RdoItem, 'id' | 'rdo_id' | 'editado_por_adm' | 'created_at'>
): Promise<void> {
  assertManagementRole(admin);

  const supabase = getSupabaseClient();
  if (supabase && isSupabaseConfigured) {
    const { data: inserted, error } = await supabase
      .from('rdo_itens')
      .insert({
        rdo_id: rdoId,
        atividade_id: itemInput.atividade_id,
        equipamentos: itemInput.equipamentos || null,
        talhao: itemInput.talhao || null,
        trecho: itemInput.trecho || null,
        dmt: itemInput.dmt || null,
        comprimento: itemInput.comprimento,
        largura: itemInput.largura,
        espessura_fator: itemInput.espessura_fator,
        horimetro_inicial: itemInput.horimetro_inicial,
        horimetro_final: itemInput.horimetro_final,
        quantidade_calculada: itemInput.quantidade_calculada,
        observacao: itemInput.observacao || null,
        editado_por_adm: true,
      })
      .select('*')
      .single();
    if (error || !inserted) throw new Error(error?.message || 'Erro ao adicionar item.');

    await recordSupabaseAudit(
      admin,
      'rdo_itens',
      String(inserted.id),
      `Item adicionado pelo ADM ao RDO ${rdoId}`,
      null,
      inserted as Record<string, unknown>
    );
    return;
  }

  const state = loadState();
  const rdo = state.rdos.find((r) => r.id === rdoId);
  if (!rdo) throw new Error('RDO não encontrado.');

  const newItem: RdoItem = {
    ...itemInput,
    id: generateId('item'),
    rdo_id: rdoId,
    editado_por_adm: true,
    created_at: new Date().toISOString(),
  };

  saveState({
    ...state,
    rdos: state.rdos.map((r) => (r.id === rdoId ? { ...r, itens: [...r.itens, newItem] } : r)),
    auditLogs: appendAudit(
      state,
      admin,
      'rdo_itens',
      newItem.id,
      `Item adicionado pelo ADM ao RDO ${rdo.data_rdo}`,
      null,
      newItem as unknown as Record<string, unknown>
    ),
  });
}

export async function deleteRdoItemAsAdmin(
  admin: Profile,
  rdoId: string,
  itemId: string
): Promise<void> {
  assertManagementRole(admin);

  const supabase = getSupabaseClient();
  if (supabase && isSupabaseConfigured) {
    const { data: prevItem, error: fetchErr } = await supabase
      .from('rdo_itens')
      .select('*')
      .eq('id', itemId)
      .single();
    if (fetchErr || !prevItem) throw new Error('Item não encontrado.');

    const { error: delErr } = await supabase.from('rdo_itens').delete().eq('id', itemId);
    if (delErr) throw new Error(delErr.message);

    await recordSupabaseAudit(
      admin,
      'rdo_itens',
      itemId,
      `Item removido pelo ADM no RDO ${rdoId}`,
      prevItem as Record<string, unknown>,
      null
    );
    return;
  }

  const state = loadState();
  const rdo = state.rdos.find((r) => r.id === rdoId);
  if (!rdo) throw new Error('RDO não encontrado.');
  const prevItem = rdo.itens.find((it) => it.id === itemId);
  if (!prevItem) throw new Error('Item não encontrado.');

  saveState({
    ...state,
    rdos: state.rdos.map((r) =>
      r.id === rdoId ? { ...r, itens: r.itens.filter((it) => it.id !== itemId) } : r
    ),
    auditLogs: appendAudit(
      state,
      admin,
      'rdo_itens',
      itemId,
      `Item removido pelo ADM no RDO ${rdo.data_rdo}`,
      prevItem as unknown as Record<string, unknown>,
      null
    ),
  });
}

export async function deleteRdoAsAdmin(admin: Profile, rdoId: string): Promise<void> {
  assertAdminRole(admin);

  const supabase = getSupabaseClient();
  if (supabase && isSupabaseConfigured) {
    const { data: prevRdo, error: fetchErr } = await supabase
      .from('rdos')
      .select('*, rdo_itens(*)')
      .eq('id', rdoId)
      .single();
    if (fetchErr || !prevRdo) throw new Error('Apontamento (RDO) não encontrado.');

    const { error: delErr } = await supabase.from('rdos').delete().eq('id', rdoId);
    if (delErr) throw new Error(delErr.message);

    await recordSupabaseAudit(
      admin,
      'rdos',
      rdoId,
      `Apontamento (RDO ${String(prevRdo.data_rdo ?? '')}) excluído pelo ADM`,
      prevRdo as Record<string, unknown>,
      null
    );
    return;
  }

  const state = loadState();
  const prevRdo = state.rdos.find((r) => r.id === rdoId);
  if (!prevRdo) throw new Error('Apontamento (RDO) não encontrado.');

  saveState({
    ...state,
    rdos: state.rdos.filter((r) => r.id !== rdoId),
    auditLogs: appendAudit(
      state,
      admin,
      'rdos',
      rdoId,
      `Apontamento (RDO ${prevRdo.data_rdo}) excluído pelo ADM`,
      prevRdo as unknown as Record<string, unknown>,
      null
    ),
  });
}

// ============================================================================
// CRUD DE CADASTROS (EXCLUSIVO ADM)
// ============================================================================

export async function saveActivityAsAdmin(
  admin: Profile,
  activity: Omit<AdminActivity, 'id' | 'updated_at'> & { id?: string }
): Promise<AdminActivity> {
  assertAdminRole(admin);
  const now = new Date().toISOString();

  const supabase = getSupabaseClient();
  if (supabase && isSupabaseConfigured) {
    if (activity.id) {
      const { data: prev } = await supabase
        .from('atividades')
        .select('*, atividade_tarifas(preco_1_50)')
        .eq('id', activity.id)
        .single();

      const { data: updatedAct, error: updErr } = await supabase
        .from('atividades')
        .update({
          codigo_sap: activity.codigo_sap.trim(),
          nome_amigavel: activity.nome_amigavel.trim(),
          nome_tecnico_sap: activity.nome_tecnico_sap.trim(),
          unidade: activity.unidade,
          tipo_calculo: activity.tipo_calculo,
          grupo_dmt: activity.grupo_dmt || null,
          dmt_faixa: activity.dmt_faixa || null,
          equipamentos_permitidos:
            activity.equipamentos_permitidos && activity.equipamentos_permitidos.length > 0
              ? activity.equipamentos_permitidos
              : null,
          ativo: activity.ativo,
          updated_at: now,
        })
        .eq('id', activity.id)
        .select('*')
        .single();
      if (updErr || !updatedAct) throw new Error(updErr?.message || 'Erro ao atualizar atividade.');

      const { error: tariffErr } = await supabase.from('atividade_tarifas').upsert(
        {
          atividade_id: activity.id,
          preco_1_50: activity.preco_1_50,
          updated_at: now,
        },
        { onConflict: 'atividade_id' }
      );
      if (tariffErr) throw new Error(tariffErr.message);

      const mapped: AdminActivity = {
        ...mapDbFieldActivity(updatedAct as Record<string, unknown>),
        preco_1_50: activity.preco_1_50,
      };
      await recordSupabaseAudit(
        admin,
        'atividades',
        mapped.id,
        `Atividade ${mapped.codigo_sap} atualizada`,
        (prev as Record<string, unknown> | null) ?? null,
        mapped as unknown as Record<string, unknown>
      );
      return mapped;
    }

    const { data: createdAct, error: insErr } = await supabase
      .from('atividades')
      .insert({
        codigo_sap: activity.codigo_sap.trim(),
        nome_amigavel: activity.nome_amigavel.trim(),
        nome_tecnico_sap: activity.nome_tecnico_sap.trim(),
        unidade: activity.unidade,
        tipo_calculo: activity.tipo_calculo,
        grupo_dmt: activity.grupo_dmt || null,
        dmt_faixa: activity.dmt_faixa || null,
        equipamentos_permitidos:
          activity.equipamentos_permitidos && activity.equipamentos_permitidos.length > 0
            ? activity.equipamentos_permitidos
            : null,
        ativo: activity.ativo,
        updated_at: now,
      })
      .select('*')
      .single();
    if (insErr || !createdAct) throw new Error(insErr?.message || 'Erro ao criar atividade.');

    const { error: tariffErr } = await supabase.from('atividade_tarifas').upsert(
      {
        atividade_id: createdAct.id,
        preco_1_50: activity.preco_1_50,
        updated_at: now,
      },
      { onConflict: 'atividade_id' }
    );
    if (tariffErr) throw new Error(tariffErr.message);

    const mapped: AdminActivity = {
      ...mapDbFieldActivity(createdAct as Record<string, unknown>),
      preco_1_50: activity.preco_1_50,
    };
    await recordSupabaseAudit(
      admin,
      'atividades',
      mapped.id,
      `Atividade ${mapped.codigo_sap} criada`,
      null,
      mapped as unknown as Record<string, unknown>
    );
    return mapped;
  }

  // Modo Demonstração Local
  const state = loadState();
  if (activity.id) {
    const prev = state.activities.find((a) => a.id === activity.id);
    if (!prev) throw new Error('Atividade não encontrada.');
    const updated: AdminActivity = { ...prev, ...activity, id: prev.id, updated_at: now };
    saveState({
      ...state,
      activities: state.activities.map((a) => (a.id === prev.id ? updated : a)),
      auditLogs: appendAudit(
        state,
        admin,
        'atividades',
        prev.id,
        `Atividade ${updated.codigo_sap} atualizada`,
        prev as unknown as Record<string, unknown>,
        updated as unknown as Record<string, unknown>
      ),
    });
    return updated;
  }

  const dup = state.activities.find((a) => a.codigo_sap.trim() === activity.codigo_sap.trim());
  if (dup) {
    throw new Error(`Já existe uma atividade com o Código SAP ${activity.codigo_sap}.`);
  }

  const created: AdminActivity = {
    ...activity,
    id: generateId('act'),
    updated_at: now,
  };
  saveState({
    ...state,
    activities: [...state.activities, created],
    auditLogs: appendAudit(
      state,
      admin,
      'atividades',
      created.id,
      `Atividade ${created.codigo_sap} criada`,
      null,
      created as unknown as Record<string, unknown>
    ),
  });
  return created;
}

export async function importActivitiesAsAdmin(
  admin: Profile,
  rows: Array<Omit<AdminActivity, 'id' | 'updated_at'>>
): Promise<{ inserted: number; updated: number }> {
  assertAdminRole(admin);
  const now = new Date().toISOString();

  const supabase = getSupabaseClient();
  if (supabase && isSupabaseConfigured) {
    const { data: existingActs, error: existingErr } = await supabase
      .from('atividades')
      .select('id, codigo_sap');
    if (existingErr) throw new Error(existingErr.message);

    const existingSaps = new Set((existingActs ?? []).map((a) => String(a.codigo_sap)));
    const dedupMap = new Map<string, Omit<AdminActivity, 'id' | 'updated_at'>>();
    for (const row of rows) {
      const sap = row.codigo_sap.trim();
      if (!sap) continue;
      dedupMap.set(sap, { ...row, codigo_sap: sap });
    }

    const cleanRows = Array.from(dedupMap.values());
    if (cleanRows.length === 0) return { inserted: 0, updated: 0 };

    let inserted = 0;
    let updated = 0;
    for (const r of cleanRows) {
      if (existingSaps.has(r.codigo_sap)) updated++;
      else inserted++;
    }

    const actPayload = cleanRows.map((r) => ({
      codigo_sap: r.codigo_sap,
      nome_amigavel: r.nome_amigavel,
      nome_tecnico_sap: r.nome_tecnico_sap,
      unidade: r.unidade,
      tipo_calculo: r.tipo_calculo,
      grupo_dmt: r.grupo_dmt || null,
      dmt_faixa: r.dmt_faixa || null,
      ativo: r.ativo,
      updated_at: now,
    }));

    const { data: upsertedActs, error: upsertErr } = await supabase
      .from('atividades')
      .upsert(actPayload, { onConflict: 'codigo_sap' })
      .select('id, codigo_sap');
    if (upsertErr) throw new Error(upsertErr.message);

    const tariffPayload = (upsertedActs ?? []).map((a) => ({
      atividade_id: a.id,
      preco_1_50: dedupMap.get(String(a.codigo_sap))?.preco_1_50 ?? 0,
      updated_at: now,
    }));

    const { error: tariffErr } = await supabase
      .from('atividade_tarifas')
      .upsert(tariffPayload, { onConflict: 'atividade_id' });
    if (tariffErr) throw new Error(tariffErr.message);

    await recordSupabaseAudit(
      admin,
      'atividades',
      'bulk-import',
      `Importação em lote de tarifas (${inserted} novas, ${updated} atualizadas)`,
      null,
      { inserted, updated }
    );
    return { inserted, updated };
  }

  // Modo Demonstração Local
  const state = loadState();
  const bySap = new Map(state.activities.map((a) => [a.codigo_sap, a]));
  let inserted = 0;
  let updated = 0;

  for (const row of rows) {
    const sap = row.codigo_sap.trim();
    if (!sap) continue;
    const existing = bySap.get(sap);
    if (existing) {
      bySap.set(sap, { ...existing, ...row, id: existing.id, updated_at: now });
      updated++;
    } else {
      bySap.set(sap, { ...row, id: generateId('act'), updated_at: now });
      inserted++;
    }
  }

  saveState({
    ...state,
    activities: Array.from(bySap.values()),
    auditLogs: appendAudit(
      state,
      admin,
      'atividades',
      'bulk-import',
      `Importação em lote de tarifas (${inserted} novas, ${updated} atualizadas)`,
      null,
      { inserted, updated }
    ),
  });

  return { inserted, updated };
}

export async function saveAuxiliaryAsAdmin(
  admin: Profile,
  record: Omit<AuxiliaryRecord, 'id' | 'created_at'> & { id?: string }
): Promise<AuxiliaryRecord> {
  assertAdminRole(admin);
  const now = new Date().toISOString();

  const supabase = getSupabaseClient();
  if (supabase && isSupabaseConfigured) {
    if (record.id) {
      const { data: prev } = await supabase
        .from('cadastros_auxiliares')
        .select('*')
        .eq('id', record.id)
        .single();

      const { data: updated, error } = await supabase
        .from('cadastros_auxiliares')
        .update({
          tipo: record.tipo,
          nome: record.nome.trim(),
          codigo: record.codigo?.trim() || null,
          ativo: record.ativo,
        })
        .eq('id', record.id)
        .select('*')
        .single();
      if (error || !updated) throw new Error(error?.message || 'Erro ao atualizar cadastro.');

      const mapped = mapDbAuxiliary(updated as Record<string, unknown>);
      await recordSupabaseAudit(
        admin,
        'cadastros_auxiliares',
        mapped.id,
        `Cadastro auxiliar (${mapped.tipo}) atualizado: ${mapped.nome}`,
        (prev as Record<string, unknown> | null) ?? null,
        mapped as unknown as Record<string, unknown>
      );
      return mapped;
    }

    const { data: created, error } = await supabase
      .from('cadastros_auxiliares')
      .insert({
        tipo: record.tipo,
        nome: record.nome.trim(),
        codigo: record.codigo?.trim() || null,
        ativo: record.ativo,
      })
      .select('*')
      .single();
    if (error || !created) throw new Error(error?.message || 'Erro ao criar cadastro.');

    const mapped = mapDbAuxiliary(created as Record<string, unknown>);
    await recordSupabaseAudit(
      admin,
      'cadastros_auxiliares',
      mapped.id,
      `Cadastro auxiliar (${mapped.tipo}) criado: ${mapped.nome}`,
      null,
      mapped as unknown as Record<string, unknown>
    );
    return mapped;
  }

  // Modo Demonstração Local
  const state = loadState();
  if (record.id) {
    const prev = state.auxiliaries.find((x) => x.id === record.id);
    if (!prev) throw new Error('Registro auxiliar não encontrado.');
    const updated: AuxiliaryRecord = { ...prev, ...record, id: prev.id };
    saveState({
      ...state,
      auxiliaries: state.auxiliaries.map((x) => (x.id === prev.id ? updated : x)),
      auditLogs: appendAudit(
        state,
        admin,
        'cadastros_auxiliares',
        prev.id,
        `Cadastro auxiliar (${updated.tipo}) atualizado: ${updated.nome}`,
        prev as unknown as Record<string, unknown>,
        updated as unknown as Record<string, unknown>
      ),
    });
    return updated;
  }

  const created: AuxiliaryRecord = {
    ...record,
    id: generateId('aux'),
    created_at: now,
  };
  saveState({
    ...state,
    auxiliaries: [...state.auxiliaries, created],
    auditLogs: appendAudit(
      state,
      admin,
      'cadastros_auxiliares',
      created.id,
      `Cadastro auxiliar (${created.tipo}) criado: ${created.nome}`,
      null,
      created as unknown as Record<string, unknown>
    ),
  });
  return created;
}

export async function saveProfileAsAdmin(
  admin: Profile,
  profile: Omit<Profile, 'id' | 'created_at'> & { id?: string; password?: string }
): Promise<Profile> {
  assertAdminRole(admin);
  const now = new Date().toISOString();

  const supabase = getSupabaseClient();
  if (supabase && isSupabaseConfigured) {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session?.access_token) {
      throw new Error('Sessão expirada. Faça login novamente.');
    }

    const resp = await fetch('/api/admin/users', {
      method: profile.id ? 'PATCH' : 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${session.access_token}`,
      },
      body: JSON.stringify(profile),
    });

    const payload = (await resp.json()) as { user?: Profile; error?: string };
    if (!resp.ok || !payload.user) {
      throw new Error(payload.error || 'Não foi possível salvar o usuário no Supabase.');
    }
    return payload.user;
  }

  // Modo Demonstração Local
  const state = loadState();
  const { password: _ignoredPassword, ...cleanProfile } = profile;
  void _ignoredPassword;

  if (cleanProfile.id) {
    const prev = state.profiles.find((p) => p.id === cleanProfile.id);
    if (!prev) throw new Error('Usuário não encontrado.');
    const updated: Profile = { ...prev, ...cleanProfile, id: prev.id };
    saveState({
      ...state,
      profiles: state.profiles.map((p) => (p.id === prev.id ? updated : p)),
      auditLogs: appendAudit(
        state,
        admin,
        'profiles',
        prev.id,
        `Usuário ${updated.nome} atualizado`,
        prev as unknown as Record<string, unknown>,
        updated as unknown as Record<string, unknown>
      ),
    });
    return updated;
  }

  const created: Profile = {
    ...cleanProfile,
    id: generateId('prof'),
    created_at: now,
  };
  saveState({
    ...state,
    profiles: [...state.profiles, created],
    auditLogs: appendAudit(
      state,
      admin,
      'profiles',
      created.id,
      `Usuário ${created.nome} criado (${created.role})`,
      null,
      created as unknown as Record<string, unknown>
    ),
  });
  return created;
}

export async function updateEmpresaPadraoAsAdmin(admin: Profile, empresa: string): Promise<void> {
  assertAdminRole(admin);
  const clean = empresa.trim();
  if (!clean) throw new Error('Nome da empresa não pode estar vazio.');

  const supabase = getSupabaseClient();
  if (supabase && isSupabaseConfigured) {
    const prev = await getEmpresaPadrao();
    const { error } = await supabase.from('configuracoes').upsert(
      {
        chave: 'empresa_padrao',
        valor: clean,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'chave' }
    );
    if (error) throw new Error(error.message);

    await recordSupabaseAudit(
      admin,
      'configuracoes',
      'empresa_padrao',
      `Empresa padrão alterada para ${clean}`,
      { empresaPadrao: prev },
      { empresaPadrao: clean }
    );
    return;
  }

  const state = loadState();
  saveState({
    ...state,
    empresaPadrao: clean,
    auditLogs: appendAudit(
      state,
      admin,
      'configuracoes',
      'empresa_padrao',
      `Empresa padrão alterada para ${clean}`,
      { empresaPadrao: state.empresaPadrao },
      { empresaPadrao: clean }
    ),
  });
}

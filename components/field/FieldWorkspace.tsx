'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  ClipboardPlus,
  Clock,
  CloudOff,
  Edit3,
  History,
  Lock,
  LogOut,
  Plus,
  RefreshCw,
  Send,
  Trash2,
  Wifi,
  WifiOff,
} from 'lucide-react';
import {
  formatDateBR,
  formatFormulaSummary,
  formatNumberBR,
  isValidIsoDate,
  resolveFieldHeaderHydration,
} from '@/lib/calculations';
import {
  createRealtimeRefreshCoordinator,
  enqueueOfflineRdo,
  flushOfflineQueue,
  getAuxiliaries,
  getCurrentUserSession,
  getEmpresaPadrao,
  getFieldActivities,
  getFieldRdosForUser,
  loadFieldDraft,
  loadFieldDraftDate,
  loadLastHeader,
  loadOfflineQueue,
  REALTIME_DEBOUNCE_MS,
  REALTIME_MAX_WAIT_MS,
  saveFieldDraft,
  saveFieldDraftDate,
  saveLastHeader,
  submitFieldRdoOnline,
  subscribeRealtimeUpdates,
  type RealtimeRefreshCoordinator,
} from '@/lib/rdo-store';
import { checkSupabaseHeartbeat } from '@/lib/supabase';
import type {
  AuxiliaryRecord,
  DraftCartItem,
  FieldActivity,
  FieldRdo,
  PendingOfflineRdo,
  Profile,
  RdoHeaderInput,
} from '@/lib/types';
import { CasagrandeLogo } from '../CasagrandeLogo';
import type { ToastMessage } from '../Toast';
import { ActivityFormModal } from './ActivityFormModal';

interface FieldWorkspaceProps {
  user: Profile;
  onLogout: () => void;
  onToast: (t: Omit<ToastMessage, 'id'>) => void;
}

function todayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

const STATUS_META: Record<string, { label: string; color: string }> = {
  pendente: { label: 'Pendente de conferência', color: 'text-[#b45309]' },
  conferido: { label: 'Conferido pelo ADM', color: 'text-[#1e5aa8]' },
  aprovado: { label: 'Aprovado', color: 'text-[#08663a]' },
};

export function FieldWorkspace({ user, onLogout, onToast }: FieldWorkspaceProps) {
  const [activeTab, setActiveTab] = useState<'lancar' | 'historico'>('lancar');
  const [activities, setActivities] = useState<FieldActivity[]>([]);
  const [auxiliaries, setAuxiliaries] = useState<AuxiliaryRecord[]>([]);
  const [historyRdos, setHistoryRdos] = useState<FieldRdo[]>([]);
  const [pendingQueue, setPendingQueue] = useState<PendingOfflineRdo[]>([]);
  const [draftItems, setDraftItems] = useState<DraftCartItem[]>([]);
  const [headerExpanded, setHeaderExpanded] = useState(false);
  const [showActivityModal, setShowActivityModal] = useState(false);
  const [editingDraftItem, setEditingDraftItem] = useState<DraftCartItem | null>(null);
  const [showConfirmSubmit, setShowConfirmSubmit] = useState(false);
  const [expandedRdoId, setExpandedRdoId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [syncingQueue, setSyncingQueue] = useState(false);
  const [allowedEquipmentIds, setAllowedEquipmentIds] = useState<string[] | null>(
    user.equipamentos_permitidos ?? null
  );

  // Conectividade real (navigator.onLine + heartbeat) + alternância manual para testar modo offline
  const [browserOnline, setBrowserOnline] = useState(true);
  const [simulatedOffline, setSimulatedOffline] = useState(false);
  const isOnline = browserOnline && !simulatedOffline;

  const userRef = useRef(user);
  useEffect(() => {
    userRef.current = user;
  }, [user]);
  const editedHeaderFieldsRef = useRef<Set<keyof RdoHeaderInput>>(new Set());
  const hydratedUserIdRef = useRef<string | null>(null);

  const [header, setHeader] = useState<RdoHeaderInput>(() => {
    const today = todayIso();
    const savedDraft = loadFieldDraft(user.id);
    const savedDraftDate = loadFieldDraftDate(user.id);
    const last = loadLastHeader(user.id);
    return resolveFieldHeaderHydration({
      current: {
        data_rdo: today,
        empresa: 'Casagrande',
        frente_id: user.frente_padrao_id || '',
        fazenda_id: '',
        tecnico_id: '',
        tst_id: '',
      },
      editedFields: new Set(),
      last,
      draftDate: savedDraftDate,
      hasDraftItems: savedDraft.length > 0,
      defaults: {
        data_rdo: today,
        empresa: 'Casagrande',
        frente_id: user.frente_padrao_id || '',
        fazenda_id: '',
        tecnico_id: '',
        tst_id: '',
      },
    });
  });

  const realtimeCoordinatorRef = useRef<RealtimeRefreshCoordinator | null>(null);

  const refreshHistoryOnly = useCallback(async () => {
    const execute = async () => {
      const currentUser = userRef.current;
      try {
        const myRdos = await getFieldRdosForUser(currentUser);
        const queued = loadOfflineQueue(currentUser.id);
        setHistoryRdos(myRdos);
        setPendingQueue(queued);
      } catch (err) {
        onToast({
          type: 'error',
          title: 'Erro ao atualizar histórico de RDOs',
          description: err instanceof Error ? err.message : 'Verifique a conexão.',
        });
      }
    };

    const coordinator = realtimeCoordinatorRef.current;
    if (coordinator) {
      await coordinator.runTracked(execute);
    } else {
      await execute();
    }
  }, [onToast]);

  const refreshData = useCallback(async () => {
    const execute = async () => {
      const currentUser = userRef.current;
      try {
        const [acts, aux, myRdos, freshProfile] = await Promise.all([
          getFieldActivities(),
          getAuxiliaries(),
          getFieldRdosForUser(currentUser),
          getCurrentUserSession().catch(() => null),
        ]);
        const queued = loadOfflineQueue(currentUser.id);

        setActivities(acts);
        setAuxiliaries(aux);
        setHistoryRdos(myRdos);
        setPendingQueue(queued);
        if (freshProfile && freshProfile.id === currentUser.id) {
          setAllowedEquipmentIds(freshProfile.equipamentos_permitidos ?? null);
        }

        return { aux };
      } catch (err) {
        onToast({
          type: 'error',
          title: 'Erro ao carregar dados de campo',
          description: err instanceof Error ? err.message : 'Verifique a conexão.',
        });
        return { aux: [] as AuxiliaryRecord[] };
      }
    };

    const coordinator = realtimeCoordinatorRef.current;
    return coordinator ? coordinator.runTracked(execute) : execute();
  }, [onToast]);

  useEffect(() => {
    let active = true;
    const isNewUserSession = hydratedUserIdRef.current !== user.id;
    if (isNewUserSession) {
      editedHeaderFieldsRef.current = new Set();
      hydratedUserIdRef.current = user.id;
    }

    const coordinator = createRealtimeRefreshCoordinator(() => {
      void refreshHistoryOnly();
    });
    realtimeCoordinatorRef.current = coordinator;

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        coordinator.notifyVisible();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    const timer = window.setTimeout(() => {
      void (async () => {
        const [{ aux }, empresaPadrao] = await Promise.all([refreshData(), getEmpresaPadrao()]);
        if (!active) return;

        const savedDraft = loadFieldDraft(user.id);
        setDraftItems(savedDraft);

        const last = loadLastHeader(user.id);
        const savedDraftDate = loadFieldDraftDate(user.id);
        const activeFrentes = aux.filter((a) => a.tipo === 'frente' && a.ativo);
        const activeFazendas = aux.filter((a) => a.tipo === 'fazenda' && a.ativo);
        const activeTecnicos = aux.filter((a) => a.tipo === 'tecnico' && a.ativo);
        const activeTsts = aux.filter((a) => a.tipo === 'tst' && a.ativo);

        const pickValidLast = (id: string | undefined, list: AuxiliaryRecord[]): string => {
          if (!id) return '';
          if (list.length === 0) return id;
          return list.some((a) => a.id === id) ? id : '';
        };

        const sanitizedLast: RdoHeaderInput | null = last
          ? {
              ...last,
              frente_id: pickValidLast(last.frente_id, activeFrentes),
              fazenda_id: pickValidLast(last.fazenda_id, activeFazendas),
              tecnico_id: pickValidLast(last.tecnico_id, activeTecnicos),
              tst_id: pickValidLast(last.tst_id, activeTsts),
            }
          : null;

        const defaultFrente =
          user.frente_padrao_id || activeFrentes[0]?.id || '';
        const defaultFazenda = activeFazendas[0]?.id || '';
        const defaultTecnico = activeTecnicos[0]?.id || '';
        const defaultTst = activeTsts[0]?.id || '';

        setHeader((prev) =>
          resolveFieldHeaderHydration({
            current: prev,
            editedFields: editedHeaderFieldsRef.current,
            last: sanitizedLast,
            draftDate: savedDraftDate,
            hasDraftItems: savedDraft.length > 0,
            defaults: {
              data_rdo: todayIso(),
              empresa: empresaPadrao,
              frente_id: defaultFrente,
              fazenda_id: defaultFazenda,
              tecnico_id: defaultTecnico,
              tst_id: defaultTst,
            },
          })
        );

        if (typeof navigator !== 'undefined') {
          setBrowserOnline(navigator.onLine);
        }
      })();
    }, 0);

    // Campo escuta apenas os próprios RDOs (sem rdo_itens) para evitar rajadas RLS no servidor
    const unsub = subscribeRealtimeUpdates(() => coordinator.notifyRealtime(), {
      debounceMs: REALTIME_DEBOUNCE_MS,
      maxWaitMs: REALTIME_MAX_WAIT_MS,
      encarregadoId: user.id,
      includeItems: false,
    });
    return () => {
      active = false;
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      unsub();
      if (realtimeCoordinatorRef.current === coordinator) {
        realtimeCoordinatorRef.current = null;
      }
    };
  }, [user.id, user.frente_padrao_id, refreshData, refreshHistoryOnly]);

  // Monitoramento de rede e sincronização automática da fila pendente
  const triggerQueueSync = useCallback(async () => {
    const queued = loadOfflineQueue(user.id);
    if (queued.length === 0) return;
    setSyncingQueue(true);
    try {
      const count = await flushOfflineQueue(user);
      if (count > 0) {
        realtimeCoordinatorRef.current?.markLocalMutation();
        await refreshHistoryOnly();
        onToast({
          type: 'success',
          title: 'Fila offline sincronizada',
          description: `${count} RDO(s) pendente(s) enviado(s) automaticamente para o escritório.`,
        });
      }
    } finally {
      setSyncingQueue(false);
    }
  }, [user, refreshHistoryOnly, onToast]);

  useEffect(() => {
    const onOnline = async () => {
      const ok = await checkSupabaseHeartbeat();
      setBrowserOnline(ok);
    };
    const onOffline = () => setBrowserOnline(false);

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    if (isOnline && pendingQueue.length > 0 && !syncingQueue) {
      const timer = window.setTimeout(() => {
        void triggerQueueSync();
      }, 0);
      return () => window.clearTimeout(timer);
    }
  }, [isOnline, pendingQueue.length, syncingQueue, triggerQueueSync]);

  // Salva rascunho no aparelho a cada alteração dos lançamentos do RDO
  function updateDraftItems(next: DraftCartItem[]) {
    setDraftItems(next);
    saveFieldDraft(user.id, next);
  }

  function updateHeader(patch: Partial<RdoHeaderInput>) {
    (Object.keys(patch) as Array<keyof RdoHeaderInput>).forEach((key) => {
      editedHeaderFieldsRef.current.add(key);
    });
    setHeader((prev) => {
      const next = { ...prev, ...patch };
      saveLastHeader(user.id, next);
      if ('data_rdo' in patch && isValidIsoDate(next.data_rdo)) {
        saveFieldDraftDate(user.id, next.data_rdo, todayIso());
      }
      return next;
    });
  }

  const activityById = useMemo(
    () => new Map(activities.map((a) => [a.id, a])),
    [activities]
  );

  const auxById = useMemo(
    () => new Map(auxiliaries.map((a) => [a.id, a])),
    [auxiliaries]
  );

  const frentes = useMemo(() => auxiliaries.filter((a) => a.tipo === 'frente' && a.ativo), [auxiliaries]);
  const fazendas = useMemo(() => auxiliaries.filter((a) => a.tipo === 'fazenda' && a.ativo), [auxiliaries]);
  const tecnicos = useMemo(() => auxiliaries.filter((a) => a.tipo === 'tecnico' && a.ativo), [auxiliaries]);
  const tsts = useMemo(() => auxiliaries.filter((a) => a.tipo === 'tst' && a.ativo), [auxiliaries]);
  const equipamentos = useMemo(() => {
    if (!allowedEquipmentIds || allowedEquipmentIds.length === 0) {
      return [];
    }
    const allowedSet = new Set(allowedEquipmentIds);
    return auxiliaries.filter(
      (a) => a.tipo === 'equipamento' && a.ativo && allowedSet.has(a.id)
    );
  }, [auxiliaries, allowedEquipmentIds]);

  function handleOpenNewActivityModal() {
    setEditingDraftItem(null);
    setShowActivityModal(true);
  }

  function handleStartEditDraftItem(item: DraftCartItem) {
    setEditingDraftItem(item);
    setShowActivityModal(true);
  }

  function handleCloseActivityModal() {
    setShowActivityModal(false);
    setEditingDraftItem(null);
  }

  function handleAddDraftItems(newItems: DraftCartItem[]) {
    updateDraftItems([...draftItems, ...newItems]);
    if (isValidIsoDate(header.data_rdo)) {
      saveFieldDraftDate(user.id, header.data_rdo, todayIso());
    }
    setEditingDraftItem(null);
    setShowActivityModal(false);
    onToast({
      type: 'success',
      title:
        newItems.length > 1
          ? `${newItems.length} lançamentos registrados`
          : 'Atividade registrada no RDO',
      description: 'Rascunho salvo automaticamente no aparelho.',
    });
  }

  function handleUpdateDraftItem(updatedItem: DraftCartItem) {
    updateDraftItems(
      draftItems.map((item) =>
        item.local_id === updatedItem.local_id ? updatedItem : item
      )
    );
    if (isValidIsoDate(header.data_rdo)) {
      saveFieldDraftDate(user.id, header.data_rdo, todayIso());
    }
    setEditingDraftItem(null);
    setShowActivityModal(false);
    onToast({
      type: 'success',
      title: 'Atividade atualizada no RDO',
      description: 'Alteração salva automaticamente no rascunho do aparelho.',
    });
  }

  function handleRemoveDraftItem(localId: string) {
    if (editingDraftItem?.local_id === localId) {
      setEditingDraftItem(null);
    }
    updateDraftItems(draftItems.filter((c) => c.local_id !== localId));
  }

  async function handleConfirmSubmitRdo() {
    if (draftItems.length === 0) return;
    if (!isValidIsoDate(header.data_rdo)) {
      onToast({
        type: 'error',
        title: 'Data do RDO inválida',
        description: 'Selecione uma data válida no cabeçalho antes de enviar o RDO.',
      });
      setShowConfirmSubmit(false);
      setHeaderExpanded(true);
      return;
    }
    setSubmitting(true);
    try {
      if (!isOnline) {
        enqueueOfflineRdo(user, header, draftItems);
        setDraftItems([]);
        setEditingDraftItem(null);
        setShowConfirmSubmit(false);
        setPendingQueue(loadOfflineQueue(user.id));
        onToast({
          type: 'warning',
          title: 'RDO salvo na Fila Offline',
          description:
            'Sem conexão no momento. Será enviado automaticamente assim que o sinal voltar.',
        });
        setActiveTab('historico');
        return;
      }

      await submitFieldRdoOnline(user, header, draftItems);
      realtimeCoordinatorRef.current?.markLocalMutation();
      setDraftItems([]);
      setEditingDraftItem(null);
      setShowConfirmSubmit(false);
      await refreshHistoryOnly();
      onToast({
        type: 'success',
        title: 'RDO enviado e travado',
        description: 'Recebido pelo escritório ADM em tempo real para conferência.',
      });
      setActiveTab('historico');
    } catch (err) {
      onToast({
        type: 'error',
        title: 'Erro ao enviar RDO',
        description: err instanceof Error ? err.message : 'Tente novamente.',
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#f4f6f5] pb-20 sm:pb-8 flex flex-col">
      {/* Top App Bar compacta (56px) — Casagrande Evergreen */}
      <header className="sticky top-0 z-30 h-[56px] bg-[#04331d] text-white px-4 sm:px-6 flex items-center justify-between gap-3 border-b border-white/10">
        <div className="flex items-center gap-3 min-w-0">
          <CasagrandeLogo variant="compact" />
          <span className="hidden sm:inline text-xs font-semibold tracking-[0.06em] text-[#cde37c] whitespace-nowrap">
            RDO EM CAMPO
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {/* Indicador funcional de conectividade real (permite simular queda Starlink no teste) */}
          <button
            type="button"
            onClick={() => setSimulatedOffline((prev) => !prev)}
            title="Clique para alternar teste de modo Offline/Online"
            className="min-h-[36px] flex items-center gap-1.5 rounded-lg bg-white/10 hover:bg-white/16 px-2.5 text-xs font-medium text-white transition-colors whitespace-nowrap cursor-pointer"
          >
            {isOnline ? (
              <>
                <Wifi className="h-3.5 w-3.5 text-[#a3c628]" />
                <span>Online · Sincronizado</span>
              </>
            ) : (
              <>
                <WifiOff className="h-3.5 w-3.5 text-[#fbbf24]" />
                <span>Offline · Rascunho local</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onLogout}
            aria-label="Sair do sistema"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-[#c7ddd2] hover:bg-white/12 hover:text-white transition-colors cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Sub-barra desktop de navegação (em mobile fica na barra inferior) */}
      <div className="hidden sm:block bg-white border-b border-[#e2e8e4]">
        <div className="max-w-6xl mx-auto px-6 flex items-center justify-between h-14">
          <div className="flex items-center gap-6">
            <button
              type="button"
              onClick={() => setActiveTab('lancar')}
              className={`h-14 border-b-2 px-1 text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'lancar'
                  ? 'border-[#08663a] text-[#06522e]'
                  : 'border-transparent text-[#55695e] hover:text-[#0f1f17]'
              }`}
            >
              Lançar RDO do Dia ({draftItems.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('historico')}
              className={`h-14 border-b-2 px-1 text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'historico'
                  ? 'border-[#08663a] text-[#06522e]'
                  : 'border-transparent text-[#55695e] hover:text-[#0f1f17]'
              }`}
            >
              Meus RDOs Enviados ({historyRdos.length + pendingQueue.length})
            </button>
          </div>
          <p className="text-xs text-[#5d7066]">
            Encarregado: <strong className="text-[#0f1f17]">{user.nome}</strong> · Mat.{' '}
            <span className="font-mono tabular-nums">{user.matricula}</span>
          </p>
        </div>
      </div>

      {/* Conteúdo Principal */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-5 sm:py-7">
        {/* Banner de Fila Offline Pendente */}
        {pendingQueue.length > 0 && (
          <div className="mb-5 rounded-2xl border border-[#f5d0a9] bg-[#fff8ef] px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <CloudOff className="h-5 w-5 text-[#b45309] shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-semibold text-[#78350f]">
                  {pendingQueue.length} RDO(s) aguardando envio na fila offline
                </p>
                <p className="text-xs text-[#92400e]">
                  {isOnline
                    ? 'Conexão restabelecida. Pronto para enviar ao escritório.'
                    : 'Seus lançamentos estão protegidos no aparelho e serão enviados ao voltar o sinal.'}
                </p>
              </div>
            </div>
            {isOnline && (
              <button
                type="button"
                onClick={() => void triggerQueueSync()}
                disabled={syncingQueue}
                className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#b45309] px-4 text-xs font-semibold text-white hover:bg-[#92400e] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RefreshCw className={`h-4 w-4 ${syncingQueue ? 'animate-spin' : ''}`} />
                <span>{syncingQueue ? 'Sincronizando...' : 'Sincronizar agora'}</span>
              </button>
            )}
          </div>
        )}

        {/* TAB 1: LANÇAR RDO (ATIVIDADES DO DIA) */}
        {activeTab === 'lancar' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Coluna Esquerda: Cabeçalho do RDO */}
            <section className="lg:col-span-5 bg-white border border-[#dfe5de] rounded-2xl overflow-hidden">
              <button
                type="button"
                onClick={() => setHeaderExpanded((prev) => !prev)}
                className="w-full min-h-[60px] px-5 py-4 flex items-center justify-between gap-3 text-left lg:cursor-default cursor-pointer"
              >
                <div>
                  <p className="text-xs text-[#526058]">Cabeçalho do RDO</p>
                  <h1 className="font-display text-base sm:text-lg font-bold text-[#131a16]">
                    {auxById.get(header.fazenda_id)?.nome || 'Selecionar Fazenda'} ·{' '}
                    <span className="font-mono tabular-nums">{formatDateBR(header.data_rdo)}</span>
                  </h1>
                  <p className="mt-0.5 text-xs text-[#526058]">
                    {auxById.get(header.frente_id)?.nome || 'Frente'} · {user.nome}
                  </p>
                </div>
                <span className="lg:hidden flex h-9 w-9 items-center justify-center rounded-lg bg-[#f7f8f6] text-[#526058]">
                  {headerExpanded ? (
                    <ChevronUp className="h-5 w-5" />
                  ) : (
                    <ChevronDown className="h-5 w-5" />
                  )}
                </span>
              </button>

              <div
                className={`px-5 pb-5 pt-1 border-t border-[#eef1ec] space-y-3.5 ${
                  headerExpanded ? 'block' : 'hidden lg:block'
                }`}
              >
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="rdo-data"
                      className="block text-xs font-semibold text-[#131a16] mb-1"
                    >
                      Data do RDO
                    </label>
                    <input
                      id="rdo-data"
                      type="date"
                      value={header.data_rdo}
                      onChange={(e) => updateHeader({ data_rdo: e.target.value })}
                      className="w-full min-h-[48px] rounded-xl border border-[#cfd7cf] bg-white px-3 font-mono text-sm tabular-nums text-[#131a16]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="rdo-empresa"
                      className="block text-xs font-semibold text-[#131a16] mb-1"
                    >
                      Empresa
                    </label>
                    <input
                      id="rdo-empresa"
                      type="text"
                      readOnly
                      value={header.empresa}
                      className="w-full min-h-[48px] rounded-xl border border-[#e2e7e1] bg-[#f7f8f6] px-3 text-sm text-[#526058]"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="rdo-frente"
                    className="block text-xs font-semibold text-[#131a16] mb-1"
                  >
                    Frente Construtiva
                  </label>
                  <select
                    id="rdo-frente"
                    value={header.frente_id}
                    onChange={(e) => updateHeader({ frente_id: e.target.value })}
                    className="w-full min-h-[48px] rounded-xl border border-[#cfd7cf] bg-white px-3 text-sm text-[#131a16]"
                  >
                    {frentes.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.nome}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="rdo-fazenda"
                    className="block text-xs font-semibold text-[#131a16] mb-1"
                  >
                    Fazenda
                  </label>
                  <select
                    id="rdo-fazenda"
                    value={header.fazenda_id}
                    onChange={(e) => updateHeader({ fazenda_id: e.target.value })}
                    className="w-full min-h-[48px] rounded-xl border border-[#cfd7cf] bg-white px-3 text-sm text-[#131a16]"
                  >
                    {fazendas.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.nome}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="rdo-tecnico"
                      className="block text-xs font-semibold text-[#131a16] mb-1"
                    >
                      Técnico Arauco
                    </label>
                    <select
                      id="rdo-tecnico"
                      value={header.tecnico_id}
                      onChange={(e) => updateHeader({ tecnico_id: e.target.value })}
                      className="w-full min-h-[48px] rounded-xl border border-[#cfd7cf] bg-white px-3 text-sm text-[#131a16]"
                    >
                      {tecnicos.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.nome}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="rdo-tst"
                      className="block text-xs font-semibold text-[#131a16] mb-1"
                    >
                      TST CG
                    </label>
                    <select
                      id="rdo-tst"
                      value={header.tst_id}
                      onChange={(e) => updateHeader({ tst_id: e.target.value })}
                      className="w-full min-h-[48px] rounded-xl border border-[#cfd7cf] bg-white px-3 text-sm text-[#131a16]"
                    >
                      {tsts.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.nome}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="pt-1 text-xs text-[#526058]">
                  Encarregado responsável: <strong className="text-[#131a16]">{user.nome}</strong>
                </div>
              </div>
            </section>

            {/* Coluna Direita: Atividades do RDO */}
            <section className="lg:col-span-7 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-xl font-bold text-[#131a16]">
                    Atividades do RDO
                  </h2>
                  <p className="text-xs text-[#526058]">
                    {draftItems.length === 0
                      ? 'Registre as atividades executadas hoje nesta frente'
                      : `${draftItems.length} atividade(s) lançada(s) no rascunho`}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleOpenNewActivityModal}
                  className="min-h-[52px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#08663a] px-5 text-sm font-semibold text-white hover:bg-[#06522e] active:scale-[0.99] transition-all whitespace-nowrap cursor-pointer"
                >
                  <Plus className="h-5 w-5" />
                  <span>Lançar Atividade</span>
                </button>
              </div>

              {draftItems.length === 0 ? (
                <div className="bg-white border border-dashed border-[#c7d1c6] rounded-2xl px-6 py-12 text-center">
                  <ClipboardList className="h-10 w-10 text-[#91a198] mx-auto" />
                  <p className="mt-3 font-display text-base font-semibold text-[#131a16]">
                    Nenhuma atividade lançada ainda
                  </p>
                  <p className="mt-1 text-sm text-[#526058] max-w-sm mx-auto">
                    Toque em &ldquo;Lançar Atividade&rdquo; para apontar volumes, áreas,
                    horímetros ou caixas/saídas d&apos;água do dia.
                  </p>
                </div>
              ) : (
                <div className="bg-white border border-[#dfe5de] rounded-2xl divide-y divide-[#eef1ec] overflow-hidden">
                  <AnimatePresence initial={false}>
                    {draftItems.map((item, idx) => {
                      const act = activityById.get(item.atividade_id);
                      const formula = act
                        ? formatFormulaSummary(item, act.tipo_calculo, act.unidade)
                        : `${formatNumberBR(item.quantidade_calculada, 3)}`;

                      return (
                        <motion.div
                          key={item.local_id}
                          initial={{ opacity: 0, y: 8 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, x: -16 }}
                          transition={{ duration: 0.16 }}
                          className="p-4 sm:p-5 flex items-start justify-between gap-4"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="text-[15px] font-semibold text-[#131a16] leading-snug">
                              {idx + 1}. {act?.nome_amigavel || 'Atividade'}
                            </p>
                            <p className="mt-1 font-mono text-sm font-semibold text-[#08663a] tabular-nums">
                              {formula}
                            </p>
                            <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#526058]">
                              {item.talhao && <span>Talhão {item.talhao}</span>}
                              {item.talhao && item.trecho && <span aria-hidden="true">·</span>}
                              {item.trecho && <span>{item.trecho}</span>}
                              {(item.talhao || item.trecho) && item.equipamentos && (
                                <span aria-hidden="true">·</span>
                              )}
                              {item.equipamentos && (
                                <span className="font-mono text-[#303d36]">{item.equipamentos}</span>
                              )}
                              {item.dmt && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>DMT {item.dmt}</span>
                                </>
                              )}
                            </div>
                            {item.observacao && (
                              <p className="mt-1 text-xs text-[#526058] italic">
                                {item.observacao}
                              </p>
                            )}
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleStartEditDraftItem(item)}
                              title="Editar atividade"
                              aria-label={`Editar ${act?.nome_amigavel || 'atividade'} do RDO`}
                              className="flex h-11 w-11 items-center justify-center rounded-xl text-[#08663a] hover:bg-[#edf5f0] transition-colors cursor-pointer"
                            >
                              <Edit3 className="h-5 w-5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveDraftItem(item.local_id)}
                              title="Remover atividade"
                              aria-label={`Remover ${act?.nome_amigavel || 'atividade'} do RDO`}
                              className="flex h-11 w-11 items-center justify-center rounded-xl text-[#b91c1c] hover:bg-[#fef2f2] transition-colors cursor-pointer"
                            >
                              <Trash2 className="h-5 w-5" />
                            </button>
                          </div>
                        </motion.div>
                      );
                    })}
                  </AnimatePresence>

                  {/* Rodapé de Finalização */}
                  <div className="p-4 sm:p-5 bg-[#f7f9f7] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <p className="text-xs text-[#526058]">
                      Revise todos os lançamentos. Após o envio, somente o ADM poderá editar.
                    </p>
                    <button
                      type="button"
                      onClick={() => setShowConfirmSubmit(true)}
                      className="min-h-[52px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#04331d] px-6 text-sm font-semibold text-white hover:bg-[#064a2a] active:scale-[0.99] transition-all whitespace-nowrap cursor-pointer"
                    >
                      <Send className="h-4 w-4" />
                      <span>Finalizar e Enviar RDO</span>
                    </button>
                  </div>
                </div>
              )}
            </section>
          </div>
        )}

        {/* TAB 2: MEUS RDOS ENVIADOS (SOMENTE LEITURA / TRAVADO) */}
        {activeTab === 'historico' && (
          <section className="space-y-4 max-w-4xl mx-auto">
            <div>
              <h1 className="font-display text-xl font-bold text-[#131a16]">
                Meus RDOs Enviados
              </h1>
              <p className="text-xs text-[#526058]">
                Registros enviados ficam travados para conferência do escritório ADM.
              </p>
            </div>

            {/* RDOs na fila offline */}
            {pendingQueue.map((pending) => (
              <div
                key={pending.client_sync_id}
                className="bg-[#fffaf2] border border-[#f2cfa4] rounded-2xl p-4 sm:p-5"
              >
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-bold text-[#78350f]">
                      {auxById.get(pending.header.fazenda_id)?.nome || 'Fazenda'} ·{' '}
                      <span className="font-mono tabular-nums">
                        {formatDateBR(pending.header.data_rdo)}
                      </span>
                    </p>
                    <p className="mt-0.5 text-xs text-[#92400e]">
                      Fila Offline · {pending.itens.length} atividade(s) aguardando sincronização
                    </p>
                  </div>
                  <Clock className="h-5 w-5 text-[#b45309] shrink-0" />
                </div>
              </div>
            ))}

            {historyRdos.length === 0 && pendingQueue.length === 0 ? (
              <div className="bg-white border border-[#dfe5de] rounded-2xl p-10 text-center">
                <ClipboardList className="h-9 w-9 text-[#91a198] mx-auto" />
                <p className="mt-3 text-sm font-semibold text-[#131a16]">
                  Nenhum RDO enviado ainda
                </p>
                <p className="mt-1 text-xs text-[#526058]">
                  Seus relatórios enviados aparecerão aqui como comprovante somente leitura.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {historyRdos.map((rdo) => {
                  const isOpen = expandedRdoId === rdo.id;
                  const statusMeta = STATUS_META[rdo.status_conferencia] || STATUS_META.pendente;
                  return (
                    <div
                      key={rdo.id}
                      className="bg-white border border-[#dfe5de] rounded-2xl overflow-hidden"
                    >
                      <button
                        type="button"
                        onClick={() => setExpandedRdoId(isOpen ? null : rdo.id)}
                        className="w-full min-h-[68px] px-5 py-4 flex items-center justify-between gap-4 text-left hover:bg-[#f9faf9] transition-colors cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <span className="font-mono text-sm font-bold tabular-nums text-[#131a16]">
                              {formatDateBR(rdo.data_rdo)}
                            </span>
                            <span aria-hidden="true" className="text-[#94a39b]">
                              ·
                            </span>
                            <span className="text-sm font-semibold text-[#131a16]">
                              {auxById.get(rdo.fazenda_id)?.nome || 'Fazenda'}
                            </span>
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-[#526058]">
                            <span>{auxById.get(rdo.frente_id)?.nome || 'Frente'}</span>
                            <span aria-hidden="true">·</span>
                            <span>{rdo.itens.length} atividade(s)</span>
                            <span aria-hidden="true">·</span>
                            <span className={`font-semibold ${statusMeta.color}`}>
                              {statusMeta.label}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0 text-[#526058]">
                          <span className="inline-flex items-center gap-1 text-xs text-[#526058]">
                            <Lock className="h-3.5 w-3.5" />
                            <span className="hidden sm:inline">Travado</span>
                          </span>
                          {isOpen ? (
                            <ChevronUp className="h-5 w-5" />
                          ) : (
                            <ChevronDown className="h-5 w-5" />
                          )}
                        </div>
                      </button>

                      {isOpen && (
                        <div className="border-t border-[#eef1ec] px-5 py-4 bg-[#fafbfa] space-y-3">
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#526058]">
                            <span>Técnico: {auxById.get(rdo.tecnico_id)?.nome || '—'}</span>
                            <span aria-hidden="true">·</span>
                            <span>TST CG: {auxById.get(rdo.tst_id)?.nome || '—'}</span>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1 text-[#131a16] font-medium">
                              <Lock className="h-3 w-3" />
                              Somente leitura (alterações apenas pelo ADM)
                            </span>
                          </div>

                          <div className="divide-y divide-[#e6ebe5] border border-[#e6ebe5] rounded-xl bg-white">
                            {rdo.itens.map((item) => {
                              const act = activityById.get(item.atividade_id);
                              return (
                                <div key={item.id} className="px-4 py-3">
                                  <p className="text-sm font-semibold text-[#131a16]">
                                    {act?.nome_amigavel || 'Atividade'}
                                  </p>
                                  <p className="mt-0.5 font-mono text-xs font-semibold text-[#1b5e3f] tabular-nums">
                                    {act
                                      ? formatFormulaSummary(item, act.tipo_calculo, act.unidade)
                                      : formatNumberBR(item.quantidade_calculada, 3)}
                                  </p>
                                  <p className="mt-1 text-xs text-[#526058]">
                                    {[
                                      item.talhao ? `Talhão ${item.talhao}` : '',
                                      item.trecho,
                                      item.equipamentos,
                                    ]
                                      .filter(Boolean)
                                      .join(' · ') || 'Sem observações de trecho'}
                                  </p>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}
      </main>

      {/* Navegação Inferior Mobile (56px — dentro do teto de 15% sticky somado ao header de 52px) */}
      <nav
        aria-label="Navegação do Encarregado"
        className="sm:hidden fixed bottom-0 left-0 right-0 z-30 h-[56px] bg-white/95 backdrop-blur-md border-t border-[#dfe5de] grid grid-cols-2"
      >
        <button
          type="button"
          onClick={() => setActiveTab('lancar')}
          className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold cursor-pointer ${
            activeTab === 'lancar' ? 'text-[#08663a]' : 'text-[#55695e]'
          }`}
        >
          <ClipboardPlus className="h-5 w-5" />
          <span>Lançar RDO ({draftItems.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('historico')}
          className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold cursor-pointer ${
            activeTab === 'historico' ? 'text-[#08663a]' : 'text-[#55695e]'
          }`}
        >
          <History className="h-5 w-5" />
          <span>Meus RDOs ({historyRdos.length + pendingQueue.length})</span>
        </button>
      </nav>

      {/* Modal de Adição / Edição de Atividade no Rascunho */}
      <AnimatePresence>
        {showActivityModal && (
          <ActivityFormModal
            key={editingDraftItem ? `edit-${editingDraftItem.local_id}` : 'new-activity'}
            activities={activities}
            equipamentos={equipamentos}
            editingItem={editingDraftItem}
            onClose={handleCloseActivityModal}
            onAddItems={handleAddDraftItems}
            onUpdateItem={handleUpdateDraftItem}
          />
        )}
      </AnimatePresence>

      {/* Modal de Confirmação de Envio e Travamento */}
      <AnimatePresence>
        {showConfirmSubmit && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Confirmar envio do RDO"
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-[2px] p-4"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              transition={{ duration: 0.16 }}
              className="w-full max-w-md bg-white rounded-2xl border border-[#dfe5de] p-6 shadow-2xl"
            >
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#f1f7f3] text-[#1b5e3f] shrink-0">
                  <Lock className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="font-display text-lg font-bold text-[#131a16]">
                    Confirmar envio do RDO?
                  </h3>
                  <p className="text-xs text-[#526058]">
                    {draftItems.length} atividade(s) · {formatDateBR(header.data_rdo)}
                  </p>
                </div>
              </div>

              <p className="mt-4 text-sm text-[#3c4a42] leading-relaxed">
                Após o envio, este RDO ficará <strong>travado</strong> no seu aplicativo. Caso
                precise corrigir alguma medição posteriormente, <strong>somente o ADM</strong> no
                escritório poderá editar.
              </p>

              {!isOnline && (
                <p className="mt-3 rounded-xl bg-[#fff8ef] border border-[#f5d0a9] px-3.5 py-2.5 text-xs text-[#92400e]">
                  Você está sem internet agora. O RDO será salvo na fila local e transmitido
                  automaticamente quando a conexão voltar.
                </p>
              )}

              <div className="mt-6 grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setShowConfirmSubmit(false)}
                  disabled={submitting}
                  className="min-h-[48px] rounded-xl border border-[#cfd7cf] bg-white px-4 text-sm font-semibold text-[#131a16] hover:bg-[#f7f8f6] cursor-pointer"
                >
                  Revisar
                </button>
                <button
                  type="button"
                  onClick={() => void handleConfirmSubmitRdo()}
                  disabled={submitting}
                  className="min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#08663a] px-4 text-sm font-semibold text-white hover:bg-[#06522e] disabled:opacity-60 cursor-pointer"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  <span>{submitting ? 'Enviando...' : 'Confirmar e Enviar'}</span>
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}

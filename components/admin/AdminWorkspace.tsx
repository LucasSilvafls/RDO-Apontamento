'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  ClipboardCheck,
  Database,
  FileSpreadsheet,
  FileText,
  Gauge,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  RotateCcw,
  X,
} from 'lucide-react';
import {
  computeAdminDashboardMetrics,
  computeOperationalAnalytics,
  filterAdminRdos,
  formatDateBR,
  resolveDateRange,
} from '@/lib/calculations';
import { exportRdosToExcel, exportRdosToPdf } from '@/lib/exports';
import {
  createRealtimeRefreshCoordinator,
  getAdminActivities,
  getAdminAuditLogs,
  getAdminPendingRdosCount,
  getAdminProfiles,
  getAdminRdoDetails,
  getAuxiliaries,
  REALTIME_DEBOUNCE_MS,
  REALTIME_MAX_WAIT_MS,
  subscribeRealtimeUpdates,
  type RealtimeRefreshCoordinator,
} from '@/lib/rdo-store';
import type {
  AdminActivity,
  AdminRdoDetail,
  AuditLog,
  AuxiliaryRecord,
  ConferenceStatus,
  DashboardFilters,
  PeriodPreset,
  Profile,
} from '@/lib/types';
import { CasagrandeLogo } from '../CasagrandeLogo';
import type { ToastMessage } from '../Toast';
import { AdminAnalyticsSection } from './AdminAnalyticsSection';
import { AdminConferenceSection } from './AdminConferenceSection';
import { AdminDashboardSection } from './AdminDashboardSection';
import { AdminRegistriesSection } from './AdminRegistriesSection';

interface AdminWorkspaceProps {
  user: Profile;
  onLogout: () => void;
  onToast: (t: Omit<ToastMessage, 'id'>) => void;
}

const PERIOD_BUTTONS: Array<{ id: PeriodPreset; label: string }> = [
  { id: 'ontem', label: 'Ontem' },
  { id: 'semana_atual', label: 'Semana Atual' },
  { id: '15_dias', label: '15 dias' },
  { id: '20_dias', label: '20 dias' },
  { id: 'mes_completo', label: 'Mês Completo' },
  { id: 'personalizado', label: 'Personalizado' },
];

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'CG';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function AdminWorkspace({ user, onLogout, onToast }: AdminWorkspaceProps) {
  const isAdmin = user.role === 'admin';
  const [section, setSection] = useState<'dashboard' | 'analitico' | 'conferencia' | 'cadastros'>(
    'dashboard'
  );
  const activeSection = !isAdmin && section === 'cadastros' ? 'dashboard' : section;
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.localStorage.getItem('rdo_admin_sidebar_collapsed') === '1';
    } catch {
      return false;
    }
  });

  const toggleSidebar = useCallback(() => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('rdo_admin_sidebar_collapsed', next ? '1' : '0');
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  const [allRdos, setAllRdos] = useState<AdminRdoDetail[]>([]);
  const [pendentesGlobal, setPendentesGlobal] = useState(0);
  const [loadingRdos, setLoadingRdos] = useState(false);
  const [activities, setActivities] = useState<AdminActivity[]>([]);
  const [auxiliaries, setAuxiliaries] = useState<AuxiliaryRecord[]>([]);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [auditLogsState, setAuditLogsState] = useState<{
    userId: string;
    logs: AuditLog[];
  } | null>(null);
  const [loadingAuditLogs, setLoadingAuditLogs] = useState(false);

  const auditLogsLoaded = auditLogsState?.userId === user.id;
  const auditLogs = auditLogsLoaded ? auditLogsState.logs : [];

  const [filters, setFilters] = useState<DashboardFilters>({
    preset: '20_dias',
    customStart: '',
    customEnd: '',
    encarregadoId: 'all',
    frenteId: 'all',
    fazendaId: 'all',
    status: 'all',
  });

  const dateRange = useMemo(
    () => resolveDateRange(filters.preset, filters.customStart, filters.customEnd),
    [filters.preset, filters.customStart, filters.customEnd]
  );

  const referenceCacheRef = useRef<{
    userId: string;
    activities: AdminActivity[];
    auxiliaries: AuxiliaryRecord[];
    profiles: Profile[];
  } | null>(null);
  const rdoRequestSeqRef = useRef(0);
  const auditLogsStaleRef = useRef(true);
  const auditLogsUserIdRef = useRef<string | null>(null);
  const auditPanelOpenRef = useRef(false);
  const activeSectionRef = useRef(activeSection);
  const rdosDirtyWhileInRegistriesRef = useRef(false);
  const latestQueryRef = useRef({
    startDate: dateRange.start,
    endDate: dateRange.end,
    encarregadoId: filters.encarregadoId,
    frenteId: filters.frenteId,
    fazendaId: filters.fazendaId,
    status: filters.status,
  });

  useEffect(() => {
    activeSectionRef.current = activeSection;
    if (activeSection !== 'conferencia') {
      auditPanelOpenRef.current = false;
    }
  }, [activeSection]);

  useEffect(() => {
    latestQueryRef.current = {
      startDate: dateRange.start,
      endDate: dateRange.end,
      encarregadoId: filters.encarregadoId,
      frenteId: filters.frenteId,
      fazendaId: filters.fazendaId,
      status: filters.status,
    };
  }, [
    dateRange.start,
    dateRange.end,
    filters.encarregadoId,
    filters.frenteId,
    filters.fazendaId,
    filters.status,
  ]);

  const loadAuditLogs = useCallback(
    async (force = false) => {
      const isFreshForUser =
        !auditLogsStaleRef.current && auditLogsUserIdRef.current === user.id;
      if (!force && isFreshForUser) return;
      setLoadingAuditLogs(true);
      try {
        const logs = await getAdminAuditLogs(user);
        setAuditLogsState({ userId: user.id, logs });
        auditLogsUserIdRef.current = user.id;
        auditLogsStaleRef.current = false;
      } catch (err) {
        onToast({
          type: 'error',
          title: 'Erro ao carregar log de auditoria',
          description: err instanceof Error ? err.message : 'Tente novamente.',
        });
      } finally {
        setLoadingAuditLogs(false);
      }
    },
    [user, onToast]
  );

  const realtimeCoordinatorRef = useRef<RealtimeRefreshCoordinator | null>(null);

  const loadPanelData = useCallback(
    async (opts?: { forceReference?: boolean; includePending?: boolean }) => {
      const execute = async () => {
        const seq = ++rdoRequestSeqRef.current;
        setLoadingRdos(true);

        try {
          const cached =
            !opts?.forceReference && referenceCacheRef.current?.userId === user.id
              ? referenceCacheRef.current
              : null;

          const activitiesPromise = cached
            ? Promise.resolve(cached.activities)
            : getAdminActivities(user);
          const auxiliariesPromise = cached
            ? Promise.resolve(cached.auxiliaries)
            : getAuxiliaries();
          const profilesPromise = cached
            ? Promise.resolve(cached.profiles)
            : getAdminProfiles(user);

          const shouldFetchPending = !cached || Boolean(opts?.includePending);
          const query = latestQueryRef.current;

          const [rdos, acts, aux, profs, pendingCount] = await Promise.all([
            getAdminRdoDetails(user, {
              startDate: query.startDate,
              endDate: query.endDate,
              encarregadoId: query.encarregadoId,
              frenteId: query.frenteId,
              fazendaId: query.fazendaId,
              status: query.status,
              activities: activitiesPromise,
              auxiliaries: auxiliariesPromise,
              profiles: profilesPromise,
            }),
            activitiesPromise,
            auxiliariesPromise,
            profilesPromise,
            shouldFetchPending ? getAdminPendingRdosCount(user) : Promise.resolve(null),
          ]);

          if (!cached) {
            referenceCacheRef.current = {
              userId: user.id,
              activities: acts,
              auxiliaries: aux,
              profiles: profs,
            };
            setActivities(acts);
            setAuxiliaries(aux);
            setProfiles(profs);
          }

          if (pendingCount !== null) {
            setPendentesGlobal(pendingCount);
          }

          // Ignora respostas antigas se o usuário trocou de filtro enquanto carregava
          if (seq === rdoRequestSeqRef.current) {
            rdosDirtyWhileInRegistriesRef.current = false;
            setAllRdos(rdos);
          }
        } catch (err) {
          if (seq === rdoRequestSeqRef.current) {
            onToast({
              type: 'error',
              title: 'Erro ao carregar dados do painel',
              description:
                err instanceof Error ? err.message : 'Verifique a conexão com o Supabase.',
            });
          }
        } finally {
          if (seq === rdoRequestSeqRef.current) {
            setLoadingRdos(false);
          }
        }
      };

      const coordinator = realtimeCoordinatorRef.current;
      if (coordinator) {
        await coordinator.runTracked(execute);
      } else {
        await execute();
      }
    },
    [user, onToast]
  );

  const loadPanelDataRef = useRef(loadPanelData);
  useEffect(() => {
    loadPanelDataRef.current = loadPanelData;
  }, [loadPanelData]);

  const handleRealtimeRefresh = useCallback(() => {
    // Na aba de Cadastros, atualiza apenas o contador leve (HEAD 0 bytes) e marca RDOs para recarga ao sair
    if (activeSectionRef.current === 'cadastros') {
      rdosDirtyWhileInRegistriesRef.current = true;
      const coordinator = realtimeCoordinatorRef.current;
      const refreshCounterOnly = async () => {
        try {
          const pendingCount = await getAdminPendingRdosCount(user);
          setPendentesGlobal(pendingCount);
        } catch {
          // ignore transient background error
        }
      };
      if (coordinator) {
        void coordinator.runTracked(refreshCounterOnly);
      } else {
        void refreshCounterOnly();
      }
      return;
    }

    void loadPanelDataRef.current({ includePending: true });
  }, [user]);

  const handleAuditPanelToggle = useCallback(
    (open: boolean) => {
      auditPanelOpenRef.current = open;
      if (open) {
        void loadAuditLogs(false);
      }
    },
    [loadAuditLogs]
  );

  const refreshConferenceData = useCallback(() => {
    realtimeCoordinatorRef.current?.markLocalMutation();
    auditLogsStaleRef.current = true;
    void loadPanelData({ includePending: true });
    if (auditPanelOpenRef.current) {
      void loadAuditLogs(true);
    }
  }, [loadPanelData, loadAuditLogs]);

  const refreshAllData = useCallback(() => {
    realtimeCoordinatorRef.current?.markLocalMutation();
    auditLogsStaleRef.current = true;
    void loadPanelData({ forceReference: true, includePending: true });
    if (auditPanelOpenRef.current) {
      void loadAuditLogs(true);
    }
  }, [loadPanelData, loadAuditLogs]);

  useEffect(() => {
    if (activeSection !== 'cadastros' && rdosDirtyWhileInRegistriesRef.current) {
      rdosDirtyWhileInRegistriesRef.current = false;
      void loadPanelData({ includePending: true });
    }
  }, [activeSection, loadPanelData]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadPanelData();
    }, 0);
    return () => {
      window.clearTimeout(timer);
    };
  }, [
    loadPanelData,
    dateRange.start,
    dateRange.end,
    filters.encarregadoId,
    filters.frenteId,
    filters.fazendaId,
    filters.status,
  ]);

  useEffect(() => {
    const coordinator = createRealtimeRefreshCoordinator(handleRealtimeRefresh);
    realtimeCoordinatorRef.current = coordinator;

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        coordinator.notifyVisible();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    const unsub = subscribeRealtimeUpdates(() => coordinator.notifyRealtime(), {
      debounceMs: REALTIME_DEBOUNCE_MS,
      maxWaitMs: REALTIME_MAX_WAIT_MS,
      includeItems: true,
    });

    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      unsub();
      if (realtimeCoordinatorRef.current === coordinator) {
        realtimeCoordinatorRef.current = null;
      }
    };
  }, [handleRealtimeRefresh]);

  const filteredRdos = useMemo(() => filterAdminRdos(allRdos, filters), [allRdos, filters]);
  const metrics = useMemo(() => computeAdminDashboardMetrics(filteredRdos), [filteredRdos]);
  const operationalAnalytics = useMemo(
    () => computeOperationalAnalytics(filteredRdos),
    [filteredRdos]
  );

  const periodLabel = `${formatDateBR(dateRange.start)} até ${formatDateBR(dateRange.end)}`;

  const encarregados = useMemo(
    () => profiles.filter((p) => p.role === 'encarregado'),
    [profiles]
  );
  const frentes = useMemo(() => auxiliaries.filter((a) => a.tipo === 'frente'), [auxiliaries]);
  const fazendas = useMemo(() => auxiliaries.filter((a) => a.tipo === 'fazenda'), [auxiliaries]);

  const hasCustomFilters =
    filters.encarregadoId !== 'all' ||
    filters.frenteId !== 'all' ||
    filters.fazendaId !== 'all' ||
    filters.status !== 'all' ||
    filters.preset !== '20_dias';

  function handleResetFilters() {
    setFilters({
      preset: '20_dias',
      customStart: '',
      customEnd: '',
      encarregadoId: 'all',
      frenteId: 'all',
      fazendaId: 'all',
      status: 'all',
    });
  }

  async function handleExportExcel() {
    await exportRdosToExcel(filteredRdos, metrics, periodLabel);
    onToast({
      type: 'success',
      title: 'Planilha Excel exportada',
      description: 'Abas Resumo do Período e Detalhamento de Itens geradas (.xlsx).',
    });
  }

  async function handleExportPdf() {
    const activeFilterTags: string[] = [];
    if (filters.encarregadoId !== 'all') {
      const enc = encarregados.find((p) => p.id === filters.encarregadoId);
      if (enc) activeFilterTags.push(`Enc.: ${enc.nome}`);
    }
    if (filters.frenteId !== 'all') {
      const fr = frentes.find((f) => f.id === filters.frenteId);
      if (fr) activeFilterTags.push(fr.nome);
    }
    if (filters.fazendaId !== 'all') {
      const faz = fazendas.find((f) => f.id === filters.fazendaId);
      if (faz) activeFilterTags.push(faz.nome);
    }
    if (filters.status !== 'all') {
      const statusLabels: Record<ConferenceStatus, string> = {
        pendente: 'Pendentes',
        conferido: 'Conferidos',
        aprovado: 'Aprovados',
      };
      activeFilterTags.push(`Status: ${statusLabels[filters.status]}`);
    }

    await exportRdosToPdf(filteredRdos, metrics, periodLabel, undefined, {
      filterSummary: activeFilterTags.length > 0 ? activeFilterTags.join(' · ') : undefined,
    });
    onToast({
      type: 'success',
      title: 'Relatório PDF exportado',
      description: 'Relatório executivo com gráficos e tabela resumida pronto.',
    });
  }

  const navItems: Array<{
    id: 'dashboard' | 'analitico' | 'conferencia' | 'cadastros';
    label: string;
    icon: React.ReactNode;
    counter?: number;
  }> = [
    { id: 'dashboard', label: 'Painel de Indicadores', icon: <BarChart3 className="h-[18px] w-[18px]" /> },
    { id: 'analitico', label: 'Dashboard Analítico', icon: <Gauge className="h-[18px] w-[18px]" /> },
    {
      id: 'conferencia',
      label: 'Fila de Conferência',
      icon: <ClipboardCheck className="h-[18px] w-[18px]" />,
      counter: pendentesGlobal,
    },
    ...(isAdmin
      ? [{ id: 'cadastros' as const, label: 'Cadastros e Tarifas', icon: <Database className="h-[18px] w-[18px]" /> }]
      : []),
  ];

  const sectionTitle =
    activeSection === 'dashboard'
      ? 'Painel de Indicadores'
      : activeSection === 'analitico'
        ? 'Dashboard Analítico'
        : activeSection === 'conferencia'
          ? 'Fila de Conferência'
          : 'Cadastros e Tarifas';

  const sectionSubtitle =
    activeSection === 'dashboard'
      ? 'Visão executiva da produção financeira e física — Preço 1,50%'
      : activeSection === 'analitico'
        ? 'Volume executado por frente construtiva e telemetria de horímetros'
        : activeSection === 'conferencia'
          ? 'Auditoria de medições, edição controlada e aprovação de RDOs'
          : 'Catálogo SAP Proposta 11.136, frentes, fazendas e equipe';

  return (
    <div className="min-h-screen flex bg-[#f4f6f5]">
      {/* Sidebar Desktop Retrátil — Identidade Casagrande Evergreen */}
      <aside
        aria-label="Menu lateral"
        className={`hidden lg:flex lg:flex-col lg:fixed lg:inset-y-0 lg:z-30 bg-[#042817] text-white border-r border-white/[0.08] transition-[width] duration-200 ease-out no-print ${
          sidebarCollapsed ? 'lg:w-[76px]' : 'lg:w-[264px]'
        }`}
      >
        {/* Cabeçalho da Sidebar: Logo + Botão Retrátil */}
        <div
          className={`h-[70px] flex items-center border-b border-white/[0.08] shrink-0 ${
            sidebarCollapsed ? 'justify-center px-3' : 'justify-between gap-3 px-4'
          }`}
        >
          {!sidebarCollapsed && <CasagrandeLogo variant="sidebar-header" />}
          <button
            type="button"
            onClick={toggleSidebar}
            aria-expanded={!sidebarCollapsed}
            aria-label={sidebarCollapsed ? 'Expandir menu lateral' : 'Recolher menu lateral'}
            title={sidebarCollapsed ? 'Expandir menu' : 'Recolher menu'}
            className={`flex items-center justify-center rounded-xl transition-all duration-150 shrink-0 cursor-pointer ${
              sidebarCollapsed
                ? 'h-10 w-10 border-2 border-[#a3c628] bg-white/[0.06] text-[#d9ef8b] hover:bg-white/[0.12] shadow-[0_0_14px_rgba(163,198,40,0.22)]'
                : 'h-9 w-9 border border-white/15 bg-white/[0.05] text-[#a7c4b5] hover:text-white hover:bg-white/[0.1] hover:border-white/25'
            }`}
          >
            {sidebarCollapsed ? (
              <PanelLeftOpen className="h-[18px] w-[18px]" />
            ) : (
              <PanelLeftClose className="h-[18px] w-[18px]" />
            )}
          </button>
        </div>

        {/* Navegação Principal */}
        <nav
          aria-label="Navegação administrativa"
          className={`flex-1 py-4 space-y-1.5 ${
            sidebarCollapsed ? 'px-2.5 overflow-visible' : 'px-3 overflow-y-auto'
          }`}
        >
          {!sidebarCollapsed && (
            <p className="px-3 pb-1.5 font-mono text-[10.5px] font-semibold uppercase tracking-[0.14em] text-[#7ca38f]">
              Gestão de RDO
            </p>
          )}
          {navItems.map((item) => {
            const active = activeSection === item.id;
            const hasCounter = typeof item.counter === 'number' && item.counter > 0;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                title={sidebarCollapsed ? item.label : undefined}
                aria-label={sidebarCollapsed ? item.label : undefined}
                className={`group relative w-full flex items-center rounded-xl transition-all duration-150 cursor-pointer ${
                  sidebarCollapsed
                    ? 'h-12 justify-center px-0'
                    : 'min-h-[46px] justify-between gap-2.5 px-3.5 text-[13.5px] whitespace-nowrap'
                } ${
                  active
                    ? 'bg-white/[0.10] text-white font-semibold shadow-[0_0_20px_rgba(163,198,40,0.14)]'
                    : 'text-[#b7d0c3] font-medium hover:bg-white/[0.06] hover:text-white'
                }`}
              >
                {/* Barra lateral luminosa do item ativo */}
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute left-0 top-1.5 bottom-1.5 w-[3.5px] rounded-r-full bg-[#a3c628] shadow-[0_0_10px_rgba(163,198,40,0.75)]"
                  />
                )}

                <span
                  className={`flex items-center min-w-0 ${
                    sidebarCollapsed ? 'justify-center' : 'gap-3'
                  }`}
                >
                  <span
                    className={`shrink-0 transition-colors ${
                      active
                        ? 'text-[#a3c628]'
                        : 'text-[#84a996] group-hover:text-[#cde3d7]'
                    }`}
                  >
                    {item.icon}
                  </span>
                  {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                </span>

                {/* Badge expandido */}
                {!sidebarCollapsed && hasCounter && (
                  <span
                    className={`font-mono text-[11px] font-bold tabular-nums px-2 py-0.5 rounded-md border ${
                      active
                        ? 'bg-[#042817]/80 border-[#a3c628]/40 text-[#d9ef8b]'
                        : 'bg-[#f2d027]/15 border-[#f2d027]/35 text-[#f7dc5e]'
                    }`}
                  >
                    {item.counter}
                  </span>
                )}

                {/* Mini badge no modo recolhido */}
                {sidebarCollapsed && hasCounter && (
                  <span className="absolute top-1.5 right-1.5 min-w-[18px] h-[18px] px-1 flex items-center justify-center rounded-full bg-[#f2d027] text-[#042a17] font-mono text-[10px] font-bold tabular-nums leading-none shadow-xs">
                    {item.counter! > 99 ? '99+' : item.counter}
                  </span>
                )}

                {/* Tooltip flutuante no modo recolhido */}
                {sidebarCollapsed && (
                  <span
                    role="tooltip"
                    className="pointer-events-none absolute left-full ml-3 top-1/2 -translate-y-1/2 z-50 opacity-0 scale-95 group-hover:opacity-100 group-hover:scale-100 group-focus-visible:opacity-100 group-focus-visible:scale-100 transition-all duration-150 inline-flex items-center gap-2 rounded-lg bg-[#031d11] border border-white/15 px-3 py-1.5 text-xs font-medium text-white shadow-lg whitespace-nowrap"
                  >
                    <span>{item.label}</span>
                    {hasCounter && (
                      <span className="font-mono text-[10.5px] font-bold text-[#f7dc5e] tabular-nums">
                        {item.counter}
                      </span>
                    )}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Perfil do Usuário no Rodapé da Sidebar */}
        <div
          className={`border-t border-white/[0.08] shrink-0 ${
            sidebarCollapsed ? 'px-2.5 py-3.5 flex flex-col items-center gap-2.5' : 'px-3.5 py-3.5'
          }`}
        >
          {sidebarCollapsed ? (
            <>
              <div
                title={`${user.nome} · ${isAdmin ? 'ADMIN · SISTEMA ONLINE' : 'GESTOR · SISTEMA ONLINE'}`}
                className="relative flex h-10 w-10 items-center justify-center rounded-xl bg-white/[0.06] border border-white/12 text-[#a3c628] font-display text-xs font-bold select-none"
              >
                {getInitials(user.nome)}
                <span
                  aria-hidden="true"
                  className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-[#22c55e] ring-2 ring-[#042817]"
                />
              </div>
              <button
                type="button"
                onClick={onLogout}
                title="Sair do painel"
                aria-label="Sair do painel"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-[#8db39f] hover:bg-white/[0.08] hover:text-white transition-colors cursor-pointer"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </>
          ) : (
            <div className="flex items-center gap-3">
              <div className="relative flex h-10 w-10 items-center justify-center rounded-xl bg-white/[0.06] border border-white/12 text-[#a3c628] font-display text-xs font-bold shrink-0">
                {getInitials(user.nome)}
                <span
                  aria-hidden="true"
                  className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-[#22c55e] ring-2 ring-[#042817]"
                />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[13px] font-semibold text-white truncate">{user.nome}</p>
                <p className="font-mono text-[10px] font-semibold tracking-[0.06em] text-[#a3c628] truncate">
                  {isAdmin ? 'ADMIN · SISTEMA ONLINE' : 'GESTOR · SISTEMA ONLINE'}
                </p>
              </div>
              <button
                type="button"
                onClick={onLogout}
                title="Sair do painel"
                aria-label="Sair do painel"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-[#94b5a4] hover:bg-white/[0.08] hover:text-white transition-colors shrink-0 cursor-pointer"
              >
                <LogOut className="h-[17px] w-[17px]" />
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* Drawer Mobile para ADM */}
      {mobileMenuOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div className="w-[272px] bg-[#042817] text-white flex flex-col border-r border-white/[0.08]">
            <div className="h-[70px] px-4 flex items-center justify-between gap-2 border-b border-white/[0.08]">
              <CasagrandeLogo variant="sidebar-header" />
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Fechar menu"
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/15 bg-white/[0.05] text-white/80 hover:bg-white/10 shrink-0"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1.5">
              <p className="px-3 pb-1.5 font-mono text-[10.5px] font-semibold uppercase tracking-[0.14em] text-[#7ca38f]">
                Gestão de RDO
              </p>
              {navItems.map((item) => {
                const active = activeSection === item.id;
                const hasCounter = typeof item.counter === 'number' && item.counter > 0;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setSection(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`relative w-full min-h-[46px] flex items-center justify-between rounded-xl px-3.5 text-sm transition-colors ${
                      active
                        ? 'bg-white/[0.10] text-white font-semibold shadow-[0_0_20px_rgba(163,198,40,0.14)]'
                        : 'text-[#b7d0c3] font-medium hover:bg-white/[0.06] hover:text-white'
                    }`}
                  >
                    {active && (
                      <span
                        aria-hidden="true"
                        className="absolute left-0 top-1.5 bottom-1.5 w-[3.5px] rounded-r-full bg-[#a3c628]"
                      />
                    )}
                    <span className="flex items-center gap-3">
                      <span className={active ? 'text-[#a3c628]' : 'text-[#84a996]'}>
                        {item.icon}
                      </span>
                      <span>{item.label}</span>
                    </span>
                    {hasCounter && (
                      <span className="font-mono text-[11px] font-bold tabular-nums px-2 py-0.5 rounded-md bg-[#f2d027]/15 border border-[#f2d027]/35 text-[#f7dc5e]">
                        {item.counter}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
            <div className="px-3.5 py-3.5 border-t border-white/[0.08] flex items-center gap-3">
              <div className="relative flex h-10 w-10 items-center justify-center rounded-xl bg-white/[0.06] border border-white/12 text-[#a3c628] font-display text-xs font-bold shrink-0">
                {getInitials(user.nome)}
                <span
                  aria-hidden="true"
                  className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-[#22c55e] ring-2 ring-[#042817]"
                />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[13px] font-semibold text-white truncate">{user.nome}</p>
                <p className="font-mono text-[10px] font-semibold tracking-[0.06em] text-[#a3c628] truncate">
                  {isAdmin ? 'ADMIN · SISTEMA ONLINE' : 'GESTOR · SISTEMA ONLINE'}
                </p>
              </div>
              <button
                type="button"
                onClick={onLogout}
                aria-label="Sair do painel"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-[#94b5a4] hover:bg-white/[0.08] hover:text-white shrink-0"
              >
                <LogOut className="h-[17px] w-[17px]" />
              </button>
            </div>
          </div>
          <div
            className="flex-1 bg-black/50 backdrop-blur-[1px]"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
        </div>
      )}

      {/* Área Principal Desktop */}
      <div
        className={`flex-1 flex flex-col min-w-0 transition-[padding] duration-200 ease-out ${
          sidebarCollapsed ? 'lg:pl-[76px]' : 'lg:pl-[264px]'
        }`}
      >
        {/* Top Bar Limpa e Única (sem cabeçalho duplicado abaixo) */}
        <header className="sticky top-0 z-20 min-h-[70px] bg-white border-b border-[#e2e8e4] px-4 sm:px-6 lg:px-8 py-3 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Abrir menu lateral"
              className="lg:hidden flex h-10 w-10 items-center justify-center rounded-xl border border-[#d6e0da] text-[#0f1f17] shrink-0"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <p className="text-[11px] font-semibold tracking-[0.06em] text-[#08663a] truncate">
                Casagrande · Contrato Arauco 11.136
              </p>
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                <h1 className="font-display text-lg sm:text-[1.35rem] font-bold tracking-[-0.02em] text-[#0f1f17] truncate">
                  {sectionTitle}
                </h1>
                <span className="hidden xl:inline text-xs text-[#5d7066] truncate">
                  {sectionSubtitle}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={handleExportExcel}
              className="min-h-[40px] inline-flex items-center gap-2 rounded-xl border border-[#d4ded8] bg-white px-3.5 text-xs font-semibold text-[#182c21] hover:bg-[#f4f7f5] transition-colors whitespace-nowrap cursor-pointer"
            >
              <FileSpreadsheet className="h-4 w-4 text-[#08663a]" />
              <span className="hidden sm:inline">Exportar Excel</span>
            </button>
            <button
              type="button"
              onClick={handleExportPdf}
              className="min-h-[40px] inline-flex items-center gap-2 rounded-xl bg-[#08663a] px-4 text-xs font-semibold text-white hover:bg-[#06522e] transition-colors whitespace-nowrap cursor-pointer"
            >
              <FileText className="h-4 w-4" />
              <span className="hidden sm:inline">Baixar PDF</span>
            </button>
          </div>
        </header>

        {/* Conteúdo Dinâmico da Seção Ativa */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full space-y-6">
          {/* Barra Unificada de Período e Filtros (para Indicadores, Analítico e Conferência) */}
          {activeSection !== 'cadastros' && (
            <section
              aria-label="Filtros de período e operação"
              className="bg-white border border-[#e2e8e4] rounded-2xl px-4 sm:px-5 py-3.5 shadow-[0_1px_2px_rgba(4,51,29,0.03)] space-y-3 no-print"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-bold tracking-[0.08em] text-[#5c7065] pr-1">
                    PERÍODO
                  </span>
                  <div className="flex flex-wrap items-center gap-1">
                    {PERIOD_BUTTONS.map((p) => {
                      const active = filters.preset === p.id;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => setFilters((prev) => ({ ...prev, preset: p.id }))}
                          className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer border ${
                            active
                              ? 'bg-[#edf5f0] border-[#8bbd9f] text-[#06522e]'
                              : 'bg-[#f6f8f7] border-transparent text-[#4d6156] hover:bg-[#eef2ef] hover:text-[#0f1f17]'
                          }`}
                        >
                          {p.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex items-center gap-3 text-xs text-[#5d7066]">
                  <span className="font-mono tabular-nums">{periodLabel}</span>
                  {hasCustomFilters && (
                    <button
                      type="button"
                      onClick={handleResetFilters}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#08663a] hover:underline whitespace-nowrap cursor-pointer"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>Limpar</span>
                    </button>
                  )}
                </div>
              </div>

              {filters.preset === 'personalizado' && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <input
                    type="date"
                    aria-label="Data inicial"
                    value={filters.customStart || dateRange.start}
                    onChange={(e) =>
                      setFilters((prev) => ({ ...prev, customStart: e.target.value }))
                    }
                    className="min-h-[36px] rounded-lg border border-[#d4ded8] bg-[#f8faf9] px-2.5 font-mono text-xs tabular-nums text-[#0f1f17]"
                  />
                  <span className="text-xs text-[#5d7066]">até</span>
                  <input
                    type="date"
                    aria-label="Data final"
                    value={filters.customEnd || dateRange.end}
                    onChange={(e) => setFilters((prev) => ({ ...prev, customEnd: e.target.value }))}
                    className="min-h-[36px] rounded-lg border border-[#d4ded8] bg-[#f8faf9] px-2.5 font-mono text-xs tabular-nums text-[#0f1f17]"
                  />
                </div>
              )}

              <div className="pt-2.5 border-t border-[#eef2ef] flex flex-wrap items-center gap-2.5">
                <select
                  aria-label="Filtrar por Encarregado"
                  value={filters.encarregadoId}
                  onChange={(e) =>
                    setFilters((prev) => ({ ...prev, encarregadoId: e.target.value }))
                  }
                  className="min-h-[36px] rounded-lg border border-[#d6e0da] bg-[#f8faf9] px-3 text-xs font-medium text-[#182c21] hover:border-[#9eb5a8] transition-colors"
                >
                  <option value="all">Todos os Encarregados</option>
                  {encarregados.map((enc) => (
                    <option key={enc.id} value={enc.id}>
                      {enc.nome}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Filtrar por Frente Construtiva"
                  value={filters.frenteId}
                  onChange={(e) => setFilters((prev) => ({ ...prev, frenteId: e.target.value }))}
                  className="min-h-[36px] rounded-lg border border-[#d6e0da] bg-[#f8faf9] px-3 text-xs font-medium text-[#182c21] hover:border-[#9eb5a8] transition-colors"
                >
                  <option value="all">Todas as Frentes</option>
                  {frentes.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.nome}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Filtrar por Fazenda"
                  value={filters.fazendaId}
                  onChange={(e) => setFilters((prev) => ({ ...prev, fazendaId: e.target.value }))}
                  className="min-h-[36px] rounded-lg border border-[#d6e0da] bg-[#f8faf9] px-3 text-xs font-medium text-[#182c21] hover:border-[#9eb5a8] transition-colors"
                >
                  <option value="all">Todas as Fazendas</option>
                  {fazendas.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.nome}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Filtrar por Status"
                  value={filters.status}
                  onChange={(e) =>
                    setFilters((prev) => ({
                      ...prev,
                      status: e.target.value as 'all' | ConferenceStatus,
                    }))
                  }
                  className="min-h-[36px] rounded-lg border border-[#d6e0da] bg-[#f8faf9] px-3 text-xs font-medium text-[#182c21] hover:border-[#9eb5a8] transition-colors"
                >
                  <option value="all">Todos os Status</option>
                  <option value="pendente">Pendente</option>
                  <option value="conferido">Conferido</option>
                  <option value="aprovado">Aprovado</option>
                </select>

                <span className="ml-auto hidden md:inline text-xs text-[#5d7066] font-mono tabular-nums">
                  {loadingRdos ? 'Atualizando recorte...' : `${filteredRdos.length} RDO(s) no recorte`}
                </span>
              </div>
            </section>
          )}

          {activeSection === 'dashboard' && (
            <AdminDashboardSection metrics={metrics} periodLabel={periodLabel} />
          )}
          {activeSection === 'analitico' && (
            <AdminAnalyticsSection analytics={operationalAnalytics} periodLabel={periodLabel} />
          )}
          {activeSection === 'conferencia' && (
            <AdminConferenceSection
              admin={user}
              rdos={filteredRdos}
              activities={activities}
              auditLogs={auditLogs}
              auditLogsLoaded={auditLogsLoaded}
              loadingAuditLogs={loadingAuditLogs}
              onAuditPanelToggle={handleAuditPanelToggle}
              onDataChanged={refreshConferenceData}
              onToast={onToast}
            />
          )}
          {activeSection === 'cadastros' && isAdmin && (
            <AdminRegistriesSection
              admin={user}
              activities={activities}
              auxiliaries={auxiliaries}
              profiles={profiles}
              onDataChanged={refreshAllData}
              onToast={onToast}
            />
          )}
        </main>
      </div>
    </div>
  );
}

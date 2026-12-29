'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  ClipboardCheck,
  Database,
  FileSpreadsheet,
  FileText,
  Gauge,
  LogOut,
  Menu,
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
  getAdminActivities,
  getAdminAuditLogs,
  getAdminProfiles,
  getAdminRdoDetails,
  getAuxiliaries,
  subscribeRealtimeUpdates,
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

  const [allRdos, setAllRdos] = useState<AdminRdoDetail[]>([]);
  const [activities, setActivities] = useState<AdminActivity[]>([]);
  const [auxiliaries, setAuxiliaries] = useState<AuxiliaryRecord[]>([]);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);

  const [filters, setFilters] = useState<DashboardFilters>({
    preset: '20_dias',
    customStart: '',
    customEnd: '',
    encarregadoId: 'all',
    frenteId: 'all',
    fazendaId: 'all',
    status: 'all',
  });

  const refreshData = useCallback(async () => {
    try {
      const [rdos, acts, aux, profs, logs] = await Promise.all([
        getAdminRdoDetails(user),
        getAdminActivities(user),
        getAuxiliaries(),
        getAdminProfiles(user),
        getAdminAuditLogs(user),
      ]);
      setAllRdos(rdos);
      setActivities(acts);
      setAuxiliaries(aux);
      setProfiles(profs);
      setAuditLogs(logs);
    } catch (err) {
      onToast({
        type: 'error',
        title: 'Erro ao carregar dados do painel',
        description: err instanceof Error ? err.message : 'Verifique a conexão com o Supabase.',
      });
    }
  }, [user, onToast]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void refreshData();
    }, 0);
    const unsub = subscribeRealtimeUpdates(() => {
      void refreshData();
    });
    return () => {
      window.clearTimeout(timer);
      unsub();
    };
  }, [refreshData]);

  const filteredRdos = useMemo(() => filterAdminRdos(allRdos, filters), [allRdos, filters]);
  const metrics = useMemo(() => computeAdminDashboardMetrics(filteredRdos), [filteredRdos]);
  const operationalAnalytics = useMemo(
    () => computeOperationalAnalytics(filteredRdos),
    [filteredRdos]
  );

  const dateRange = useMemo(
    () => resolveDateRange(filters.preset, filters.customStart, filters.customEnd),
    [filters.preset, filters.customStart, filters.customEnd]
  );

  const periodLabel = `${formatDateBR(dateRange.start)} até ${formatDateBR(dateRange.end)}`;

  const encarregados = useMemo(
    () => profiles.filter((p) => p.role === 'encarregado'),
    [profiles]
  );
  const frentes = useMemo(() => auxiliaries.filter((a) => a.tipo === 'frente'), [auxiliaries]);
  const fazendas = useMemo(() => auxiliaries.filter((a) => a.tipo === 'fazenda'), [auxiliaries]);

  const pendentesGlobal = useMemo(
    () => allRdos.filter((r) => r.status_conferencia === 'pendente').length,
    [allRdos]
  );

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
    await exportRdosToPdf(filteredRdos, metrics, periodLabel);
    onToast({
      type: 'success',
      title: 'Relatório PDF exportado',
      description: 'Documento pronto para conferência e arquivo.',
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
      {/* Sidebar Desktop — Identidade Casagrande Evergreen */}
      <aside className="hidden lg:flex lg:w-[260px] lg:flex-col lg:fixed lg:inset-y-0 bg-[#04331d] text-white no-print">
        {/* Placa Institucional Casagrande */}
        <div className="px-4 pt-5 pb-4">
          <CasagrandeLogo variant="sidebar-plate" subtitle="AMBIENTE DE RDO" />
        </div>

        {/* Navegação Principal */}
        <nav aria-label="Navegação administrativa" className="flex-1 px-3 py-3 space-y-1">
          {navItems.map((item) => {
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                className={`w-full min-h-[46px] flex items-center justify-between gap-2.5 rounded-xl px-3.5 text-[13.5px] transition-all whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[#a3c628] text-[#042a17] font-bold shadow-[0_2px_8px_rgba(0,0,0,0.2)]'
                    : 'text-[#c9dcd2] font-medium hover:bg-white/8 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <span className={active ? 'text-[#042a17]' : 'text-[#8db39f]'}>{item.icon}</span>
                  <span className="truncate">{item.label}</span>
                </span>
                {typeof item.counter === 'number' && item.counter > 0 && (
                  <span
                    className={`font-mono text-[11px] font-bold tabular-nums px-2 py-0.5 rounded-md ${
                      active
                        ? 'bg-[#04331d] text-[#d9ef8b]'
                        : 'bg-[#f2d027] text-[#042a17]'
                    }`}
                  >
                    {item.counter}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Perfil do Usuário no Rodapé da Sidebar */}
        <div className="px-4 py-4 border-t border-white/10">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#0d7a45] text-white font-display text-xs font-bold shrink-0">
              {getInitials(user.nome)}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[13px] font-semibold text-white truncate">{user.nome}</p>
              <p className="text-[11px] text-[#94b5a4] truncate">
                {isAdmin ? 'Escritório ADM · Arauco' : 'Gestor · Arauco'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="mt-3.5 w-full min-h-[38px] flex items-center justify-center gap-2 rounded-lg bg-white/8 hover:bg-white/14 text-xs font-semibold text-[#e3eee8] transition-colors cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Sair do painel</span>
          </button>
        </div>
      </aside>

      {/* Drawer Mobile para ADM */}
      {mobileMenuOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div className="w-[272px] bg-[#04331d] text-white flex flex-col">
            <div className="px-4 pt-4 pb-3 flex items-start justify-between gap-2">
              <div className="flex-1">
                <CasagrandeLogo variant="sidebar-plate" subtitle="AMBIENTE DE RDO" />
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Fechar menu"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-white/80 hover:bg-white/10 shrink-0"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1">
              {navItems.map((item) => {
                const active = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setSection(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full min-h-[44px] flex items-center justify-between rounded-xl px-3.5 text-sm ${
                      active
                        ? 'bg-[#a3c628] text-[#042a17] font-bold'
                        : 'text-[#c9dcd2] font-medium hover:bg-white/8'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      {item.icon}
                      <span>{item.label}</span>
                    </span>
                    {typeof item.counter === 'number' && item.counter > 0 && (
                      <span className="font-mono text-xs font-bold tabular-nums">{item.counter}</span>
                    )}
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-white/10">
              <p className="text-xs font-semibold text-white truncate">{user.nome}</p>
              <button
                type="button"
                onClick={onLogout}
                className="mt-2.5 w-full min-h-[40px] rounded-lg bg-white/10 text-xs font-semibold text-white"
              >
                Sair do painel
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
      <div className="flex-1 lg:pl-[260px] flex flex-col min-w-0">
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
                  {filteredRdos.length} RDO(s) no recorte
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
              onDataChanged={refreshData}
              onToast={onToast}
            />
          )}
          {activeSection === 'cadastros' && isAdmin && (
            <AdminRegistriesSection
              admin={user}
              activities={activities}
              auxiliaries={auxiliaries}
              profiles={profiles}
              onDataChanged={refreshData}
              onToast={onToast}
            />
          )}
        </main>
      </div>
    </div>
  );
}

'use client';

import { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardCheck,
  Edit3,
  FileSpreadsheet,
  FileText,
  History,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import {
  calculateArea,
  calculateDirect,
  calculateHourmeter,
  calculateVolume,
  computeAdminDashboardMetrics,
  formatBRL,
  formatDateBR,
  formatFormulaSummary,
  formatNumberBR,
} from '@/lib/calculations';
import { exportRdosToExcel, exportRdosToPdf } from '@/lib/exports';
import {
  addRdoItemAsAdmin,
  deleteRdoAsAdmin,
  deleteRdoItemAsAdmin,
  updateRdoItemAsAdmin,
  updateRdoStatusAsAdmin,
} from '@/lib/rdo-store';
import type {
  AdminActivity,
  AdminFinancialItem,
  AdminRdoDetail,
  AuditLog,
  ConferenceStatus,
  Profile,
} from '@/lib/types';
import type { ToastMessage } from '../Toast';

interface AdminConferenceSectionProps {
  admin: Profile;
  rdos: AdminRdoDetail[];
  activities: AdminActivity[];
  auditLogs: AuditLog[];
  auditLogsLoaded?: boolean;
  loadingAuditLogs?: boolean;
  onAuditPanelToggle?: (open: boolean) => void;
  onDataChanged: () => void;
  onToast: (t: Omit<ToastMessage, 'id'>) => void;
}

const STATUS_STYLE: Record<ConferenceStatus, { label: string; textClass: string }> = {
  pendente: { label: 'Pendente', textClass: 'text-[#b45309]' },
  conferido: { label: 'Conferido', textClass: 'text-[#1e5aa8]' },
  aprovado: { label: 'Aprovado', textClass: 'text-[#08663a]' },
};

interface EditItemFormState {
  mode: 'edit' | 'add';
  itemId?: string;
  atividade_id: string;
  comprimento: string;
  largura: string;
  espessura_fator: string;
  horimetro_inicial: string;
  horimetro_final: string;
  quantidade_direta: string;
  equipamentos: string;
  talhao: string;
  trecho: string;
  dmt: string;
  observacao: string;
}

export function AdminConferenceSection({
  admin,
  rdos,
  activities,
  auditLogs,
  auditLogsLoaded = true,
  loadingAuditLogs = false,
  onAuditPanelToggle,
  onDataChanged,
  onToast,
}: AdminConferenceSectionProps) {
  const isAdmin = admin.role === 'admin';
  const [selectedRdoId, setSelectedRdoId] = useState<string | null>(rdos[0]?.id ?? null);
  const [showAuditPanel, setShowAuditPanel] = useState(false);
  const [editModal, setEditModal] = useState<EditItemFormState | null>(null);
  const [editError, setEditError] = useState<string | null>(null);
  const [rdoToDelete, setRdoToDelete] = useState<AdminRdoDetail | null>(null);
  const [deletingRdo, setDeletingRdo] = useState(false);

  const selectedRdo = useMemo(
    () => rdos.find((r) => r.id === selectedRdoId) ?? rdos[0] ?? null,
    [rdos, selectedRdoId]
  );

  const activeEditActivity = useMemo(
    () => activities.find((a) => a.id === editModal?.atividade_id) ?? null,
    [activities, editModal?.atividade_id]
  );

  async function handleChangeStatus(rdo: AdminRdoDetail, nextStatus: ConferenceStatus) {
    try {
      await updateRdoStatusAsAdmin(admin, rdo.id, nextStatus);
      onDataChanged();
      onToast({
        type: 'success',
        title: `Status atualizado para ${STATUS_STYLE[nextStatus].label}`,
        description: `RDO de ${rdo.encarregado_nome} (${formatDateBR(rdo.data_rdo)}) auditado.`,
      });
    } catch (err) {
      onToast({
        type: 'error',
        title: 'Erro ao atualizar status',
        description: err instanceof Error ? err.message : 'Tente novamente.',
      });
    }
  }

  function openEditModal(item: AdminFinancialItem) {
    setEditError(null);
    setEditModal({
      mode: 'edit',
      itemId: item.id,
      atividade_id: item.atividade_id,
      comprimento: item.comprimento != null ? String(item.comprimento) : '',
      largura: item.largura != null ? String(item.largura) : '',
      espessura_fator: item.espessura_fator != null ? String(item.espessura_fator) : '1',
      horimetro_inicial: item.horimetro_inicial != null ? String(item.horimetro_inicial) : '',
      horimetro_final: item.horimetro_final != null ? String(item.horimetro_final) : '',
      quantidade_direta: String(item.quantidade_calculada),
      equipamentos: item.equipamentos || '',
      talhao: item.talhao || '',
      trecho: item.trecho || '',
      dmt: item.dmt || '',
      observacao: item.observacao || '',
    });
  }

  function openAddItemModal() {
    const firstAct = activities.find((a) => a.ativo) || activities[0];
    if (!firstAct) return;
    setEditError(null);
    setEditModal({
      mode: 'add',
      atividade_id: firstAct.id,
      comprimento: '',
      largura: '',
      espessura_fator: firstAct.tipo_calculo === 'area' ? '1' : '0.20',
      horimetro_inicial: '',
      horimetro_final: '',
      quantidade_direta: '',
      equipamentos: '',
      talhao: '',
      trecho: '',
      dmt: firstAct.dmt_faixa || '',
      observacao: '',
    });
  }

  async function handleSaveItemEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedRdo || !editModal || !activeEditActivity) return;
    setEditError(null);

    const calcType = activeEditActivity.tipo_calculo;
    let quantidadeCalculada = 0;

    if (calcType === 'volume') {
      const res = calculateVolume(
        Number(editModal.comprimento),
        Number(editModal.largura),
        Number(editModal.espessura_fator)
      );
      if (!res.ok) {
        setEditError(res.error || 'Dimensões inválidas.');
        return;
      }
      quantidadeCalculada = res.value;
    } else if (calcType === 'area') {
      const res = calculateArea(
        Number(editModal.comprimento),
        Number(editModal.largura),
        Number(editModal.espessura_fator || 1)
      );
      if (!res.ok) {
        setEditError(res.error || 'Dimensões de área inválidas.');
        return;
      }
      quantidadeCalculada = res.value;
    } else if (calcType === 'hourmeter') {
      const res = calculateHourmeter(
        Number(editModal.horimetro_inicial),
        Number(editModal.horimetro_final)
      );
      if (!res.ok) {
        setEditError(res.error || 'Horímetro inválido.');
        return;
      }
      quantidadeCalculada = res.value;
    } else {
      const res = calculateDirect(Number(editModal.quantidade_direta));
      if (!res.ok) {
        setEditError(res.error || 'Quantidade inválida.');
        return;
      }
      quantidadeCalculada = res.value;
    }

    const payload = {
      atividade_id: editModal.atividade_id,
      equipamentos: editModal.equipamentos.trim(),
      talhao: editModal.talhao.trim(),
      trecho: editModal.trecho.trim(),
      dmt: editModal.dmt.trim() || null,
      comprimento:
        calcType === 'volume' || calcType === 'area' ? Number(editModal.comprimento) : null,
      largura: calcType === 'volume' || calcType === 'area' ? Number(editModal.largura) : null,
      espessura_fator:
        calcType === 'volume' || calcType === 'area'
          ? Number(editModal.espessura_fator || 1)
          : null,
      horimetro_inicial:
        calcType === 'hourmeter' ? Number(editModal.horimetro_inicial) : null,
      horimetro_final: calcType === 'hourmeter' ? Number(editModal.horimetro_final) : null,
      quantidade_calculada: quantidadeCalculada,
      observacao: editModal.observacao.trim(),
    };

    try {
      if (editModal.mode === 'edit' && editModal.itemId) {
        await updateRdoItemAsAdmin(admin, selectedRdo.id, editModal.itemId, payload);
        onToast({
          type: 'success',
          title: 'Item recalculado e salvo',
          description: 'Alteração registrada no log de auditoria do ADM.',
        });
      } else {
        await addRdoItemAsAdmin(admin, selectedRdo.id, payload);
        onToast({
          type: 'success',
          title: 'Item adicionado ao RDO',
          description: 'Total recalculado e registrado na auditoria.',
        });
      }

      setEditModal(null);
      onDataChanged();
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Erro ao salvar item.');
    }
  }

  async function handleDeleteItem(itemId: string) {
    if (!selectedRdo) return;
    try {
      await deleteRdoItemAsAdmin(admin, selectedRdo.id, itemId);
      onDataChanged();
      onToast({
        type: 'info',
        title: 'Item removido pelo ADM',
        description: 'Exclusão registrada na trilha de auditoria.',
      });
    } catch (err) {
      onToast({
        type: 'error',
        title: 'Erro ao remover item',
        description: err instanceof Error ? err.message : 'Tente novamente.',
      });
    }
  }

  async function handleConfirmDeleteRdo() {
    if (!rdoToDelete || deletingRdo) return;
    setDeletingRdo(true);
    try {
      const target = rdoToDelete;
      await deleteRdoAsAdmin(admin, target.id);
      setRdoToDelete(null);
      if (selectedRdoId === target.id) {
        const remaining = rdos.filter((r) => r.id !== target.id);
        setSelectedRdoId(remaining[0]?.id ?? null);
      }
      onDataChanged();
      onToast({
        type: 'info',
        title: 'Apontamento excluído pelo ADM',
        description: `RDO de ${target.encarregado_nome} (${formatDateBR(target.data_rdo)}) removido e registrado na auditoria.`,
      });
    } catch (err) {
      onToast({
        type: 'error',
        title: 'Erro ao excluir apontamento',
        description: err instanceof Error ? err.message : 'Tente novamente.',
      });
    } finally {
      setDeletingRdo(false);
    }
  }

  async function handleExportSingleExcel(rdo: AdminRdoDetail) {
    const metrics = computeAdminDashboardMetrics([rdo]);
    await exportRdosToExcel(
      [rdo],
      metrics,
      `RDO ${formatDateBR(rdo.data_rdo)} — ${rdo.encarregado_nome}`
    );
    onToast({ type: 'success', title: 'Excel do RDO gerado' });
  }

  async function handleExportSinglePdf(rdo: AdminRdoDetail) {
    const metrics = computeAdminDashboardMetrics([rdo]);
    await exportRdosToPdf(
      [rdo],
      metrics,
      formatDateBR(rdo.data_rdo),
      `RDO ${formatDateBR(rdo.data_rdo)} · ${rdo.encarregado_nome} · ${rdo.fazenda_nome}`
    );
    onToast({ type: 'success', title: 'PDF do RDO gerado' });
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-bold text-[#0f1f17]">
            Conferência e Auditoria de Apontamentos
          </h2>
          <p className="text-xs text-[#5d7066]">
            Selecione um RDO à esquerda para revisar medições, editar itens ou alterar o status.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            const next = !showAuditPanel;
            setShowAuditPanel(next);
            onAuditPanelToggle?.(next);
          }}
          className="min-h-[40px] inline-flex items-center gap-2 rounded-xl border border-[#d4ded8] bg-white px-3.5 text-xs font-semibold text-[#182c21] hover:bg-[#f4f7f5] transition-colors cursor-pointer"
        >
          <History className="h-4 w-4 text-[#08663a]" />
          <span>
            {showAuditPanel
              ? 'Ocultar Auditoria'
              : auditLogsLoaded
                ? `Log de Auditoria (${auditLogs.length})`
                : 'Log de Auditoria'}
          </span>
        </button>
      </div>

      {/* Log de Auditoria expansível */}
      {showAuditPanel && (
        <section className="bg-white border border-[#e2e8e4] rounded-2xl p-5 shadow-[0_1px_2px_rgba(4,51,29,0.03)]">
          <h3 className="font-display text-sm font-bold text-[#0f1f17] mb-3">
            Trilha de Auditoria (Alterações do ADM)
          </h3>
          {loadingAuditLogs && !auditLogsLoaded ? (
            <p className="text-xs text-[#5d7066]">Carregando trilha de auditoria...</p>
          ) : auditLogs.length === 0 ? (
            <p className="text-xs text-[#5d7066]">Nenhuma alteração auditada ainda.</p>
          ) : (
            <div className="max-h-56 overflow-y-auto divide-y divide-[#eef2ef] text-xs">
              {auditLogs.slice(0, 20).map((log) => (
                <div key={log.id} className="py-2.5 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <span className="font-semibold text-[#0f1f17]">{log.acao}</span>
                    <span className="text-[#5d7066]">
                      {' '}
                      · por {log.usuario_nome} · tabela{' '}
                      <span className="font-mono">{log.tabela}</span>
                    </span>
                  </div>
                  <span className="font-mono text-[#5d7066] tabular-nums shrink-0">
                    {new Date(log.created_at).toLocaleString('pt-BR')}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {rdos.length === 0 ? (
        <div className="bg-white border border-[#e2e8e4] rounded-2xl p-12 text-center shadow-[0_1px_2px_rgba(4,51,29,0.03)]">
          <ClipboardCheck className="h-9 w-9 text-[#8fa398] mx-auto" />
          <p className="mt-3 font-display text-base font-semibold text-[#0f1f17]">
            Nenhum RDO na fila para os filtros selecionados
          </p>
          <p className="mt-1 text-xs text-[#5d7066]">
            Altere o período ou os filtros de encarregado/status acima.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* Lista de RDOs (Esquerda) */}
          <div className="xl:col-span-3 bg-white border border-[#e2e8e4] rounded-2xl shadow-[0_1px_2px_rgba(4,51,29,0.03)] overflow-hidden divide-y divide-[#eef2ef]">
            {rdos.map((rdo) => {
              const active = selectedRdo?.id === rdo.id;
              const status = STATUS_STYLE[rdo.status_conferencia];
              return (
                <button
                  key={rdo.id}
                  type="button"
                  onClick={() => setSelectedRdoId(rdo.id)}
                  className={`w-full px-4 py-3.5 text-left transition-colors cursor-pointer ${
                    active ? 'bg-[#edf5f0]' : 'hover:bg-[#f7faf8]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-bold tabular-nums text-[#0f1f17]">
                      {formatDateBR(rdo.data_rdo)}
                    </span>
                    <span className={`text-xs font-semibold ${status.textClass}`}>
                      {status.label}
                    </span>
                  </div>
                  <p className="mt-1 text-sm font-semibold text-[#0f1f17] truncate">
                    {rdo.encarregado_nome}
                  </p>
                  <div className="mt-1 flex items-center justify-between gap-2 text-xs text-[#5d7066]">
                    <span className="truncate">
                      {rdo.fazenda_nome} · {rdo.itens.length} item(ns)
                    </span>
                    <span className="font-mono font-bold tabular-nums text-[#04331d] shrink-0">
                      {formatBRL(rdo.valor_total_rdo)}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Visão Detalhada do RDO (Direita) */}
          {selectedRdo && (
            <div className="xl:col-span-9 bg-white border border-[#e2e8e4] rounded-2xl shadow-[0_1px_2px_rgba(4,51,29,0.03)] overflow-hidden">
              {/* Cabeçalho do RDO */}
              <div className="p-5 sm:p-6 border-b border-[#e8eeea] space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <p className="text-xs font-medium text-[#08663a]">
                      {selectedRdo.empresa} · {selectedRdo.frente_nome} ·{' '}
                      <span className="font-mono tabular-nums">
                        {formatDateBR(selectedRdo.data_rdo)}
                      </span>
                    </p>
                    <h3 className="mt-1 font-display text-xl font-bold text-[#0f1f17]">
                      {selectedRdo.fazenda_nome} — {selectedRdo.encarregado_nome}
                    </h3>
                    <p className="mt-1 text-xs text-[#5d7066]">
                      Técnico Arauco:{' '}
                      <strong className="text-[#0f1f17]">{selectedRdo.tecnico_nome}</strong> · TST
                      CG: <strong className="text-[#0f1f17]">{selectedRdo.tst_nome}</strong>
                      {selectedRdo.conferido_por_nome && selectedRdo.conferido_em && (
                        <>
                          {' '}
                          · Conferido por{' '}
                          <strong className="text-[#0f1f17]">
                            {selectedRdo.conferido_por_nome}
                          </strong>{' '}
                          em{' '}
                          <span className="font-mono tabular-nums">
                            {new Date(selectedRdo.conferido_em).toLocaleString('pt-BR')}
                          </span>
                        </>
                      )}
                    </p>
                  </div>

                  <div className="text-right">
                    <p className="text-xs text-[#5d7066]">Total do RDO (Preço 1,50%)</p>
                    <p className="font-mono text-2xl font-bold tabular-nums text-[#04331d]">
                      {formatBRL(selectedRdo.valor_total_rdo)}
                    </p>
                  </div>
                </div>

                {/* Fluxo de Status + Ações ADM */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#eef2ef]">
                  <div className="flex items-center gap-1 p-1 rounded-xl bg-[#f1f5f2]">
                    {(['pendente', 'conferido', 'aprovado'] as ConferenceStatus[]).map((st) => {
                      const active = selectedRdo.status_conferencia === st;
                      return (
                        <button
                          key={st}
                          type="button"
                          onClick={() => handleChangeStatus(selectedRdo, st)}
                          className={`min-h-[36px] px-3.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                            active
                              ? 'bg-white text-[#06522e] shadow-xs'
                              : 'text-[#55695e] hover:text-[#0f1f17]'
                          }`}
                        >
                          {STATUS_STYLE[st].label}
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={openAddItemModal}
                      className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-[#08663a] px-3.5 text-xs font-semibold text-white hover:bg-[#06522e] transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <Plus className="h-4 w-4" />
                      <span>Adicionar Item</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExportSingleExcel(selectedRdo)}
                      className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-[#d4ded8] bg-white px-3 text-xs font-semibold text-[#182c21] hover:bg-[#f4f7f5] whitespace-nowrap cursor-pointer"
                    >
                      <FileSpreadsheet className="h-4 w-4 text-[#08663a]" />
                      <span>Excel</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExportSinglePdf(selectedRdo)}
                      className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-[#d4ded8] bg-white px-3 text-xs font-semibold text-[#182c21] hover:bg-[#f4f7f5] whitespace-nowrap cursor-pointer"
                    >
                      <FileText className="h-4 w-4 text-[#b91c1c]" />
                      <span>PDF</span>
                    </button>
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => setRdoToDelete(selectedRdo)}
                        className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-[#f5c2c2] bg-white px-3 text-xs font-semibold text-[#b91c1c] hover:bg-[#fef2f2] transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" />
                        <span>Excluir RDO</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Tabela de Itens do RDO */}
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#e8eeea] bg-[#f7faf8] text-xs font-semibold text-[#55695e]">
                      <th className="py-3 pl-5 pr-3">Atividade / SAP · Fórmula</th>
                      <th className="py-3 px-3">Talhão / Trecho / Equip.</th>
                      <th className="py-3 px-3 text-right whitespace-nowrap">Unit. 1,50%</th>
                      <th className="py-3 px-3 text-right whitespace-nowrap">Subtotal R$</th>
                      <th className="py-3 pl-2 pr-5 text-right whitespace-nowrap">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#eef2ef] text-sm">
                    {selectedRdo.itens.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-8 text-center text-xs text-[#5d7066]">
                          Nenhum item neste RDO.
                        </td>
                      </tr>
                    ) : (
                      selectedRdo.itens.map((item) => (
                        <tr key={item.id} className="hover:bg-[#f9fbfa] align-top transition-colors">
                          <td className="py-3.5 pl-5 pr-3">
                            <p className="font-semibold text-[#0f1f17] leading-snug">
                              {item.nome_amigavel}
                            </p>
                            <p className="mt-1 font-mono text-xs font-semibold tabular-nums text-[#08663a]">
                              {formatFormulaSummary(item, item.tipo_calculo, item.unidade)}
                              {item.dmt && (
                                <span className="ml-2 font-sans font-normal text-[#5d7066]">
                                  · DMT {item.dmt}
                                </span>
                              )}
                            </p>
                            <p className="mt-0.5 text-xs text-[#5d7066]">
                              <span className="font-mono">{item.codigo_sap}</span> ·{' '}
                              {item.nome_tecnico_sap}
                              {item.editado_por_adm && (
                                <span className="ml-1.5 text-[#1e5aa8] font-medium">
                                  · Editado ADM
                                </span>
                              )}
                            </p>
                            {item.observacao && (
                              <p className="mt-1 text-xs text-[#5d7066] italic">
                                {item.observacao}
                              </p>
                            )}
                          </td>
                          <td className="py-3.5 px-3 text-xs text-[#2c3f34]">
                            <div className="font-medium text-[#0f1f17]">
                              {item.talhao ? `Talhão ${item.talhao}` : '—'}
                              {item.trecho ? ` · ${item.trecho}` : ''}
                            </div>
                            <div className="mt-0.5 font-mono text-[#5d7066]">
                              {item.equipamentos || '—'}
                            </div>
                          </td>
                          <td className="py-3.5 px-3 text-right font-mono text-xs tabular-nums text-[#55695e] whitespace-nowrap">
                            {formatBRL(item.preco_1_50)}
                          </td>
                          <td className="py-3.5 px-3 text-right font-mono text-sm font-bold tabular-nums text-[#04331d] whitespace-nowrap">
                            {formatBRL(item.valor_total_1_50)}
                          </td>
                          <td className="py-3.5 pl-2 pr-5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => openEditModal(item)}
                                aria-label={`Editar item ${item.nome_amigavel}`}
                                className="flex h-8 w-8 items-center justify-center rounded-lg text-[#55695e] hover:bg-[#eef2ef] hover:text-[#0f1f17] cursor-pointer"
                              >
                                <Edit3 className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteItem(item.id)}
                                aria-label={`Excluir item ${item.nome_amigavel}`}
                                className="flex h-8 w-8 items-center justify-center rounded-lg text-[#b91c1c] hover:bg-[#fef2f2] cursor-pointer"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Modal de Confirmação de Exclusão de Apontamento (Exclusivo ADM) */}
      {rdoToDelete && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Confirmar exclusão do apontamento"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-[2px] p-4"
        >
          <div className="w-full max-w-md bg-white rounded-2xl border border-[#dfe5de] p-6 shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#fef2f2] text-[#b91c1c] shrink-0">
                <Trash2 className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="font-display text-lg font-bold text-[#131a16]">
                  Excluir apontamento (RDO)?
                </h3>
                <p className="mt-0.5 text-xs text-[#526058]">
                  {formatDateBR(rdoToDelete.data_rdo)} · {rdoToDelete.encarregado_nome}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRdoToDelete(null)}
                disabled={deletingRdo}
                aria-label="Fechar confirmação"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-[#526058] hover:bg-[#eef1ec] disabled:opacity-50 cursor-pointer shrink-0"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 rounded-xl bg-[#f7faf8] border border-[#e2e8e4] px-3.5 py-3 text-xs text-[#2c3f34] space-y-1">
              <p>
                <strong className="text-[#0f1f17]">Fazenda:</strong> {rdoToDelete.fazenda_nome} (
                {rdoToDelete.frente_nome})
              </p>
              <p>
                <strong className="text-[#0f1f17]">Itens lançados:</strong>{' '}
                {rdoToDelete.itens.length} item(ns)
              </p>
              <p>
                <strong className="text-[#0f1f17]">Valor total:</strong>{' '}
                <span className="font-mono font-bold text-[#04331d]">
                  {formatBRL(rdoToDelete.valor_total_rdo)}
                </span>
              </p>
            </div>

            <p className="mt-4 text-sm text-[#3c4a42] leading-relaxed">
              Esta ação remove permanentemente o RDO e todos os seus itens lançados. A exclusão
              ficará registrada na <strong>trilha de auditoria do ADM</strong>.
            </p>

            <div className="mt-6 grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setRdoToDelete(null)}
                disabled={deletingRdo}
                className="min-h-[44px] rounded-xl border border-[#cfd7cf] bg-white px-4 text-sm font-semibold text-[#131a16] hover:bg-[#f7f8f6] disabled:opacity-60 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDeleteRdo()}
                disabled={deletingRdo}
                className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#b91c1c] px-4 text-sm font-semibold text-white hover:bg-[#991b1b] disabled:opacity-60 cursor-pointer"
              >
                <Trash2 className="h-4 w-4" />
                <span>{deletingRdo ? 'Excluindo...' : 'Excluir RDO'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Edição / Adição de Item Exclusiva do ADM */}
      {editModal && activeEditActivity && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Editar lançamento do RDO"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-[2px] p-4"
        >
          <div className="w-full max-w-lg bg-white rounded-2xl border border-[#dfe5de] overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-[#e5eae4] flex items-center justify-between">
              <div>
                <h3 className="font-display text-base font-bold text-[#131a16]">
                  {editModal.mode === 'edit' ? 'Editar Item (ADM Auditado)' : 'Adicionar Item ao RDO'}
                </h3>
                <p className="text-xs text-[#526058]">
                  Recálculo automático com tarifa oficial Preço 1,50%
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditModal(null)}
                aria-label="Fechar edição"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-[#526058] hover:bg-[#eef1ec] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveItemEdit} className="p-5 space-y-4">
              <div>
                <label
                  htmlFor="adm-edit-act"
                  className="block text-xs font-semibold text-[#131a16] mb-1"
                >
                  Atividade (SAP · Tarifa 1,50%)
                </label>
                <select
                  id="adm-edit-act"
                  value={editModal.atividade_id}
                  onChange={(e) => setEditModal({ ...editModal, atividade_id: e.target.value })}
                  className="w-full min-h-[44px] rounded-xl border border-[#cfd7cf] px-3 text-sm text-[#131a16]"
                >
                  {activities.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.codigo_sap} — {a.nome_amigavel} ({a.unidade} · {formatBRL(a.preco_1_50)})
                    </option>
                  ))}
                </select>
              </div>

              {(activeEditActivity.tipo_calculo === 'volume' ||
                activeEditActivity.tipo_calculo === 'area') && (
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label
                      htmlFor="adm-edit-comp"
                      className="block text-xs font-semibold text-[#131a16] mb-1"
                    >
                      Comprimento
                    </label>
                    <input
                      id="adm-edit-comp"
                      type="number"
                      step="any"
                      value={editModal.comprimento}
                      onChange={(e) => setEditModal({ ...editModal, comprimento: e.target.value })}
                      className="w-full min-h-[44px] rounded-xl border border-[#cfd7cf] px-3 font-mono text-sm tabular-nums"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="adm-edit-larg"
                      className="block text-xs font-semibold text-[#131a16] mb-1"
                    >
                      Largura
                    </label>
                    <input
                      id="adm-edit-larg"
                      type="number"
                      step="any"
                      value={editModal.largura}
                      onChange={(e) => setEditModal({ ...editModal, largura: e.target.value })}
                      className="w-full min-h-[44px] rounded-xl border border-[#cfd7cf] px-3 font-mono text-sm tabular-nums"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="adm-edit-esp"
                      className="block text-xs font-semibold text-[#131a16] mb-1"
                    >
                      {activeEditActivity.tipo_calculo === 'volume' ? 'Espessura' : 'Fator'}
                    </label>
                    <input
                      id="adm-edit-esp"
                      type="number"
                      step="any"
                      value={editModal.espessura_fator}
                      onChange={(e) =>
                        setEditModal({ ...editModal, espessura_fator: e.target.value })
                      }
                      className="w-full min-h-[44px] rounded-xl border border-[#cfd7cf] px-3 font-mono text-sm tabular-nums"
                    />
                  </div>
                </div>
              )}

              {activeEditActivity.tipo_calculo === 'hourmeter' && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="adm-edit-hi"
                      className="block text-xs font-semibold text-[#131a16] mb-1"
                    >
                      Horímetro Inicial (HI)
                    </label>
                    <input
                      id="adm-edit-hi"
                      type="number"
                      step="0.01"
                      value={editModal.horimetro_inicial}
                      onChange={(e) =>
                        setEditModal({ ...editModal, horimetro_inicial: e.target.value })
                      }
                      className="w-full min-h-[44px] rounded-xl border border-[#cfd7cf] px-3 font-mono text-sm tabular-nums"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="adm-edit-hf"
                      className="block text-xs font-semibold text-[#131a16] mb-1"
                    >
                      Horímetro Final (HF)
                    </label>
                    <input
                      id="adm-edit-hf"
                      type="number"
                      step="0.01"
                      value={editModal.horimetro_final}
                      onChange={(e) =>
                        setEditModal({ ...editModal, horimetro_final: e.target.value })
                      }
                      className="w-full min-h-[44px] rounded-xl border border-[#cfd7cf] px-3 font-mono text-sm tabular-nums"
                    />
                  </div>
                </div>
              )}

              {(activeEditActivity.tipo_calculo === 'direct' ||
                activeEditActivity.tipo_calculo === 'unit_batch') && (
                <div>
                  <label
                    htmlFor="adm-edit-qty"
                    className="block text-xs font-semibold text-[#131a16] mb-1"
                  >
                    Quantidade ({activeEditActivity.unidade})
                  </label>
                  <input
                    id="adm-edit-qty"
                    type="number"
                    step="any"
                    value={editModal.quantidade_direta}
                    onChange={(e) =>
                      setEditModal({ ...editModal, quantidade_direta: e.target.value })
                    }
                    className="w-full min-h-[44px] rounded-xl border border-[#cfd7cf] px-3 font-mono text-sm tabular-nums"
                  />
                </div>
              )}

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label
                    htmlFor="adm-edit-talhao"
                    className="block text-xs font-semibold text-[#131a16] mb-1"
                  >
                    Talhão
                  </label>
                  <input
                    id="adm-edit-talhao"
                    type="text"
                    value={editModal.talhao}
                    onChange={(e) => setEditModal({ ...editModal, talhao: e.target.value })}
                    className="w-full min-h-[44px] rounded-xl border border-[#cfd7cf] px-3 text-sm"
                  />
                </div>
                <div>
                  <label
                    htmlFor="adm-edit-trecho"
                    className="block text-xs font-semibold text-[#131a16] mb-1"
                  >
                    Trecho
                  </label>
                  <input
                    id="adm-edit-trecho"
                    type="text"
                    value={editModal.trecho}
                    onChange={(e) => setEditModal({ ...editModal, trecho: e.target.value })}
                    className="w-full min-h-[44px] rounded-xl border border-[#cfd7cf] px-3 text-sm"
                  />
                </div>
                <div>
                  <label
                    htmlFor="adm-edit-equip"
                    className="block text-xs font-semibold text-[#131a16] mb-1"
                  >
                    Equipamentos
                  </label>
                  <input
                    id="adm-edit-equip"
                    type="text"
                    value={editModal.equipamentos}
                    onChange={(e) => setEditModal({ ...editModal, equipamentos: e.target.value })}
                    className="w-full min-h-[44px] rounded-xl border border-[#cfd7cf] px-3 text-sm"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="adm-edit-obs"
                  className="block text-xs font-semibold text-[#131a16] mb-1"
                >
                  Observação
                </label>
                <input
                  id="adm-edit-obs"
                  type="text"
                  value={editModal.observacao}
                  onChange={(e) => setEditModal({ ...editModal, observacao: e.target.value })}
                  className="w-full min-h-[44px] rounded-xl border border-[#cfd7cf] px-3 text-sm"
                />
              </div>

              {editError && (
                <div
                  role="alert"
                  className="flex items-center gap-2 rounded-xl bg-[#fef2f2] border border-[#f5c2c2] px-3.5 py-2.5 text-xs text-[#991b1b]"
                >
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{editError}</span>
                </div>
              )}

              <div className="pt-2 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setEditModal(null)}
                  className="min-h-[44px] rounded-xl border border-[#cfd7cf] px-4 text-sm font-semibold text-[#131a16] hover:bg-[#f7f8f6] cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-[#08663a] px-5 text-sm font-semibold text-white hover:bg-[#06522e] cursor-pointer"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  <span>Salvar e Auditar</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

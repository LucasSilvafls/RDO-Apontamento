'use client';

import { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Lock,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  ELEVACAO_LEITO_OPTIONS,
  calculateArea,
  calculateDirect,
  calculateHourmeter,
  calculateUnitBatch,
  calculateVolume,
  extractElevacaoLeitoKey,
  formatNumberBR,
  isElevacaoEstradaPackGroup,
  resolveAllowedEquipmentsForActivity,
  resolveDmtActivity,
  resolveElevacaoEstradaActivity,
  type ElevacaoLeitoOption,
} from '@/lib/calculations';
import type { AuxiliaryRecord, DraftCartItem, FieldActivity } from '@/lib/types';

interface ActivityFormModalProps {
  activities: FieldActivity[]; // Estritamente FieldActivity (sem preco_1_50)
  equipamentos: AuxiliaryRecord[];
  editingItem?: DraftCartItem | null;
  onClose: () => void;
  onAddItems: (items: DraftCartItem[]) => void;
  onUpdateItem?: (item: DraftCartItem) => void;
}

interface BatchLine {
  id: string;
  quantidade: string;
  talhao: string;
  trecho: string;
}

const CALC_LABEL: Record<string, string> = {
  volume: 'Volume (C × L × E)',
  area: 'Área (C × L × Fator)',
  hourmeter: 'Horímetro (HF − HI)',
  unit_batch: 'Unidades em Lote',
  direct: 'Quantidade Direta',
};

function makeLocalId(): string {
  return `item-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function ActivityFormModal({
  activities,
  equipamentos,
  editingItem = null,
  onClose,
  onAddItems,
  onUpdateItem,
}: ActivityFormModalProps) {
  const isEditing = Boolean(editingItem);
  const initialActivity = editingItem
    ? activities.find((a) => a.id === editingItem.atividade_id) ?? null
    : null;

  const [search, setSearch] = useState('');
  const [selectedActivity, setSelectedActivity] = useState<FieldActivity | null>(initialActivity);

  // Campos dinâmicos
  const [comprimento, setComprimento] = useState(
    editingItem?.comprimento != null ? String(editingItem.comprimento) : ''
  );
  const [largura, setLargura] = useState(
    editingItem?.largura != null ? String(editingItem.largura) : ''
  );
  const [espessura, setEspessura] = useState(
    initialActivity?.tipo_calculo === 'volume' && editingItem?.espessura_fator != null
      ? String(editingItem.espessura_fator)
      : ''
  );
  const [fator, setFator] = useState(
    initialActivity?.tipo_calculo === 'area' && editingItem?.espessura_fator != null
      ? String(editingItem.espessura_fator)
      : '1'
  );
  const [horimetroInicial, setHorimetroInicial] = useState(
    editingItem?.horimetro_inicial != null ? String(editingItem.horimetro_inicial) : ''
  );
  const [horimetroFinal, setHorimetroFinal] = useState(
    editingItem?.horimetro_final != null ? String(editingItem.horimetro_final) : ''
  );
  const [quantidadeDireta, setQuantidadeDireta] = useState(
    initialActivity?.tipo_calculo === 'direct' && editingItem
      ? String(editingItem.quantidade_calculada)
      : ''
  );
  const [elevacaoLeito, setElevacaoLeito] = useState<ElevacaoLeitoOption['key']>(
    extractElevacaoLeitoKey(initialActivity?.grupo_dmt) ?? '10cm'
  );
  const [dmtFaixa, setDmtFaixa] = useState(
    editingItem?.dmt || initialActivity?.dmt_faixa || ''
  );
  const [equipamentoTexto, setEquipamentoTexto] = useState(editingItem?.equipamentos ?? '');
  const [equipSearch, setEquipSearch] = useState('');
  const [talhao, setTalhao] = useState(editingItem?.talhao ?? '');
  const [trecho, setTrecho] = useState(editingItem?.trecho ?? '');
  const [observacao, setObservacao] = useState(editingItem?.observacao ?? '');
  const [batchLines, setBatchLines] = useState<BatchLine[]>(
    initialActivity?.tipo_calculo === 'unit_batch' && editingItem
      ? [
          {
            id: 'row-1',
            quantidade: String(editingItem.quantidade_calculada),
            talhao: editingItem.talhao ?? '',
            trecho: editingItem.trecho ?? '',
          },
        ]
      : [{ id: 'row-1', quantidade: '1', talhao: '', trecho: '' }]
  );
  const [formError, setFormError] = useState<string | null>(null);

  const catalogActivities = useMemo(() => {
    const result: FieldActivity[] = [];
    let addedElevacaoPack = false;
    for (const act of activities) {
      if (isElevacaoEstradaPackGroup(act.grupo_dmt)) {
        if (!addedElevacaoPack) {
          addedElevacaoPack = true;
          result.push(act);
        }
        continue;
      }
      result.push(act);
    }
    return result;
  }, [activities]);

  const filteredActivities = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return catalogActivities;
    return catalogActivities.filter((a) => {
      if (isElevacaoEstradaPackGroup(a.grupo_dmt)) {
        return (
          'elevação de estrada'.includes(q) ||
          'elevacao de estrada'.includes(q) ||
          'pack'.includes(q) ||
          'preparo de leito'.includes(q) ||
          'dmt'.includes(q) ||
          a.unidade.toLowerCase().includes(q) ||
          a.codigo_sap.toLowerCase().includes(q)
        );
      }
      return (
        a.nome_amigavel.toLowerCase().includes(q) ||
        a.unidade.toLowerCase().includes(q) ||
        a.codigo_sap.toLowerCase().includes(q)
      );
    });
  }, [catalogActivities, search]);

  const isElevacaoPack = isElevacaoEstradaPackGroup(selectedActivity?.grupo_dmt);

  const activeDmtGroup = isElevacaoPack
    ? `elevacao_estrada_${elevacaoLeito}`
    : selectedActivity?.grupo_dmt ?? null;

  const dmtOptions = useMemo(() => {
    if (!activeDmtGroup) return [];
    const seen = new Set<string>();
    const options: string[] = [];
    for (const a of activities) {
      if (a.grupo_dmt === activeDmtGroup && a.dmt_faixa && !seen.has(a.dmt_faixa)) {
        seen.add(a.dmt_faixa);
        options.push(a.dmt_faixa);
      }
    }
    return options;
  }, [activities, activeDmtGroup]);

  // Atividade efetiva (considera troca automática de código SAP pela faixa DMT e espessura do pack)
  const effectiveActivity = useMemo(() => {
    if (!selectedActivity) return null;
    if (isElevacaoPack) {
      const targetFaixa = dmtFaixa || dmtOptions[0] || selectedActivity.dmt_faixa || '';
      return (
        resolveElevacaoEstradaActivity(activities, elevacaoLeito, targetFaixa) ||
        selectedActivity
      );
    }
    if (selectedActivity.grupo_dmt && dmtFaixa) {
      return resolveDmtActivity(activities, selectedActivity.grupo_dmt, dmtFaixa) || selectedActivity;
    }
    return selectedActivity;
  }, [activities, selectedActivity, isElevacaoPack, elevacaoLeito, dmtFaixa, dmtOptions]);

  // Equipamentos permitidos para a atividade selecionada (híbrido: vínculo manual ADM > detecção automática > todos)
  const resolvedEquipments = useMemo(() => {
    if (!effectiveActivity) {
      return { mode: 'all' as const, equipamentos: equipamentos.filter((eq) => eq.ativo) };
    }
    return resolveAllowedEquipmentsForActivity(effectiveActivity, equipamentos);
  }, [effectiveActivity, equipamentos]);

  const isEquipmentRestricted = resolvedEquipments.mode !== 'all';

  const visibleEquipments = useMemo(() => {
    const q = equipSearch.trim().toLowerCase();
    if (!q) return resolvedEquipments.equipamentos;
    return resolvedEquipments.equipamentos.filter(
      (eq) =>
        eq.nome.toLowerCase().includes(q) ||
        (eq.codigo ?? '').toLowerCase().includes(q)
    );
  }, [resolvedEquipments.equipamentos, equipSearch]);

  function handleSelectActivity(act: FieldActivity) {
    setSelectedActivity(act);
    setFormError(null);
    setComprimento('');
    setLargura('');
    // Pré-sugere espessura quando presente no nome (ex: 10cm, 15cm, 20cm, 25cm)
    const packLeito = extractElevacaoLeitoKey(act.grupo_dmt);
    if (packLeito) {
      setElevacaoLeito(packLeito);
      const leitoOpt = ELEVACAO_LEITO_OPTIONS.find((opt) => opt.key === packLeito);
      setEspessura(leitoOpt?.espessuraMeters ?? '0.1');
    } else {
      const cmMatch = act.nome_amigavel.match(/(\d+)\s*cm/i);
      setEspessura(cmMatch ? String(Number(cmMatch[1]) / 100) : '');
    }
    setFator('1');
    setHorimetroInicial('');
    setHorimetroFinal('');
    setQuantidadeDireta('');
    setDmtFaixa(act.dmt_faixa || '');
    setEquipSearch('');

    // Se a atividade restringe equipamentos e há exatamente 1 compatível, já pré-seleciona
    const resolved = resolveAllowedEquipmentsForActivity(act, equipamentos);
    if (resolved.mode !== 'all') {
      if (resolved.equipamentos.length === 1) {
        const onlyEq = resolved.equipamentos[0];
        setEquipamentoTexto(onlyEq.codigo || onlyEq.nome);
      } else if (isEditing) {
        const allowedCodes = new Set(resolved.equipamentos.map((eq) => eq.codigo || eq.nome));
        const kept = equipamentoTexto
          .split('/')
          .map((s) => s.trim())
          .filter((part) => part && allowedCodes.has(part));
        setEquipamentoTexto(kept.join(' / '));
      } else {
        setEquipamentoTexto('');
      }
    } else if (!isEditing) {
      setEquipamentoTexto('');
    }

    const preservedTalhao = isEditing ? talhao || batchLines[0]?.talhao || '' : '';
    const preservedTrecho = isEditing ? trecho || batchLines[0]?.trecho || '' : '';
    setTalhao(preservedTalhao);
    setTrecho(preservedTrecho);
    if (!isEditing) {
      setObservacao('');
    }
    setBatchLines([
      {
        id: 'row-1',
        quantidade: '1',
        talhao: preservedTalhao,
        trecho: preservedTrecho,
      },
    ]);
  }

  // Cálculo em tempo real (campo total sempre bloqueado / readOnly)
  const liveCalc = useMemo(() => {
    if (!effectiveActivity) return { ok: false, value: 0, error: undefined };
    const type = effectiveActivity.tipo_calculo;

    if (type === 'volume') {
      return calculateVolume(Number(comprimento), Number(largura), Number(espessura));
    }
    if (type === 'area') {
      return calculateArea(Number(comprimento), Number(largura), Number(fator || 1));
    }
    if (type === 'hourmeter') {
      return calculateHourmeter(Number(horimetroInicial), Number(horimetroFinal));
    }
    if (type === 'unit_batch') {
      return calculateUnitBatch(
        batchLines.map((l) => ({
          quantidade: Number(l.quantidade),
          talhao: l.talhao,
          trecho: l.trecho,
        }))
      );
    }
    return calculateDirect(Number(quantidadeDireta));
  }, [
    effectiveActivity,
    comprimento,
    largura,
    espessura,
    fator,
    horimetroInicial,
    horimetroFinal,
    quantidadeDireta,
    batchLines,
  ]);

  function toggleEquipmentTag(code: string) {
    const parts = equipamentoTexto
      .split('/')
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.includes(code)) {
      setEquipamentoTexto(parts.filter((p) => p !== code).join(' / '));
    } else {
      setEquipamentoTexto([...parts, code].join(' / '));
    }
  }

  function addBatchLine() {
    setBatchLines((prev) => [
      ...prev,
      { id: `row-${Date.now()}-${prev.length}`, quantidade: '1', talhao: '', trecho: '' },
    ]);
  }

  function updateBatchLine(id: string, field: keyof BatchLine, value: string) {
    setBatchLines((prev) =>
      prev.map((row) => (row.id === id ? { ...row, [field]: value } : row))
    );
  }

  function removeBatchLine(id: string) {
    if (batchLines.length <= 1) return;
    setBatchLines((prev) => prev.filter((row) => row.id !== id));
  }

  function handleConfirmAdd(e: React.FormEvent) {
    e.preventDefault();
    if (!effectiveActivity) return;
    setFormError(null);

    if (!liveCalc.ok) {
      setFormError(liveCalc.error || 'Verifique os campos numéricos antes de continuar.');
      return;
    }

    if (effectiveActivity.tipo_calculo === 'hourmeter' && !equipamentoTexto.trim()) {
      setFormError('Informe ou selecione o equipamento para lançamento de horímetro.');
      return;
    }

    if (
      isEquipmentRestricted &&
      resolvedEquipments.equipamentos.length > 0 &&
      !equipamentoTexto.trim()
    ) {
      setFormError('Selecione o equipamento vinculado a esta atividade.');
      return;
    }

    if (effectiveActivity.tipo_calculo === 'unit_batch') {
      if (isEditing && editingItem && onUpdateItem) {
        const line = batchLines[0];
        onUpdateItem({
          local_id: editingItem.local_id,
          atividade_id: effectiveActivity.id,
          equipamentos: equipamentoTexto.trim(),
          talhao: line.talhao.trim(),
          trecho: line.trecho.trim(),
          dmt: null,
          comprimento: null,
          largura: null,
          espessura_fator: null,
          horimetro_inicial: null,
          horimetro_final: null,
          quantidade_calculada: Number(line.quantidade),
          observacao: observacao.trim(),
        });
        return;
      }

      const items: DraftCartItem[] = batchLines.map((line) => ({
        local_id: makeLocalId(),
        atividade_id: effectiveActivity.id,
        equipamentos: equipamentoTexto.trim(),
        talhao: line.talhao.trim(),
        trecho: line.trecho.trim(),
        dmt: null,
        comprimento: null,
        largura: null,
        espessura_fator: null,
        horimetro_inicial: null,
        horimetro_final: null,
        quantidade_calculada: Number(line.quantidade),
        observacao: observacao.trim(),
      }));
      onAddItems(items);
      return;
    }

    const item: DraftCartItem = {
      local_id: editingItem?.local_id ?? makeLocalId(),
      atividade_id: effectiveActivity.id,
      equipamentos: equipamentoTexto.trim(),
      talhao: talhao.trim(),
      trecho: trecho.trim(),
      dmt: effectiveActivity.grupo_dmt ? dmtFaixa || effectiveActivity.dmt_faixa || null : null,
      comprimento:
        effectiveActivity.tipo_calculo === 'volume' || effectiveActivity.tipo_calculo === 'area'
          ? Number(comprimento)
          : null,
      largura:
        effectiveActivity.tipo_calculo === 'volume' || effectiveActivity.tipo_calculo === 'area'
          ? Number(largura)
          : null,
      espessura_fator:
        effectiveActivity.tipo_calculo === 'volume'
          ? Number(espessura)
          : effectiveActivity.tipo_calculo === 'area'
            ? Number(fator || 1)
            : null,
      horimetro_inicial:
        effectiveActivity.tipo_calculo === 'hourmeter' ? Number(horimetroInicial) : null,
      horimetro_final:
        effectiveActivity.tipo_calculo === 'hourmeter' ? Number(horimetroFinal) : null,
      quantidade_calculada: liveCalc.value,
      observacao: observacao.trim(),
    };

    if (isEditing && onUpdateItem) {
      onUpdateItem(item);
      return;
    }

    onAddItems([item]);
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isEditing ? 'Editar atividade do RDO' : 'Lançar atividade no RDO'}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-[2px] p-0 sm:p-4"
    >
      <motion.div
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 16 }}
        transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
        className="w-full sm:max-w-xl max-h-[92vh] bg-white rounded-t-3xl sm:rounded-2xl border border-[#dfe5de] flex flex-col overflow-hidden shadow-2xl"
      >
        {/* Cabeçalho do Modal */}
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-[#e5eae4] shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            {selectedActivity && (
              <button
                type="button"
                onClick={() => {
                  setSelectedActivity(null);
                  setFormError(null);
                }}
                aria-label="Voltar para lista de atividades"
                className="flex h-10 w-10 items-center justify-center rounded-xl text-[#131a16] hover:bg-[#eef1ec] shrink-0 cursor-pointer"
              >
                <ArrowLeft className="h-5 w-5" />
              </button>
            )}
            <div className="min-w-0">
              <h2 className="font-display text-lg font-bold text-[#131a16] truncate">
                {selectedActivity ? effectiveActivity?.nome_amigavel : 'Selecionar Atividade'}
              </h2>
              <p className="text-xs text-[#526058]">
                {selectedActivity && effectiveActivity
                  ? `${isEditing ? 'Editando lançamento · ' : ''}${CALC_LABEL[effectiveActivity.tipo_calculo]} · Medida em ${effectiveActivity.unidade}`
                  : isEditing
                    ? 'Escolha o novo serviço para substituir este lançamento'
                    : 'Escolha o serviço executado hoje na frente'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela de atividade"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-[#526058] hover:bg-[#eef1ec] hover:text-[#131a16] shrink-0 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Passo 1: Lista Pesquisável de Atividades */}
        {!selectedActivity && (
          <div className="flex flex-col flex-1 min-h-0">
            <div className="p-4 border-b border-[#eef1ec] shrink-0">
              <div className="relative">
                <Search className="h-5 w-5 text-[#526058] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar por nome do serviço (ex.: Leito, Saída d'Água, Motoniveladora)..."
                  aria-label="Buscar atividade"
                  className="w-full min-h-[48px] rounded-xl border border-[#cfd7cf] bg-[#f7f8f6] pl-11 pr-4 text-sm text-[#131a16] placeholder:text-[#6f7d75] focus:bg-white focus:border-[#1b5e3f] focus:outline-none"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-[#eef1ec]">
              {filteredActivities.length === 0 ? (
                <div className="p-8 text-center text-sm text-[#526058]">
                  Nenhuma atividade encontrada para &ldquo;{search}&rdquo;.
                </div>
              ) : (
                filteredActivities.map((act) => {
                  const isPack = isElevacaoEstradaPackGroup(act.grupo_dmt);
                  return (
                    <button
                      key={act.id}
                      type="button"
                      onClick={() => handleSelectActivity(act)}
                      className="w-full min-h-[60px] flex items-center justify-between gap-4 px-5 py-3.5 text-left hover:bg-[#f2f6f3] active:bg-[#e6efe9] transition-colors cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="text-[15px] font-semibold text-[#131a16] leading-snug">
                            {isPack ? 'Elevação de Estrada' : act.nome_amigavel}
                          </p>
                          {isPack && (
                            <span className="rounded-md bg-[#edf5f0] border border-[#b9d9c5] px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#06522e]">
                              Pack DMT
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-xs text-[#526058]">
                          {isPack
                            ? 'Preparo de Leito + Escavação/Carreg. + Transporte DMT · Volume (C × L × E)'
                            : CALC_LABEL[act.tipo_calculo]}
                        </p>
                      </div>
                      <span className="font-mono text-sm font-semibold text-[#1b5e3f] tabular-nums shrink-0">
                        {act.unidade}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* Passo 2: Formulário Adaptativo por tipo_calculo */}
        {selectedActivity && effectiveActivity && (
          <form onSubmit={handleConfirmAdd} className="flex flex-col flex-1 min-h-0">
            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {/* Espessura do Preparo de Leito (quando Pack Elevação de Estrada) */}
              {isElevacaoPack && (
                <div>
                  <label className="block text-sm font-semibold text-[#131a16] mb-1">
                    Preparo de Leito com Solo (Espessura)
                  </label>
                  <p className="text-xs text-[#526058] mb-2">
                    Pack completo: Preparo de Leito + Escavação e Carregamento + Transporte de Solos
                  </p>
                  <div className="grid grid-cols-4 gap-2">
                    {ELEVACAO_LEITO_OPTIONS.map((opt) => {
                      const active = elevacaoLeito === opt.key;
                      return (
                        <button
                          key={opt.key}
                          type="button"
                          onClick={() => {
                            setElevacaoLeito(opt.key);
                            setEspessura(opt.espessuraMeters);
                          }}
                          className={`min-h-[46px] rounded-xl border px-2 text-sm font-semibold transition-colors cursor-pointer ${
                            active
                              ? 'border-[#1b5e3f] bg-[#1b5e3f] text-white'
                              : 'border-[#cfd7cf] bg-white text-[#131a16] hover:bg-[#f7f8f6]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Faixa DMT automática (quando aplicável para transporte de solos ou pack elevação) */}
              {effectiveActivity.grupo_dmt && dmtOptions.length > 0 && (
                <div>
                  <label className="block text-sm font-semibold text-[#131a16] mb-2">
                    Faixa de DMT (Distância Média de Transporte)
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-48 overflow-y-auto pr-1">
                    {dmtOptions.map((faixa) => {
                      const active = dmtFaixa === faixa;
                      return (
                        <button
                          key={faixa}
                          type="button"
                          onClick={() => setDmtFaixa(faixa)}
                          className={`min-h-[44px] rounded-xl border px-2.5 text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                            active
                              ? 'border-[#1b5e3f] bg-[#1b5e3f] text-white'
                              : 'border-[#cfd7cf] bg-white text-[#131a16] hover:bg-[#f7f8f6]'
                          }`}
                        >
                          {faixa}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Campos específicos: VOLUME (M³) */}
              {effectiveActivity.tipo_calculo === 'volume' && (
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label
                      htmlFor="inp-comp"
                      className="block text-xs font-semibold text-[#131a16] mb-1.5"
                    >
                      Comprimento (m)
                    </label>
                    <input
                      id="inp-comp"
                      type="number"
                      step="any"
                      min="0"
                      inputMode="decimal"
                      value={comprimento}
                      onChange={(e) => setComprimento(e.target.value)}
                      placeholder="Ex: 840"
                      className="w-full min-h-[48px] rounded-xl border border-[#cfd7cf] px-3 font-mono text-base tabular-nums text-[#131a16] focus:border-[#1b5e3f] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="inp-larg"
                      className="block text-xs font-semibold text-[#131a16] mb-1.5"
                    >
                      Largura (m)
                    </label>
                    <input
                      id="inp-larg"
                      type="number"
                      step="any"
                      min="0"
                      inputMode="decimal"
                      value={largura}
                      onChange={(e) => setLargura(e.target.value)}
                      placeholder="Ex: 4"
                      className="w-full min-h-[48px] rounded-xl border border-[#cfd7cf] px-3 font-mono text-base tabular-nums text-[#131a16] focus:border-[#1b5e3f] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="inp-esp"
                      className="block text-xs font-semibold text-[#131a16] mb-1.5"
                    >
                      Espessura (m)
                    </label>
                    <input
                      id="inp-esp"
                      type="number"
                      step="any"
                      min="0"
                      inputMode="decimal"
                      value={espessura}
                      onChange={(e) => setEspessura(e.target.value)}
                      placeholder="Ex: 0.20"
                      className="w-full min-h-[48px] rounded-xl border border-[#cfd7cf] px-3 font-mono text-base tabular-nums text-[#131a16] focus:border-[#1b5e3f] focus:outline-none"
                    />
                  </div>
                </div>
              )}

              {/* Campos específicos: ÁREA (M²) */}
              {effectiveActivity.tipo_calculo === 'area' && (
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label
                      htmlFor="inp-area-comp"
                      className="block text-xs font-semibold text-[#131a16] mb-1.5"
                    >
                      Compr. / Qtd
                    </label>
                    <input
                      id="inp-area-comp"
                      type="number"
                      step="any"
                      min="0"
                      inputMode="decimal"
                      value={comprimento}
                      onChange={(e) => setComprimento(e.target.value)}
                      placeholder="Ex: 1200"
                      className="w-full min-h-[48px] rounded-xl border border-[#cfd7cf] px-3 font-mono text-base tabular-nums text-[#131a16] focus:border-[#1b5e3f] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="inp-area-larg"
                      className="block text-xs font-semibold text-[#131a16] mb-1.5"
                    >
                      Largura (m)
                    </label>
                    <input
                      id="inp-area-larg"
                      type="number"
                      step="any"
                      min="0"
                      inputMode="decimal"
                      value={largura}
                      onChange={(e) => setLargura(e.target.value)}
                      placeholder="Ex: 6"
                      className="w-full min-h-[48px] rounded-xl border border-[#cfd7cf] px-3 font-mono text-base tabular-nums text-[#131a16] focus:border-[#1b5e3f] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="inp-area-fator"
                      className="block text-xs font-semibold text-[#131a16] mb-1.5"
                    >
                      Fator / Altura
                    </label>
                    <input
                      id="inp-area-fator"
                      type="number"
                      step="any"
                      min="0"
                      inputMode="decimal"
                      value={fator}
                      onChange={(e) => setFator(e.target.value)}
                      placeholder="1"
                      className="w-full min-h-[48px] rounded-xl border border-[#cfd7cf] px-3 font-mono text-base tabular-nums text-[#131a16] focus:border-[#1b5e3f] focus:outline-none"
                    />
                  </div>
                </div>
              )}

              {/* Campos específicos: HORÍMETRO (HT / HD) */}
              {effectiveActivity.tipo_calculo === 'hourmeter' && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="inp-hi"
                      className="block text-xs font-semibold text-[#131a16] mb-1.5"
                    >
                      Horímetro Inicial (HI)
                    </label>
                    <input
                      id="inp-hi"
                      type="number"
                      step="0.01"
                      min="0"
                      inputMode="decimal"
                      value={horimetroInicial}
                      onChange={(e) => setHorimetroInicial(e.target.value)}
                      placeholder="Ex: 5178.1"
                      className="w-full min-h-[48px] rounded-xl border border-[#cfd7cf] px-3.5 font-mono text-base tabular-nums text-[#131a16] focus:border-[#1b5e3f] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="inp-hf"
                      className="block text-xs font-semibold text-[#131a16] mb-1.5"
                    >
                      Horímetro Final (HF)
                    </label>
                    <input
                      id="inp-hf"
                      type="number"
                      step="0.01"
                      min="0"
                      inputMode="decimal"
                      value={horimetroFinal}
                      onChange={(e) => setHorimetroFinal(e.target.value)}
                      placeholder="Ex: 5182.4"
                      className="w-full min-h-[48px] rounded-xl border border-[#cfd7cf] px-3.5 font-mono text-base tabular-nums text-[#131a16] focus:border-[#1b5e3f] focus:outline-none"
                    />
                  </div>
                </div>
              )}

              {/* Campos específicos: DIRETO (KM / DIÁRIA) */}
              {effectiveActivity.tipo_calculo === 'direct' && (
                <div>
                  <label
                    htmlFor="inp-direct-qty"
                    className="block text-xs font-semibold text-[#131a16] mb-1.5"
                  >
                    Quantidade ({effectiveActivity.unidade})
                  </label>
                  <input
                    id="inp-direct-qty"
                    type="number"
                    step="any"
                    min="0"
                    inputMode="decimal"
                    value={quantidadeDireta}
                    onChange={(e) => setQuantidadeDireta(e.target.value)}
                    placeholder={`Informe o total em ${effectiveActivity.unidade}`}
                    className="w-full min-h-[48px] rounded-xl border border-[#cfd7cf] px-3.5 font-mono text-base tabular-nums text-[#131a16] focus:border-[#1b5e3f] focus:outline-none"
                  />
                </div>
              )}

              {/* Campo Total Calculado AUTOMATICAMENTE (SEMPRE READ-ONLY / BLOQUEADO) */}
              <div className="rounded-xl border border-[#b9d9c5] bg-[#edf5f0] px-4 py-3.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#06522e]">
                  <Lock className="h-4 w-4 shrink-0" />
                  <span>Total calculado (automático)</span>
                </div>
                <input
                  type="text"
                  readOnly
                  aria-label="Total calculado automaticamente"
                  value={
                    liveCalc.ok
                      ? `${formatNumberBR(liveCalc.value, 3)} ${effectiveActivity.unidade}`
                      : `0 ${effectiveActivity.unidade}`
                  }
                  className="w-36 bg-transparent text-right font-mono text-lg font-bold tabular-nums text-[#04331d] focus:outline-none cursor-not-allowed"
                />
              </div>

              {/* Equipamentos (filtrado automaticamente quando vinculado ou livre nas demais atividades) */}
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label
                    htmlFor="inp-equip"
                    className="block text-xs font-semibold text-[#0f1f17]"
                  >
                    Equipamentos{' '}
                    {effectiveActivity.tipo_calculo === 'hourmeter' ||
                    (isEquipmentRestricted && resolvedEquipments.equipamentos.length > 0)
                      ? '(obrigatório)'
                      : '(opcional)'}
                  </label>
                  {isEquipmentRestricted && resolvedEquipments.equipamentos.length > 0 && (
                    <span className="text-[11px] font-medium text-[#08663a]">
                      Filtrado para esta atividade
                    </span>
                  )}
                </div>

                {isEquipmentRestricted ? (
                  <div className="space-y-2">
                    {resolvedEquipments.equipamentos.length === 0 ? (
                      <div className="rounded-xl border border-[#f2d399] bg-[#fffbeb] px-3.5 py-3 text-xs text-[#92400e]">
                        Nenhum equipamento compatível cadastrado para esta atividade
                        {resolvedEquipments.matchedCategoryLabel
                          ? ` (${resolvedEquipments.matchedCategoryLabel})`
                          : ''}
                        . Solicite ao ADM o cadastro ou vínculo em Cadastros.
                      </div>
                    ) : (
                      <>
                        {resolvedEquipments.equipamentos.length > 1 && (
                          <div className="relative">
                            <Search className="h-4 w-4 text-[#526058] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                            <input
                              id="inp-equip"
                              type="search"
                              value={equipSearch}
                              onChange={(e) => setEquipSearch(e.target.value)}
                              placeholder="Pesquisar equipamento vinculado..."
                              className="w-full min-h-[44px] rounded-xl border border-[#d6e0da] bg-[#f7f8f6] pl-9 pr-3 text-sm text-[#0f1f17] focus:bg-white focus:border-[#08663a] focus:outline-none"
                            />
                          </div>
                        )}
                        <div className="flex flex-wrap gap-1.5">
                          {visibleEquipments.length === 0 ? (
                            <p className="text-xs text-[#526058] py-1">
                              Nenhum equipamento vinculado encontrado para &ldquo;{equipSearch}&rdquo;.
                            </p>
                          ) : (
                            visibleEquipments.map((eq) => {
                              const code = eq.codigo || eq.nome;
                              const selectedParts = equipamentoTexto
                                .split('/')
                                .map((s) => s.trim())
                                .filter(Boolean);
                              const active = selectedParts.includes(code);
                              const cleanName = eq.codigo
                                ? eq.nome
                                    .replace(`${eq.codigo} — `, '')
                                    .replace(`${eq.codigo} - `, '')
                                : '';
                              return (
                                <button
                                  key={eq.id}
                                  type="button"
                                  onClick={() => toggleEquipmentTag(code)}
                                  className={`min-h-[42px] rounded-xl border px-3 py-1.5 text-left text-xs transition-colors cursor-pointer flex items-center gap-2 ${
                                    active
                                      ? 'border-[#08663a] bg-[#08663a] text-white font-semibold'
                                      : 'border-[#d6e0da] bg-[#f4f7f5] text-[#2c3f34] hover:border-[#08663a]'
                                  }`}
                                >
                                  {active && <Check className="h-3.5 w-3.5 shrink-0" />}
                                  <span className="font-mono font-semibold">{code}</span>
                                  {cleanName && cleanName !== code && (
                                    <span
                                      className={
                                        active ? 'text-white/85 font-normal' : 'text-[#526058]'
                                      }
                                    >
                                      — {cleanName}
                                    </span>
                                  )}
                                </button>
                              );
                            })
                          )}
                        </div>
                      </>
                    )}
                  </div>
                ) : (
                  <>
                    <input
                      id="inp-equip"
                      type="text"
                      value={equipamentoTexto}
                      onChange={(e) => setEquipamentoTexto(e.target.value)}
                      placeholder="Ex.: MN-13 ou PC-13 / RE-04"
                      className="w-full min-h-[48px] rounded-xl border border-[#d6e0da] px-3.5 text-sm text-[#0f1f17] focus:border-[#08663a] focus:outline-none"
                    />
                    {resolvedEquipments.equipamentos.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {resolvedEquipments.equipamentos.map((eq) => {
                          const code = eq.codigo || eq.nome;
                          const selectedParts = equipamentoTexto
                            .split('/')
                            .map((s) => s.trim())
                            .filter(Boolean);
                          const active = selectedParts.includes(code);
                          return (
                            <button
                              key={eq.id}
                              type="button"
                              onClick={() => toggleEquipmentTag(code)}
                              className={`min-h-[36px] rounded-lg border px-2.5 text-xs font-mono font-medium transition-colors cursor-pointer ${
                                active
                                  ? 'border-[#08663a] bg-[#08663a] text-white'
                                  : 'border-[#d6e0da] bg-[#f4f7f5] text-[#2c3f34] hover:border-[#08663a]'
                              }`}
                            >
                              {code}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </>
                )}
              </div>

              {/* Múltiplas linhas rápidas para UNIT_BATCH (UN) */}
              {effectiveActivity.tipo_calculo === 'unit_batch' ? (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-[#0f1f17]">
                      {isEditing ? 'Quantidade e localização' : 'Trechos / Quantidades do lote'}
                    </label>
                    {!isEditing && (
                      <button
                        type="button"
                        onClick={addBatchLine}
                        className="inline-flex items-center gap-1.5 min-h-[40px] rounded-lg bg-[#edf5f0] px-3 text-xs font-semibold text-[#06522e] hover:bg-[#dcebe1] transition-colors cursor-pointer"
                      >
                        <Plus className="h-4 w-4" />
                        <span>Adicionar linha</span>
                      </button>
                    )}
                  </div>

                  {batchLines.map((row, idx) => (
                    <div
                      key={row.id}
                      className="grid grid-cols-12 gap-2 items-end rounded-xl border border-[#e2e8e4] bg-[#f7faf8] p-2.5"
                    >
                      <div className="col-span-3">
                        <label
                          htmlFor={`batch-qty-${idx}`}
                          className="block text-[11px] font-medium text-[#55695e] mb-1"
                        >
                          Qtd
                        </label>
                        <input
                          id={`batch-qty-${idx}`}
                          type="number"
                          min="1"
                          step="1"
                          inputMode="numeric"
                          value={row.quantidade}
                          onChange={(e) => updateBatchLine(row.id, 'quantidade', e.target.value)}
                          className="w-full min-h-[44px] rounded-lg border border-[#d6e0da] bg-white px-2.5 font-mono text-sm tabular-nums text-[#0f1f17]"
                        />
                      </div>
                      <div className="col-span-4">
                        <label
                          htmlFor={`batch-talhao-${idx}`}
                          className="block text-[11px] font-medium text-[#55695e] mb-1"
                        >
                          Talhão
                        </label>
                        <input
                          id={`batch-talhao-${idx}`}
                          type="text"
                          value={row.talhao}
                          onChange={(e) => updateBatchLine(row.id, 'talhao', e.target.value)}
                          placeholder="T-115"
                          className="w-full min-h-[44px] rounded-lg border border-[#d6e0da] bg-white px-2.5 text-sm text-[#0f1f17]"
                        />
                      </div>
                      <div className={batchLines.length > 1 ? 'col-span-4' : 'col-span-5'}>
                        <label
                          htmlFor={`batch-trecho-${idx}`}
                          className="block text-[11px] font-medium text-[#55695e] mb-1"
                        >
                          Trecho
                        </label>
                        <input
                          id={`batch-trecho-${idx}`}
                          type="text"
                          value={row.trecho}
                          onChange={(e) => updateBatchLine(row.id, 'trecho', e.target.value)}
                          placeholder="KM 02"
                          className="w-full min-h-[44px] rounded-lg border border-[#d6e0da] bg-white px-2.5 text-sm text-[#0f1f17]"
                        />
                      </div>
                      {batchLines.length > 1 && (
                        <div className="col-span-1 flex justify-end">
                          <button
                            type="button"
                            onClick={() => removeBatchLine(row.id)}
                            aria-label={`Remover linha ${idx + 1}`}
                            className="flex h-[44px] w-full items-center justify-center rounded-lg text-[#b91c1c] hover:bg-[#fef2f2] cursor-pointer"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="inp-talhao"
                      className="block text-xs font-semibold text-[#0f1f17] mb-1.5"
                    >
                      Talhão
                    </label>
                    <input
                      id="inp-talhao"
                      type="text"
                      value={talhao}
                      onChange={(e) => setTalhao(e.target.value)}
                      placeholder="Ex.: T-114"
                      className="w-full min-h-[48px] rounded-xl border border-[#d6e0da] px-3.5 text-sm text-[#0f1f17] focus:border-[#08663a] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="inp-trecho"
                      className="block text-xs font-semibold text-[#0f1f17] mb-1.5"
                    >
                      Trecho
                    </label>
                    <input
                      id="inp-trecho"
                      type="text"
                      value={trecho}
                      onChange={(e) => setTrecho(e.target.value)}
                      placeholder="Ex.: Acesso Principal KM 02"
                      className="w-full min-h-[48px] rounded-xl border border-[#d6e0da] px-3.5 text-sm text-[#0f1f17] focus:border-[#08663a] focus:outline-none"
                    />
                  </div>
                </div>
              )}

              {/* Observação / Frente do serviço */}
              <div>
                <label
                  htmlFor="inp-obs"
                  className="block text-xs font-semibold text-[#0f1f17] mb-1.5"
                >
                  {effectiveActivity.tipo_calculo === 'hourmeter'
                    ? 'Descrição / Frente do serviço'
                    : 'Observação (opcional)'}
                </label>
                <input
                  id="inp-obs"
                  type="text"
                  value={observacao}
                  onChange={(e) => setObservacao(e.target.value)}
                  placeholder={
                    effectiveActivity.tipo_calculo === 'hourmeter'
                      ? 'Ex.: Drenagem acesso principal'
                      : 'Detalhes adicionais do trecho executado'
                  }
                  className="w-full min-h-[48px] rounded-xl border border-[#d6e0da] px-3.5 text-sm text-[#0f1f17] focus:border-[#08663a] focus:outline-none"
                />
              </div>

              {formError && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-xl border border-[#f5c2c2] bg-[#fef2f2] px-3.5 py-3 text-xs text-[#991b1b]"
                >
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{formError}</span>
                </div>
              )}
            </div>

            {/* Ação fixa no rodapé do modal */}
            <div className="p-4 border-t border-[#e8eeea] bg-white shrink-0">
              <button
                type="submit"
                className="w-full min-h-[52px] flex items-center justify-center gap-2 rounded-xl bg-[#08663a] px-5 text-sm font-semibold text-white hover:bg-[#06522e] active:scale-[0.99] transition-all cursor-pointer"
              >
                <Check className="h-5 w-5" />
                <span>{isEditing ? 'Salvar alterações' : 'Registrar no RDO'}</span>
              </button>
            </div>
          </form>
        )}
      </motion.div>
    </div>
  );
}

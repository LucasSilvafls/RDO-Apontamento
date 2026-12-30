'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Edit3,
  Plus,
  Search,
  Upload,
  X,
} from 'lucide-react';
import { formatBRL, resolveAllowedEquipmentsForActivity } from '@/lib/calculations';
import { parseActivitiesSpreadsheet } from '@/lib/exports';
import {
  getEmpresaPadrao,
  importActivitiesAsAdmin,
  saveActivityAsAdmin,
  saveAuxiliaryAsAdmin,
  saveProfileAsAdmin,
  updateEmpresaPadraoAsAdmin,
} from '@/lib/rdo-store';
import type {
  AdminActivity,
  AuxiliaryRecord,
  AuxiliaryType,
  CalculationType,
  Profile,
  UnitMeasure,
  UserRole,
} from '@/lib/types';
import type { ToastMessage } from '../Toast';

interface AdminRegistriesSectionProps {
  admin: Profile;
  activities: AdminActivity[];
  auxiliaries: AuxiliaryRecord[];
  profiles: Profile[];
  onDataChanged: () => void;
  onToast: (t: Omit<ToastMessage, 'id'>) => void;
}

const AUX_TABS: Array<{ id: AuxiliaryType; label: string }> = [
  { id: 'frente', label: 'Frentes Construtivas' },
  { id: 'fazenda', label: 'Fazendas' },
  { id: 'tecnico', label: 'Técnicos Arauco' },
  { id: 'tst', label: 'TSTs CG' },
  { id: 'equipamento', label: 'Equipamentos' },
];

const UNITS: UnitMeasure[] = ['UN', 'M²', 'M³', 'HT', 'HD', 'KM', 'DIÁRIA'];
const CALC_TYPES: Array<{ value: CalculationType; label: string }> = [
  { value: 'volume', label: 'Volume (C × L × E)' },
  { value: 'area', label: 'Área (C × L × Fator)' },
  { value: 'hourmeter', label: 'Horímetro (HF − HI)' },
  { value: 'unit_batch', label: 'Unidades em Lote (UN)' },
  { value: 'direct', label: 'Direto (KM / DIÁRIA)' },
];

export function AdminRegistriesSection({
  admin,
  activities,
  auxiliaries,
  profiles,
  onDataChanged,
  onToast,
}: AdminRegistriesSectionProps) {
  const [subTab, setSubTab] = useState<'atividades' | 'auxiliares' | 'usuarios'>('atividades');
  const [searchAct, setSearchAct] = useState('');
  const [auxType, setAuxType] = useState<AuxiliaryType>('frente');
  const [empresaInput, setEmpresaInput] = useState('Casagrande');
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void getEmpresaPadrao().then((val) => setEmpresaInput(val));
  }, []);

  // Modal Atividade
  const [actForm, setActForm] = useState<{
    id?: string;
    codigo_sap: string;
    nome_amigavel: string;
    nome_tecnico_sap: string;
    unidade: UnitMeasure;
    tipo_calculo: CalculationType;
    grupo_dmt: string;
    dmt_faixa: string;
    equipamentos_permitidos: string[];
    preco_1_50: string;
    ativo: boolean;
  } | null>(null);
  const [actEquipSearch, setActEquipSearch] = useState('');

  // Modal Auxiliar
  const [auxForm, setAuxForm] = useState<{
    id?: string;
    tipo: AuxiliaryType;
    nome: string;
    codigo: string;
    ativo: boolean;
  } | null>(null);

  // Modal Usuário
  const [userForm, setUserForm] = useState<{
    id?: string;
    nome: string;
    matricula: string;
    email: string;
    role: UserRole;
    frente_padrao_id: string;
    equipamentos_permitidos: string[];
    ativo: boolean;
    password: string;
  } | null>(null);
  const [userEquipSearch, setUserEquipSearch] = useState('');

  const filteredActivities = useMemo(() => {
    const q = searchAct.trim().toLowerCase();
    if (!q) return activities;
    return activities.filter(
      (a) =>
        a.codigo_sap.toLowerCase().includes(q) ||
        a.nome_amigavel.toLowerCase().includes(q) ||
        a.nome_tecnico_sap.toLowerCase().includes(q)
    );
  }, [activities, searchAct]);

  const filteredAux = useMemo(
    () => auxiliaries.filter((a) => a.tipo === auxType),
    [auxiliaries, auxType]
  );

  const frentes = useMemo(
    () => auxiliaries.filter((a) => a.tipo === 'frente' && a.ativo),
    [auxiliaries]
  );

  const activeEquipamentos = useMemo(
    () => auxiliaries.filter((a) => a.tipo === 'equipamento' && a.ativo),
    [auxiliaries]
  );

  const filteredModalEquipamentos = useMemo(() => {
    const q = actEquipSearch.trim().toLowerCase();
    if (!q) return activeEquipamentos;
    return activeEquipamentos.filter(
      (eq) =>
        eq.nome.toLowerCase().includes(q) ||
        (eq.codigo ?? '').toLowerCase().includes(q)
    );
  }, [activeEquipamentos, actEquipSearch]);

  const filteredUserEquipamentos = useMemo(() => {
    const q = userEquipSearch.trim().toLowerCase();
    if (!q) return activeEquipamentos;
    return activeEquipamentos.filter(
      (eq) =>
        eq.nome.toLowerCase().includes(q) ||
        (eq.codigo ?? '').toLowerCase().includes(q)
    );
  }, [activeEquipamentos, userEquipSearch]);

  function toggleUserEquipamento(eqId: string) {
    setUserForm((prev) => {
      if (!prev) return prev;
      const exists = prev.equipamentos_permitidos.includes(eqId);
      return {
        ...prev,
        equipamentos_permitidos: exists
          ? prev.equipamentos_permitidos.filter((id) => id !== eqId)
          : [...prev.equipamentos_permitidos, eqId],
      };
    });
  }

  const actFormAutoPreview = useMemo(() => {
    if (!actForm || actForm.equipamentos_permitidos.length > 0) return null;
    return resolveAllowedEquipmentsForActivity(
      {
        nome_amigavel: actForm.nome_amigavel,
        nome_tecnico_sap: actForm.nome_tecnico_sap,
        unidade: actForm.unidade,
        equipamentos_permitidos: null,
      },
      activeEquipamentos
    );
  }, [actForm, activeEquipamentos]);

  function toggleActEquipamento(eqId: string) {
    setActForm((prev) => {
      if (!prev) return prev;
      const exists = prev.equipamentos_permitidos.includes(eqId);
      return {
        ...prev,
        equipamentos_permitidos: exists
          ? prev.equipamentos_permitidos.filter((id) => id !== eqId)
          : [...prev.equipamentos_permitidos, eqId],
      };
    });
  }

  async function handleSaveActivity(e: React.FormEvent) {
    e.preventDefault();
    if (!actForm) return;
    const price = Number(actForm.preco_1_50.replace(',', '.'));
    if (!actForm.codigo_sap.trim() || !actForm.nome_amigavel.trim() || !Number.isFinite(price) || price < 0) {
      onToast({
        type: 'error',
        title: 'Dados inválidos',
        description: 'Preencha Código SAP, Nome Amigável e Preço 1,50% válido.',
      });
      return;
    }

    try {
      await saveActivityAsAdmin(admin, {
        id: actForm.id,
        codigo_sap: actForm.codigo_sap.trim(),
        nome_amigavel: actForm.nome_amigavel.trim(),
        nome_tecnico_sap: actForm.nome_tecnico_sap.trim() || actForm.nome_amigavel.trim(),
        unidade: actForm.unidade,
        tipo_calculo: actForm.tipo_calculo,
        grupo_dmt: actForm.grupo_dmt.trim() || null,
        dmt_faixa: actForm.dmt_faixa.trim() || null,
        equipamentos_permitidos:
          actForm.equipamentos_permitidos.length > 0 ? actForm.equipamentos_permitidos : null,
        preco_1_50: price,
        ativo: actForm.ativo,
      });
      setActForm(null);
      setActEquipSearch('');
      onDataChanged();
      onToast({ type: 'success', title: 'Atividade salva no catálogo' });
    } catch (err) {
      onToast({
        type: 'error',
        title: 'Erro ao salvar atividade',
        description: err instanceof Error ? err.message : 'Verifique os campos.',
      });
    }
  }

  async function handleImportSpreadsheet(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = await parseActivitiesSpreadsheet(file);
      if (parsed.length === 0) {
        onToast({
          type: 'warning',
          title: 'Planilha sem linhas válidas',
          description: 'Verifique se há colunas de Código SAP, Descrição e Preço 1,50%.',
        });
        return;
      }
      const res = await importActivitiesAsAdmin(admin, parsed);
      onDataChanged();
      onToast({
        type: 'success',
        title: 'Tarifas importadas com sucesso',
        description: `${res.inserted} nova(s) e ${res.updated} atualizada(s) (UM padronizado para UN).`,
      });
    } catch (err) {
      onToast({
        type: 'error',
        title: 'Falha ao ler planilha',
        description: err instanceof Error ? err.message : 'Formato inválido.',
      });
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  async function handleSaveAux(e: React.FormEvent) {
    e.preventDefault();
    if (!auxForm || !auxForm.nome.trim()) return;
    try {
      await saveAuxiliaryAsAdmin(admin, {
        id: auxForm.id,
        tipo: auxForm.tipo,
        nome: auxForm.nome.trim(),
        codigo: auxForm.codigo.trim() || null,
        ativo: auxForm.ativo,
      });
      setAuxForm(null);
      onDataChanged();
      onToast({ type: 'success', title: 'Cadastro auxiliar salvo' });
    } catch (err) {
      onToast({
        type: 'error',
        title: 'Erro ao salvar cadastro',
        description: err instanceof Error ? err.message : 'Tente novamente.',
      });
    }
  }

  async function handleSaveUser(e: React.FormEvent) {
    e.preventDefault();
    if (!userForm || !userForm.nome.trim() || !userForm.email.trim()) return;
    try {
      await saveProfileAsAdmin(admin, {
        id: userForm.id,
        nome: userForm.nome.trim(),
        matricula: userForm.matricula.trim(),
        email: userForm.email.trim(),
        role: userForm.role,
        frente_padrao_id: userForm.frente_padrao_id || null,
        equipamentos_permitidos:
          userForm.role === 'encarregado' && userForm.equipamentos_permitidos.length > 0
            ? userForm.equipamentos_permitidos
            : null,
        ativo: userForm.ativo,
        password: userForm.password.trim() || undefined,
      });
      setUserForm(null);
      setUserEquipSearch('');
      onDataChanged();
      onToast({ type: 'success', title: 'Usuário salvo' });
    } catch (err) {
      onToast({
        type: 'error',
        title: 'Erro ao salvar usuário',
        description: err instanceof Error ? err.message : 'Verifique os dados informados.',
      });
    }
  }

  async function handleSaveEmpresa(e: React.FormEvent) {
    e.preventDefault();
    try {
      await updateEmpresaPadraoAsAdmin(admin, empresaInput);
      onDataChanged();
      onToast({ type: 'success', title: 'Empresa padrão atualizada' });
    } catch (err) {
      onToast({
        type: 'error',
        title: 'Erro ao atualizar empresa padrão',
        description: err instanceof Error ? err.message : 'Tente novamente.',
      });
    }
  }

  return (
    <div className="space-y-5">
      {/* Navegação dos Cadastros */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[#e7eeea]">
          {[
            { id: 'atividades', label: `Atividades & Tarifas (${activities.length})` },
            { id: 'auxiliares', label: `Cadastros Auxiliares (${auxiliaries.length})` },
            { id: 'usuarios', label: `Usuários (${profiles.length})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id as typeof subTab)}
              className={`min-h-[38px] px-4 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                subTab === tab.id
                  ? 'bg-white text-[#06522e] shadow-xs'
                  : 'text-[#4d6156] hover:text-[#0f1f17]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* SUBTAB 1: ATIVIDADES & TARIFAS */}
      {subTab === 'atividades' && (
        <section className="bg-white border border-[#e2e8e4] rounded-2xl shadow-[0_1px_2px_rgba(4,51,29,0.03)] overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-[#e8eeea] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="h-4 w-4 text-[#5d7066] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={searchAct}
                onChange={(e) => setSearchAct(e.target.value)}
                placeholder="Buscar por código SAP ou nome da atividade..."
                aria-label="Buscar atividades cadastradas"
                className="w-full min-h-[42px] rounded-xl border border-[#d6e0da] bg-[#f4f7f5] pl-10 pr-3 text-sm text-[#0f1f17] focus:bg-white focus:border-[#08663a] focus:outline-none transition-colors"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={handleImportSpreadsheet}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-[#d4ded8] bg-white px-3.5 text-xs font-semibold text-[#182c21] hover:bg-[#f4f7f5] whitespace-nowrap cursor-pointer"
              >
                <Upload className="h-4 w-4 text-[#08663a]" />
                <span>Importar Planilha (.xlsx)</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setActEquipSearch('');
                  setActForm({
                    codigo_sap: '',
                    nome_amigavel: '',
                    nome_tecnico_sap: '',
                    unidade: 'M³',
                    tipo_calculo: 'volume',
                    grupo_dmt: '',
                    dmt_faixa: '',
                    equipamentos_permitidos: [],
                    preco_1_50: '',
                    ativo: true,
                  });
                }}
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-[#08663a] px-4 text-xs font-semibold text-white hover:bg-[#06522e] whitespace-nowrap cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                <span>Nova Atividade</span>
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#e8eeea] bg-[#f7faf8] text-xs font-semibold text-[#55695e]">
                  <th className="py-3 pl-5 pr-3">SAP</th>
                  <th className="py-3 px-3">Nome Amigável (Campo)</th>
                  <th className="py-3 px-3">Nome Técnico SAP</th>
                  <th className="py-3 px-3">Medida</th>
                  <th className="py-3 px-3">Cálculo</th>
                  <th className="py-3 px-3 text-right">Preço 1,50%</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 pl-2 pr-5 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eef2ef] text-sm">
                {filteredActivities.map((act) => (
                  <tr key={act.id} className="hover:bg-[#f9fbfa] transition-colors">
                    <td className="py-3.5 pl-5 pr-3 font-mono text-xs font-semibold text-[#2c3f34] tabular-nums">
                      {act.codigo_sap}
                    </td>
                    <td className="py-3.5 px-3 font-medium text-[#0f1f17]">
                      <div>{act.nome_amigavel}</div>
                      {act.equipamentos_permitidos && act.equipamentos_permitidos.length > 0 && (
                        <div className="mt-0.5 text-[11px] font-medium text-[#08663a]">
                          {act.equipamentos_permitidos.length} equipamento(s) vinculado(s)
                        </div>
                      )}
                    </td>
                    <td className="py-3.5 px-3 text-xs text-[#5d7066]">{act.nome_tecnico_sap}</td>
                    <td className="py-3.5 px-3 font-mono text-xs font-semibold text-[#08663a]">
                      {act.unidade}
                    </td>
                    <td className="py-3.5 px-3 font-mono text-xs text-[#5d7066]">
                      {act.tipo_calculo}
                    </td>
                    <td className="py-3.5 px-3 text-right font-mono text-sm font-bold tabular-nums text-[#04331d] whitespace-nowrap">
                      {formatBRL(act.preco_1_50)}
                    </td>
                    <td className="py-3.5 px-3 text-xs">
                      <button
                        type="button"
                        onClick={() => {
                          void saveActivityAsAdmin(admin, { ...act, ativo: !act.ativo })
                            .then(() => onDataChanged())
                            .catch((err) =>
                              onToast({
                                type: 'error',
                                title: 'Erro ao alterar status da atividade',
                                description: err instanceof Error ? err.message : 'Tente novamente.',
                              })
                            );
                        }}
                        className={`font-semibold cursor-pointer ${
                          act.ativo ? 'text-[#08663a]' : 'text-[#9aa8a0]'
                        }`}
                      >
                        {act.ativo ? 'Ativa' : 'Inativa'}
                      </button>
                    </td>
                    <td className="py-3.5 pl-2 pr-5 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          setActEquipSearch('');
                          setActForm({
                            id: act.id,
                            codigo_sap: act.codigo_sap,
                            nome_amigavel: act.nome_amigavel,
                            nome_tecnico_sap: act.nome_tecnico_sap,
                            unidade: act.unidade,
                            tipo_calculo: act.tipo_calculo,
                            grupo_dmt: act.grupo_dmt || '',
                            dmt_faixa: act.dmt_faixa || '',
                            equipamentos_permitidos: act.equipamentos_permitidos ?? [],
                            preco_1_50: String(act.preco_1_50),
                            ativo: act.ativo,
                          });
                        }}
                        aria-label={`Editar atividade ${act.nome_amigavel}`}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#55695e] hover:bg-[#eef2ef] hover:text-[#0f1f17] cursor-pointer"
                      >
                        <Edit3 className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* SUBTAB 2: CADASTROS AUXILIARES */}
      {subTab === 'auxiliares' && (
        <div className="space-y-4">
          <form
            onSubmit={handleSaveEmpresa}
            className="bg-white border border-[#e2e8e4] rounded-2xl p-5 shadow-[0_1px_2px_rgba(4,51,29,0.03)] flex flex-wrap items-end justify-between gap-3"
          >
            <div className="flex-1 min-w-[220px] max-w-sm">
              <label
                htmlFor="empresa-padrao-inp"
                className="block text-xs font-semibold text-[#0f1f17] mb-1.5"
              >
                Empresa Padrão no Cabeçalho do RDO
              </label>
              <input
                id="empresa-padrao-inp"
                type="text"
                value={empresaInput}
                onChange={(e) => setEmpresaInput(e.target.value)}
                className="w-full min-h-[42px] rounded-xl border border-[#d6e0da] bg-[#f8faf9] px-3 text-sm text-[#0f1f17] focus:bg-white focus:border-[#08663a] focus:outline-none"
              />
            </div>
            <button
              type="submit"
              className="min-h-[42px] rounded-xl bg-[#04331d] px-4 text-xs font-semibold text-white hover:bg-[#064a2a] cursor-pointer"
            >
              Salvar Empresa Padrão
            </button>
          </form>

          <section className="bg-white border border-[#e2e8e4] rounded-2xl shadow-[0_1px_2px_rgba(4,51,29,0.03)] overflow-hidden">
            <div className="p-4 border-b border-[#e8eeea] flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {AUX_TABS.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setAuxType(t.id)}
                    className={`min-h-[36px] px-3.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer border ${
                      auxType === t.id
                        ? 'bg-[#edf5f0] border-[#8bbd9f] text-[#06522e]'
                        : 'bg-[#f6f8f7] border-transparent text-[#55695e] hover:text-[#0f1f17]'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() =>
                  setAuxForm({ tipo: auxType, nome: '', codigo: '', ativo: true })
                }
                className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-[#08663a] px-3.5 text-xs font-semibold text-white hover:bg-[#06522e] whitespace-nowrap cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                <span>Novo Registro</span>
              </button>
            </div>

            <div className="divide-y divide-[#eef2ef]">
              {filteredAux.map((rec) => (
                <div
                  key={rec.id}
                  className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-[#f9fbfa]"
                >
                  <div>
                    <p className="text-sm font-semibold text-[#0f1f17]">{rec.nome}</p>
                    <p className="text-xs text-[#5d7066]">
                      Código: <span className="font-mono">{rec.codigo || '—'}</span> ·{' '}
                      <span className={rec.ativo ? 'text-[#08663a] font-medium' : 'text-[#9aa8a0]'}>
                        {rec.ativo ? 'Ativo' : 'Inativo'}
                      </span>
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        void saveAuxiliaryAsAdmin(admin, { ...rec, ativo: !rec.ativo })
                          .then(() => onDataChanged())
                          .catch((err) =>
                            onToast({
                              type: 'error',
                              title: 'Erro ao alterar status do cadastro',
                              description: err instanceof Error ? err.message : 'Tente novamente.',
                            })
                          );
                      }}
                      className="min-h-[34px] rounded-lg border border-[#d6e0da] px-2.5 text-xs font-medium text-[#55695e] hover:text-[#0f1f17] cursor-pointer"
                    >
                      {rec.ativo ? 'Inativar' : 'Ativar'}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setAuxForm({
                          id: rec.id,
                          tipo: rec.tipo,
                          nome: rec.nome,
                          codigo: rec.codigo || '',
                          ativo: rec.ativo,
                        })
                      }
                      aria-label={`Editar ${rec.nome}`}
                      className="flex h-8 w-8 items-center justify-center rounded-lg text-[#55695e] hover:bg-[#eef2ef] cursor-pointer"
                    >
                      <Edit3 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* SUBTAB 3: USUÁRIOS */}
      {subTab === 'usuarios' && (
        <section className="bg-white border border-[#e2e8e4] rounded-2xl shadow-[0_1px_2px_rgba(4,51,29,0.03)] overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-[#e8eeea] flex items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-sm font-bold text-[#0f1f17]">
                Encarregados, Gestores e Administradores
              </h3>
              <p className="text-xs text-[#5d7066]">
                Controle de perfis RBAC e frente padrão de cada encarregado
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setUserEquipSearch('');
                setUserForm({
                  nome: '',
                  matricula: '',
                  email: '',
                  role: 'encarregado',
                  frente_padrao_id: frentes[0]?.id || '',
                  equipamentos_permitidos: [],
                  ativo: true,
                  password: '',
                });
              }}
              className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-[#08663a] px-3.5 text-xs font-semibold text-white hover:bg-[#06522e] whitespace-nowrap cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>Novo Usuário</span>
            </button>
          </div>

          <div className="divide-y divide-[#eef2ef]">
            {profiles.map((p) => (
              <div
                key={p.id}
                className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-[#f9fbfa]"
              >
                <div>
                  <p className="text-sm font-semibold text-[#0f1f17]">{p.nome}</p>
                  <p className="text-xs text-[#5d7066]">
                    {p.role === 'admin'
                      ? 'ADM (Escritório)'
                      : p.role === 'gestor'
                        ? 'Gestor'
                        : 'Encarregado (Campo)'}{' '}
                    · Mat. <span className="font-mono">{p.matricula || '—'}</span> · {p.email}
                  </p>
                  {p.role === 'encarregado' &&
                    p.equipamentos_permitidos &&
                    p.equipamentos_permitidos.length > 0 && (
                      <p className="mt-0.5 text-[11px] font-medium text-[#08663a]">
                        {p.equipamentos_permitidos.length} equipamento(s) vinculado(s) à operação
                      </p>
                    )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setUserEquipSearch('');
                    setUserForm({
                      id: p.id,
                      nome: p.nome,
                      matricula: p.matricula,
                      email: p.email,
                      role: p.role,
                      frente_padrao_id: p.frente_padrao_id || '',
                      equipamentos_permitidos: p.equipamentos_permitidos ?? [],
                      ativo: p.ativo,
                      password: '',
                    });
                  }}
                  aria-label={`Editar usuário ${p.nome}`}
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-[#55695e] hover:bg-[#eef2ef] cursor-pointer"
                >
                  <Edit3 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* MODAL ATIVIDADE */}
      {actForm && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Cadastro de atividade e tarifa"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-[2px] p-4"
        >
          <div className="w-full max-w-lg max-h-[90vh] bg-white rounded-2xl border border-[#dfe5de] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-[#e5eae4] flex items-center justify-between shrink-0">
              <h3 className="font-display text-base font-bold text-[#131a16]">
                {actForm.id ? 'Editar Atividade e Tarifa' : 'Nova Atividade (Proposta 11.136)'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setActForm(null);
                  setActEquipSearch('');
                }}
                aria-label="Fechar"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-[#526058] hover:bg-[#eef1ec] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSaveActivity} className="p-5 space-y-3.5 overflow-y-auto">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#131a16] mb-1">
                    Código SAP
                  </label>
                  <input
                    type="text"
                    required
                    value={actForm.codigo_sap}
                    onChange={(e) => setActForm({ ...actForm, codigo_sap: e.target.value })}
                    placeholder="Ex: 4000618"
                    className="w-full min-h-[42px] rounded-xl border border-[#cfd7cf] px-3 font-mono text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#131a16] mb-1">
                    Preço 1,50% (R$)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={actForm.preco_1_50}
                    onChange={(e) => setActForm({ ...actForm, preco_1_50: e.target.value })}
                    placeholder="Ex: 12.90"
                    className="w-full min-h-[42px] rounded-xl border border-[#cfd7cf] px-3 font-mono text-sm tabular-nums"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#131a16] mb-1">
                  Nome Amigável (exibido ao Encarregado)
                </label>
                <input
                  type="text"
                  required
                  value={actForm.nome_amigavel}
                  onChange={(e) => setActForm({ ...actForm, nome_amigavel: e.target.value })}
                  className="w-full min-h-[42px] rounded-xl border border-[#cfd7cf] px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#131a16] mb-1">
                  Nome Técnico SAP
                </label>
                <input
                  type="text"
                  required
                  value={actForm.nome_tecnico_sap}
                  onChange={(e) => setActForm({ ...actForm, nome_tecnico_sap: e.target.value })}
                  className="w-full min-h-[42px] rounded-xl border border-[#cfd7cf] px-3 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#131a16] mb-1">Medida</label>
                  <select
                    value={actForm.unidade}
                    onChange={(e) =>
                      setActForm({ ...actForm, unidade: e.target.value as UnitMeasure })
                    }
                    className="w-full min-h-[42px] rounded-xl border border-[#cfd7cf] px-3 text-sm"
                  >
                    {UNITS.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#131a16] mb-1">
                    Tipo de Cálculo
                  </label>
                  <select
                    value={actForm.tipo_calculo}
                    onChange={(e) =>
                      setActForm({ ...actForm, tipo_calculo: e.target.value as CalculationType })
                    }
                    className="w-full min-h-[42px] rounded-xl border border-[#cfd7cf] px-3 text-sm"
                  >
                    {CALC_TYPES.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              {/* Vínculo manual de equipamentos (exclusivo ADM) */}
              <div className="rounded-xl border border-[#dfe5de] bg-[#f7faf8] p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <label className="block text-xs font-semibold text-[#131a16]">
                      Equipamentos Vinculados (opcional)
                    </label>
                    <p className="text-[11px] text-[#55695e]">
                      Quando selecionado, o encarregado verá apenas os equipamentos marcados abaixo.
                    </p>
                  </div>
                  {actForm.equipamentos_permitidos.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        setActForm({ ...actForm, equipamentos_permitidos: [] })
                      }
                      className="text-[11px] font-semibold text-[#08663a] hover:underline whitespace-nowrap cursor-pointer"
                    >
                      Limpar vínculo
                    </button>
                  )}
                </div>

                {activeEquipamentos.length > 5 && (
                  <div className="relative">
                    <Search className="h-3.5 w-3.5 text-[#5d7066] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="search"
                      value={actEquipSearch}
                      onChange={(e) => setActEquipSearch(e.target.value)}
                      placeholder="Filtrar equipamentos cadastrados..."
                      className="w-full min-h-[36px] rounded-lg border border-[#d6e0da] bg-white pl-8 pr-3 text-xs text-[#0f1f17] focus:border-[#08663a] focus:outline-none"
                    />
                  </div>
                )}

                {activeEquipamentos.length === 0 ? (
                  <p className="text-xs text-[#5d7066]">
                    Nenhum equipamento ativo em Cadastros Auxiliares → Equipamentos.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto pr-1">
                    {filteredModalEquipamentos.map((eq) => {
                      const selected = actForm.equipamentos_permitidos.includes(eq.id);
                      return (
                        <button
                          key={eq.id}
                          type="button"
                          onClick={() => toggleActEquipamento(eq.id)}
                          className={`min-h-[32px] rounded-lg border px-2.5 py-1 text-left text-xs transition-colors cursor-pointer ${
                            selected
                              ? 'border-[#08663a] bg-[#08663a] text-white font-semibold'
                              : 'border-[#d6e0da] bg-white text-[#2c3f34] hover:border-[#08663a]'
                          }`}
                        >
                          <span className="font-mono">{eq.codigo || eq.nome}</span>
                          {eq.codigo && eq.nome !== eq.codigo && (
                            <span className={selected ? 'text-white/85 ml-1' : 'text-[#5d7066] ml-1'}>
                              · {eq.nome.replace(`${eq.codigo} — `, '').replace(`${eq.codigo} - `, '')}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}

                {actForm.equipamentos_permitidos.length === 0 && actFormAutoPreview && (
                  <p className="text-[11px] text-[#55695e] pt-0.5">
                    {actFormAutoPreview.mode === 'auto'
                      ? `Modo automático ativo: filtrará por "${actFormAutoPreview.matchedCategoryLabel}" (${actFormAutoPreview.equipamentos.length} cadastrado(s)).`
                      : 'Sem vínculo manual: exibirá todos os equipamentos ativos no campo.'}
                  </p>
                )}
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setActForm(null);
                    setActEquipSearch('');
                  }}
                  className="min-h-[42px] rounded-xl border border-[#cfd7cf] px-4 text-sm font-semibold text-[#131a16] cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl bg-[#08663a] px-5 text-sm font-semibold text-white hover:bg-[#06522e] cursor-pointer"
                >
                  <Check className="h-4 w-4" />
                  <span>Salvar</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL AUXILIAR */}
      {auxForm && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Cadastro auxiliar"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-[2px] p-4"
        >
          <div className="w-full max-w-md bg-white rounded-2xl border border-[#dfe5de] overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-[#e5eae4] flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-[#131a16]">
                {auxForm.id ? 'Editar Registro' : 'Novo Registro Auxiliar'}
              </h3>
              <button
                type="button"
                onClick={() => setAuxForm(null)}
                aria-label="Fechar"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-[#526058] hover:bg-[#eef1ec] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSaveAux} className="p-5 space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-[#131a16] mb-1">Nome</label>
                <input
                  type="text"
                  required
                  value={auxForm.nome}
                  onChange={(e) => setAuxForm({ ...auxForm, nome: e.target.value })}
                  className="w-full min-h-[42px] rounded-xl border border-[#cfd7cf] px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#131a16] mb-1">
                  Código / Sigla (opcional)
                </label>
                <input
                  type="text"
                  value={auxForm.codigo}
                  onChange={(e) => setAuxForm({ ...auxForm, codigo: e.target.value })}
                  placeholder="Ex: MN-14, FAZ-04"
                  className="w-full min-h-[42px] rounded-xl border border-[#cfd7cf] px-3 font-mono text-sm"
                />
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setAuxForm(null)}
                  className="min-h-[42px] rounded-xl border border-[#cfd7cf] px-4 text-sm font-semibold text-[#131a16] cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="min-h-[42px] rounded-xl bg-[#08663a] px-5 text-sm font-semibold text-white hover:bg-[#06522e] cursor-pointer"
                >
                  Salvar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL USUÁRIO */}
      {userForm && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Cadastro de usuário"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-[2px] p-4"
        >
          <div className="w-full max-w-lg max-h-[90vh] bg-white rounded-2xl border border-[#dfe5de] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-[#e5eae4] flex items-center justify-between shrink-0">
              <h3 className="font-display text-base font-bold text-[#131a16]">
                {userForm.id ? 'Editar Usuário' : 'Novo Usuário'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setUserForm(null);
                  setUserEquipSearch('');
                }}
                aria-label="Fechar"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-[#526058] hover:bg-[#eef1ec] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSaveUser} className="p-5 space-y-3.5 overflow-y-auto">
              <div>
                <label className="block text-xs font-semibold text-[#131a16] mb-1">
                  Nome Completo
                </label>
                <input
                  type="text"
                  required
                  value={userForm.nome}
                  onChange={(e) => setUserForm({ ...userForm, nome: e.target.value })}
                  className="w-full min-h-[42px] rounded-xl border border-[#cfd7cf] px-3 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#131a16] mb-1">
                    Matrícula (opcional)
                  </label>
                  <input
                    type="text"
                    value={userForm.matricula}
                    onChange={(e) => setUserForm({ ...userForm, matricula: e.target.value })}
                    placeholder="Ex: 1042"
                    className="w-full min-h-[42px] rounded-xl border border-[#cfd7cf] px-3 font-mono text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#131a16] mb-1">Perfil</label>
                  <select
                    value={userForm.role}
                    onChange={(e) => setUserForm({ ...userForm, role: e.target.value as UserRole })}
                    className="w-full min-h-[42px] rounded-xl border border-[#cfd7cf] px-3 text-sm"
                  >
                    <option value="encarregado">Encarregado</option>
                    <option value="gestor">Gestor</option>
                    <option value="admin">ADM</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#131a16] mb-1">E-mail</label>
                <input
                  type="email"
                  required
                  value={userForm.email}
                  onChange={(e) => setUserForm({ ...userForm, email: e.target.value })}
                  className="w-full min-h-[42px] rounded-xl border border-[#cfd7cf] px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#131a16] mb-1">
                  {userForm.id ? 'Nova Senha (opcional)' : 'Senha Inicial (mín. 6 caracteres)'}
                </label>
                <input
                  type="password"
                  required={!userForm.id}
                  minLength={userForm.id ? undefined : 6}
                  value={userForm.password}
                  onChange={(e) => setUserForm({ ...userForm, password: e.target.value })}
                  placeholder={userForm.id ? 'Deixe em branco para manter a atual' : 'Defina a senha de acesso'}
                  className="w-full min-h-[42px] rounded-xl border border-[#cfd7cf] px-3 text-sm"
                />
              </div>

              {/* Vínculo de equipamentos da operação do Encarregado */}
              {userForm.role === 'encarregado' && (
                <div className="rounded-xl border border-[#dfe5de] bg-[#f7faf8] p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <label className="block text-xs font-semibold text-[#131a16]">
                        Equipamentos da Operação ({userForm.equipamentos_permitidos.length})
                      </label>
                      <p className="text-[11px] text-[#55695e]">
                        Quando selecionados, o encarregado verá apenas estes equipamentos no aplicativo.
                      </p>
                    </div>
                    {userForm.equipamentos_permitidos.length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setUserForm({ ...userForm, equipamentos_permitidos: [] })
                        }
                        className="text-[11px] font-semibold text-[#08663a] hover:underline whitespace-nowrap cursor-pointer"
                      >
                        Limpar vínculo
                      </button>
                    )}
                  </div>

                  {activeEquipamentos.length > 5 && (
                    <div className="relative">
                      <Search className="h-3.5 w-3.5 text-[#5d7066] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="search"
                        value={userEquipSearch}
                        onChange={(e) => setUserEquipSearch(e.target.value)}
                        placeholder="Filtrar equipamentos cadastrados..."
                        className="w-full min-h-[36px] rounded-lg border border-[#d6e0da] bg-white pl-8 pr-3 text-xs text-[#0f1f17] focus:border-[#08663a] focus:outline-none"
                      />
                    </div>
                  )}

                  {activeEquipamentos.length === 0 ? (
                    <p className="text-xs text-[#5d7066]">
                      Nenhum equipamento ativo em Cadastros Auxiliares → Equipamentos.
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5 max-h-44 overflow-y-auto pr-1">
                      {filteredUserEquipamentos.map((eq) => {
                        const selected = userForm.equipamentos_permitidos.includes(eq.id);
                        return (
                          <button
                            key={eq.id}
                            type="button"
                            onClick={() => toggleUserEquipamento(eq.id)}
                            className={`min-h-[32px] rounded-lg border px-2.5 py-1 text-left text-xs transition-colors cursor-pointer ${
                              selected
                                ? 'border-[#08663a] bg-[#08663a] text-white font-semibold'
                                : 'border-[#d6e0da] bg-white text-[#2c3f34] hover:border-[#08663a]'
                            }`}
                          >
                            <span className="font-mono">{eq.codigo || eq.nome}</span>
                            {eq.codigo && eq.nome !== eq.codigo && (
                              <span
                                className={
                                  selected ? 'text-white/85 ml-1' : 'text-[#5d7066] ml-1'
                                }
                              >
                                · {eq.nome.replace(`${eq.codigo} — `, '').replace(`${eq.codigo} - `, '')}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {userForm.equipamentos_permitidos.length === 0 && (
                    <p className="text-[11px] text-[#55695e] pt-0.5">
                      Sem vínculo definido: a lista de equipamentos aparecerá vazia para este encarregado até que você vincule acima.
                    </p>
                  )}
                </div>
              )}

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setUserForm(null);
                    setUserEquipSearch('');
                  }}
                  className="min-h-[42px] rounded-xl border border-[#cfd7cf] px-4 text-sm font-semibold text-[#131a16] cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="min-h-[42px] rounded-xl bg-[#08663a] px-5 text-sm font-semibold text-white hover:bg-[#06522e] cursor-pointer"
                >
                  Salvar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

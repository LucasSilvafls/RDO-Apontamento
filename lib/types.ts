export type UserRole = 'encarregado' | 'gestor' | 'admin';

export type UnitMeasure = 'UN' | 'M²' | 'M³' | 'HT' | 'HD' | 'KM' | 'DIÁRIA';

export type CalculationType = 'volume' | 'area' | 'hourmeter' | 'unit_batch' | 'direct';

export type ConferenceStatus = 'pendente' | 'conferido' | 'aprovado';

export type AuxiliaryType = 'frente' | 'fazenda' | 'tecnico' | 'tst' | 'equipamento';

export type PeriodPreset =
  | 'ontem'
  | 'semana_atual'
  | '15_dias'
  | '20_dias'
  | 'mes_completo'
  | 'personalizado';

export interface Profile {
  id: string;
  nome: string;
  matricula: string;
  email: string;
  role: UserRole;
  frente_padrao_id: string | null;
  equipamentos_permitidos?: string[] | null;
  ativo: boolean;
  created_at: string;
}

export interface AuxiliaryRecord {
  id: string;
  tipo: AuxiliaryType;
  nome: string;
  codigo?: string | null;
  ativo: boolean;
  created_at: string;
}

/**
 * Projeção de atividade estritamente segura para o perfil Encarregado.
 * NUNCA contém preco_1_50 ou qualquer campo financeiro.
 */
export interface FieldActivity {
  id: string;
  codigo_sap: string;
  nome_amigavel: string;
  nome_tecnico_sap: string;
  unidade: UnitMeasure;
  tipo_calculo: CalculationType;
  grupo_dmt: string | null;
  dmt_faixa?: string | null;
  equipamentos_permitidos?: string[] | null;
  ativo: boolean;
  updated_at: string;
}

/**
 * Projeção completa exclusiva do perfil ADM (inclui tarifa oficial Preço 1,50%).
 */
export interface AdminActivity extends FieldActivity {
  preco_1_50: number;
}

export interface RdoHeaderInput {
  data_rdo: string; // YYYY-MM-DD
  empresa: string;
  frente_id: string;
  fazenda_id: string;
  tecnico_id: string;
  tst_id: string;
}

export interface RdoItem {
  id: string;
  rdo_id: string;
  atividade_id: string;
  equipamentos: string;
  talhao: string;
  trecho: string;
  dmt: string | null;
  comprimento: number | null;
  largura: number | null;
  espessura_fator: number | null;
  horimetro_inicial: number | null;
  horimetro_final: number | null;
  quantidade_calculada: number;
  observacao: string;
  editado_por_adm: boolean;
  created_at: string;
}

export interface DraftCartItem {
  local_id: string;
  atividade_id: string;
  equipamentos: string;
  talhao: string;
  trecho: string;
  dmt: string | null;
  comprimento: number | null;
  largura: number | null;
  espessura_fator: number | null;
  horimetro_inicial: number | null;
  horimetro_final: number | null;
  quantidade_calculada: number;
  observacao: string;
}

export interface FieldRdo {
  id: string;
  data_rdo: string;
  empresa: string;
  frente_id: string;
  fazenda_id: string;
  encarregado_id: string;
  tecnico_id: string;
  tst_id: string;
  status_conferencia: ConferenceStatus;
  travado: boolean;
  client_sync_id: string;
  conferido_por: string | null;
  conferido_em: string | null;
  created_at: string;
  itens: RdoItem[];
}

export interface AdminFinancialItem extends RdoItem {
  codigo_sap: string;
  nome_amigavel: string;
  nome_tecnico_sap: string;
  unidade: UnitMeasure;
  tipo_calculo: CalculationType;
  preco_1_50: number;
  valor_total_1_50: number;
}

export interface AdminRdoDetail extends Omit<FieldRdo, 'itens'> {
  encarregado_nome: string;
  frente_nome: string;
  fazenda_nome: string;
  tecnico_nome: string;
  tst_nome: string;
  conferido_por_nome: string | null;
  itens: AdminFinancialItem[];
  valor_total_rdo: number;
}

export interface PendingOfflineRdo {
  client_sync_id: string;
  encarregado_id: string;
  header: RdoHeaderInput;
  itens: DraftCartItem[];
  queued_at: string;
}

export interface AuditLog {
  id: string;
  tabela: string;
  registro_id: string;
  usuario_id: string;
  usuario_nome: string;
  acao: string;
  dados_anteriores: Record<string, unknown> | null;
  dados_novos: Record<string, unknown> | null;
  created_at: string;
}

export interface DashboardFilters {
  preset: PeriodPreset;
  customStart: string;
  customEnd: string;
  encarregadoId: string; // 'all' ou uuid
  frenteId: string; // 'all' ou uuid
  fazendaId: string; // 'all' ou uuid
  status: 'all' | ConferenceStatus;
}

export interface DailyProductionPoint {
  date: string;
  label: string;
  valor: number;
  atividades: number;
}

export interface ForemanComparisonPoint {
  encarregadoId: string;
  nome: string;
  valor: number;
  diasProdutivos: number;
  atividades: number;
  rdos: number;
}

export interface TopActivityPoint {
  atividadeId: string;
  codigoSap: string;
  nomeAmigavel: string;
  unidade: UnitMeasure;
  quantidadeTotal: number;
  valorTotal: number;
}

export interface AdminDashboardMetrics {
  producaoTotal: number;
  totalAtividades: number;
  diasProdutivos: number;
  totalRdos: number;
  pendentesCount: number;
  conferidosCount: number;
  aprovadosCount: number;
  totaisPorUnidade: Record<UnitMeasure, number>;
  evolucaoDiaria: DailyProductionPoint[];
  comparacaoEncarregados: ForemanComparisonPoint[];
  topAtividades: TopActivityPoint[];
}

export interface FrontVolumePoint {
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

export interface DailyFrontVolumePoint {
  date: string;
  label: string;
  totalM3: number;
  [frenteNome: string]: string | number;
}

export interface EquipmentHourmeterPoint {
  equipamento: string;
  horasTrabalhadas: number;
  horimetroInicialMin: number | null;
  horimetroFinalMax: number | null;
  lancamentos: number;
  frentes: string[];
  valorTotal: number;
}

export interface DailyEquipmentHoursPoint {
  date: string;
  label: string;
  horasTotais: number;
  equipamentosCount: number;
}

export interface OperationalAnalytics {
  totalRdos: number;
  totalVolumeM3: number;
  totalAreaM2: number;
  totalUnidadesUN: number;
  totalHorasHT: number;
  equipamentosAtivos: number;
  frenteLider: FrontVolumePoint | null;
  equipamentoLider: EquipmentHourmeterPoint | null;
  volumePorFrente: FrontVolumePoint[];
  frentesNomes: string[];
  evolucaoVolumePorFrente: DailyFrontVolumePoint[];
  horimetroPorEquipamento: EquipmentHourmeterPoint[];
  evolucaoHorasFrota: DailyEquipmentHoursPoint[];
}

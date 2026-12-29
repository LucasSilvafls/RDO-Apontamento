import {
  formatBRL,
  formatDateBR,
  formatFormulaSummary,
  formatNumberBR,
} from './calculations';
import type {
  AdminActivity,
  AdminDashboardMetrics,
  AdminRdoDetail,
  CalculationType,
  UnitMeasure,
} from './types';

const STATUS_LABEL: Record<string, string> = {
  pendente: 'Pendente',
  conferido: 'Conferido',
  aprovado: 'Aprovado',
};

/**
 * Exportação real em Excel (.xlsx) com aba de Resumo do Período e aba de Detalhamento de Itens
 */
export async function exportRdosToExcel(
  rdos: AdminRdoDetail[],
  metrics: AdminDashboardMetrics,
  periodLabel: string
): Promise<void> {
  const XLSX = await import('xlsx');
  const wb = XLSX.utils.book_new();

  // Aba 1: Resumo do Período
  const resumoRows: Array<Record<string, string | number>> = [
    { Indicador: 'Empresa / Contrato', Valor: 'Casagrande — Contrato Arauco (Proposta 11.136 Rev 006)' },
    { Indicador: 'Período Filtrado', Valor: periodLabel },
    { Indicador: 'Base Tarifária Oficial', Valor: 'Preço 1,50%' },
    { Indicador: 'Produção Total (R$)', Valor: metrics.producaoTotal },
    { Indicador: 'Total de RDOs', Valor: metrics.totalRdos },
    { Indicador: 'Atividades Realizadas', Valor: metrics.totalAtividades },
    { Indicador: 'Dias Produtivos', Valor: metrics.diasProdutivos },
    { Indicador: 'RDOs Pendentes', Valor: metrics.pendentesCount },
    { Indicador: 'RDOs Conferidos', Valor: metrics.conferidosCount },
    { Indicador: 'RDOs Aprovados', Valor: metrics.aprovadosCount },
    { Indicador: '--- TOTAIS POR UNIDADE ---', Valor: '' },
    ...Object.entries(metrics.totaisPorUnidade)
      .filter(([, qty]) => qty > 0)
      .map(([unit, qty]) => ({
        Indicador: `Total ${unit}`,
        Valor: qty,
      })),
    { Indicador: '--- COMPARAÇÃO POR ENCARREGADO ---', Valor: '' },
    ...metrics.comparacaoEncarregados.map((f) => ({
      Indicador: `${f.nome} (${f.diasProdutivos} dias / ${f.atividades} ativ.)`,
      Valor: f.valor,
    })),
  ];

  const wsResumo = XLSX.utils.json_to_sheet(resumoRows);
  wsResumo['!cols'] = [{ wch: 46 }, { wch: 42 }];
  XLSX.utils.book_append_sheet(wb, wsResumo, 'Resumo do Período');

  // Aba 2: Detalhamento de Itens
  const detailRows: Array<Record<string, string | number>> = [];
  for (const rdo of rdos) {
    for (const item of rdo.itens) {
      detailRows.push({
        'Data RDO': formatDateBR(rdo.data_rdo),
        Empresa: rdo.empresa,
        'Frente Construtiva': rdo.frente_nome,
        Fazenda: rdo.fazenda_nome,
        Encarregado: rdo.encarregado_nome,
        'Técnico Arauco': rdo.tecnico_nome,
        'TST CG': rdo.tst_nome,
        'Código SAP': item.codigo_sap,
        'Atividade (Campo)': item.nome_amigavel,
        'Descrição Técnica SAP': item.nome_tecnico_sap,
        Medida: item.unidade,
        'Fórmula / Memória': formatFormulaSummary(item, item.tipo_calculo, item.unidade),
        Quantidade: item.quantidade_calculada,
        'Preço 1,50% (R$)': item.preco_1_50,
        'Total R$': item.valor_total_1_50,
        Talhão: item.talhao || '—',
        Trecho: item.trecho || '—',
        Equipamentos: item.equipamentos || '—',
        DMT: item.dmt || '—',
        Observação: item.observacao || '',
        Status: STATUS_LABEL[rdo.status_conferencia] || rdo.status_conferencia,
        'Editado ADM': item.editado_por_adm ? 'Sim' : 'Não',
      });
    }
  }

  const wsDetail = XLSX.utils.json_to_sheet(
    detailRows.length > 0
      ? detailRows
      : [{ Mensagem: 'Nenhum item encontrado no período selecionado.' }]
  );
  wsDetail['!cols'] = [
    { wch: 12 },
    { wch: 14 },
    { wch: 22 },
    { wch: 20 },
    { wch: 18 },
    { wch: 16 },
    { wch: 16 },
    { wch: 12 },
    { wch: 32 },
    { wch: 34 },
    { wch: 9 },
    { wch: 28 },
    { wch: 12 },
    { wch: 16 },
    { wch: 16 },
    { wch: 10 },
    { wch: 24 },
    { wch: 18 },
    { wch: 14 },
    { wch: 26 },
    { wch: 12 },
    { wch: 12 },
  ];
  XLSX.utils.book_append_sheet(wb, wsDetail, 'Detalhamento de Itens');

  const stamp = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `Casagrande_RDO_Arauco_${stamp}.xlsx`);
}

/**
 * Exportação real em PDF (jspdf + jspdf-autotable)
 */
export async function exportRdosToPdf(
  rdos: AdminRdoDetail[],
  metrics: AdminDashboardMetrics,
  periodLabel: string,
  customTitle?: string
): Promise<void> {
  const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });

  // Cabeçalho institucional Casagrande
  doc.setFillColor(20, 34, 28); // #14221C
  doc.rect(0, 0, 297, 26, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('CASAGRANDE — RELATÓRIO DIÁRIO DE OBRA (RDO)', 14, 11);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(
    `Contrato Arauco • Proposta 11.136 Rev 006 • Base Oficial: Preço 1,50% • ${customTitle || periodLabel}`,
    14,
    18
  );
  doc.text(`Emitido em ${new Date().toLocaleString('pt-BR')}`, 283, 18, { align: 'right' });

  // Resumo numérico
  doc.setTextColor(19, 26, 22);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text(`Produção Total (1,50%): ${formatBRL(metrics.producaoTotal)}`, 14, 34);
  doc.setFont('helvetica', 'normal');
  doc.text(
    `RDOs: ${metrics.totalRdos}   |   Atividades: ${metrics.totalAtividades}   |   Dias Produtivos: ${metrics.diasProdutivos}`,
    105,
    34
  );

  // Resumo por unidade
  const unitPairs = Object.entries(metrics.totaisPorUnidade)
    .filter(([, q]) => q > 0)
    .map(([u, q]) => `${u}: ${formatNumberBR(q, 2)}`);
  if (unitPairs.length > 0) {
    doc.setFontSize(8.5);
    doc.setTextColor(82, 96, 88);
    doc.text(`Totais por Unidade: ${unitPairs.join('  •  ')}`, 14, 40);
  }

  // Tabela detalhada
  const bodyRows: Array<Array<string>> = [];
  for (const rdo of rdos) {
    for (const item of rdo.itens) {
      bodyRows.push([
        formatDateBR(rdo.data_rdo),
        rdo.encarregado_nome,
        rdo.fazenda_nome,
        item.codigo_sap,
        item.nome_amigavel,
        formatFormulaSummary(item, item.tipo_calculo, item.unidade),
        `${item.talhao || '—'} / ${item.trecho || '—'}`,
        item.equipamentos || '—',
        formatBRL(item.preco_1_50),
        formatBRL(item.valor_total_1_50),
        STATUS_LABEL[rdo.status_conferencia] || rdo.status_conferencia,
      ]);
    }
  }

  autoTable(doc, {
    startY: 45,
    head: [
      [
        'Data',
        'Encarregado',
        'Fazenda',
        'SAP',
        'Atividade',
        'Memória / Qtd',
        'Talhão / Trecho',
        'Equip.',
        'Unit. 1,50%',
        'Total R$',
        'Status',
      ],
    ],
    body: bodyRows.length > 0 ? bodyRows : [['—', 'Nenhum lançamento no período.', '', '', '', '', '', '', '', '', '']],
    styles: {
      fontSize: 7.5,
      cellPadding: 2.2,
      textColor: [19, 26, 22],
    },
    headStyles: {
      fillColor: [27, 94, 63], // #1B5E3F
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    alternateRowStyles: {
      fillColor: [247, 248, 246],
    },
    columnStyles: {
      3: { fontStyle: 'bold' },
      8: { halign: 'right' },
      9: { halign: 'right', fontStyle: 'bold' },
    },
  });

  const stamp = new Date().toISOString().slice(0, 10);
  doc.save(`Casagrande_RDO_Relatorio_${stamp}.pdf`);
}

function normalizeUnit(raw: string): UnitMeasure {
  const clean = raw.trim().toUpperCase();
  if (clean === 'UM' || clean === 'UN' || clean === 'UNID') return 'UN';
  if (clean === 'M2' || clean === 'M²') return 'M²';
  if (clean === 'M3' || clean === 'M³') return 'M³';
  if (clean === 'HT') return 'HT';
  if (clean === 'HD') return 'HD';
  if (clean === 'KM') return 'KM';
  if (clean === 'DIARIA' || clean === 'DIÁRIA' || clean === 'DIA') return 'DIÁRIA';
  return 'UN';
}

function inferCalcType(unit: UnitMeasure, rawType?: string): CalculationType {
  const t = (rawType || '').trim().toLowerCase();
  if (t === 'volume' || t === 'area' || t === 'hourmeter' || t === 'unit_batch' || t === 'direct') {
    return t;
  }
  if (unit === 'M³') return 'volume';
  if (unit === 'M²') return 'area';
  if (unit === 'HT' || unit === 'HD') return 'hourmeter';
  if (unit === 'UN') return 'unit_batch';
  return 'direct';
}

function parseBrazilianNumber(raw: unknown): number {
  if (typeof raw === 'number') return raw;
  const s = String(raw ?? '')
    .replace(/R\$/gi, '')
    .replace(/\s/g, '')
    .replace(/\.(?=\d{3}(,|$))/g, '')
    .replace(',', '.');
  const n = Number(s);
  return Number.isFinite(n) ? n : 0;
}

/**
 * Parser de planilha Excel/CSV (ex.: TARIFAS_ARAUCO.xlsx) para importação dos 111 itens no ADM.
 * Padroniza automaticamente 'UM' -> 'UN' (item 5 / 4000588).
 */
export async function parseActivitiesSpreadsheet(
  file: File
): Promise<Array<Omit<AdminActivity, 'id' | 'updated_at'>>> {
  const XLSX = await import('xlsx');
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet, { defval: '' });

  const parsed: Array<Omit<AdminActivity, 'id' | 'updated_at'>> = [];

  for (const row of rawRows) {
    const keys = Object.keys(row);
    const findVal = (patterns: string[]) => {
      const k = keys.find((key) =>
        patterns.some((p) => key.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').includes(p))
      );
      return k ? row[k] : '';
    };

    const codigoSap = String(findVal(['codigo', 'sap', 'cod'])).trim();
    const nomeTecnico = String(findVal(['tecnico', 'descricao', 'servico', 'nome_tecnico'])).trim();
    const nomeAmigavel = String(findVal(['amigavel', 'campo'])).trim() || nomeTecnico;
    const rawUnit = String(findVal(['medida', 'unidade', 'unid'])).trim();
    const rawCalc = String(findVal(['tipo_calculo', 'calculo'])).trim();
    const rawPrice = findVal(['1,50', '1.50', 'preco_1_50', 'tarifa', 'preco']);

    if (!codigoSap || !nomeTecnico) continue;

    const unidade = normalizeUnit(rawUnit);
    const tipo_calculo = inferCalcType(unidade, rawCalc);
    const preco_1_50 = parseBrazilianNumber(rawPrice);

    parsed.push({
      codigo_sap: codigoSap,
      nome_amigavel: nomeAmigavel,
      nome_tecnico_sap: nomeTecnico,
      unidade,
      tipo_calculo,
      grupo_dmt: nomeTecnico.toUpperCase().includes('DMT') ? 'transporte_solos' : null,
      dmt_faixa: null,
      preco_1_50,
      ativo: true,
    });
  }

  return parsed;
}

import type jsPDF from 'jspdf';
import {
  formatBRL,
  formatDateBR,
  formatNumberBR,
  roundTo,
} from './calculations';
import type {
  AdminDashboardMetrics,
  AdminRdoDetail,
  UnitMeasure,
} from './types';

export type RgbColor = [number, number, number];

export interface PdfExportOptions {
  filterSummary?: string;
  logoDataUrl?: string | null;
}

export interface PdfForemanSeriesItem {
  encarregadoId: string;
  nome: string;
  valor: number;
  sharePct: number;
  diasProdutivos: number;
  atividades: number;
  rdos: number;
  color: RgbColor;
}

export interface PdfDailyScheduleSegment {
  encarregadoId: string;
  nome: string;
  count: number;
  color: RgbColor;
}

export interface PdfDailySchedulePoint {
  date: string;
  label: string;
  totalAtividades: number;
  valorTotal: number;
  segments: PdfDailyScheduleSegment[];
}

export interface PdfActivityTableRow {
  data: string;
  encarregado: string;
  fazenda: string;
  atividade: string;
  valorUnitario: number;
  valorTotal: number;
  valorUnitarioFormatado: string;
  valorTotalFormatado: string;
}

export interface PdfReportData {
  periodLabel: string;
  customTitle?: string;
  filterSummary?: string;
  producaoTotal: number;
  totalAtividades: number;
  totalRdos: number;
  diasProdutivos: number;
  mediaDiariaValor: number;
  ticketMedioAtividade: number;
  mediaAtividadesPorDia: number;
  fazendasDistintas: number;
  statusSummary: {
    aprovados: number;
    conferidos: number;
    pendentes: number;
    total: number;
    aprovadosPct: number;
    conferidosPct: number;
    pendentesPct: number;
  };
  unitTotals: Array<{ unit: UnitMeasure; quantidade: number }>;
  dailyRevenue: Array<{
    date: string;
    label: string;
    valor: number;
    atividades: number;
  }>;
  peakRevenueDay: { label: string; valor: number } | null;
  foremanComparison: PdfForemanSeriesItem[];
  dailySchedule: PdfDailySchedulePoint[];
  scheduleLegend: Array<{
    encarregadoId: string;
    nome: string;
    color: RgbColor;
  }>;
  peakActivityDay: { label: string; totalAtividades: number } | null;
  topActivities: Array<{
    nome: string;
    valorTotal: number;
    sharePct: number;
  }>;
  tableRows: PdfActivityTableRow[];
}

// ============================================================================
// Design Tokens — Casagrande Executive Palette
// ============================================================================
const COLORS = {
  evergreenDeep: [4, 40, 23] as RgbColor, // #042817
  evergreenCard: [4, 51, 29] as RgbColor, // #04331D
  forestPrimary: [8, 102, 58] as RgbColor, // #08663A
  forestMid: [22, 128, 76] as RgbColor, // #16804C
  limeAccent: [163, 198, 40] as RgbColor, // #A3C628
  limeSoft: [205, 227, 124] as RgbColor, // #CDE37C
  limeDark: [130, 166, 28] as RgbColor, // #82A61C
  blueStatus: [30, 90, 168] as RgbColor, // #1E5AA8
  amberStatus: [194, 106, 18] as RgbColor, // #C26A12
  inkPrimary: [15, 31, 23] as RgbColor, // #0F1F17
  inkSecondary: [77, 97, 86] as RgbColor, // #4D6156
  inkMuted: [112, 130, 120] as RgbColor, // #708278
  white: [255, 255, 255] as RgbColor,
  whiteSoft: [184, 209, 196] as RgbColor, // #B8D1C4
  cardDividerDark: [24, 78, 52] as RgbColor, // #184E34
  surfacePage: [250, 252, 251] as RgbColor, // #FAFCFB
  surfaceSubtle: [245, 248, 246] as RgbColor, // #F5F8F6
  surfaceTotal: [235, 244, 239] as RgbColor, // #EBF4EF
  trackBg: [235, 241, 237] as RgbColor, // #EBF1ED
  borderLight: [219, 229, 223] as RgbColor, // #DBE5DF
  dividerLight: [234, 240, 236] as RgbColor, // #EAF0EC
  gridLine: [230, 237, 233] as RgbColor, // #E6EDE9
  axisLine: [196, 210, 202] as RgbColor, // #C4D2CA
};

const SERIES_PALETTE: RgbColor[] = [
  [8, 102, 58], // Forest Primary
  [140, 184, 40], // Casagrande Lime
  [30, 90, 168], // Executive Blue
  [194, 106, 18], // Warm Amber
  [38, 135, 118], // Deep Teal
  [100, 116, 139], // Slate (also used for "Outros")
];

const ORDERED_UNITS: UnitMeasure[] = ['M³', 'M²', 'UN', 'HT', 'HD', 'KM', 'DIÁRIA'];

const PAGE_W = 297;
const PAGE_H = 210;
const MARGIN_X = 12;
const CONTENT_W = PAGE_W - MARGIN_X * 2; // 273mm

const MAX_FOREMAN_SERIES = 5;

/**
 * Normaliza caracteres especiais de espaço (NBSP) para garantir largura exata no jsPDF.
 */
export function sanitizePdfText(value: string): string {
  return value.replace(/\u00A0/g, ' ').replace(/\u202F/g, ' ');
}

export function formatBRLPdf(value: number): string {
  return sanitizePdfText(formatBRL(Number.isFinite(value) ? value : 0));
}

export function formatCompactBRL(value: number): string {
  if (!Number.isFinite(value) || value === 0) return 'R$ 0';
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs >= 1_000_000) {
    const m = abs / 1_000_000;
    const formatted = Number.isInteger(m) ? String(m) : m.toFixed(1).replace('.', ',');
    return `${sign}R$ ${formatted}M`;
  }
  if (abs >= 10_000) {
    const k = roundTo(abs / 1_000, 1);
    const formatted = Number.isInteger(k) ? String(k) : k.toFixed(1).replace('.', ',');
    return `${sign}R$ ${formatted}k`;
  }
  if (abs >= 1_000) {
    const k = roundTo(abs / 1_000, 1);
    const formatted = Number.isInteger(k) ? String(k) : k.toFixed(1).replace('.', ',');
    return `${sign}R$ ${formatted}k`;
  }
  return `${sign}R$ ${Math.round(abs)}`;
}

/**
 * Calcula teto limpo de eixo numérico para gráficos (divisível por 4 para ticks exatos).
 */
export function computeNiceAxisMax(maxVal: number, integerOnly = false): number {
  if (!Number.isFinite(maxVal) || maxVal <= 0) return integerOnly ? 4 : 1000;
  if (integerOnly) {
    if (maxVal <= 4) return 4;
    if (maxVal <= 8) return 8;
    const step = Math.ceil(maxVal / 4);
    const niceStep =
      step <= 2 ? 2 : step <= 5 ? 5 : Math.ceil(step / 5) * 5;
    return niceStep * 4;
  }
  const magnitude = Math.pow(10, Math.floor(Math.log10(maxVal)));
  const normalized = maxVal / magnitude;
  const candidates = [1.2, 1.6, 2.0, 2.4, 2.8, 3.2, 4.0, 4.8, 6.0, 8.0, 10.0];
  const niceNorm = candidates.find((c) => normalized <= c) ?? 10.0;
  return roundTo(niceNorm * magnitude, 2);
}

/**
 * Constrói o modelo de dados consolidado para o relatório PDF preservando 100% da precisão
 * financeira e operacional já computada pela aplicação.
 */
export function buildPdfReportData(
  rdos: AdminRdoDetail[],
  metrics: AdminDashboardMetrics,
  periodLabel: string,
  customTitle?: string,
  filterSummary?: string
): PdfReportData {
  const producaoTotal = roundTo(metrics.producaoTotal, 2);
  const totalAtividades = metrics.totalAtividades;
  const totalRdos = metrics.totalRdos;
  const diasProdutivos = metrics.diasProdutivos;

  const mediaDiariaValor =
    diasProdutivos > 0 ? roundTo(producaoTotal / diasProdutivos, 2) : 0;
  const ticketMedioAtividade =
    totalAtividades > 0 ? roundTo(producaoTotal / totalAtividades, 2) : 0;
  const mediaAtividadesPorDia =
    diasProdutivos > 0 ? roundTo(totalAtividades / diasProdutivos, 1) : 0;

  const farmsSet = new Set<string>();
  for (const rdo of rdos) {
    if (rdo.itens.length > 0 && rdo.fazenda_nome && rdo.fazenda_nome !== '—') {
      farmsSet.add(rdo.fazenda_nome);
    }
  }
  if (farmsSet.size === 0) {
    for (const rdo of rdos) {
      if (rdo.fazenda_nome && rdo.fazenda_nome !== '—') {
        farmsSet.add(rdo.fazenda_nome);
      }
    }
  }

  const totalStatus =
    metrics.aprovadosCount + metrics.conferidosCount + metrics.pendentesCount;
  const aprovadosPct =
    totalStatus > 0 ? Math.round((metrics.aprovadosCount / totalStatus) * 100) : 0;
  const conferidosPct =
    totalStatus > 0 ? Math.round((metrics.conferidosCount / totalStatus) * 100) : 0;
  const pendentesPct =
    totalStatus > 0 ? Math.max(0, 100 - aprovadosPct - conferidosPct) : 0;

  const unitTotals = ORDERED_UNITS.map((unit) => ({
    unit,
    quantidade: metrics.totaisPorUnidade[unit] ?? 0,
  })).filter((entry) => entry.quantidade > 0);

  // Evolução diária do faturamento (ordem cronológica)
  const dailyRevenue = [...metrics.evolucaoDiaria].sort((a, b) =>
    a.date.localeCompare(b.date)
  );
  let peakRevenueDay: { label: string; valor: number } | null = null;
  for (const point of dailyRevenue) {
    if (!peakRevenueDay || point.valor > peakRevenueDay.valor) {
      peakRevenueDay = { label: point.label, valor: point.valor };
    }
  }

  // Comparação entre encarregados (top 5 + agrupamento "Outros" se exceder 6)
  const rawForemen = [...metrics.comparacaoEncarregados].sort(
    (a, b) => b.valor - a.valor
  );
  const foremanComparison: PdfForemanSeriesItem[] = [];
  const foremanColorMap = new Map<string, { bucketId: string; nome: string; color: RgbColor }>();

  if (rawForemen.length <= MAX_FOREMAN_SERIES + 1) {
    rawForemen.forEach((f, idx) => {
      const color = SERIES_PALETTE[idx % SERIES_PALETTE.length];
      const sharePct =
        producaoTotal > 0 ? roundTo((f.valor / producaoTotal) * 100, 1) : 0;
      foremanComparison.push({
        encarregadoId: f.encarregadoId,
        nome: f.nome,
        valor: f.valor,
        sharePct,
        diasProdutivos: f.diasProdutivos,
        atividades: f.atividades,
        rdos: f.rdos,
        color,
      });
      foremanColorMap.set(f.encarregadoId, {
        bucketId: f.encarregadoId,
        nome: f.nome,
        color,
      });
    });
  } else {
    const top = rawForemen.slice(0, MAX_FOREMAN_SERIES);
    const rest = rawForemen.slice(MAX_FOREMAN_SERIES);
    top.forEach((f, idx) => {
      const color = SERIES_PALETTE[idx % SERIES_PALETTE.length];
      const sharePct =
        producaoTotal > 0 ? roundTo((f.valor / producaoTotal) * 100, 1) : 0;
      foremanComparison.push({
        encarregadoId: f.encarregadoId,
        nome: f.nome,
        valor: f.valor,
        sharePct,
        diasProdutivos: f.diasProdutivos,
        atividades: f.atividades,
        rdos: f.rdos,
        color,
      });
      foremanColorMap.set(f.encarregadoId, {
        bucketId: f.encarregadoId,
        nome: f.nome,
        color,
      });
    });

    const otherColor = SERIES_PALETTE[5];
    const otherLabel = `Outros (${rest.length})`;
    const otherValor = roundTo(
      rest.reduce((acc, f) => acc + f.valor, 0),
      2
    );
    const otherAtividades = rest.reduce((acc, f) => acc + f.atividades, 0);
    const otherRdos = rest.reduce((acc, f) => acc + f.rdos, 0);
    const otherDays = new Set<string>();
    const restIds = new Set(rest.map((f) => f.encarregadoId));
    for (const rdo of rdos) {
      if (restIds.has(rdo.encarregado_id) && rdo.itens.length > 0) {
        otherDays.add(rdo.data_rdo);
      }
    }

    foremanComparison.push({
      encarregadoId: '__outros__',
      nome: otherLabel,
      valor: otherValor,
      sharePct: producaoTotal > 0 ? roundTo((otherValor / producaoTotal) * 100, 1) : 0,
      diasProdutivos: otherDays.size,
      atividades: otherAtividades,
      rdos: otherRdos,
      color: otherColor,
    });

    for (const f of rest) {
      foremanColorMap.set(f.encarregadoId, {
        bucketId: '__outros__',
        nome: otherLabel,
        color: otherColor,
      });
    }
  }

  // Escalonamento/distribuição das atividades ao longo dos dias (por encarregado)
  const dayBucketMap = new Map<
    string,
    {
      totalAtividades: number;
      valorTotal: number;
      byBucket: Map<string, number>;
    }
  >();

  for (const rdo of rdos) {
    const entry = dayBucketMap.get(rdo.data_rdo) ?? {
      totalAtividades: 0,
      valorTotal: 0,
      byBucket: new Map<string, number>(),
    };
    const count = rdo.itens.length;
    entry.totalAtividades += count;
    entry.valorTotal = roundTo(entry.valorTotal + rdo.valor_total_rdo, 2);

    const mapped = foremanColorMap.get(rdo.encarregado_id);
    const bucketId = mapped ? mapped.bucketId : rdo.encarregado_id;
    if (count > 0) {
      entry.byBucket.set(bucketId, (entry.byBucket.get(bucketId) ?? 0) + count);
    }
    dayBucketMap.set(rdo.data_rdo, entry);
  }

  const orderedBuckets = foremanComparison.map((f) => ({
    encarregadoId: f.encarregadoId,
    nome: f.nome,
    color: f.color,
  }));

  const dailySchedule: PdfDailySchedulePoint[] = Array.from(dayBucketMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, info]) => {
      const segments: PdfDailyScheduleSegment[] = [];
      for (const bucket of orderedBuckets) {
        const count = info.byBucket.get(bucket.encarregadoId) ?? 0;
        if (count > 0) {
          segments.push({
            encarregadoId: bucket.encarregadoId,
            nome: bucket.nome,
            count,
            color: bucket.color,
          });
        }
      }
      return {
        date,
        label: formatDateBR(date).slice(0, 5),
        totalAtividades: info.totalAtividades,
        valorTotal: info.valorTotal,
        segments,
      };
    });

  let peakActivityDay: { label: string; totalAtividades: number } | null = null;
  for (const day of dailySchedule) {
    if (!peakActivityDay || day.totalAtividades > peakActivityDay.totalAtividades) {
      peakActivityDay = { label: day.label, totalAtividades: day.totalAtividades };
    }
  }

  const topActivities = metrics.topAtividades.slice(0, 5).map((act) => ({
    nome: act.nomeAmigavel,
    valorTotal: act.valorTotal,
    sharePct:
      producaoTotal > 0 ? roundTo((act.valorTotal / producaoTotal) * 100, 1) : 0,
  }));

  // Listagem detalhada no formato resumido (estritamente 6 colunas)
  const tableRows: PdfActivityTableRow[] = [];
  for (const rdo of rdos) {
    for (const item of rdo.itens) {
      tableRows.push({
        data: formatDateBR(rdo.data_rdo),
        encarregado: sanitizePdfText(rdo.encarregado_nome),
        fazenda: sanitizePdfText(rdo.fazenda_nome),
        atividade: sanitizePdfText(item.nome_amigavel),
        valorUnitario: item.preco_1_50,
        valorTotal: item.valor_total_1_50,
        valorUnitarioFormatado: formatBRLPdf(item.preco_1_50),
        valorTotalFormatado: formatBRLPdf(item.valor_total_1_50),
      });
    }
  }

  return {
    periodLabel: sanitizePdfText(periodLabel),
    customTitle: customTitle ? sanitizePdfText(customTitle) : undefined,
    filterSummary: filterSummary ? sanitizePdfText(filterSummary) : undefined,
    producaoTotal,
    totalAtividades,
    totalRdos,
    diasProdutivos,
    mediaDiariaValor,
    ticketMedioAtividade,
    mediaAtividadesPorDia,
    fazendasDistintas: farmsSet.size,
    statusSummary: {
      aprovados: metrics.aprovadosCount,
      conferidos: metrics.conferidosCount,
      pendentes: metrics.pendentesCount,
      total: totalStatus,
      aprovadosPct,
      conferidosPct,
      pendentesPct,
    },
    unitTotals,
    dailyRevenue,
    peakRevenueDay,
    foremanComparison,
    dailySchedule,
    scheduleLegend: orderedBuckets,
    peakActivityDay,
    topActivities,
    tableRows,
  };
}

// ============================================================================
// Auxiliares de Tipografia e Geometria Vetorial no jsPDF
// ============================================================================
function truncateToWidth(doc: jsPDF, text: string, maxWidth: number): string {
  const clean = sanitizePdfText(text);
  if (doc.getTextWidth(clean) <= maxWidth) return clean;
  const suffix = '...';
  let end = clean.length;
  while (end > 1 && doc.getTextWidth(clean.slice(0, end) + suffix) > maxWidth) {
    end -= 1;
  }
  return clean.slice(0, Math.max(1, end)).trimEnd() + suffix;
}

function fitFontSize(
  doc: jsPDF,
  text: string,
  maxWidth: number,
  startSize: number,
  minSize: number
): number {
  let size = startSize;
  doc.setFontSize(size);
  while (size > minSize && doc.getTextWidth(text) > maxWidth) {
    size = roundTo(size - 0.5, 1);
    doc.setFontSize(size);
  }
  return size;
}

function drawCardFrame(
  doc: jsPDF,
  x: number,
  y: number,
  w: number,
  h: number,
  fill: RgbColor = COLORS.white,
  border: RgbColor = COLORS.borderLight
): void {
  doc.setFillColor(...fill);
  doc.setDrawColor(...border);
  doc.setLineWidth(0.28);
  doc.roundedRect(x, y, w, h, 2.4, 2.4, 'FD');
}

function setDashedLine(doc: jsPDF, pattern: number[]): void {
  const dashedDoc = doc as jsPDF & {
    setLineDashPattern?: (dashArray: number[], dashPhase: number) => jsPDF;
  };
  if (typeof dashedDoc.setLineDashPattern === 'function') {
    dashedDoc.setLineDashPattern(pattern, 0);
  }
}

let cachedLogoDataUrl: string | null | undefined;

async function resolveBrowserLogoDataUrl(): Promise<string | null> {
  if (cachedLogoDataUrl !== undefined) return cachedLogoDataUrl;
  if (typeof window === 'undefined' || typeof fetch === 'undefined') {
    return null;
  }
  try {
    const response = await fetch('/assets/casagrande-logo-dark.png');
    if (!response.ok) {
      cachedLogoDataUrl = null;
      return null;
    }
    const blob = await response.blob();
    const dataUrl = await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () =>
        resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
    cachedLogoDataUrl = dataUrl;
    return dataUrl;
  } catch {
    cachedLogoDataUrl = null;
    return null;
  }
}

// ============================================================================
// Renderização das Seções do PDF
// ============================================================================
function drawExecutiveHeader(
  doc: jsPDF,
  data: PdfReportData,
  logoDataUrl: string | null,
  emittedAt: string
): void {
  // Fundo Evergreen institucional
  doc.setFillColor(...COLORS.evergreenDeep);
  doc.rect(0, 0, PAGE_W, 21, 'F');

  // Filete Lima Casagrande
  doc.setFillColor(...COLORS.limeAccent);
  doc.rect(0, 21, PAGE_W, 1.1, 'F');

  let titleX = MARGIN_X;
  if (logoDataUrl) {
    try {
      // Proporção original da logo: 275 x 66 (4.167:1)
      doc.addImage(logoDataUrl, 'PNG', MARGIN_X, 6.1, 34, 8.2, undefined, 'FAST');
      doc.setDrawColor(255, 255, 255);
      doc.setLineWidth(0.2);
      doc.setDrawColor(50, 92, 70);
      doc.line(MARGIN_X + 37.5, 5.2, MARGIN_X + 37.5, 15.8);
      titleX = MARGIN_X + 41.5;
    } catch {
      titleX = MARGIN_X;
    }
  } else {
    // Marca tipográfica vetorial de fallback
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(...COLORS.limeAccent);
    doc.text('CASAGRANDE', MARGIN_X, 11);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(...COLORS.whiteSoft);
    doc.text('TRANSPORTES E LOCAÇÕES', MARGIN_X, 15.2);
    doc.setDrawColor(50, 92, 70);
    doc.setLineWidth(0.25);
    doc.line(MARGIN_X + 37.5, 5.2, MARGIN_X + 37.5, 15.8);
    titleX = MARGIN_X + 41.5;
  }

  // Título e subtítulo executivo
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12.2);
  doc.setTextColor(...COLORS.white);
  doc.text('RELATÓRIO EXECUTIVO DE PRODUÇÃO (RDO)', titleX, 10.2);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.6);
  doc.setTextColor(...COLORS.whiteSoft);
  doc.text(
    'Contrato Arauco · Proposta 11.136 Rev 006 · Base Oficial: Preço 1,50%',
    titleX,
    15.3
  );

  // Metadados à direita
  const rightX = PAGE_W - MARGIN_X;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.4);
  doc.setTextColor(...COLORS.whiteSoft);
  doc.text(`Emitido em ${emittedAt}`, rightX, 9.6, { align: 'right' });

  const contextText = data.customTitle || data.filterSummary || data.periodLabel;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.8);
  doc.setTextColor(...COLORS.limeSoft);
  const clippedContext = truncateToWidth(doc, contextText, 92);
  doc.text(clippedContext, rightX, 15.3, { align: 'right' });
}

function drawContinuationHeader(
  doc: jsPDF,
  data: PdfReportData
): void {
  doc.setFillColor(...COLORS.evergreenDeep);
  doc.rect(0, 0, PAGE_W, 13, 'F');
  doc.setFillColor(...COLORS.limeAccent);
  doc.rect(0, 13, PAGE_W, 0.9, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...COLORS.white);
  doc.text('CASAGRANDE — DETALHAMENTO DAS ATIVIDADES (RDO)', MARGIN_X, 8.3);

  const summaryRight = `${data.periodLabel}  ·  ${formatNumberBR(data.totalAtividades, 0)} atividade(s)  ·  ${formatBRLPdf(data.producaoTotal)}`;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...COLORS.limeSoft);
  doc.text(
    truncateToWidth(doc, summaryRight, 135),
    PAGE_W - MARGIN_X,
    8.3,
    { align: 'right' }
  );
}

function drawKpiCards(doc: jsPDF, data: PdfReportData, startY: number): void {
  const gap = 4;
  const cardW = (CONTENT_W - gap * 3) / 4; // 65.25mm
  const cardH = 28;
  const padX = 4.2;
  const innerW = cardW - padX * 2; // 56.85mm

  // -------------------------------------------------------------------------
  // Card 1: Data / Período Filtrado
  // -------------------------------------------------------------------------
  const c1X = MARGIN_X;
  drawCardFrame(doc, c1X, startY, cardW, cardH);
  doc.setFillColor(...COLORS.forestPrimary);
  doc.roundedRect(c1X + padX, startY + 2.5, 12, 1.1, 0.5, 0.5, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.6);
  doc.setTextColor(...COLORS.inkMuted);
  doc.text('PERÍODO FILTRADO', c1X + padX, startY + 7.4);

  const compactPeriod = data.periodLabel.replace(/\s+até\s+/i, ' a ');
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...COLORS.inkPrimary);
  const periodStartSize = compactPeriod.length <= 12 ? 14 : 11.2;
  fitFontSize(doc, compactPeriod, innerW, periodStartSize, 8.5);
  doc.text(compactPeriod, c1X + padX, startY + 15.2);

  doc.setDrawColor(...COLORS.dividerLight);
  doc.setLineWidth(0.22);
  doc.line(c1X + padX, startY + 19.6, c1X + cardW - padX, startY + 19.6);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.1);
  doc.setTextColor(...COLORS.inkSecondary);
  const c1Foot = `${data.diasProdutivos} dia(s) produtivo(s) · ${data.totalRdos} RDO(s)`;
  doc.text(truncateToWidth(doc, c1Foot, innerW), c1X + padX, startY + 24.4);

  // -------------------------------------------------------------------------
  // Card 2: Valor Total (Âncora Focal Evergreen)
  // -------------------------------------------------------------------------
  const c2X = MARGIN_X + (cardW + gap);
  drawCardFrame(doc, c2X, startY, cardW, cardH, COLORS.evergreenCard, COLORS.evergreenCard);
  doc.setFillColor(...COLORS.limeAccent);
  doc.roundedRect(c2X + padX, startY + 2.5, 14, 1.1, 0.5, 0.5, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.6);
  doc.setTextColor(...COLORS.limeSoft);
  doc.text('VALOR TOTAL (PREÇO 1,50%)', c2X + padX, startY + 7.4);

  const totalText = formatBRLPdf(data.producaoTotal);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...COLORS.white);
  fitFontSize(doc, totalText, innerW, 15.5, 10.5);
  doc.text(totalText, c2X + padX, startY + 15.6);

  doc.setDrawColor(...COLORS.cardDividerDark);
  doc.setLineWidth(0.25);
  doc.line(c2X + padX, startY + 19.6, c2X + cardW - padX, startY + 19.6);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.1);
  doc.setTextColor(...COLORS.whiteSoft);
  const c2Foot =
    data.diasProdutivos > 0
      ? `Média/dia: ${formatBRLPdf(data.mediaDiariaValor)}`
      : 'Sem faturamento no recorte';
  doc.text(truncateToWidth(doc, c2Foot, innerW), c2X + padX, startY + 24.4);

  // -------------------------------------------------------------------------
  // Card 3: Quantidade de Atividades Realizadas
  // -------------------------------------------------------------------------
  const c3X = MARGIN_X + (cardW + gap) * 2;
  drawCardFrame(doc, c3X, startY, cardW, cardH);
  doc.setFillColor(...COLORS.limeAccent);
  doc.roundedRect(c3X + padX, startY + 2.5, 12, 1.1, 0.5, 0.5, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.6);
  doc.setTextColor(...COLORS.inkMuted);
  doc.text('ATIVIDADES REALIZADAS', c3X + padX, startY + 7.4);

  const actCountStr = sanitizePdfText(formatNumberBR(data.totalAtividades, 0));
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15.8);
  doc.setTextColor(...COLORS.inkPrimary);
  doc.text(actCountStr, c3X + padX, startY + 15.6);

  const countW = doc.getTextWidth(actCountStr);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.6);
  doc.setTextColor(...COLORS.inkSecondary);
  doc.text(
    data.totalAtividades === 1 ? 'lançamento' : 'lançamentos',
    c3X + padX + countW + 2,
    startY + 15.3
  );

  doc.setDrawColor(...COLORS.dividerLight);
  doc.setLineWidth(0.22);
  doc.line(c3X + padX, startY + 19.6, c3X + cardW - padX, startY + 19.6);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.1);
  doc.setTextColor(...COLORS.inkSecondary);
  const c3Foot =
    data.diasProdutivos > 0
      ? `Ritmo: ${sanitizePdfText(formatNumberBR(data.mediaAtividadesPorDia, 1))}/dia · ${data.fazendasDistintas} fazenda(s)`
      : 'Nenhum lançamento registrado';
  doc.text(truncateToWidth(doc, c3Foot, innerW), c3X + padX, startY + 24.4);

  // -------------------------------------------------------------------------
  // Card 4: Resumo do Consolidado (Visão rápida de fechamento)
  // -------------------------------------------------------------------------
  const c4X = MARGIN_X + (cardW + gap) * 3;
  drawCardFrame(doc, c4X, startY, cardW, cardH);
  doc.setFillColor(...COLORS.blueStatus);
  doc.roundedRect(c4X + padX, startY + 2.5, 12, 1.1, 0.5, 0.5, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.6);
  doc.setTextColor(...COLORS.inkMuted);
  doc.text('RESUMO DO CONSOLIDADO', c4X + padX, startY + 7.4);

  // Contadores de conferência em 3 mini-colunas limpas
  const statusItems: Array<{ label: string; value: number; color: RgbColor }> = [
    { label: 'Aprov.', value: data.statusSummary.aprovados, color: COLORS.forestPrimary },
    { label: 'Conf.', value: data.statusSummary.conferidos, color: COLORS.blueStatus },
    { label: 'Pend.', value: data.statusSummary.pendentes, color: COLORS.amberStatus },
  ];
  const colStep = innerW / 3;
  statusItems.forEach((st, idx) => {
    const sx = c4X + padX + idx * colStep;
    const valStr = String(st.value);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(...st.color);
    doc.text(valStr, sx, startY + 13.4);

    const vw = doc.getTextWidth(valStr);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(...COLORS.inkSecondary);
    doc.text(st.label, sx + vw + 1.1, startY + 13.2);
  });

  // Barra de progresso consolidada de fechamento
  const barY = startY + 15.6;
  const barH = 2.0;
  doc.setFillColor(...COLORS.trackBg);
  doc.roundedRect(c4X + padX, barY, innerW, barH, 0.9, 0.9, 'F');

  if (data.statusSummary.total > 0) {
    let cursorX = c4X + padX;
    const segments: Array<{ count: number; color: RgbColor }> = [
      { count: data.statusSummary.aprovados, color: COLORS.forestPrimary },
      { count: data.statusSummary.conferidos, color: COLORS.blueStatus },
      { count: data.statusSummary.pendentes, color: COLORS.amberStatus },
    ];
    for (const seg of segments) {
      if (seg.count <= 0) continue;
      const segW = (seg.count / data.statusSummary.total) * innerW;
      doc.setFillColor(...seg.color);
      doc.rect(cursorX, barY, segW, barH, 'F');
      cursorX += segW;
    }
  }

  doc.setDrawColor(...COLORS.dividerLight);
  doc.setLineWidth(0.22);
  doc.line(c4X + padX, startY + 19.6, c4X + cardW - padX, startY + 19.6);

  // Consolidado físico (principais unidades medidas) ou ticket médio
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.8);
  doc.setTextColor(...COLORS.inkSecondary);
  const unitSummary =
    data.unitTotals.length > 0
      ? data.unitTotals
          .slice(0, 3)
          .map((u) => `${u.unit}: ${sanitizePdfText(formatNumberBR(u.quantidade, 1))}`)
          .join(' · ')
      : `Ticket médio: ${formatBRLPdf(data.ticketMedioAtividade)}`;
  doc.text(truncateToWidth(doc, unitSummary, innerW), c4X + padX, startY + 24.4);
}

/**
 * Gráfico 1: Evolução do Faturamento Diário (Colunas vetoriais + Linha de Média)
 */
function drawRevenueEvolutionChart(
  doc: jsPDF,
  data: PdfReportData,
  x: number,
  y: number,
  w: number,
  h: number
): void {
  drawCardFrame(doc, x, y, w, h);

  const padX = 4.8;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.4);
  doc.setTextColor(...COLORS.inkPrimary);
  doc.text('Evolução do Faturamento Diário', x + padX, y + 6.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.9);
  doc.setTextColor(...COLORS.inkMuted);
  doc.text('Produção financeira consolidada por dia (R$ · Preço 1,50%)', x + padX, y + 10.4);

  if (data.peakRevenueDay) {
    const peakText = `Pico: ${formatBRLPdf(data.peakRevenueDay.valor)} (${data.peakRevenueDay.label})`;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(...COLORS.forestPrimary);
    doc.text(peakText, x + w - padX, y + 6.5, { align: 'right' });

    if (data.dailyRevenue.length >= 2 && data.mediaDiariaValor > 0) {
      const avgLegend = `Média/dia: ${formatBRLPdf(data.mediaDiariaValor)}`;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.6);
      doc.setTextColor(...COLORS.limeDark);
      const avgW = doc.getTextWidth(avgLegend);
      doc.text(avgLegend, x + w - padX, y + 10.4, { align: 'right' });

      doc.setDrawColor(...COLORS.limeDark);
      doc.setLineWidth(0.4);
      setDashedLine(doc, [1.3, 1.0]);
      doc.line(x + w - padX - avgW - 6.2, y + 9.6, x + w - padX - avgW - 1.6, y + 9.6);
      setDashedLine(doc, []);
    }
  }

  const series = data.dailyRevenue;
  if (series.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(...COLORS.inkMuted);
    doc.text('Sem dados de faturamento no período.', x + w / 2, y + h / 2 + 2, {
      align: 'center',
    });
    return;
  }

  const plotX = x + 19.5;
  const plotRight = x + w - 5.5;
  const plotW = plotRight - plotX;
  const plotTop = y + 16.5;
  const plotBottom = y + h - 10.5;
  const plotH = plotBottom - plotTop;

  const maxVal = Math.max(...series.map((d) => d.valor), 0);
  const niceMax = computeNiceAxisMax(maxVal, false);

  // Linhas de grade horizontais e eixo Y
  const steps = 4;
  for (let i = 0; i <= steps; i++) {
    const ratio = i / steps;
    const gy = plotBottom - ratio * plotH;
    const tickVal = niceMax * ratio;

    doc.setDrawColor(...(i === 0 ? COLORS.axisLine : COLORS.gridLine));
    doc.setLineWidth(i === 0 ? 0.3 : 0.2);
    if (i > 0) setDashedLine(doc, [1.2, 1.2]);
    else setDashedLine(doc, []);
    doc.line(plotX, gy, plotRight, gy);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.4);
    doc.setTextColor(...COLORS.inkMuted);
    doc.text(formatCompactBRL(tickVal), plotX - 2.2, gy + 1.1, { align: 'right' });
  }
  setDashedLine(doc, []);

  // Linha tracejada da média diária desenhada atrás das barras (sem sobrepor rótulos)
  const n = series.length;
  if (n >= 2 && data.mediaDiariaValor > 0 && data.mediaDiariaValor <= niceMax) {
    const avgY = plotBottom - (data.mediaDiariaValor / niceMax) * plotH;
    doc.setDrawColor(...COLORS.limeDark);
    doc.setLineWidth(0.38);
    setDashedLine(doc, [2.0, 1.5]);
    doc.line(plotX, avgY, plotRight, avgY);
    setDashedLine(doc, []);
  }

  // Barras de faturamento
  const slotW = plotW / n;
  const barW = Math.min(18, Math.max(2.6, slotW * 0.56));
  const showAllBarLabels = n <= 11 && slotW >= 10.5;
  const xTickStep = n <= 14 ? 1 : Math.ceil(n / 13);

  let peakIndex = 0;
  for (let i = 1; i < n; i++) {
    if (series[i].valor > series[peakIndex].valor) peakIndex = i;
  }

  for (let i = 0; i < n; i++) {
    const pt = series[i];
    const barH = niceMax > 0 ? Math.max(0.6, (pt.valor / niceMax) * plotH) : 0;
    const cx = plotX + i * slotW + slotW / 2;
    const bx = cx - barW / 2;
    const by = plotBottom - barH;
    const isPeak = i === peakIndex && n > 1;

    doc.setFillColor(...(isPeak ? COLORS.evergreenCard : COLORS.forestPrimary));
    const radius = Math.min(1.4, barW / 3, barH / 2);
    if (barH > 1.8) {
      doc.roundedRect(bx, by, barW, barH, radius, radius, 'F');
      // Base reta para assentar no eixo X
      doc.rect(bx, plotBottom - Math.min(radius, barH), barW, Math.min(radius, barH), 'F');
    } else {
      doc.rect(bx, by, barW, barH, 'F');
    }

    // Rótulo de valor acima da barra com fundo branco sutil para nunca colidir com linhas de grade
    if (showAllBarLabels || i === peakIndex) {
      const labelText = n === 1 ? formatBRLPdf(pt.valor) : formatCompactBRL(pt.valor);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(n === 1 ? 7.8 : 6.1);
      const lw = doc.getTextWidth(labelText);
      const labelY = Math.max(plotTop - 1.2, by - 1.6);
      doc.setFillColor(...COLORS.white);
      doc.rect(cx - lw / 2 - 0.8, labelY - 2.4, lw + 1.6, 3.0, 'F');
      doc.setTextColor(...(isPeak ? COLORS.evergreenCard : COLORS.inkPrimary));
      doc.text(labelText, cx, labelY, { align: 'center' });
    }

    // Rótulo eixo X (DD/MM)
    if (i % xTickStep === 0 || i === n - 1) {
      doc.setFont('helvetica', isPeak ? 'bold' : 'normal');
      doc.setFontSize(6.5);
      doc.setTextColor(...(isPeak ? COLORS.inkPrimary : COLORS.inkSecondary));
      doc.text(pt.label, cx, plotBottom + 4.4, { align: 'center' });
    }
  }
}

/**
 * Gráfico 2: Comparação de Desempenho entre Encarregados (Barras Horizontais Executivas)
 */
function drawForemanComparisonChart(
  doc: jsPDF,
  data: PdfReportData,
  x: number,
  y: number,
  w: number,
  h: number
): void {
  drawCardFrame(doc, x, y, w, h);

  const padX = 4.8;
  const innerW = w - padX * 2;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.4);
  doc.setTextColor(...COLORS.inkPrimary);
  doc.text('Desempenho por Encarregado', x + padX, y + 6.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.9);
  doc.setTextColor(...COLORS.inkMuted);
  doc.text('Comparativo financeiro, participação e produção', x + padX, y + 10.4);

  const foremen = data.foremanComparison;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.1);
  doc.setTextColor(...COLORS.inkSecondary);
  doc.text(
    `${foremen.length} ${foremen.length === 1 ? 'equipe' : 'equipes'}`,
    x + w - padX,
    y + 6.6,
    { align: 'right' }
  );

  if (foremen.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(...COLORS.inkMuted);
    doc.text('Sem dados de encarregados no período.', x + w / 2, y + h / 2 + 2, {
      align: 'center',
    });
    return;
  }

  const listTop = y + 13.6;
  const listBottom = y + h - 2.6;
  const availH = listBottom - listTop;
  const count = foremen.length;
  const maxVal = Math.max(...foremen.map((f) => f.valor), 1);

  const idealPitch = count <= 2 ? 17.5 : count === 3 ? 14.5 : availH / count;
  const pitch = Math.min(idealPitch, availH / count);
  const totalBlockH = pitch * count;
  const startOffsetY =
    count <= 3 ? listTop + Math.max(0, (availH - totalBlockH) / 2) : listTop;
  const barH = count <= 3 ? 3.4 : count === 4 ? 2.6 : 1.9;
  const compactMode = count >= 5;

  foremen.forEach((f, idx) => {
    const rowY = startOffsetY + idx * pitch;

    // Indicador de cor + Nome do Encarregado
    doc.setFillColor(...f.color);
    doc.roundedRect(
      x + padX,
      rowY + (compactMode ? 0.25 : 0.5),
      compactMode ? 2.0 : 2.2,
      compactMode ? 2.0 : 2.2,
      0.5,
      0.5,
      'F'
    );

    const valFormatted = formatBRLPdf(f.valor);
    const shareText = `(${sanitizePdfText(formatNumberBR(f.sharePct, 1))}%)`;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(compactMode ? 7.2 : 8.1);
    const valW = doc.getTextWidth(valFormatted);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(compactMode ? 6.0 : 6.8);
    const shareW = doc.getTextWidth(shareText);

    const maxNameW = innerW - (valW + shareW + 7.5);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(compactMode ? 7.1 : 8.0);
    doc.setTextColor(...COLORS.inkPrimary);
    doc.text(
      truncateToWidth(doc, f.nome, Math.max(20, maxNameW)),
      x + padX + 3.4,
      rowY + (compactMode ? 2.0 : 2.4)
    );

    // Valor + % à direita
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(compactMode ? 6.0 : 6.8);
    doc.setTextColor(...COLORS.inkMuted);
    doc.text(shareText, x + w - padX, rowY + (compactMode ? 2.0 : 2.35), {
      align: 'right',
    });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(compactMode ? 7.2 : 8.1);
    doc.setTextColor(...COLORS.evergreenCard);
    doc.text(
      valFormatted,
      x + w - padX - shareW - 1.4,
      rowY + (compactMode ? 2.0 : 2.4),
      { align: 'right' }
    );

    // Barra de progresso proporcional
    const barY = rowY + (compactMode ? 3.1 : 4.2);
    doc.setFillColor(...COLORS.trackBg);
    doc.roundedRect(x + padX, barY, innerW, barH, barH / 2, barH / 2, 'F');

    const fillW = Math.max(2.2, (f.valor / maxVal) * innerW);
    doc.setFillColor(...f.color);
    doc.roundedRect(x + padX, barY, Math.min(innerW, fillW), barH, barH / 2, barH / 2, 'F');

    // Legenda de produtividade abaixo da barra (compacta sem colisão com o próximo item)
    const metaY = barY + barH + (compactMode ? 2.2 : 3.3);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(compactMode ? 5.8 : 6.6);
    doc.setTextColor(...COLORS.inkMuted);
    const metaText = compactMode
      ? `${f.diasProdutivos}d · ${f.atividades} ativ. · ${f.rdos} RDO(s)`
      : `${f.diasProdutivos} dia(s) produtivo(s) · ${f.atividades} atividade(s) · ${f.rdos} RDO(s)`;
    doc.text(truncateToWidth(doc, metaText, innerW), x + padX, metaY);

    // Linha divisória sutil entre itens (exceto o último)
    if (idx < count - 1) {
      const divY = rowY + pitch - (compactMode ? 0.55 : 1.5);
      doc.setDrawColor(...COLORS.dividerLight);
      doc.setLineWidth(0.18);
      doc.line(x + padX, divY, x + w - padX, divY);
    }
  });
}

/**
 * Gráfico 3: Escalonamento e Distribuição das Atividades ao Longo dos Dias
 * - Multi-dia: Colunas empilhadas por encarregado + linha tracejada de média diária
 * - Dia único: Cadência do dia (esquerda) + Distribuição das principais atividades no dia (direita)
 */
function drawDailyActivityScheduleChart(
  doc: jsPDF,
  data: PdfReportData,
  x: number,
  y: number,
  w: number,
  h: number
): void {
  drawCardFrame(doc, x, y, w, h);

  const padX = 4.8;
  const schedule = data.dailySchedule;
  const isSingleDay = schedule.length === 1;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.4);
  doc.setTextColor(...COLORS.inkPrimary);
  doc.text(
    isSingleDay
      ? 'Distribuição das Atividades Realizadas no Dia'
      : 'Escalonamento e Distribuição das Atividades ao Longo dos Dias',
    x + padX,
    y + 6.5
  );

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.9);
  doc.setTextColor(...COLORS.inkMuted);
  doc.text(
    isSingleDay
      ? 'Volume de lançamentos por equipe e composição financeira das principais atividades'
      : 'Quantidade diária de atividades realizadas, segmentada por encarregado',
    x + padX,
    y + 10.4
  );

  // Legenda inline à direita (prioriza encarregados líderes em ordem e cabe sem cortes)
  if (!isSingleDay && data.scheduleLegend.length > 0) {
    const legendY = y + 6.5;
    let rightLimit = x + w - padX;

    // Item de média à extrema direita
    if (data.mediaAtividadesPorDia > 0) {
      const avgLegendText = `Média: ${sanitizePdfText(formatNumberBR(data.mediaAtividadesPorDia, 1))}/dia`;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.6);
      doc.setTextColor(...COLORS.inkSecondary);
      const avgW = doc.getTextWidth(avgLegendText);
      doc.text(avgLegendText, rightLimit, legendY, { align: 'right' });
      rightLimit -= avgW + 1.8;

      doc.setDrawColor(...COLORS.inkSecondary);
      doc.setLineWidth(0.35);
      setDashedLine(doc, [1.2, 1.0]);
      doc.line(rightLimit - 4.8, legendY - 0.8, rightLimit, legendY - 0.8);
      setDashedLine(doc, []);
      rightLimit -= 8.8;
    }

    // Seleciona itens na ordem de relevância (do líder ao último) garantindo que caibam
    const maxLegendSpan = rightLimit - (x + 114);
    const maxLabelWidth = data.scheduleLegend.length > 4 ? 21 : 28;
    const fittedItems: Array<{ label: string; color: RgbColor; itemW: number }> = [];
    let usedW = 0;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    for (const item of data.scheduleLegend) {
      const label = truncateToWidth(doc, item.nome, maxLabelWidth);
      const tw = doc.getTextWidth(label);
      const itemW = 3.4 + tw;
      const gapBefore = fittedItems.length > 0 ? 4.2 : 0;
      if (usedW + gapBefore + itemW > maxLegendSpan) break;
      fittedItems.push({ label, color: item.color, itemW });
      usedW += gapBefore + itemW;
    }

    let cursorX = rightLimit - usedW;
    fittedItems.forEach((entry, idx) => {
      if (idx > 0) cursorX += 4.2;
      doc.setFillColor(...entry.color);
      doc.roundedRect(cursorX, legendY - 2.0, 2.2, 2.2, 0.5, 0.5, 'F');
      doc.setTextColor(...COLORS.inkPrimary);
      doc.text(entry.label, cursorX + 3.4, legendY);
      cursorX += entry.itemW;
    });
  }

  if (schedule.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(...COLORS.inkMuted);
    doc.text('Nenhuma atividade distribuída no período selecionado.', x + w / 2, y + h / 2 + 2, {
      align: 'center',
    });
    return;
  }

  // Modo especial limpo para relatório de 1 único dia (ex.: exportação de RDO individual)
  if (isSingleDay) {
    const day = schedule[0];
    const leftW = 84;
    const divX = x + leftW;

    // Esquerda: barra empilhada do dia + resumo numérico
    const plotX = x + 14;
    const plotRight = divX - 8;
    const plotW = plotRight - plotX;
    const plotTop = y + 17;
    const plotBottom = y + h - 10;
    const plotH = plotBottom - plotTop;
    const niceMax = computeNiceAxisMax(day.totalAtividades, true);

    for (let i = 0; i <= 4; i++) {
      const ratio = i / 4;
      const gy = plotBottom - ratio * plotH;
      doc.setDrawColor(...(i === 0 ? COLORS.axisLine : COLORS.gridLine));
      doc.setLineWidth(i === 0 ? 0.3 : 0.2);
      if (i > 0) setDashedLine(doc, [1.2, 1.2]);
      else setDashedLine(doc, []);
      doc.line(plotX, gy, plotRight, gy);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.4);
      doc.setTextColor(...COLORS.inkMuted);
      doc.text(String(Math.round(niceMax * ratio)), plotX - 2, gy + 1.1, { align: 'right' });
    }
    setDashedLine(doc, []);

    const barW = 20;
    const cx = plotX + plotW / 2;
    let stackY = plotBottom;
    day.segments.forEach((seg) => {
      const segH = (seg.count / niceMax) * plotH;
      doc.setFillColor(...seg.color);
      doc.rect(cx - barW / 2, stackY - segH, barW, segH, 'F');
      stackY -= segH;
    });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(...COLORS.evergreenCard);
    doc.text(`${day.totalAtividades} ativ.`, cx, Math.max(plotTop - 1, stackY - 2), {
      align: 'center',
    });
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(...COLORS.inkPrimary);
    doc.text(day.label, cx, plotBottom + 4.5, { align: 'center' });

    // Divisor vertical
    doc.setDrawColor(...COLORS.dividerLight);
    doc.setLineWidth(0.25);
    doc.line(divX, y + 15, divX, y + h - 5);

    // Direita: Composição das atividades no dia (Top 5 por valor)
    const rightX = divX + 6;
    const rightInnerW = x + w - padX - rightX;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    doc.setTextColor(...COLORS.inkSecondary);
    doc.text('PRINCIPAIS ATIVIDADES DO DIA (VALOR R$)', rightX, y + 16.5);

    const acts = data.topActivities.slice(0, 5);
    const maxActVal = Math.max(...acts.map((a) => a.valorTotal), 1);
    const rowPitch = Math.min(8.4, (h - 23) / Math.max(acts.length, 1));

    acts.forEach((act, idx) => {
      const ry = y + 20.5 + idx * rowPitch;
      const valStr = `${formatBRLPdf(act.valorTotal)} (${sanitizePdfText(formatNumberBR(act.sharePct, 1))}%)`;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.2);
      const vw = doc.getTextWidth(valStr);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.2);
      doc.setTextColor(...COLORS.inkPrimary);
      doc.text(truncateToWidth(doc, act.nome, rightInnerW - vw - 5), rightX, ry + 2);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.2);
      doc.setTextColor(...COLORS.evergreenCard);
      doc.text(valStr, rightX + rightInnerW, ry + 2, { align: 'right' });

      const bY = ry + 3.2;
      doc.setFillColor(...COLORS.trackBg);
      doc.roundedRect(rightX, bY, rightInnerW, 2.2, 1, 1, 'F');
      doc.setFillColor(...(idx === 0 ? COLORS.forestPrimary : COLORS.forestMid));
      doc.roundedRect(
        rightX,
        bY,
        Math.max(2, (act.valorTotal / maxActVal) * rightInnerW),
        2.2,
        1,
        1,
        'F'
      );
    });
    return;
  }

  // Modo Multi-Dia: Gráfico de Colunas Empilhadas ao Longo dos Dias
  const plotX = x + 13.5;
  const plotRight = x + w - 6;
  const plotW = plotRight - plotX;
  const plotTop = y + 16;
  const plotBottom = y + h - 12;
  const plotH = plotBottom - plotTop;

  const maxDaily = Math.max(...schedule.map((d) => d.totalAtividades), 1);
  const niceMax = computeNiceAxisMax(maxDaily, true);

  // Linhas de grade horizontais (inteiros)
  const steps = 4;
  for (let i = 0; i <= steps; i++) {
    const ratio = i / steps;
    const gy = plotBottom - ratio * plotH;
    const tickVal = Math.round(niceMax * ratio);

    doc.setDrawColor(...(i === 0 ? COLORS.axisLine : COLORS.gridLine));
    doc.setLineWidth(i === 0 ? 0.3 : 0.2);
    if (i > 0) setDashedLine(doc, [1.2, 1.2]);
    else setDashedLine(doc, []);
    doc.line(plotX, gy, plotRight, gy);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(...COLORS.inkMuted);
    doc.text(String(tickVal), plotX - 2.2, gy + 1.1, { align: 'right' });
  }
  setDashedLine(doc, []);

  const n = schedule.length;
  const slotW = plotW / n;
  const barW = Math.min(18, Math.max(3.0, slotW * 0.54));
  const xTickStep = n <= 18 ? 1 : Math.ceil(n / 16);
  const showCounts = slotW >= 6.5;

  let peakIdx = 0;
  for (let i = 1; i < n; i++) {
    if (schedule[i].totalAtividades > schedule[peakIdx].totalAtividades) {
      peakIdx = i;
    }
  }

  for (let i = 0; i < n; i++) {
    const day = schedule[i];
    const cx = plotX + i * slotW + slotW / 2;
    const bx = cx - barW / 2;
    let stackY = plotBottom;

    day.segments.forEach((seg, segIdx) => {
      const segH = (seg.count / niceMax) * plotH;
      if (segH <= 0) return;
      const topY = stackY - segH;
      doc.setFillColor(...seg.color);
      const isTopSegment = segIdx === day.segments.length - 1;
      if (isTopSegment && segH > 1.8) {
        const r = Math.min(1.3, barW / 3, segH / 2);
        doc.roundedRect(bx, topY, barW, segH, r, r, 'F');
        doc.rect(bx, stackY - Math.min(r, segH), barW, Math.min(r, segH), 'F');
      } else {
        doc.rect(bx, topY, barW, segH, 'F');
      }
      // Filete branco sutil separando segmentos empilhados
      if (segIdx > 0) {
        doc.setDrawColor(...COLORS.white);
        doc.setLineWidth(0.25);
        doc.line(bx, stackY, bx + barW, stackY);
      }
      stackY = topY;
    });

    // Quantidade total de atividades no topo da barra
    if (day.totalAtividades > 0 && (showCounts || i === peakIdx)) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.6);
      doc.setTextColor(...(i === peakIdx ? COLORS.evergreenCard : COLORS.inkPrimary));
      doc.text(String(day.totalAtividades), cx, Math.max(plotTop - 1, stackY - 1.5), {
        align: 'center',
      });
    }

    // Data no eixo X
    if (i % xTickStep === 0 || i === n - 1) {
      doc.setFont('helvetica', i === peakIdx ? 'bold' : 'normal');
      doc.setFontSize(6.6);
      doc.setTextColor(...(i === peakIdx ? COLORS.inkPrimary : COLORS.inkSecondary));
      doc.text(day.label, cx, plotBottom + 4.3, { align: 'center' });
    }
  }

  // Linha horizontal tracejada de média de atividades/dia
  if (data.mediaAtividadesPorDia > 0 && data.mediaAtividadesPorDia <= niceMax) {
    const avgY = plotBottom - (data.mediaAtividadesPorDia / niceMax) * plotH;
    doc.setDrawColor(...COLORS.inkSecondary);
    doc.setLineWidth(0.35);
    setDashedLine(doc, [1.8, 1.4]);
    doc.line(plotX, avgY, plotRight, avgY);
    setDashedLine(doc, []);
  }

  // Rodapé analítico discreto do card
  if (data.peakActivityDay) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.7);
    doc.setTextColor(...COLORS.inkMuted);
    const caption = `Maior volume diário: ${data.peakActivityDay.label} (${data.peakActivityDay.totalAtividades} atividades)  ·  Total consolidado: ${formatNumberBR(data.totalAtividades, 0)} atividades em ${data.diasProdutivos} dia(s) produtivo(s)`;
    doc.text(sanitizePdfText(caption), x + padX, y + h - 2.6);
  }
}

function drawEmptyStateCard(doc: jsPDF, y: number): void {
  const h = 128;
  drawCardFrame(doc, MARGIN_X, y, CONTENT_W, h, COLORS.white, COLORS.borderLight);

  doc.setFillColor(...COLORS.surfaceSubtle);
  doc.roundedRect(MARGIN_X + 68, y + 40, CONTENT_W - 136, 46, 3, 3, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.setTextColor(...COLORS.inkPrimary);
  doc.text('Nenhuma atividade registrada no período filtrado', PAGE_W / 2, y + 58, {
    align: 'center',
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...COLORS.inkSecondary);
  doc.text(
    'Ajuste o intervalo de datas ou os filtros de encarregado, frente, fazenda e status para gerar as análises visuais e a tabela resumida.',
    PAGE_W / 2,
    y + 66,
    { align: 'center', maxWidth: 120 }
  );
}

function drawPageFooters(doc: jsPDF): void {
  const totalPages = doc.getNumberOfPages();
  for (let page = 1; page <= totalPages; page++) {
    doc.setPage(page);
    doc.setDrawColor(...COLORS.borderLight);
    doc.setLineWidth(0.22);
    doc.line(MARGIN_X, PAGE_H - 10.5, PAGE_W - MARGIN_X, PAGE_H - 10.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.9);
    doc.setTextColor(...COLORS.inkMuted);
    doc.text(
      'Casagrande Transportes e Locações · Contrato Arauco (Proposta 11.136 Rev 006) · Valores em Reais (R$) — Preço 1,50%',
      MARGIN_X,
      PAGE_H - 6.2
    );

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(...COLORS.inkSecondary);
    doc.text(`Página ${page} de ${totalPages}`, PAGE_W - MARGIN_X, PAGE_H - 6.2, {
      align: 'right',
    });
  }
}

/**
 * Constrói o documento jsPDF completo do Relatório Executivo de RDO.
 * - Página 1: Cabeçalho Institucional + 4 Cards KPI + 3 Análises Visuais Vetoriais
 * - Página 2+: Tabela de Atividades no Formato Resumido (estritamente 6 colunas) + Total Geral
 */
export async function buildRdoPdfDocument(
  rdos: AdminRdoDetail[],
  metrics: AdminDashboardMetrics,
  periodLabel: string,
  customTitle?: string,
  options?: PdfExportOptions
): Promise<jsPDF> {
  const [{ default: JsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);

  const data = buildPdfReportData(
    rdos,
    metrics,
    periodLabel,
    customTitle,
    options?.filterSummary
  );

  const logoDataUrl =
    options && 'logoDataUrl' in options
      ? (options.logoDataUrl ?? null)
      : await resolveBrowserLogoDataUrl();

  const doc = new JsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const emittedAt = sanitizePdfText(
    new Date().toLocaleString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
  );

  // =========================================================================
  // PÁGINA 1 — VISÃO EXECUTIVA (CABEÇALHO + KPIs + GRÁFICOS)
  // =========================================================================
  doc.setFillColor(...COLORS.surfacePage);
  doc.rect(0, 0, PAGE_W, PAGE_H, 'F');

  drawExecutiveHeader(doc, data, logoDataUrl, emittedAt);
  drawKpiCards(doc, data, 26.2);

  if (data.tableRows.length === 0) {
    drawEmptyStateCard(doc, 59);
  } else {
    // Linha superior de análises: Evolução do Faturamento (esq) + Encarregados (dir)
    const row1Y = 58.2;
    const row1H = 66.5;
    const gap = 4;
    const leftChartW = 163;
    const rightChartW = CONTENT_W - leftChartW - gap; // 106mm

    drawRevenueEvolutionChart(doc, data, MARGIN_X, row1Y, leftChartW, row1H);
    drawForemanComparisonChart(
      doc,
      data,
      MARGIN_X + leftChartW + gap,
      row1Y,
      rightChartW,
      row1H
    );

    // Linha inferior de análise: Escalonamento/Distribuição de Atividades por Dia
    const row2Y = 128.7;
    const row2H = 66.5;
    drawDailyActivityScheduleChart(doc, data, MARGIN_X, row2Y, CONTENT_W, row2H);

    // =======================================================================
    // PÁGINA 2+ — TABELA DE ATIVIDADES (FORMATO RESUMIDO — 6 COLUNAS)
    // =======================================================================
    doc.addPage('a4', 'landscape');
    doc.setFillColor(...COLORS.white);
    doc.rect(0, 0, PAGE_W, PAGE_H, 'F');

    drawContinuationHeader(doc, data);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.2);
    doc.setTextColor(...COLORS.inkPrimary);
    doc.text('Listagem Resumida de Atividades', MARGIN_X, 20.6);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.4);
    doc.setTextColor(...COLORS.inkMuted);
    doc.text(
      'Base tarifária oficial Preço 1,50% · Valores monetários em Reais (R$)',
      PAGE_W - MARGIN_X,
      20.6,
      { align: 'right' }
    );

    const bodyRows = data.tableRows.map((row) => [
      row.data,
      row.encarregado,
      row.fazenda,
      row.atividade,
      row.valorUnitarioFormatado,
      row.valorTotalFormatado,
    ]);

    const footRows = [
      [
        { content: 'TOTAL GERAL', colSpan: 2, styles: { halign: 'left' as const } },
        '',
        `${sanitizePdfText(formatNumberBR(data.totalAtividades, 0))} ${
          data.totalAtividades === 1 ? 'atividade consolidada' : 'atividades consolidadas'
        }`,
        '',
        formatBRLPdf(data.producaoTotal),
      ],
    ];

    autoTable(doc, {
      startY: 22.8,
      margin: { top: 19.5, right: MARGIN_X, bottom: 15.5, left: MARGIN_X },
      tableWidth: CONTENT_W,
      theme: 'plain',
      showHead: 'everyPage',
      showFoot: 'lastPage',
      rowPageBreak: 'avoid',
      head: [
        [
          'Data',
          'Encarregado',
          'Fazenda',
          'Atividade',
          'Valor Unitário',
          'Valor Total',
        ],
      ],
      body: bodyRows,
      foot: footRows,
      styles: {
        font: 'helvetica',
        fontSize: 8.1,
        cellPadding: { top: 2.5, right: 2.8, bottom: 2.5, left: 2.8 },
        textColor: COLORS.inkPrimary,
        lineColor: COLORS.dividerLight,
        lineWidth: { bottom: 0.22 },
        valign: 'middle',
        overflow: 'linebreak',
      },
      headStyles: {
        fillColor: COLORS.forestPrimary,
        textColor: COLORS.white,
        fontStyle: 'bold',
        fontSize: 8.3,
        cellPadding: { top: 3.1, right: 2.8, bottom: 3.1, left: 2.8 },
        lineWidth: 0,
      },
      alternateRowStyles: {
        fillColor: COLORS.surfaceSubtle,
      },
      footStyles: {
        fillColor: COLORS.surfaceTotal,
        textColor: COLORS.evergreenCard,
        fontStyle: 'bold',
        fontSize: 8.6,
        cellPadding: { top: 3.2, right: 2.8, bottom: 3.2, left: 2.8 },
        lineColor: COLORS.forestPrimary,
        lineWidth: { top: 0.55, bottom: 0.35 },
      },
      columnStyles: {
        0: { cellWidth: 24, halign: 'center' },
        1: { cellWidth: 40, halign: 'left' },
        2: { cellWidth: 42, halign: 'left' },
        3: { cellWidth: 105, halign: 'left' },
        4: { cellWidth: 30, halign: 'right' },
        5: {
          cellWidth: 32,
          halign: 'right',
          fontStyle: 'bold',
          textColor: COLORS.evergreenCard,
        },
      },
      didParseCell: (hookData) => {
        // Alinha cabeçalho das colunas numéricas à direita e Data ao centro
        if (hookData.section === 'head') {
          if (hookData.column.index === 0) hookData.cell.styles.halign = 'center';
          if (hookData.column.index === 4 || hookData.column.index === 5) {
            hookData.cell.styles.halign = 'right';
          }
        }
        if (hookData.section === 'foot') {
          if (hookData.column.index === 0) hookData.cell.styles.halign = 'left';
          if (hookData.column.index === 3) {
            hookData.cell.styles.fontStyle = 'normal';
            hookData.cell.styles.textColor = COLORS.inkSecondary;
          }
          if (hookData.column.index === 5) hookData.cell.styles.halign = 'right';
        }
      },
      didDrawPage: (hookData) => {
        if (hookData.pageNumber > 1) {
          drawContinuationHeader(doc, data);
        }
      },
    });
  }

  // Rodapé institucional e paginação em todas as páginas
  drawPageFooters(doc);

  return doc;
}

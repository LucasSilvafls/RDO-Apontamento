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

export interface PdfActivityTableRow {
  data: string;
  encarregado: string;
  fazenda: string;
  atividade: string;
  quantidade: number;
  unidade: UnitMeasure;
  quantidadeFormatada: string;
  valorUnitario: number;
  valorTotal: number;
  valorUnitarioFormatado: string;
  valorTotalFormatado: string;
}

export interface PdfDaySubGroup {
  encarregado: string;
  fazenda: string;
  items: PdfActivityTableRow[];
  subtotal: number;
}

export interface PdfDayBlock {
  dateIso: string;
  dateFormatted: string;
  subGroups: PdfDaySubGroup[];
  totalAtividades: number;
  valorTotalDia: number;
  valorTotalDiaFormatado: string;
  /** Preenchido quando todos os lançamentos do dia pertencem ao mesmo encarregado e fazenda */
  singleHeader: {
    encarregado: string;
    fazenda: string;
  } | null;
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
  dailyRevenue: Array<{
    date: string;
    label: string;
    valor: number;
    atividades: number;
  }>;
  peakRevenueDay: { label: string; valor: number } | null;
  foremanComparison: PdfForemanSeriesItem[];
  dayBlocks: PdfDayBlock[];
  tableRows: PdfActivityTableRow[];
}

// ============================================================================
// Design Tokens — Casagrande Executive Palette (A4 Retrato)
// ============================================================================
const COLORS = {
  evergreenDeep: [4, 40, 23] as RgbColor, // #042817
  evergreenCard: [4, 51, 29] as RgbColor, // #04331D
  forestPrimary: [8, 102, 58] as RgbColor, // #08663A
  limeAccent: [163, 198, 40] as RgbColor, // #A3C628
  limeSoft: [205, 227, 124] as RgbColor, // #CDE37C
  limeDark: [125, 160, 24] as RgbColor, // #7DA018
  inkPrimary: [15, 31, 23] as RgbColor, // #0F1F17
  inkSecondary: [77, 97, 86] as RgbColor, // #4D6156
  inkMuted: [112, 130, 120] as RgbColor, // #708278
  white: [255, 255, 255] as RgbColor,
  whiteSoft: [184, 209, 196] as RgbColor, // #B8D1C4
  cardDividerDark: [24, 78, 52] as RgbColor, // #184E34
  surfacePage: [251, 253, 252] as RgbColor, // #FBFDFC
  surfaceSubtle: [246, 249, 247] as RgbColor, // #F6F9F7
  surfaceDayHeader: [237, 245, 240] as RgbColor, // #EDF5F0
  surfaceSubGroup: [243, 247, 245] as RgbColor, // #F3F7F5
  surfaceDaySubtotal: [244, 248, 245] as RgbColor, // #F4F8F5
  surfaceTotal: [232, 243, 237] as RgbColor, // #E8F3ED
  trackBg: [235, 241, 237] as RgbColor, // #EBF1ED
  borderLight: [219, 229, 223] as RgbColor, // #DBE5DF
  borderBlock: [207, 221, 213] as RgbColor, // #CFDDD5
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

// A4 Retrato (Portrait): 210mm x 297mm
const PAGE_W = 210;
const PAGE_H = 297;
const MARGIN_X = 11;
const CONTENT_W = PAGE_W - MARGIN_X * 2; // 188mm
const SAFE_BOTTOM_Y = PAGE_H - 13.5; // 283.5mm (acima do rodapé)

const MAX_FOREMAN_SERIES = 5;

/**
 * Normaliza espaços não-quebráveis (NBSP) para medição e renderização exatas no jsPDF.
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
    const m = roundTo(abs / 1_000_000, 1);
    const formatted = Number.isInteger(m) ? String(m) : m.toFixed(1).replace('.', ',');
    return `${sign}R$ ${formatted}M`;
  }
  if (abs >= 1_000) {
    const k = roundTo(abs / 1_000, 1);
    const formatted = Number.isInteger(k) ? String(k) : k.toFixed(1).replace('.', ',');
    return `${sign}R$ ${formatted}k`;
  }
  return `${sign}R$ ${Math.round(abs)}`;
}

/**
 * Calcula teto limpo de eixo numérico divisível por 4 para ticks exatos.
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
 * Constrói o modelo de dados consolidado para o relatório PDF em modo retrato,
 * agrupando os lançamentos em blocos diários (Data + Encarregado + Fazenda) e preservando
 * 100% da precisão financeira e operacional da aplicação.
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
    });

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
      nome: `Outros (${rest.length})`,
      valor: otherValor,
      sharePct: producaoTotal > 0 ? roundTo((otherValor / producaoTotal) * 100, 1) : 0,
      diasProdutivos: otherDays.size,
      atividades: otherAtividades,
      rdos: otherRdos,
      color: SERIES_PALETTE[5],
    });
  }

  // Listagem detalhada agrupada em blocos por dia (Data + Encarregado + Fazenda)
  const tableRows: PdfActivityTableRow[] = [];
  const dayMap = new Map<
    string,
    {
      dateIso: string;
      subGroupMap: Map<string, PdfDaySubGroup>;
      totalAtividades: number;
      valorTotalDia: number;
    }
  >();

  for (const rdo of rdos) {
    if (rdo.itens.length === 0) continue;

    let dayEntry = dayMap.get(rdo.data_rdo);
    if (!dayEntry) {
      dayEntry = {
        dateIso: rdo.data_rdo,
        subGroupMap: new Map<string, PdfDaySubGroup>(),
        totalAtividades: 0,
        valorTotalDia: 0,
      };
      dayMap.set(rdo.data_rdo, dayEntry);
    }

    const encNome = sanitizePdfText(rdo.encarregado_nome);
    const fazNome = sanitizePdfText(rdo.fazenda_nome);
    const subKey = `${encNome}||${fazNome}`;
    let subGroup = dayEntry.subGroupMap.get(subKey);
    if (!subGroup) {
      subGroup = {
        encarregado: encNome,
        fazenda: fazNome,
        items: [],
        subtotal: 0,
      };
      dayEntry.subGroupMap.set(subKey, subGroup);
    }

    for (const item of rdo.itens) {
      const row: PdfActivityTableRow = {
        data: formatDateBR(rdo.data_rdo),
        encarregado: encNome,
        fazenda: fazNome,
        atividade: sanitizePdfText(item.nome_amigavel),
        quantidade: item.quantidade_calculada,
        unidade: item.unidade,
        quantidadeFormatada: sanitizePdfText(
          `${formatNumberBR(item.quantidade_calculada, 3)} ${item.unidade}`
        ),
        valorUnitario: item.preco_1_50,
        valorTotal: item.valor_total_1_50,
        valorUnitarioFormatado: formatBRLPdf(item.preco_1_50),
        valorTotalFormatado: formatBRLPdf(item.valor_total_1_50),
      };
      tableRows.push(row);
      subGroup.items.push(row);
      subGroup.subtotal = roundTo(subGroup.subtotal + item.valor_total_1_50, 2);
      dayEntry.totalAtividades += 1;
      dayEntry.valorTotalDia = roundTo(
        dayEntry.valorTotalDia + item.valor_total_1_50,
        2
      );
    }
  }

  const dayBlocks: PdfDayBlock[] = Array.from(dayMap.values())
    .sort((a, b) => b.dateIso.localeCompare(a.dateIso))
    .map((entry) => {
      const subGroups = Array.from(entry.subGroupMap.values());
      const singleHeader =
        subGroups.length === 1
          ? {
              encarregado: subGroups[0].encarregado,
              fazenda: subGroups[0].fazenda,
            }
          : null;

      return {
        dateIso: entry.dateIso,
        dateFormatted: formatDateBR(entry.dateIso),
        subGroups,
        totalAtividades: entry.totalAtividades,
        valorTotalDia: entry.valorTotalDia,
        valorTotalDiaFormatado: formatBRLPdf(entry.valorTotalDia),
        singleHeader,
      };
    });

  return {
    periodLabel: sanitizePdfText(periodLabel),
    customTitle: customTitle ? sanitizePdfText(customTitle) : undefined,
    filterSummary: filterSummary ? sanitizePdfText(filterSummary) : undefined,
    producaoTotal,
    totalAtividades,
    totalRdos,
    diasProdutivos,
    mediaDiariaValor,
    dailyRevenue,
    peakRevenueDay,
    foremanComparison,
    dayBlocks,
    tableRows,
  };
}

// ============================================================================
// Auxiliares de Tipografia e Geometria Vetorial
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
  doc.setLineWidth(0.26);
  doc.roundedRect(x, y, w, h, 2.2, 2.2, 'FD');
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
// Cabeçalhos e Rodapé
// ============================================================================
function drawExecutiveHeader(
  doc: jsPDF,
  data: PdfReportData,
  logoDataUrl: string | null,
  emittedAt: string
): void {
  doc.setFillColor(...COLORS.evergreenDeep);
  doc.rect(0, 0, PAGE_W, 19.5, 'F');

  doc.setFillColor(...COLORS.limeAccent);
  doc.rect(0, 19.5, PAGE_W, 1.0, 'F');

  let titleX = MARGIN_X;
  if (logoDataUrl) {
    try {
      // Proporção original da logo: 275 x 66 (4.167:1)
      doc.addImage(logoDataUrl, 'PNG', MARGIN_X, 6.0, 29.5, 7.1, undefined, 'FAST');
      doc.setDrawColor(50, 92, 70);
      doc.setLineWidth(0.22);
      doc.line(MARGIN_X + 32.5, 4.8, MARGIN_X + 32.5, 14.8);
      titleX = MARGIN_X + 35.8;
    } catch {
      titleX = MARGIN_X;
    }
  } else {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(...COLORS.limeAccent);
    doc.text('CASAGRANDE', MARGIN_X, 10.2);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(5.8);
    doc.setTextColor(...COLORS.whiteSoft);
    doc.text('TRANSPORTES E LOCAÇÕES', MARGIN_X, 14.0);
    doc.setDrawColor(50, 92, 70);
    doc.setLineWidth(0.22);
    doc.line(MARGIN_X + 32.5, 4.8, MARGIN_X + 32.5, 14.8);
    titleX = MARGIN_X + 35.8;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.3);
  doc.setTextColor(...COLORS.white);
  doc.text('RELATÓRIO EXECUTIVO DE PRODUÇÃO (RDO)', titleX, 9.6);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.8);
  doc.setTextColor(...COLORS.whiteSoft);
  doc.text(
    'Contrato Arauco · Proposta 11.136 Rev 006 · Base Oficial: Preço 1,50%',
    titleX,
    14.3
  );

  const rightX = PAGE_W - MARGIN_X;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.6);
  doc.setTextColor(...COLORS.whiteSoft);
  doc.text(`Emitido em ${emittedAt}`, rightX, 9.1, { align: 'right' });

  const contextText = data.customTitle || data.filterSummary || data.periodLabel;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.0);
  doc.setTextColor(...COLORS.limeSoft);
  doc.text(truncateToWidth(doc, contextText, 58), rightX, 14.3, { align: 'right' });
}

function drawContinuationHeader(doc: jsPDF, data: PdfReportData): void {
  doc.setFillColor(...COLORS.evergreenDeep);
  doc.rect(0, 0, PAGE_W, 12.2, 'F');
  doc.setFillColor(...COLORS.limeAccent);
  doc.rect(0, 12.2, PAGE_W, 0.85, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.8);
  doc.setTextColor(...COLORS.white);
  doc.text('CASAGRANDE — LISTAGEM DE ATIVIDADES (RDO)', MARGIN_X, 7.8);

  const rightSummary = `${data.periodLabel} · ${formatBRLPdf(data.producaoTotal)}`;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.4);
  doc.setTextColor(...COLORS.limeSoft);
  doc.text(truncateToWidth(doc, rightSummary, 88), PAGE_W - MARGIN_X, 7.8, {
    align: 'right',
  });
}

function drawPageFooters(doc: jsPDF): void {
  const totalPages = doc.getNumberOfPages();
  for (let page = 1; page <= totalPages; page++) {
    doc.setPage(page);
    doc.setDrawColor(...COLORS.borderLight);
    doc.setLineWidth(0.22);
    doc.line(MARGIN_X, PAGE_H - 9.8, PAGE_W - MARGIN_X, PAGE_H - 9.8);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.4);
    doc.setTextColor(...COLORS.inkMuted);
    doc.text(
      'Casagrande Transportes e Locações · Contrato Arauco (Proposta 11.136 Rev 006) · Valores em Reais (R$) — Preço 1,50%',
      MARGIN_X,
      PAGE_H - 5.8
    );

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    doc.setTextColor(...COLORS.inkSecondary);
    doc.text(`Página ${page} de ${totalPages}`, PAGE_W - MARGIN_X, PAGE_H - 5.8, {
      align: 'right',
    });
  }
}

// ============================================================================
// Bloco 1: KPIs do Topo (2 Cards: Período Filtrado + Valor Total)
// ============================================================================
function drawKpiCards(doc: jsPDF, data: PdfReportData, startY: number): number {
  const gap = 4;
  const cardW = (CONTENT_W - gap) / 2; // 92mm cada
  const cardH = 24;
  const padX = 4.6;
  const innerW = cardW - padX * 2; // 82.8mm

  // Card 1: Período Filtrado
  const c1X = MARGIN_X;
  drawCardFrame(doc, c1X, startY, cardW, cardH);
  doc.setFillColor(...COLORS.forestPrimary);
  doc.roundedRect(c1X + padX, startY + 2.4, 14, 1.0, 0.5, 0.5, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.5);
  doc.setTextColor(...COLORS.inkMuted);
  doc.text('PERÍODO FILTRADO', c1X + padX, startY + 6.9);

  const compactPeriod = data.periodLabel.replace(/\s+até\s+/i, ' a ');
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...COLORS.inkPrimary);
  fitFontSize(doc, compactPeriod, innerW, compactPeriod.length <= 12 ? 14.5 : 13.0, 9.5);
  doc.text(compactPeriod, c1X + padX, startY + 13.8);

  doc.setDrawColor(...COLORS.dividerLight);
  doc.setLineWidth(0.22);
  doc.line(c1X + padX, startY + 17.2, c1X + cardW - padX, startY + 17.2);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.1);
  doc.setTextColor(...COLORS.inkSecondary);
  const c1Foot = `${data.diasProdutivos} dia(s) produtivo(s) · ${data.totalRdos} RDO(s)`;
  doc.text(truncateToWidth(doc, c1Foot, innerW), c1X + padX, startY + 21.4);

  // Card 2: Valor Total (Âncora Focal Evergreen)
  const c2X = MARGIN_X + cardW + gap;
  drawCardFrame(doc, c2X, startY, cardW, cardH, COLORS.evergreenCard, COLORS.evergreenCard);
  doc.setFillColor(...COLORS.limeAccent);
  doc.roundedRect(c2X + padX, startY + 2.4, 15, 1.0, 0.5, 0.5, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.5);
  doc.setTextColor(...COLORS.limeSoft);
  doc.text('VALOR TOTAL (PREÇO 1,50%)', c2X + padX, startY + 6.9);

  const totalText = formatBRLPdf(data.producaoTotal);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...COLORS.white);
  fitFontSize(doc, totalText, innerW, 16.5, 11.5);
  doc.text(totalText, c2X + padX, startY + 14.2);

  doc.setDrawColor(...COLORS.cardDividerDark);
  doc.setLineWidth(0.25);
  doc.line(c2X + padX, startY + 17.2, c2X + cardW - padX, startY + 17.2);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.1);
  doc.setTextColor(...COLORS.whiteSoft);
  const c2Foot =
    data.diasProdutivos > 0
      ? `Média/dia: ${formatBRLPdf(data.mediaDiariaValor)}`
      : 'Sem faturamento no recorte';
  doc.text(truncateToWidth(doc, c2Foot, innerW), c2X + padX, startY + 21.4);

  return startY + cardH;
}

// ============================================================================
// Bloco 2: Análises Visuais (Evolução Diária + Desempenho por Encarregado)
// ============================================================================
function drawRevenueEvolutionChart(
  doc: jsPDF,
  data: PdfReportData,
  x: number,
  y: number,
  w: number,
  h: number
): void {
  drawCardFrame(doc, x, y, w, h);

  const padX = 4.2;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.8);
  doc.setTextColor(...COLORS.inkPrimary);
  doc.text('Evolução do Faturamento Diário', x + padX, y + 6.0);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.3);
  doc.setTextColor(...COLORS.inkMuted);
  doc.text('Produção consolidada por dia (R$ · Preço 1,50%)', x + padX, y + 9.5);

  if (data.peakRevenueDay) {
    const peakText = `Pico: ${formatCompactBRL(data.peakRevenueDay.valor)} (${data.peakRevenueDay.label})`;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.6);
    doc.setTextColor(...COLORS.forestPrimary);
    doc.text(peakText, x + w - padX, y + 6.0, { align: 'right' });

    if (data.dailyRevenue.length >= 2 && data.mediaDiariaValor > 0) {
      const avgLegend = `Média: ${formatCompactBRL(data.mediaDiariaValor)}`;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.2);
      doc.setTextColor(...COLORS.limeDark);
      const avgW = doc.getTextWidth(avgLegend);
      doc.text(avgLegend, x + w - padX, y + 9.5, { align: 'right' });

      doc.setDrawColor(...COLORS.limeDark);
      doc.setLineWidth(0.36);
      setDashedLine(doc, [1.2, 0.9]);
      doc.line(x + w - padX - avgW - 5.2, y + 8.8, x + w - padX - avgW - 1.3, y + 8.8);
      setDashedLine(doc, []);
    }
  }

  const series = data.dailyRevenue;
  if (series.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...COLORS.inkMuted);
    doc.text('Sem dados de faturamento no período.', x + w / 2, y + h / 2 + 2, {
      align: 'center',
    });
    return;
  }

  const plotX = x + 16.8;
  const plotRight = x + w - 4.4;
  const plotW = plotRight - plotX;
  const plotTop = y + 14.8;
  const plotBottom = y + h - 8.8;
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
    doc.setLineWidth(i === 0 ? 0.28 : 0.18);
    if (i > 0) setDashedLine(doc, [1.1, 1.1]);
    else setDashedLine(doc, []);
    doc.line(plotX, gy, plotRight, gy);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(5.9);
    doc.setTextColor(...COLORS.inkMuted);
    doc.text(formatCompactBRL(tickVal), plotX - 1.8, gy + 1.0, { align: 'right' });
  }
  setDashedLine(doc, []);

  // Linha tracejada da média diária atrás das barras
  const n = series.length;
  if (n >= 2 && data.mediaDiariaValor > 0 && data.mediaDiariaValor <= niceMax) {
    const avgY = plotBottom - (data.mediaDiariaValor / niceMax) * plotH;
    doc.setDrawColor(...COLORS.limeDark);
    doc.setLineWidth(0.35);
    setDashedLine(doc, [1.8, 1.4]);
    doc.line(plotX, avgY, plotRight, avgY);
    setDashedLine(doc, []);
  }

  // Barras de faturamento
  const slotW = plotW / n;
  const barW = Math.min(15, Math.max(2.2, slotW * 0.56));
  const showAllBarLabels = n <= 7 && slotW >= 11;
  const xTickStep = n <= 9 ? 1 : Math.ceil(n / 8);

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
    const radius = Math.min(1.2, barW / 3, barH / 2);
    if (barH > 1.6) {
      doc.roundedRect(bx, by, barW, barH, radius, radius, 'F');
      doc.rect(bx, plotBottom - Math.min(radius, barH), barW, Math.min(radius, barH), 'F');
    } else {
      doc.rect(bx, by, barW, barH, 'F');
    }

    if (showAllBarLabels || i === peakIndex) {
      const labelText = n === 1 ? formatBRLPdf(pt.valor) : formatCompactBRL(pt.valor);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(n === 1 ? 7.2 : 5.8);
      const lw = doc.getTextWidth(labelText);
      const labelY = Math.max(plotTop - 1.0, by - 1.4);
      doc.setFillColor(...COLORS.white);
      doc.rect(cx - lw / 2 - 0.6, labelY - 2.2, lw + 1.2, 2.7, 'F');
      doc.setTextColor(...(isPeak ? COLORS.evergreenCard : COLORS.inkPrimary));
      doc.text(labelText, cx, labelY, { align: 'center' });
    }

    const isFarEnoughFromEnd = n - 1 - i >= xTickStep;
    const shouldDrawXTick =
      i === n - 1 || (i % xTickStep === 0 && (xTickStep === 1 || isFarEnoughFromEnd));
    if (shouldDrawXTick) {
      doc.setFont('helvetica', isPeak ? 'bold' : 'normal');
      doc.setFontSize(6.0);
      doc.setTextColor(...(isPeak ? COLORS.inkPrimary : COLORS.inkSecondary));
      doc.text(pt.label, cx, plotBottom + 3.9, { align: 'center' });
    }
  }
}

function drawForemanComparisonChart(
  doc: jsPDF,
  data: PdfReportData,
  x: number,
  y: number,
  w: number,
  h: number
): void {
  drawCardFrame(doc, x, y, w, h);

  const padX = 4.2;
  const innerW = w - padX * 2;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.8);
  doc.setTextColor(...COLORS.inkPrimary);
  doc.text('Desempenho por Encarregado', x + padX, y + 6.0);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.3);
  doc.setTextColor(...COLORS.inkMuted);
  doc.text('Comparativo financeiro e produção', x + padX, y + 9.5);

  const foremen = data.foremanComparison;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.6);
  doc.setTextColor(...COLORS.inkSecondary);
  doc.text(
    `${foremen.length} ${foremen.length === 1 ? 'equipe' : 'equipes'}`,
    x + w - padX,
    y + 6.0,
    { align: 'right' }
  );

  if (foremen.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...COLORS.inkMuted);
    doc.text('Sem dados de encarregados.', x + w / 2, y + h / 2 + 2, {
      align: 'center',
    });
    return;
  }

  const listTop = y + 12.6;
  const listBottom = y + h - 2.4;
  const availH = listBottom - listTop;
  const count = foremen.length;
  const maxVal = Math.max(...foremen.map((f) => f.valor), 1);

  const compactMode = count >= 5;
  const idealPitch = count <= 2 ? 15.5 : count === 3 ? 12.6 : availH / count;
  const pitch = Math.min(idealPitch, availH / count);
  const totalBlockH = pitch * count;
  const startOffsetY =
    count <= 3 ? listTop + Math.max(0, (availH - totalBlockH) / 2) : listTop;
  const barH = count <= 3 ? 2.9 : count === 4 ? 2.3 : 1.75;

  foremen.forEach((f, idx) => {
    const rowY = startOffsetY + idx * pitch;

    doc.setFillColor(...f.color);
    const dotSize = compactMode ? 1.8 : 2.1;
    doc.roundedRect(x + padX, rowY + 0.35, dotSize, dotSize, 0.45, 0.45, 'F');

    const valFormatted = formatBRLPdf(f.valor);
    const shareText = `(${sanitizePdfText(formatNumberBR(f.sharePct, 1))}%)`;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(compactMode ? 6.6 : 7.4);
    const valW = doc.getTextWidth(valFormatted);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(compactMode ? 5.6 : 6.2);
    const shareW = doc.getTextWidth(shareText);

    const maxNameW = innerW - (valW + shareW + 5.6);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(compactMode ? 6.6 : 7.4);
    doc.setTextColor(...COLORS.inkPrimary);
    doc.text(
      truncateToWidth(doc, f.nome, Math.max(16, maxNameW)),
      x + padX + dotSize + 1.3,
      rowY + (compactMode ? 1.9 : 2.2)
    );

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(compactMode ? 5.6 : 6.2);
    doc.setTextColor(...COLORS.inkMuted);
    doc.text(shareText, x + w - padX, rowY + (compactMode ? 1.9 : 2.2), {
      align: 'right',
    });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(compactMode ? 6.6 : 7.4);
    doc.setTextColor(...COLORS.evergreenCard);
    doc.text(
      valFormatted,
      x + w - padX - shareW - 1.0,
      rowY + (compactMode ? 1.9 : 2.2),
      { align: 'right' }
    );

    const barY = rowY + (compactMode ? 2.85 : 3.7);
    doc.setFillColor(...COLORS.trackBg);
    doc.roundedRect(x + padX, barY, innerW, barH, barH / 2, barH / 2, 'F');

    const fillW = Math.max(2.0, (f.valor / maxVal) * innerW);
    doc.setFillColor(...f.color);
    doc.roundedRect(x + padX, barY, Math.min(innerW, fillW), barH, barH / 2, barH / 2, 'F');

    const metaY = barY + barH + (compactMode ? 2.0 : 2.8);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(compactMode ? 5.4 : 6.1);
    doc.setTextColor(...COLORS.inkMuted);
    const metaText = compactMode
      ? `${f.diasProdutivos}d · ${f.atividades} ativ. · ${f.rdos} RDO(s)`
      : `${f.diasProdutivos} dia(s) · ${f.atividades} atividade(s) · ${f.rdos} RDO(s)`;
    doc.text(truncateToWidth(doc, metaText, innerW), x + padX, metaY);

    if (idx < count - 1) {
      const divY = rowY + pitch - (compactMode ? 0.5 : 1.1);
      doc.setDrawColor(...COLORS.dividerLight);
      doc.setLineWidth(0.16);
      doc.line(x + padX, divY, x + w - padX, divY);
    }
  });
}

// ============================================================================
// Bloco 3: Listagem Resumida por Blocos de Dia + Total Geral
// ============================================================================
const LIST_COL = {
  activityX: MARGIN_X + 3.8,
  activityMaxW: 93,
  qtyRightX: MARGIN_X + 129,
  unitRightX: MARGIN_X + 157,
  totalRightX: MARGIN_X + CONTENT_W - 3.6,
};

function drawListingColumnHeader(doc: jsPDF, y: number): number {
  const h = 6.4;
  doc.setFillColor(...COLORS.forestPrimary);
  doc.roundedRect(MARGIN_X, y, CONTENT_W, h, 1.3, 1.3, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.6);
  doc.setTextColor(...COLORS.white);
  doc.text('Atividade', LIST_COL.activityX, y + 4.3);
  doc.text('Quantidade', LIST_COL.qtyRightX, y + 4.3, { align: 'right' });
  doc.text('Valor Unitário', LIST_COL.unitRightX, y + 4.3, { align: 'right' });
  doc.text('Valor Total', LIST_COL.totalRightX, y + 4.3, { align: 'right' });

  return y + h + 2.4;
}

function measureActivityRow(
  doc: jsPDF,
  row: PdfActivityTableRow
): { lines: string[]; height: number } {
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.6);
  const lines = doc.splitTextToSize(row.atividade, LIST_COL.activityMaxW) as string[];
  const safeLines = lines.length > 0 ? lines : ['—'];
  const lineH = 3.4;
  const height = Math.max(6.2, safeLines.length * lineH + 2.8);
  return { lines: safeLines, height };
}

function drawDayBlockHeader(
  doc: jsPDF,
  block: PdfDayBlock,
  y: number,
  isContinuation: boolean
): number {
  const h = 7.0;
  doc.setFillColor(...COLORS.surfaceDayHeader);
  doc.rect(MARGIN_X, y, CONTENT_W, h, 'F');

  // Filete lateral verde-floresta identificando o bloco do dia
  doc.setFillColor(...COLORS.forestPrimary);
  doc.rect(MARGIN_X, y, 1.6, h, 'F');

  // Data em destaque
  const dateLabel = isContinuation
    ? `${block.dateFormatted} (continuação)`
    : block.dateFormatted;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.0);
  doc.setTextColor(...COLORS.evergreenCard);
  doc.text(dateLabel, MARGIN_X + 3.8, y + 4.7);
  const dateW = doc.getTextWidth(dateLabel);

  // Os 3 primeiros campos unificados no cabeçalho do bloco: Data · Encarregado · Fazenda
  const rightCountText = `${block.totalAtividades} ${
    block.totalAtividades === 1 ? 'atividade' : 'atividades'
  }`;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.9);
  doc.setTextColor(...COLORS.inkSecondary);
  const rightCountW = doc.getTextWidth(rightCountText);
  doc.text(rightCountText, LIST_COL.totalRightX, y + 4.6, { align: 'right' });

  const metaX = MARGIN_X + 3.8 + dateW + 2.8;
  const maxMetaW = LIST_COL.totalRightX - rightCountW - 4 - metaX;

  if (block.singleHeader) {
    const combinedMeta = `·  ${block.singleHeader.encarregado}  ·  ${block.singleHeader.fazenda}`;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(...COLORS.inkPrimary);
    doc.text(truncateToWidth(doc, combinedMeta, Math.max(20, maxMetaW)), metaX, y + 4.6);
  } else {
    const uniqueForemen = new Set(block.subGroups.map((g) => g.encarregado)).size;
    const uniqueFarms = new Set(block.subGroups.map((g) => g.fazenda)).size;
    const multiMeta = `·  ${uniqueForemen} ${
      uniqueForemen === 1 ? 'encarregado' : 'encarregados'
    }  ·  ${uniqueFarms} ${uniqueFarms === 1 ? 'fazenda' : 'fazendas'}`;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.3);
    doc.setTextColor(...COLORS.inkSecondary);
    doc.text(truncateToWidth(doc, multiMeta, Math.max(20, maxMetaW)), metaX, y + 4.6);
  }

  // Borda inferior do cabeçalho do bloco
  doc.setDrawColor(...COLORS.borderBlock);
  doc.setLineWidth(0.22);
  doc.line(MARGIN_X, y + h, MARGIN_X + CONTENT_W, y + h);

  return y + h;
}

function drawSubGroupBanner(
  doc: jsPDF,
  subGroup: PdfDaySubGroup,
  y: number
): number {
  const h = 5.4;
  doc.setFillColor(...COLORS.surfaceSubGroup);
  doc.rect(MARGIN_X, y, CONTENT_W, h, 'F');

  doc.setFillColor(...COLORS.limeAccent);
  doc.rect(MARGIN_X, y, 1.6, h, 'F');

  const label = `${subGroup.encarregado}  ·  ${subGroup.fazenda}`;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.1);
  doc.setTextColor(...COLORS.inkSecondary);
  doc.text(
    truncateToWidth(doc, label, CONTENT_W - 10),
    MARGIN_X + 3.8,
    y + 3.7
  );

  doc.setDrawColor(...COLORS.dividerLight);
  doc.setLineWidth(0.18);
  doc.line(MARGIN_X, y + h, MARGIN_X + CONTENT_W, y + h);

  return y + h;
}

function drawActivityRow(
  doc: jsPDF,
  row: PdfActivityTableRow,
  measured: { lines: string[]; height: number },
  y: number,
  striped: boolean
): number {
  const { lines, height } = measured;

  if (striped) {
    doc.setFillColor(...COLORS.surfaceSubtle);
    doc.rect(MARGIN_X, y, CONTENT_W, height, 'F');
  } else {
    doc.setFillColor(...COLORS.white);
    doc.rect(MARGIN_X, y, CONTENT_W, height, 'F');
  }

  // Borda inferior sutil da linha
  doc.setDrawColor(...COLORS.dividerLight);
  doc.setLineWidth(0.18);
  doc.line(MARGIN_X, y + height, MARGIN_X + CONTENT_W, y + height);

  // Texto da atividade (1 ou mais linhas centralizadas verticalmente)
  const lineH = 3.4;
  const textBlockH = lines.length * lineH;
  const firstLineBaseline = y + (height - textBlockH) / 2 + 2.55;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.6);
  doc.setTextColor(...COLORS.inkPrimary);
  lines.forEach((line, idx) => {
    doc.text(line, LIST_COL.activityX, firstLineBaseline + idx * lineH);
  });

  // Quantidade realizada e valores monetários em Reais (R$) centralizados verticalmente na linha
  const midY = y + height / 2 + 1.05;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(...COLORS.inkPrimary);
  doc.text(row.quantidadeFormatada, LIST_COL.qtyRightX, midY, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(...COLORS.inkSecondary);
  doc.text(row.valorUnitarioFormatado, LIST_COL.unitRightX, midY, { align: 'right' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.7);
  doc.setTextColor(...COLORS.evergreenCard);
  doc.text(row.valorTotalFormatado, LIST_COL.totalRightX, midY, { align: 'right' });

  return y + height;
}

function drawDaySubtotalRow(
  doc: jsPDF,
  block: PdfDayBlock,
  y: number
): number {
  const h = 6.6;
  doc.setFillColor(...COLORS.surfaceDaySubtotal);
  doc.rect(MARGIN_X, y, CONTENT_W, h, 'F');

  // Filete verde sutil na esquerda para continuidade visual do bloco
  doc.setFillColor(...COLORS.limeAccent);
  doc.rect(MARGIN_X, y, 1.6, h, 'F');

  doc.setDrawColor(...COLORS.borderBlock);
  doc.setLineWidth(0.24);
  doc.line(MARGIN_X, y, MARGIN_X + CONTENT_W, y);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.3);
  doc.setTextColor(...COLORS.inkSecondary);
  doc.text(
    `Total do dia ${block.dateFormatted}`,
    LIST_COL.unitRightX,
    y + 4.4,
    { align: 'right' }
  );

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.1);
  doc.setTextColor(...COLORS.evergreenCard);
  doc.text(block.valorTotalDiaFormatado, LIST_COL.totalRightX, y + 4.45, {
    align: 'right',
  });

  return y + h;
}

function drawBlockOuterBorder(doc: jsPDF, topY: number, bottomY: number): void {
  if (bottomY <= topY) return;
  doc.setDrawColor(...COLORS.borderBlock);
  doc.setLineWidth(0.28);
  doc.rect(MARGIN_X, topY, CONTENT_W, bottomY - topY, 'S');
}

function drawGrandTotalBar(doc: jsPDF, data: PdfReportData, y: number): number {
  const h = 8.8;
  doc.setFillColor(...COLORS.surfaceTotal);
  doc.rect(MARGIN_X, y, CONTENT_W, h, 'F');

  doc.setDrawColor(...COLORS.forestPrimary);
  doc.setLineWidth(0.55);
  doc.line(MARGIN_X, y, MARGIN_X + CONTENT_W, y);
  doc.setLineWidth(0.35);
  doc.line(MARGIN_X, y + h, MARGIN_X + CONTENT_W, y + h);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.6);
  doc.setTextColor(...COLORS.evergreenCard);
  doc.text('TOTAL GERAL', MARGIN_X + 3.8, y + 5.7);

  const countLabel = `${sanitizePdfText(formatNumberBR(data.totalAtividades, 0))} ${
    data.totalAtividades === 1 ? 'atividade consolidada' : 'atividades consolidadas'
  }`;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(...COLORS.inkSecondary);
  doc.text(countLabel, MARGIN_X + CONTENT_W * 0.5, y + 5.6, { align: 'center' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.2);
  doc.setTextColor(...COLORS.evergreenCard);
  doc.text(formatBRLPdf(data.producaoTotal), LIST_COL.totalRightX, y + 5.75, {
    align: 'right',
  });

  return y + h;
}

function drawDayBlockListing(
  doc: jsPDF,
  data: PdfReportData,
  startY: number
): void {
  const showDailySubtotal = data.dayBlocks.length > 1;
  let cursorY = startY;

  const openContinuationPage = (): void => {
    doc.addPage('a4', 'portrait');
    doc.setFillColor(...COLORS.white);
    doc.rect(0, 0, PAGE_W, PAGE_H, 'F');
    drawContinuationHeader(doc, data);
    cursorY = drawListingColumnHeader(doc, 16.5);
  };

  // Título da seção de listagem resumida
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.4);
  doc.setTextColor(...COLORS.inkPrimary);
  doc.text('Listagem Resumida de Atividades', MARGIN_X, cursorY);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.8);
  doc.setTextColor(...COLORS.inkMuted);
  doc.text(
    'Base tarifária oficial Preço 1,50% · Valores em Reais (R$)',
    PAGE_W - MARGIN_X,
    cursorY,
    { align: 'right' }
  );

  cursorY += 2.6;
  cursorY = drawListingColumnHeader(doc, cursorY);

  for (let bIdx = 0; bIdx < data.dayBlocks.length; bIdx++) {
    const block = data.dayBlocks[bIdx];
    const hasSubGroups = block.singleHeader === null;

    // Pré-mede todas as linhas do bloco para decisões limpas de quebra de página
    const measuredSubGroups = block.subGroups.map((sg) => ({
      subGroup: sg,
      rows: sg.items.map((row) => ({
        row,
        measured: measureActivityRow(doc, row),
      })),
    }));

    const headerH = 7.0;
    const subtotalH = showDailySubtotal ? 6.6 : 0;
    const firstSubH = hasSubGroups ? 5.4 : 0;
    const firstRowH = measuredSubGroups[0]?.rows[0]?.measured.height ?? 6.2;

    const fullBlockH =
      headerH +
      subtotalH +
      measuredSubGroups.reduce(
        (acc, msg) =>
          acc +
          (hasSubGroups ? 5.4 : 0) +
          msg.rows.reduce((rAcc, r) => rAcc + r.measured.height, 0),
        0
      );

    // Evita deixar cabeçalho do dia órfão e mantém blocos compactos inteiros juntos
    const minStartH = headerH + firstSubH + firstRowH + 2;
    const keepWholeBlock = fullBlockH <= 72 && cursorY + fullBlockH > SAFE_BOTTOM_Y;
    if (cursorY + minStartH > SAFE_BOTTOM_Y || keepWholeBlock) {
      openContinuationPage();
    }

    let blockSegmentTopY = cursorY;
    cursorY = drawDayBlockHeader(doc, block, cursorY, false);

    let rowVisualIndex = 0;

    for (const { subGroup, rows } of measuredSubGroups) {
      if (hasSubGroups) {
        const subNeeded = 5.4 + (rows[0]?.measured.height ?? 6.2);
        if (cursorY + subNeeded > SAFE_BOTTOM_Y) {
          drawBlockOuterBorder(doc, blockSegmentTopY, cursorY);
          openContinuationPage();
          blockSegmentTopY = cursorY;
          cursorY = drawDayBlockHeader(doc, block, cursorY, true);
        }
        cursorY = drawSubGroupBanner(doc, subGroup, cursorY);
      }

      for (let rIdx = 0; rIdx < rows.length; rIdx++) {
        const { row, measured } = rows[rIdx];
        const isLastRowInBlock =
          subGroup === block.subGroups[block.subGroups.length - 1] &&
          rIdx === rows.length - 1;
        const neededH = measured.height + (isLastRowInBlock ? subtotalH : 0);

        if (cursorY + neededH > SAFE_BOTTOM_Y) {
          drawBlockOuterBorder(doc, blockSegmentTopY, cursorY);
          openContinuationPage();
          blockSegmentTopY = cursorY;
          cursorY = drawDayBlockHeader(doc, block, cursorY, true);
          if (hasSubGroups) {
            cursorY = drawSubGroupBanner(doc, subGroup, cursorY);
          }
        }

        cursorY = drawActivityRow(
          doc,
          row,
          measured,
          cursorY,
          rowVisualIndex % 2 === 1
        );
        rowVisualIndex += 1;
      }
    }

    if (showDailySubtotal) {
      if (cursorY + subtotalH > SAFE_BOTTOM_Y) {
        drawBlockOuterBorder(doc, blockSegmentTopY, cursorY);
        openContinuationPage();
        blockSegmentTopY = cursorY;
        cursorY = drawDayBlockHeader(doc, block, cursorY, true);
      }
      cursorY = drawDaySubtotalRow(doc, block, cursorY);
    }

    drawBlockOuterBorder(doc, blockSegmentTopY, cursorY);
    cursorY += 3.0;
  }

  // Barra final consolidada de TOTAL GERAL
  if (cursorY + 9.5 > SAFE_BOTTOM_Y) {
    openContinuationPage();
  }
  drawGrandTotalBar(doc, data, cursorY + 0.6);
}

function drawEmptyStateCard(doc: jsPDF, y: number): void {
  const h = 88;
  drawCardFrame(doc, MARGIN_X, y, CONTENT_W, h, COLORS.white, COLORS.borderLight);

  doc.setFillColor(...COLORS.surfaceSubtle);
  doc.roundedRect(MARGIN_X + 26, y + 22, CONTENT_W - 52, 42, 2.5, 2.5, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(...COLORS.inkPrimary);
  doc.text('Nenhuma atividade registrada no período filtrado', PAGE_W / 2, y + 39, {
    align: 'center',
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.0);
  doc.setTextColor(...COLORS.inkSecondary);
  doc.text(
    'Ajuste o intervalo de datas ou os filtros de encarregado, frente, fazenda e status para gerar as análises visuais e a listagem por dia.',
    PAGE_W / 2,
    y + 47,
    { align: 'center', maxWidth: 112 }
  );
}

// ============================================================================
// Construtor Principal do Documento PDF (A4 Retrato)
// ============================================================================
export async function buildRdoPdfDocument(
  rdos: AdminRdoDetail[],
  metrics: AdminDashboardMetrics,
  periodLabel: string,
  customTitle?: string,
  options?: PdfExportOptions
): Promise<jsPDF> {
  const { default: JsPDF } = await import('jspdf');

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
    orientation: 'portrait',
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

  // Fundo limpo da página 1
  doc.setFillColor(...COLORS.surfacePage);
  doc.rect(0, 0, PAGE_W, PAGE_H, 'F');

  // 1. Cabeçalho institucional
  drawExecutiveHeader(doc, data, logoDataUrl, emittedAt);

  // 2. KPIs no topo (2 cards: Período Filtrado + Valor Total)
  const afterKpisY = drawKpiCards(doc, data, 24.5);

  if (data.dayBlocks.length === 0) {
    drawEmptyStateCard(doc, afterKpisY + 5);
  } else {
    // 3. Análises visuais lado a lado (Evolução Diária + Desempenho por Encarregado)
    const chartsY = afterKpisY + 4.2;
    const chartsH = data.foremanComparison.length >= 5 ? 60 : 52;
    const gap = 3.8;
    const leftChartW = 109;
    const rightChartW = CONTENT_W - leftChartW - gap; // 75.2mm

    drawRevenueEvolutionChart(doc, data, MARGIN_X, chartsY, leftChartW, chartsH);
    drawForemanComparisonChart(
      doc,
      data,
      MARGIN_X + leftChartW + gap,
      chartsY,
      rightChartW,
      chartsH
    );

    // 4. Listagem resumida por blocos de dia (prioriza caber na Página 1 e pagina se necessário)
    const listingStartY = chartsY + chartsH + 6.5;
    drawDayBlockListing(doc, data, listingStartY);
  }

  // Rodapé institucional e paginação em todas as páginas
  drawPageFooters(doc);

  return doc;
}

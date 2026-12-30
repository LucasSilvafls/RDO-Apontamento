import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAdminRdoDetails,
  computeAdminDashboardMetrics,
  roundTo,
} from './calculations';
import {
  buildPdfReportData,
  buildRdoPdfDocument,
  computeNiceAxisMax,
  formatBRLPdf,
  formatCompactBRL,
} from './pdf-report';
import {
  SEED_ACTIVITIES,
  SEED_AUXILIARIES,
  SEED_PROFILES,
  buildSeedRdos,
} from './seed-data';
import type { AdminRdoDetail } from './types';

test('buildPdfReportData preserves exact financial totals, 6-column rows, and daily schedules', () => {
  const rdos = buildSeedRdos();
  const details = buildAdminRdoDetails(
    rdos,
    SEED_ACTIVITIES,
    SEED_AUXILIARIES,
    SEED_PROFILES
  );
  const metrics = computeAdminDashboardMetrics(details);

  const report = buildPdfReportData(
    details,
    metrics,
    '10/12/2026 até 30/12/2026',
    undefined,
    'Todas as Frentes'
  );

  // KPI accuracy
  assert.equal(report.producaoTotal, metrics.producaoTotal);
  assert.equal(report.totalAtividades, metrics.totalAtividades);
  assert.equal(report.totalRdos, metrics.totalRdos);
  assert.equal(report.diasProdutivos, metrics.diasProdutivos);

  // Summarized table rows match exact activity count & financial sum
  assert.equal(report.tableRows.length, metrics.totalAtividades);
  const tableSum = roundTo(
    report.tableRows.reduce((acc, row) => acc + row.valorTotal, 0),
    2
  );
  assert.equal(tableSum, metrics.producaoTotal);

  // Every monetary string is formatted in Reais (R$) without NBSP issues
  for (const row of report.tableRows) {
    assert.ok(row.valorUnitarioFormatado.startsWith('R$ '));
    assert.ok(row.valorTotalFormatado.startsWith('R$ '));
    assert.equal(row.valorUnitarioFormatado.includes('\u00A0'), false);
    assert.equal(row.valorTotalFormatado.includes('\u00A0'), false);
    assert.ok(row.data.match(/^\d{2}\/\d{2}\/\d{4}$/));
    assert.ok(row.encarregado.length > 0);
    assert.ok(row.fazenda.length > 0);
    assert.ok(row.atividade.length > 0);
  }

  // Daily schedule totals match total activities across all days and segments
  const scheduledTotal = report.dailySchedule.reduce(
    (acc, day) => acc + day.totalAtividades,
    0
  );
  assert.equal(scheduledTotal, metrics.totalAtividades);
  for (const day of report.dailySchedule) {
    const segSum = day.segments.reduce((acc, seg) => acc + seg.count, 0);
    assert.equal(segSum, day.totalAtividades);
  }

  // Foreman comparison shares sum close to 100%
  assert.equal(report.foremanComparison.length, metrics.comparacaoEncarregados.length);
  const shareSum = report.foremanComparison.reduce((acc, f) => acc + f.sharePct, 0);
  assert.ok(Math.abs(shareSum - 100) < 0.3);
});

test('buildPdfReportData aggregates foremen beyond 6 into Outros bucket without losing precision', () => {
  const baseDetails = buildAdminRdoDetails(
    buildSeedRdos(),
    SEED_ACTIVITIES,
    SEED_AUXILIARIES,
    SEED_PROFILES
  );
  const sample = baseDetails[0];
  const syntheticRdos: AdminRdoDetail[] = Array.from({ length: 8 }, (_, idx) => ({
    ...sample,
    id: `rdo-syn-${idx}`,
    data_rdo: `2026-12-${String(10 + idx).padStart(2, '0')}`,
    encarregado_id: `enc-${idx}`,
    encarregado_nome: `Encarregado ${idx + 1}`,
  }));

  const metrics = computeAdminDashboardMetrics(syntheticRdos);
  const report = buildPdfReportData(syntheticRdos, metrics, '10/12/2026 até 17/12/2026');

  assert.equal(report.foremanComparison.length, 6);
  assert.equal(report.foremanComparison[5].encarregadoId, '__outros__');
  assert.equal(report.foremanComparison[5].nome, 'Outros (3)');

  const foremanTotal = roundTo(
    report.foremanComparison.reduce((acc, f) => acc + f.valor, 0),
    2
  );
  assert.equal(foremanTotal, metrics.producaoTotal);
});

test('buildRdoPdfDocument generates valid multi-page PDF for data and single-page PDF for empty state', async () => {
  const rdos = buildSeedRdos();
  const details = buildAdminRdoDetails(
    rdos,
    SEED_ACTIVITIES,
    SEED_AUXILIARIES,
    SEED_PROFILES
  );
  const metrics = computeAdminDashboardMetrics(details);

  const doc = await buildRdoPdfDocument(
    details,
    metrics,
    '10/12/2026 até 30/12/2026',
    undefined,
    { logoDataUrl: null }
  );
  assert.ok(doc.getNumberOfPages() >= 2);
  const bytes = doc.output('arraybuffer');
  assert.ok(bytes.byteLength > 2000);

  // Empty state renders a clean single page without throwing
  const emptyMetrics = computeAdminDashboardMetrics([]);
  const emptyDoc = await buildRdoPdfDocument(
    [],
    emptyMetrics,
    '01/12/2026 até 31/12/2026',
    undefined,
    { logoDataUrl: null }
  );
  assert.equal(emptyDoc.getNumberOfPages(), 1);
});

test('formatting and axis helper utilities produce clean executive values', () => {
  assert.equal(formatBRLPdf(12345.67), 'R$ 12.345,67');
  assert.equal(formatCompactBRL(0), 'R$ 0');
  assert.equal(formatCompactBRL(850), 'R$ 850');
  assert.equal(formatCompactBRL(4250), 'R$ 4,3k');
  assert.equal(formatCompactBRL(24500), 'R$ 24,5k');
  assert.equal(formatCompactBRL(24000), 'R$ 24k');
  assert.equal(computeNiceAxisMax(0, true), 4);
  assert.equal(computeNiceAxisMax(7, true), 8);
  assert.equal(computeNiceAxisMax(13, true), 20);
  assert.ok(computeNiceAxisMax(18400, false) >= 18400);
});

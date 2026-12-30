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

test('buildPdfReportData preserves exact financial totals and groups rows into day blocks', () => {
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

  // Day blocks match productive days and exact financial sum
  assert.equal(report.dayBlocks.length, metrics.diasProdutivos);
  const dayBlocksSum = roundTo(
    report.dayBlocks.reduce((acc, block) => acc + block.valorTotalDia, 0),
    2
  );
  assert.equal(dayBlocksSum, metrics.producaoTotal);

  const dayBlocksActivities = report.dayBlocks.reduce(
    (acc, block) => acc + block.totalAtividades,
    0
  );
  assert.equal(dayBlocksActivities, metrics.totalAtividades);

  // Every monetary string is formatted in Reais (R$) without NBSP issues
  for (const block of report.dayBlocks) {
    assert.ok(block.valorTotalDiaFormatado.startsWith('R$ '));
    assert.equal(block.valorTotalDiaFormatado.includes('\u00A0'), false);
    for (const sub of block.subGroups) {
      for (const row of sub.items) {
        assert.ok(row.quantidade > 0);
        assert.ok(row.quantidadeFormatada.includes(row.unidade));
        assert.equal(row.quantidadeFormatada.includes('\u00A0'), false);
        assert.ok(row.valorUnitarioFormatado.startsWith('R$ '));
        assert.ok(row.valorTotalFormatado.startsWith('R$ '));
        assert.equal(row.valorUnitarioFormatado.includes('\u00A0'), false);
        assert.equal(row.valorTotalFormatado.includes('\u00A0'), false);
        assert.ok(row.atividade.length > 0);
      }
    }
  }

  // Foreman comparison shares sum close to 100%
  assert.equal(report.foremanComparison.length, metrics.comparacaoEncarregados.length);
  const shareSum = report.foremanComparison.reduce((acc, f) => acc + f.sharePct, 0);
  assert.ok(Math.abs(shareSum - 100) < 0.3);
});

test('buildPdfReportData unifies singleHeader when a day has one encarregado and fazenda', () => {
  const details = buildAdminRdoDetails(
    buildSeedRdos(),
    SEED_ACTIVITIES,
    SEED_AUXILIARIES,
    SEED_PROFILES
  );
  const singleDay = details.filter((d) => d.data_rdo === details[details.length - 1].data_rdo);
  const metrics = computeAdminDashboardMetrics(singleDay);
  const report = buildPdfReportData(singleDay, metrics, '19/12/2026');

  assert.equal(report.dayBlocks.length, 1);
  assert.ok(report.dayBlocks[0].singleHeader !== null);
  assert.equal(report.dayBlocks[0].singleHeader?.encarregado, singleDay[0].encarregado_nome);
  assert.equal(report.dayBlocks[0].singleHeader?.fazenda, singleDay[0].fazenda_nome);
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

test('buildRdoPdfDocument generates A4 portrait PDFs fitting compact reports on 1 page', async () => {
  const details = buildAdminRdoDetails(
    buildSeedRdos(),
    SEED_ACTIVITIES,
    SEED_AUXILIARIES,
    SEED_PROFILES
  );

  // Single RDO fits cleanly on 1 portrait page
  const single = [details[0]];
  const singleMetrics = computeAdminDashboardMetrics(single);
  const singleDoc = await buildRdoPdfDocument(
    single,
    singleMetrics,
    '30/12/2026',
    undefined,
    { logoDataUrl: null }
  );
  assert.equal(singleDoc.getNumberOfPages(), 1);
  assert.ok(singleDoc.internal.pageSize.getHeight() > singleDoc.internal.pageSize.getWidth());

  // 2 days / compact set fits cleanly on 1 portrait page
  const twoDays = [details[0], details[details.length - 1]];
  const twoDaysMetrics = computeAdminDashboardMetrics(twoDays);
  const twoDaysDoc = await buildRdoPdfDocument(
    twoDays,
    twoDaysMetrics,
    '19/12/2026 até 30/12/2026',
    undefined,
    { logoDataUrl: null }
  );
  assert.equal(twoDaysDoc.getNumberOfPages(), 1);

  // Empty state renders a clean single portrait page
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

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assertAdminRole,
  assertManagementRole,
  buildAdminRdoDetails,
  calculateArea,
  calculateDirect,
  calculateFinancialValue,
  calculateHourmeter,
  calculateUnitBatch,
  calculateVolume,
  canEditRdo,
  computeAdminDashboardMetrics,
  computeOperationalAnalytics,
  filterAdminRdos,
  formatFormulaSummary,
  isElevacaoEstradaPackGroup,
  isManagementRole,
  isValidIsoDate,
  normalizeEquipmentLabel,
  normalizeUserRole,
  resolveAllowedEquipmentsForActivity,
  resolveDateRange,
  resolveDmtActivity,
  resolveElevacaoEstradaActivity,
  resolveFieldHeaderHydration,
  stripTariffsForField,
} from './calculations';
import {
  SEED_ACTIVITIES,
  SEED_AUXILIARIES,
  SEED_PROFILES,
  buildSeedRdos,
} from './seed-data';
import type { DashboardFilters } from './types';

test('calculateVolume computes C × L × E and rejects non-positive values', () => {
  const ok = calculateVolume(840, 4, 0.2);
  assert.equal(ok.ok, true);
  assert.equal(ok.value, 672);

  assert.equal(calculateVolume(0, 4, 0.2).ok, false);
  assert.equal(calculateVolume(840, -1, 0.2).ok, false);
  assert.equal(calculateVolume(840, 4, 0).ok, false);
});

test('calculateArea computes C × L × fator with default fator=1', () => {
  const simple = calculateArea(3200, 6);
  assert.equal(simple.ok, true);
  assert.equal(simple.value, 19200);

  const factored = calculateArea(100, 5, 1.5);
  assert.equal(factored.ok, true);
  assert.equal(factored.value, 750);

  assert.equal(calculateArea(0, 5, 1).ok, false);
});

test('calculateHourmeter strictly requires HF > HI', () => {
  const ok = calculateHourmeter(5178.1, 5182.4);
  assert.equal(ok.ok, true);
  assert.equal(ok.value, 4.3);

  const equalFail = calculateHourmeter(5180, 5180);
  assert.equal(equalFail.ok, false);

  const lowerFail = calculateHourmeter(5182.4, 5178.1);
  assert.equal(lowerFail.ok, false);
});

test('calculateUnitBatch sums multiple lines and rejects invalid rows', () => {
  const ok = calculateUnitBatch([
    { quantidade: 4, talhao: 'T-10', trecho: 'KM 1' },
    { quantidade: 3, talhao: 'T-11', trecho: 'KM 2' },
    { quantidade: 5, talhao: 'T-12', trecho: 'KM 3' },
  ]);
  assert.equal(ok.ok, true);
  assert.equal(ok.value, 12);

  assert.equal(calculateUnitBatch([]).ok, false);
  assert.equal(calculateUnitBatch([{ quantidade: 0, talhao: 'T-10', trecho: 'KM 1' }]).ok, false);
});

test('calculateDirect validates positive quantities', () => {
  assert.equal(calculateDirect(85).value, 85);
  assert.equal(calculateDirect(0).ok, false);
  assert.equal(calculateDirect(-10).ok, false);
});

test('calculateFinancialValue uses Preço 1,50% rounded to 2 decimal places', () => {
  // Preparo de Leito (20cm): 672 m³ × R$ 12,90 = R$ 8.668,80
  assert.equal(calculateFinancialValue(672, 12.9), 8668.8);
  // Motoniveladora: 4.3 HT × R$ 635,71 = R$ 2.733,55
  assert.equal(calculateFinancialValue(4.3, 635.71), 2733.55);
});

test('stripTariffsForField completely removes preco_1_50 from field catalog', () => {
  const stripped = stripTariffsForField(SEED_ACTIVITIES);
  assert.equal(stripped.length, SEED_ACTIVITIES.length);
  for (const act of stripped) {
    assert.equal('preco_1_50' in act, false);
  }
});

test('RBAC guards separate encarregado, gestor, and admin permissions properly', () => {
  const encarregado = SEED_PROFILES.find((p) => p.role === 'encarregado')!;
  const gestor = SEED_PROFILES.find((p) => p.role === 'gestor')!;
  const admin = SEED_PROFILES.find((p) => p.role === 'admin')!;

  assert.equal(normalizeUserRole('admin'), 'admin');
  assert.equal(normalizeUserRole('gestor'), 'gestor');
  assert.equal(normalizeUserRole('encarregado'), 'encarregado');
  assert.equal(normalizeUserRole('unknown'), 'encarregado');

  assert.equal(isManagementRole('admin'), true);
  assert.equal(isManagementRole('gestor'), true);
  assert.equal(isManagementRole('encarregado'), false);

  // Strict admin-only operations (Cadastros, Tarifas, Usuários)
  assert.throws(() => assertAdminRole(encarregado));
  assert.throws(() => assertAdminRole(gestor));
  assert.doesNotThrow(() => assertAdminRole(admin));

  // Management panels (Indicadores, Analítico, Fila de Conferência)
  assert.throws(() => assertManagementRole(encarregado));
  assert.doesNotThrow(() => assertManagementRole(gestor));
  assert.doesNotThrow(() => assertManagementRole(admin));

  assert.equal(canEditRdo(encarregado, { travado: true }), false);
  assert.equal(canEditRdo(gestor, { travado: true }), true);
  assert.equal(canEditRdo(admin, { travado: true }), true);
});

test('resolveDmtActivity switches SAP tariff automatically by DMT band', () => {
  const band1 = resolveDmtActivity(SEED_ACTIVITIES, 'transporte_solos', '0 a 2,5 km');
  const band2 = resolveDmtActivity(SEED_ACTIVITIES, 'transporte_solos', '2,5 a 5 km');
  assert.equal(band1?.codigo_sap, '4000623');
  assert.equal(band2?.codigo_sap, '4000624');
});

test('formatFormulaSummary produces human-readable engineering formulas', () => {
  const volText = formatFormulaSummary(
    {
      comprimento: 840,
      largura: 4,
      espessura_fator: 0.2,
      horimetro_inicial: null,
      horimetro_final: null,
      quantidade_calculada: 672,
    },
    'volume',
    'M³'
  );
  assert.equal(volText, '840 × 4 × 0,2 = 672 M³');

  const hmText = formatFormulaSummary(
    {
      comprimento: null,
      largura: null,
      espessura_fator: null,
      horimetro_inicial: 5178.1,
      horimetro_final: 5182.4,
      quantidade_calculada: 4.3,
    },
    'hourmeter',
    'HT'
  );
  assert.equal(hmText, 'HI 5.178,1 / HF 5.182,4 = 4,3 HT');
});

test('Admin dashboard filters and KPI metrics aggregate accurately across foremen', () => {
  const rdos = buildSeedRdos();
  const details = buildAdminRdoDetails(rdos, SEED_ACTIVITIES, SEED_AUXILIARIES, SEED_PROFILES);

  const range15 = resolveDateRange('15_dias', '', '', new Date());
  assert.ok(range15.start <= range15.end);

  const filters: DashboardFilters = {
    preset: '20_dias',
    customStart: '',
    customEnd: '',
    encarregadoId: 'all',
    frenteId: 'all',
    fazendaId: 'all',
    status: 'all',
  };
  const filtered = filterAdminRdos(details, filters, new Date());
  const metrics = computeAdminDashboardMetrics(filtered);

  assert.equal(metrics.totalRdos, rdos.length);
  assert.ok(metrics.producaoTotal > 50000);
  assert.equal(metrics.comparacaoEncarregados.length, 2);
  assert.ok(metrics.totaisPorUnidade['M³'] > 0);
  assert.ok(metrics.totaisPorUnidade['M²'] > 0);
  assert.ok(metrics.totaisPorUnidade['HT'] > 0);
  assert.ok(metrics.topAtividades.length > 0);
});

test('computeOperationalAnalytics aggregates volume by service front and equipment hourmeters accurately', () => {
  const rdos = buildSeedRdos();
  const details = buildAdminRdoDetails(rdos, SEED_ACTIVITIES, SEED_AUXILIARIES, SEED_PROFILES);

  const analytics = computeOperationalAnalytics(details);

  assert.equal(analytics.totalRdos, details.length);
  assert.equal(analytics.volumePorFrente.length, 2);
  assert.ok(analytics.totalVolumeM3 > 0);
  assert.ok(analytics.totalAreaM2 > 0);
  assert.ok(analytics.totalHorasHT > 0);
  assert.ok(analytics.frenteLider !== null);
  assert.ok(analytics.equipamentoLider !== null);

  const sumFrontVolume = analytics.volumePorFrente.reduce((acc, f) => acc + f.volumeM3, 0);
  assert.ok(Math.abs(sumFrontVolume - analytics.totalVolumeM3) < 0.01);

  assert.ok(analytics.evolucaoVolumePorFrente.length > 0);
  const sumDailyM3 = analytics.evolucaoVolumePorFrente.reduce((acc, d) => acc + d.totalM3, 0);
  assert.ok(Math.abs(sumDailyM3 - analytics.totalVolumeM3) < 0.01);

  assert.ok(analytics.horimetroPorEquipamento.length >= 3);
  const mn13 = analytics.horimetroPorEquipamento.find((e) => e.equipamento === 'MN-13');
  assert.ok(mn13 !== undefined);
  assert.ok(mn13.horasTrabalhadas > 0);
  assert.ok(mn13.horimetroInicialMin !== null && mn13.horimetroFinalMax !== null);
  assert.ok(mn13.horimetroFinalMax > mn13.horimetroInicialMin);

  const sumFleetDaily = analytics.evolucaoHorasFrota.reduce((acc, d) => acc + d.horasTotais, 0);
  assert.ok(Math.abs(sumFleetDaily - analytics.totalHorasHT) < 0.05);

  assert.equal(normalizeEquipmentLabel('  MN-13  '), 'MN-13');
  assert.equal(normalizeEquipmentLabel('   '), 'Sem Equipamento');

  const empty = computeOperationalAnalytics([]);
  assert.equal(empty.totalRdos, 0);
  assert.equal(empty.totalVolumeM3, 0);
  assert.equal(empty.totalHorasHT, 0);
  assert.equal(empty.frenteLider, null);
  assert.equal(empty.equipamentoLider, null);
  assert.deepEqual(empty.volumePorFrente, []);
  assert.deepEqual(empty.horimetroPorEquipamento, []);
});

test('resolveAllowedEquipmentsForActivity applies manual links first, then hybrid auto-matching, then all', () => {
  const equipamentos = [
    ...SEED_AUXILIARIES.filter((a) => a.tipo === 'equipamento'),
    {
      id: 'aux-eq-plat',
      tipo: 'equipamento' as const,
      nome: 'CP-01 — Caminhão Plataforma',
      codigo: 'CP-01',
      ativo: true,
      created_at: '2026-01-10T08:00:00Z',
    },
  ];

  // 1. Vínculo manual do ADM tem prioridade total
  const manual = resolveAllowedEquipmentsForActivity(
    {
      nome_amigavel: 'Diária — Caminhão Plataforma',
      nome_tecnico_sap: 'T1-CAMINHAO PLATAFORMA (DIARIA)',
      unidade: 'DIÁRIA',
      equipamentos_permitidos: ['aux-eq-6'], // ADM vinculou manualmente o PR-02
    },
    equipamentos
  );
  assert.equal(manual.mode, 'manual');
  assert.deepEqual(
    manual.equipamentos.map((e) => e.codigo),
    ['PR-02']
  );

  // 2. Modo automático híbrido para Diária — Caminhão Plataforma
  const autoPlataforma = resolveAllowedEquipmentsForActivity(
    {
      nome_amigavel: 'Diária — Caminhão Plataforma',
      nome_tecnico_sap: 'T1-CAMINHAO PLATAFORMA (DIARIA)',
      unidade: 'DIÁRIA',
      equipamentos_permitidos: null,
    },
    equipamentos
  );
  assert.equal(autoPlataforma.mode, 'auto');
  assert.deepEqual(
    autoPlataforma.equipamentos.map((e) => e.codigo),
    ['CP-01']
  );

  // 3. Modo automático diferencia Retroescavadeira de Escavadeira Hidráulica
  const autoRetro = resolveAllowedEquipmentsForActivity(
    {
      nome_amigavel: 'À Disposição — Retroescavadeira',
      nome_tecnico_sap: 'T1-RETRO ESCAV (A DISPOSICAO)',
      unidade: 'HD',
      equipamentos_permitidos: null,
    },
    equipamentos
  );
  assert.equal(autoRetro.mode, 'auto');
  assert.deepEqual(
    autoRetro.equipamentos.map((e) => e.codigo),
    ['RE-04']
  );

  const autoEscav = resolveAllowedEquipmentsForActivity(
    {
      nome_amigavel: 'À Disposição — Escavadeira Hidráulica',
      nome_tecnico_sap: 'T1-ESCAV HIDRAULICA (A DISPOSICAO)',
      unidade: 'HD',
      equipamentos_permitidos: null,
    },
    equipamentos
  );
  assert.equal(autoEscav.mode, 'auto');
  assert.deepEqual(
    autoEscav.equipamentos.map((e) => e.codigo),
    ['PC-13']
  );

  // 4. Modo automático associa Caçamba a Basculante
  const autoCacamba = resolveAllowedEquipmentsForActivity(
    {
      nome_amigavel: 'Diária — Caminhão Caçamba',
      nome_tecnico_sap: 'T1-CAMINHAO CACAMBA (DIARIA)',
      unidade: 'DIÁRIA',
      equipamentos_permitidos: null,
    },
    equipamentos
  );
  assert.equal(autoCacamba.mode, 'auto');
  assert.deepEqual(
    autoCacamba.equipamentos.map((e) => e.codigo),
    ['CB-21']
  );

  // 5. Atividades genéricas continuam exibindo todos os equipamentos ativos
  const generic = resolveAllowedEquipmentsForActivity(
    {
      nome_amigavel: 'Patrolamento de Estrada',
      nome_tecnico_sap: 'T1-PATROLAMENTO',
      unidade: 'M²',
      equipamentos_permitidos: null,
    },
    equipamentos
  );
  assert.equal(generic.mode, 'all');
  assert.equal(generic.equipamentos.length, equipamentos.length);
});

test('resolveElevacaoEstradaActivity resolves pack combinations with combined tariffs', () => {
  const act10Dmt1 = resolveElevacaoEstradaActivity(SEED_ACTIVITIES, '10cm', '0 - 2,5 km');
  assert.ok(act10Dmt1);
  assert.equal(isElevacaoEstradaPackGroup(act10Dmt1.grupo_dmt), true);
  assert.equal(act10Dmt1.codigo_sap, 'PACK-EE10-01');
  // 9.84 (Leito 10cm) + 5.57 (Escavação/Carregamento) + 13.31 (DMT 0-2,5 km) = 28.72
  assert.equal(act10Dmt1.preco_1_50, 28.72);

  const act25Dmt15 = resolveElevacaoEstradaActivity(SEED_ACTIVITIES, '25cm', '45 - 50 km');
  assert.ok(act25Dmt15);
  assert.equal(act25Dmt15.codigo_sap, 'PACK-EE25-15');
  // 18.48 (Leito 25cm) + 5.57 (Escavação/Carregamento) + 171.18 (DMT 45-50 km) = 195.23
  assert.equal(act25Dmt15.preco_1_50, 195.23);

  // Volume calculation × combined tariff: 100 × 4 × 0.25 = 100 m³ × 195.23 = R$ 19.523,00
  const vol = calculateVolume(100, 4, 0.25);
  assert.equal(vol.ok, true);
  assert.equal(calculateFinancialValue(vol.value, act25Dmt15.preco_1_50), 19523);
});

test('isValidIsoDate validates real calendar dates in YYYY-MM-DD format', () => {
  assert.equal(isValidIsoDate('2026-12-30'), true);
  assert.equal(isValidIsoDate('2024-02-29'), true);
  assert.equal(isValidIsoDate('2026-02-29'), false);
  assert.equal(isValidIsoDate('2026-02-31'), false);
  assert.equal(isValidIsoDate(''), false);
  assert.equal(isValidIsoDate(null), false);
  assert.equal(isValidIsoDate('30/12/2026'), false);
});

test('resolveFieldHeaderHydration preserves user-selected date and draft date without resetting to today', () => {
  const defaults = {
    data_rdo: '2026-12-30',
    empresa: 'Casagrande',
    frente_id: 'frente-default',
    fazenda_id: 'faz-default',
    tecnico_id: 'tec-default',
    tst_id: 'tst-default',
  };

  const last = {
    data_rdo: '2026-12-20',
    empresa: 'Casagrande',
    frente_id: 'frente-last',
    fazenda_id: 'faz-last',
    tecnico_id: 'tec-last',
    tst_id: 'tst-last',
  };

  // 1. User picked a date and fazenda at the start before async hydration finished
  const editedDuringLoad = resolveFieldHeaderHydration({
    current: { ...defaults, data_rdo: '2026-12-28', fazenda_id: 'faz-user' },
    editedFields: new Set(['data_rdo', 'fazenda_id']),
    last,
    draftDate: null,
    hasDraftItems: false,
    defaults,
  });
  assert.equal(editedDuringLoad.data_rdo, '2026-12-28');
  assert.equal(editedDuringLoad.fazenda_id, 'faz-user');
  assert.equal(editedDuringLoad.frente_id, 'frente-last');

  // 2. Same-day reload after picking date (even before adding items) restores draft date
  const sameDayReload = resolveFieldHeaderHydration({
    current: defaults,
    editedFields: new Set(),
    last,
    draftDate: { data_rdo: '2026-12-27', updated_on: '2026-12-30' },
    hasDraftItems: false,
    defaults,
  });
  assert.equal(sameDayReload.data_rdo, '2026-12-27');

  // 3. Next-day reload with saved draft items restores draft date
  const nextDayWithDraft = resolveFieldHeaderHydration({
    current: defaults,
    editedFields: new Set(),
    last,
    draftDate: { data_rdo: '2026-12-29', updated_on: '2026-12-29' },
    hasDraftItems: true,
    defaults,
  });
  assert.equal(nextDayWithDraft.data_rdo, '2026-12-29');

  // 4. Next-day fresh session with NO draft items defaults back to today (not old submitted date)
  const nextDayFresh = resolveFieldHeaderHydration({
    current: defaults,
    editedFields: new Set(),
    last,
    draftDate: { data_rdo: '2026-12-29', updated_on: '2026-12-29' },
    hasDraftItems: false,
    defaults,
  });
  assert.equal(nextDayFresh.data_rdo, '2026-12-30');
  assert.equal(nextDayFresh.frente_id, 'frente-last');
});

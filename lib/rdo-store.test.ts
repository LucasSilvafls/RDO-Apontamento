import test from 'node:test';
import assert from 'node:assert/strict';
import {
  fetchAllPages,
  getAdminPendingRdosCount,
  getAdminRdoDetails,
} from './rdo-store';
import { SEED_PROFILES } from './seed-data';

test('fetchAllPages fetches beyond 1.000 rows across multiple batches without silent truncation', async () => {
  const totalRows = 1250;
  const dataset = Array.from({ length: totalRows }, (_, index) => ({
    id: `rdo-${index + 1}`,
  }));

  const requestedRanges: Array<[number, number]> = [];
  const result = await fetchAllPages<{ id: string }>(async (from, to) => {
    requestedRanges.push([from, to]);
    return {
      data: dataset.slice(from, to + 1),
      error: null,
    };
  }, 500);

  assert.equal(result.length, totalRows);
  assert.equal(result[0]?.id, 'rdo-1');
  assert.equal(result[totalRows - 1]?.id, 'rdo-1250');
  assert.deepEqual(requestedRanges, [
    [0, 499],
    [500, 999],
    [1000, 1499],
  ]);
});

test('fetchAllPages stops cleanly when total rows is an exact multiple of pageSize', async () => {
  const dataset = Array.from({ length: 1000 }, (_, i) => ({ id: `rdo-${i + 1}` }));
  const requestedRanges: Array<[number, number]> = [];

  const result = await fetchAllPages<{ id: string }>(async (from, to) => {
    requestedRanges.push([from, to]);
    return {
      data: dataset.slice(from, to + 1),
      error: null,
    };
  }, 500);

  assert.equal(result.length, 1000);
  assert.deepEqual(requestedRanges, [
    [0, 499],
    [500, 999],
    [1000, 1499],
  ]);
});

test('fetchAllPages propagates Supabase query errors instead of returning partial data', async () => {
  await assert.rejects(
    () =>
      fetchAllPages<{ id: string }>(async (from) => {
        if (from === 0) {
          return { data: [{ id: '1' }, { id: '2' }], error: null };
        }
        return { data: null, error: { message: 'connection reset' } };
      }, 2),
    /connection reset/
  );
});

test('getAdminRdoDetails respects date/status filters while getAdminPendingRdosCount stays global', async () => {
  const admin = SEED_PROFILES.find((p) => p.role === 'admin')!;
  const allDetails = await getAdminRdoDetails(admin);
  assert.ok(allDetails.length > 0);

  const expectedGlobalPending = allDetails.filter(
    (r) => r.status_conferencia === 'pendente'
  ).length;
  const globalPending = await getAdminPendingRdosCount(admin);
  assert.equal(globalPending, expectedGlobalPending);

  // Recorte vazio (data no passado distante) não afeta a contagem global de pendentes
  const emptyWindow = await getAdminRdoDetails(admin, {
    startDate: '2000-01-01',
    endDate: '2000-01-31',
  });
  assert.equal(emptyWindow.length, 0);
  assert.equal(await getAdminPendingRdosCount(admin), expectedGlobalPending);

  // Filtro de status funciona igualmente no modo local
  const onlyPending = await getAdminRdoDetails(admin, { status: 'pendente' });
  assert.equal(onlyPending.length, expectedGlobalPending);
  for (const rdo of onlyPending) {
    assert.equal(rdo.status_conferencia, 'pendente');
  }
});

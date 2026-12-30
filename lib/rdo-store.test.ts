import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createDebouncedScheduler,
  createRealtimeRefreshCoordinator,
  fetchAllPages,
  getAdminPendingRdosCount,
  getAdminRdoDetails,
  REALTIME_DEBOUNCE_MS,
  REALTIME_MAX_WAIT_MS,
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

function createFakeClock() {
  let currentTime = 0;
  let nextId = 1;
  const timers = new Map<number, { fireAt: number; fn: () => void }>();

  return {
    now: () => currentTime,
    setTimeoutFn: (fn: () => void, ms: number) => {
      const id = nextId++;
      timers.set(id, { fireAt: currentTime + ms, fn });
      return id as unknown as ReturnType<typeof setTimeout>;
    },
    clearTimeoutFn: (id: ReturnType<typeof setTimeout>) => {
      timers.delete(id as unknown as number);
    },
    advanceBy: (ms: number) => {
      const target = currentTime + ms;
      while (true) {
        let nextTimer: [number, { fireAt: number; fn: () => void }] | null = null;
        for (const entry of timers.entries()) {
          if (entry[1].fireAt <= target) {
            if (!nextTimer || entry[1].fireAt < nextTimer[1].fireAt) {
              nextTimer = entry;
            }
          }
        }
        if (!nextTimer) break;
        const [id, timer] = nextTimer;
        timers.delete(id);
        currentTime = timer.fireAt;
        timer.fn();
      }
      currentTime = target;
    },
  };
}

test('createDebouncedScheduler coalesces bursts into 1 flush and respects maxWait under continuous load', () => {
  const clock = createFakeClock();
  let flushes = 0;

  const scheduler = createDebouncedScheduler(() => {
    flushes++;
  }, {
    debounceMs: REALTIME_DEBOUNCE_MS,
    maxWaitMs: REALTIME_MAX_WAIT_MS,
    setTimeoutFn: clock.setTimeoutFn,
    clearTimeoutFn: clock.clearTimeoutFn,
  });

  // 1) Rajada de 15 eventos em 1,5s dispara apenas 1 atualização após 2,5s de silêncio
  for (let i = 0; i < 15; i++) {
    scheduler.schedule();
    clock.advanceBy(100);
  }
  assert.equal(flushes, 0);
  clock.advanceBy(2400);
  assert.equal(flushes, 1);

  // 2) Fluxo contínuo (1 evento a cada 1s) ainda dispara no limite maxWait (8s) sem travar
  flushes = 0;
  for (let sec = 0; sec < 10; sec++) {
    scheduler.schedule();
    clock.advanceBy(1000);
  }
  assert.equal(flushes, 1);

  // 3) Cancel limpa pendências sem disparar
  scheduler.cancel();
  clock.advanceBy(10000);
  assert.equal(flushes, 1);
});

test('createRealtimeRefreshCoordinator coalesces in-flight calls, pauses when hidden, and suppresses self-mutation echoes', async () => {
  let hidden = false;
  let now = 1000;
  let refreshCount = 0;
  let releaseFirstFetch!: () => void;

  const coordinator = createRealtimeRefreshCoordinator(
    () => {
      refreshCount++;
    },
    {
      suppressWindowMs: 3000,
      isHidden: () => hidden,
      now: () => now,
    }
  );

  // 1) Eventos que chegam durante uma requisição em voo geram apenas 1 recarga ao final
  const firstRun = coordinator.runTracked(
    () =>
      new Promise<void>((resolve) => {
        releaseFirstFetch = resolve;
      })
  );
  coordinator.notifyRealtime();
  coordinator.notifyRealtime();
  coordinator.notifyRealtime();
  assert.equal(refreshCount, 0);
  assert.equal(coordinator.hasPending(), true);

  releaseFirstFetch();
  await firstRun;
  assert.equal(refreshCount, 1);
  assert.equal(coordinator.hasPending(), false);

  // 2) Aba oculta pausa atualizações e dispara apenas 1 vez ao voltar
  hidden = true;
  coordinator.notifyRealtime();
  coordinator.notifyRealtime();
  assert.equal(refreshCount, 1);
  assert.equal(coordinator.hasPending(), true);

  hidden = false;
  coordinator.notifyVisible();
  assert.equal(refreshCount, 2);
  assert.equal(coordinator.hasPending(), false);

  // 3) Eco do Realtime logo após mutação local é suprimido e volta a funcionar após a janela
  coordinator.markLocalMutation();
  now += 2500;
  coordinator.notifyRealtime();
  assert.equal(refreshCount, 2);

  now += 600; // 3100ms > 3000ms
  coordinator.notifyRealtime();
  assert.equal(refreshCount, 3);
});

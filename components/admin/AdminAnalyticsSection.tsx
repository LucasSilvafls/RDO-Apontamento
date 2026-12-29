'use client';

import { useState } from 'react';
import { motion } from 'motion/react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatBRL, formatNumberBR } from '@/lib/calculations';
import type { EquipmentHourmeterPoint, FrontVolumePoint, OperationalAnalytics } from '@/lib/types';

interface AdminAnalyticsSectionProps {
  analytics: OperationalAnalytics;
  periodLabel: string;
}

type FrontMetricKey = 'volumeM3' | 'areaM2' | 'unidadesUN' | 'valorTotal';

const FRONT_METRIC_OPTIONS: Array<{
  key: FrontMetricKey;
  label: string;
  unitLabel: string;
}> = [
  { key: 'volumeM3', label: 'Volume (M³)', unitLabel: 'M³' },
  { key: 'areaM2', label: 'Área (M²)', unitLabel: 'M²' },
  { key: 'unidadesUN', label: 'Unidades (UN)', unitLabel: 'UN' },
  { key: 'valorTotal', label: 'Financeiro (R$)', unitLabel: 'R$' },
];

const FRONT_COLORS = ['#08663a', '#8cb828', '#1f7a4d', '#04331d', '#4f9c73'];
const EQUIPMENT_COLORS = ['#c26a12', '#d97706', '#08663a', '#8cb828', '#1f7a4d'];

function formatMetricValue(key: FrontMetricKey, val: number): string {
  if (key === 'valorTotal') return formatBRL(val);
  if (key === 'unidadesUN') return `${formatNumberBR(val, 0)} UN`;
  if (key === 'areaM2') return `${formatNumberBR(val, 2)} M²`;
  return `${formatNumberBR(val, 2)} M³`;
}

function formatAxisTick(key: FrontMetricKey, val: number): string {
  if (key === 'valorTotal') {
    return val >= 1000 ? `R$ ${(val / 1000).toFixed(0)}k` : `R$ ${val}`;
  }
  if (val >= 1000) {
    return `${(val / 1000).toFixed(1).replace('.', ',')}k`;
  }
  return formatNumberBR(val, 0);
}

interface CustomTooltipEntry {
  name?: string;
  value?: number;
  color?: string;
  payload?: unknown;
}

function FrontVolumeTooltip({
  active,
  payload,
  metricKey,
}: {
  active?: boolean;
  payload?: CustomTooltipEntry[];
  metricKey: FrontMetricKey;
}) {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0]?.payload as FrontVolumePoint | undefined;
  if (!row) return null;

  return (
    <div className="rounded-xl border border-[#d6e0da] bg-white p-3 text-xs shadow-md">
      <p className="font-display font-bold text-[#0f1f17]">{row.frenteNome}</p>
      <div className="mt-2 space-y-1 font-mono tabular-nums text-[#2c3f34]">
        <div className="flex items-center justify-between gap-4">
          <span className="font-sans text-[#55695e]">Indicador ativo:</span>
          <span className="font-bold text-[#08663a]">
            {formatMetricValue(metricKey, row[metricKey])}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="font-sans text-[#55695e]">Volume (M³):</span>
          <span>{formatNumberBR(row.volumeM3, 2)} M³</span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="font-sans text-[#55695e]">Área (M²):</span>
          <span>{formatNumberBR(row.areaM2, 2)} M²</span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="font-sans text-[#55695e]">Horímetro (HT):</span>
          <span>{formatNumberBR(row.horasHT, 2)} HT</span>
        </div>
        <div className="flex items-center justify-between gap-4 border-t border-[#eef2ef] pt-1">
          <span className="font-sans text-[#55695e]">RDOs / Itens:</span>
          <span>
            {row.rdos} RDO(s) · {row.lancamentos} lanç.
          </span>
        </div>
      </div>
    </div>
  );
}

function EquipmentHourmeterTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: CustomTooltipEntry[];
}) {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0]?.payload as EquipmentHourmeterPoint | undefined;
  if (!row) return null;

  return (
    <div className="rounded-xl border border-[#d6e0da] bg-white p-3 text-xs shadow-md">
      <p className="font-mono text-sm font-bold text-[#0f1f17]">{row.equipamento}</p>
      <p className="text-[11px] text-[#55695e]">{row.frentes.join(' · ')}</p>
      <div className="mt-2 space-y-1 font-mono tabular-nums text-[#2c3f34]">
        <div className="flex items-center justify-between gap-4">
          <span className="font-sans text-[#55695e]">Total Trabalhado:</span>
          <span className="font-bold text-[#c26a12]">
            {formatNumberBR(row.horasTrabalhadas, 2)} HT
          </span>
        </div>
        {row.horimetroInicialMin != null && row.horimetroFinalMax != null && (
          <div className="flex items-center justify-between gap-4">
            <span className="font-sans text-[#55695e]">Leitura HI → HF:</span>
            <span>
              {formatNumberBR(row.horimetroInicialMin, 1)} →{' '}
              {formatNumberBR(row.horimetroFinalMax, 1)}
            </span>
          </div>
        )}
        <div className="flex items-center justify-between gap-4">
          <span className="font-sans text-[#55695e]">Apontamentos:</span>
          <span>{row.lancamentos} registro(s)</span>
        </div>
        <div className="flex items-center justify-between gap-4 border-t border-[#eef2ef] pt-1">
          <span className="font-sans text-[#55695e]">Valor (1,50%):</span>
          <span className="font-semibold text-[#04331d]">{formatBRL(row.valorTotal)}</span>
        </div>
      </div>
    </div>
  );
}

export function AdminAnalyticsSection({
  analytics,
  periodLabel,
}: AdminAnalyticsSectionProps) {
  const [selectedMetric, setSelectedMetric] = useState<FrontMetricKey>('volumeM3');

  const hasData = analytics.totalRdos > 0;
  const hasEquipmentHours = analytics.horimetroPorEquipamento.length > 0;
  const activeMetricMeta =
    FRONT_METRIC_OPTIONS.find((m) => m.key === selectedMetric) ?? FRONT_METRIC_OPTIONS[0];

  const totalEquipValor = analytics.horimetroPorEquipamento.reduce(
    (acc, item) => acc + item.valorTotal,
    0
  );

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
      className="space-y-6"
    >
      {/* KPIs Analíticos de Frentes e Horímetros */}
      <section
        aria-label="Indicadores operacionais de volume e horímetro"
        className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4"
      >
        <div className="bg-[#04331d] text-white rounded-2xl p-5 shadow-[0_2px_10px_rgba(4,51,29,0.14)] flex flex-col justify-between">
          <div>
            <p className="text-xs font-semibold text-[#cde37c]">Volume Executado (M³)</p>
            <p className="mt-2.5 font-mono text-[1.75rem] leading-tight font-bold tabular-nums text-white">
              {formatNumberBR(analytics.totalVolumeM3, 2)}{' '}
              <span className="text-sm font-semibold text-[#a7c2b4]">M³</span>
            </p>
          </div>
          <p className="mt-3 pt-3 border-t border-white/12 text-xs text-[#b5cdc0] truncate">
            {analytics.frenteLider
              ? `Líder: ${analytics.frenteLider.frenteNome}`
              : periodLabel}
          </p>
        </div>

        <div className="bg-white border border-[#e2e8e4] rounded-2xl p-5 shadow-[0_1px_2px_rgba(4,51,29,0.03)] flex flex-col justify-between">
          <div>
            <p className="text-xs font-medium text-[#55695e]">Área Executada (M²)</p>
            <p className="mt-2.5 font-mono text-[1.75rem] leading-tight font-bold tabular-nums text-[#0f1f17]">
              {formatNumberBR(analytics.totalAreaM2, 2)}{' '}
              <span className="text-sm font-semibold text-[#5d7066]">M²</span>
            </p>
          </div>
          <p className="mt-3 pt-3 border-t border-[#eef2ef] text-xs text-[#55695e]">
            Unidades civis:{' '}
            <span className="font-mono tabular-nums font-semibold text-[#0f1f17]">
              {formatNumberBR(analytics.totalUnidadesUN, 0)} UN
            </span>
          </p>
        </div>

        <div className="bg-white border border-[#e2e8e4] rounded-2xl p-5 shadow-[0_1px_2px_rgba(4,51,29,0.03)] flex flex-col justify-between">
          <div>
            <p className="text-xs font-medium text-[#55695e]">Horas Trabalhadas (HT)</p>
            <p className="mt-2.5 font-mono text-[1.75rem] leading-tight font-bold tabular-nums text-[#0f1f17]">
              {formatNumberBR(analytics.totalHorasHT, 2)}{' '}
              <span className="text-sm font-semibold text-[#5d7066]">HT</span>
            </p>
          </div>
          <p className="mt-3 pt-3 border-t border-[#eef2ef] text-xs text-[#55695e]">
            Frota ativa:{' '}
            <span className="font-mono tabular-nums font-semibold text-[#0f1f17]">
              {analytics.equipamentosAtivos} equipamento(s)
            </span>
          </p>
        </div>

        <div className="bg-white border border-[#e2e8e4] rounded-2xl p-5 shadow-[0_1px_2px_rgba(4,51,29,0.03)] flex flex-col justify-between">
          <div>
            <p className="text-xs font-medium text-[#55695e]">Equipamento Líder</p>
            {analytics.equipamentoLider ? (
              <p className="mt-2.5 font-mono text-[1.75rem] leading-tight font-bold tabular-nums text-[#04331d]">
                {analytics.equipamentoLider.equipamento}
              </p>
            ) : (
              <p className="mt-2.5 font-mono text-[1.75rem] leading-tight font-bold text-[#9eb0a6]">
                —
              </p>
            )}
          </div>
          <p className="mt-3 pt-3 border-t border-[#eef2ef] text-xs text-[#55695e] font-mono tabular-nums truncate">
            {analytics.equipamentoLider
              ? `${formatNumberBR(analytics.equipamentoLider.horasTrabalhadas, 2)} HT${
                  analytics.equipamentoLider.horimetroFinalMax != null
                    ? ` · HF ${formatNumberBR(analytics.equipamentoLider.horimetroFinalMax, 1)}`
                    : ''
                }`
              : 'Sem apontamento de horímetro'}
          </p>
        </div>
      </section>

      {!hasData ? (
        <div className="bg-white border border-[#e2e8e4] rounded-2xl p-12 text-center shadow-[0_1px_2px_rgba(4,51,29,0.03)]">
          <p className="font-display text-base font-semibold text-[#0f1f17]">
            Nenhum dado operacional encontrado para os filtros selecionados
          </p>
          <p className="mt-1 text-sm text-[#55695e]">
            Ajuste o período (ex.: 20 dias ou Mês Completo) ou limpe os filtros de frente, fazenda e status.
          </p>
        </div>
      ) : (
        <>
          {/* Bloco 1: Volume Executado por Frente de Serviço */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
            <section
              aria-label="Volume executado por frente de serviço"
              className="xl:col-span-6 bg-white border border-[#e2e8e4] rounded-2xl p-5 shadow-[0_1px_2px_rgba(4,51,29,0.03)] flex flex-col"
            >
              <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
                <div>
                  <h2 className="font-display text-base font-bold text-[#0f1f17]">
                    Volume Executado por Frente de Serviço
                  </h2>
                  <p className="text-xs text-[#5d7066]">
                    Comparativo consolidado ({activeMetricMeta.label})
                  </p>
                </div>
                <div
                  role="group"
                  aria-label="Métrica por frente de serviço"
                  className="inline-flex flex-wrap items-center gap-1 rounded-xl bg-[#f1f5f2] p-1"
                >
                  {FRONT_METRIC_OPTIONS.map((opt) => {
                    const active = selectedMetric === opt.key;
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setSelectedMetric(opt.key)}
                        className={`min-h-[30px] rounded-lg px-2.5 text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                          active
                            ? 'bg-white text-[#06522e] shadow-xs'
                            : 'text-[#55695e] hover:text-[#0f1f17]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="h-[280px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={analytics.volumePorFrente}
                    margin={{ top: 10, right: 14, left: 6, bottom: 6 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#eaf0ec" vertical={false} />
                    <XAxis
                      dataKey="frenteNome"
                      tick={{ fontSize: 12, fill: '#0f1f17' }}
                      axisLine={{ stroke: '#e2e8e4' }}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: '#55695e' }}
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={(v: number) => formatAxisTick(selectedMetric, v)}
                    />
                    <Tooltip
                      cursor={{ fill: 'rgba(8, 102, 58, 0.06)' }}
                      content={<FrontVolumeTooltip metricKey={selectedMetric} />}
                    />
                    <Bar dataKey={selectedMetric} radius={[6, 6, 0, 0]} maxBarSize={76}>
                      {analytics.volumePorFrente.map((entry, idx) => (
                        <Cell
                          key={entry.frenteId}
                          fill={FRONT_COLORS[idx % FRONT_COLORS.length]}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>

              {/* Resumo limpo dividido por linha fina (sem cards aninhados) */}
              <div className="mt-4 pt-3 border-t border-[#eef2ef] divide-y divide-[#eef2ef]">
                {analytics.volumePorFrente.map((f, idx) => (
                  <div
                    key={f.frenteId}
                    className="py-2.5 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="h-2.5 w-2.5 rounded-xs shrink-0"
                        style={{ backgroundColor: FRONT_COLORS[idx % FRONT_COLORS.length] }}
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[#0f1f17] truncate">
                          {f.frenteNome}
                        </p>
                        <p className="text-[11px] text-[#5d7066] font-mono tabular-nums">
                          {formatNumberBR(f.areaM2, 0)} M² · {formatNumberBR(f.horasHT, 1)} HT
                        </p>
                      </div>
                    </div>
                    <p className="font-mono text-sm font-bold tabular-nums text-[#04331d] whitespace-nowrap">
                      {formatMetricValue(selectedMetric, f[selectedMetric])}
                    </p>
                  </div>
                ))}
              </div>
            </section>

            {/* Gráfico 2: Evolução Diária de Volume (M³) por Frente */}
            <section
              aria-label="Evolução diária de volume por frente de serviço"
              className="xl:col-span-6 bg-white border border-[#e2e8e4] rounded-2xl p-5 shadow-[0_1px_2px_rgba(4,51,29,0.03)] flex flex-col"
            >
              <div className="mb-4">
                <h2 className="font-display text-base font-bold text-[#0f1f17]">
                  Evolução Diária de Volume (M³) por Frente
                </h2>
                <p className="text-xs text-[#5d7066]">
                  Distribuição diária do volume executado (terraplenagem, leito e transporte)
                </p>
              </div>

              <div className="h-[340px] w-full flex-1">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={analytics.evolucaoVolumePorFrente}
                    margin={{ top: 10, right: 14, left: 6, bottom: 6 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#eaf0ec" vertical={false} />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 12, fill: '#55695e' }}
                      axisLine={{ stroke: '#e2e8e4' }}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: '#55695e' }}
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={(v: number) => `${formatNumberBR(v, 0)} m³`}
                    />
                    <Tooltip
                      cursor={{ fill: 'rgba(8, 102, 58, 0.06)' }}
                      formatter={(val: unknown, name: unknown) => [
                        `${formatNumberBR(Number(val), 2)} M³`,
                        String(name),
                      ]}
                      labelFormatter={(label) => `Dia ${label}`}
                      contentStyle={{
                        backgroundColor: '#ffffff',
                        borderColor: '#d6e0da',
                        borderRadius: '12px',
                        boxShadow: '0 4px 12px rgba(4, 51, 29, 0.08)',
                        fontSize: '12px',
                      }}
                    />
                    <Legend
                      wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }}
                      iconType="square"
                    />
                    {analytics.frentesNomes.map((frenteNome, idx) => (
                      <Bar
                        key={frenteNome}
                        dataKey={frenteNome}
                        stackId="volumeM3"
                        fill={FRONT_COLORS[idx % FRONT_COLORS.length]}
                        radius={
                          idx === analytics.frentesNomes.length - 1
                            ? [6, 6, 0, 0]
                            : [0, 0, 0, 0]
                        }
                        maxBarSize={44}
                      />
                    ))}
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>
          </div>

          {/* Bloco 2: Horímetro dos Equipamentos */}
          {!hasEquipmentHours ? (
            <section className="bg-white border border-[#e2e8e4] rounded-2xl p-8 text-center shadow-[0_1px_2px_rgba(4,51,29,0.03)]">
              <p className="font-display text-sm font-semibold text-[#0f1f17]">
                Nenhum apontamento de horímetro (HT/HD) no recorte atual
              </p>
              <p className="mt-1 text-xs text-[#5d7066]">
                Equipamentos com medição por horímetro (HI / HF) aparecerão automaticamente aqui quando houver lançamentos no período.
              </p>
            </section>
          ) : (
            <>
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
                {/* Gráfico 3: Horas Trabalhadas (HT) por Equipamento */}
                <section
                  aria-label="Horímetro dos equipamentos em horas trabalhadas"
                  className="xl:col-span-7 bg-white border border-[#e2e8e4] rounded-2xl p-5 shadow-[0_1px_2px_rgba(4,51,29,0.03)]"
                >
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="font-display text-base font-bold text-[#0f1f17]">
                        Horímetro dos Equipamentos — Horas Trabalhadas (HT)
                      </h2>
                      <p className="text-xs text-[#5d7066]">
                        Acumulado de horas produtivas (HF − HI) por máquina no período filtrado
                      </p>
                    </div>
                    <span className="font-mono text-xs font-semibold tabular-nums text-[#c26a12]">
                      Total: {formatNumberBR(analytics.totalHorasHT, 2)} HT
                    </span>
                  </div>

                  <div className="h-[290px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={analytics.horimetroPorEquipamento}
                        layout="vertical"
                        margin={{ top: 6, right: 24, left: 10, bottom: 6 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#eaf0ec" horizontal={false} />
                        <XAxis
                          type="number"
                          tick={{ fontSize: 11, fill: '#55695e' }}
                          axisLine={{ stroke: '#e2e8e4' }}
                          tickLine={false}
                          tickFormatter={(v: number) => `${formatNumberBR(v, 1)}h`}
                        />
                        <YAxis
                          type="category"
                          dataKey="equipamento"
                          width={74}
                          tick={{ fontSize: 12, fill: '#0f1f17', fontWeight: 600 }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <Tooltip
                          cursor={{ fill: 'rgba(194, 106, 18, 0.07)' }}
                          content={<EquipmentHourmeterTooltip />}
                        />
                        <Bar
                          dataKey="horasTrabalhadas"
                          name="Horas Trabalhadas (HT)"
                          radius={[0, 6, 6, 0]}
                          maxBarSize={34}
                        >
                          {analytics.horimetroPorEquipamento.map((eq, idx) => (
                            <Cell
                              key={eq.equipamento}
                              fill={EQUIPMENT_COLORS[idx % EQUIPMENT_COLORS.length]}
                            />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </section>

                {/* Gráfico 4: Evolução Diária de Horas da Frota */}
                <section
                  aria-label="Evolução diária de horas da frota"
                  className="xl:col-span-5 bg-white border border-[#e2e8e4] rounded-2xl p-5 shadow-[0_1px_2px_rgba(4,51,29,0.03)]"
                >
                  <div className="mb-4">
                    <h2 className="font-display text-base font-bold text-[#0f1f17]">
                      Evolução Diária da Frota (HT)
                    </h2>
                    <p className="text-xs text-[#5d7066]">
                      Total de horas de horímetro apontadas por dia operacional
                    </p>
                  </div>

                  <div className="h-[290px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart
                        data={analytics.evolucaoHorasFrota}
                        margin={{ top: 10, right: 14, left: 0, bottom: 6 }}
                      >
                        <defs>
                          <linearGradient id="fleetHoursFill" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#c26a12" stopOpacity={0.25} />
                            <stop offset="95%" stopColor="#c26a12" stopOpacity={0.02} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" stroke="#eaf0ec" vertical={false} />
                        <XAxis
                          dataKey="label"
                          tick={{ fontSize: 12, fill: '#55695e' }}
                          axisLine={{ stroke: '#e2e8e4' }}
                          tickLine={false}
                        />
                        <YAxis
                          tick={{ fontSize: 11, fill: '#55695e' }}
                          axisLine={false}
                          tickLine={false}
                          tickFormatter={(v: number) => `${formatNumberBR(v, 0)}h`}
                        />
                        <Tooltip
                          formatter={(val: unknown) => [
                            `${formatNumberBR(Number(val), 2)} HT`,
                            'Horas da Frota',
                          ]}
                          labelFormatter={(label) => `Dia ${label}`}
                          contentStyle={{
                            backgroundColor: '#ffffff',
                            borderColor: '#d6e0da',
                            borderRadius: '12px',
                            boxShadow: '0 4px 12px rgba(4, 51, 29, 0.08)',
                            fontSize: '12px',
                          }}
                        />
                        <Area
                          type="monotone"
                          dataKey="horasTotais"
                          stroke="#c26a12"
                          strokeWidth={2.25}
                          fill="url(#fleetHoursFill)"
                          dot={{ r: 4, fill: '#c26a12', strokeWidth: 2, stroke: '#ffffff' }}
                          activeDot={{ r: 6, fill: '#c26a12', stroke: '#ffffff', strokeWidth: 2 }}
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </section>
              </div>

              {/* Tabela Telemetria: Resumo de Horímetros por Equipamento */}
              <section
                aria-label="Resumo de horímetros por equipamento"
                className="bg-white border border-[#e2e8e4] rounded-2xl shadow-[0_1px_2px_rgba(4,51,29,0.03)] overflow-hidden"
              >
                <div className="px-5 py-4 border-b border-[#eef2ef] flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display text-base font-bold text-[#0f1f17]">
                      Resumo de Horímetros por Equipamento
                    </h2>
                    <p className="text-xs text-[#5d7066]">
                      Leitura inicial (HI), última leitura registrada (HF), horas produtivas (HT) e faturamento 1,50%
                    </p>
                  </div>
                  <p className="font-mono text-xs font-semibold tabular-nums text-[#04331d]">
                    Total Frota: {formatBRL(totalEquipValor)}
                  </p>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#e8eeea] bg-[#f7faf8] text-xs font-semibold text-[#55695e]">
                        <th className="py-3 pl-5 pr-4">Equipamento</th>
                        <th className="py-3 pr-4">Frente(s)</th>
                        <th className="py-3 pr-4 text-right">Lançamentos</th>
                        <th className="py-3 pr-4 text-right">HI Inicial</th>
                        <th className="py-3 pr-4 text-right">HF Final (Última)</th>
                        <th className="py-3 pr-4 text-right">Total HT</th>
                        <th className="py-3 pl-2 pr-5 text-right">Valor (1,50%)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#eef2ef] text-sm">
                      {analytics.horimetroPorEquipamento.map((eq) => {
                        const sharePct =
                          analytics.totalHorasHT > 0
                            ? (eq.horasTrabalhadas / analytics.totalHorasHT) * 100
                            : 0;
                        return (
                          <tr key={eq.equipamento} className="hover:bg-[#f9fbfa] transition-colors">
                            <td className="py-3.5 pl-5 pr-4 font-mono font-bold text-[#0f1f17] whitespace-nowrap">
                              {eq.equipamento}
                            </td>
                            <td className="py-3.5 pr-4 text-xs text-[#2c3f34]">
                              {eq.frentes.join(', ')}
                            </td>
                            <td className="py-3.5 pr-4 text-right font-mono text-xs tabular-nums text-[#55695e]">
                              {eq.lancamentos}
                            </td>
                            <td className="py-3.5 pr-4 text-right font-mono text-xs tabular-nums text-[#2c3f34] whitespace-nowrap">
                              {eq.horimetroInicialMin != null
                                ? formatNumberBR(eq.horimetroInicialMin, 1)
                                : '—'}
                            </td>
                            <td className="py-3.5 pr-4 text-right font-mono text-xs tabular-nums text-[#0f1f17] font-medium whitespace-nowrap">
                              {eq.horimetroFinalMax != null
                                ? formatNumberBR(eq.horimetroFinalMax, 1)
                                : '—'}
                            </td>
                            <td className="py-3.5 pr-4 text-right whitespace-nowrap">
                              <span className="font-mono text-xs font-bold tabular-nums text-[#c26a12]">
                                {formatNumberBR(eq.horasTrabalhadas, 2)} HT
                              </span>
                              <span className="ml-1.5 font-mono text-[11px] tabular-nums text-[#5d7066]">
                                ({sharePct.toFixed(0)}%)
                              </span>
                            </td>
                            <td className="py-3.5 pl-2 pr-5 text-right font-mono font-bold tabular-nums text-[#04331d] whitespace-nowrap">
                              {formatBRL(eq.valorTotal)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          )}
        </>
      )}
    </motion.div>
  );
}

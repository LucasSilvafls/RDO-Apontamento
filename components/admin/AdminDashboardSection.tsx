'use client';

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatBRL, formatNumberBR } from '@/lib/calculations';
import type { AdminDashboardMetrics, UnitMeasure } from '@/lib/types';

interface AdminDashboardSectionProps {
  metrics: AdminDashboardMetrics;
  periodLabel: string;
}

const ORDERED_UNITS: UnitMeasure[] = ['M³', 'M²', 'UN', 'HT', 'HD', 'KM', 'DIÁRIA'];

export function AdminDashboardSection({
  metrics,
  periodLabel,
}: AdminDashboardSectionProps) {
  const hasData = metrics.totalRdos > 0;
  const totalStatus =
    metrics.pendentesCount + metrics.conferidosCount + metrics.aprovadosCount;
  const aprovadosPct = totalStatus > 0 ? Math.round((metrics.aprovadosCount / totalStatus) * 100) : 0;
  const conferidosPct =
    totalStatus > 0 ? Math.round((metrics.conferidosCount / totalStatus) * 100) : 0;
  const pendentesPct =
    totalStatus > 0 ? Math.max(0, 100 - aprovadosPct - conferidosPct) : 0;

  return (
    <div className="space-y-6">
      {/* Linha de KPIs Macro — 1 Âncora Focal Evergreen + 3 Cartões Estruturais */}
      <section
        aria-label="Indicadores macro de produção"
        className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4"
      >
        {/* Âncora Focal */}
        <div className="bg-[#04331d] text-white rounded-2xl p-5 shadow-[0_2px_10px_rgba(4,51,29,0.14)] flex flex-col justify-between">
          <div>
            <p className="text-xs font-semibold text-[#cde37c]">
              Produção Total · Preço 1,50%
            </p>
            <p className="mt-2.5 font-mono text-[1.75rem] leading-tight font-bold tabular-nums text-white">
              {formatBRL(metrics.producaoTotal)}
            </p>
          </div>
          <p className="mt-3 pt-3 border-t border-white/12 text-xs text-[#b5cdc0] truncate">
            {periodLabel}
          </p>
        </div>

        <div className="bg-white border border-[#e2e8e4] rounded-2xl p-5 shadow-[0_1px_2px_rgba(4,51,29,0.03)] flex flex-col justify-between">
          <div>
            <p className="text-xs font-medium text-[#55695e]">Atividades Realizadas</p>
            <p className="mt-2.5 font-mono text-[1.75rem] leading-tight font-bold tabular-nums text-[#0f1f17]">
              {formatNumberBR(metrics.totalAtividades, 0)}
            </p>
          </div>
          <p className="mt-3 pt-3 border-t border-[#eef2ef] text-xs text-[#55695e]">
            Distribuídas em{' '}
            <span className="font-mono tabular-nums font-semibold text-[#0f1f17]">
              {metrics.totalRdos}
            </span>{' '}
            RDO(s) no período
          </p>
        </div>

        <div className="bg-white border border-[#e2e8e4] rounded-2xl p-5 shadow-[0_1px_2px_rgba(4,51,29,0.03)] flex flex-col justify-between">
          <div>
            <p className="text-xs font-medium text-[#55695e]">Dias Produtivos</p>
            <p className="mt-2.5 font-mono text-[1.75rem] leading-tight font-bold tabular-nums text-[#0f1f17]">
              {metrics.diasProdutivos}
            </p>
          </div>
          <p className="mt-3 pt-3 border-t border-[#eef2ef] text-xs text-[#55695e]">
            Média diária:{' '}
            <span className="font-mono tabular-nums font-semibold text-[#08663a]">
              {metrics.diasProdutivos > 0
                ? formatBRL(metrics.producaoTotal / metrics.diasProdutivos)
                : 'R$ 0,00'}
            </span>
          </p>
        </div>

        <div className="bg-white border border-[#e2e8e4] rounded-2xl p-5 shadow-[0_1px_2px_rgba(4,51,29,0.03)] flex flex-col justify-between">
          <div>
            <p className="text-xs font-medium text-[#55695e]">Status de Conferência</p>
            <div className="mt-2.5 flex items-baseline gap-4 font-mono tabular-nums">
              <div>
                <span className="text-[1.4rem] font-bold text-[#b45309]">
                  {metrics.pendentesCount}
                </span>
                <span className="ml-1 text-[11px] font-sans text-[#55695e]">Pend.</span>
              </div>
              <div>
                <span className="text-[1.4rem] font-bold text-[#1e5aa8]">
                  {metrics.conferidosCount}
                </span>
                <span className="ml-1 text-[11px] font-sans text-[#55695e]">Conf.</span>
              </div>
              <div>
                <span className="text-[1.4rem] font-bold text-[#08663a]">
                  {metrics.aprovadosCount}
                </span>
                <span className="ml-1 text-[11px] font-sans text-[#55695e]">Aprov.</span>
              </div>
            </div>
          </div>

          <div className="mt-3 pt-3 border-t border-[#eef2ef]">
            <div className="h-1.5 w-full rounded-full bg-[#eef2ef] overflow-hidden flex">
              {aprovadosPct > 0 && (
                <div className="h-full bg-[#08663a]" style={{ width: `${aprovadosPct}%` }} />
              )}
              {conferidosPct > 0 && (
                <div className="h-full bg-[#1e5aa8]" style={{ width: `${conferidosPct}%` }} />
              )}
              {pendentesPct > 0 && (
                <div className="h-full bg-[#d97706]" style={{ width: `${pendentesPct}%` }} />
              )}
            </div>
            <p className="mt-1.5 text-[11px] text-[#5d7066]">
              Proposta 11.136 Rev 006 · {aprovadosPct}% aprovados
            </p>
          </div>
        </div>
      </section>

      {/* Totais Consolidados por Unidade de Medida — Ledger Horizontal Limpo (sem cards aninhados) */}
      <section className="bg-white border border-[#e2e8e4] rounded-2xl shadow-[0_1px_2px_rgba(4,51,29,0.03)] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#eef2ef] flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-sm font-bold text-[#0f1f17]">
            Consolidado Físico por Unidade de Medida
          </h2>
          <span className="text-xs text-[#5d7066]">Somatório do período filtrado</span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 divide-y sm:divide-y-0 sm:divide-x divide-[#eef2ef]">
          {ORDERED_UNITS.map((unit) => {
            const qty = metrics.totaisPorUnidade[unit] || 0;
            return (
              <div key={unit} className="px-4 py-3.5">
                <p className="text-[11px] font-semibold text-[#5d7066]">{unit}</p>
                <p
                  className={`mt-1 font-mono text-base font-bold tabular-nums ${
                    qty > 0 ? 'text-[#0f1f17]' : 'text-[#a3b2aa]'
                  }`}
                >
                  {formatNumberBR(qty, 2)}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {!hasData ? (
        <div className="bg-white border border-[#e2e8e4] rounded-2xl p-12 text-center shadow-[0_1px_2px_rgba(4,51,29,0.03)]">
          <p className="font-display text-base font-semibold text-[#0f1f17]">
            Nenhuma produção registrada para os filtros selecionados
          </p>
          <p className="mt-1 text-sm text-[#55695e]">
            Ajuste o período (ex.: 15 dias, 20 dias ou Mês Completo) ou limpe os filtros acima.
          </p>
        </div>
      ) : (
        <>
          {/* Linha de Gráficos 1: Evolução Diária + Comparação entre Encarregados */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
            {/* Evolução Diária */}
            <section className="xl:col-span-7 bg-white border border-[#e2e8e4] rounded-2xl p-5 shadow-[0_1px_2px_rgba(4,51,29,0.03)]">
              <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="font-display text-base font-bold text-[#0f1f17]">
                    Evolução Diária da Produção
                  </h2>
                  <p className="text-xs text-[#5d7066]">
                    Faturamento diário consolidado (R$ · Preço 1,50%)
                  </p>
                </div>
                <span className="font-mono text-xs font-semibold tabular-nums text-[#08663a]">
                  {formatBRL(metrics.producaoTotal)}
                </span>
              </div>
              <div className="h-[296px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={metrics.evolucaoDiaria}
                    margin={{ top: 8, right: 12, left: 6, bottom: 4 }}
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
                      tickFormatter={(v: number) =>
                        v >= 1000 ? `R$ ${(v / 1000).toFixed(0)}k` : `R$ ${v}`
                      }
                    />
                    <Tooltip
                      cursor={{ fill: 'rgba(8, 102, 58, 0.06)' }}
                      formatter={(val: unknown) => [formatBRL(Number(val)), 'Produção (1,50%)']}
                      labelFormatter={(label) => `Dia ${label}`}
                      contentStyle={{
                        backgroundColor: '#ffffff',
                        borderColor: '#d6e0da',
                        borderRadius: '12px',
                        boxShadow: '0 4px 12px rgba(4, 51, 29, 0.08)',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="valor" fill="#08663a" radius={[6, 6, 0, 0]} maxBarSize={44} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>

            {/* Comparação entre Encarregados */}
            <section className="xl:col-span-5 bg-white border border-[#e2e8e4] rounded-2xl p-5 shadow-[0_1px_2px_rgba(4,51,29,0.03)] flex flex-col">
              <div className="mb-4 flex items-start justify-between gap-2">
                <div>
                  <h2 className="font-display text-base font-bold text-[#0f1f17]">
                    Produção por Encarregado
                  </h2>
                  <p className="text-xs text-[#5d7066]">
                    Comparativo financeiro, dias produtivos e lançamentos
                  </p>
                </div>
                <span className="font-mono text-xs tabular-nums text-[#5d7066]">
                  {metrics.comparacaoEncarregados.length} equipe(s)
                </span>
              </div>

              <div className="h-[190px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={metrics.comparacaoEncarregados}
                    margin={{ top: 6, right: 12, left: 6, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#eaf0ec" vertical={false} />
                    <XAxis
                      dataKey="nome"
                      tick={{ fontSize: 12, fill: '#0f1f17' }}
                      axisLine={{ stroke: '#e2e8e4' }}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: '#55695e' }}
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={(v: number) =>
                        v >= 1000 ? `R$ ${(v / 1000).toFixed(0)}k` : `R$ ${v}`
                      }
                    />
                    <Tooltip
                      cursor={{ fill: 'rgba(8, 102, 58, 0.06)' }}
                      formatter={(val: unknown) => [formatBRL(Number(val)), 'Produção (1,50%)']}
                      contentStyle={{
                        backgroundColor: '#ffffff',
                        borderColor: '#d6e0da',
                        borderRadius: '12px',
                        boxShadow: '0 4px 12px rgba(4, 51, 29, 0.08)',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="valor" radius={[6, 6, 0, 0]} maxBarSize={64}>
                      {metrics.comparacaoEncarregados.map((entry, index) => (
                        <Cell
                          key={entry.encarregadoId}
                          fill={index === 0 ? '#08663a' : '#8cb828'}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>

              <div className="mt-4 pt-3 border-t border-[#eef2ef] divide-y divide-[#eef2ef]">
                {metrics.comparacaoEncarregados.map((f, index) => {
                  const share =
                    metrics.producaoTotal > 0 ? (f.valor / metrics.producaoTotal) * 100 : 0;
                  return (
                    <div
                      key={f.encarregadoId}
                      className="py-2.5 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          aria-hidden="true"
                          className="h-2.5 w-2.5 rounded-xs shrink-0"
                          style={{ backgroundColor: index === 0 ? '#08663a' : '#8cb828' }}
                        />
                        <div className="min-w-0">
                          <p className="font-semibold text-[#0f1f17] truncate">{f.nome}</p>
                          <p className="text-[#5d7066]">
                            {f.diasProdutivos} dia(s) · {f.atividades} atividade(s)
                          </p>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="font-mono text-sm font-bold tabular-nums text-[#0f1f17]">
                          {formatBRL(f.valor)}
                        </p>
                        <p className="font-mono text-[11px] tabular-nums text-[#5d7066]">
                          {share.toFixed(1)}%
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>

          {/* Top Atividades por Valor Produzido */}
          <section className="bg-white border border-[#e2e8e4] rounded-2xl shadow-[0_1px_2px_rgba(4,51,29,0.03)] overflow-hidden">
            <div className="px-5 py-4 border-b border-[#eef2ef] flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-base font-bold text-[#0f1f17]">
                  Top Atividades por Valor Produzido
                </h2>
                <p className="text-xs text-[#5d7066]">
                  Ranking das atividades SAP com maior participação financeira no período
                </p>
              </div>
              <span className="font-mono text-xs tabular-nums text-[#5d7066]">
                {metrics.topAtividades.length} serviço(s)
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#e8eeea] bg-[#f7faf8] text-xs font-semibold text-[#55695e]">
                    <th className="py-3 pl-5 pr-4">Código SAP</th>
                    <th className="py-3 pr-4">Atividade</th>
                    <th className="py-3 pr-4 text-right">Volume / Qtd</th>
                    <th className="py-3 pr-4 text-right">Participação</th>
                    <th className="py-3 pl-2 pr-5 text-right">Total (R$)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#eef2ef] text-sm">
                  {metrics.topAtividades.map((act) => {
                    const pct =
                      metrics.producaoTotal > 0
                        ? (act.valorTotal / metrics.producaoTotal) * 100
                        : 0;
                    return (
                      <tr key={act.atividadeId} className="hover:bg-[#f9fbfa] transition-colors">
                        <td className="py-3.5 pl-5 pr-4 font-mono text-xs font-medium text-[#55695e] tabular-nums">
                          {act.codigoSap}
                        </td>
                        <td className="py-3.5 pr-4 font-medium text-[#0f1f17]">
                          <div>{act.nomeAmigavel}</div>
                          <div className="mt-1.5 h-1.5 w-full max-w-xs rounded-full bg-[#edf2ef] overflow-hidden">
                            <div
                              className="h-full rounded-full bg-[#08663a]"
                              style={{ width: `${Math.max(3, Math.min(100, pct))}%` }}
                            />
                          </div>
                        </td>
                        <td className="py-3.5 pr-4 text-right font-mono text-xs tabular-nums text-[#2c3f34] whitespace-nowrap">
                          {formatNumberBR(act.quantidadeTotal, 2)} {act.unidade}
                        </td>
                        <td className="py-3.5 pr-4 text-right font-mono text-xs tabular-nums text-[#55695e] whitespace-nowrap">
                          {pct.toFixed(1)}%
                        </td>
                        <td className="py-3.5 pl-2 pr-5 text-right font-mono font-bold tabular-nums text-[#04331d] whitespace-nowrap">
                          {formatBRL(act.valorTotal)}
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
    </div>
  );
}

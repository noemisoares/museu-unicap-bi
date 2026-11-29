import { DashboardService } from './dashboard.service';
import {
  AgeDistributionEntry,
  MonthlyVisitEntry,
  RatingDistributionEntry,
  ShareEntry,
} from '../models/dashboard.models';

// The aggregation helpers are pure: they are tested directly so the metric
// rules stay covered without touching the network or Supabase.
interface DashboardInternals {
  computeVisitsTrend(current: number, previous: number | null): number | null;
  computeCityRanking(
    data: { cidade: string | null; qtd_visitantes: number | null }[],
  ): ShareEntry[];
  computeNeighborhoodHighlights(
    data: { bairro: string | null; qtd_visitantes: number | null }[],
  ): ShareEntry[];
  computeAgeDistribution(
    data: { faixa_etaria: string | null; qtd_visitantes: number | null }[],
  ): AgeDistributionEntry[];
  computeRatingDistribution(
    data: { nota_likert: number | null }[],
  ): RatingDistributionEntry[];
  getPreviousPeriodBounds(period: 'semester' | '30d' | 'all'): unknown;
  sumStudentsMediated(rows: { students: number; visitId: string | null }[]): number;
  computeMonthlyVisits(
    data: { data_hora: string; qtd_visitantes: number | null }[],
  ): MonthlyVisitEntry[];
  fetchPaged<T>(
    label: string,
    build: (
      from: number,
      to: number,
    ) => PromiseLike<{ data: unknown; error: { message?: string } | null }>,
  ): Promise<T[]>;
}

describe('DashboardService aggregations', () => {
  let internals: DashboardInternals;

  beforeEach(() => {
    internals = new DashboardService() as unknown as DashboardInternals;
  });

  it('computes the visit trend only when a previous base exists', () => {
    expect(internals.computeVisitsTrend(120, 100)).toBe(20);
    expect(internals.computeVisitsTrend(80, 100)).toBe(-20);
    expect(internals.computeVisitsTrend(50, null)).toBeNull();
    expect(internals.computeVisitsTrend(50, 0)).toBeNull();
  });

  it('returns no previous period for the whole history', () => {
    expect(internals.getPreviousPeriodBounds('all')).toBeNull();
    expect(internals.getPreviousPeriodBounds('30d')).not.toBeNull();
    expect(internals.getPreviousPeriodBounds('semester')).not.toBeNull();
  });

  it('ranks cities by visitors, not by number of check-ins', () => {
    const ranking = internals.computeCityRanking([
      { cidade: 'Recife', qtd_visitantes: 1 },
      { cidade: 'Recife', qtd_visitantes: 30 },
      { cidade: 'Olinda', qtd_visitantes: 2 },
    ]);

    expect(ranking[0]).toEqual({ label: 'Recife', count: 31, percentage: 94 });
    expect(ranking[1]).toEqual({ label: 'Olinda', count: 2, percentage: 6 });
  });

  it('ranks neighborhoods by visitors', () => {
    const ranking = internals.computeNeighborhoodHighlights([
      { bairro: 'Boa Vista', qtd_visitantes: 20 },
      { bairro: 'Boa Vista', qtd_visitantes: 1 },
      { bairro: 'Graças', qtd_visitantes: 4 },
    ]);

    expect(ranking[0]).toEqual({ label: 'Boa Vista', count: 21, percentage: 84 });
  });

  it('keeps missing age ranges in an explicit bucket instead of guessing', () => {
    const distribution = internals.computeAgeDistribution([
      { faixa_etaria: 'adulto', qtd_visitantes: 3 },
      { faixa_etaria: null, qtd_visitantes: 1 },
    ]);

    expect(distribution.find((entry) => entry.range === 'adulto')).toEqual({
      range: 'adulto',
      count: 3,
      percentage: 75,
    });
    expect(distribution.find((entry) => entry.range === 'nao_informado')).toEqual({
      range: 'nao_informado',
      count: 1,
      percentage: 25,
    });
  });

  it('uses the counted ratings as the rating-distribution denominator', () => {
    const distribution = internals.computeRatingDistribution([
      { nota_likert: 5 },
      { nota_likert: 4 },
      { nota_likert: null },
    ]);

    const five = distribution.find((entry) => entry.rating === 5);
    expect(five).toEqual({ rating: 5, count: 1, percentage: 50 });
  });

  it('sums mediated students once per visit instead of once per evaluation', () => {
    const total = internals.sumStudentsMediated([
      { students: 30, visitId: 'visita-1' },
      { students: 30, visitId: 'visita-1' },
      { students: 22, visitId: null },
      { students: 18, visitId: null },
    ]);

    expect(total).toBe(70);
  });

  it('reads every PostgREST page instead of stopping at the first one', async () => {
    const allRows = Array.from({ length: 2500 }, (_, index) => ({ id: index }));
    const requestedOffsets: number[] = [];

    const rows = await internals.fetchPaged<{ id: number }>('teste', (from, to) => {
      requestedOffsets.push(from);
      return Promise.resolve({ data: allRows.slice(from, to + 1), error: null });
    });

    // Advances by rows returned and makes one final empty request to detect
    // the end of the data.
    expect(requestedOffsets).toEqual([0, 1000, 2000, 2500]);
    expect(rows).toHaveLength(2500);
  });

  it('propagates a page failure instead of returning a partial dataset', async () => {
    const page = internals.fetchPaged('teste', (from) =>
      from === 0
        ? Promise.resolve({ data: Array.from({ length: 1000 }, () => ({})), error: null })
        : Promise.resolve({ data: null, error: { message: 'falha de rede' } }),
    );

    await expect(page).rejects.toThrow('falha de rede');
  });

  it('fills missing months so the visit timeline stays continuous', () => {
    const series = internals.computeMonthlyVisits([
      { data_hora: new Date(2026, 0, 10).toISOString(), qtd_visitantes: 4 },
      { data_hora: new Date(2026, 2, 5).toISOString(), qtd_visitantes: 2 },
    ]);

    expect(series.map((entry) => entry.month)).toEqual(['2026-01', '2026-02', '2026-03']);
    expect(series.map((entry) => entry.visits)).toEqual([1, 0, 1]);
    expect(series[0].visitors).toBe(4);
  });
});

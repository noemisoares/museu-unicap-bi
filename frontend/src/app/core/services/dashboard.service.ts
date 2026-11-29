import { Service } from '@angular/core';
import { getSupabaseClient } from './supabase.client';
import {
  ContactsExplorer,
  ContactsPage,
  ContactRecord,
  DashboardSummary,
  ShareEntry,
  AgeDistributionEntry,
  RatingDistributionEntry,
  TopicEntry,
  PedagogicalIndicators,
  MonthlyVisitEntry,
  MonthlyRatingEntry,
  SatisfactionEvaluation,
  SatisfactionExplorer,
  PedagogicalEvaluationRecord,
  PedagogicalExplorer,
  SchoolSummary,
  MonthlyContactEntry,
} from '../models/dashboard.models';
import { SatisfactionRating } from '../models/satisfaction.models';

export type DashboardPeriod = 'semester' | '30d' | 'all';

interface PeriodBounds {
  start: string | null;
  end: string | null;
}

interface RawSatisfactionEvaluation {
  id: string;
  protocolo: string | null;
  nota_likert: number | null;
  criado_em: string;
}

interface RawPedagogicalEvaluation {
  id: string;
  protocolo: string | null;
  visitacao_id: string | null;
  instituicao_nome: string;
  rede: string;
  ciclos: string[] | null;
  qtd_estudantes: number | null;
  nota_curriculo: number | null;
  avaliacao_mediadores: string | null;
  avaliacao_materiais: string | null;
  interesse_visitas_futuras: boolean | null;
  criado_em: string;
}

const MONTH_NAMES = [
  'jan',
  'fev',
  'mar',
  'abr',
  'mai',
  'jun',
  'jul',
  'ago',
  'set',
  'out',
  'nov',
  'dez',
];

const NETWORK_LABELS: Record<string, string> = {
  ESTADUAL: 'Pública Estadual',
  MUNICIPAL: 'Pública Municipal',
  PRIVADA: 'Rede Privada',
  FEDERAL: 'Rede Federal / IFPE',
};

const CYCLE_LABELS: Record<string, string> = {
  fund1: 'Fundamental I',
  fund2: 'Fundamental II',
  medio: 'Ensino Médio',
  eja: 'EJA',
  superior: 'Ensino Superior',
};

const MEDIATOR_LABELS: Record<string, string> = {
  EXCELENTE: 'Excelente',
  MUITO_BOM: 'Muito bom',
  REGULAR: 'Regular',
  INSUFICIENTE: 'Insuficiente',
};

const MATERIALS_LABELS: Record<string, string> = {
  ADEQUADO: 'Adequado',
  INADEQUADO: 'Inadequado',
  NAO_UTILIZADO: 'Não utilizado',
};

/** Normalizes an institution name so case/spacing variants group together. */
function normalizeInstitution(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/**
 * Dashboard service backed by Supabase real data.
 *
 * Uses direct queries against `core` tables (protected by RLS `core.is_admin()`)
 * and `SECURITY DEFINER` RPCs for `pii.contato` (so `pii` is never exposed directly).
 *
 * Every analytical area reads the same tables but with its own queries, so each
 * page filters and paginates over the data it actually displays.
 */
@Service()
export class DashboardService {
  private readonly supabase = getSupabaseClient();

  /**
   * Builds the executive overview from real database queries,
   * filtered by the selected period.
   */
  async getSummary(period: DashboardPeriod = 'semester'): Promise<DashboardSummary> {
    const bounds = this.getPeriodBounds(period);
    const previousBounds = this.getPreviousPeriodBounds(period);

    const [
      visitData,
      satisfactionData,
      topicAssociations,
      pedagogicalData,
      contactsOptInCount,
      previousVisitData,
    ] = await Promise.all([
      this.fetchVisits(bounds),
      this.fetchSatisfaction(bounds),
      this.fetchTopicAssociations(bounds),
      this.fetchPedagogical(bounds),
      this.fetchContactsOptInCount(bounds),
      previousBounds ? this.fetchVisits(previousBounds) : Promise.resolve(null),
    ]);

    const totalVisits = visitData.length;
    const totalVisitors = visitData.reduce(
      (sum, v) => sum + (v.qtd_visitantes ?? 1),
      0,
    );
    // The pedagogical form is the source of truth for mediated students: it is
    // the only place where `qtd_estudantes` is collected. Visits of type
    // GRUPO_ESCOLAR carry all participants (teachers, monitors), so using them
    // would overstate the number of students.
    const studentsMediated = this.sumStudentsMediated(
      pedagogicalData.map((p) => ({
        students: p.qtd_estudantes ?? 0,
        visitId: p.visitacao_id,
      })),
    );
    // Only the pedagogical form carries the school identity — never use the
    // number of school visits as a substitute (that would inflate the metric).
    const schoolsServed = new Set(
      pedagogicalData.map((p) => normalizeInstitution(p.instituicao_nome)),
    ).size;
    const totalVisitsTrendPct = this.computeVisitsTrend(
      totalVisits,
      previousVisitData?.length ?? null,
    );

    const totalRatings = satisfactionData.length;
    const positiveRatings = satisfactionData.filter((r) => (r.nota_likert ?? 0) >= 4).length;
    const averageRating =
      totalRatings > 0
        ? Math.round(
            (satisfactionData.reduce((sum, r) => sum + (r.nota_likert ?? 0), 0) /
              totalRatings) *
              10,
          ) / 10
        : 0;
    const satisfactionPositivePct =
      totalRatings > 0 ? Math.round((positiveRatings / totalRatings) * 1000) / 10 : 0;

    return {
      generatedAt: new Date().toISOString(),
      totalVisits,
      totalVisitors,
      totalVisitsTrendPct,
      schoolsServed,
      studentsMediated,
      satisfactionPositivePct,
      averageRating,
      contactsOptIn: contactsOptInCount,
      contactsOptInPct:
        totalVisits > 0 ? Math.round((contactsOptInCount / totalVisits) * 1000) / 10 : 0,
      ageDistribution: this.computeAgeDistribution(visitData),
      visitTypeShare: this.computeVisitTypeShare(visitData),
      cityRanking: this.computeCityRanking(visitData),
      neighborhoodHighlights: this.computeNeighborhoodHighlights(visitData),
      ratingDistribution: this.computeRatingDistribution(satisfactionData),
      topTopics: await this.computeTopTopics(topicAssociations, totalRatings),
      pedagogical: this.computePedagogicalIndicators(pedagogicalData),
      monthlyVisits: this.computeMonthlyVisits(visitData),
      contacts: { items: [], total: contactsOptInCount, page: 1, pageSize: 4 },
    };
  }

  /**
   * Full dataset for the Satisfação area: anonymous evaluations, the topic
   * ranking and the monthly evolution, all filtered by the same period.
   */
  async getSatisfactionExplorer(
    period: DashboardPeriod = 'semester',
  ): Promise<SatisfactionExplorer> {
    const bounds = this.getPeriodBounds(period);
    // The query filters `nota_likert IS NOT NULL`; narrow the type for the math.
    const evaluations = (await this.fetchSatisfactionDetails(bounds)).filter(
      (row): row is RawSatisfactionEvaluation & { nota_likert: number } =>
        row.nota_likert !== null,
    );
    const total = evaluations.length;

    const average =
      total > 0
        ? Math.round(
            (evaluations.reduce((sum, e) => sum + e.nota_likert, 0) / total) * 10,
          ) / 10
        : 0;
    const positivePct =
      total > 0
        ? Math.round(
            (evaluations.filter((e) => e.nota_likert >= 4).length / total) * 1000,
          ) / 10
        : 0;

    const [associations, topics] = await Promise.all([
      this.fetchTopicAssociationDetails(bounds),
      this.fetchTopicCatalog(),
    ]);

    const topicById = new Map(topics.map((topic) => [topic.id, topic]));
    const mentions = new Map<string, number>();
    for (const row of associations) {
      mentions.set(row.topico_id, (mentions.get(row.topico_id) ?? 0) + 1);
    }

    const topicsByEvaluation = new Map<string, { id: string; label: string; icon: string }[]>();
    for (const row of associations) {
      const topic = topicById.get(row.topico_id);
      if (!topic) continue;
      const list = topicsByEvaluation.get(row.avaliacao_satisfacao_id) ?? [];
      list.push({ id: topic.id, label: topic.nome, icon: topic.icon ?? 'help_outline' });
      topicsByEvaluation.set(row.avaliacao_satisfacao_id, list);
    }

    const rated: SatisfactionEvaluation[] = evaluations
      .map((row) => ({
        id: row.id,
        protocol: row.protocolo,
        rating: row.nota_likert as SatisfactionRating,
        createdAt: row.criado_em,
        topics: topicsByEvaluation.get(row.id) ?? [],
      }))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const topicRanking: TopicEntry[] = topics
      .map((topic) => ({
        topicId: topic.id,
        label: topic.nome,
        icon: topic.icon ?? 'help_outline',
        mentions: mentions.get(topic.id) ?? 0,
        // Share of evaluations that selected the topic. Multiple choices are
        // allowed, so the ranking percentages may sum to more than 100%.
        percentage: total > 0 ? Math.round(((mentions.get(topic.id) ?? 0) / total) * 100) : 0,
      }))
      .filter((topic) => topic.mentions > 0)
      .sort((a, b) => b.mentions - a.mentions || a.label.localeCompare(b.label));

    const monthlyBuckets = new Map<string, { count: number; sum: number }>();
    for (const row of evaluations) {
      const key = this.monthKey(new Date(row.criado_em));
      const bucket = monthlyBuckets.get(key) ?? { count: 0, sum: 0 };
      bucket.count++;
      bucket.sum += row.nota_likert;
      monthlyBuckets.set(key, bucket);
    }
    const monthly: MonthlyRatingEntry[] = [...monthlyBuckets.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([month, bucket]) => ({
        month,
        label: this.monthLabel(month),
        count: bucket.count,
        average: Math.round((bucket.sum / bucket.count) * 10) / 10,
      }));

    return {
      total,
      average,
      positivePct,
      ratingDistribution: this.computeRatingDistribution(evaluations),
      topicRanking,
      evaluations: rated,
      monthly,
    };
  }

  /**
   * Full dataset for the Pedagógico area: evaluations, aggregated schools and
   * the distributions used by the indicators.
   */
  async getPedagogicalExplorer(
    period: DashboardPeriod = 'semester',
  ): Promise<PedagogicalExplorer> {
    const bounds = this.getPeriodBounds(period);
    const rows = await this.fetchPedagogicalDetails(bounds);
    const evaluations: PedagogicalEvaluationRecord[] = rows.map((row) => ({
      id: row.id,
      protocol: row.protocolo,
      institution: row.instituicao_nome.trim(),
      network: (row.rede ?? '').toUpperCase(),
      cycles: row.ciclos ?? [],
      students: row.qtd_estudantes ?? 0,
      curriculum: row.nota_curriculo ?? 0,
      mediators: (row.avaliacao_mediadores ?? '').toUpperCase(),
      materials: (row.avaliacao_materiais ?? '').toUpperCase(),
      futureInterest: row.interesse_visitas_futuras === true,
      createdAt: row.criado_em,
      visitId: row.visitacao_id,
    }));

    const total = evaluations.length;
    const students = this.sumStudentsMediated(
      evaluations.map((e) => ({ students: e.students, visitId: e.visitId })),
    );
    const curriculumAvg =
      total > 0
        ? Math.round(
            (evaluations.reduce((sum, e) => sum + e.curriculum, 0) / total) * 10,
          ) / 10
        : 0;
    const countBy = (field: 'mediators' | 'materials' | 'network') => {
      const counts: Record<string, number> = {};
      for (const row of evaluations) {
        counts[row[field]] = (counts[row[field]] ?? 0) + 1;
      }
      return counts;
    };

    const mediatorCounts = countBy('mediators');
    const materialsCounts = countBy('materials');
    const networkCounts = countBy('network');
    const cycleCounts: Record<string, number> = {};
    for (const row of evaluations) {
      for (const cycle of new Set(row.cycles)) {
        cycleCounts[cycle] = (cycleCounts[cycle] ?? 0) + 1;
      }
    }

    const share = (
      counts: Record<string, number>,
      labels: Record<string, string>,
      denominator: number,
    ): ShareEntry[] =>
      Object.entries(counts)
        .sort((a, b) => b[1] - a[1])
        .map(([key, count]) => ({
          label: labels[key] ?? key,
          count,
          percentage:
            denominator > 0 ? Math.round((count / denominator) * 1000) / 10 : 0,
        }));

    const pct = (value: number): number =>
      total > 0 ? Math.round((value / total) * 1000) / 10 : 0;

    return {
      total,
      schools: new Set(evaluations.map((e) => normalizeInstitution(e.institution))).size,
      students,
      curriculumAvg,
      mediatorsExcellentPct: pct(mediatorCounts['EXCELENTE'] ?? 0),
      materialsAdequatePct: pct(materialsCounts['ADEQUADO'] ?? 0),
      futureInterestPct: pct(evaluations.filter((e) => e.futureInterest).length),
      networkShare: share(networkCounts, NETWORK_LABELS, total),
      cycleShare: share(cycleCounts, CYCLE_LABELS, total),
      mediatorDistribution: share(mediatorCounts, MEDIATOR_LABELS, total),
      materialsDistribution: share(materialsCounts, MATERIALS_LABELS, total),
      evaluations,
      schoolsList: this.buildSchoolSummaries(evaluations),
    };
  }

  /**
   * Full dataset for the Contatos (LGPD) area. Personal data is read only
   * through the protected RPC `core.listar_contatos_admin`, never from `pii`.
   */
  async getContactsExplorer(
    period: DashboardPeriod = 'semester',
  ): Promise<ContactsExplorer> {
    const bounds = this.getPeriodBounds(period);
    const [allContacts, visitsInPeriod] = await Promise.all([
      this.fetchAllContacts(),
      this.countVisits(bounds),
    ]);

    const items = allContacts.items.filter((contact) =>
      this.isWithinBounds(contact.checkedInAt, bounds),
    );
    const fromPedagogical = items.filter((c) => this.isPedagogicalContact(c)).length;
    const categoryCounts: Record<string, number> = {};
    for (const contact of items) {
      categoryCounts[contact.category] = (categoryCounts[contact.category] ?? 0) + 1;
    }
    const categoryLabels: Record<string, string> = {
      docente: 'Docente / Escola',
      individual: 'Visitante individual',
      familia: 'Família',
      pesquisa: 'Pesquisa / Cultural',
    };
    const monthlyCounts: Record<string, number> = {};
    for (const contact of items) {
      const key = this.monthKey(new Date(contact.checkedInAt));
      monthlyCounts[key] = (monthlyCounts[key] ?? 0) + 1;
    }
    const monthly: MonthlyContactEntry[] = Object.entries(monthlyCounts)
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([month, count]) => ({
        month,
        label: this.monthLabel(month),
        count,
      }));

    return {
      totalAuthorized: items.length,
      fromCheckIn: items.length - fromPedagogical,
      fromPedagogical,
      categoryShare: Object.entries(categoryCounts)
        .sort((a, b) => b[1] - a[1])
        .map(([key, count]) => ({
          label: categoryLabels[key] ?? key,
          count,
          percentage: items.length > 0 ? Math.round((count / items.length) * 1000) / 10 : 0,
        })),
      monthly,
      contactRatePct:
        visitsInPeriod > 0
          ? Math.round((items.length / visitsInPeriod) * 1000) / 10
          : 0,
      visitsInPeriod,
      items,
    };
  }

  /**
   * Returns paginated contacts with explicit LGPD consent via protected RPC.
   */
  async getContacts(page: number, pageSize = 4): Promise<ContactsPage> {
    const { data, error } = await this.supabase.rpc('listar_contatos_admin', {
      p_page: page,
      p_page_size: pageSize,
    });

    if (error) {
      throw new Error(error.message || 'Erro ao carregar contatos.');
    }

    return data as ContactsPage;
  }

  /** Loads every authorized contact page (the RPC is the only access path). */
  private async fetchAllContacts(): Promise<{ items: ContactRecord[]; total: number }> {
    const pageSize = 200;
    const items: ContactRecord[] = [];
    let total = 0;

    // Reads every page reported by the RPC; no artificial record ceiling.
    for (let page = 1; ; page++) {
      const result = await this.getContacts(page, pageSize);
      total = result.total;
      items.push(...result.items);
      if (result.items.length === 0 || items.length >= total) {
        break;
      }
    }

    return { items, total };
  }

  /** Visits in the period, counted server-side (no rows transferred). */
  private async countVisits(bounds: PeriodBounds): Promise<number> {
    let query = this.supabase
      .from('visitacao')
      .select('id', { count: 'exact', head: true });

    if (bounds.start) {
      query = query.gte('data_hora', bounds.start);
    }
    if (bounds.end) {
      query = query.lt('data_hora', bounds.end);
    }

    const { count, error } = await query;
    if (error) {
      throw new Error(error.message || 'Erro ao contar visitações.');
    }
    return count ?? 0;
  }

  private getPeriodBounds(period: DashboardPeriod): PeriodBounds {
    const now = new Date();
    if (period === '30d') {
      const start = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
      return { start: start.toISOString(), end: null };
    }
    if (period === 'semester') {
      const month = now.getMonth();
      const semesterStartMonth = month < 6 ? 0 : 6;
      const start = new Date(now.getFullYear(), semesterStartMonth, 1);
      return { start: start.toISOString(), end: null };
    }
    return { start: null, end: null };
  }

  /** Immediate previous period of the same length, when comparable. */
  private getPreviousPeriodBounds(period: DashboardPeriod): PeriodBounds | null {
    const now = new Date();
    if (period === '30d') {
      const end = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
      const start = new Date(now.getTime() - 60 * 24 * 60 * 60 * 1000);
      return { start: start.toISOString(), end: end.toISOString() };
    }
    if (period === 'semester') {
      const currentStartMonth = now.getMonth() < 6 ? 0 : 6;
      const start = new Date(now.getFullYear(), currentStartMonth - 6, 1);
      const end = new Date(now.getFullYear(), currentStartMonth, 1);
      return { start: start.toISOString(), end: end.toISOString() };
    }
    return null;
  }

  /** Percentage change vs. the previous period; `null` without a base. */
  private computeVisitsTrend(current: number, previous: number | null): number | null {
    if (previous === null || previous === 0) {
      return null;
    }
    return Math.round(((current - previous) / previous) * 1000) / 10;
  }

  private isWithinBounds(iso: string, bounds: PeriodBounds): boolean {
    const time = new Date(iso).getTime();
    if (Number.isNaN(time)) {
      return false;
    }
    if (bounds.start && time < new Date(bounds.start).getTime()) {
      return false;
    }
    if (bounds.end && time >= new Date(bounds.end).getTime()) {
      return false;
    }
    return true;
  }

  private isPedagogicalContact(contact: ContactRecord): boolean {
    return contact.origin === 'Formulário Pedagógico' || contact.category === 'docente';
  }

  private monthKey(date: Date): string {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
  }

  private monthLabel(month: string): string {
    const [year, monthNumber] = month.split('-');
    const name = MONTH_NAMES[Number(monthNumber) - 1] ?? monthNumber;
    return `${name}/${year.slice(2)}`;
  }

  /**
   * Sums students without double counting a visit. The pedagogical form is the
   * source; evaluations without `visitacao_id` (web form) are counted
   * individually because there is no reliable visit key to deduplicate with.
   */
  private sumStudentsMediated(
    rows: { students: number; visitId: string | null }[],
  ): number {
    const seenVisits = new Set<string>();
    let total = 0;
    for (const row of rows) {
      if (row.visitId) {
        if (seenVisits.has(row.visitId)) {
          continue;
        }
        seenVisits.add(row.visitId);
      }
      total += row.students;
    }
    return total;
  }

  /**
   * Reads a full PostgREST result set, requesting chunks of 1000 rows.
   *
   * The offset advances by the number of rows actually returned, not by the
   * requested chunk size: if the project's PostgREST `max-rows` is lower than
   * 1000 (or truncates a page for any reason), no rows are skipped. The loop
   * ends when the server returns an empty page, so there is no artificial
   * record ceiling.
   */
  private async fetchPaged<T>(
    label: string,
    build: (
      from: number,
      to: number,
    ) => PromiseLike<{ data: unknown; error: { message?: string } | null }>,
  ): Promise<T[]> {
    const pageSize = 1000;
    const rows: T[] = [];
    let from = 0;

    for (;;) {
      const { data, error } = await build(from, from + pageSize - 1);
      if (error) {
        // Never turn a failed query into an empty, apparently valid chart.
        throw new Error(error.message || `Erro ao consultar ${label}.`);
      }
      const batch = (data ?? []) as T[];
      if (batch.length === 0) {
        break;
      }
      rows.push(...batch);
      from += batch.length;
    }

    return rows;
  }

  private async fetchVisits(bounds: PeriodBounds) {
    return this.fetchPaged<{
      tipo_visita: string;
      qtd_visitantes: number | null;
      faixa_etaria: string | null;
      cidade: string | null;
      bairro: string | null;
      data_hora: string;
    }>('visitações', (from, to) => {
      let query = this.supabase
        .from('visitacao')
        .select('id, tipo_visita, qtd_visitantes, faixa_etaria, cidade, bairro, data_hora');

      if (bounds.start) {
        query = query.gte('data_hora', bounds.start);
      }
      if (bounds.end) {
        query = query.lt('data_hora', bounds.end);
      }

      return query.order('id', { ascending: true }).range(from, to);
    });
  }

  private async fetchSatisfaction(bounds: PeriodBounds) {
    return this.fetchPaged<{
      id: string;
      nota_likert: number | null;
      criado_em: string;
    }>('avaliações de satisfação', (from, to) => {
      let query = this.supabase
        .from('avaliacao_satisfacao')
        .select('id, nota_likert, criado_em')
        .not('nota_likert', 'is', null);

      if (bounds.start) {
        query = query.gte('criado_em', bounds.start);
      }
      if (bounds.end) {
        query = query.lt('criado_em', bounds.end);
      }

      return query.order('id', { ascending: true }).range(from, to);
    });
  }

  private async fetchSatisfactionDetails(
    bounds: PeriodBounds,
  ): Promise<RawSatisfactionEvaluation[]> {
    return this.fetchPaged<RawSatisfactionEvaluation>(
      'avaliações de satisfação',
      (from, to) => {
        let query = this.supabase
          .from('avaliacao_satisfacao')
          .select('id, protocolo, nota_likert, criado_em')
          .not('nota_likert', 'is', null);

        if (bounds.start) {
          query = query.gte('criado_em', bounds.start);
        }
        if (bounds.end) {
          query = query.lt('criado_em', bounds.end);
        }

        return query.order('id', { ascending: true }).range(from, to);
      },
    );
  }

  private async fetchTopicAssociations(bounds: PeriodBounds) {
    return this.fetchPaged<{ topico_id: string }>(
      'tópicos avaliados',
      (from, to) => {
        let query = this.supabase
          .from('avaliacao_satisfacao_topico')
          .select('avaliacao_satisfacao_id, topico_id, avaliacao_satisfacao!inner(criado_em)');

        if (bounds.start) {
          query = query.gte('avaliacao_satisfacao.criado_em', bounds.start);
        }
        if (bounds.end) {
          query = query.lt('avaliacao_satisfacao.criado_em', bounds.end);
        }

        return query
          .order('avaliacao_satisfacao_id', { ascending: true })
          .order('topico_id', { ascending: true })
          .range(from, to);
      },
    );
  }

  /** Topic associations for every evaluation in the period (paginated). */
  private async fetchTopicAssociationDetails(
    bounds: PeriodBounds,
  ): Promise<{ avaliacao_satisfacao_id: string; topico_id: string }[]> {
    return this.fetchPaged<{
      avaliacao_satisfacao_id: string;
      topico_id: string;
    }>('tópicos avaliados', (from, to) => {
      let query = this.supabase
        .from('avaliacao_satisfacao_topico')
        .select(
          'avaliacao_satisfacao_id, topico_id, avaliacao_satisfacao!inner(criado_em)',
        );

      if (bounds.start) {
        query = query.gte('avaliacao_satisfacao.criado_em', bounds.start);
      }
      if (bounds.end) {
        query = query.lt('avaliacao_satisfacao.criado_em', bounds.end);
      }

      return query
        .order('avaliacao_satisfacao_id', { ascending: true })
        .order('topico_id', { ascending: true })
        .range(from, to);
    });
  }

  private async fetchTopicCatalog(): Promise<
    { id: string; nome: string; icon: string | null }[]
  > {
    const { data, error } = await this.supabase
      .from('topico')
      .select('id, nome, icon')
      .order('nome');

    if (error) {
      throw new Error(error.message || 'Erro ao consultar o catálogo de tópicos.');
    }
    return data ?? [];
  }

  private async fetchPedagogical(bounds: PeriodBounds) {
    return this.fetchPaged<{
      instituicao_nome: string;
      nota_curriculo: number | null;
      avaliacao_mediadores: string | null;
      rede: string;
      interesse_visitas_futuras: boolean | null;
      qtd_estudantes: number | null;
      visitacao_id: string | null;
      criado_em: string;
    }>('avaliações pedagógicas', (from, to) => {
      let query = this.supabase
        .from('avaliacao_pedagogica_completa')
        .select(
          'id, instituicao_nome, nota_curriculo, avaliacao_mediadores, rede, interesse_visitas_futuras, qtd_estudantes, visitacao_id, criado_em',
        );

      if (bounds.start) {
        query = query.gte('criado_em', bounds.start);
      }
      if (bounds.end) {
        query = query.lt('criado_em', bounds.end);
      }

      return query.order('id', { ascending: true }).range(from, to);
    });
  }

  private async fetchPedagogicalDetails(
    bounds: PeriodBounds,
  ): Promise<RawPedagogicalEvaluation[]> {
    return this.fetchPaged<RawPedagogicalEvaluation>(
      'avaliações pedagógicas',
      (from, to) => {
        let query = this.supabase
          .from('avaliacao_pedagogica_completa')
          // `sugestoes` is free text and may contain personal data — never selected.
          .select(
            'id, protocolo, visitacao_id, instituicao_nome, rede, ciclos, qtd_estudantes, nota_curriculo, avaliacao_mediadores, avaliacao_materiais, interesse_visitas_futuras, criado_em',
          );

        if (bounds.start) {
          query = query.gte('criado_em', bounds.start);
        }
        if (bounds.end) {
          query = query.lt('criado_em', bounds.end);
        }

        return query.order('id', { ascending: true }).range(from, to);
      },
    );
  }

  private async fetchContactsOptInCount(bounds: PeriodBounds): Promise<number> {
    const { data, error } = await this.supabase.rpc('contar_contatos_optin', {
      p_inicio: bounds.start,
      p_fim: bounds.end,
    });
    if (error) {
      throw new Error(error.message || 'Erro ao consultar contagem de contatos.');
    }
    return Number(data ?? 0);
  }

  private computeAgeDistribution(
    data: { faixa_etaria: string | null; qtd_visitantes: number | null }[],
  ): AgeDistributionEntry[] {
    const ranges: Array<'crianca' | 'jovem' | 'adulto' | 'senior'> = [
      'crianca',
      'jovem',
      'adulto',
      'senior',
    ];
    const totals: Record<string, number> = { crianca: 0, jovem: 0, adulto: 0, senior: 0 };
    let total = 0;
    let unknown = 0;

    for (const row of data) {
      const key = (row.faixa_etaria ?? '').toLowerCase();
      const qty = row.qtd_visitantes ?? 1;
      total += qty;
      if (ranges.includes(key as (typeof ranges)[number])) {
        totals[key] += qty;
      } else {
        // Never guess a bucket for missing data.
        unknown += qty;
      }
    }

    const entries: AgeDistributionEntry[] = ranges.map((range) => ({
      range,
      count: totals[range],
      percentage: total > 0 ? Math.round((totals[range] / total) * 100) : 0,
    }));
    if (unknown > 0) {
      entries.push({
        range: 'nao_informado',
        count: unknown,
        percentage: total > 0 ? Math.round((unknown / total) * 100) : 0,
      });
    }
    return entries;
  }

  private computeVisitTypeShare(data: { tipo_visita: string }[]): ShareEntry[] {
    if (!data.length) return [];

    const totals: Record<string, number> = {};
    for (const row of data) {
      totals[row.tipo_visita] = (totals[row.tipo_visita] ?? 0) + 1;
    }

    const total = data.length;
    const labels: Record<string, string> = {
      INDIVIDUAL: 'Individual / Espontânea',
      FAMILIA: 'Famílias',
      GRUPO_ESCOLAR: 'Grupos Escolares',
      ACADEMICO: 'Pesquisa / Cultural',
      GRUPO_OUTRO: 'Outros Grupos',
    };

    return Object.entries(totals)
      .sort((a, b) => b[1] - a[1])
      .map(([key, count]) => ({
        label: labels[key] ?? key,
        count,
        percentage: Math.round((count / total) * 100),
      }));
  }

  private computeCityRanking(
    data: { cidade: string | null; qtd_visitantes: number | null }[],
  ): ShareEntry[] {
    if (!data.length) return [];

    const totals: Record<string, number> = {};
    let total = 0;
    for (const row of data) {
      const city = row.cidade ?? 'Não informado';
      const qty = row.qtd_visitantes ?? 1;
      totals[city] = (totals[city] ?? 0) + qty;
      total += qty;
    }

    return Object.entries(totals)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([label, count]) => ({
        label,
        count,
        percentage: Math.round((count / total) * 100),
      }));
  }

  private computeNeighborhoodHighlights(
    data: { bairro: string | null; qtd_visitantes: number | null }[],
  ): ShareEntry[] {
    const withNeighborhood = data.filter((r) => Boolean(r.bairro));
    if (!withNeighborhood.length) return [];

    const totals: Record<string, number> = {};
    let total = 0;
    for (const row of withNeighborhood) {
      const qty = row.qtd_visitantes ?? 1;
      totals[row.bairro!] = (totals[row.bairro!] ?? 0) + qty;
      total += qty;
    }

    return Object.entries(totals)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([label, count]) => ({
        label,
        count,
        percentage: Math.round((count / total) * 100),
      }));
  }

  private computeRatingDistribution(
    data: { nota_likert: number | null }[],
  ): RatingDistributionEntry[] {
    const counts: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    let total = 0;
    for (const row of data) {
      if (row.nota_likert && row.nota_likert >= 1 && row.nota_likert <= 5) {
        counts[row.nota_likert]++;
        total++;
      }
    }
    return ([5, 4, 3, 2, 1] as const).map((rating) => ({
      rating,
      count: counts[rating],
      percentage: total > 0 ? Math.round((counts[rating] / total) * 1000) / 10 : 0,
    }));
  }

  private computeMonthlyVisits(
    data: { data_hora: string; qtd_visitantes: number | null }[],
  ): MonthlyVisitEntry[] {
    if (!data.length) return [];

    const buckets = new Map<string, { visits: number; visitors: number }>();
    for (const row of data) {
      const key = this.monthKey(new Date(row.data_hora));
      const bucket = buckets.get(key) ?? { visits: 0, visitors: 0 };
      bucket.visits++;
      bucket.visitors += row.qtd_visitantes ?? 1;
      buckets.set(key, bucket);
    }

    const keys = [...buckets.keys()].sort();
    const first = keys[0];
    const last = keys[keys.length - 1];
    const result: MonthlyVisitEntry[] = [];

    // Fill the gaps so the evolution reads as a continuous timeline.
    let [year, month] = first.split('-').map(Number);
    const [lastYear, lastMonth] = last.split('-').map(Number);
    while (year < lastYear || (year === lastYear && month <= lastMonth)) {
      const key = `${year}-${String(month).padStart(2, '0')}`;
      const bucket = buckets.get(key);
      result.push({
        month: key,
        label: this.monthLabel(key),
        visits: bucket?.visits ?? 0,
        visitors: bucket?.visitors ?? 0,
      });
      month++;
      if (month > 12) {
        month = 1;
        year++;
      }
    }
    return result;
  }

  private async computeTopTopics(
    associations: { topico_id: string }[],
    totalEvaluations: number,
  ): Promise<TopicEntry[]> {
    if (!associations.length) return [];

    const mentionCounts: Record<string, number> = {};
    for (const row of associations) {
      mentionCounts[row.topico_id] = (mentionCounts[row.topico_id] ?? 0) + 1;
    }

    const topicIds = Object.keys(mentionCounts);
    const { data: topics, error } = await this.supabase
      .from('topico')
      .select('id, nome, icon')
      .in('id', topicIds);

    if (error) {
      // A failed catalog query must not silently empty the topic chart.
      throw new Error(error.message || 'Erro ao consultar o catálogo de tópicos.');
    }
    if (!topics?.length) return [];

    return topics
      .map((topic) => ({
        topicId: topic.id,
        label: topic.nome,
        icon: topic.icon ?? 'help_outline',
        mentions: mentionCounts[topic.id] ?? 0,
        // Share of evaluations that mentioned the topic (multiple choices are
        // allowed, so these percentages may sum to more than 100%).
        percentage:
          totalEvaluations > 0
            ? Math.round(((mentionCounts[topic.id] ?? 0) / totalEvaluations) * 100)
            : 0,
      }))
      .sort((a, b) => b.mentions - a.mentions)
      .slice(0, 5);
  }

  private computePedagogicalIndicators(
    data: {
      nota_curriculo: number | null;
      avaliacao_mediadores: string | null;
      rede: string;
      interesse_visitas_futuras: boolean | null;
    }[],
  ): PedagogicalIndicators {
    if (!data.length) {
      return {
        curriculumAlignmentAvg: 0,
        mediatorsExcellentPct: 0,
        networkShare: [],
        futureVisitsInterestPct: 0,
      };
    }

    const total = data.length;
    const curriculumAvg =
      data.reduce((sum, r) => sum + (r.nota_curriculo ?? 0), 0) / total;
    const excellentCount = data.filter(
      (r) => r.avaliacao_mediadores === 'EXCELENTE',
    ).length;
    const futureCount = data.filter((r) => r.interesse_visitas_futuras).length;

    const networkCounts: Record<string, number> = {};
    for (const row of data) {
      networkCounts[row.rede] = (networkCounts[row.rede] ?? 0) + 1;
    }

    return {
      curriculumAlignmentAvg: Math.round(curriculumAvg * 10) / 10,
      mediatorsExcellentPct: Math.round((excellentCount / total) * 100),
      networkShare: Object.entries(networkCounts)
        .sort((a, b) => b[1] - a[1])
        .map(([key, count]) => ({
          label: NETWORK_LABELS[key] ?? key,
          percentage: Math.round((count / total) * 100),
        })),
      futureVisitsInterestPct: Math.round((futureCount / total) * 100),
    };
  }

  private buildSchoolSummaries(
    evaluations: PedagogicalEvaluationRecord[],
  ): SchoolSummary[] {
    const groups = new Map<string, PedagogicalEvaluationRecord[]>();
    for (const evaluation of evaluations) {
      const key = normalizeInstitution(evaluation.institution);
      const list = groups.get(key) ?? [];
      list.push(evaluation);
      groups.set(key, list);
    }

    return [...groups.entries()]
      .map(([key, rows]) => {
        const newest = [...rows].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        const cycles = [...new Set(rows.flatMap((row) => row.cycles))];
        const networks = [...new Set(rows.map((row) => row.network))];
        return {
          key,
          name: newest[0].institution,
          networks,
          cycles,
          students: this.sumStudentsMediated(
            rows.map((row) => ({ students: row.students, visitId: row.visitId })),
          ),
          evaluations: rows.length,
          curriculumAvg:
            Math.round(
              (rows.reduce((sum, row) => sum + row.curriculum, 0) / rows.length) * 10,
            ) / 10,
          futureInterestPct:
            Math.round(
              (rows.filter((row) => row.futureInterest).length / rows.length) * 1000,
            ) / 10,
          latestMediators: newest[0].mediators,
          latestMaterials: newest[0].materials,
          lastEvaluationAt: newest[0].createdAt,
        };
      })
      .sort((a, b) => b.students - a.students || a.name.localeCompare(b.name));
  }
}

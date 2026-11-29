import { SatisfactionRating } from './satisfaction.models';

/** Generic labeled share/percentage entry used across dashboard charts. */
export interface ShareEntry {
  label: string;
  /** Absolute count, when available. */
  count?: number;
  /** Percentage (0–100). */
  percentage: number;
}

/** Age distribution of check-ins. */
export interface AgeDistributionEntry {
  range: 'crianca' | 'jovem' | 'adulto' | 'senior' | 'nao_informado';
  count: number;
  percentage: number;
}

/** Distribution of the 1–5 satisfaction ratings. */
export interface RatingDistributionEntry {
  rating: SatisfactionRating;
  count: number;
  percentage: number;
}

/** Most-selected satisfaction topics. */
export interface TopicEntry {
  topicId: string;
  label: string;
  icon: string;
  mentions: number;
  percentage: number;
}

/** A contact record with explicit LGPD consent state. */
export interface ContactRecord {
  id: string;
  /** Display name (visitor or school staff). */
  name: string;
  /** Contextual detail, e.g. school name and group size. */
  detail: string;
  category: 'docente' | 'individual' | 'familia' | 'pesquisa';
  phone: string;
  email: string;
  origin: string;
  /** ISO 8601 check-in timestamp. */
  checkedInAt: string;
  /** Whether communication consent was explicitly granted. */
  consent: boolean;
}

/** Paginated contacts list. */
export interface ContactsPage {
  items: ContactRecord[];
  total: number;
  page: number;
  pageSize: number;
}

/** Monthly bucket for the visit evolution chart. */
export interface MonthlyVisitEntry {
  /** `YYYY-MM` key, used for sorting. */
  month: string;
  /** Short pt-BR label, e.g. `mar/26`. */
  label: string;
  visits: number;
  visitors: number;
}

/** Pedagogical impact indicators (executive summary). */
export interface PedagogicalIndicators {
  curriculumAlignmentAvg: number;
  mediatorsExcellentPct: number;
  networkShare: ShareEntry[];
  futureVisitsInterestPct: number;
}

/**
 * Aggregated dashboard summary (executive view).
 *
 * NOTE: the aggregating endpoint is a *proposed* contract
 * (`GET /api/v1/dashboard/resumo`) pending back-end confirmation.
 */
export interface DashboardSummary {
  /** ISO 8601 moment the indicators were generated. */
  generatedAt: string;
  totalVisits: number;
  /** Sum of `qtd_visitantes` across the visits in the period. */
  totalVisitors: number;
  /**
   * Percentage change versus the previous period.
   * `null` when there is no comparable previous period (e.g. "all").
   */
  totalVisitsTrendPct: number | null;
  schoolsServed: number;
  studentsMediated: number;
  /** Share of ratings 4–5. */
  satisfactionPositivePct: number;
  averageRating: number;
  contactsOptIn: number;
  contactsOptInPct: number;
  ageDistribution: AgeDistributionEntry[];
  visitTypeShare: ShareEntry[];
  cityRanking: ShareEntry[];
  neighborhoodHighlights: ShareEntry[];
  ratingDistribution: RatingDistributionEntry[];
  topTopics: TopicEntry[];
  pedagogical: PedagogicalIndicators;
  monthlyVisits: MonthlyVisitEntry[];
  contacts: ContactsPage;
}

/** One anonymous satisfaction evaluation, with its selected topics. */
export interface SatisfactionEvaluation {
  id: string;
  /** Institutional protocol (e.g. `SAT-2026-123456`); `null` for legacy rows. */
  protocol: string | null;
  rating: SatisfactionRating;
  createdAt: string;
  topics: { id: string; label: string; icon: string }[];
}

/** Monthly satisfaction bucket (average rating + volume). */
export interface MonthlyRatingEntry {
  month: string;
  label: string;
  count: number;
  average: number;
}

/** Full dataset behind the Satisfação administrative area. */
export interface SatisfactionExplorer {
  total: number;
  average: number;
  positivePct: number;
  ratingDistribution: RatingDistributionEntry[];
  /** Ranked topics. Percentages are of *evaluations*, so they may sum >100%. */
  topicRanking: TopicEntry[];
  /** Evaluations in the selected period, newest first. */
  evaluations: SatisfactionEvaluation[];
  monthly: MonthlyRatingEntry[];
}

/** One pedagogical evaluation as stored in `core.avaliacao_pedagogica_completa`. */
export interface PedagogicalEvaluationRecord {
  id: string;
  protocol: string | null;
  institution: string;
  network: string;
  cycles: string[];
  students: number;
  curriculum: number;
  mediators: string;
  materials: string;
  futureInterest: boolean;
  createdAt: string;
  visitId: string | null;
}

/** Aggregated view of one school across its pedagogical evaluations. */
export interface SchoolSummary {
  /** Normalized institution name used as grouping key. */
  key: string;
  name: string;
  networks: string[];
  cycles: string[];
  students: number;
  evaluations: number;
  curriculumAvg: number;
  futureInterestPct: number;
  /** Ratings of the most recent evaluation for this school. */
  latestMediators: string;
  latestMaterials: string;
  lastEvaluationAt: string;
}

/** Full dataset behind the Pedagógico administrative area. */
export interface PedagogicalExplorer {
  total: number;
  schools: number;
  students: number;
  curriculumAvg: number;
  mediatorsExcellentPct: number;
  materialsAdequatePct: number;
  futureInterestPct: number;
  networkShare: ShareEntry[];
  /** Multi-select cycles: percentages may sum to more than 100%. */
  cycleShare: ShareEntry[];
  mediatorDistribution: ShareEntry[];
  materialsDistribution: ShareEntry[];
  evaluations: PedagogicalEvaluationRecord[];
  schoolsList: SchoolSummary[];
}

/** Cadastros de contatos autorizados por mês. */
export interface MonthlyContactEntry {
  month: string;
  label: string;
  count: number;
}

/** Full dataset behind the Contatos (LGPD) administrative area. */
export interface ContactsExplorer {
  totalAuthorized: number;
  fromCheckIn: number;
  fromPedagogical: number;
  categoryShare: ShareEntry[];
  monthly: MonthlyContactEntry[];
  /** Authorized contacts per visit in the period (capture rate). */
  contactRatePct: number;
  visitsInPeriod: number;
  items: ContactRecord[];
}

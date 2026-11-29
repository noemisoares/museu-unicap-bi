import { Component, computed, inject, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { DashboardPeriod, DashboardService } from '../../../../core/services/dashboard.service';
import {
  SatisfactionEvaluation,
  SatisfactionExplorer,
} from '../../../../core/models/dashboard.models';
import { SatisfactionRating } from '../../../../core/models/satisfaction.models';
import { RATING_SCALE_OPTIONS } from '../../../../core/constants/domain-options';
import { AppModal } from '../../../../shared/components/app-modal/app-modal';

const RATING_ICONS: Record<SatisfactionRating, string> = {
  1: 'mood_bad',
  2: 'sentiment_dissatisfied',
  3: 'sentiment_neutral',
  4: 'sentiment_satisfied',
  5: 'sentiment_very_satisfied',
};

/**
 * Satisfação area: anonymous evaluations, rating distribution, topic ranking
 * and the monthly evolution — all reading the same period.
 */
@Component({
  imports: [DecimalPipe, AppModal],
  selector: 'app-admin-satisfaction',
  styleUrl: './satisfaction-admin.scss',
  templateUrl: './satisfaction-admin.html',
})
export class SatisfactionAdmin {
  private readonly dashboardService = inject(DashboardService);

  protected readonly ratingIcons = RATING_ICONS;
  protected readonly ratingOptions = RATING_SCALE_OPTIONS;
  protected readonly pageSize = 10;

  protected readonly selectedPeriod = signal<DashboardPeriod>('semester');
  /** `undefined` = loading, `null` = load failure. */
  protected readonly data = signal<SatisfactionExplorer | null | undefined>(undefined);

  protected readonly ratingFilter = signal<string>('all');
  protected readonly topicFilter = signal<string>('');
  protected readonly query = signal<string>('');
  protected readonly page = signal<number>(1);
  protected readonly selected = signal<SatisfactionEvaluation | null>(null);

  protected readonly isLoading = computed(() => this.data() === undefined);
  protected readonly loadFailed = computed(() => this.data() === null);

  protected readonly filtered = computed(() => {
    const rows = this.data()?.evaluations ?? [];
    const rating = this.ratingFilter();
    const topicId = this.topicFilter();
    const term = this.query().trim().toLowerCase();

    return rows.filter((row) => {
      if (rating !== 'all' && String(row.rating) !== rating) {
        return false;
      }
      if (topicId && !row.topics.some((topic) => topic.id === topicId)) {
        return false;
      }
      if (term) {
        const haystack = `${row.protocol ?? ''} ${row.id}`.toLowerCase();
        if (!haystack.includes(term)) {
          return false;
        }
      }
      return true;
    });
  });

  protected readonly totalPages = computed(() =>
    Math.max(1, Math.ceil(this.filtered().length / this.pageSize)),
  );

  protected readonly paged = computed(() => {
    const safePage = Math.min(this.page(), this.totalPages());
    const start = (safePage - 1) * this.pageSize;
    return this.filtered().slice(start, start + this.pageSize);
  });

  protected readonly rangeStart = computed(() =>
    this.filtered().length === 0 ? 0 : (Math.min(this.page(), this.totalPages()) - 1) * this.pageSize + 1,
  );

  protected readonly rangeEnd = computed(() =>
    Math.min(this.page() * this.pageSize, this.filtered().length),
  );

  private requestId = 0;

  constructor() {
    void this.load(this.selectedPeriod());
  }

  protected onPeriodChange(event: Event): void {
    const period = (event.target as HTMLSelectElement).value as DashboardPeriod;
    this.selectedPeriod.set(period);
    this.page.set(1);
    void this.load(period);
  }

  protected onRatingChange(event: Event): void {
    this.ratingFilter.set((event.target as HTMLSelectElement).value);
    this.page.set(1);
  }

  protected onTopicChange(event: Event): void {
    this.topicFilter.set((event.target as HTMLSelectElement).value);
    this.page.set(1);
  }

  protected onSearch(event: Event): void {
    this.query.set((event.target as HTMLInputElement).value);
    this.page.set(1);
  }

  protected clearFilters(): void {
    this.ratingFilter.set('all');
    this.topicFilter.set('');
    this.query.set('');
    this.page.set(1);
  }

  protected retry(): void {
    void this.load(this.selectedPeriod());
  }

  protected goToPage(page: number): void {
    this.page.set(Math.min(Math.max(1, page), this.totalPages()));
  }

  protected openDetail(evaluation: SatisfactionEvaluation): void {
    this.selected.set(evaluation);
  }

  protected closeDetail(): void {
    this.selected.set(null);
  }

  protected ratingLabel(rating: number): string {
    return this.ratingOptions.find((option) => option.value === rating)?.label ?? String(rating);
  }

  protected formatDateTime(iso: string): string {
    return new Intl.DateTimeFormat('pt-BR', {
      dateStyle: 'short',
      timeStyle: 'short',
    }).format(new Date(iso));
  }

  /** Average-rating bars are scaled against the 1–5 Likert maximum. */
  protected averageHeight(average: number): number {
    return Math.max(2, Math.round((average / 5) * 100));
  }

  protected monthlyAria(data: SatisfactionExplorer): string {
    if (data.monthly.length === 0) {
      return 'Sem avaliações no período.';
    }
    return data.monthly
      .map((entry) => `${entry.label}: média ${entry.average} em ${entry.count} avaliações`)
      .join('; ');
  }

  private async load(period: DashboardPeriod): Promise<void> {
    const requestId = ++this.requestId;
    this.data.set(undefined);
    try {
      const result = await this.dashboardService.getSatisfactionExplorer(period);
      if (requestId !== this.requestId) {
        return;
      }
      this.data.set(result);
    } catch {
      if (requestId !== this.requestId) {
        return;
      }
      this.data.set(null);
    }
  }
}

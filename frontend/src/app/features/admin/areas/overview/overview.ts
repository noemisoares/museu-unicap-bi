import { Component, computed, inject, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { DashboardPeriod, DashboardService } from '../../../../core/services/dashboard.service';
import { DashboardSummary } from '../../../../core/models/dashboard.models';
import { SatisfactionRating } from '../../../../core/models/satisfaction.models';
import { AGE_RANGE_OPTIONS } from '../../../../core/constants/domain-options';

const RATING_ICONS: Record<SatisfactionRating, string> = {
  1: 'mood_bad',
  2: 'sentiment_dissatisfied',
  3: 'sentiment_neutral',
  4: 'sentiment_satisfied',
  5: 'sentiment_very_satisfied',
};

/**
 * Executive view: a compact summary of the whole museum operation.
 * Detailed exploration lives in the dedicated areas, linked from here.
 */
@Component({
  imports: [DecimalPipe, RouterLink],
  selector: 'app-admin-overview',
  styleUrl: './overview.scss',
  templateUrl: './overview.html',
})
export class Overview {
  private readonly dashboardService = inject(DashboardService);

  protected readonly ratingIcons = RATING_ICONS;
  protected readonly ageLabels = AGE_RANGE_OPTIONS;

  protected readonly selectedPeriod = signal<DashboardPeriod>('semester');
  /** `undefined` = loading, `null` = load failure. */
  protected readonly summary = signal<DashboardSummary | null | undefined>(undefined);

  protected readonly isLoading = computed(() => this.summary() === undefined);
  protected readonly loadFailed = computed(() => this.summary() === null);
  protected readonly isEmpty = computed(() => {
    const data = this.summary();
    return Boolean(data && data.totalVisits === 0 && data.contactsOptIn === 0);
  });

  protected readonly shortcuts = [
    {
      path: '/admin/satisfacao',
      label: 'Analisar satisfação',
      caption: 'Notas, tópicos e avaliações anônimas',
      icon: 'mood',
    },
    {
      path: '/admin/pedagogico',
      label: 'Explorar pedagógico',
      caption: 'Escolas, estudantes e ciclos',
      icon: 'school',
    },
    {
      path: '/admin/contatos',
      label: 'Gerir contatos',
      caption: 'Autorizações LGPD e origens',
      icon: 'mark_email_read',
    },
    {
      path: '/admin/unidades',
      label: 'Ver unidades',
      caption: 'Espaços e mostras do museu',
      icon: 'museum',
    },
  ] as const;

  private requestId = 0;

  constructor() {
    void this.load(this.selectedPeriod());
  }

  protected onPeriodChange(event: Event): void {
    const period = (event.target as HTMLSelectElement).value as DashboardPeriod;
    this.selectedPeriod.set(period);
    void this.load(period);
  }

  protected retry(): void {
    void this.load(this.selectedPeriod());
  }

  protected ageLabel(range: string): string {
    return (
      this.ageLabels.find((option) => option.value === range)?.label ?? 'Não informado'
    );
  }

  protected barHeight(value: number, data: { visits: number }[]): number {
    const max = Math.max(...data.map((entry) => entry.visits), 0);
    if (max === 0 || value === 0) {
      return 0;
    }
    return Math.max(4, Math.round((value / max) * 100));
  }

  /** Monthly values announced by the chart to assistive technology. */
  protected monthlySummary(data: DashboardSummary): string {
    if (data.monthlyVisits.length === 0) {
      return 'Sem visitações no período.';
    }
    return data.monthlyVisits
      .map((entry) => `${entry.label}: ${entry.visits} visitações`)
      .join('; ');
  }

  private async load(period: DashboardPeriod): Promise<void> {
    const requestId = ++this.requestId;
    this.summary.set(undefined);
    try {
      const data = await this.dashboardService.getSummary(period);
      if (requestId !== this.requestId) {
        return;
      }
      this.summary.set(data);
    } catch {
      if (requestId !== this.requestId) {
        return;
      }
      this.summary.set(null);
    }
  }
}

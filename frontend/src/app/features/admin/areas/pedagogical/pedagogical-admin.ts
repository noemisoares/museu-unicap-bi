import { Component, computed, inject, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { DashboardPeriod, DashboardService } from '../../../../core/services/dashboard.service';
import {
  PedagogicalEvaluationRecord,
  PedagogicalExplorer,
  SchoolSummary,
} from '../../../../core/models/dashboard.models';
import {
  EDUCATION_CYCLE_OPTIONS,
  EDUCATION_NETWORK_OPTIONS,
} from '../../../../core/constants/domain-options';
import { AppModal } from '../../../../shared/components/app-modal/app-modal';

const NETWORK_LABELS: Record<string, string> = {
  ESTADUAL: 'Pública Estadual',
  MUNICIPAL: 'Pública Municipal',
  PRIVADA: 'Rede Privada',
  FEDERAL: 'Rede Federal / IFPE',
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

function normalize(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/**
 * Pedagógico area: educational impact indicators, the school registry (with
 * search and filters) and each school's evaluations.
 */
@Component({
  imports: [DecimalPipe, AppModal],
  selector: 'app-admin-pedagogical',
  styleUrl: './pedagogical-admin.scss',
  templateUrl: './pedagogical-admin.html',
})
export class PedagogicalAdmin {
  private readonly dashboardService = inject(DashboardService);

  protected readonly pageSize = 8;
  protected readonly networkOptions = EDUCATION_NETWORK_OPTIONS;
  protected readonly cycleOptions = EDUCATION_CYCLE_OPTIONS;

  protected readonly selectedPeriod = signal<DashboardPeriod>('semester');
  /** `undefined` = loading, `null` = load failure. */
  protected readonly data = signal<PedagogicalExplorer | null | undefined>(undefined);

  protected readonly query = signal('');
  protected readonly networkFilter = signal('');
  protected readonly cycleFilter = signal('');
  protected readonly page = signal(1);
  protected readonly selectedSchool = signal<SchoolSummary | null>(null);

  protected readonly isLoading = computed(() => this.data() === undefined);
  protected readonly loadFailed = computed(() => this.data() === null);

  protected readonly filteredSchools = computed(() => {
    const rows = this.data()?.schoolsList ?? [];
    const term = this.query().trim().toLowerCase();
    const network = this.networkFilter();
    const cycle = this.cycleFilter();

    return rows.filter((school) => {
      if (term && !school.name.toLowerCase().includes(term)) {
        return false;
      }
      if (network && !school.networks.includes(network)) {
        return false;
      }
      if (cycle && !school.cycles.includes(cycle)) {
        return false;
      }
      return true;
    });
  });

  protected readonly totalPages = computed(() =>
    Math.max(1, Math.ceil(this.filteredSchools().length / this.pageSize)),
  );

  protected readonly pagedSchools = computed(() => {
    const safePage = Math.min(this.page(), this.totalPages());
    const start = (safePage - 1) * this.pageSize;
    return this.filteredSchools().slice(start, start + this.pageSize);
  });

  protected readonly rangeStart = computed(() =>
    this.filteredSchools().length === 0
      ? 0
      : (Math.min(this.page(), this.totalPages()) - 1) * this.pageSize + 1,
  );

  protected readonly rangeEnd = computed(() =>
    Math.min(this.page() * this.pageSize, this.filteredSchools().length),
  );

  protected readonly selectedEvaluations = computed<PedagogicalEvaluationRecord[]>(() => {
    const school = this.selectedSchool();
    const rows = this.data()?.evaluations ?? [];
    if (!school) {
      return [];
    }
    return rows.filter((row) => normalize(row.institution) === school.key);
  });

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

  protected onSearch(event: Event): void {
    this.query.set((event.target as HTMLInputElement).value);
    this.page.set(1);
  }

  protected onNetworkChange(event: Event): void {
    this.networkFilter.set((event.target as HTMLSelectElement).value);
    this.page.set(1);
  }

  protected onCycleChange(event: Event): void {
    this.cycleFilter.set((event.target as HTMLSelectElement).value);
    this.page.set(1);
  }

  protected clearFilters(): void {
    this.query.set('');
    this.networkFilter.set('');
    this.cycleFilter.set('');
    this.page.set(1);
  }

  protected retry(): void {
    void this.load(this.selectedPeriod());
  }

  protected goToPage(page: number): void {
    this.page.set(Math.min(Math.max(1, page), this.totalPages()));
  }

  protected openSchool(school: SchoolSummary): void {
    this.selectedSchool.set(school);
  }

  protected closeSchool(): void {
    this.selectedSchool.set(null);
  }

  protected networkLabel(network: string): string {
    return NETWORK_LABELS[network] ?? network;
  }

  protected cycleLabel(cycle: string): string {
    return this.cycleOptions.find((option) => option.value === cycle)?.label ?? cycle;
  }

  protected mediatorLabel(value: string): string {
    return MEDIATOR_LABELS[value] ?? value;
  }

  protected materialsLabel(value: string): string {
    return MATERIALS_LABELS[value] ?? value;
  }

  protected formatDate(iso: string): string {
    return new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short' }).format(new Date(iso));
  }

  protected formatDateTime(iso: string): string {
    return new Intl.DateTimeFormat('pt-BR', {
      dateStyle: 'short',
      timeStyle: 'short',
    }).format(new Date(iso));
  }

  private async load(period: DashboardPeriod): Promise<void> {
    const requestId = ++this.requestId;
    this.data.set(undefined);
    try {
      const result = await this.dashboardService.getPedagogicalExplorer(period);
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

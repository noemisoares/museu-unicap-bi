import { Component, computed, inject, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { DashboardPeriod, DashboardService } from '../../../../core/services/dashboard.service';
import {
  ContactRecord,
  ContactsExplorer,
} from '../../../../core/models/dashboard.models';
import {
  formatBrazilianPhone,
  isValidBrazilianPhone,
} from '../../../../core/utils/input-validation';
import { AppModal } from '../../../../shared/components/app-modal/app-modal';

const CATEGORY_LABELS: Record<string, string> = {
  docente: 'Docente / Escola',
  individual: 'Visitante individual',
  familia: 'Família',
  pesquisa: 'Pesquisa / Cultural',
};

/**
 * Contatos (LGPD) area. Only contacts with explicit consent are reachable;
 * every personal field comes from the protected `listar_contatos_admin` RPC,
 * so the `pii` schema is never exposed to the browser.
 */
@Component({
  imports: [DecimalPipe, AppModal],
  selector: 'app-admin-contacts',
  styleUrl: './contacts-admin.scss',
  templateUrl: './contacts-admin.html',
})
export class ContactsAdmin {
  private readonly dashboardService = inject(DashboardService);

  protected readonly pageSize = 10;

  protected readonly selectedPeriod = signal<DashboardPeriod>('semester');
  /** `undefined` = loading, `null` = load failure. */
  protected readonly data = signal<ContactsExplorer | null | undefined>(undefined);

  protected readonly query = signal('');
  protected readonly categoryFilter = signal('');
  protected readonly originFilter = signal('');
  protected readonly page = signal(1);
  protected readonly selected = signal<ContactRecord | null>(null);

  protected readonly isLoading = computed(() => this.data() === undefined);
  protected readonly loadFailed = computed(() => this.data() === null);

  protected readonly categoryOptions = computed(() => {
    const rows = this.data()?.items ?? [];
    const categories = [...new Set(rows.map((row) => row.category))];
    return categories.map((value) => ({
      value,
      label: CATEGORY_LABELS[value] ?? value,
    }));
  });

  protected readonly filtered = computed(() => {
    const rows = this.data()?.items ?? [];
    const term = this.query().trim().toLowerCase();
    const category = this.categoryFilter();
    const origin = this.originFilter();

    return rows.filter((row) => {
      if (category && row.category !== category) {
        return false;
      }
      if (origin === 'pedagogico' && !this.isPedagogical(row)) {
        return false;
      }
      if (origin === 'checkin' && this.isPedagogical(row)) {
        return false;
      }
      if (term) {
        const haystack = `${row.name} ${row.email} ${row.phone} ${row.origin}`.toLowerCase();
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
    this.filtered().length === 0
      ? 0
      : (Math.min(this.page(), this.totalPages()) - 1) * this.pageSize + 1,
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

  protected onSearch(event: Event): void {
    this.query.set((event.target as HTMLInputElement).value);
    this.page.set(1);
  }

  protected onCategoryChange(event: Event): void {
    this.categoryFilter.set((event.target as HTMLSelectElement).value);
    this.page.set(1);
  }

  protected onOriginChange(event: Event): void {
    this.originFilter.set((event.target as HTMLSelectElement).value);
    this.page.set(1);
  }

  protected clearFilters(): void {
    this.query.set('');
    this.categoryFilter.set('');
    this.originFilter.set('');
    this.page.set(1);
  }

  protected retry(): void {
    void this.load(this.selectedPeriod());
  }

  protected goToPage(page: number): void {
    this.page.set(Math.min(Math.max(1, page), this.totalPages()));
  }

  protected openContact(contact: ContactRecord): void {
    this.selected.set(contact);
  }

  protected closeContact(): void {
    this.selected.set(null);
  }

  protected categoryLabel(category: string): string {
    return CATEGORY_LABELS[category] ?? category;
  }

  protected sourceLabel(contact: ContactRecord): string {
    return this.isPedagogical(contact) ? 'Formulário pedagógico' : 'Check-in';
  }

  protected formatPhone(value: string): string {
    if (!value) {
      return '—';
    }
    return isValidBrazilianPhone(value) ? formatBrazilianPhone(value) : value;
  }

  protected formatDateTime(iso: string): string {
    return new Intl.DateTimeFormat('pt-BR', {
      dateStyle: 'short',
      timeStyle: 'short',
    }).format(new Date(iso));
  }

  protected barHeight(value: number, rows: { count: number }[]): number {
    const max = Math.max(...rows.map((row) => row.count), 0);
    return max > 0 ? Math.max(4, Math.round((value / max) * 100)) : 0;
  }

  protected monthlyAria(data: ContactsExplorer): string {
    if (data.monthly.length === 0) {
      return 'Sem cadastros no período.';
    }
    return data.monthly.map((entry) => `${entry.label}: ${entry.count}`).join('; ');
  }

  private isPedagogical(contact: ContactRecord): boolean {
    return contact.origin === 'Formulário Pedagógico' || contact.category === 'docente';
  }

  private async load(period: DashboardPeriod): Promise<void> {
    const requestId = ++this.requestId;
    this.data.set(undefined);
    try {
      const result = await this.dashboardService.getContactsExplorer(period);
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

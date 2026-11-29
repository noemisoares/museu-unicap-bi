import { Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService } from '../../../core/services/auth.service';
import { environment } from '../../../../environments/environment';

interface AdminNavItem {
  path: string;
  label: string;
  icon: string;
}

interface PublicShortcut {
  path: string;
  label: string;
  icon: string;
}

/**
 * Shared chrome of the management portal.
 *
 * Three areas in the sticky top bar: institutional identity, administrative
 * navigation (internal routes) and quick access to the public kiosk forms plus
 * the signed-in user. Area pages render inside `<router-outlet>`, so the header
 * stays mounted while only the central content changes.
 */
@Component({
  imports: [RouterLink, RouterLinkActive, RouterOutlet],
  selector: 'app-admin-shell',
  styleUrl: './admin-shell.scss',
  templateUrl: './admin-shell.html',
})
export class AdminShell {
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);

  protected readonly session = this.authService.session;
  protected readonly displayName = computed(() => this.session()?.name || 'Gestão');
  protected readonly demoModeActive = environment.useMockApi;

  protected readonly navItems: readonly AdminNavItem[] = [
    { path: '/admin/visao-geral', label: 'Visão Geral', icon: 'space_dashboard' },
    { path: '/admin/satisfacao', label: 'Satisfação', icon: 'mood' },
    { path: '/admin/pedagogico', label: 'Pedagógico', icon: 'school' },
    { path: '/admin/contatos', label: 'Contatos (LGPD)', icon: 'mark_email_read' },
    { path: '/admin/unidades', label: 'Unidades', icon: 'museum' },
  ];

  /** Public forms always open in a new tab so the portal keeps its state. */
  protected readonly publicLinks: readonly PublicShortcut[] = [
    { path: '/check-in', label: 'Check-in', icon: 'sensor_occupied' },
    { path: '/avaliacao', label: 'Avaliação de satisfação', icon: 'mood' },
    { path: '/pedagogico', label: 'Avaliação pedagógica', icon: 'assignment' },
  ];

  protected readonly logoutNotice = signal<string | null>(null);

  protected async logout(): Promise<void> {
    try {
      await this.authService.logout();
      await this.router.navigate(['/login']);
    } catch {
      this.logoutNotice.set('Não foi possível encerrar a sessão. Tente novamente.');
    }
  }
}

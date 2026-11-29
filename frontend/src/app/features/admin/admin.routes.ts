import { Routes } from '@angular/router';
import { adminGuard } from './admin.guard';

/**
 * Management portal: the shell mounts the sticky three-area header and keeps it
 * while only the central content changes between areas.
 */
export const ADMIN_ROUTES: Routes = [
  {
    path: '',
    canActivateChild: [adminGuard],
    loadComponent: () => import('./admin-shell/admin-shell').then((m) => m.AdminShell),
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'visao-geral' },
      // Kept for old bookmarks and for links created before the restructure.
      { path: 'dashboard', pathMatch: 'full', redirectTo: 'visao-geral' },
      {
        path: 'visao-geral',
        title: 'Visão Geral • Portal de Gestão UNICAP',
        loadComponent: () => import('./areas/overview/overview').then((m) => m.Overview),
      },
      {
        path: 'satisfacao',
        title: 'Satisfação • Portal de Gestão UNICAP',
        loadComponent: () =>
          import('./areas/satisfaction/satisfaction-admin').then(
            (m) => m.SatisfactionAdmin,
          ),
      },
      {
        path: 'pedagogico',
        title: 'Pedagógico • Portal de Gestão UNICAP',
        loadComponent: () =>
          import('./areas/pedagogical/pedagogical-admin').then(
            (m) => m.PedagogicalAdmin,
          ),
      },
      {
        path: 'contatos',
        title: 'Contatos (LGPD) • Portal de Gestão UNICAP',
        loadComponent: () =>
          import('./areas/contacts/contacts-admin').then((m) => m.ContactsAdmin),
      },
      {
        path: 'unidades',
        loadChildren: () =>
          import('../unidades/unidades.routes').then((m) => m.UNIDADES_ROUTES),
      },
    ],
  },
];

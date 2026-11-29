import { Component, inject, signal } from '@angular/core';
import { FormField, email, form, maxLength, required } from '@angular/forms/signals';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { environment } from '../../../environments/environment';

interface LoginFormData {
  identifier: string;
  password: string;
}

interface QuickLink {
  path: string;
  icon: string;
  label: string;
  hint: string;
}

/**
 * Management portal sign-in.
 *
 * Security notes:
 * - No credentials are pre-filled, stored or logged.
 * - Authentication is handled by Supabase Auth (email/password).
 * - The route guard is a UX measure only; real authorization is enforced
 *   by RLS policies in the database.
 */
@Component({
  imports: [FormField, RouterLink],
  selector: 'app-login',
  styleUrl: './login.scss',
  templateUrl: './login.html',
})
export class Login {
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);

  protected readonly demoModeActive = environment.useMockApi;

  protected readonly quickLinks: readonly QuickLink[] = [
    {
      path: '/check-in',
      icon: 'sensor_occupied',
      label: 'Check-in Entrada',
      hint: 'Totem de Recepção',
    },
    {
      path: '/avaliacao',
      icon: 'mood',
      label: 'Totem de Saída',
      hint: 'Avaliação de Satisfação',
    },
    {
      path: '/pedagogico',
      icon: 'assignment',
      label: 'Avaliação Pedagógica',
      hint: 'Relatório Docente',
    },
  ];

  protected readonly formModel = signal<LoginFormData>({
    identifier: '',
    password: '',
  });

  protected readonly loginForm = form(this.formModel, (s) => {
    required(s.identifier, { message: 'Informe seu e-mail institucional.' });
    email(s.identifier, {
      when: (ctx) => ctx.value().trim().length > 0,
      message: 'Digite um e-mail institucional válido.',
    });
    maxLength(s.identifier, 254, {
      message: 'O e-mail deve ter no máximo 254 caracteres.',
    });
    required(s.password, { message: 'Informe sua senha de acesso.' });
  });

  protected readonly attempted = signal(false);
  protected readonly submitting = signal(false);
  protected readonly loginError = signal<string | null>(null);
  protected readonly passwordVisible = signal(false);

  /** Trims accidental whitespace from the institutional e-mail. */
  protected onIdentifierBlur(): void {
    const identifier = this.formModel().identifier.trim();
    if (identifier !== this.formModel().identifier) {
      this.loginForm.identifier().value.set(identifier);
    }
  }

  protected togglePasswordVisibility(): void {
    this.passwordVisible.update((visible) => !visible);
  }

  protected fieldErrorMessage(
    field: () => {
      touched: () => boolean;
      invalid: () => boolean;
      errors: () => readonly { message?: string }[];
    },
  ): string | null {
    const state = field();
    if (!state.invalid()) {
      return null;
    }
    if (!state.touched() && !this.attempted()) {
      return null;
    }
    return state.errors()[0]?.message ?? 'Valor inválido.';
  }

  protected async onSubmit(event: Event): Promise<void> {
    event.preventDefault();
    this.attempted.set(true);
    this.loginError.set(null);
    if (this.loginForm().invalid() || this.submitting()) {
      return;
    }
    const { identifier, password } = this.formModel();
    this.submitting.set(true);
    try {
      await this.authService.login({ identifier, password });
      await this.router.navigate(['/admin/visao-geral']);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Ocorreu um erro inesperado.';
      this.loginError.set(message);
    } finally {
      this.submitting.set(false);
    }
  }
}

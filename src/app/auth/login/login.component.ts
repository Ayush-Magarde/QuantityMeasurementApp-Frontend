import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component } from '@angular/core';
import {
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { USE_MOCK_API } from '../../core/config/api-mode';
import { AuthService } from '../../core/services/auth.service';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterLink],
  templateUrl: './login.component.html',
  styleUrl: './login.component.css',
})
export class LoginComponent {
  /** When true, GitHub/Google use in-app mock OAuth (no backend). */
  readonly useMockApi = USE_MOCK_API;
  readonly googleAuthUrl: string;

  form = new FormGroup({
    email: new FormControl('', [Validators.required, Validators.email]),
    password: new FormControl('', [Validators.required, Validators.minLength(6)]),
  });

  showPassword = false;
  loading = false;
  errorMsg = '';

  constructor(
    private readonly authService: AuthService,
    private readonly router: Router,
    private readonly cdr: ChangeDetectorRef,
  ) {
    this.googleAuthUrl = this.authService.getGoogleAuthUrl();
  }

  get email() {
    return this.form.get('email')!;
  }
  get password() {
    return this.form.get('password')!;
  }

  togglePassword() {
    this.showPassword = !this.showPassword;
  }

  onSubmit() {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    this.loading = true;
    this.errorMsg = '';

    this.authService
      .login({
        email: this.email.value!,
        password: this.password.value!,
      })
      .subscribe({
        next: () => {
          this.loading = false;
          this.cdr.detectChanges();
          void this.router.navigate(['/quantity']);
        },
        error: (err: unknown) => {
          this.loading = false;
          this.errorMsg = this.extractErrorMessage(err, 'Invalid email or password');
          this.cdr.detectChanges();
        },
      });
  }

  mockSocialLogin(provider: 'github' | 'google'): void {
    void this.router.navigate(['/oauth2/callback'], {
      queryParams: { token: `mock-oauth-${provider}-${Date.now()}` },
    });
  }

  private extractErrorMessage(err: unknown, fallback: string): string {
    if (err && typeof err === 'object' && 'name' in err) {
      const errorName = (err as { name?: unknown }).name;
      if (errorName === 'TimeoutError') {
        return 'Login request timed out. Check that the Quantity backend is running on port 8081.';
      }
    }

    if (!err || typeof err !== 'object' || !('error' in err)) {
      return fallback;
    }

    const apiError = (err as { error?: unknown }).error;
    if (typeof apiError === 'string' && apiError.trim()) {
      return apiError;
    }

    if (apiError && typeof apiError === 'object' && 'message' in apiError) {
      const message = (apiError as { message?: unknown }).message;
      if (typeof message === 'string' && message.trim()) {
        return message;
      }
    }

    return fallback;
  }
}

import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component } from '@angular/core';
import {
  AbstractControl,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { USE_MOCK_API } from '../../core/config/api-mode';
import { AuthService } from '../../core/services/auth.service';

@Component({
  selector: 'app-register',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterLink],
  templateUrl: './register.component.html',
  styleUrl: './register.component.css',
})
export class RegisterComponent {
  /** When true, Google use in-app mock OAuth (no backend). */
  readonly useMockApi = USE_MOCK_API;
  readonly googleAuthUrl: string;

  private static phoneDigits(control: AbstractControl): ValidationErrors | null {
    const raw = String(control.value ?? '').trim();
    if (!raw) {
      return null;
    }
    const digits = raw.replace(/\D/g, '');
    if (digits.length < 10 || digits.length > 15) {
      return { phoneDigits: true };
    }
    return null;
  }

  form = new FormGroup({
    name: new FormControl('', [Validators.required, Validators.minLength(2)]),
    phone: new FormControl('', [Validators.required, RegisterComponent.phoneDigits]),
    email: new FormControl('', [Validators.required, Validators.email]),
    password: new FormControl('', [Validators.required, Validators.minLength(6)]),
  });

  showPassword = false;
  loading = false;
  errorMsg = '';
  successMsg = '';

  constructor(
    private readonly authService: AuthService,
    private readonly router: Router,
    private readonly cdr: ChangeDetectorRef,
  ) {
    this.googleAuthUrl = this.authService.getGoogleAuthUrl();
  }

  get name() {
    return this.form.get('name')!;
  }
  get phone() {
    return this.form.get('phone')!;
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

  mockSocialLogin(provider: 'google'): void {
    void this.router.navigate(['/oauth2/callback'], {
      queryParams: { token: `mock-oauth-${provider}-${Date.now()}` },
    });
  }

  onSubmit() {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    this.loading = true;
    this.errorMsg = '';
    this.successMsg = '';

    this.authService
      .register({
        name: this.name.value!,
        mobileNumber: this.normalizeMobileNumber(this.phone.value!),
        email: this.email.value!,
        password: this.password.value!,
      })
      .subscribe({
        next: () => {
          this.loading = false;
          this.successMsg = 'Account created! Redirecting to login...';
          this.cdr.detectChanges();
          setTimeout(() => void this.router.navigate(['/login']), 1500);
        },
        error: (err: unknown) => {
          this.loading = false;
          this.errorMsg = this.extractErrorMessage(err, 'Registration failed. Try again.');
          this.cdr.detectChanges();
        },
      });
  }

  private normalizeMobileNumber(raw: string): string {
    const trimmed = String(raw ?? '').trim();
    const digits = trimmed.replace(/\D/g, '');
    if (!digits) {
      return '';
    }
    return trimmed.startsWith('+') ? `+${digits}` : digits;
  }

  private extractErrorMessage(err: unknown, fallback: string): string {
    if (err && typeof err === 'object' && 'name' in err) {
      const errorName = (err as { name?: unknown }).name;
      if (errorName === 'TimeoutError') {
        return 'Registration request timed out. Check that the Quantity backend is running on port 8081.';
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

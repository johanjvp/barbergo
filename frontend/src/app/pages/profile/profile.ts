import { ChangeDetectorRef, Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';

import { Navbar } from '../../components/navbar/navbar';
import { Footer } from '../../components/footer/footer';
import { Icon } from '../../components/icon/icon';
import { AuthService } from '../../services/auth';
import { ToastService } from '../../services/toast';
import { UserMeResponse } from '../../models/auth';


@Component({
  selector: 'app-profile',
  imports: [FormsModule, Navbar, Footer, Icon],
  templateUrl: './profile.html',
  styleUrl: './profile.scss'
})
export class Profile implements OnInit {

  private readonly authService = inject(AuthService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);
  private readonly cdr = inject(ChangeDetectorRef);

  user: UserMeResponse | null = null;
  loading = true;
  loadError = '';

  // Datos de contacto
  firstName = '';
  lastName = '';
  email = '';
  phone = '';
  emailPassword = '';
  savingProfile = false;
  profileError = '';

  // Contraseña
  currentPassword = '';
  newPassword = '';
  confirmPassword = '';
  showPasswords = false;
  savingPassword = false;
  passwordError = '';


  ngOnInit(): void {
    if (!this.authService.isAuthenticated()) {
      this.goToLogin();
      return;
    }

    this.load();
  }


  load(): void {
    this.loading = true;
    this.loadError = '';

    this.authService.me().subscribe({
      next: user => {
        this.fill(user);
        this.loading = false;
        this.cdr.detectChanges();
      },
      error: error => {
        if (error.status === 401) {
          this.authService.logout();
          this.goToLogin();
          return;
        }

        this.loadError = 'No pudimos cargar tu perfil.';
        this.loading = false;
        this.cdr.detectChanges();
      }
    });
  }


  get initials(): string {
    return `${this.user?.first_name.charAt(0) ?? ''}${this.user?.last_name.charAt(0) ?? ''}`.toUpperCase();
  }


  get roleLabel(): string {
    const roles = this.user?.roles.map(r => r.name.toUpperCase()) ?? [];

    if (roles.includes('PLATFORM_ADMIN')) return 'Administrador general';
    if (roles.includes('BARBERSHOP_ADMIN')) return 'Administrador de barbería';
    if (roles.includes('BARBER')) return 'Barbero';

    return 'Cliente';
  }


  get emailChanged(): boolean {
    return this.email.trim().toLowerCase() !== (this.user?.email.toLowerCase() ?? '');
  }


  get hasProfileChanges(): boolean {
    if (!this.user) return false;

    return this.emailChanged
      || this.firstName.trim() !== this.user.first_name
      || this.lastName.trim() !== this.user.last_name
      || this.phone.trim() !== (this.user.phone ?? '');
  }


  /** 0 a 4: longitud, mayúsculas y minúsculas, números y símbolos. */
  get strength(): number {
    const p = this.newPassword;
    if (p.length < 8) return p ? 1 : 0;

    return 1
      + Number(/[a-z]/.test(p) && /[A-Z]/.test(p))
      + Number(/\d/.test(p))
      + Number(/[^A-Za-z0-9]/.test(p) || p.length >= 14);
  }


  get strengthLabel(): string {
    return ['', 'Débil', 'Aceptable', 'Buena', 'Fuerte'][this.strength];
  }


  resetProfile(): void {
    if (this.user) this.fill(this.user);
  }


  saveProfile(): void {
    this.profileError = '';

    if (this.firstName.trim().length < 2 || this.lastName.trim().length < 2) {
      this.profileError = 'Nombre y apellido deben tener mínimo 2 caracteres.';
      return;
    }

    if (!/^\S+@\S+\.\S+$/.test(this.email.trim())) {
      this.profileError = 'Escribe un correo válido.';
      return;
    }

    if (this.emailChanged && !this.emailPassword) {
      this.profileError = 'Escribe tu contraseña actual para cambiar el correo.';
      return;
    }

    this.savingProfile = true;

    this.authService.updateProfile({
      first_name: this.firstName.trim(),
      last_name: this.lastName.trim(),
      email: this.email.trim().toLowerCase(),
      phone: this.phone.trim() || null,
      current_password: this.emailChanged ? this.emailPassword : null
    }).subscribe({
      next: user => {
        this.fill(user);
        this.savingProfile = false;
        this.toast.success('Tus datos se guardaron.');
        this.cdr.detectChanges();
      },
      error: error => {
        this.savingProfile = false;
        this.profileError = this.message(error, 'No fue posible guardar tus datos.');
        this.cdr.detectChanges();
      }
    });
  }


  savePassword(): void {
    this.passwordError = '';

    if (!this.currentPassword) {
      this.passwordError = 'Escribe tu contraseña actual.';
      return;
    }

    if (this.newPassword.length < 8) {
      this.passwordError = 'La nueva contraseña debe tener mínimo 8 caracteres.';
      return;
    }

    if (this.newPassword !== this.confirmPassword) {
      this.passwordError = 'Las contraseñas no coinciden.';
      return;
    }

    this.savingPassword = true;

    this.authService.changePassword({
      current_password: this.currentPassword,
      new_password: this.newPassword
    }).subscribe({
      next: () => {
        this.currentPassword = this.newPassword = this.confirmPassword = '';
        this.savingPassword = false;
        this.toast.success('Contraseña actualizada.');
        this.cdr.detectChanges();
      },
      error: error => {
        this.savingPassword = false;
        this.passwordError = this.message(error, 'No fue posible cambiar la contraseña.');
        this.cdr.detectChanges();
      }
    });
  }


  private fill(user: UserMeResponse): void {
    this.user = user;
    this.firstName = user.first_name;
    this.lastName = user.last_name;
    this.email = user.email;
    this.phone = user.phone ?? '';
    this.emailPassword = '';
    this.profileError = '';
  }


  private message(error: any, fallback: string): string {
    // En errores de validación (422) "detail" es una lista, no un texto.
    const detail = error?.error?.detail;
    return typeof detail === 'string' ? detail : fallback;
  }


  private goToLogin(): void {
    this.router.navigate(['/login'], { queryParams: { returnUrl: '/perfil' } });
  }

}

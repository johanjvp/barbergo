import { HttpClient } from '@angular/common/http';
import { ChangeDetectorRef, Component, OnInit, inject } from '@angular/core';
import { FormsModule, NgForm } from '@angular/forms';
import { RouterLink } from '@angular/router';

import { Navbar } from '../../components/navbar/navbar';
import { Footer } from '../../components/footer/footer';
import { Icon } from '../../components/icon/icon';
import { AuthService } from '../../services/auth';
import { API_URL } from '../../core/api';


@Component({
  selector: 'app-contact',
  imports: [FormsModule, RouterLink, Navbar, Footer, Icon],
  templateUrl: './contact.html',
  styleUrl: './contact.scss'
})
export class Contact implements OnInit {

  private readonly http = inject(HttpClient);
  private readonly authService = inject(AuthService);
  private readonly cdr = inject(ChangeDetectorRef);

  readonly topics = [
    'Tengo una duda sobre mi reserva',
    'Quiero registrar mi barbería',
    'Problema con mi cuenta',
    'Sugerencia',
    'Otro'
  ];

  readonly faqs = [
    {
      q: '¿Cómo cancelo una reserva?',
      a: 'Entra a "Mis reservas", o usa el enlace del correo de confirmación si reservaste sin cuenta.'
    },
    {
      q: '¿Necesito cuenta para reservar?',
      a: 'No. Puedes reservar como invitado y confirmar con un código que llega a tu correo.'
    },
    {
      q: '¿Cómo cambio mis datos?',
      a: 'Con la sesión iniciada, haz clic en tu nombre en la barra superior.'
    }
  ];

  name = '';
  email = '';
  phone = '';
  subject = '';
  message = '';
  website = '';

  sending = false;
  sent = false;
  error = '';


  ngOnInit(): void {
    // Con sesión iniciada, se rellenan los datos conocidos.
    if (!this.authService.isAuthenticated()) return;

    this.authService.me().subscribe({
      next: user => {
        this.name ||= `${user.first_name} ${user.last_name}`;
        this.email ||= user.email;
        this.phone ||= user.phone ?? '';
        this.cdr.detectChanges();
      },
      error: () => {}
    });
  }


  send(form: NgForm): void {
    this.error = '';

    if (
      this.name.trim().length < 2
      || !/^\S+@\S+\.\S+$/.test(this.email.trim())
      || !this.subject
      || this.message.trim().length < 10
    ) {
      form.control.markAllAsTouched();
      this.error = 'Revisa los campos: nombre, correo, asunto y un mensaje de al menos 10 caracteres.';
      return;
    }

    this.sending = true;

    this.http.post<void>(`${API_URL}/contact`, {
      name: this.name.trim(),
      email: this.email.trim(),
      phone: this.phone.trim() || null,
      subject: this.subject,
      message: this.message.trim(),
      website: this.website
    }).subscribe({
      next: () => {
        this.sending = false;
        this.sent = true;
        this.cdr.detectChanges();
      },
      error: error => {
        const detail = error?.error?.detail;
        this.sending = false;
        this.error = typeof detail === 'string'
          ? detail
          : 'No pudimos enviar tu mensaje. Revisa los datos e inténtalo de nuevo.';
        this.cdr.detectChanges();
      }
    });
  }


  writeAnother(): void {
    this.subject = '';
    this.message = '';
    this.sent = false;
  }

}

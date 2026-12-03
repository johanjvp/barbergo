import { Component, OnInit, inject, input, output } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive } from '@angular/router';
import { filter } from 'rxjs';

import { AuthService } from '../../services/auth';
import { ToastService } from '../../services/toast';
import { Icon } from '../icon/icon';


interface MenuGroup {
  label: string;
  icon: string;
  path: string;
  /** Subsecciones; la primera no lleva parámetro. */
  items: { label: string; params: Record<string, string> }[];
}


@Component({
  selector: 'app-shop-sidebar',
  imports: [Icon, RouterLink, RouterLinkActive],
  templateUrl: './shop-sidebar.html',
  styleUrls: ['../admin-sidebar/admin-sidebar.scss', './shop-sidebar.scss']
})
export class ShopSidebar implements OnInit {

  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);

  readonly shopName = input('');
  readonly userName = input('');
  readonly navigated = output<void>();

  readonly groups: MenuGroup[] = [
    {
      label: 'Reservas', icon: 'calendar', path: '/admin/mi-barberia/reservas',
      items: [
        { label: 'Todas', params: {} },
        { label: 'Pendientes', params: { estado: 'PENDING' } },
        { label: 'Confirmadas', params: { estado: 'CONFIRMED' } },
        { label: 'Completadas', params: { estado: 'COMPLETED' } },
        { label: 'Canceladas', params: { estado: 'CANCELLED' } }
      ]
    },
    {
      label: 'Barberos', icon: 'scissors', path: '/admin/mi-barberia/barberos',
      items: [
        { label: 'Equipo', params: {} },
        { label: 'Agenda', params: { seccion: 'agenda' } },
        { label: 'Horarios', params: { seccion: 'horarios' } }
      ]
    },
    {
      label: 'Configuración', icon: 'settings', path: '/admin/configuracion',
      items: [
        { label: 'General', params: {} },
        { label: 'Reservas', params: { seccion: 'bookings' } },
        { label: 'Clientes', params: { seccion: 'customers' } },
        { label: 'Barberos', params: { seccion: 'barbers' } },
        { label: 'Notificaciones', params: { seccion: 'notifications' } },
        { label: 'Domicilio', params: { seccion: 'home' } },
        { label: 'Pagos', params: { seccion: 'payments' } }
      ]
    }
  ];

  readonly activeOptions = {
    paths: 'exact',
    queryParams: 'exact',
    matrixParams: 'ignored',
    fragment: 'ignored'
  } as const;

  /** Grupo desplegado (solo uno a la vez). */
  open: string | null = null;

  constructor() {
    this.router.events
      .pipe(filter(e => e instanceof NavigationEnd), takeUntilDestroyed())
      .subscribe(() => this.openCurrent());
  }

  ngOnInit(): void {
    this.openCurrent();
  }

  private openCurrent(): void {
    const path = this.router.url.split('?')[0];
    const group = this.groups.find(g => g.path === path);
    if (group) {
      this.open = group.path;
    }
  }

  isCurrent(group: MenuGroup): boolean {
    return this.router.url.split('?')[0] === group.path;
  }

  toggle(group: MenuGroup): void {
    this.open = this.open === group.path ? null : group.path;
  }

  logout(): void {
    this.auth.logout();
    this.toast.success('Sesión cerrada. ¡Hasta pronto!');
    this.router.navigateByUrl('/login');
  }
}

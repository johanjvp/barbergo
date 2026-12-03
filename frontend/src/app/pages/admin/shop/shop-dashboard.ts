import { CurrencyPipe, DatePipe } from '@angular/common';
import { ChangeDetectorRef, Component, OnInit, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { switchMap, throwError } from 'rxjs';

import { ShopAdminService, ShopDashboard as Data } from '../../../services/shop-admin';


@Component({
  selector: 'app-shop-dashboard',
  imports: [CurrencyPipe, DatePipe, RouterLink],
  templateUrl: './shop-dashboard.html',
  styleUrl: './shop.scss'
})
export class ShopDashboard implements OnInit {

  private readonly shopAdmin = inject(ShopAdminService);
  private readonly cdr = inject(ChangeDetectorRef);

  data: Data | null = null;
  error = '';
  private maxDay = 1;

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.error = '';

    this.shopAdmin.session().pipe(
      switchMap(session => session.shop
        ? this.shopAdmin.dashboard(session.shop.id)
        : throwError(() => ({ error: { detail: 'Tu cuenta no tiene una barbería asignada.' } })))
    ).subscribe({
      next: data => {
        this.data = data;
        this.maxDay = Math.max(1, ...data.next_days.map(day => day.total));
        this.cdr.detectChanges();
      },
      error: error => {
        this.error = error?.error?.detail ?? 'No fue posible cargar el dashboard.';
        this.cdr.detectChanges();
      }
    });
  }

  height(total: number): number {
    return Math.round((total / this.maxDay) * 110);
  }

  /** La fecha llega como AAAA-MM-DD; se fija a mediodía para no cambiar de día. */
  day(date: string): Date {
    return new Date(`${date}T12:00:00`);
  }
}

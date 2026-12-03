import { CurrencyPipe, DatePipe } from '@angular/common';
import { ChangeDetectorRef, Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';

import {
  BookingAction,
  ShopAdminService,
  ShopBarber,
  ShopBooking,
  ShopBookingList
} from '../../../services/shop-admin';


@Component({
  selector: 'app-shop-bookings',
  imports: [CurrencyPipe, DatePipe, FormsModule, RouterLink],
  templateUrl: './shop-bookings.html',
  styleUrl: './shop.scss'
})
export class ShopBookings implements OnInit {

  private readonly shopAdmin = inject(ShopAdminService);
  private readonly route = inject(ActivatedRoute);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly destroyRef = inject(DestroyRef);

  readonly pageSize = 15;
  readonly tabs = [
    { id: 'ALL', label: 'Todas' },
    { id: 'PENDING', label: 'Pendientes' },
    { id: 'CONFIRMED', label: 'Confirmadas' },
    { id: 'COMPLETED', label: 'Completadas' },
    { id: 'CANCELLED', label: 'Canceladas' }
  ];

  status = 'ALL';
  search = '';
  barberId: number | '' = '';
  dateFrom = '';
  dateTo = '';
  offset = 0;

  data: ShopBookingList | null = null;
  barbers: ShopBarber[] = [];
  loading = true;
  busyId: number | null = null;
  message = '';
  error = '';

  private shopId = 0;
  private request: Subscription | null = null;

  ngOnInit(): void {
    this.shopAdmin.session().subscribe({
      next: session => {
        if (!session.shop) {
          this.fail('Tu cuenta no tiene una barbería asignada.');
          return;
        }

        this.shopId = session.shop.id;

        this.shopAdmin.barbers(this.shopId).subscribe(response => {
          this.barbers = response.barbers;
          this.cdr.detectChanges();
        });

        this.route.queryParamMap
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe(params => {
            this.status = params.get('estado') ?? 'ALL';
            this.message = '';
            this.apply();
          });
      },
      error: () => this.fail('No fue posible validar tu sesión.')
    });
  }

  /** Vuelve a la primera página con los filtros actuales. */
  apply(): void {
    this.offset = 0;
    this.load();
  }

  load(): void {
    this.loading = true;
    this.error = '';
    this.request?.unsubscribe();

    this.request = this.shopAdmin.bookings(this.shopId, {
      status_group: this.status,
      search: this.search.trim(),
      barber_id: this.barberId,
      date_from: this.dateFrom,
      date_to: this.dateTo,
      limit: this.pageSize,
      offset: this.offset
    }).subscribe({
      next: data => {
        this.data = data;
        this.loading = false;
        this.cdr.detectChanges();
      },
      error: error => this.fail(error?.error?.detail ?? 'No fue posible cargar las reservas.')
    });
  }

  page(step: number): void {
    this.offset = Math.max(0, this.offset + step * this.pageSize);
    this.load();
  }

  get lastShown(): number {
    return this.offset + (this.data?.items.length ?? 0);
  }

  act(booking: ShopBooking, action: BookingAction): void {
    if (action === 'cancel' && !confirm(`¿Cancelar la reserva de ${booking.client_name}?`)) {
      return;
    }

    this.busyId = booking.id;
    this.message = '';

    this.shopAdmin.changeStatus(this.shopId, booking.id, action).subscribe({
      next: response => {
        this.busyId = null;
        this.message = response.message;
        this.load();
      },
      error: error => {
        this.busyId = null;
        this.fail(error?.error?.detail ?? 'No fue posible actualizar la reserva.');
      }
    });
  }

  private fail(message: string): void {
    this.error = message;
    this.loading = false;
    this.cdr.detectChanges();
  }
}

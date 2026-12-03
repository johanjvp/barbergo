import { DatePipe } from '@angular/common';
import { ChangeDetectorRef, Component, OnDestroy, OnInit, inject, input } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Subscription, forkJoin } from 'rxjs';

import { ShopAdminService, ShopBarber, WeeklyAgenda } from '../../../services/shop-admin';


interface AgendaEvent {
  start: string;
  end: string;
  kind: 'booking' | 'break' | 'block';
  title: string;
  detail: string;
  status?: { code: string; name: string };
}

interface AgendaDay {
  date: Date;
  isToday: boolean;
  shift: string;
  events: AgendaEvent[];
}


/** AAAA-MM-DD en hora local (toISOString cambiaría el día por la zona horaria). */
function isoDay(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}


@Component({
  selector: 'app-shop-agenda',
  imports: [DatePipe, FormsModule],
  templateUrl: './shop-agenda.html',
  styleUrl: './shop.scss'
})
export class ShopAgenda implements OnInit, OnDestroy {

  private readonly shopAdmin = inject(ShopAdminService);
  private readonly cdr = inject(ChangeDetectorRef);

  readonly shopId = input.required<number>();
  readonly barbers = input.required<ShopBarber[]>();

  readonly dayNames = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];

  barberId = 0;
  /** Cualquier día de la semana que se está viendo. */
  reference = new Date();
  days: AgendaDay[] = [];
  total = 0;
  truncated = false;
  loading = true;
  error = '';

  private request: Subscription | null = null;

  ngOnInit(): void {
    const first = this.barbers().find(barber => barber.is_active) ?? this.barbers()[0];
    this.barberId = first.id;
    this.load();
  }

  ngOnDestroy(): void {
    this.request?.unsubscribe();
  }

  move(weeks: number): void {
    const next = new Date(this.reference);
    next.setDate(next.getDate() + weeks * 7);
    this.reference = next;
    this.load();
  }

  today(): void {
    this.reference = new Date();
    this.load();
  }

  goTo(value: string): void {
    if (value) {
      this.reference = new Date(`${value}T12:00:00`);
      this.load();
    }
  }

  get referenceValue(): string {
    return isoDay(this.reference);
  }

  load(): void {
    const monday = new Date(this.reference);
    monday.setHours(12, 0, 0, 0);
    monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
    const sunday = new Date(monday);
    sunday.setDate(monday.getDate() + 6);

    this.loading = true;
    this.error = '';
    this.request?.unsubscribe();

    this.request = forkJoin({
      agenda: this.shopAdmin.weeklyAgenda(this.barberId, isoDay(monday)),
      bookings: this.shopAdmin.bookings(this.shopId(), {
        barber_id: this.barberId,
        date_from: isoDay(monday),
        date_to: isoDay(sunday),
        limit: 100,
        offset: 0
      })
    }).subscribe({
      next: ({ agenda, bookings }) => {
        this.truncated = bookings.total > bookings.items.length;
        this.build(agenda, bookings.items);
        this.loading = false;
        this.cdr.detectChanges();
      },
      error: error => {
        this.days = [];
        this.error = error?.error?.detail ?? 'No fue posible cargar la agenda.';
        this.loading = false;
        this.cdr.detectChanges();
      }
    });
  }

  private build(
    agenda: WeeklyAgenda,
    bookings: import('../../../services/shop-admin').ShopBooking[]
  ): void {

    // Las canceladas y rechazadas no ocupan la agenda.
    const active = bookings.filter(
      b => !b.status_code.startsWith('CANCELLED') && b.status_code !== 'REJECTED'
    );
    const todayIso = isoDay(new Date());

    this.total = active.length;

    this.days = agenda.days.map(day => {
      const at = (time: string) => `${day.date}T${time}`;

      const events: AgendaEvent[] = [
        ...active
          .filter(b => b.start_at.startsWith(day.date))
          .map(b => ({
            start: b.start_at,
            end: b.end_at,
            kind: 'booking' as const,
            title: b.client_name,
            detail: b.service_name,
            status: { code: b.status_code, name: b.status_name }
          })),
        ...(day.is_working ? day.breaks : []).map(b => ({
          start: at(b.start_time),
          end: at(b.end_time),
          kind: 'break' as const,
          title: b.name || 'Descanso',
          detail: 'Descanso'
        })),
        // Un bloqueo de varios días se recorta al día que se muestra.
        ...day.blocks.map(b => ({
          start: b.start_at < at('00:00:00') ? at('00:00:00') : b.start_at,
          end: b.end_at > at('23:59:00') ? at('23:59:00') : b.end_at,
          kind: 'block' as const,
          title: 'Bloqueado',
          detail: b.reason ?? ''
        }))
      ].sort((a, b) => a.start.localeCompare(b.start));

      return {
        date: new Date(`${day.date}T12:00:00`),
        isToday: day.date === todayIso,
        shift: !day.is_barbershop_open
          ? 'Barbería cerrada'
          : day.is_working && day.start_time && day.end_time
            ? `${day.start_time.slice(0, 5)} – ${day.end_time.slice(0, 5)}`
            : 'No trabaja',
        events
      };
    });
  }
}

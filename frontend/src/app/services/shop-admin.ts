import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, forkJoin, map, shareReplay, tap, throwError } from 'rxjs';

import { API_URL } from '../core/api';
import { UserMeResponse } from '../models/auth';
import { AuthService } from './auth';
import { AccessibleBarbershop, BarbershopSettingsService } from './barbershop-settings';


export interface ShopSession {
  user: UserMeResponse;
  /** true = administrador de la plataforma (ve todo). */
  isPlatform: boolean;
  /** Barbería del administrador (null para plataforma o sin asignación). */
  shop: AccessibleBarbershop | null;
}

export interface ShopBooking {
  id: number;
  start_at: string;
  end_at: string;
  service_price: number;
  customer_notes: string | null;
  client_name: string;
  client_phone: string | null;
  client_email: string | null;
  is_guest: boolean;
  barber_id: number;
  barber_name: string;
  service_name: string;
  status_code: string;
  status_name: string;
}

export interface ShopDashboard {
  barbershop: { id: number; name: string; city: string; neighborhood: string | null; is_active: boolean };
  today: number;
  month: number;
  pending: number;
  active_barbers: number;
  revenue_month: number;
  expected_month: number;
  status_groups: Record<string, number>;
  next_days: { date: string; total: number }[];
  upcoming: ShopBooking[];
  top_services: { name: string; total: number }[];
  top_barbers: { name: string; total: number }[];
}

export interface ShopBookingList {
  items: ShopBooking[];
  total: number;
  counts: Record<string, number>;
}

export interface ShopSchedule {
  day_of_week: number;
  start_time: string | null;
  end_time: string | null;
  is_working: boolean;
}

export interface ShopBarber {
  id: number;
  first_name: string;
  last_name: string;
  email: string;
  phone: string | null;
  bio: string | null;
  years_experience: number | null;
  accepts_home_service: boolean;
  is_active: boolean;
  month_bookings: number;
  service_ids: number[];
  schedules: ShopSchedule[];
}

export interface ShopBarbers {
  barbers: ShopBarber[];
  services: { id: number; name: string }[];
}

export interface WeeklyAgenda {
  week_start: string;
  week_end: string;
  days: {
    date: string;
    is_barbershop_open: boolean;
    is_working: boolean;
    start_time: string | null;
    end_time: string | null;
    breaks: { id: number; name: string; start_time: string; end_time: string }[];
    blocks: { id: number; start_at: string; end_at: string; reason: string | null }[];
  }[];
}

export type BookingAction = 'confirm' | 'complete' | 'cancel';


@Injectable({ providedIn: 'root' })
export class ShopAdminService {

  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly settings = inject(BarbershopSettingsService);

  private session$: Observable<ShopSession> | null = null;
  private sessionToken: string | null = null;


  /** Usuario, rol y barbería propia. Se vuelve a pedir si cambia la sesión. */
  session(): Observable<ShopSession> {

    const token = this.auth.getToken();

    if (!token) {
      return throwError(() => new Error('Sin sesión'));
    }

    if (!this.session$ || token !== this.sessionToken) {

      this.sessionToken = token;

      this.session$ = forkJoin({
        user: this.auth.me(),
        shops: this.settings.getAccessibleBarbershops()
      }).pipe(
        map(({ user, shops }) => {
          const isPlatform = user.roles.some(role => role.name === 'PLATFORM_ADMIN');
          return {
            user,
            isPlatform,
            shop: isPlatform ? null : shops.items[0] ?? null
          };
        }),
        tap({ error: () => this.session$ = null }),
        shareReplay(1)
      );

    }

    return this.session$;
  }


  private url(shopId: number): string {
    return `${API_URL}/shop-admin/${shopId}`;
  }


  dashboard(shopId: number): Observable<ShopDashboard> {
    return this.http.get<ShopDashboard>(`${this.url(shopId)}/dashboard`);
  }


  bookings(
    shopId: number,
    filters: Record<string, string | number>
  ): Observable<ShopBookingList> {

    let params = new HttpParams();

    for (const [key, value] of Object.entries(filters)) {
      if (value !== '') {
        params = params.set(key, value);
      }
    }

    return this.http.get<ShopBookingList>(`${this.url(shopId)}/bookings`, { params });
  }


  changeStatus(shopId: number, bookingId: number, action: BookingAction) {
    return this.http.patch<{ message: string }>(
      `${this.url(shopId)}/bookings/${bookingId}/${action}`, {}
    );
  }


  barbers(shopId: number): Observable<ShopBarbers> {
    return this.http.get<ShopBarbers>(`${this.url(shopId)}/barbers`);
  }


  weeklyAgenda(barberId: number, weekStart: string): Observable<WeeklyAgenda> {
    return this.http.get<WeeklyAgenda>(
      `${API_URL}/barbers/${barberId}/weekly-agenda`,
      { params: { week_start: weekStart } }
    );
  }


  updateBarber(barberId: number, data: Partial<ShopBarber>) {
    return this.http.patch(`${API_URL}/barbers/${barberId}`, data);
  }


  saveSchedule(barberId: number, schedule: ShopSchedule) {
    return this.http.put(
      `${API_URL}/barbers/${barberId}/schedules/${schedule.day_of_week}`,
      {
        start_time: schedule.is_working ? schedule.start_time : null,
        end_time: schedule.is_working ? schedule.end_time : null,
        is_working: schedule.is_working
      }
    );
  }
}

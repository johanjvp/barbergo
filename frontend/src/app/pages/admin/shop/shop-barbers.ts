import { ChangeDetectorRef, Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';

import {
  ShopAdminService,
  ShopBarber,
  ShopSchedule
} from '../../../services/shop-admin';
import { ShopAgenda } from './shop-agenda';


interface BarberDraft {
  bio: string;
  years_experience: number | null;
  accepts_home_service: boolean;
  service_ids: number[];
}


@Component({
  selector: 'app-shop-barbers',
  imports: [FormsModule, RouterLink, ShopAgenda],
  templateUrl: './shop-barbers.html',
  styleUrl: './shop.scss'
})
export class ShopBarbers implements OnInit {

  private readonly shopAdmin = inject(ShopAdminService);
  private readonly route = inject(ActivatedRoute);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly destroyRef = inject(DestroyRef);

  readonly days = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];

  section: 'equipo' | 'agenda' | 'horarios' = 'equipo';
  barbers: ShopBarber[] = [];
  services: { id: number; name: string }[] = [];

  editingId: number | null = null;
  draft: BarberDraft = this.emptyDraft();

  scheduleBarberId: number | null = null;
  week: ShopSchedule[] = [];

  loading = true;
  saving = false;
  message = '';
  error = '';

  shopId = 0;

  ngOnInit(): void {
    this.route.queryParamMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(params => {
        const section = params.get('seccion');
        this.section = section === 'agenda' || section === 'horarios' ? section : 'equipo';
        this.message = '';
        this.error = '';
        this.cdr.detectChanges();
      });

    this.shopAdmin.session().subscribe({
      next: session => {
        if (!session.shop) {
          this.fail('Tu cuenta no tiene una barbería asignada.');
          return;
        }
        this.shopId = session.shop.id;
        this.load();
      },
      error: () => this.fail('No fue posible validar tu sesión.')
    });
  }

  load(): void {
    this.shopAdmin.barbers(this.shopId).subscribe({
      next: response => {
        this.barbers = response.barbers;
        this.services = response.services;
        this.loading = false;
        this.selectSchedule(this.scheduleBarberId ?? this.barbers[0]?.id ?? null);
        this.cdr.detectChanges();
      },
      error: error => this.fail(error?.error?.detail ?? 'No fue posible cargar los barberos.')
    });
  }

  // ---------------- equipo ----------------

  edit(barber: ShopBarber): void {
    this.message = '';
    this.error = '';

    if (this.editingId === barber.id) {
      this.editingId = null;
      return;
    }

    this.editingId = barber.id;
    this.draft = {
      bio: barber.bio ?? '',
      years_experience: barber.years_experience,
      accepts_home_service: barber.accepts_home_service,
      service_ids: [...barber.service_ids]
    };
  }

  toggleService(id: number, checked: boolean): void {
    this.draft.service_ids = checked
      ? [...this.draft.service_ids, id]
      : this.draft.service_ids.filter(item => item !== id);
  }

  save(barber: ShopBarber): void {
    // Los servicios inactivos no se muestran ni se pueden reenviar.
    const available = new Set(this.services.map(service => service.id));

    this.update(barber.id, {
      ...this.draft,
      service_ids: this.draft.service_ids.filter(id => available.has(id))
    }, 'Barbero actualizado.');
  }

  setActive(barber: ShopBarber): void {
    const name = `${barber.first_name} ${barber.last_name}`;

    if (barber.is_active && !confirm(`¿Desactivar a ${name}? No podrá recibir nuevas reservas.`)) {
      return;
    }

    this.update(
      barber.id,
      { is_active: !barber.is_active },
      barber.is_active ? 'Barbero desactivado.' : 'Barbero activado.'
    );
  }

  private update(barberId: number, data: Partial<ShopBarber>, message: string): void {
    this.begin();

    this.shopAdmin.updateBarber(barberId, data).subscribe({
      next: () => {
        this.saving = false;
        this.editingId = null;
        this.message = message;
        this.load();
      },
      error: error => this.failSave(error)
    });
  }

  // ---------------- horarios ----------------

  selectSchedule(barberId: number | null): void {
    this.scheduleBarberId = barberId;
    const barber = this.barbers.find(item => item.id === barberId);

    this.week = this.days.map((_, index) => {
      const saved = barber?.schedules.find(item => item.day_of_week === index + 1);
      return {
        day_of_week: index + 1,
        is_working: saved?.is_working ?? false,
        start_time: saved?.start_time?.slice(0, 5) ?? '09:00',
        end_time: saved?.end_time?.slice(0, 5) ?? '18:00'
      };
    });
  }

  saveDay(day: ShopSchedule): void {
    if (this.scheduleBarberId === null) {
      return;
    }

    if (day.is_working && !(day.start_time && day.end_time && day.start_time < day.end_time)) {
      this.message = '';
      this.error = 'La hora de salida debe ser posterior a la de entrada.';
      return;
    }

    this.begin();

    this.shopAdmin.saveSchedule(this.scheduleBarberId, day).subscribe({
      next: () => {
        this.saving = false;
        this.message = `Horario del ${this.days[day.day_of_week - 1].toLowerCase()} guardado.`;

        // Solo se actualiza ese día, para no perder cambios sin guardar en otros.
        const barber = this.barbers.find(item => item.id === this.scheduleBarberId)!;
        barber.schedules = [
          ...barber.schedules.filter(item => item.day_of_week !== day.day_of_week),
          { ...day }
        ];
        this.cdr.detectChanges();
      },
      error: error => this.failSave(error)
    });
  }

  private emptyDraft(): BarberDraft {
    return { bio: '', years_experience: null, accepts_home_service: false, service_ids: [] };
  }

  private begin(): void {
    this.saving = true;
    this.message = '';
    this.error = '';
  }

  private failSave(error: { error?: { detail?: unknown } }): void {
    const detail = error?.error?.detail;
    this.saving = false;
    this.fail(typeof detail === 'string' ? detail : 'No fue posible guardar los cambios.');
  }

  private fail(message: string): void {
    this.error = message;
    this.loading = false;
    this.cdr.detectChanges();
  }
}

/**
 * Asistente de BarberGo: responde con reglas y datos de la propia API.
 * No usa servicios externos de IA ni guarda las conversaciones.
 */

import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, forkJoin, map, of, shareReplay, switchMap, tap } from 'rxjs';

import { API_URL } from '../../core/api';
import { AuthService } from '../../services/auth';


export interface ChatAction {
  label: string;
  /** Comando que se envía al asistente. */
  send?: string;
  /** Página a la que navega. */
  link?: string;
}

export interface ChatReply {
  text: string;
  lines?: string[];
  actions?: ChatAction[];
}

interface Shop {
  id: number;
  name: string;
  address: string;
  neighborhood: string | null;
  phone: string | null;
  offers_home_service: boolean;
  offers_vip: boolean;
  starting_price: string | number | null;
}

interface Service {
  id: number;
  name: string;
  price: string | number;
  duration_minutes: number;
  is_active: boolean;
}

interface Schedule {
  day_of_week: number;
  open_time: string | null;
  close_time: string | null;
  is_open: boolean;
}

type Topic = 'info' | 'servicios' | 'horarios' | 'pagos' | 'barberos' | 'domicilio';


const DAYS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];

const STATUS: Record<string, string> = {
  PENDING: 'Pendiente',
  CONFIRMED: 'Confirmada',
  IN_PROGRESS: 'En curso',
  COMPLETED: 'Completada',
  REJECTED: 'Rechazada',
  CANCELLED_BY_CUSTOMER: 'Cancelada',
  CANCELLED_BY_BARBER: 'Cancelada por el barbero',
  CANCELLED_BY_ADMIN: 'Cancelada por la barbería',
  NO_SHOW: 'No asististe'
};

const METHODS: Record<string, string> = {
  CASH: 'Efectivo',
  BANK_TRANSFER: 'Transferencia bancaria',
  DEPOSIT: 'Consignación',
  NEQUI: 'Nequi',
  DAVIPLATA: 'Daviplata'
};

// Palabras que no distinguen una barbería de otra.
const COMMON = new Set(['barberia', 'barber', 'barbers', 'club', 'lab', 'house', 'cut', 'el', 'la', 'de', 'del']);

const SERVICE_WORDS = ['corte', 'barba', 'fade', 'degradado', 'afeitado', 'ceja', 'tinte', 'color', 'mascarilla', 'facial', 'diseno', 'nino', 'cabello', 'peinado'];

export const MENU: ChatAction[] = [
  { label: 'Mis reservas', send: 'mis reservas' },
  { label: 'Barberías', send: 'barberias' },
  { label: 'Precios', send: 'precios' },
  { label: 'Abiertas hoy', send: 'abiertas hoy' },
  { label: 'A domicilio', send: 'domicilio' },
  { label: 'Tu corte ideal', link: '/tu-corte' },
  { label: 'Ayuda', send: 'ayuda' }
];


const normalize = (value: string) =>
  value.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();

const money = (value: string | number) =>
  new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 })
    .format(Number(value));

const hour = (time: string) => {
  const [h, m] = time.split(':').map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'a. m.' : 'p. m.'}`;
};

const when = (iso: string) =>
  new Intl.DateTimeFormat('es-CO', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
    .format(new Date(iso));

const reply = (text: string, extra: Omit<ChatReply, 'text'> = {}): ChatReply => ({ text, ...extra });


@Injectable({ providedIn: 'root' })
export class ChatAssistant {

  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);

  private shopList$: Observable<Shop[]> | null = null;


  welcome(): ChatReply {
    return reply(
      '¡Hola! Soy el asistente de BarberGo. Puedo consultar tus reservas y contarte sobre las barberías, sus precios y horarios. ¿Qué necesitas?',
      { actions: MENU }
    );
  }


  answer(input: string): Observable<ChatReply> {

    // Enlace o código de una reserva hecha sin cuenta.
    const code = input.match(/reserva\/([\w-]{16,})/)?.[1]
      ?? input.trim().match(/^(?=.*[\d_-])[\w-]{24,}$/)?.[0];

    if (code) {
      return this.guestBooking(code);
    }

    return this.shops().pipe(
      switchMap(shops => this.route(input, shops)),
      catchError(() => of(reply(
        'No pude consultar la información en este momento. Inténtalo de nuevo en un rato.',
        { actions: MENU }
      )))
    );
  }


  private route(input: string, shops: Shop[]): Observable<ChatReply> {

    // Comandos de los botones: "tienda:6:horarios".
    const command = input.match(/^tienda:(\d+):(\w+)$/);

    if (command) {
      const shop = shops.find(item => item.id === Number(command[1]));
      return shop ? this.shopTopic(shop, command[2] as Topic) : of(this.fallback());
    }

    const text = normalize(input);
    const words = new Set(text.split(/[^a-z0-9]+/));
    const has = (pattern: RegExp) => pattern.test(text);

    const named = shops.find(shop => {
      const keys = normalize(shop.name).split(/\s+/).filter(word => !COMMON.has(word));
      return keys.length > 0 && keys.every(word => words.has(word));
    });

    if (named) {
      const topic: Topic =
        has(/horario|abre|abiert|cierra|hora/) ? 'horarios'
          : has(/precio|servicio|cuest|vale|corte|barba/) ? 'servicios'
            : has(/pago|pagar|nequi|daviplata|efectivo|transfer/) ? 'pagos'
              : has(/barbero|equipo/) ? 'barberos'
                : has(/domicilio/) ? 'domicilio'
                  : 'info';
      return this.shopTopic(named, topic);
    }

    if (has(/^(hola|buen[oa]s|hey|saludos)/)) return of(this.welcome());
    if (has(/gracias|genial|perfecto/)) return of(reply('¡Con gusto! ¿Te ayudo con algo más?', { actions: MENU }));

    if (has(/cancel|reprogram|cambiar (mi |la )?(cita|reserva|hora)/)) {
      return of(reply(
        'Puedes cancelar desde "Mis reservas", respetando las horas de anticipación que pide cada barbería. Si reservaste sin cuenta, usa el enlace que te llegó al correo. Para cambiar el horario, cancela y reserva de nuevo.',
        { actions: [{ label: 'Ir a mis reservas', link: '/mis-reservas' }, { label: 'Consultar mis reservas', send: 'mis reservas' }] }
      ));
    }

    if (has(/como (puedo )?reserv|agendar|sacar (una )?cita|quiero (reservar|una cita)|hacer (una )?reserva/)) {
      return of(reply('Reservar toma pocos pasos:', {
        lines: ['1. Elige una barbería.', '2. Escoge el servicio y el barbero.', '3. Selecciona día y hora.', '4. Confirma. No es obligatorio crear una cuenta.'],
        actions: [{ label: 'Ver barberías', link: '/barberias' }]
      }));
    }

    if (has(/mi(s)? (reserva|cita)|consultar (una |mi )?(reserva|cita)|^reservas?$|^citas?$/)) return this.myBookings(shops);
    if (has(/domicilio|a mi casa/)) return of(this.homeService(shops));
    if (has(/abiert|abren|horario|atienden/)) return this.openToday(shops);

    if (has(/pago|pagar|nequi|daviplata|efectivo|tarjeta|transfer/)) {
      return of(reply(
        'El pago se hace directamente con la barbería y cada una define sus métodos (efectivo, transferencia, Nequi, Daviplata…). Elige una para ver los suyos.',
        { actions: shops.map(shop => ({ label: shop.name, send: `tienda:${shop.id}:pagos` })) }
      ));
    }

    if (has(/que corte|corte (me|para mi)|me (queda|favorece)|recomi\w* (un )?corte|mi rostro|mi cara|foto/)) {
      return of(reply('Sube una foto de frente y te sugiero cortes según la forma de tu rostro. La foto no sale de tu dispositivo.', {
        actions: [{ label: 'Probar Tu corte ideal', link: '/tu-corte' }]
      }));
    }

    const service = SERVICE_WORDS.find(word => text.includes(word));
    if (service) return this.findService(service, shops);

    if (has(/precio|barat|econom|cuanto|cuest|vale/)) return of(this.cheapest(shops));

    if (has(/contrasena|clave|perfil|mis datos|correo|celular/)) {
      return of(reply('Puedes cambiar tu nombre, correo, celular y contraseña en tu perfil (necesitas iniciar sesión).', {
        actions: [{ label: 'Ir a mi perfil', link: '/perfil' }]
      }));
    }

    if (has(/cuenta|registr|iniciar sesion|login|ingresar/)) {
      return of(reply('La cuenta es opcional para reservar, y te sirve para ver tu historial en un solo lugar.', {
        actions: [{ label: 'Crear cuenta', link: '/registro' }, { label: 'Iniciar sesión', link: '/login' }]
      }));
    }

    if (has(/contact|soporte|queja|persona|humano|registrar mi barberia/)) {
      return of(reply('Escríbenos con el formulario de contacto y te respondemos a tu correo.', {
        actions: [{ label: 'Ir a contacto', link: '/contacto' }]
      }));
    }

    if (has(/barberia|cerca|recomi|donde|lista|local/)) return of(this.list(shops, 'Estas son las barberías disponibles:'));

    const zone = shops.filter(shop => {
      const name = normalize(shop.neighborhood ?? '');
      return name !== '' && (text.includes(name) || (text.length >= 4 && name.includes(text)));
    });
    if (zone.length) return of(this.list(zone, 'Encontré estas barberías en esa zona:'));

    if (has(/ayuda|menu|opciones|que (puedes|haces)/)) {
      return of(reply('Puedes preguntarme cosas como:', {
        lines: ['"¿Dónde hay un corte barato?"', '"Horarios de Puerta de Oro"', '"Mis reservas"', '"¿Cómo cancelo?"', 'O pega el enlace de tu reserva para ver su estado.'],
        actions: MENU
      }));
    }

    return of(this.fallback());
  }


  private fallback(): ChatReply {
    return reply('No entendí del todo. Prueba con el nombre de una barbería o elige una opción:', {
      actions: [...MENU, { label: 'Contactar al equipo', link: '/contacto' }]
    });
  }


  // =====================================================
  // RESERVAS
  // =====================================================

  private myBookings(shops: Shop[]): Observable<ChatReply> {

    const guestHelp = 'Si reservaste sin cuenta, pega aquí el enlace que te llegó al correo.';

    if (!this.auth.isAuthenticated()) {
      return of(reply(`Para ver tus reservas inicia sesión. ${guestHelp}`, {
        actions: [{ label: 'Iniciar sesión', link: '/login' }]
      }));
    }

    return this.http.get<{ barbershop_id: number; start_at: string; status_code: string; service_price: string }[]>(
      `${API_URL}/bookings/me`
    ).pipe(
      map(bookings => {
        const upcoming = bookings
          .filter(b => ['PENDING', 'CONFIRMED', 'IN_PROGRESS'].includes(b.status_code) && new Date(b.start_at) >= new Date())
          .sort((a, b) => a.start_at.localeCompare(b.start_at));

        const link = { label: 'Ver todas', link: '/mis-reservas' };

        if (!upcoming.length) {
          return reply(`No tienes reservas próximas${bookings.length ? ` (${bookings.length} en tu historial)` : ''}. ${guestHelp}`, {
            actions: [link, { label: 'Buscar barberías', link: '/barberias' }]
          });
        }

        return reply(`Tienes ${upcoming.length} reserva(s) próxima(s):`, {
          lines: upcoming.slice(0, 5).map(b => {
            const shop = shops.find(item => item.id === b.barbershop_id)?.name ?? 'Barbería';
            return `${when(b.start_at)} · ${shop} · ${money(b.service_price)} · ${STATUS[b.status_code]}`;
          }),
          actions: [link]
        });
      }),
      catchError(error => of(error.status === 401
        ? reply('Tu sesión expiró. Inicia sesión otra vez para ver tus reservas.', { actions: [{ label: 'Iniciar sesión', link: '/login' }] })
        : reply('No pude consultar tus reservas ahora mismo.', { actions: MENU })))
    );
  }


  private guestBooking(code: string): Observable<ChatReply> {
    return this.http.get<{
      status_code: string; start_at: string; barbershop_name: string; barbershop_address: string | null;
      service_name: string; barber_name: string; service_price: string; home_fee: string;
    }>(`${API_URL}/guest/bookings/${code}`).pipe(
      map(b => reply('Encontré tu reserva:', {
        lines: [
          `Estado: ${STATUS[b.status_code] ?? b.status_code}`,
          `Cuándo: ${when(b.start_at)}`,
          `Barbería: ${b.barbershop_name}${b.barbershop_address ? ` (${b.barbershop_address})` : ''}`,
          `Servicio: ${b.service_name} con ${b.barber_name}`,
          `Total: ${money(Number(b.service_price) + Number(b.home_fee))}`
        ],
        actions: [{ label: 'Ver o cancelar', link: `/reserva/${code}` }]
      })),
      catchError(error => of(reply(error.status === 429
        ? 'Hiciste muchas consultas seguidas. Espera unos minutos.'
        : 'No encontré una reserva con ese enlace. Revisa que esté completo.', { actions: MENU })))
    );
  }


  // =====================================================
  // BARBERÍAS
  // =====================================================

  private shops(): Observable<Shop[]> {
    this.shopList$ ??= this.http
      .get<{ items: Shop[] }>(`${API_URL}/barbershops/discover`, { params: { limit: 50 } })
      .pipe(
        map(response => response.items),
        tap({ error: () => this.shopList$ = null }),
        shareReplay(1)
      );
    return this.shopList$;
  }

  private services(shopId: number): Observable<Service[]> {
    return this.http
      .get<Service[]>(`${API_URL}/barbershops/${shopId}/services`)
      .pipe(map(items => items.filter(item => item.is_active)));
  }

  private shopButton(shop: Shop): ChatAction {
    return { label: shop.name, send: `tienda:${shop.id}:info` };
  }

  private list(shops: Shop[], title: string): ChatReply {
    return reply(title, {
      lines: shops.map(shop =>
        `${shop.name}${shop.neighborhood ? ` · ${shop.neighborhood}` : ''}`),
      actions: [...shops.map(shop => this.shopButton(shop)), { label: 'Ver en el mapa', link: '/barberias' }]
    });
  }

  private cheapest(shops: Shop[]): ChatReply {
    const sorted = shops
      .filter(shop => shop.starting_price !== null)
      .sort((a, b) => Number(a.starting_price) - Number(b.starting_price))
      .slice(0, 5);

    return reply('Las barberías con precios desde más bajos:', {
      lines: sorted.map(shop => `${shop.name}: desde ${money(shop.starting_price!)}`),
      actions: sorted.map(shop => ({ label: shop.name, send: `tienda:${shop.id}:servicios` }))
    });
  }

  private homeService(shops: Shop[]): ChatReply {
    const available = shops.filter(shop => shop.offers_home_service);

    if (!available.length) {
      return reply('Por ahora ninguna barbería tiene activo el servicio a domicilio.', { actions: MENU });
    }

    return reply('Estas barberías atienden a domicilio. La cobertura y el recargo dependen de tu dirección:', {
      actions: available.map(shop => ({ label: shop.name, send: `tienda:${shop.id}:domicilio` }))
    });
  }

  private findService(word: string, shops: Shop[]): Observable<ChatReply> {
    return forkJoin(shops.map(shop =>
      this.services(shop.id).pipe(
        catchError(() => of([] as Service[])),
        map(items => items
          .filter(item => normalize(item.name).includes(word))
          .map(item => ({ shop, item })))
      )
    )).pipe(
      map(groups => {
        // La opción más económica de cada barbería.
        const best = groups
          .filter(group => group.length)
          .map(group => group.sort((a, b) => Number(a.item.price) - Number(b.item.price))[0])
          .sort((a, b) => Number(a.item.price) - Number(b.item.price))
          .slice(0, 5);

        if (!best.length) {
          return reply('No encontré ese servicio. Puedes ver la lista completa en cada barbería.', {
            actions: shops.map(shop => ({ label: shop.name, send: `tienda:${shop.id}:servicios` }))
          });
        }

        return reply('Las opciones más económicas que encontré:', {
          lines: best.map(({ shop, item }) => `${item.name} · ${money(item.price)} · ${shop.name}`),
          actions: best.map(({ shop }) => ({ label: `Reservar en ${shop.name}`, link: `/barberias/${shop.id}` }))
        });
      })
    );
  }

  private openToday(shops: Shop[]): Observable<ChatReply> {
    const now = new Date();
    const today = ((now.getDay() + 6) % 7) + 1;
    const clock = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:00`;

    return forkJoin(shops.map(shop =>
      this.http.get<Schedule[]>(`${API_URL}/barbershops/${shop.id}/schedules`).pipe(
        catchError(() => of([] as Schedule[])),
        map(items => ({ shop, day: items.find(item => item.day_of_week === today) }))
      )
    )).pipe(
      map(results => {
        const open = results.filter(r => r.day?.is_open && r.day.close_time && r.day.close_time > clock);

        if (!open.length) {
          return reply('Ya no hay barberías abiertas por hoy. Puedes reservar para otro día.', {
            actions: [{ label: 'Ver barberías', link: '/barberias' }]
          });
        }

        return reply(`Abiertas hoy (${DAYS[today - 1].toLowerCase()}):`, {
          lines: open.map(r => `${r.shop.name}: ${hour(r.day!.open_time!)} a ${hour(r.day!.close_time!)}`),
          actions: open.map(r => this.shopButton(r.shop))
        });
      })
    );
  }

  private shopTopic(shop: Shop, topic: Topic): Observable<ChatReply> {

    const actions: ChatAction[] = [
      ...([
        ['servicios', 'Servicios y precios'], ['horarios', 'Horarios'], ['barberos', 'Barberos'],
        ['pagos', 'Pagos'], ['info', 'Datos']
      ] as const)
        .filter(([id]) => id !== topic)
        .map(([id, label]) => ({ label, send: `tienda:${shop.id}:${id}` })),
      { label: 'Reservar aquí', link: `/barberias/${shop.id}` }
    ];

    const answer = (text: string, lines?: string[]) => reply(text, { lines, actions });

    switch (topic) {

      case 'servicios':
        return this.services(shop.id).pipe(map(items => items.length
          ? answer(`Servicios de ${shop.name}:`, [...items]
            .sort((a, b) => Number(a.price) - Number(b.price))
            .map(item => `${item.name}: ${money(item.price)} · ${item.duration_minutes} min`))
          : answer(`${shop.name} aún no tiene servicios publicados.`)));

      case 'horarios':
        return this.http.get<Schedule[]>(`${API_URL}/barbershops/${shop.id}/schedules`).pipe(map(items => items.length
          ? answer(`Horario de ${shop.name}:`, [...items]
            .sort((a, b) => a.day_of_week - b.day_of_week)
            .map(item => `${DAYS[item.day_of_week - 1]}: ${item.is_open && item.open_time && item.close_time
              ? `${hour(item.open_time)} a ${hour(item.close_time)}`
              : 'Cerrado'}`))
          : answer(`${shop.name} aún no ha publicado su horario.`)));

      case 'barberos':
        return this.http.get<{ first_name: string; last_name: string; years_experience: number | null; is_active: boolean }[]>(
          `${API_URL}/barbershops/${shop.id}/barbers`
        ).pipe(map(items => {
          const team = items.filter(item => item.is_active);
          return team.length
            ? answer(`El equipo de ${shop.name}:`, team.map(item =>
              `${item.first_name} ${item.last_name}${item.years_experience ? ` · ${item.years_experience} años de experiencia` : ''}`))
            : answer(`${shop.name} no tiene barberos disponibles por ahora.`);
        }));

      case 'pagos':
        return this.http.get<{ method: string }[]>(`${API_URL}/barbershops/${shop.id}/payment-methods`).pipe(map(items => items.length
          ? answer(`${shop.name} recibe:`, items.map(item => METHODS[item.method] ?? item.method))
          : answer(`${shop.name} no ha publicado sus métodos de pago. Consulta directamente con ellos.`)));

      default:
        return this.http.get<{
          offers_home_service: boolean; home_service_fee: number; home_service_zones: string | null;
          home_service_min_notice_hours: number; cancellation_hours_before: number;
        }>(`${API_URL}/barbershops/${shop.id}`).pipe(map(detail => {

          if (topic === 'domicilio') {
            return detail.offers_home_service
              ? answer(`Domicilio en ${shop.name}:`, [
                `Recargo: ${money(detail.home_service_fee)}`,
                `Anticipación mínima: ${detail.home_service_min_notice_hours} horas`,
                ...(detail.home_service_zones ? [`Zonas: ${detail.home_service_zones}`] : [])
              ])
              : answer(`${shop.name} no ofrece servicio a domicilio.`);
          }

          return answer(shop.name, [
            `Dirección: ${shop.address}${shop.neighborhood ? `, ${shop.neighborhood}` : ''}`,
            ...(shop.phone ? [`Teléfono: ${shop.phone}`] : []),
            ...(shop.starting_price !== null ? [`Precios desde ${money(shop.starting_price)}`] : []),
            `Cancelación: hasta ${detail.cancellation_hours_before} h antes`,
            `Domicilio: ${shop.offers_home_service ? 'sí' : 'no'}${shop.offers_vip ? ' · Servicio VIP' : ''}`
          ]);
        }));
    }
  }
}

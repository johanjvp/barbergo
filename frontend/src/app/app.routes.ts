import {
  Routes
} from '@angular/router';

import {
  adminGuard
} from './guards/admin.guard';

import {
  barberGuard
} from './guards/barber.guard';

import {
  platformGuard,
  shopGuard
} from './guards/admin-area.guard';

export const routes:
  Routes = [

    // =====================================================
    // HOME
    // =====================================================

    {
      path: '',
      loadComponent: () => import('./pages/home/home').then(m => m.Home)
    },


    // =====================================================
    // BARBERÍAS PÚBLICAS
    // =====================================================

    {
      path: 'barberias',
      loadComponent: () => import('./pages/barbershops/barbershops').then(m => m.Barbershops)
    },


    { path: 'barberias/:id', loadComponent: () => import('./pages/barbershop-detail/barbershop-detail').then(m => m.BarbershopDetail) },
    {
      path: 'reserva/:token',
      loadComponent: () => import('./pages/guest-booking/guest-booking').then(m => m.GuestBooking)
    },


    // =====================================================
    // AUTENTICACIÓN
    // =====================================================

    {
      path: 'login',
      loadComponent: () => import('./pages/login/login').then(m => m.Login)
    },


    {
      path: 'registro',
      loadComponent: () => import('./pages/register/register').then(m => m.Register)
    },


    // =====================================================
    // CLIENTE
    // =====================================================

    {
      path: 'mis-reservas',
      loadComponent: () => import('./pages/my-bookings/my-bookings').then(m => m.MyBookings)
    },


    {
      path: 'tu-corte',
      loadComponent: () => import('./pages/style-advisor/style-advisor').then(m => m.StyleAdvisor)
    },


    {
      path: 'contacto',
      loadComponent: () => import('./pages/contact/contact').then(m => m.Contact)
    },


    {
      path: 'perfil',
      loadComponent: () => import('./pages/profile/profile').then(m => m.Profile)
    },


    // =====================================================
    // PANEL DEL BARBERO
    // =====================================================

    {
      path: 'barber',

      loadComponent: () => import('./pages/barber/barber-dashboard').then(m => m.BarberDashboard),

      canActivate: [
        barberGuard
      ]
    },


    // =====================================================
    // ADMINISTRACIÓN
    // =====================================================

    {
      path: 'admin',

      loadComponent: () => import('./pages/admin/admin-layout/admin-layout').then(m => m.AdminLayout),

      canActivate: [
        adminGuard
      ],

      children: [

        // =================================================
        // PANEL DE UNA BARBERÍA
        // =================================================

        {
          path: 'mi-barberia',
          canActivate: [shopGuard],
          loadComponent: () => import('./pages/admin/shop/shop-dashboard').then(m => m.ShopDashboard)
        },


        {
          path: 'mi-barberia/reservas',
          canActivate: [shopGuard],
          loadComponent: () => import('./pages/admin/shop/shop-bookings').then(m => m.ShopBookings)
        },


        {
          path: 'mi-barberia/barberos',
          canActivate: [shopGuard],
          loadComponent: () => import('./pages/admin/shop/shop-barbers').then(m => m.ShopBarbers)
        },


        // =================================================
        // DASHBOARD
        // =================================================

        {
          path: '',
          pathMatch: 'full',
          canActivate: [platformGuard],
          loadComponent: () => import('./pages/admin/dashboard/admin-dashboard').then(m => m.AdminDashboard)
        },


        // =================================================
        // BARBERÍAS
        // =================================================

        { path: 'barberias', canActivate: [platformGuard], loadComponent: () => import('./pages/admin/barbershops/admin-barbershops').then(m => m.AdminBarbershops) },
        {
          path: 'domicilio',
          canActivate: [platformGuard],
          loadComponent: () => import('./pages/admin/home-service/admin-home-service').then(m => m.AdminHomeService)
        },


        // =================================================
        // DETALLE ADMINISTRATIVO DE BARBERÍA
        // =================================================

        {
          path: 'barberias/:id',
          canActivate: [platformGuard],
          loadComponent: () => import('./pages/admin/barbershops/detail/admin-barbershop-detail').then(m => m.AdminBarbershopDetail)
        },


        // =================================================
        // USUARIOS
        // =================================================

        {
          path: 'usuarios',
          canActivate: [platformGuard],
          loadComponent: () => import('./pages/admin/users/admin-users').then(m => m.AdminUsers)
        },


        // =================================================
        // RESERVAS
        // =================================================

        {
          path: 'reservas',
          canActivate: [platformGuard],
          loadComponent: () => import('./pages/admin/bookings/admin-bookings').then(m => m.AdminBookings)
        },


        // =================================================
        // CONFIGURACIÓN
        // =================================================

        {
          path: 'configuracion',
          loadComponent: () => import('./pages/admin/admin-settings/admin-settings').then(m => m.AdminSettings)
        }

      ]

    },


    // =====================================================
    // RUTA DESCONOCIDA
    // SIEMPRE DEBE IR AL FINAL
    // =====================================================

    {
      path: '**',
      redirectTo: ''
    }

  ];

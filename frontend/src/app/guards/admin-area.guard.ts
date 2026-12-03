import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { catchError, map, of } from 'rxjs';

import { ShopAdminService } from '../services/shop-admin';


// Solo ordenan la navegación: los permisos reales los valida el backend.

/** Páginas de la plataforma: el admin de barbería va a su propio panel. */
export const platformGuard: CanActivateFn = () => {

  const router = inject(Router);

  return inject(ShopAdminService).session().pipe(
    map(session => session.isPlatform || router.createUrlTree(['/admin/mi-barberia'])),
    catchError(() => of(router.createUrlTree(['/login'])))
  );
};


/** Páginas de una barbería: el admin de plataforma va a su dashboard. */
export const shopGuard: CanActivateFn = () => {

  const router = inject(Router);

  return inject(ShopAdminService).session().pipe(
    map(session => !session.isPlatform || router.createUrlTree(['/admin'])),
    catchError(() => of(router.createUrlTree(['/login'])))
  );
};

/**
 * Foto de cada barbería según su id: así es la misma en la lista, el inicio
 * y el detalle. Hay 10 fotos; si hay más barberías, agrega fotos y sube TOTAL.
 */
const TOTAL = 10;

export function shopImage(shopId: number): string {
  const n = ((shopId - 1) % TOTAL) + 1;
  return `/images/barbergo/shop-${String(n).padStart(2, '0')}.jpg`;
}

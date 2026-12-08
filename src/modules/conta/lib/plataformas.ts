// src/modules/conta/lib/plataformas.ts
//
// E6pdf · El nombre comercial de cada plataforma en Sumied («Uber Eats», «Just Eat»), en UN solo sitio. Los canales
// (sales_channel) son de la cuenta y los comparte Folvy: allí se llaman como se dieron de alta («Uber», «JustEat») y no
// se renombran desde Sumied (Julio, 08/12). Se busca por el slug del canal, que no cambia; un canal que no está aquí sale
// con su nombre de siempre.
//
// DEUDA: hay otros diccionarios sueltos con lo mismo (terceros/dialogosTercero.tsx, lib/correoFacturas.ts,
// lib/revision430.ts); cuando se toquen, que lean de aquí.

export const NOMBRE_COMERCIAL_PLATAFORMA: Readonly<Record<string, string>> = {
  glovo: 'Glovo',
  uber: 'Uber Eats',
  ubereats: 'Uber Eats',
  justeat: 'Just Eat',
  je: 'Just Eat',
}

/** El nombre con que Sumied enseña un canal: el comercial si es una plataforma conocida; si no, el suyo. */
export function nombreComercialCanal(nombre: string, slug: string | null | undefined): string {
  const k = (slug ?? '').toLowerCase().replace(/[^a-z0-9]/g, '')
  return NOMBRE_COMERCIAL_PLATAFORMA[k] ?? nombre
}

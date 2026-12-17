// src/modules/conta/crm/piel/navegacion.ts
//
// CRM09 · El menú propio del CRM (identidad «Definitiva ronda 2»): cada pantalla con su icono en un cuadrado de color,
// siempre el mismo, para reconocerla de un vistazo (nada de iconos sin nombre: el nombre va siempre al lado). Las
// pantallas y sus direcciones salen de PAGINAS_CRM (menu.ts): un solo sitio para las dos listas.
//
// Núcleo puro: se prueba sin navegador (tests/unit/modules/conta/crm/piel.test.ts).
import { PAGINAS_CRM_EN_MENU, type PaginaCrm } from '@/modules/conta/crm/menu'

export type ColorCrm = 'azul' | 'verde' | 'violeta' | 'ambar' | 'rosa' | 'turquesa' | 'gris' | 'oliva'
export type IconoCrm = 'hoy' | 'clientes' | 'bandeja' | 'tareas' | 'fichas' | 'informes' | 'equipo' | 'copia' | 'chat'

/** El color y el icono de cada pantalla, por su id en PAGINAS_CRM. */
export const ASPECTO_PAGINA: Record<string, { color: ColorCrm; icono: IconoCrm }> = {
  hoy: { color: 'ambar', icono: 'hoy' },
  // CRM22 · Clientes, en oliva (los siete colores de antes ya estaban en uso).
  clientes: { color: 'oliva', icono: 'clientes' },
  bandeja: { color: 'azul', icono: 'bandeja' },
  tareas: { color: 'verde', icono: 'tareas' },
  // CRM20 · El chat, en violeta (la pantalla de prueba del motor, también violeta, no sale en el menú).
  chat: { color: 'violeta', icono: 'chat' },
  motor: { color: 'violeta', icono: 'fichas' },
  // C7a · Cobros no sale en el menú (se llega desde Revisar el cobro): comparte el ámbar con Hoy.
  cobros: { color: 'ambar', icono: 'informes' },
  // CRM12 · El ámbar es de Hoy (la maqueta); los informes pasan al gris.
  informes: { color: 'gris', icono: 'informes' },
  equipo: { color: 'rosa', icono: 'equipo' },
  copiaBitrix: { color: 'turquesa', icono: 'copia' },
  // CRMREP · Responsables de Bitrix24 no sale en el menú (se llega desde la copia): comparte su turquesa.
  responsablesBitrix: { color: 'turquesa', icono: 'equipo' },
}

export interface EntradaMenu extends PaginaCrm { href: string; color: ColorCrm; icono: IconoCrm; grupo: 'trabajo' | 'despacho' }

/** Lo del día a día arriba; lo del despacho (informes, equipo, copia) debajo, con su título. */
const DEL_DESPACHO = new Set(['informes', 'equipo', 'copiaBitrix'])

export function entradasDelMenu(base = '/conta'): EntradaMenu[] {
  return PAGINAS_CRM_EN_MENU.map((p) => ({
    ...p,
    href: `${base}/${p.ruta}`,
    color: ASPECTO_PAGINA[p.id]?.color ?? 'gris',
    icono: ASPECTO_PAGINA[p.id]?.icono ?? 'fichas',
    grupo: DEL_DESPACHO.has(p.id) ? 'despacho' : 'trabajo',
  }))
}

/**
 * Qué entrada está abierta: la que dice la pantalla (`actual`). «Fichas y reglas» vive en la misma dirección que la
 * bandeja (`crm?vista=motor`), así que la pantalla lo dice ella misma.
 */
export function estaAbierta(e: Pick<EntradaMenu, 'id'>, actual: string): boolean {
  return e.id === actual
}

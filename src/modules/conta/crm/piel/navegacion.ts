// src/modules/conta/crm/piel/navegacion.ts
//
// CRM09 · El menú propio del CRM (identidad «Definitiva ronda 2»): cada pantalla con su icono en un cuadrado de color,
// siempre el mismo, para reconocerla de un vistazo (nada de iconos sin nombre: el nombre va siempre al lado). Las
// pantallas y sus direcciones salen de PAGINAS_CRM (menu.ts): un solo sitio para las dos listas.
//
// Núcleo puro: se prueba sin navegador (tests/unit/modules/conta/crm/piel.test.ts).
import { PAGINAS_CRM_EN_MENU, type PaginaCrm } from '@/modules/conta/crm/menu'

export type ColorCrm = 'azul' | 'verde' | 'violeta' | 'ambar' | 'rosa' | 'turquesa' | 'gris' | 'oliva' | 'indigo' | 'ladrillo' | 'cobre' | 'ciruela' | 'pino' | 'marron'
export type IconoCrm = 'hoy' | 'clientes' | 'bandeja' | 'tareas' | 'fichas' | 'informes' | 'equipo' | 'copia' | 'chat' | 'cobros' | 'reparto' | 'plantillas' | 'indicadores' | 'agentes' | 'constituciones'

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
  // C7a · El embudo de Cobros y la cobranza de fin de mes: en el menú, en índigo (color propio, ronda 3).
  cobros: { color: 'indigo', icono: 'cobros' },
  // CRM12 · El ámbar es de Hoy (la maqueta); los informes pasan al gris.
  informes: { color: 'gris', icono: 'informes' },
  // IND0 · Indicadores: en la maqueta, índigo, que ya es de Cobros; aquí, ciruela (color nuevo de la piel).
  indicadores: { color: 'ciruela', icono: 'indicadores' },
  // IAN4 · Agentes: pino (color nuevo de la piel; los demás ya son de otra pantalla).
  agentes: { color: 'pino', icono: 'agentes' },
  // CIR1 · Constituciones: marrón (color nuevo de la piel).
  constituciones: { color: 'marron', icono: 'constituciones' },
  equipo: { color: 'rosa', icono: 'equipo' },
  copiaBitrix: { color: 'turquesa', icono: 'copia' },
  // CRMREP · El reparto de Bitrix24, crear e invitar usuarios y unir duplicados: en el menú, en ladrillo.
  responsablesBitrix: { color: 'ladrillo', icono: 'reparto' },
  // T1 · CRM › Ajustes › Plantillas: en cobre (el único color libre de la piel).
  plantillas: { color: 'cobre', icono: 'plantillas' },
}

export interface EntradaMenu extends PaginaCrm { href: string; color: ColorCrm; icono: IconoCrm; grupo: GrupoMenu }

export type GrupoMenu = 'trabajo' | 'despacho' | 'direccion'

/** IND0 · Dirección: lo que mira el dueño del despacho (indicadores; después, el cierre del mes y el tiempo). */
const DE_DIRECCION = new Set(['indicadores'])

/** Lo del día a día arriba; lo del despacho (informes, equipo, copia, cobros y reparto) debajo, con su título. */
const DEL_DESPACHO = new Set(['informes', 'equipo', 'copiaBitrix', 'cobros', 'responsablesBitrix', 'plantillas'])

export function entradasDelMenu(base = '/conta'): EntradaMenu[] {
  return PAGINAS_CRM_EN_MENU.map((p) => ({
    ...p,
    href: `${base}/${p.ruta}`,
    color: ASPECTO_PAGINA[p.id]?.color ?? 'gris',
    icono: ASPECTO_PAGINA[p.id]?.icono ?? 'fichas',
    grupo: DE_DIRECCION.has(p.id) ? 'direccion' : DEL_DESPACHO.has(p.id) ? 'despacho' : 'trabajo',
  }))
}

/**
 * Qué entrada está abierta: la que dice la pantalla (`actual`). «Fichas y reglas» vive en la misma dirección que la
 * bandeja (`crm?vista=motor`), así que la pantalla lo dice ella misma.
 */
export function estaAbierta(e: Pick<EntradaMenu, 'id'>, actual: string): boolean {
  return e.id === actual
}

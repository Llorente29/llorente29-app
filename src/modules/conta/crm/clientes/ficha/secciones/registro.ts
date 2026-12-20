// src/modules/conta/crm/clientes/ficha/secciones/registro.ts
//
// CRM27 · Ficha de gestoría F1. El REGISTRO de la ficha: la ficha no conoce a los módulos; cada uno se apunta aquí con su
// sección, sus cifras, sus avisos y sus botones (fichaCliente.ts de su carpeta, importado desde indice.ts). Añadir
// «Subvenciones» mañana es un fichero nuevo y una línea en indice.ts; la ficha no se toca. Contrato del documento de
// diseño «Ficha de cliente de gestoría» (16/12).
import type { ComponentType, LazyExoticComponent } from 'react'
import type { QueryClient } from '@tanstack/react-query'
import type { DatosFicha360, FiscalCliente } from '@/modules/conta/crm/clientes/ficha/api'
import type { useLoQuePaga } from '@/modules/conta/crm/clientes/ficha/cobros'
import type { ResumenCobros, DatosCobros } from '@/modules/conta/crm/clientes/ficha/modeloCobros'
import type { useNotaDeCargo } from '@/modules/conta/crm/clientes/ficha/notaDeCargo/datosNota'

/** Todo lo que una sección, cifra, aviso o acción puede necesitar. Se calcula una vez al abrir la ficha. */
import type { Momento } from '@/modules/conta/crm/clientes/ficha/modelo'
import type { TramitesFicha } from '@/modules/conta/crm/clientes/ficha/useTramitesFicha'

export interface ContextoFicha {
  cuenta: string
  partyId: string
  /** Quien tiene la ficha abierta. */
  yo: string | null
  nombre: string
  datos: DatosFicha360
  fiscal: FiscalCliente | null
  cobros: DatosCobros | null
  resumen: ResumenCobros | null
  paga: ReturnType<typeof useLoQuePaga>
  /** NC1 · La nota de cargo (la próxima, preparada o estimada, y la última): «Paga al mes» y «Próximo cobro». */
  nota?: ReturnType<typeof useNotaDeCargo>
  /** Las tareas abiertas del cliente, ya contadas. */
  tareasAbiertas: number
  ultimoContacto: string | null
  ahora: Date
  /** Ficha v4 · La actividad de sus fichas de embudo aún no ha llegado (se pinta la base primero). */
  actividadCargando?: boolean
  /** 20/12 (regla 30) · Los trámites leídos una vez, con pasos y MOVED_TIME (useTramitesFicha): atención, resumen y Trámites. */
  tramites?: TramitesFicha
  /** Revisión 2 (20/12, regla 30) · La lista de Actividad tal como se pinta (useMomentosActividad): la sección y su pestaña. */
  momentos?: Momento[]
  /** Vuelve a leer la ficha tras escribir. */
  recargar: () => Promise<void> | void
  qc: QueryClient
}

export type RolFicha = 'fiscal' | 'laboral' | 'cobros' | 'renta' | 'despacho' | 'comercial'

export interface AccionFicha {
  id: string
  etiqueta: string
  principal?: boolean
  permiso?: string
  /** Devuelve el texto de confirmación, con contenido (regla 8: «Publicado. Avisadas 4 personas», no «Hecho»). */
  hacer: (ctx: ContextoFicha) => Promise<string>
}

export interface SeccionFicha {
  /** Único y estable: 'datos', 'renta', 'certificados'… */
  id: string
  titulo: string
  /** 'nucleo' | 'cobros' | 'laboral' | 'fiscal' | 'renta' | 'despacho'… */
  modulo: string
  /** Para «Ver como». */
  roles: RolFicha[]
  /** P. ej. Laboral solo si tiene trabajadores o servicio laboral. */
  aplica: (ctx: ContextoFicha) => boolean
  /** Orden por defecto; el despacho lo cambia (F9). */
  orden: number
  /** Número que sale al lado del título en el índice. */
  cuenta?: (ctx: ContextoFicha) => number | null
  /** Frase corta bajo el título de la barra de sección (FD1). Solo con lo que ya se sabe: nada que prometa. */
  resumen?: (ctx: ContextoFicha) => string | null
  acciones?: AccionFicha[]
  /** Perezoso (lazy) salvo la primera pantalla (Actividad), que va en el mismo trozo que la ficha. */
  Componente: LazyExoticComponent<ComponentType<{ ctx: ContextoFicha }>> | ComponentType<{ ctx: ContextoFicha }>
}

export interface CifraFicha {
  id: string
  etiqueta: string
  orden: number
  /** El valor grande y su subtítulo. `tono` pinta el valor; `barras` dibuja las barritas bajo el valor. */
  leer: (ctx: ContextoFicha) => { valor: string; sub: string; tono?: 'bien' | 'mal'; vacio?: boolean; barras?: { alto: number; tono: 'bien' | 'mal' | 'neutro' }[] } | null
  /** Id de la sección a la que lleva. */
  irA?: string
  /** NC1 · Si la cifra abre un panel lateral en vez de llevar a una sección: su id (la ficha sabe pintarlo). */
  panel?: 'proximo_cobro' | 'ultima_factura'
}

export interface ContenidoAviso { tono: 'rojo' | 'ambar'; titulo: string; texto?: string; origen?: string; botones?: { etiqueta: string; hacer: (ctx: ContextoFicha) => Promise<string> | void; secundario?: boolean }[] }
export interface AvisoFicha { id: string; leer: (ctx: ContextoFicha) => ContenidoAviso | null }

const secciones = new Map<string, SeccionFicha>()
const cifrasReg = new Map<string, CifraFicha>()
const avisosReg = new Map<string, AvisoFicha>()

export function registrarSeccion(s: SeccionFicha): void { secciones.set(s.id, s) }
export function registrarCifra(c: CifraFicha): void { cifrasReg.set(c.id, c) }
export function registrarAviso(a: AvisoFicha): void { avisosReg.set(a.id, a) }

/** Las secciones registradas que aplican a este cliente, por orden. (Sin ajuste del despacho: ese es el F9.) */
export function seccionesDe(ctx: ContextoFicha): SeccionFicha[] {
  return [...secciones.values()].filter((s) => s.aplica(ctx)).sort((a, b) => a.orden - b.orden || a.id.localeCompare(b.id))
}
/** FD16 · Todas las registradas, aplique o no a este cliente: el cajón de personalizar elige entre ellas. */
export const todasLasSecciones = (): SeccionFicha[] => [...secciones.values()].sort((a, b) => a.orden - b.orden || a.id.localeCompare(b.id))
export const cifrasRegistradas = (): CifraFicha[] => [...cifrasReg.values()].sort((a, b) => a.orden - b.orden)
export const avisosRegistrados = (): AvisoFicha[] => [...avisosReg.values()]
/** Solo para pruebas. */
export function vaciarRegistro(): void { secciones.clear(); cifrasReg.clear(); avisosReg.clear() }


// src/modules/conta/menu/ordenado/ordenar.ts
//
// «Ordenar Sumied», paso 1 · De las pantallas que salen hoy (areasQueSalen y conMisPermisos, sin cambiarles nada) al menú
// ordenado. Solo cambia el sitio: lo que no sale en esta empresa o no puede ver esta persona, tampoco sale aquí. Sin React.

import type { Contexto } from '@/modules/conta/mapa/condiciones'
import { INICIO, type Area, type Pantalla, type Tarjeta } from '../datosMenu'
import { todasLasQueSalen } from '../modeloMenu'
import {
  AREA_LABORAL, CLIENTE, DESPACHO, DE_UNA_EMPRESA, DETRAS_DE_LA_NUESTRA, fichaDe, GRUPO_DEL_CLIENTE, GRUPO_DEL_DESPACHO, INICIO_DE_LA_EMPRESA, PERSONA, SOLO_DE_UN_DESPACHO, VISTAS,
  ZONAS_CLIENTE, ZONAS_DESPACHO, ZONAS_EMPRESA, type AreaDelReparto,
} from './reparto'

export interface AreaOrdenada extends Area { grupo?: string; pestanasPropias?: true; conLaPropia?: true }
export interface MenuOrdenado {
  /** Lo de todos los clientes y lo del despacho. En una empresa suelta, vacío: todo está en `cliente`. */
  despacho: AreaOrdenada[]
  /** Lo del cliente abierto: su ficha y su empresa. */
  cliente: AreaOrdenada[]
  persona: AreaOrdenada[]
  zonas: Readonly<Record<string, string>>
}

/** ¿La cuenta es un despacho? Tener el CRM no basta: una empresa suelta también lo puede contratar (Julio, 01/01). */
export const esUnDespacho = (ctx: Contexto): boolean => ctx.asesoria === true || ctx.gestoria === true

const CUENTAS: Readonly<Record<string, Pantalla['cuenta']>> = { hoy: ['hoy'], revisar: ['porRevisar'] }

/** `hayFicha`: el cliente abierto. `hayEmpresa`: lleva su contabilidad en Sumied (o es la propia): salen las áreas de trabajo. */
export function ordenarMenu(salen: readonly Area[], sueltas: readonly Pantalla[], ctx: Contexto, de: { ficha: string | null; hayEmpresa: boolean }): MenuOrdenado {
  const despacho = esUnDespacho(ctx)
  const hay = new Map<string, Pantalla>()
  // Con solo el CRM contratado no hay contabilidad que resumir: sin Inicio, y lo del CRM por delante de Ajustes.
  for (const p of ctx.soloCrm ? sueltas : [...sueltas, INICIO]) hay.set(p.id, CUENTAS[p.id] ? { ...p, cuenta: CUENTAS[p.id] } : p)
  const deLaboral: Tarjeta[] = []
  for (const { area, tarjeta, pantalla } of todasLasQueSalen(salen)) {
    hay.set(pantalla.id, pantalla)
    if (area.id !== 'personal' || SOLO_DE_UN_DESPACHO.has(pantalla.id)) continue
    const titulo = tarjeta.apartado ?? tarjeta.titulo
    const ya = deLaboral.find((t) => t.titulo === titulo)
    if (ya) deLaboral[deLaboral.indexOf(ya)] = { ...ya, pantallas: [...ya.pantallas, pantalla] }
    else deLaboral.push({ titulo, tipo: tarjeta.tipo, pantallas: [pantalla] })
  }
  for (const v of VISTAS) { const suya = hay.get(v.con); if (suya) hay.set(v.id, { id: v.id, nombre: v.nombre, icono: suya.icono, ruta: v.ruta }) }

  const puestas = new Set<string>()
  const montar = (areas: readonly AreaDelReparto[], donde: Area['de']): AreaOrdenada[] => {
    const montadas = areas.map(({ apartados, ...a }): AreaOrdenada => ({
      ...a, de: donde,
      tarjetas: a.id === AREA_LABORAL ? deLaboral : apartados.map(({ ids, ...t }) => ({ ...t, pantallas: ids.flatMap((id) => { const p = hay.get(id); return p ? [p] : [] }) })).filter((t) => t.pantallas.length > 0),
    })).filter((a) => a.tarjetas.length > 0)
    for (const x of todasLasQueSalen(montadas)) puestas.add(x.pantalla.id)
    return montadas
  }

  const delDespacho = despacho ? montar(DESPACHO, 'todos') : []
  const cliente: AreaOrdenada[] = []
  const trabajo = montar(CLIENTE, 'empresa')
  const inicio = montar([INICIO_DE_LA_EMPRESA], 'empresa')
  if (de.ficha) {
    const f = fichaDe(de.ficha)
    for (const p of f.pantallas) hay.set(p.id, p)
    const [ficha] = montar([f.area], 'empresa')
    // El resumen de su empresa va con la ficha: es lo mismo mirado desde su contabilidad.
    cliente.push({ ...ficha, tarjetas: [...ficha.tarjetas, ...(de.hayEmpresa ? inicio.flatMap((a) => a.tarjetas.map((t) => ({ ...t, titulo: 'Su empresa' }))) : [])] })
    if (de.hayEmpresa) cliente.push(...trabajo.map((a, i) => (i === 0 ? { ...a, grupo: GRUPO_DEL_CLIENTE } : a)))
  } else if (de.hayEmpresa) cliente.push(...inicio, ...trabajo)
  if (!despacho) {
    const suyo = sinRepetirGrupo(montar(DE_UNA_EMPRESA, 'todos'))
    if (ctx.soloCrm) cliente.unshift(...suyo.map((a) => ({ ...a, grupo: undefined }))); else cliente.push(...suyo)
  }
  const persona = montar(PERSONA, 'todos')

  // Red de seguridad (regla 7): una pantalla nueva que nadie ha colocado sale igual, al final de Ajustes, y la prueba lo canta.
  const sueltasSinSitio = [...hay.values()].filter((p) => !puestas.has(p.id) && (despacho || !SOLO_DE_UN_DESPACHO.has(p.id)) && !VISTAS.some((v) => v.id === p.id))
  if (sueltasSinSitio.length > 0) {
    const ultima = despacho ? delDespacho[delDespacho.length - 1] : cliente[cliente.length - 1]
    if (ultima) ultima.tarjetas = [...ultima.tarjetas, { titulo: SIN_SITIO, tipo: 'configurar', pantallas: sueltasSinSitio }]
  }
  return { despacho: delDespacho, cliente, persona, zonas: { ...ZONAS_CLIENTE, ...(despacho ? ZONAS_DESPACHO : ZONAS_EMPRESA) } }
}
export const SIN_SITIO = 'Otras'

/** Dos áreas seguidas del mismo grupo llevan un solo rótulo. */
function sinRepetirGrupo(areas: AreaOrdenada[]): AreaOrdenada[] {
  let antes: string | undefined
  return areas.map((a) => {
    const grupo = a.grupo === antes ? undefined : a.grupo
    antes = a.grupo ?? antes
    return { ...a, grupo }
  })
}

/** El rótulo «Del despacho» va en «Nuestra contabilidad» si sale; si no, en la primera área del grupo. */
export const abreElDespacho = (areas: readonly AreaOrdenada[]): string | null =>
  (areas.find((a) => a.id === DETRAS_DE_LA_NUESTRA) ?? areas.find((a) => a.id === 'informes') ?? areas.find((a) => a.id === 'ajustesDespacho'))?.id ?? null
export { GRUPO_DEL_DESPACHO }

/** La ficha que dice la dirección: `crm/clientes/<cliente>`. Las otras pantallas de Clientes no lo son. */
const NO_ES_CLIENTE = new Set(['importar', 'duplicados', 'campos'])
export function fichaDeLaDireccion(camino: string): string | null {
  const m = /^crm\/clientes\/([^/]+)(?:\/|$)/.exec(camino)
  return m && !NO_ES_CLIENTE.has(m[1]) ? decodeURIComponent(m[1]) : null
}

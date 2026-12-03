// src/modules/conta/gestoria/a19/modelo.ts
//
// A19 · La pantalla «El mes» (la maqueta 3 aprobada), sin leer nada: de lo que devuelve conta_lista_del_mes saca las cinco
// cifras, una fila por cliente con su estado en palabras y una frase de lo que ha pasado, los filtros y el buscador.
// Puro: lo prueban las unitarias y lo capturan las e2e con datos inventados.
//
// Las cifras cuadran por construcción: «se tenía que cobrar» = cobrado + devuelto de este mes + en curso. Lo devuelto de
// meses anteriores va aparte (no se vuelve a prever como cobro nuevo) y los recibos anulados no cuentan. Las cuotas de
// GoCardless sin cliente se cuentan aparte: están en «Pendiente de revisar» y se atan en Clientes › «Sin cliente».

import { conceptoAprobado, tablaDeEmpresa } from '../../../../../supabase/functions/_shared/cegidMandar'
import { euros, nombreDelMes } from '../../../../../supabase/functions/_shared/factura/facturarMes'
import { trabajadorDe } from '../r22/lineas'
import { AYUDA_ESTADO, MOTIVO_CORTO } from './textos'

export type Estado = 'previsto' | 'mandado' | 'cobrado' | 'devuelto' | 'reclamado' | 'pagado' | 'incobrable' | 'anulado'
export type FormaPago = 'gocardless' | 'transferencia' | 'tarjeta' | 'bizum'
export type Filtro = 'todos' | 'cobrados' | 'devueltos' | 'sinCargo'

export interface LineaLeida {
  via: string; id: string; clase: string; cent: number; fecha: string | null; motivo: string | null; concepto: string | null
  causa?: string | null; suscripcion?: string | null; arrastrado?: boolean; origen?: string | null; recargo?: number | null
  pagado_el?: string | null; pagado_via?: string | null
}
export interface ReciboLeido {
  id: string; party_id: string; nombre: string | null; codigo: number | null; estado: Estado; forma_pago: FormaPago | null
  previsto_cent: number; mandado_cent: number; cobrado_cent: number; devuelto_cent: number; arrastrado_cent: number; recargo_cent: number
  sin_cargo: boolean; devuelto_el: string | null; cobrado_el: string | null; motivo: string | null; anulado_motivo: string | null
  cambiado_at?: string | null; lineas: LineaLeida[]
}
export interface SinCargoLeido { party_id: string; nombre: string | null; codigo: number | null; situacion: string | null; en_gocardless: boolean }
export interface ListaLeida {
  mes: string; igualado_at: string | null; recibos: ReciboLeido[]; sin_cargo: SinCargoLeido[]; sin_ficha: { cuotas: number; cent: number } | null
}

/** Una línea del recibo, como la lee una persona: el concepto de Cegid, el trabajador (si lo hay) y lo que pasó. */
export interface LineaVista { id: string; texto: string; detalle: string; cent: number; arrastrada: boolean }

export interface Fila {
  id: string
  partyId: string
  codigo: string
  nombre: string
  cuotas: number
  teniaCent: number | null
  cobradoCent: number | null
  devueltoCent: number | null
  /** El estado en palabras, corto: «Cobrado 04/12», «Devuelto 04/12 · sin saldo», «Sin cargo este mes». */
  estado: string
  /** La clave del estado, para su color y su explicación. */
  clave: Estado | 'sinCargo'
  /** Qué ha pasado, en una frase. */
  frase: string
  ayuda: string
  filtros: Filtro[]
  lineas: LineaVista[]
  anulado: boolean
}

export interface Cifras {
  teniaCent: number; clientes: number; cuotas: number
  cobradoCent: number; cobradoClientes: number
  devueltoCent: number; devueltoCuotas: number
  arrastradoCent: number; arrastradoRecargoCent: number; arrastradoCuotas: number; arrastradoClientes: number; arrastradoMeses: string[]
  enCursoCent: number; enCursoCuotas: number
  sinCargo: number
  sinFicha: { cuotas: number; cent: number }
  anulados: number
}

const dia = (f: string | null | undefined) => (f ? `${f.slice(8, 10)}/${f.slice(5, 7)}` : '')
const n = (x: number, uno: string, varios: string) => `${x.toLocaleString('es-ES')} ${x === 1 ? uno : varios}`
const mesCorto = (m: string) => nombreDelMes(m)
export const motivoCorto = (l: { causa?: string | null; motivo?: string | null } | null | undefined): string | null =>
  (l?.causa ? MOTIVO_CORTO[l.causa] : null) ?? (l?.motivo ? l.motivo.charAt(0).toLowerCase() + l.motivo.slice(1) : null)
const deEsteMes = (l: LineaLeida) => !l.arrastrado
const VIA_EN_PALABRAS: Record<string, string> = { gocardless: 'GoCardless', transferencia: 'transferencia', traspaso: 'transferencia', cajero: 'ingreso en el banco', bizum: 'Bizum', tarjeta: 'tarjeta', efectivo: 'efectivo' }
const CLASE_EN_PALABRAS: Record<string, string> = { previsto: 'Previsto', mandado: 'En curso', cobrado: 'Cobrado', devuelto: 'Devuelto', sin_cargo: 'No se llegó a cobrar', pagado: 'Pagado' }

/** El concepto de una línea: el de Cegid (con la tabla aprobada de la empresa) y, en laboral, el trabajador. */
export function lineaVista(l: LineaLeida, empresaId: string): LineaVista {
  const c = l.concepto ? conceptoAprobado(l.concepto, tablaDeEmpresa(empresaId)) : null
  const trabajador = c?.codigo === '0008' && l.concepto ? trabajadorDe(l.concepto) : ''
  const base = c ? `${c.nombre} (${c.codigo})` : l.via === 'gocardless' ? (l.concepto ? `${l.concepto} (sin concepto de Cegid aún)` : 'Cuota de GoCardless') : `Cobro por ${VIA_EN_PALABRAS[l.via] ?? l.via}`
  const texto = `${base}${trabajador ? ` · ${trabajador}` : ''}`
  if (l.arrastrado) {
    const origen = l.origen ? `de ${mesCorto(l.origen)}` : 'de antes'
    const detalle = l.clase === 'pagado'
      ? `Cuota ${origen} devuelta, pagada el ${dia(l.pagado_el)}${l.pagado_via ? ` por ${VIA_EN_PALABRAS[l.pagado_via] ?? l.pagado_via}` : ''}`
      : `Cuota ${origen} devuelta${motivoCorto(l) ? ` (${motivoCorto(l)})` : ''}, sin pagar · recargo ${euros(l.recargo ?? 0)}`
    return { id: l.id, texto, detalle, cent: l.cent, arrastrada: true }
  }
  const que = CLASE_EN_PALABRAS[l.clase] ?? l.clase
  const detalle = `${que}${l.fecha ? ` ${dia(l.fecha)}` : ''}${l.via !== 'gocardless' ? ` · ${VIA_EN_PALABRAS[l.via] ?? l.via}` : ''}${(l.clase === 'devuelto' || l.clase === 'sin_cargo') && motivoCorto(l) ? ` · ${motivoCorto(l)}` : ''}`
  return { id: l.id, texto, detalle, cent: l.cent, arrastrada: false }
}

/** Lo arrastrado de un recibo, sin pagar: cuotas, meses y céntimos (con el recargo aparte). */
function arrastrado(r: ReciboLeido) {
  const ls = r.lineas.filter((l) => l.arrastrado && l.clase === 'devuelto')
  const meses = [...new Set(ls.map((l) => l.origen).filter((x): x is string => !!x))].sort()
  return { cuotas: ls.length, meses, cent: r.arrastrado_cent, recargo: r.recargo_cent }
}

const listaDeMeses = (ms: string[]) => (ms.length <= 1 ? (ms[0] ? mesCorto(ms[0]) : 'meses anteriores') : `${ms.slice(0, -1).map(mesCorto).join(', ')} y ${mesCorto(ms[ms.length - 1])}`)

/** El estado en palabras, corto, y la frase de lo que ha pasado. */
export function estadoYFrase(r: ReciboLeido): { estado: string; frase: string } {
  const delMes = r.lineas.filter(deEsteMes)
  const a = arrastrado(r)
  const debe = a.cuotas ? ` Además debe ${n(a.cuotas, 'cuota', 'cuotas')} de ${listaDeMeses(a.meses)} (${euros(a.cent + a.recargo)} con el recargo).` : ''
  const devMes = delMes.filter((l) => l.clase === 'devuelto' || l.clase === 'sin_cargo')
  const motivo = motivoCorto(devMes[0]) ?? (r.motivo ? r.motivo.charAt(0).toLowerCase() + r.motivo.slice(1) : null)
  const vias = [...new Set(delMes.filter((l) => l.clase === 'cobrado').map((l) => VIA_EN_PALABRAS[l.via] ?? l.via))]
  const porVia = vias.length ? ` por ${vias.join(' y ')}` : ''
  const prevista = delMes.filter((l) => l.clase === 'previsto').map((l) => l.fecha).filter((x): x is string => !!x).sort()[0]
  const mandada = delMes.filter((l) => l.clase === 'mandado').map((l) => l.fecha).filter((x): x is string => !!x).sort()[0]
  switch (r.estado) {
    case 'anulado':
      return { estado: 'Anulado', frase: r.anulado_motivo ?? 'Ya no se espera nada de este cliente este mes.' }
    case 'cobrado':
      return { estado: `Cobrado${r.cobrado_el ? ` ${dia(r.cobrado_el)}` : ''}`, frase: `Pagó ${euros(r.cobrado_cent)}${porVia}${r.cobrado_el ? ` el ${dia(r.cobrado_el)}` : ''}. Se puede facturar.${debe}` }
    case 'previsto':
      return { estado: `Previsto${prevista ? ` · ${dia(prevista)}` : ''}`, frase: `GoCardless le cobrará ${euros(r.previsto_cent + r.mandado_cent)}${prevista ? ` el ${dia(prevista)}` : ''}.${r.cobrado_cent ? ` Ya pagó ${euros(r.cobrado_cent)}.` : ''}${debe}` }
    case 'mandado':
      return { estado: `En curso${mandada ? ` · ${dia(mandada)}` : ''}`, frase: `GoCardless ya ha pedido ${euros(r.mandado_cent)} a su banco${mandada ? ` (${dia(mandada)})` : ''}: en unos días se sabe si ha pagado.${debe}` }
    case 'pagado':
      return { estado: 'Pagado', frase: `Pagó lo que se había devuelto${(() => { const p = r.lineas.find((l) => l.clase === 'pagado'); return p?.pagado_el ? ` el ${dia(p.pagado_el)}` : '' })()}. No tiene cuotas este mes.` }
    case 'reclamado':
    case 'incobrable':
    case 'devuelto': {
      const palabra = r.estado === 'devuelto' ? 'Devuelto' : r.estado === 'reclamado' ? 'Reclamado' : 'Incobrable'
      if (devMes.length) {
        const que = r.sin_cargo ? 'no se llegó a cobrar' : 'el banco lo devolvió'
        return {
          estado: `${palabra}${r.devuelto_el ? ` ${dia(r.devuelto_el)}` : ''}${motivo ? ` · ${motivo}` : ''}`,
          frase: `${euros(r.devuelto_cent)} ${r.devuelto_el ? `del ${dia(r.devuelto_el)} ` : ''}sin cobrar: ${que}${motivo ? ` (${motivo})` : ''}. Hay que reclamárselo.${r.cobrado_cent ? ` Sí pagó ${euros(r.cobrado_cent)}.` : ''}${debe}`,
        }
      }
      // Devuelto solo por lo de meses anteriores: lo de este mes va por su camino.
      const delMesFrase = r.cobrado_cent && !r.previsto_cent && !r.mandado_cent ? ` Este mes pagó ${euros(r.cobrado_cent)}.`
        : r.previsto_cent + r.mandado_cent ? ` Este mes GoCardless le cobrará ${euros(r.previsto_cent + r.mandado_cent)}${prevista ? ` el ${dia(prevista)}` : ''}.` : ' Este mes no tiene cuotas.'
      return {
        estado: `${palabra} · de ${listaDeMeses(a.meses)}`,
        frase: `Debe ${n(a.cuotas, 'cuota devuelta', 'cuotas devueltas')} de ${listaDeMeses(a.meses)}: ${euros(a.cent)} más ${euros(a.recargo)} de recargo.${delMesFrase}`,
      }
    }
  }
  return { estado: r.estado, frase: '' }
}

/** Las filas, en el orden de la lista: primero lo que hay que mirar (devueltos), luego por nombre; los anulados al final. */
export function filasDelMes(l: ListaLeida, empresaId: string): Fila[] {
  const filas: Fila[] = l.recibos.map((r) => {
    const delMes = r.lineas.filter(deEsteMes)
    const anulado = r.estado === 'anulado'
    const { estado, frase } = estadoYFrase(r)
    const sinCargoMes = !anulado && delMes.length === 0
    const filtros: Filtro[] = ['todos']
    if (!anulado && (r.estado === 'cobrado' || r.estado === 'pagado')) filtros.push('cobrados')
    if (!anulado && (['devuelto', 'reclamado', 'incobrable'].includes(r.estado) || r.arrastrado_cent > 0)) filtros.push('devueltos')
    if (sinCargoMes) filtros.push('sinCargo')
    const tenia = r.previsto_cent + r.mandado_cent + r.cobrado_cent + r.devuelto_cent
    return {
      id: r.id, partyId: r.party_id, codigo: r.codigo != null ? String(r.codigo) : '—', nombre: r.nombre ?? 'Ficha unida a otra', cuotas: delMes.length,
      teniaCent: delMes.length ? tenia : null, cobradoCent: r.cobrado_cent || null, devueltoCent: r.devuelto_cent || null,
      estado, clave: r.estado, frase, ayuda: AYUDA_ESTADO[r.estado] ?? '', filtros, anulado,
      lineas: r.lineas.map((x) => lineaVista(x, empresaId)),
    }
  })
  for (const s of l.sin_cargo) {
    filas.push({
      id: `sin:${s.party_id}`, partyId: s.party_id, codigo: s.codigo != null ? String(s.codigo) : '—', nombre: s.nombre ?? 'Cliente sin nombre', cuotas: 0,
      teniaCent: null, cobradoCent: null, devueltoCent: null, estado: 'Sin cargo este mes', clave: 'sinCargo',
      frase: s.en_gocardless
        ? 'Activo en Bitrix24 y con cuota en GoCardless, pero GoCardless no tiene nada que cobrarle este mes.'
        : 'Activo en Bitrix24 y sin cuota en GoCardless: falta saber cuánto paga y cómo (¿transferencia?).',
      ayuda: AYUDA_ESTADO.sinCargo, filtros: ['todos', 'sinCargo'], anulado: false, lineas: [],
    })
  }
  const orden = (f: Fila) => (f.anulado ? 3 : f.filtros.includes('devueltos') ? 0 : f.clave === 'sinCargo' ? 2 : 1)
  return filas.sort((a, b) => orden(a) - orden(b) || a.nombre.localeCompare(b.nombre, 'es'))
}

export function cifrasDelMes(l: ListaLeida): Cifras {
  const vivos = l.recibos.filter((r) => r.estado !== 'anulado')
  const delMes = (r: ReciboLeido) => r.lineas.filter(deEsteMes)
  const conMes = vivos.filter((r) => delMes(r).length > 0)
  const arr = vivos.map(arrastrado).filter((a) => a.cuotas > 0)
  const sinCargoRecibos = vivos.filter((r) => delMes(r).length === 0).length
  return {
    teniaCent: conMes.reduce((t, r) => t + r.previsto_cent + r.mandado_cent + r.cobrado_cent + r.devuelto_cent, 0),
    clientes: conMes.length,
    cuotas: conMes.reduce((t, r) => t + delMes(r).length, 0),
    cobradoCent: vivos.reduce((t, r) => t + r.cobrado_cent, 0),
    cobradoClientes: vivos.filter((r) => r.cobrado_cent > 0).length,
    devueltoCent: vivos.reduce((t, r) => t + r.devuelto_cent, 0),
    devueltoCuotas: vivos.reduce((t, r) => t + delMes(r).filter((x) => x.clase === 'devuelto' || x.clase === 'sin_cargo').length, 0),
    arrastradoCent: arr.reduce((t, a) => t + a.cent, 0),
    arrastradoRecargoCent: arr.reduce((t, a) => t + a.recargo, 0),
    arrastradoCuotas: arr.reduce((t, a) => t + a.cuotas, 0),
    arrastradoClientes: arr.length,
    arrastradoMeses: [...new Set(arr.flatMap((a) => a.meses))].sort(),
    enCursoCent: vivos.reduce((t, r) => t + r.previsto_cent + r.mandado_cent, 0),
    enCursoCuotas: vivos.reduce((t, r) => t + delMes(r).filter((x) => x.clase === 'previsto' || x.clase === 'mandado').length, 0),
    sinCargo: l.sin_cargo.length + sinCargoRecibos,
    sinFicha: { cuotas: Number(l.sin_ficha?.cuotas ?? 0), cent: Number(l.sin_ficha?.cent ?? 0) },
    anulados: l.recibos.length - vivos.length,
  }
}

/** Las cinco cifras, como se leen en la pantalla (cifra grande y su línea de debajo). */
export function cifrasEnPalabras(c: Cifras) {
  return {
    tenia: { cifra: euros(c.teniaCent), debajo: `${n(c.clientes, 'cliente', 'clientes')} · ${n(c.cuotas, 'cuota', 'cuotas')}` },
    cobrado: { cifra: euros(c.cobradoCent), debajo: c.cobradoClientes ? `${n(c.cobradoClientes, 'cliente', 'clientes')} · se factura` : 'Aún nada' },
    devuelto: {
      cifra: euros(c.devueltoCent),
      debajo: `${c.devueltoCuotas ? `${n(c.devueltoCuotas, 'cuota', 'cuotas')} este mes` : 'Nada este mes'}${c.arrastradoCuotas
        ? ` · y ${euros(c.arrastradoCent + c.arrastradoRecargoCent)} de ${listaDeMeses(c.arrastradoMeses)} (${n(c.arrastradoClientes, 'cliente', 'clientes')})` : ''}`,
    },
    enCurso: { cifra: euros(c.enCursoCent), debajo: c.enCursoCuotas ? n(c.enCursoCuotas, 'cuota', 'cuotas') : 'Nada pendiente' },
    sinCargo: { cifra: n(c.sinCargo, 'cliente', 'clientes'), debajo: 'tienen cuota y nadie les cobró' },
  }
}

/** Filtrar y buscar (por nombre o código, sin tildes ni mayúsculas). */
export function filtrar(filas: readonly Fila[], filtro: Filtro, busca: string): Fila[] {
  const q = busca.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()
  return filas.filter((f) => f.filtros.includes(filtro) && (!q || f.codigo === q || f.nombre.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().includes(q)))
}

export const cuentaDeFiltro = (filas: readonly Fila[], filtro: Filtro) => filas.filter((f) => f.filtros.includes(filtro)).length

/** Los meses que se pueden ver: la lista empieza en diciembre de 2026 (noviembre no se toca), hasta el mes que viene. */
export function mesesDeLaLista(hoy: string): string[] {
  const out: string[] = []
  const fin = (() => { const a = Number(hoy.slice(0, 4)); const m = Number(hoy.slice(5, 7)); return m === 12 ? `${a + 1}-01` : `${a}-${String(m + 1).padStart(2, '0')}` })()
  let m = '2026-12'
  while (m <= fin) {
    out.push(m)
    const a = Number(m.slice(0, 4)); const mm = Number(m.slice(5, 7))
    m = mm === 12 ? `${a + 1}-01` : `${a}-${String(mm + 1).padStart(2, '0')}`
  }
  return out.reverse()
}

/** Lo leído, comprobado: lo que no es una lista no se pinta como si lo fuera. */
export function leerLista(x: unknown): ListaLeida {
  const o = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>
  if (!Array.isArray(o.recibos) || !Array.isArray(o.sin_cargo)) throw new Error('La lista del mes no ha llegado entera.')
  return o as unknown as ListaLeida
}

// src/modules/conta/gestoria/cuotas/resumenPrevisto.ts
//
// PREV4 · El informe de «Lo previsto del mes» (Julio, 21/12: «una casilla con el total de cuotas, otra con lo fuera de cuota…»).
// Puro: de las filas de la pantalla (cuotasDelMes), los dejados fuera (PREV2) y el mes anterior de GoCardless (PREV3) saca
//   · las CASILLAS del resumen, en el orden en que se leen: cuotas + fuera de cuota = previsto en GoCardless; − dejados fuera =
//     a cobrar y facturar; y las de control (sin ficha, diferencias con GoCardless, solo en Sumied, el mes anterior);
//   · el DETALLE POR CLIENTE (una fila por cliente, con sus cuotas, sus sueltos y su estado);
//   · el DETALLE POR CUOTA (las filas de la pantalla, con el motivo si el cliente está fuera).
// Siempre sobre el mes entero, sin los filtros de la pantalla: es lo que se va a hacer.
import { ESTADO_EN_PALABRAS, fueraDeCuota, resumirCuotas, type EstadoCuota, type FilaCuota, type MesAnteriorGc } from './cuotasDelMes'
import type { ComoVa } from './trasPausa'

export interface Casilla {
  clave: 'cuotas' | 'sueltos' | 'previsto' | 'fuera' | 'a_cobrar' | 'sin_ficha' | 'diferencias' | 'solo_sumied' | 'anterior' | 'variacion' | 'cargado' | 'faltan' | 'sobran'
  titulo: string
  n: number | null
  /** Clientes distintos con algún cargo en la casilla (solo en la cuenta principal). */
  clientes?: number
  cent: number
  /** Qué significa, en una frase. */
  texto: string
  /** Las que suman o restan en la cuenta principal; las demás son de control. */
  principal: boolean
}

export interface ClientePrevisto {
  cliente: string
  nif: string | null
  codigo: string | null
  cuotas: number
  cuotasCent: number
  sueltos: number
  sueltosCent: number
  gcCent: number
  sumiedCent: number
  difCent: number
  estado: string
  fuera: string | null
  primera: string | null
}

export interface InformePrevisto {
  casillas: Casilla[]
  clientes: ClientePrevisto[]
  /** Lo que pasará, en frases, para el encabezado del Excel y del PDF. */
  frases: string[]
}

const ORDEN: EstadoCuota[] = ['sin_ficha', 'no_cuadra', 'solo_gc', 'sin_atar', 'solo_sumied', 'cuadra', 'por_sumied', 'extra', 'suelto', 'no_se_cobra']
const eur = (c: number) => {
  // Con punto de miles también en 4 cifras (es-ES no lo pone por defecto: «1200,00»).
  const [e, d] = (Math.abs(c) / 100).toFixed(2).split('.')
  return `${c < 0 ? '-' : ''}${e!.replace(/\B(?=(\d{3})+(?!\d))/g, '.')},${d} €`
}

const suma = (x: readonly { cent: number }[]) => x.reduce((t, y) => t + y.cent, 0)

export function informePrevisto(filas: readonly FilaCuota[], fuera: readonly { partyId: string; motivo: string }[], anterior: (MesAnteriorGc & { mes: string }) | null, mesTexto: string, va: ComoVa | null = null): InformePrevisto {
  const r = resumirCuotas(filas)
  const motivoDe = new Map(fuera.map((x) => [x.partyId, x.motivo]))
  const estaFuera = (x: FilaCuota) => !!x.clienteId && motivoDe.has(x.clienteId)
  const cuotasCent = r.gcCent - r.sueltosCent
  const cuotasN = r.cobros - r.sueltos
  const deFuera = filas.filter(estaFuera)
  const fueraCent = deFuera.reduce((t, x) => t + (x.gcCent ?? 0), 0)
  const fueraClientes = new Set(deFuera.map((x) => x.clienteId)).size
  const aCobrar = r.gcCent - fueraCent
  const soloSumied = filas.filter((x) => x.estado === 'solo_sumied')
  // Un cliente es uno con algún cargo de GoCardless en el mes (por su ficha o, sin ficha, por su cliente de GoCardless): la MISMA
  // cuenta en todas las casillas y en la aprobación.
  const quien = (x: FilaCuota) => x.clienteId ?? `gc:${x.gcClienteId ?? x.cliente}`
  const clientesDe = (fs: readonly FilaCuota[]) => new Set(fs.filter((x) => x.gcCent !== null).map(quien)).size
  const conCargo = filas.filter((x) => x.gcCent !== null)
  const deCuotas = conCargo.filter((x) => !fueraDeCuota(x.estado))
  const deSueltos = conCargo.filter((x) => fueraDeCuota(x.estado))
  const casillas: Casilla[] = [
    { clave: 'cuotas', titulo: 'Cuotas del mes', n: cuotasN, clientes: clientesDe(deCuotas), cent: cuotasCent, principal: true, texto: `Cargos de las suscripciones de GoCardless en ${mesTexto}.` },
    { clave: 'sueltos', titulo: 'Fuera de cuota (cargos sueltos y trabajos extra)', n: r.sueltos, clientes: clientesDe(deSueltos), cent: r.sueltosCent, principal: true, texto: 'Cargos puntuales ya creados en GoCardless para este mes.' },
    { clave: 'previsto', titulo: 'Total previsto en GoCardless', n: r.cobros, clientes: clientesDe(conCargo), cent: r.gcCent, principal: true, texto: 'Cuotas + fuera de cuota.' },
    { clave: 'fuera', titulo: 'Dejados fuera este mes', n: deFuera.reduce((t, x) => t + (x.gcCent === null ? 0 : x.cobrosGc ?? 1), 0), clientes: fueraClientes, cent: -fueraCent, principal: true, texto: fueraClientes ? 'Clientes que alguien dejó fuera con su motivo: no entran en el cobro de Sumied ni se les factura.' : 'Nadie dejado fuera.' },
    { clave: 'a_cobrar', titulo: 'Total a cobrar y facturar', n: r.cobros - deFuera.reduce((t, x) => t + (x.gcCent === null ? 0 : x.cobrosGc ?? 1), 0), clientes: clientesDe(conCargo.filter((x) => !estaFuera(x))), cent: aCobrar, principal: true, texto: 'Una factura por cada cobro confirmado, por el mismo importe.' },
    { clave: 'sin_ficha', titulo: 'Sin ficha en Sumied', n: r.sinFicha, cent: r.sinFichaCent, principal: false, texto: r.sinFicha ? 'GoCardless los cobra, pero no se pueden facturar hasta crear su ficha.' : 'Todos los cobros tienen ficha.' },
    { clave: 'diferencias', titulo: 'Diferencias con GoCardless', n: r.distintas, cent: r.distintasCent, principal: false, texto: r.distintas ? 'Cuotas en las que Sumied y GoCardless no dicen lo mismo: se arreglan antes de aprobar.' : 'Sumied y GoCardless coinciden al céntimo.' },
    { clave: 'solo_sumied', titulo: 'Cuotas que GoCardless no cobra este mes', n: soloSumied.length, cent: soloSumied.reduce((t, x) => t + (x.sumiedCent ?? 0), 0), principal: false, texto: 'Están en Sumied pero no tienen cargo este mes (anuales de otro mes, pausadas o canceladas).' },
  ]
  // PREV5 · Si cobra Sumied, no se compara con las suscripciones: se dice cuánto está ya cargado, a quién le falta y qué cargo sobra.
  if (va) {
    const textos: Partial<Record<Casilla['clave'], Partial<Casilla>>> = {
      cuotas: { texto: 'Lo que cobra Sumied por las cuotas, tal como se aprueba.' }, sueltos: { texto: 'Cargos sueltos de GoCardless y trabajos extra de Sumied.' }, previsto: { titulo: 'Total previsto' },
    }
    for (const c of casillas) Object.assign(c, textos[c.clave])
    casillas.splice(casillas.findIndex((c) => c.clave === 'diferencias'), 2,
      { clave: 'cargado', titulo: 'Sumied ha ordenado cobrar', n: va.ordenados.length, cent: va.ordenadoCent, principal: false, texto: 'Clientes con su orden de cobro ya dada: es lo que se va a intentar cobrar.' },
      { clave: 'faltan', titulo: 'Órdenes por dar', n: va.faltan.length, cent: suma(va.faltan), principal: false, texto: va.faltan.length ? va.faltan.map((x) => x.cliente).join(', ') : 'No queda ninguna.' },
      ...(va.sobran.length ? [{ clave: 'sobran' as const, titulo: 'Órdenes que no están en el cobro de ahora', n: va.sobran.length, cent: suma(va.sobran), principal: false, texto: va.sobran.map((x) => x.cliente).join(', ') }] : []))
  }
  if (anterior) {
    casillas.push(
      { clave: 'anterior', titulo: `GoCardless en ${anterior.mes}`, n: anterior.cargos, cent: anterior.cent, principal: false, texto: `${anterior.deCuotas} cargos de cuotas (${eur(anterior.deCuotasCent)}) y ${anterior.cargos - anterior.deCuotas} sueltos.` },
      { clave: 'variacion', titulo: 'Diferencia con el mes anterior', n: r.cobros - anterior.cargos, cent: r.gcCent - anterior.cent, principal: false, texto: 'Previsto este mes menos lo que GoCardless intentó cobrar el mes anterior.' },
    )
  }

  const porCliente = new Map<string, FilaCuota[]>()
  for (const x of filas) {
    const k = x.clienteId ?? `gc:${x.gcClienteId ?? x.cliente}`
    porCliente.set(k, [...(porCliente.get(k) ?? []), x])
  }
  const clientes: ClientePrevisto[] = [...porCliente.values()].map((fs) => {
    const c = fs.filter((x) => !fueraDeCuota(x.estado))
    const s = fs.filter((x) => fueraDeCuota(x.estado))
    const peor = ORDEN.find((e) => fs.some((x) => x.estado === e)) ?? 'cuadra'
    const fechas = fs.map((x) => x.fecha).filter((x): x is string => !!x).sort()
    const p = fs[0]
    return {
      cliente: p.cliente, nif: p.nif, codigo: p.codigo,
      cuotas: c.reduce((t, x) => t + (x.gcCent === null ? 0 : x.cobrosGc ?? 1), 0), cuotasCent: c.reduce((t, x) => t + (x.gcCent ?? 0), 0),
      sueltos: s.length, sueltosCent: s.reduce((t, x) => t + (x.gcCent ?? 0), 0),
      gcCent: fs.reduce((t, x) => t + (x.gcCent ?? 0), 0), sumiedCent: fs.reduce((t, x) => t + (x.sumiedCent ?? 0), 0), difCent: fs.reduce((t, x) => t + x.difCent, 0),
      estado: ESTADO_EN_PALABRAS[peor], fuera: (p.clienteId && motivoDe.get(p.clienteId)) || null, primera: fechas[0] ?? null,
    }
  }).sort((a, b) => a.cliente.localeCompare(b.cliente, 'es'))

  const frases = [
    `${va ? 'El cobro es de' : 'Se cobrarán'} ${eur(aCobrar)}${va ? '' : ' por GoCardless'} en ${mesTexto}: ${eur(cuotasCent)} de cuotas y ${eur(r.sueltosCent)} fuera de cuota${fueraCent ? `, sin ${eur(fueraCent)} de ${fueraClientes} ${fueraClientes === 1 ? 'cliente dejado' : 'clientes dejados'} fuera` : ''}.`,
    'Cada cobro confirmado se factura por el mismo importe.',
    ...(va ? [
`Sumied ha ordenado cobrar ${eur(va.ordenadoCent)} a ${va.ordenados.length} clientes${va.faltan.length ? `; quedan órdenes por dar por ${eur(suma(va.faltan))}: ${va.faltan.map((x) => `${x.cliente} (${eur(x.cent)}, ${x.porque})`).join('; ')}` : '. No queda ninguna orden por dar'}.`,
      ...(va.sobran.length ? [`OJO: hay órdenes ya dadas que no están en el cobro de ahora: ${va.sobran.map((x) => `${x.cliente} (${eur(x.cent)}, ${x.porque})`).join('; ')}.`] : []),
      ...(r.distintas ? [`OJO: ${r.distintas} ${r.distintas === 1 ? 'cuota no cuadra' : 'cuotas no cuadran'} con GoCardless (${eur(r.distintasCent)}).`] : []),
    ] : [r.distintas ? `OJO: ${r.distintas} ${r.distintas === 1 ? 'cuota no cuadra' : 'cuotas no cuadran'} con GoCardless (${eur(r.distintasCent)}).` : 'Sumied y GoCardless coinciden al céntimo.']),
    ...(r.sinFicha ? [`OJO: ${r.sinFicha} ${r.sinFicha === 1 ? 'cobro sin ficha' : 'cobros sin ficha'} en Sumied (${eur(r.sinFichaCent)}): no se pueden facturar hasta crearla.`] : []),
  ]
  return { casillas, clientes, frases }
}

type Celda = string | number | null
const e2 = (c: number | null) => (c === null ? null : c / 100)

/** Las tres hojas del Excel: Resumen (frases y casillas), Por cliente y Por cuota. */
export function hojasExcelPrevisto(inf: InformePrevisto, filas: readonly FilaCuota[], fuera: readonly { partyId: string; motivo: string }[], empresa: string, mesTexto: string): { nombre: string; filas: Celda[][] }[] {
  const motivoDe = new Map(fuera.map((x) => [x.partyId, x.motivo]))
  const resumen: Celda[][] = [
    [`Lo previsto a cobrar y facturar · ${empresa} · ${mesTexto}`],
    ...inf.frases.map((f) => [f]),
    [],
    ['Casilla', 'Nº', 'Importe (€)', 'Qué significa'],
    ...inf.casillas.map((c) => [c.titulo, c.n, c.cent / 100, c.texto]),
  ]
  const tot = inf.clientes.reduce((t, c) => ({ cu: t.cu + c.cuotas, cc: t.cc + c.cuotasCent, s: t.s + c.sueltos, sc: t.sc + c.sueltosCent, g: t.g + c.gcCent, su: t.su + c.sumiedCent, d: t.d + c.difCent }), { cu: 0, cc: 0, s: 0, sc: 0, g: 0, su: 0, d: 0 })
  const porCliente: Celda[][] = [
    ['Cliente', 'NIF', 'Código', 'Primer cobro', 'Nº cuotas', 'Cuotas (€)', 'Nº fuera de cuota', 'Fuera de cuota (€)', 'Total GoCardless (€)', 'Cobraría Sumied (€)', 'Diferencia (€)', 'Estado', 'Dejado fuera (motivo)'],
    ...inf.clientes.map((c) => [c.cliente, c.nif, c.codigo, c.primera, c.cuotas, c.cuotasCent / 100, c.sueltos, c.sueltosCent / 100, c.gcCent / 100, c.sumiedCent / 100, c.difCent / 100, c.estado, c.fuera]),
    [`TOTAL · ${inf.clientes.length} clientes`, null, null, null, tot.cu, tot.cc / 100, tot.s, tot.sc / 100, tot.g / 100, tot.su / 100, tot.d / 100, null, null],
  ]
  const porCuota: Celda[][] = [
    ['Fecha de cobro', 'Cliente', 'NIF', 'Código', 'Tipo', 'Concepto', 'Nº cargos', 'Base (€)', 'Cobraría Sumied (€)', 'Cobrará GoCardless (€)', 'Diferencia (€)', 'Estado', 'Id GoCardless', 'Por qué no cobra este mes', 'Dejado fuera (motivo)'],
    ...filas.map((x) => [x.fecha, x.cliente, x.nif, x.codigo, x.figura, x.concepto, x.gcCent === null ? 0 : x.cobrosGc ?? 1, e2(x.baseCent), e2(x.sumiedCent), e2(x.gcCent), x.difCent / 100,
      ESTADO_EN_PALABRAS[x.estado], x.gcClienteId, x.motivo, (x.clienteId && motivoDe.get(x.clienteId)) || null]),
  ]
  return [{ nombre: 'Resumen', filas: resumen }, { nombre: 'Por cliente', filas: porCliente }, { nombre: 'Por cuota', filas: porCuota }]
}

export const nombreInforme = (empresa: string, mes: string, ext: 'xlsx' | 'pdf') =>
  `previsto_${empresa.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '')}_${mes}.${ext}`

// src/modules/conta/renta/prerenta/ingresos.ts
//
// REN13 (25/12) · Lo que una persona declara y no sale de sus libros: sueldos, bancos, casas, ventas, planes y lo demás, por apartados y sin
// casillas. Se guarda en los datos de cada declarante (conta_renta_persona.datos.ingresos), en céntimos, y aquí se convierte en lo que pide el
// motor. `visto`: alguien ha dado el apartado por completo, tenga algo o no; mientras no, la pre-renta lo pide. Sin red ni pantalla.
import type { Casillas, Datos, ReduccionAlquiler } from '@/modules/conta/renta/motor/calcular'
import type { Pendiente } from '@/modules/conta/renta/motor/arrastres'

export type Apartado = 'trabajo' | 'bancos' | 'casas' | 'ventas' | 'planes' | 'otros'
export type Fila = Record<string, number | string>
export type ListaDe = 'pagadores' | 'casas' | 'ventas' | 'hijos' | 'pendientes'
export interface Ingresos {
  visto: Partial<Record<Apartado, true>>
  /** Importes sueltos y marcas (1). */
  sueltos: Record<string, number>
  listas: Partial<Record<ListaDe, Fila[]>>
  /** Lo que no cabe en ningún apartado, en palabras: con algo escrito no hay resultado. */
  aparte: string
}
export const SIN_INGRESOS: Ingresos = { visto: {}, sueltos: {}, listas: {}, aparte: '' }

export interface CampoIngreso {
  clave: string; texto: string; ayuda?: string
  tipo: 'euros' | 'numero' | 'si' | 'opcion' | 'fecha' | 'texto'
  /** De un texto: cómo tiene que ser, y qué se dice si no lo es. */
  forma?: { es: RegExp; mal: string }
  opciones?: readonly { valor: string; texto: string }[]
  /** Las opciones que solo valen desde un ejercicio. */
  opcionesDesde?: { ejercicio: number; es: (valor: string) => boolean }
  /** De un número: lo más que puede valer, y lo que vale si no se escribe. */
  maximo?: number; defecto?: number
  /** Sin él no se guarda la fila. */
  obligatorio?: true
  /** En una lista: solo se pregunta si la fila es de estas clases. */
  si?: { campo: string; valores: readonly string[] }
}
export interface DefLista { clave: ListaDe; uno: string; anadir: string; campos: readonly CampoIngreso[] }
export interface DefApartado { clave: Apartado; titulo: string; ayuda?: string; falta: string; lista?: DefLista; sueltos: readonly CampoIngreso[] }

const e = (clave: string, texto: string, mas: Partial<CampoIngreso> = {}): CampoIngreso => ({ clave, texto, tipo: 'euros', ...mas })
const o = (...xs: [string, string][]) => xs.map(([valor, texto]) => ({ valor, texto }))
const ALQUILADA = { campo: 'uso', valores: ['alquilada'] }, VACIA = { campo: 'uso', valores: ['disposicion'] }
/** Lo que solo hace falta para presentarla: sin ello se calcula igual, y al presentar se pide. */
const PARA_PRESENTAR = 'Hace falta para presentarla'
const REFERENCIA = { clave: 'referencia', texto: 'Referencia catastral', tipo: 'texto', ayuda: PARA_PRESENTAR, forma: { es: /^[0-9A-Z]{20}$/, mal: 'son 20 letras y números, como en el recibo del IBI' } } as const satisfies CampoIngreso
const DE_CASA = { campo: 'clase', valores: ['inmueble'] }
const DE_LOS_DOS: CampoIngreso = { clave: 'conyuge', texto: 'El resto es de su cónyuge', tipo: 'si', ayuda: 'Se apunta solo aquí: en el cónyuge entra sola' }
const PARTE: CampoIngreso = { clave: 'parte', texto: 'Qué parte es suya (%)', tipo: 'numero', maximo: 100, defecto: 100, ayuda: 'Los importes se escriben enteros' }

export const APARTADOS: readonly DefApartado[] = [
  {
    clave: 'trabajo', titulo: 'Sueldos, pensiones y paro', ayuda: 'Del certificado de cada pagador.', falta: 'Sueldos, pensiones y paro',
    lista: { clave: 'pagadores', uno: 'Pagador', anadir: 'Añadir pagador', campos: [
      { clave: 'clase', texto: 'Qué es', tipo: 'opcion', opciones: o(['sueldo', 'Sueldo'], ['pension', 'Pensión'], ['paro', 'Paro u otra prestación']) },
      e('integro', 'Importe íntegro', { obligatorio: true }), e('retencion', 'Retenciones'), e('seguridadSocial', 'Seguridad Social'),
      e('especie', 'En especie', { ayuda: 'Con el ingreso a cuenta que no le han cobrado' }), e('reduccion', 'Reducciones del certificado', { ayuda: 'Por atrasos o indemnizaciones: el importe que ya viene calculado' }),
    ] },
    sueltos: [e('sindicato', 'Cuota del sindicato'), e('colegio', 'Colegio profesional obligatorio'), e('defensa', 'Abogado contra la empresa'),
      { clave: 'mudanza', texto: 'Estaba en paro y se mudó de municipio por un trabajo', tipo: 'si', ayuda: 'Este año o el anterior' }],
  },
  {
    clave: 'bancos', titulo: 'Bancos, dividendos y seguros', falta: 'Bancos, dividendos y seguros',
    sueltos: [e('intereses', 'Intereses de cuentas y depósitos'), e('dividendos', 'Dividendos'), e('otrosAhorro', 'Seguros de ahorro, letras y bonos', { ayuda: 'Lo ganado, no lo cobrado' }), e('gastosValores', 'Gastos de administrar valores'), e('retencionBancos', 'Retenciones de todo ello')],
  },
  {
    clave: 'casas', titulo: 'Casas y alquileres', ayuda: 'Todas menos la vivienda en la que vive.', falta: 'Casas y alquileres',
    lista: { clave: 'casas', uno: 'Casa o local', anadir: 'Añadir casa o local', campos: [
      { clave: 'uso', texto: 'Cómo está', tipo: 'opcion', opciones: o(['disposicion', 'Vacía o para su uso'], ['alquilada', 'Alquilada']) },
      PARTE, DE_LOS_DOS,
      e('catastral', 'Valor catastral', { si: VACIA, obligatorio: true }), { clave: 'dias', texto: 'Días del año así', tipo: 'numero', maximo: 366, defecto: 365, si: VACIA },
      { clave: 'antiguo', texto: 'Su municipio no ha revisado los valores catastrales desde 2012', tipo: 'si', ayuda: 'Se imputa el 2 % en vez del 1,1 %. Lo dice el recibo del IBI', si: VACIA },
      e('alquiler', 'Alquiler cobrado', { si: ALQUILADA, obligatorio: true }), e('gastos', 'Gastos', { si: ALQUILADA, ayuda: 'IBI, comunidad, seguro, suministros…' }),
      e('interesesYReparaciones', 'Intereses y reparaciones', { si: ALQUILADA, ayuda: 'Hasta lo cobrado; el resto queda para otros años' }),
      e('construccion', 'Valor para amortizar', { si: ALQUILADA, ayuda: 'Lo que costó la construcción, sin el suelo, o su valor catastral si es mayor. Se resta el 3 %, por los días alquilada' }),
      { clave: 'diasAlquilada', texto: 'Días alquilada', tipo: 'numero', maximo: 366, defecto: 365, si: ALQUILADA },
      { clave: 'reduccion', texto: 'Reducción', tipo: 'opcion', si: ALQUILADA, opcionesDesde: { ejercicio: 2026, es: (v) => v.endsWith('n') }, opciones: o(
        ['0', 'Ninguna: no es la vivienda del inquilino'], ['60', '60 %: contrato anterior al 26/05/2023'], ['50', '50 %: contrato entre el 26/05/2023 y el 30/11/2026'],
        ['60r', '60 %: rehabilitada en los dos años anteriores'], ['70', '70 %: joven en zona tensionada, o alquiler social'], ['90', '90 %: zona tensionada y más de un 5 % más barata'],
        ...[100, 95, 90, 85, 80, 70, 60, 50, 40, 30, 25, 20, 15].map((n): [string, string] => [`${n}n`, `${n} %: contrato o prórroga desde el 01/12/2026`])) },
      e('retencionAlquiler', 'Retenciones del inquilino', { si: ALQUILADA }),
      { ...REFERENCIA, si: ALQUILADA }, { clave: 'contrato', texto: 'Fecha del contrato', tipo: 'fecha', ayuda: PARA_PRESENTAR, si: ALQUILADA },
      { clave: 'inquilinos', texto: 'NIF de los inquilinos', tipo: 'texto', ayuda: 'Hace falta para presentarla. Si son varios, con comas', forma: { es: /^[XYZ\d]\d{7}[A-Z](,[XYZ\d]\d{7}[A-Z]){0,2}$/, mal: 'escribe hasta tres NIF, con comas' }, si: ALQUILADA },
      e('reparaciones', 'De los intereses y reparaciones, cuánto son reparaciones', { si: ALQUILADA, ayuda: PARA_PRESENTAR }),
    ] },
    sueltos: [],
  },
  {
    clave: 'ventas', titulo: 'Ventas de casas, acciones y fondos', falta: 'Ventas de casas, acciones, fondos o criptomonedas',
    lista: { clave: 'ventas', uno: 'Venta', anadir: 'Añadir venta', campos: [
      { clave: 'clase', texto: 'Qué vendió', tipo: 'opcion', opciones: o(['accion', 'Acciones en bolsa'], ['fondo', 'Fondos de inversión'], ['inmueble', 'Casa, local o terreno'], ['otro', 'Criptomonedas u otra cosa']) },
      PARTE, DE_LOS_DOS,
      e('venta', 'Precio de venta', { obligatorio: true, ayuda: 'Menos los gastos de vender' }), e('compra', 'Precio de compra', { ayuda: 'Más sus gastos y mejoras; menos la amortización si estuvo alquilada' }),
      e('retencionVenta', 'Retenciones'),
      { clave: 'nombre', texto: 'De qué empresa o qué moneda', tipo: 'texto', ayuda: PARA_PRESENTAR, si: { campo: 'clase', valores: ['accion', 'otro'] } },
      { clave: 'nif', texto: 'NIF del fondo', tipo: 'texto', ayuda: PARA_PRESENTAR, forma: { es: /^[A-Z0-9]{9}$/, mal: 'son nueve letras y números' }, si: { campo: 'clase', valores: ['fondo'] } },
      { ...REFERENCIA, si: DE_CASA }, { clave: 'comprada', texto: 'Cuándo la compró', tipo: 'fecha', ayuda: PARA_PRESENTAR, si: DE_CASA }, { clave: 'vendida', texto: 'Cuándo la vendió', tipo: 'fecha', ayuda: PARA_PRESENTAR, si: DE_CASA },
      { clave: 'exenta', texto: 'No paga', tipo: 'opcion', si: { campo: 'clase', valores: ['inmueble'] }, opciones: o(['', 'Sí paga'], ['mayor', 'Su vivienda habitual, con 65 años o más'], ['reinvierte', 'Su vivienda habitual, y lo gasta todo en otra']) },
      { clave: 'recompra', texto: 'Perdió y volvió a comprar lo mismo en dos meses', tipo: 'si', ayuda: 'Esa pérdida no cuenta todavía', si: { campo: 'clase', valores: ['accion', 'fondo'] } },
    ] },
    sueltos: [],
  },
  {
    clave: 'planes', titulo: 'Planes, donativos, vivienda e hijos pequeños', falta: 'Planes de pensiones, donativos, hipoteca anterior a 2013 e hijos menores de 3 años',
    lista: { clave: 'hijos', uno: 'Hijo menor de 3 años', anadir: 'Añadir hijo menor de 3 años', campos: [
      { clave: 'meses', texto: 'Meses con derecho a maternidad', tipo: 'numero', maximo: 12, obligatorio: true, ayuda: 'Se apunta en la madre, o en quien tenga el derecho' }, e('guarderia', 'Guardería, sin ayudas'),
      { clave: 'mesesGuarderia', texto: 'Meses completos de guardería', tipo: 'numero', maximo: 12 },
      { clave: 'alta', texto: 'Se dio de alta después de nacer y ha cotizado 30 días', tipo: 'si', ayuda: 'Son 150 € más, una sola vez' },
    ] },
    sueltos: [e('planPropio', 'Aportado a su plan de pensiones'), e('planEmpleo', 'Lo que pone al plan de pensiones de su empresa'), e('planEmpresa', 'Lo que pone la empresa en ese plan', { ayuda: 'Se suma al sueldo: no lo pongas también en el importe íntegro' }), e('planAutonomo', 'Aportado a un plan de empleo de autónomos'),
      e('donativos', 'Donativos a ONG y fundaciones'), { clave: 'donativosFieles', texto: 'Dona a la misma entidad desde hace tres años, y no menos cada año', tipo: 'si' },
      e('viviendaAntigua', 'Pagado por su vivienda, comprada antes de 2013', { ayuda: 'Capital, intereses y seguros de la hipoteca. Solo si ya se la deducía' }), e('maternidadCobrada', 'Maternidad cobrada por adelantado', { ayuda: 'Los 100 € al mes que ya le ingresa Hacienda' })],
  },
  {
    clave: 'otros', titulo: 'Ayudas, premios y años anteriores', falta: 'Ayudas, premios, comunidades de bienes y pérdidas de años anteriores',
    lista: { clave: 'pendientes', uno: 'De años anteriores', anadir: 'Añadir pérdida de otro año', campos: [
      { clave: 'clase', texto: 'Qué quedó pendiente', tipo: 'opcion', opciones: o(['perdida_ahorro', 'Pérdidas de ventas'], ['rcm_negativo', 'Pérdidas de bancos y seguros'], ['perdida_general', 'Otras pérdidas'], ['base_general_negativa', 'Base general negativa']) },
      { clave: 'ano', texto: 'De qué año', tipo: 'numero', maximo: 2100, obligatorio: true }, e('importe', 'Cuánto queda', { obligatorio: true }),
    ] },
    sueltos: [e('ayudas', 'Ayudas y subvenciones que tributan'), e('premios', 'Ganado en el juego'), e('perdidoJuego', 'Perdido en el juego'), e('retencionPremios', 'Retenciones de ayudas y premios'),
      e('atribuido', 'Lo que le toca de una comunidad de bienes', { ayuda: 'El rendimiento neto de alquileres o actividades' }), e('retencionAtribuido', 'Retenciones de la comunidad de bienes'),
      e('ingresosSinLibros', 'Autónomo: ingresos', { ayuda: 'En directa simplificada. Del cónyuge, también si sus libros están en Sumied' }), e('gastosSinLibros', 'Autónomo: gastos'),
      e('retencionSinLibros', 'Autónomo: retenciones'), e('pagosSinLibros', 'Autónomo: pagado con el 130')],
  },
]
/** Lo que Sumied no calcula: se dice en el cuadro, y escribirlo deja la renta sin cifra. */
export const QUE_VA_APARTE = 'Pensión a su ex o a sus hijos, venta de algo comprado antes de 1995, rentas del extranjero o módulos sin libros en Sumied.'

const objeto = (x: unknown): Record<string, unknown> => (x && typeof x === 'object' && !Array.isArray(x) ? x as Record<string, unknown> : {})
const entero = (x: unknown) => (typeof x === 'number' && Number.isInteger(x) && x >= 0 ? x : undefined)
const valor = (c: CampoIngreso, x: unknown): number | string | undefined =>
  c.tipo === 'fecha' ? (typeof x === 'string' && /^\d{4}-\d\d-\d\d$/.test(x) ? x : undefined)
    : c.tipo === 'texto' ? (typeof x === 'string' && x && (!c.forma || c.forma.es.test(x)) ? x.slice(0, 60) : undefined)
    : c.tipo === 'opcion' ? (c.opciones!.some((k) => k.valor === x) ? x as string : undefined) : c.tipo === 'si' ? (x === 1 ? 1 : undefined) : c.tipo === 'numero' ? (entero(x) !== undefined && (x as number) <= c.maximo! ? x as number : undefined) : entero(x)
export const sePregunta = (c: CampoIngreso, f: Fila) => !c.si || c.si.valores.includes(String(f[c.si.campo] ?? ''))
/** Las que se pueden elegir ese año; la que ya estaba puesta, siempre. */
export const opcionesDe = (c: CampoIngreso, ejercicio: number, puesta?: string) => (c.opciones ?? []).filter((x) => x.valor === puesta || !c.opcionesDesde || ejercicio >= c.opcionesDesde.ejercicio || !c.opcionesDesde.es(x.valor))
/** La fila de una lista, con lo que se elige puesto en su primera opción. */
export const filaNueva = (l: DefLista): Fila => Object.fromEntries(l.campos.flatMap((c) => (c.tipo === 'opcion' ? [[c.clave, c.opciones![0].valor]] : [])))

/** Lo guardado, sin fiarse de su forma. */
export function leerIngresos(x: unknown): Ingresos {
  const g = objeto(x), visto = objeto(g.visto), sueltos = objeto(g.sueltos), listas = objeto(g.listas)
  const r: Ingresos = { visto: {}, sueltos: {}, listas: {}, aparte: typeof g.aparte === 'string' ? g.aparte : '' }
  for (const a of APARTADOS) {
    if (visto[a.clave] === true) r.visto[a.clave] = true
    for (const c of a.sueltos) { const v = valor(c, sueltos[c.clave]); if (typeof v === 'number') r.sueltos[c.clave] = v }
    const l = a.lista, guardada = l && listas[l.clave]
    if (!l || !Array.isArray(guardada)) continue
    const filas = guardada.map((f) => {
      const de = objeto(f), fila = filaNueva(l)
      for (const c of l.campos) { const v = valor(c, de[c.clave]); if (v !== undefined) fila[c.clave] = v }
      return fila
    })
    if (filas.length) r.listas[l.clave] = filas
  }
  return r
}

const num = (f: Fila, k: string) => (typeof f[k] === 'number' ? f[k] as number : 0)
const txt = (f: Fila, k: string) => (typeof f[k] === 'string' && f[k] ? f[k] as string : undefined)

/** Lo primero que está mal, en palabras; null si se puede guardar. */
export function errorIngresos(x: Ingresos, ejercicio: number, conConyuge: boolean): string | null {
  for (const a of APARTADOS) {
    if (!a.lista) continue
    for (const [i, f] of (x.listas[a.lista.clave] ?? []).entries()) {
      const cual = `${a.lista.uno} ${i + 1}`
      for (const c of a.lista.campos) if (c.obligatorio && sePregunta(c, f) && f[c.clave] === undefined) return `${cual}: falta «${c.texto}».`
      if (f.parte === 0) return `${cual}: su parte no puede ser cero.`
      if (f.conyuge && (f.parte ?? 100) === 100) return `${cual}: si el resto es de su cónyuge, su parte tiene que ser menos del 100 %.`
      if (f.conyuge && !conConyuge) return `${cual}: apunta antes a su cónyuge en la familia.`
      if (a.clave === 'otros' && ((f.ano as number) >= ejercicio || (f.ano as number) < ejercicio - 4)) return `${cual}: solo valen los cuatro años anteriores a ${ejercicio}.`
      if (num(f, 'reparaciones') > num(f, 'interesesYReparaciones')) return `${cual}: las reparaciones no pueden pasar de «Intereses y reparaciones».`
      if (f.vendida && f.comprada && f.vendida < f.comprada) return `${cual}: la venta es anterior a la compra.`
      if (f.vendida && !String(f.vendida).startsWith(`${ejercicio}-`)) return `${cual}: solo van las ventas de ${ejercicio}.`
      if (f.guarderia && !f.mesesGuarderia) return `${cual}: di cuántos meses fue a la guardería.`
    }
  }
  return null
}

/** Cuántas cosas hay apuntadas en un apartado. */
export const cuantosDe = (x: Ingresos, a: DefApartado) => (a.lista ? x.listas[a.lista.clave]?.length ?? 0 : 0) + a.sueltos.filter((c) => x.sueltos[c.clave]).length
export const hayIngresos = (x: Ingresos | undefined) => !!x && (!!x.aparte.trim() || APARTADOS.some((a) => cuantosDe(x, a) > 0))
export const todoVisto = (x: Ingresos | undefined) => !!x && APARTADOS.every((a) => x.visto[a.clave])

const redondear = (x: number) => Math.round(x + 1e-9)

/** REN24 · De cada venta y de cada alquiler, por el orden en que los recibe el motor, lo que hace falta para presentarla. */
export interface VentaApuntada { nombre?: string; nif?: string; referencia?: string; comprada?: string; vendida?: string }
export interface AlquilerApuntado { referencia?: string; contrato?: string; inquilinos: string[]; dias: number; gastos: number; intereses: number; reparaciones: number }
export interface DelMotor { entrada: Casillas; datos: Partial<Datos>; donativos: number; notas: string[]; ventas: VentaApuntada[]; alquileres: AlquilerApuntado[] }

/** Las filas que le tocan de casas o de ventas: las suyas, y la otra parte de las que el cónyuge apuntó como de los dos. */
function repartidas(clave: 'casas' | 'ventas', suyo: Ingresos, delOtro: Ingresos | undefined): { f: Fila; parte: number; ref: string }[] {
  return [
    ...(suyo.listas[clave] ?? []).map((f, i) => ({ f, parte: (typeof f.parte === 'number' ? f.parte : 100) / 100, ref: `suya-${i + 1}` })),
    ...(delOtro?.listas[clave] ?? []).flatMap((f, i) => (f.conyuge ? [{ f, parte: (100 - (typeof f.parte === 'number' ? f.parte : 100)) / 100, ref: `del-conyuge-${i + 1}` }] : [])),
  ]
}

/** De lo apuntado a lo que pide el motor. `quien`: cómo se llama, para que las casas de cada uno no se confundan en la conjunta. */
export function ingresosParaElMotor(x: Ingresos, delOtro: Ingresos | undefined, p: { ejercicio: number; quien: string; discapacidad: number | null }): DelMotor {
  const s = (k: string) => x.sueltos[k] ?? 0
  const entrada: Casillas = {}, datos: Partial<Datos> = {}, notas: string[] = [], ventas: VentaApuntada[] = [], alquileres: AlquilerApuntado[] = []
  const pon = (k: string, v: number) => { if (v) entrada[k] = (entrada[k] ?? 0) + v }

  // ── Trabajo (arts. 17 a 19) ──
  const pagadores = x.listas.pagadores ?? [], total = (k: string) => pagadores.reduce((a, f) => a + num(f, k), 0)
  pon('0003', total('integro')); pon('0004', total('especie')); pon('0008', s('planEmpresa')); pon('0011', total('reduccion')); pon('0596', total('retencion'))
  pon('0013', total('seguridadSocial')); pon('0014', s('sindicato')); pon('0015', Math.min(s('colegio'), 500_00)); pon('0016', Math.min(s('defensa'), 300_00))
  const sueldo = pagadores.filter((f) => f.clase === 'sueldo').reduce((a, f) => a + num(f, 'integro') + num(f, 'especie'), 0)
  if (pagadores.length && !sueldo) datos.sinSueldo = true
  if (sueldo) {
    // Los gastos de más del art. 19.2.f, sin pasar entre todos de lo que queda del trabajo tras los otros 2.000 €.
    const grado = p.discapacidad ?? 0
    let cabe = Math.max(0, total('integro') + total('especie') + s('planEmpresa') - total('reduccion') - (entrada['0013'] ?? 0) - (entrada['0014'] ?? 0) - (entrada['0015'] ?? 0) - (entrada['0016'] ?? 0) - 2_000_00)
    if (x.sueltos.mudanza) { const v = Math.min(cabe, 2_000_00); pon('0020', v); cabe -= v }
    if (grado >= 33) { pon('0021', Math.min(cabe, grado >= 65 ? 7_750_00 : 3_500_00)); notas.push('Por trabajar con discapacidad se resta el gasto del art. 19.') }
  }

  // ── Bancos (art. 25) ──
  pon('0027', s('intereses')); pon('0029', s('dividendos')); pon('0031', s('otrosAhorro')); pon('0037', s('gastosValores')); pon('0597', s('retencionBancos'))

  // ── Casas (arts. 22, 23 y 85; el 1,1 %, con valores revisados desde 2012: DA 55.ª) ──
  for (const { f, parte, ref } of repartidas('casas', x, delOtro)) {
    const suyo = (k: string) => redondear(num(f, k) * parte)
    if (f.uso === 'alquilada') {
      const dias = typeof f.diasAlquilada === 'number' ? f.diasAlquilada : 365
      ;(datos.inmueblesAlquilados ??= []).push({
        ingresos: suyo('alquiler'), gastos: suyo('gastos'), financiacionReparacion: suyo('interesesYReparaciones'), baseAmortizacion: redondear((num(f, 'construccion') * parte * Math.min(dias, 365)) / 365),
        reduccion: Number.parseInt(String(f.reduccion), 10) as ReduccionAlquiler, referencia: `${p.quien}-${ref}`,
      })
      pon('0598', suyo('retencionAlquiler'))
      const reparaciones = suyo('reparaciones')
      alquileres.push({ referencia: txt(f, 'referencia'), contrato: txt(f, 'contrato'), inquilinos: txt(f, 'inquilinos')?.split(',') ?? [], dias: Math.min(365, dias), gastos: suyo('gastos'), intereses: suyo('interesesYReparaciones') - reparaciones, reparaciones })
    } else (datos.inmueblesImputados ??= []).push({ valorCatastral: suyo('catastral'), porcentaje: f.antiguo ? 2 : 1.1, dias: Math.min(365, typeof f.dias === 'number' ? f.dias : 365) })
  }

  // ── Ventas (arts. 33 a 38) ──
  for (const { f, parte } of repartidas('ventas', x, delOtro)) {
    pon('0603', redondear(num(f, 'retencionVenta') * parte))
    const venta = redondear(num(f, 'venta') * parte), compra = redondear(num(f, 'compra') * parte)
    if (f.clase === 'inmueble' && f.exenta && venta > compra) { notas.push(f.exenta === 'mayor' ? 'La ganancia de su vivienda habitual no paga: tiene 65 años o más.' : 'La ganancia de su vivienda habitual no paga: lo gasta todo en otra. Tiene dos años para hacerlo.'); continue }
    ;(datos.transmisiones ??= []).push({ tipo: f.clase as 'accion' | 'fondo' | 'inmueble' | 'otro', transmision: venta, adquisicion: compra, ...(f.recompra ? { noComputable: true } : {}) })
    ventas.push({ nombre: txt(f, 'nombre'), nif: txt(f, 'nif'), referencia: txt(f, 'referencia'), comprada: txt(f, 'comprada'), vendida: txt(f, 'vendida') })
  }

  // ── Planes, vivienda e hijos ──
  if (s('planPropio') || s('planEmpleo') || s('planEmpresa') || s('planAutonomo')) datos.previsionSocial = { propias: s('planPropio'), empresa: s('planEmpresa'), trabajadorEmpleo: s('planEmpleo'), autonomo: s('planAutonomo'), sueldoBruto: sueldo }
  if (s('viviendaAntigua')) datos.viviendaHabitual = [{ pagado: s('viviendaAntigua') }]
  const hijos = x.listas.hijos ?? []
  if (hijos.length) datos.maternidad = hijos.map((f) => ({ meses: num(f, 'meses'), ...(f.alta ? { alta: true } : {}), ...(num(f, 'guarderia') ? { guarderia: { gastos: num(f, 'guarderia'), meses: num(f, 'mesesGuarderia') } } : {}) }))
  pon('0612', s('maternidadCobrada'))

  // ── Lo demás ──
  if (s('ayudas') || s('premios')) datos.otrasGanancias = { ...(s('premios') ? { juego: { ganado: s('premios'), perdido: s('perdidoJuego') } } : {}), ...(s('ayudas') ? { demas: s('ayudas') } : {}) }
  pon('0603', s('retencionPremios')); pon('1605', s('atribuido')); pon('0600', s('retencionAtribuido'))
  if (s('ingresosSinLibros') || s('gastosSinLibros')) {
    datos.actividades = [{ casillas: { '0171': s('ingresosSinLibros'), '0217': s('gastosSinLibros') }, modalidad: 'simplificada' }]
    pon('0599', s('retencionSinLibros')); pon('0604', s('pagosSinLibros'))
  }
  const pendientes = x.listas.pendientes ?? []
  if (pendientes.length) datos.arrastres = pendientes.map((f): Pendiente => ({ tipo: f.clase as Pendiente['tipo'], ejercicioOrigen: num(f, 'ano'), importe: num(f, 'importe') })).filter((f) => f.importe > 0)
  return { entrada, datos, donativos: s('donativos'), notas, ventas, alquileres }
}

/** Art. 19 de la Ley 49/2002: el 80 % de los primeros 250 € y el 40 % del resto (45 % si repite), con la base hasta el 10 % de la liquidable (art. 69.1 LIRPF). */
export function deduccionDonativos(donado: number, fiel: boolean, baseLiquidable: number): number {
  const base = Math.min(donado, redondear(Math.max(0, baseLiquidable) / 10)), primeros = Math.min(base, 250_00)
  return redondear((primeros * 80) / 100) + redondear(((base - primeros) * (fiel ? 45 : 40)) / 100)
}

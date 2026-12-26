// src/modules/conta/renta/prerenta/modelo.ts
//
// REN4 · La pre-renta de un autónomo: de sus libros y de la familia apuntada en la mesa, un resultado APROXIMADO y lo que falta para el de
// verdad. Sin red ni pantalla (tests/unit/modules/conta/renta/prerenta.test.ts). Reglas de la casa:
//   · se calcula con el motor de Renta y las cifras de su ejercicio; si aún no están cargadas, con las últimas, y se dice;
//   · sin saber la comunidad no hay cifra: se dice por qué. En Ceuta y Melilla, la actividad cuenta como hecha allí;
//   · lo que no se sabe no se inventa: va a la lista de lo que falta. Ante la duda, lo que menos devuelve (los hijos, a medias).
import type { PagosDelAnio } from '@/modules/conta/estimacion/librosRenta'
import { entradaMotor, type ActividadRenta } from '@/modules/conta/estimacion/renta'
import { calcular, type Casillas, type Datos } from '@/modules/conta/renta/motor/calcular'
import { parametrosDe } from '@/modules/conta/renta/motor/parametros2026'
import type { CasaAnterior } from '@/modules/conta/renta/anterior/modelo100'
import { comunidadDe, MADRID, nombreComunidad } from '@/modules/conta/renta/mesa/comunidades'
import { calculaLasDe } from '@/modules/conta/renta/motor/deduccionesComunidad'
import { cuantosApuntados, NADA_APUNTADO, paraElMotor, parteDeLosHijos, type Apuntado } from './apuntado'
import { APARTADOS, deduccionDonativos, hayIngresos, ingresosParaElMotor, SIN_INGRESOS, todoVisto, type AlquilerApuntado, type VentaApuntada } from './ingresos'
import { armarConjunta, type Familiar, type Miembro } from '@/modules/conta/renta/motor/tributacion'
import type { ModulosDelAnio } from '@/modules/conta/estimacion/modulosRenta'
import { edadAlCierre, textoResultado, type Modalidad, type PersonaRenta } from '@/modules/conta/renta/mesa/modelo'

/** El primer ejercicio que se puede estimar: antes de 2025 las cifras eran otras. */
export const PRIMER_EJERCICIO = 2025
/** Los módulos, desde 2026: la tabla de 2025 no está cargada. */
export const PRIMERO_CON_MODULOS = 2026

export interface EmpresaPrerenta { actividades: readonly ActividadRenta[]; pagos: PagosDelAnio; /** Alguna actividad empezó ese año o el anterior. */ reciente: boolean; /** En módulos: sus actividades, del modelo 131. */ modulos?: ModulosDelAnio }
export interface EntradaPrerenta {
  ejercicio: number
  empresas: readonly EmpresaPrerenta[]
  familia: readonly PersonaRenta[]
  /** Cómo se va a presentar. Sin decirlo, individual. */
  modalidad?: Modalidad
  /** El código postal del domicilio fiscal: dice la comunidad si nadie la ha apuntado. */
  codigoPostal: string | null
  /** La provincia de su ficha o de la lista de ERP10: solo si no hay código postal. */
  provincia: string | null
  /** Las casas de su renta del año anterior, si está en Sumied; null: no se tiene. */
  casasAntes?: readonly CasaAnterior[] | null
  /** Hoy en Madrid, AAAA-MM-DD. */
  hoy: string
}
/** Lo que se guarda en conta_renta_prerenta.detalle. Importes en céntimos. */
export interface DetallePrerenta {
  porque: string | null
  rendimiento: number; cuota: number | null; retenciones: number; pagado: number; previsto4T: number | null
  /** Los 130 que no constan en Sumied y se han sacado de sus libros. */
  estimado?: number
  /** De las casas, como el año anterior: lo imputado y lo neto de los alquileres. */
  imputado?: number; alquileres?: number
  /** No hay ningún 130 del año en Sumied: la cifra no descuenta ningún pago, y se dice donde sale. */
  sin130: boolean
  /** El pago fraccionado que presenta, si no es el 130. */
  modelo?: '131'
  /** REN13 · De lo apuntado en «Ingresos»: lo del trabajo ya reducido, y lo que tributa como ahorro. */
  trabajo?: number; ahorro?: number
  /** Con lo del cónyuge: la suma de las dos individuales y la conjunta. */
  comparacion?: { individual: number; suya: number; /** Lo del cónyuge; null: está solo con los hijos. */ conyuge: number | null; conjunta: number }
  /** No falta nada: la cifra va con céntimos. */
  completa?: boolean
  faltan: string[]; notas: string[]
}
/** REN23 · Lo que recibió el motor y lo que devolvió, para el fichero oficial: tiene que salir de lo mismo que la cifra. */
export interface CalculoDeUno { entrada: Casillas; datos: Datos; resultado: Casillas; ventas?: VentaApuntada[]; alquileres?: AlquilerApuntado[] }
export interface CalculoPrerenta { suyo: CalculoDeUno; conyuge: CalculoDeUno | null; /** Lo que devolvió con la conjunta, solo si se presenta así. */ conjunta: Casillas | null; comunidad: string; /** Los hijos y los mayores que han contado, por el orden del motor. */ hijos: PersonaRenta[]; mayores: PersonaRenta[] }
export interface ResultadoPrerenta { resultado: number | null; reglas: number; detalle: DetallePrerenta; calculo?: CalculoPrerenta }

const enLista = (xs: readonly string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} y ${xs[xs.length - 1]}`)

/** La comunidad, y de dónde sale: la apuntada en su familia manda sobre su domicilio. `foral`: su domicilio está en el País Vasco o Navarra. */
export function dondeVive(familia: readonly PersonaRenta[], codigoPostal: string | null, provincia: string | null): { comunidad: string | null; apuntada: boolean; foral: boolean } {
  const c = familia.find((p) => p.papel === 'declarante')?.comunidad || null
  return { comunidad: c ?? comunidadDe(codigoPostal, provincia), apuntada: !!c, foral: !c && /^(01|20|31|48)\d{3}$/.test(codigoPostal?.trim() ?? '') }
}

/** Lo que sale de las casas del año anterior, solo las suyas. `sinCifra`: las que tenían importe y no se leyó. La vivienda habitual no cuenta aquí. */
export function deLasCasas(casas: readonly CasaAnterior[]): { imputado: number; alquileres: number; sinCifra: number } {
  const suyas = casas.filter((c) => !c.delConyuge)
  return {
    imputado: suyas.reduce((s, c) => s + (c.imputada ?? 0), 0), alquileres: suyas.reduce((s, c) => s + (c.neto ?? 0), 0),
    sinCifra: suyas.filter((c) => (c.uso === 'disposicion' && c.imputada == null) || (c.uso === 'alquilada' && c.neto == null)).length,
  }
}

const importe = (cents: number) => `${Math.round(cents / 100).toLocaleString('es-ES', { useGrouping: 'always' } as Intl.NumberFormatOptions)} €`

/** Varias entradas del motor en una: lo que cae en la misma casilla se suma. */
function sumadas(...xs: (Casillas | undefined)[]): Casillas {
  const r: Casillas = {}
  for (const x of xs) for (const [k, n] of Object.entries(x ?? {})) r[k] = (r[k] ?? 0) + n
  return r
}

export function calcularPrerenta(e: EntradaPrerenta): ResultadoPrerenta {
  const p = parametrosDe(e.ejercicio)
  const suma = (f: (x: EmpresaPrerenta) => number) => e.empresas.reduce((s, x) => s + f(x), 0)
  const actividades = e.empresas.flatMap((x) => x.actividades)
  const retenciones = suma((x) => x.pagos.retenciones), pagado = suma((x) => x.pagos.pagado), estimado = suma((x) => x.pagos.estimado)
  const previstos = e.empresas.flatMap((x) => (x.pagos.previsto4T == null ? [] : [x.pagos.previsto4T]))
  const previsto4T = previstos.length ? previstos.reduce((s, x) => s + x, 0) : null
  const yo = e.familia.find((x) => x.papel === 'declarante')
  const vive = dondeVive(e.familia, e.codigoPostal, e.provincia)
  const enCeutaOMelilla = vive.comunidad === 'ceuta' || vive.comunidad === 'melilla'

  // Lo apuntado en «Ingresos» (REN13). Con las casas apuntadas, las del año anterior ya no cuentan.
  const ing = yo?.ingresos ?? SIN_INGRESOS, conyuge = e.familia.find((x) => x.papel === 'conyuge' && !x.fallecimiento), delOtro = conyuge?.ingresos
  const suyos = ingresosParaElMotor(ing, delOtro, { ejercicio: e.ejercicio, quien: 'declarante', discapacidad: yo?.discapacidad ?? null })
  const casasApuntadas = !!ing.visto.casas || !!suyos.datos.inmueblesAlquilados || !!suyos.datos.inmueblesImputados
  const casas = e.casasAntes && !casasApuntadas ? deLasCasas(e.casasAntes) : null, antes = e.ejercicio - 1
  const completos = todoVisto(ing), losDos = !!conyuge && todoVisto(delOtro)

  // ── Lo que falta ──
  const faltan: string[] = [], notas: string[] = []
  if (e.hoy <= `${e.ejercicio}-12-31`) faltan.push(`Lo que quede por apuntar de ${e.ejercicio}`)
  const sin = [...new Set(e.empresas.flatMap((x) => x.pagos.sinPresentar))].sort()
  const deLibros = [...new Set(e.empresas.flatMap((x) => x.pagos.estimados))].sort(), casi = e.empresas.some((x) => x.pagos.casiTodoRetenido)
  const modelo = e.empresas.length && e.empresas.every((x) => x.pagos.modelo) ? '131' as const : undefined, m = modelo ?? '130'
  const sin130 = sin.length === 4 && !deLibros.length && !casi
  if (deLibros.length) faltan.push(`Comprobar lo pagado con el 130 del ${enLista(deLibros.map((t) => `${t}T`))}: no consta en Sumied y se cuenta lo que sale de sus libros`)
  else if (casi) notas.push('Casi todo lo que factura lleva retención, así que se supone que no presenta el 130.')
  else if (sin.length === 4) faltan.push(`Los ${m} de ${e.ejercicio}: no hay ninguno presentado en Sumied y no se cuenta ningún pago`)
  else if (sin.length) faltan.push(`Presentar el ${m} del ${enLista(sin.map((t) => `${t}T`))} de ${e.ejercicio}`)
  if (!yo?.nacimiento) faltan.push('Su fecha de nacimiento')
  if (e.familia.length < 2) { if (completos) notas.push('En su familia solo está el declarante: se calcula sin cónyuge, hijos ni mayores a cargo.'); else faltan.push('Si tiene cónyuge, hijos o mayores a cargo') }
  for (const a of APARTADOS) if (!ing.visto[a.clave] && !(a.clave === 'casas' && casas)) faltan.push(a.falta)
  const apuntado = yo?.renta ?? NADA_APUNTADO
  // Las bases de la familia que piden algunas deducciones salen de lo del cónyuge, si está todo y nadie las ha escrito.
  const conBases = (a: Apuntado, bases: () => number | null): Apuntado => { const n = losDos && a.importes.otrasBases == null ? bases() : null; return n == null ? a : { ...a, importes: { ...a.importes, otrasBases: n } } }
  const delConyuge = losDos ? ingresosParaElMotor(delOtro!, ing, { ejercicio: e.ejercicio, quien: 'conyuge', discapacidad: conyuge!.discapacidad }) : null
  const edadDe = (x: PersonaRenta | undefined) => (x && edadAlCierre(x.nacimiento, e.ejercicio)) ?? 40
  const basesDe = (entrada: Casillas, datos: Partial<Datos>, x: PersonaRenta | undefined): number | null => {
    try { const c = calcular(entrada, { edad: edadDe(x), ccaa: 'MADRID', ...datos }, p).casillas; return Math.max(0, c['0435'] ?? 0) + (c['0460'] ?? 0) } catch { return null }
  }
  const delMotor = paraElMotor(conBases(apuntado, () => basesDe(delConyuge!.entrada, delConyuge!.datos, conyuge)), e.familia, vive.comunidad, p)
  if (!cuantosApuntados(apuntado) && completos) notas.push('No hay ninguna deducción apuntada en «Deducciones».')
  else if (!cuantosApuntados(apuntado)) faltan.push('Sus deducciones: apúntalas en «Deducciones», más abajo')
  faltan.push(...delMotor.faltan)

  if (casas && (casas.imputado || casas.alquileres || casas.sinCifra)) faltan.push(`Confirmar que sus casas y alquileres siguen como en ${antes}`)
  if (casas?.sinCifra) faltan.push(`${casas.sinCifra === 1 ? 'Una casa de su renta' : `${casas.sinCifra} casas de su renta`} de ${antes} sin importe leído: no se ${casas.sinCifra === 1 ? 'cuenta' : 'cuentan'}`)

  // ── Lo que se ha supuesto ──
  if (casas?.imputado) notas.push(`Sus otras casas cuentan como en ${antes}: ${importe(casas.imputado)} de renta imputada.`)
  if (casas?.alquileres) notas.push(`Sus alquileres cuentan como en ${antes}: ${importe(casas.alquileres)} netos.`)
  if (previsto4T) notas.push('El 130 del 4T no está presentado: se cuenta lo que saldría hoy.')
  if (!vive.apuntada && vive.comunidad) notas.push(`Se toma ${nombreComunidad(vive.comunidad)} por su domicilio fiscal.`)
  if (vive.comunidad && vive.comunidad !== MADRID && !enCeutaOMelilla && !calculaLasDe(vive.comunidad, p.ejercicio) && !apuntado.importes.deduccionesDeSuComunidad) faltan.push(`Las deducciones propias de ${nombreComunidad(vive.comunidad)}: no se cuentan`)
  if (enCeutaOMelilla) notas.push(`Su actividad cuenta como hecha en ${nombreComunidad(vive.comunidad!)}, con su deducción del ${p.ceutaMelilla} %.`)
  if (!yo?.nacimiento) notas.push('Sin su edad, se calcula como si tuviera menos de 65 años.')
  const hijos = e.familia.filter((x) => x.papel === 'descendiente')
  const conEdad = hijos.flatMap((x) => { const n = edadAlCierre(x.nacimiento, e.ejercicio); const grado = (x.discapacidad ?? 0) >= 33 ? x.discapacidad! : undefined; return n != null && n >= 0 && (n < 25 || grado) && !x.fallecimiento ? [{ edad: n, nacimiento: x.nacimiento, ...(grado ? { grado } : {}) }] : [] })
  const hijosQueCuentan = hijos.filter((x) => { const n = edadAlCierre(x.nacimiento, e.ejercicio); return n != null && n >= 0 && (n < 25 || (x.discapacidad ?? 0) >= 33) && !x.fallecimiento })
  const parte = parteDeLosHijos(apuntado, e.familia)
  if (conEdad.length) notas.push(parte === 1 ? 'Los hijos menores de 25 años, o con discapacidad, cuentan enteros: está solo con ellos.' : 'Los hijos menores de 25 años, o con discapacidad, cuentan a medias con el otro progenitor.')
  if (hijos.some((x) => !x.nacimiento)) faltan.push('La fecha de nacimiento de algún hijo: sin ella no cuenta')
  // Solo los que dan derecho al mínimo: 65 años, o una discapacidad del 33 % a cualquier edad.
  const mayores = e.familia.filter((x) => x.papel === 'ascendiente' && !x.fallecimiento)
  const aCargo = mayores.flatMap((x) => { const n = edadAlCierre(x.nacimiento, e.ejercicio), grado = (x.discapacidad ?? 0) >= 33 ? x.discapacidad! : undefined; return n != null && (n >= 65 || grado) ? [{ edad: n, ...(grado ? { grado } : {}) }] : [] })
  const mayoresQueCuentan = mayores.filter((x) => { const n = edadAlCierre(x.nacimiento, e.ejercicio); return n != null && (n >= 65 || (x.discapacidad ?? 0) >= 33) })
  if (aCargo.length) notas.push('Los mayores a cargo cuentan enteros: si los declara también otro hijo o el cónyuge, van a medias.')
  if (mayores.some((x) => !x.nacimiento)) faltan.push('La fecha de nacimiento de algún mayor a cargo: sin ella no cuenta')
  if (e.familia.some((x) => x.papel !== 'conyuge' && (x.discapacidad ?? 0) >= 33)) notas.push('La discapacidad cuenta en los mínimos.')
  if (hijos.some((x) => (x.discapacidad ?? 0) >= 33)) faltan.push('Si le corresponde la deducción por hijo con discapacidad a cargo (hasta 1.200 € al año)')
  if (conEdad.length > 2 && !apuntado.numerosa) faltan.push('Si tiene título de familia numerosa: son 1.200 € al año o más, y no se cuentan')
  if (conyuge && !losDos) faltan.push('Los ingresos de su cónyuge: sin ellos no se puede comparar con la conjunta')
  if (conyuge && losDos && !conyuge.nacimiento) faltan.push('La fecha de nacimiento de su cónyuge')
  notas.push(...suyos.notas)
  if (e.empresas.some((x) => x.reciente)) notas.push('Empezó hace poco: si le toca la reducción por inicio de actividad, saldrá mejor.')
  if (e.ejercicio !== p.ejercicio) notas.push(`Con las cifras de ${p.ejercicio}: las de ${e.ejercicio} aún no están cargadas.`)

  notas.push(...delMotor.notas, ...e.empresas.flatMap((x) => x.modulos?.notas ?? []))

  if (apuntado.agrarias.length && !e.empresas.some((x) => x.modulos)) notas.push('Lo apuntado del campo en módulos no cuenta: su actividad va por estimación directa, con sus libros.')
  if (apuntado.agrarias.length && e.empresas.some((x) => x.modulos)) notas.push('Lo del campo, con los índices y las reducciones de 2026 y lo apuntado en «Quiosco o campo».')

  if (enCeutaOMelilla && (suyos.entrada['0003'] || suyos.entrada['0004'])) faltan.push(`Si trabaja en ${nombreComunidad(vive.comunidad!)}: su sueldo no cuenta todavía en la deducción de allí`)

  // ── El cálculo ──
  const base = { rendimiento: 0, cuota: null as number | null, retenciones, pagado, previsto4T, estimado, imputado: casas?.imputado ?? 0, alquileres: casas?.alquileres ?? 0, sin130, ...(modelo ? { modelo } : {}), faltan, notas }
  const nada = (porque: string, rendimiento = actividades.reduce((s, a) => s + (a.casillas['0224'] ?? 0), 0)): ResultadoPrerenta => ({ resultado: null, reglas: p.ejercicio, detalle: { ...base, porque, rendimiento } })
  if (vive.foral) return nada('Su domicilio fiscal está en el País Vasco o Navarra, que tienen su propia renta. Si vive en otra comunidad, apúntala en su familia.')
  if (!vive.comunidad) return nada('No se sabe en qué comunidad vive. Apúntala en su familia y vuelve a calcular.')
  if (yo?.fallecimiento) return nada('Consta un fallecimiento: esa renta se hace a mano.')
  if (ing.aparte.trim()) return nada(`Tiene algo que Sumied no calcula: «${ing.aparte.trim()}». Esa renta se hace a mano.`)
  const { actividades: sinLibros = [], ...losDatos } = suyos.datos
  const [primera, ...resto] = actividades
  const modulos = e.empresas.flatMap((x) => x.modulos?.actividades ?? []), faltas = e.empresas.flatMap((x) => x.modulos?.faltas ?? [])
  if (faltas.length) return nada(`En módulos. ${faltas.join(' ')}`)
  // Lo del campo cuenta una vez, y solo si está en módulos: en directa sale de sus libros.
  const agrarias = e.empresas.some((x) => x.modulos) ? apuntado.agrarias : []
  if (!primera && !modulos.length && !agrarias.length && !hayIngresos(ing) && !hayIngresos(delOtro)) return nada('No hay ingresos ni gastos que calcular.')
  // Sin libros en Sumied, la actividad que se ha escrito a mano es la primera.
  const propia = primera ? { casillas: entradaMotor(primera), modalidad: primera.modalidad } : sinLibros[0]
  const demas = [...resto.map((a) => ({ casillas: entradaMotor(a), modalidad: a.modalidad })), ...(primera ? sinLibros : sinLibros.slice(1))]
  const entrada = sumadas(propia?.casillas, delMotor.entrada, { '0599': retenciones, '0604': pagado + estimado + (previsto4T ?? 0) }, casas?.imputado ? { '0155': casas.imputado } : {}, casas?.alquileres ? { '0156': casas.alquileres } : {}, suyos.entrada)
  const mio: Miembro['datos'] = {
    ...(vive.comunidad === 'ceuta' ? { actividadEnCeuta: true } : {}),
    edad: edadDe(yo), ccaa: vive.comunidad.toUpperCase(), ...(propia?.modalidad ? { modalidad: propia.modalidad } : {}), ...delMotor.datos, ...losDatos,
    ...(modulos.length ? { modulos: modulos.map((x) => ({ ...x, ceuta: vive.comunidad === 'ceuta' })) } : {}),
    ...(agrarias.length ? { agrarias } : {}),
    ...((yo?.discapacidad ?? 0) >= 33 ? { discapacidad: { grado: yo!.discapacidad! } } : {}),
    ...(demas.length ? { actividades: demas } : {}),
  }
  const suParte = (n: number) => (conEdad.length ? { descendientes: conEdad.map((x) => ({ ...x, parte: n })) } : {})
  const datos: Datos = { ...mio, ...suParte(parte), ...(aCargo.length ? { ascendientes: aCargo } : {}) }
  /** Una declaración entera: los donativos y la deducción de Ceuta dependen de lo que sale en un primer cálculo. */
  const declarar = (en: Casillas, da: Datos, donado: number, fiel: boolean): Casillas => {
    const c = calcular(en, da, p).casillas
    const conCeuta: Datos = enCeutaOMelilla ? { ...da, ceutaMelilla: { zona: 'ceuta_melilla', general: (c['0235'] ?? 0) + (c['1484'] ?? 0) + (c['1560'] ?? 0) } } : da
    const donativos = donado ? deduccionDonativos(donado, fiel, (c['0505'] ?? 0) + (c['0510'] ?? 0)) : 0
    return donativos || enCeutaOMelilla ? calcular(sumadas(en, donativos ? { '0723': donativos } : {}), conCeuta, p).casillas : c
  }
  try {
    const c = declarar(entrada, datos, suyos.donativos, !!ing.sueltos.donativosFieles)
    const suya = c['0670'] ?? 0
    // ── La conjunta: con el cónyuge, si se sabe todo lo de los dos; o con los hijos menores, si está solo con ellos ──
    let comparacion: DetallePrerenta['comparacion'], conjunta: Casillas | null = null, calculoDelOtro: CalculoDeUno | null = null
    const solo = !conyuge && parte === 1 && conEdad.some((x) => x.edad < 18)
    if (((losDos && completos) || solo) && enCeutaOMelilla) notas.push('En Ceuta y Melilla, la comparación con la conjunta se hace a mano.')
    else if (losDos && delOtro!.aparte.trim()) notas.push(`Sin comparar con la conjunta: su cónyuge tiene algo que Sumied no calcula («${delOtro!.aparte.trim()}»).`)
    else if ((losDos && completos) || solo) {
      const hijosDe: Familiar[] = conEdad.map((x) => ({ ...x, de: 'ambos' })), mayoresDe: Familiar[] = aCargo.map((x) => ({ ...x, de: 0 }))
      const miembros: Miembro[] = [{ entrada, datos: mio }]
      let elOtro = 0
      if (conyuge && delConyuge) {
        const { actividades: suActividad, ...susDatos } = delConyuge.datos
        // Lo de los hijos también es suyo; lo demás apuntado en «Deducciones» es del declarante.
        const alReves = e.familia.map((x): PersonaRenta => (x === yo ? { ...x, papel: 'conyuge' } : x === conyuge ? { ...x, papel: 'declarante' } : x))
        const deLosHijos = paraElMotor(conBases({ ...NADA_APUNTADO, estudios: apuntado.estudios }, () => basesDe(entrada, mio, yo)), alReves, vive.comunidad, p)
        const suEntrada = sumadas(suActividad?.[0].casillas, delConyuge.entrada, deLosHijos.entrada)
        const suMiembro: Miembro['datos'] = { edad: edadDe(conyuge), ccaa: mio.ccaa, ...(suActividad ? { modalidad: 'simplificada' as const } : {}), ...deLosHijos.datos, ...susDatos, ...((conyuge.discapacidad ?? 0) >= 33 ? { discapacidad: { grado: conyuge.discapacidad! } } : {}) }
        miembros.push({ entrada: suEntrada, datos: suMiembro })
        const susDatosDelMotor: Datos = { ...suMiembro, ...suParte(parte) }, suResultado = declarar(suEntrada, susDatosDelMotor, delConyuge.donativos, !!delOtro!.sueltos.donativosFieles)
        elOtro = suResultado['0670'] ?? 0
        calculoDelOtro = { entrada: suEntrada, datos: susDatosDelMotor, resultado: suResultado, ventas: delConyuge.ventas, alquileres: delConyuge.alquileres }
      }
      const u = armarConjunta({ miembros: miembros as [Miembro] | [Miembro, Miembro], descendientes: hijosDe, ascendientes: mayoresDe }, p)
      if ('sinConjunta' in u) notas.push(`Sin comparar con la conjunta: ${u.sinConjunta}.`)
      else {
        const quienesDonan = [suyos.donativos ? !!ing.sueltos.donativosFieles : null, delConyuge?.donativos ? !!delOtro!.sueltos.donativosFieles : null].filter((x) => x != null)
        conjunta = declarar(u.entrada, u.datos, suyos.donativos + (delConyuge?.donativos ?? 0), quienesDonan.every(Boolean))
        const juntos = conjunta['0670'] ?? 0
        comparacion = { individual: suya + elOtro, suya, conyuge: conyuge ? elOtro : null, conjunta: juntos }
        if (juntos !== suya + elOtro) notas.push(`Sale mejor ${juntos < suya + elOtro ? 'la conjunta' : conyuge ? 'cada uno la suya' : 'la individual'}: ${importe(Math.abs(suya + elOtro - juntos))} de diferencia.`)
        if (conyuge && conEdad.length) notas.push('Para comparar, los hijos cuentan como de los dos.')
      }
    }
    const enConjunta = e.modalidad === 'conjunta'
    if (enConjunta && !conjunta) faltan.push('Se presenta conjunta y no se ha podido calcular: la cifra es la de su individual')
    const v = enConjunta && conjunta ? conjunta : c, de = (...k: string[]) => k.reduce((s, x) => s + (v[x] ?? 0), 0)
    return {
      resultado: v['0670'] ?? 0, reglas: p.ejercicio,
      calculo: { suyo: { entrada, datos, resultado: c, ventas: suyos.ventas, alquileres: suyos.alquileres }, conyuge: calculoDelOtro, conjunta: enConjunta ? conjunta : null, comunidad: vive.comunidad.toUpperCase(), hijos: hijosQueCuentan, mayores: mayoresQueCuentan },
      detalle: {
        ...base, porque: null, rendimiento: de('0231', '1482', '1558'), cuota: v['0595'] ?? 0, retenciones: de('0596', '0597', '0598', '0599', '0600', '0603'), imputado: de('0155'), alquileres: de('0156'),
        ...(v['0025'] ? { trabajo: v['0025'] } : {}), ...(v['0460'] ? { ahorro: v['0460'] } : {}), ...(comparacion ? { comparacion } : {}), ...(completos && !faltan.length ? { completa: true } : {}),
      },
    }
  } catch (x) { return nada((x as Error).message) }
}

/** «Aprox. a devolver 1.312 €»: sin céntimos, para que no parezca el resultado de verdad. Con todo apuntado, el de verdad. */
export function textoAproximado(cents: number | null, sin130 = false, modelo = '130', completa = false): string | null {
  if (cents == null) return null
  if (completa) return textoResultado(cents)
  const e = Math.round(cents / 100) * 100
  return `Aprox. ${textoResultado(e)!.toLowerCase().replace(/,00 €$/, ' €')}${sin130 ? `, sin contar ningún ${modelo}` : ''}`
}

// ── En bloque ──
/** Una fila de conta_renta_prerenta_candidatos: una por empresa de la persona. */
export interface FilaCandidato { cliente: string; nombre: string; company_id: string; regimen: string; codigo_postal: string | null; provincia: string | null; activo: boolean; declaracion_id: string | null; estado: string | null }
export interface CandidatoPrerenta { cliente: string; nombre: string; empresas: string[]; codigoPostal: string | null; provincia: string | null; activo: boolean; abierta: boolean; /** Las que van en módulos. */ enModulos: string[]; /** Su renta, si está abierta. */ declaracion?: string | null; /** Por qué no se puede; null si se puede. */ noSePuede: string | null }

export function porPersona(filas: readonly FilaCandidato[], ejercicio: number): CandidatoPrerenta[] {
  const m = new Map<string, FilaCandidato[]>()
  for (const f of filas) m.set(f.cliente, [...(m.get(f.cliente) ?? []), f])
  return [...m.values()].map((fs) => ({
    cliente: fs[0].cliente, nombre: fs[0].nombre, empresas: fs.map((f) => f.company_id), codigoPostal: fs.find((f) => f.codigo_postal)?.codigo_postal ?? null,
    provincia: fs.find((f) => f.provincia)?.provincia ?? null,
    activo: fs.some((f) => f.activo), abierta: !!fs[0].declaracion_id, declaracion: fs[0].declaracion_id, enModulos: fs.filter((f) => f.regimen === 'objetiva').map((f) => f.company_id),
    noSePuede: fs[0].estado === 'presentada' || fs[0].estado === 'rectificada' ? 'Ya está presentada' : ejercicio < PRIMERO_CON_MODULOS && fs.some((f) => f.regimen === 'objetiva') ? 'En módulos: aún no se calcula' : null,
  })).sort((a, b) => Number(!!a.noSePuede) - Number(!!b.noSePuede) || a.nombre.localeCompare(b.nombre, 'es'))
}

export interface HechaPrerenta { cliente: string; nombre: string; declaracion: string | null; creada: boolean; resultado: number | null; sin130: boolean; modelo?: '131'; completa?: boolean; porque: string | null; /** REN22 · Qué ha dicho Hacienda al pedirle sus datos. */ hacienda?: string; /** REN24 · Para sacar su fichero oficial. */ calculo?: CalculoPrerenta; epigrafes?: (string | null)[] }
/** Lo que se dice al acabar (regla 8). */
export function fraseDePrerentas(hs: readonly HechaPrerenta[]): string {
  const con = hs.filter((h) => h.resultado != null).length, sin = hs.length - con
  return [con === 0 ? 'Ninguna pre-renta calculada.' : con === 1 ? 'Calculada 1 pre-renta.' : `Calculadas ${con.toLocaleString('es-ES')} pre-rentas.`,
    sin ? `${sin === 1 ? 'Una se ha quedado' : `${sin.toLocaleString('es-ES')} se han quedado`} sin cifra: mira el porqué.` : null].filter(Boolean).join(' ')
}

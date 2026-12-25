// Pasa el motor contra rentas reales ya presentadas (las casillas del PDF de
// Renta WEB) y dice qué casillas cuadran al céntimo.
//
// Las rentas reales NUNCA van al repositorio (T11): se leen de un fichero
// fuera de él, con una línea por renta: «n#tipo#páginas#0001:valor|0002:…».
// Los importes, en formato español («1.234,56»).

import { calcular, type Casillas, type Datos } from './calcular'
import type { Parametros } from './parametros2025'
import { armarConjunta, type Familiar, type Miembro, type Unidad } from './tributacion'

export interface CasoMuestra {
  n: string
  tipo: string
  casillas: Casillas
  textos: Record<string, string>
}

export function leerMuestra(texto: string): CasoMuestra[] {
  return texto
    .split('\n')
    .filter((l) => l.trim())
    .map((l) => {
      const partes = l.split('#')
      const [n, tipo] = partes
      const resto = partes[partes.length - 1] ?? ''
      const casillas: Casillas = {}
      const textos: Record<string, string> = {}
      for (const par of resto.split('|').filter(Boolean)) {
        const k = par.slice(0, 4)
        const val = par.slice(5)
        if (/^-?[\d.]+,\d{2}$/.test(val)) casillas[k] = Math.round(Number(val.replace(/\./g, '').replace(',', '.')) * 100)
        else textos[k] = val
      }
      return { n, tipo, casillas, textos }
    })
}

/** Lo que el motor calcula hoy: se compara con lo que dio Renta WEB. */
export const CALCULADAS_ESTATALES = [
  '0007', '0012', '0017', '0018', '0019', '0022', '0023', '0025',
  '0036', '0038', '0040', '0041',
  '0180', '0218', '0220', '0221', '0222', '0223', '0224', '0226', '0231', '0233', '0234', '0235',
  '0155', '0156', '0324', '0325', '0339', '0340', '1813', '1814', '1844', '1845',
  '0422', '0423', '0424', '0425', '0429', '0432', '0435', '0446', '0460', '0461', '0491', '0465', '0467', '0468', '0492', '0500', '0501', '0505', '0510',
  '0511', '0513', '0515', '0519', '0521', '0522', '0528', '0530', '0532', '0536', '0538', '0540', '0545',
  '0552', '0547', '0698', '0570', '0611', '0613', '0585', '0414', '0609',
]
export const CALCULADAS_AUTONOMICAS = [
  '0512', '0514', '0516', '0520', '0523', '0524', '0529', '0531', '0533', '0537', '0539', '0541', '0546',
  '0553', '0548', '0699', '0564', '1130', '1115', '0571', '0586', '0587', '0595', '0610', '0670', '0671', '0675',
]
const CALCULADAS = new Set([...CALCULADAS_ESTATALES, ...CALCULADAS_AUTONOMICAS, '0534', '0535', '0542', '0543'])

const CCAA_MADRID_MINIMOS = new Set([5_956_65, 7_190_91])

export interface Diferencia { casilla: string; esperado: number; calculado: number }
export interface ResultadoCaso { n: string; tipo: string; ccaa: string; comparadas: number; conImporte: number; diferencias: Diferencia[] }

/**
 * Las casillas que salen más de una vez en el PDF (un hijo, un inmueble, una
 * venta por bloque), leídas aparte: «n#0670=valor#0077:EDAD10;EDAD12|…».
 */
export function leerRepetidas(texto: string): Record<string, Record<string, string[]>> {
  const res: Record<string, Record<string, string[]>> = {}
  for (const l of texto.split('\n').filter((x) => x.trim())) {
    const [n, , resto = ''] = l.split('#')
    res[n] = Object.fromEntries(resto.split('|').filter(Boolean).map((kv) => [kv.slice(0, 4), kv.slice(5).split(';')]))
  }
  return res
}

const edadDe = (t: string) => Number(t.replace('EDAD', ''))

/**
 * Hijos y ascendientes del caso. El PDF no dice si el mínimo se reparte con el
 * otro progenitor: se deduce de (0513), que es la frontera de la muestra; lo
 * que sí se prueba es el orden, el aumento por menor de 3 y los importes
 * autonómicos, que salen de esa misma parte.
 */
function familia(caso: CasoMuestra, rep: Record<string, string[]> | undefined, p: Parametros) {
  const t = caso.textos
  const edadesHijos = (rep?.['0077'] ?? (t['0077'] ? [t['0077']] : [])).map(edadDe).filter((e) => e < 25)
  const edadesAsc = (rep?.['0092'] ?? (t['0092'] ? [t['0092']] : [])).map(edadDe).filter((e) => e >= 65)
  const completo = calcular({}, { edad: 40, ccaa: '', descendientes: edadesHijos.map((edad) => ({ edad })) }, p).casillas['0513'] ?? 0
  const parteHijos = (caso.casillas['0513'] ?? 0) * 2 === completo ? 0.5 : 1
  const completoAsc = calcular({}, { edad: 40, ccaa: '', ascendientes: edadesAsc.map((edad) => ({ edad })) }, p).casillas['0515'] ?? 0
  const parteAsc = (caso.casillas['0515'] ?? 0) * 2 === completoAsc ? 0.5 : 1
  return {
    descendientes: (caso.casillas['0513'] ?? 0) > 0 ? edadesHijos.map((edad) => ({ edad, parte: parteHijos })) : undefined,
    ascendientes: (caso.casillas['0515'] ?? 0) > 0 ? edadesAsc.map((edad) => ({ edad, parte: parteAsc })) : undefined,
  }
}

/**
 * Inmuebles imputados del caso. El 2 % o el 1,1 % de cada uno es dato del
 * usuario; en la muestra se deduce del importe de (0089) de ese inmueble. Lo
 * que se prueba es el prorrateo por días y la suma en (0155).
 */
function inmuebles(caso: CasoMuestra, rep: Record<string, string[]> | undefined) {
  if (!((caso.casillas['0155'] ?? 0) > 0)) return undefined
  const num = (x: string) => Math.round(Number(x.replace(/\./g, '').replace(',', '.')) * 100)
  const una = (k: string) => (caso.casillas[k] !== undefined ? [caso.casillas[k]] : [])
  const vc = rep?.['0083']?.map(num) ?? una('0083')
  const imp = rep?.['0089']?.map(num) ?? una('0089')
  const dias = (rep?.['0085'] ?? (caso.textos['0085'] ? [caso.textos['0085']] : [])).map(Number)
  if (!vc.length || vc.length !== dias.length) return undefined
  return vc.map((valorCatastral, k) => {
    const dos = Math.round((valorCatastral * 2 * dias[k]) / 36500)
    return { valorCatastral, dias: dias[k], porcentaje: (imp[k] === dos ? 2 : 1.1) as 1.1 | 2 }
  })
}

/**
 * Inmuebles alquilados del caso. Los gastos (sin amortización) son la frontera:
 * se sacan de (0102) − (0149) − amortización. Se prueba la amortización del 3 %,
 * la reducción según la fecha del contrato (60 % antes del 26/05/2023, 50 %
 * después), su redondeo y la suma en (0156).
 */
function alquilados(caso: CasoMuestra, rep: Record<string, string[]> | undefined) {
  if (caso.casillas['0156'] === undefined) return undefined
  const num = (x: string) => Math.round(Number(x.replace(/\./g, '').replace(',', '.')) * 100)
  const una = (k: string) => (caso.casillas[k] !== undefined ? [caso.casillas[k]] : [])
  const ingresos = rep?.['0102']?.map(num) ?? una('0102')
  const netos = rep?.['0149']?.map(num) ?? una('0149')
  const fechas = rep?.['0093'] ?? (caso.textos['0093'] ? [caso.textos['0093']] : [])
  const bases = rep?.['0130']?.map(num) ?? una('0130')
  if (!ingresos.length || ingresos.length !== netos.length) return undefined
  // Un local no lleva reducción, y las hay del 70 y del 90 %: con el neto reducido (0154) delante, se deduce de él.
  const reducidos = rep?.['0154']?.map(num) ?? una('0154')
  const reduccionDe = (k: number, neto: number) => {
    if (reducidos.length !== netos.length || neto <= 0) return undefined
    return ([0, 50, 60, 70, 90] as const).find((r) => Math.abs(neto - Math.round((neto * r) / 100) - reducidos[k]) <= 1)
  }
  return ingresos.map((ing, k) => {
    const base = bases.length === ingresos.length ? bases[k] : 0
    const amort = Math.round((base * 3) / 100)
    const [d, m, a] = (fechas[k] ?? fechas[0] ?? '01/01/2025').split('/').map(Number)
    const antes = a * 10000 + m * 100 + d < 20230526
    return { ingresos: ing, gastos: ing - netos[k] - amort, baseAmortizacion: base, reduccion: reduccionDe(k, netos[k]) ?? ((antes ? 60 : 50) as 50 | 60) }
  })
}

/**
 * Transmisiones del caso, por grupos. Se emparejan transmisión y adquisición
 * cuando las dos listas tienen el mismo largo; si no (el PDF de acciones
 * mezcla filas), se toman las ganancias y pérdidas de cada fila tal cual.
 */
function transmisiones(caso: CasoMuestra, rep: Record<string, string[]> | undefined) {
  const num = (x: string) => Math.round(Number(x.replace(/\./g, '').replace(',', '.')) * 100)
  const lista = (k: string) => rep?.[k]?.map(num) ?? (caso.casillas[k] !== undefined ? [caso.casillas[k]] : [])
  type T = NonNullable<Datos['transmisiones']>[number]
  const res: T[] = []
  const pares = (tipo: T['tipo'], tr: string, ad: string, gan: string, per: string, n?: number) => {
    const a = lista(tr)
    const b = lista(ad)
    if (a.length && (b.length === a.length || (!b.length && n === undefined))) {
      a.forEach((x, k) => res.push({ tipo, transmision: x, adquisicion: b[k] ?? 0 }))
      return
    }
    lista(gan).forEach((x) => res.push({ tipo, transmision: x, adquisicion: 0 }))
    lista(per).forEach((x) => res.push({ tipo, transmision: 0, adquisicion: x }))
  }
  pares('fondo', '0312', '0315', '0316', '0321')
  pares('accion', '0328', '0331', '0336', '0338', 0)
  pares('otro', '1804', '1806', '1809', '1807')
  const t1911 = lista('1911')
  t1911.forEach((x, k) => {
    const g1912 = lista('1912')[k] ?? 0
    const g1914 = lista('1914')[k] ?? 0
    res.push({ tipo: 'inmueble', transmision: x - g1912, adquisicion: (lista('1913')[k] ?? 0) + g1914 })
  })
  return res.length ? res : undefined
}

/** Lo de años anteriores que se compensó en el ahorro: pérdidas de ventas (0439–0443 y, contra el capital mobiliario, 0452–0455) y de capital mobiliario (0447–0450). */
function pendientesAplicados(c: Casillas, ejercicio: number): Datos['arrastres'] {
  const suma = (a: number, b: number) => { let s = 0; for (let k = a; k <= b; k++) s += c[String(k).padStart(4, '0')] ?? 0; return s }
  const l = [
    { tipo: 'perdida_ahorro' as const, ejercicioOrigen: ejercicio - 1, importe: suma(440, 443) + suma(452, 455) },
    { tipo: 'rcm_negativo' as const, ejercicioOrigen: ejercicio - 1, importe: suma(447, 450) },
  ].filter((x) => x.importe > 0)
  return l.length && !c['0439'] ? l : undefined
}

export function prepararCaso(
  caso: CasoMuestra,
  p: Parametros,
  rep?: Record<string, string[]>,
): { entrada: Casillas; datos: Datos; ccaa: string } {
  const t = caso.textos
  const c = caso.casillas
  const edad = Number((t['0010'] ?? 'EDAD40').replace('EDAD', ''))
  const edadConyuge = t['0060'] ? Number(t['0060'].replace('EDAD', '')) : undefined
  let ccaa = t['0070'] && t['0070'] !== 'X' ? t['0070'] : ''
  if (!ccaa) ccaa = CCAA_MADRID_MINIMOS.has(c['0512'] ?? 0) ? 'MADRID' : 'DESCONOCIDA'
  const entrada: Casillas = {}
  for (const [k, val] of Object.entries(c)) if (!CALCULADAS.has(k)) entrada[k] = val
  // Lo que aún es dato en la fase 1a y la muestra trae ya hecho.
  if (ccaa === 'MADRID') {
    // Las de Madrid que el PDF trae con su casilla ya las suma el motor.
    const suyas = Object.keys(entrada).filter((k) => Number(k) >= 1039 && Number(k) <= 1068).reduce((a, k) => a + (entrada[k] ?? 0), 0)
    entrada['9564'] = Math.max(0, (c['0564'] ?? 0) - (c['1130'] ?? 0) - (c['1115'] ?? 0) - suyas)
  }
  // Ganancias y pérdidas por transmisión que la muestra no detalla: la diferencia, como dato.
  const tr = transmisiones(caso, rep) ?? []
  const g = tr.reduce((a, x) => a + Math.max(0, x.transmision - x.adquisicion), 0)
  const pe = tr.reduce((a, x) => a + Math.max(0, x.adquisicion - x.transmision), 0)
  if ((c['0422'] ?? 0) > g) entrada['9422'] = (c['0422'] ?? 0) - g
  if ((c['0423'] ?? 0) > pe) entrada['9423'] = (c['0423'] ?? 0) - pe
  const conj = c['0461'] ?? c['0491']
  const datos: Datos = {
    edad,
    edadConyuge,
    ccaa,
    conjunta: conj === 2_150_00 ? 'monoparental' : conj ? 'matrimonio' : undefined,
    inicioActividad: (c['0234'] ?? 0) > 0,
    modalidad: t['0168'] === 'Normal' ? 'normal' : 'simplificada',
    ...familia(caso, rep, p),
    inmueblesImputados: inmuebles(caso, rep),
    inmueblesAlquilados: alquilados(caso, rep),
    transmisiones: tr.length ? tr : undefined,
    // Lo que no es propio (0465) lo ha puesto la empresa.
    previsionSocial: (c['0467'] ?? 0) > 0 ? { propias: c['0465'] ?? 0, empresa: (c['0467'] ?? 0) - (c['0465'] ?? 0) } : undefined,
    arrastres: pendientesAplicados(c, p.ejercicio),
    // Lo pagado no sale en el PDF: se deduce de (0698) al 7,5 %; si llega al tope, 9.040 €.
    viviendaHabitual: (c['0698'] ?? 0) > 0 ? [{ pagado: Math.round(((c['0698'] ?? 0) * 100) / 7.5) }] : undefined,
    // Los meses con derecho no salen en el PDF: se deducen de (0611), y la guardería de (0613).
    maternidad: (c['0611'] ?? 0) > 0 || (c['0613'] ?? 0) > 0
      ? [{ meses: Math.round((c['0611'] ?? 0) / 100_00), guarderia: c['0613'] ? { gastos: c['0613'], meses: Math.round((c['0613'] * 12) / 1_000_00) } : undefined }]
      : undefined,
  }
  return { entrada, datos, ccaa }
}

export function compararCaso(caso: CasoMuestra, p: Parametros, rep?: Record<string, string[]>): ResultadoCaso {
  const { entrada, datos, ccaa } = prepararCaso(caso, p, rep)
  const { casillas } = calcular(entrada, datos, p)
  const lista = ccaa === 'MADRID' ? [...CALCULADAS_ESTATALES, ...CALCULADAS_AUTONOMICAS] : CALCULADAS_ESTATALES
  const diferencias: Diferencia[] = []
  let conImporte = 0
  for (const k of lista) {
    if ((caso.casillas[k] ?? 0) !== 0) conImporte++
    const esperado = caso.casillas[k] ?? 0
    const calculado = casillas[k] ?? 0
    if (esperado !== calculado) diferencias.push({ casilla: k, esperado, calculado })
  }
  return { n: caso.n, tipo: caso.tipo, ccaa, comparadas: lista.length, conImporte, diferencias }
}

/**
 * Separa una conjunta de la muestra en sus miembros, cada bloque de rentas
 * con su titular (trabajo por (0001), capital mobiliario por (0026),
 * actividad por (0165)); lo demás va al primero. Sirve para comprobar que
 * armar la conjunta desde los miembros da lo mismo que Renta WEB.
 */
export function separarConjunta(caso: CasoMuestra, p: Parametros, rep?: Record<string, string[]>): Unidad | undefined {
  const { entrada, datos } = prepararCaso(caso, p, rep)
  if (!datos.conjunta) return undefined
  const t = caso.textos
  const quien = (k: string) => (t[k] === 'CÓNYUGE' ? 1 : 0)
  const bloque = (k: string): number => {
    const n = Number(k)
    if ((n >= 1 && n <= 25) || n === 58) return quien('0001')
    if (n >= 26 && n <= 41) return quien('0026')
    if (n >= 165 && n <= 236) return quien('0165')
    return 0
  }
  const dos = datos.conjunta === 'matrimonio'
  const entradas: Casillas[] = dos ? [{}, {}] : [{}]
  for (const [k, x] of Object.entries(entrada)) entradas[dos ? bloque(k) : 0][k] = x
  const { conjunta: _c, edadConyuge, descendientes, ascendientes, inicioActividad, modalidad, ...resto } = datos
  void _c
  const act = dos ? quien('0165') : 0
  const miembro = (i: number): Miembro => ({
    entrada: entradas[i],
    datos: i === 0
      ? { ...resto, ...(act === 0 ? { inicioActividad, modalidad } : {}) }
      : { edad: edadConyuge ?? resto.edad, ccaa: resto.ccaa, ...(act === 1 ? { inicioActividad, modalidad } : {}) },
  })
  const fam = (l?: { edad: number; parte?: number }[]): Familiar[] | undefined =>
    l?.map((f) => ({ edad: f.edad, de: dos ? 'ambos' : 0, parte: f.parte }))
  return {
    miembros: dos ? [miembro(0), miembro(1)] : [miembro(0)],
    descendientes: fam(descendientes),
    ascendientes: fam(ascendientes),
  }
}

/** Arma la conjunta desde sus miembros y la compara con la de Renta WEB. */
export function compararConjuntaArmada(caso: CasoMuestra, p: Parametros, rep?: Record<string, string[]>): ResultadoCaso | undefined {
  const u = separarConjunta(caso, p, rep)
  if (!u) return undefined
  const armada = armarConjunta(u, p)
  if ('sinConjunta' in armada) throw new Error(`#${caso.n}: ${armada.sinConjunta}`)
  const { casillas } = calcular(armada.entrada, armada.datos, p)
  const ccaa = armada.datos.ccaa
  const lista = ccaa === 'MADRID' ? [...CALCULADAS_ESTATALES, ...CALCULADAS_AUTONOMICAS] : CALCULADAS_ESTATALES
  const diferencias: Diferencia[] = []
  let conImporte = 0
  for (const k of lista) {
    if ((caso.casillas[k] ?? 0) !== 0) conImporte++
    if ((caso.casillas[k] ?? 0) !== (casillas[k] ?? 0)) diferencias.push({ casilla: k, esperado: caso.casillas[k] ?? 0, calculado: casillas[k] ?? 0 })
  }
  return { n: caso.n, tipo: caso.tipo, ccaa, comparadas: lista.length, conImporte, diferencias }
}

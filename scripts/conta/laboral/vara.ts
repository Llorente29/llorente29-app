// scripts/conta/laboral/vara.ts
//
// LA VARA DE LA NÓMINA (NOM2a) · coge los devengos de cada nómina que Cegid ya calculó, calcula el resto con el motor de Sumied
// (supabase/functions/_shared/nomina) y compara base, Seguridad Social del trabajador y de la empresa, prestación adelantada, base y retención de
// IRPF, líquido y coste. Las que prueban algo por sí solas son la base, las dos cuotas, lo adelantado y la base de IRPF. El porcentaje de retención
// se saca de la propia nómina (aquí se mira lo demás: el porcentaje lo calcula NOM3b y se prueba aparte), y el líquido y el coste salen de las demás (en Cegid cuadran así las 160: medido).
//
//   1. Pasar vara-extraer.sql en producción (solo lee) y dejar los cuatro resultados en una carpeta de /tmp: nominas.txt, reglas.json, conceptos.json, contratos.txt.
//   2. node scripts/conta/laboral/vara.ts /tmp/vara            → solo recuentos y causas: es lo que se pega en el PR.
//      node scripts/conta/laboral/vara.ts /tmp/vara detalle    → una línea por nómina distinta, con importes: NO se pega en ningún sitio.
//
// Todo PR que toque el motor lleva su salida de antes y de después. El número de iguales no puede bajar.
//
// El listado de Cegid no trae todo lo que el motor necesita. Lo que falta se saca de lo demás, nunca de la base que se quiere comprobar:
//   · los días cobrados, del sueldo entre el salario mínimo (todos cobran el mínimo por su jornada); los que faltan hasta los del mes son de baja;
//   · la base de cada día de baja, de la nómina anterior (art. 6; a tiempo parcial, de las tres anteriores);
//   · los días de vacaciones, de su importe; las horas, de los días laborables por ocho y por la jornada.
// Una nómina que no sale igual se repite con una causa puesta, y la causa solo vale si entonces sale igual en todo, al céntimo.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { calcularConceptos, type Entrada, type FilaConcepto } from '../../../supabase/functions/_shared/nomina/conceptos.ts'
import { calcularBruto, contratosDelMes, type Bruto, type FilaContrato } from '../../../supabase/functions/_shared/nomina/bruto.ts'
import { calcularNeto, cuotaDirecta, type DatosNeto, type Situacion } from '../../../supabase/functions/_shared/nomina/neto.ts'
import { escribirCentimos } from '../../../supabase/functions/_shared/nomina/formulas.ts'
import { LectorReglas, type FilaRegla } from '../../../supabase/functions/_shared/nomina/reglas.ts'

interface Nomina {
  persona: string; anio: number; mes: number; recibo: string; dias: number; laborables: number; jornada: number
  base: number; exento: number; prorratas: number; adelantado: number; retencion: number; trabajador: number; empresa: number
  conceptos: { codigo: string; centimos: number }[]
}
/** Lo que entra en el motor: es lo que cambia cada causa. */
interface Caso { reglas: FilaRegla[]; conceptos: FilaConcepto[]; entradas: Entrada[]; datos: DatosNeto; descuentosSumados: number }
type Cifras = Record<'base común' | 'base de accidentes' | 'S.S. trabajador' | 'S.S. empresa' | 'adelantado' | 'base IRPF' | 'retención' | 'líquido' | 'coste', number>

const [carpeta, modo] = process.argv.slice(2)
if (!carpeta) { console.error('Falta la carpeta con nominas.txt, reglas.json, conceptos.json y contratos.txt.'); process.exit(2) }
const leer = (f: string): string => readFileSync(join(carpeta, f), 'utf8').trim()
const cent = (t: string): number => Math.round(Number(t) * 100)
const REGLAS = JSON.parse(leer('reglas.json')) as FilaRegla[]
const CONCEPTOS = JSON.parse(leer('conceptos.json')) as FilaConcepto[]
const SIN_CODIGO: Record<string, string> = { PRES: 'it_prestacion', ANTI: 'anticipo', DIAS: 'otro_descuento' }
const DESCUENTOS = ['anticipo', 'otro_descuento']
const NOMINAS = leer('nominas.txt').split('\n').map((l): Nomina => {
  const c = l.split('|')
  return {
    persona: c[0], anio: Number(c[1]), mes: Number(c[2]), recibo: c[3], dias: Number(c[4]), laborables: Number(c[5]), jornada: Number(c[6]) || 1,
    base: cent(c[7]), exento: cent(c[8]), prorratas: cent(c[9]), adelantado: cent(c[10]), retencion: cent(c[11]), trabajador: cent(c[12]), empresa: cent(c[13]),
    conceptos: c[14].split(',').map((x) => { const [k, v] = x.split('='); return { codigo: SIN_CODIGO[k] ?? k, centimos: cent(v) } }),
  }
})

const diasDelMes = (n: Nomina): number => new Date(Date.UTC(n.anio, n.mes, 0)).getUTCDate()
const fecha = (n: Nomina): string => `${n.anio}-${String(n.mes).padStart(2, '0')}-${String(diasDelMes(n)).padStart(2, '0')}`
const entero = (n: Nomina): boolean => n.dias === diasDelMes(n)
const de = (n: Nomina, ...codigos: string[]): number => n.conceptos.filter((c) => codigos.includes(c.codigo)).reduce((s, c) => s + c.centimos, 0)
const valor = (clave: string, dia: string): number => cent(String(REGLAS.find((r) => r.clave === clave && r.desde <= dia && (r.hasta === null || r.hasta >= dia))?.valor ?? NaN))

/** Lo que se sabe de los días: los cobrados, los de baja y la base de cada uno de estos. */
interface Dias { cobrados: number; baja: number; baseDiaria: number; heredada: boolean }
const DIAS = new Map<Nomina, Dias>()
const anteriores = (n: Nomina): Nomina[] => NOMINAS.slice(0, NOMINAS.indexOf(n)).filter((x) => x.persona === n.persona).reverse()
const baseDe = (n: Nomina): number => Math.round(n.base / (entero(n) ? 30 : n.dias))
for (const n of NOMINAS) {
  const delMes = entero(n) ? 30 : n.dias
  // En enero el mínimo nuevo aún no había salido: vale el de cualquiera de los dos años, el que dé un número de días más redondo.
  const cobrados = [n.anio, ...(n.mes === 1 ? [n.anio - 1] : [])].map((a) => de(n, '1', '704') * 30 / (valor('salario_minimo_mes', `${a}-06-30`) * n.jornada))
    .sort((a, b) => Math.abs(a - Math.round(a)) - Math.abs(b - Math.round(b)))[0]
  const otras = anteriores(n), una = otras[0]
  const tres = otras.slice(0, 3)
  const baseDiaria = !una ? 0 : DIAS.get(una)?.baja ? (DIAS.get(una)?.baseDiaria ?? 0)
    : n.jornada < 1 ? Math.round(tres.reduce((s, x) => s + x.base, 0) / tres.reduce((s, x) => s + x.dias, 0)) : baseDe(una)
  let pagados = Math.min(Math.round(cobrados), delMes)
  let baja = pagados < delMes ? (n.jornada < 1 && entero(n) ? diasDelMes(n) : delMes) - pagados : 0
  const prestacion = de(n, 'it_prestacion')
  if (prestacion && !baja) { baja = Math.round(prestacion / (baseDiaria * 0.75)); pagados -= baja }
  DIAS.set(n, { cobrados: pagados, baja, baseDiaria, heredada: Boolean(una && DIAS.get(una)?.baja) })
}

/** Exacto a su sueldo de un día; si no, a su día con pagas y pluses; si no, los días que haga falta para cubrirlo. */
function diasDeVacaciones(n: Nomina): number {
  const importe = de(n, '38')
  if (!importe) return 0
  const sueldo = valor('salario_minimo_mes', fecha(n)) * n.jornada / 30, conTodo = de(n, '1', '704', '60', '8') / (DIAS.get(n)?.cobrados || 1)
  for (const dia of [sueldo, conTodo]) { const k = Math.round(importe / dia); if (k > 0 && Math.abs(importe - k * dia) <= 12) return k }
  return Math.ceil(importe / sueldo)
}

/** El porcentaje que da la retención de Cegid con su base: el más redondo. */
function tipoDe(n: Nomina): string {
  const base = devengado(n) - n.exento
  for (const paso of [100, 10, 1]) for (let t = 0; t <= 4700; t += paso) if (cuotaDirecta(base, t) === n.retencion) return String(t / 100)
  return 'ninguno'
}
const devengado = (n: Nomina): number => n.conceptos.filter((c) => !DESCUENTOS.includes(c.codigo)).reduce((s, c) => s + c.centimos, 0)
const descuentos = (n: Nomina): number => de(n, ...DESCUENTOS)

function caso(n: Nomina): Caso {
  const x = DIAS.get(n) as Dias
  const situaciones: Situacion[] = x.baja ? [{ motivo: 'baja', dias: x.baja, baseDiaria: x.baseDiaria, pagoDirecto: x.baja > 3 && !de(n, '71', 'it_prestacion') }] : []
  // Un contrato de pocos días no puede tener más laborables que cinco de cada siete.
  const laborables = n.laborables > n.dias ? Math.round(n.dias * 5 / 7) : n.laborables
  const negativos = n.conceptos.some((c) => DESCUENTOS.includes(c.codigo) && c.centimos < 0)
  return {
    reglas: REGLAS, conceptos: CONCEPTOS, descuentosSumados: 0,
    // El listado escribe un descuento en negativo cuando lo suma. Es un descuento: en positivo.
    entradas: n.conceptos.map((c) => ({ codigo: c.codigo, importe: negativos && DESCUENTOS.includes(c.codigo) ? Math.abs(c.centimos) : c.centimos })),
    datos: {
      grupo: 4, contrato: 'indefinido', dias: x.cobrados, ...(n.jornada < 1 ? { parcial: { horas: laborables * 8 * n.jornada, coeficiente: n.jornada } } : {}),
      actividades: [{ version: '2009', codigo: '5629' }, { version: '2025', codigo: '5629' }], irpf: tipoDe(n), situaciones,
      diasVacaciones: diasDeVacaciones(n), indemnizacionLegal: de(n, '81'),
    },
  }
}

function cifras(n: Nomina, c: Caso): Cifras | string {
  const reglas = new LectorReglas(c.reglas, fecha(n))
  const r = calcularNeto(calcularConceptos(c.conceptos, c.entradas, { dias: 1, dias_mes: 1 }), reglas, c.datos)
  if (!r.ok) return r.faltan.join(' ')
  const { neto } = r
  return {
    'base común': neto.bases.totalComunes, 'base de accidentes': neto.bases.totalAccidentes, 'S.S. trabajador': neto.trabajador, 'S.S. empresa': neto.empresa, 'adelantado': neto.pagoDelegado,
    'base IRPF': neto.bases.irpf + neto.bases.irpfAtrasos, 'retención': neto.retenido, 'líquido': neto.liquido + 2 * c.descuentosSumados, 'coste': neto.coste,
  }
}
const deCegid = (n: Nomina): Cifras => ({
  'base común': n.base, 'base de accidentes': n.base, 'S.S. trabajador': n.trabajador, 'S.S. empresa': n.empresa, 'adelantado': n.adelantado, 'base IRPF': devengado(n) - n.exento, 'retención': n.retencion,
  'líquido': devengado(n) - n.trabajador - n.retencion - descuentos(n), 'coste': devengado(n) + n.empresa - n.adelantado,
})
const distintas = (n: Nomina, c: Caso): string[] => {
  const suyas = cifras(n, c), cegid = deCegid(n)
  if (typeof suyas === 'string') return [suyas]
  return (Object.keys(cegid) as (keyof Cifras)[]).filter((k) => suyas[k] !== cegid[k]).map((k) => `${k}: Sumied ${escribirCentimos(suyas[k])}, Cegid ${escribirCentimos(cegid[k])}`)
}

// ── Las causas ──
interface Causa { quien: 'Cegid lo hizo de otra manera' | 'Se supo después' | 'El listado no lo dice'; que: string; pone: (n: Nomina, c: Caso) => Caso | null }
const concepto = (c: Caso, codigo: string, cambio: Partial<FilaConcepto>): Caso | null =>
  (c.entradas.some((e) => e.codigo === codigo) ? { ...c, conceptos: c.conceptos.map((k) => (k.codigo === codigo ? { ...k, ...cambio } : k)) } : null)
const conHoras = (c: Caso, horas: number): Caso | null => (c.datos.parcial ? { ...c, datos: { ...c.datos, parcial: { ...c.datos.parcial, horas } } } : null)
const conBaseDiaria = (c: Caso, base: number | undefined): Caso | null =>
  (c.datos.situaciones?.length && base ? { ...c, datos: { ...c.datos, situaciones: c.datos.situaciones.map((s) => ({ ...s, baseDiaria: base })) } } : null)
const MINIMAS = ['base_min_mes', 'base_min_hora', 'tope_min_mes', 'tope_min_hora']
const CAUSAS: Causa[] = [
  { quien: 'Se supo después', que: 'En enero cotizó por la mínima del año anterior, porque la nueva aún no estaba publicada', pone: (n, c) => (n.mes === 1 ? {
    ...c, reglas: [...c.reglas.filter((r) => !(MINIMAS.includes(r.clave) && r.desde === `${n.anio}-01-01`)),
      ...c.reglas.filter((r) => MINIMAS.includes(r.clave) && r.desde === `${n.anio - 1}-01-01`).map((r) => ({ ...r, desde: `${n.anio}-01-01`, hasta: null }))],
  } : null) },
  { quien: 'Cegid lo hizo de otra manera', que: 'No retuvo IRPF por el retroactivo del salario de enero (concepto 75)', pone: (_, c) => concepto(c, '75', { tributa: 'no' }) },
  { quien: 'Cegid lo hizo de otra manera', que: 'No metió la parte de las pagas extra (concepto 60) en la base del IRPF', pone: (_, c) => concepto(c, '60', { tributa: 'no' }) },
  { quien: 'Cegid lo hizo de otra manera', que: 'No metió las horas extra (concepto 63) en la base del IRPF', pone: (_, c) => concepto(c, '63', { tributa: 'no' }) },
  { quien: 'Cegid lo hizo de otra manera', que: 'Cotizó las horas extra (concepto 63) como sueldo normal', pone: (_, c) => concepto(c, '63', { hora_extra: null, cotiza_cc: 'si' }) },
  { quien: 'Cegid lo hizo de otra manera', que: 'Cotizó dos veces la parte de las pagas extra: ya iba en la nómina', pone: (n, c) => (n.prorratas ? { ...c, datos: { ...c.datos, pagasDelAnio: [{ codigo: 'pagas', nombre: 'pagas', anual: Math.round(n.prorratas * 360 / c.datos.dias) }] } } : null) },
  { quien: 'Cegid lo hizo de otra manera', que: 'Sumó al líquido dos descuentos en vez de restarlos', pone: (n, c) => (descuentos(n) < 0 ? { ...c, descuentosSumados: -descuentos(n) } : null) },
  { quien: 'Cegid lo hizo de otra manera', que: 'Contó las horas del mes entero en un mes con baja del contrato', pone: (n, c) => (n.laborables > n.dias ? conHoras(c, n.laborables * 8 * n.jornada) : null) },
  { quien: 'Cegid lo hizo de otra manera', que: 'Cotizó unos días de baja, ya a jornada completa, por debajo de la mínima', pone: (_, c) => (!c.datos.parcial && c.datos.situaciones?.length ? { ...c, datos: { ...c.datos, parcial: { horas: 1, coeficiente: 1 } } } : null) },
  { quien: 'El listado no lo dice', que: 'Las horas son las de un día más: un festivo que el calendario no cuenta como laborable', pone: (n, c) => (n.jornada < 1 ? conHoras(c, (n.laborables + 1) * 8 * n.jornada) : null) },
  { quien: 'El listado no lo dice', que: 'Cotizó por 95 horas y su jornada de ese mes da 88', pone: (n, c) => (n.jornada < 1 && n.laborables * 8 * n.jornada === 88 ? conHoras(c, 95) : null) },
  { quien: 'El listado no lo dice', que: 'La baja es nueva y no sigue de la del mes anterior: su base es la del último mes', pone: (n, c) => (DIAS.get(n)?.heredada ? conBaseDiaria(c, anteriores(n)[0] && baseDe(anteriores(n)[0])) : null) },
  { quien: 'El listado no lo dice', que: 'La baja lleva la base de dos meses antes: debió de empezar el mes anterior', pone: (n, c) => conBaseDiaria(c, anteriores(n)[1] && baseDe(anteriores(n)[1])) },
  { quien: 'El listado no lo dice', que: 'Las vacaciones no se llevaron a la mínima, y en las demás sí', pone: (_, c) => (c.datos.diasVacaciones ? { ...c, datos: { ...c.datos, diasVacaciones: 1 } } : null) },
]

/** Las menos causas que hagan falta: una, dos o tres. */
function explicar(n: Nomina): Causa[] | null {
  const base = caso(n)
  let conCuales: { c: Caso; causas: number[] }[] = [{ c: base, causas: [] }]
  for (let cuantas = 1; cuantas <= 3; cuantas++) {
    const mas: typeof conCuales = []
    for (const { c, causas } of conCuales) for (let i = (causas.at(-1) ?? -1) + 1; i < CAUSAS.length; i++) {
      const otro = CAUSAS[i].pone(n, c)
      if (!otro) continue
      if (distintas(n, otro).length === 0) return [...causas, i].map((k) => CAUSAS[k])
      mas.push({ c: otro, causas: [...causas, i] })
    }
    conCuales = mas
  }
  return null
}

let iguales = 0, explicadas = 0
const sinCausa: string[] = []
const porCausa = new Map<string, number>(), porCifra = new Map<string, number>()
for (const n of NOMINAS) {
  const d = distintas(n, caso(n))
  if (!d.length) { iguales++; continue }
  for (const x of d) { const k = x.split(':')[0]; porCifra.set(k, (porCifra.get(k) ?? 0) + 1) }
  const causas = explicar(n)
  if (modo === 'detalle') console.log(`${n.persona} ${n.mes}/${n.anio}/${n.recibo} · ${causas?.map((c) => c.que).join(' + ') ?? 'SIN CAUSA'}\n    ${d.join(' · ')}`)
  if (!causas) { sinCausa.push(d.map((x) => x.split(':')[0]).join(', ')); continue }
  explicadas++
  for (const c of causas) { const k = `${c.quien} · ${c.que}`; porCausa.set(k, (porCausa.get(k) ?? 0) + 1) }
}
console.log(`Nóminas: ${NOMINAS.length}. Iguales en todo: ${iguales}. Distintas con su causa comprobada: ${explicadas}. Sin causa: ${sinCausa.length}.`)
console.log(`Cifras que se separan: ${[...porCifra].map(([k, v]) => `${k} ${v}`).join(', ') || 'ninguna'}.`)
console.log('Causas (una nómina puede tener varias):')
for (const [k, v] of [...porCausa].sort()) console.log(`  ${String(v).padStart(3)} · ${k}`)
for (const s of sinCausa) console.log(`  SIN CAUSA · ${s}`)
if (sinCausa.length) process.exitCode = 1

// ── DEL CONTRATO AL BRUTO (NOM2b) ──
// De la nómina no se coge nada: solo las fechas y la jornada del contrato, y el salario mínimo del año, que es lo que cobran todos.
// Se compara sueldo (1 y 704) y parte de las pagas (60). Lo demás (incentivos, comisiones, horas, finiquito) no sale del contrato.
// Prueba los días, la jornada y el reparto de las pagas. NO prueba los cambios a mitad de mes, lo pactado, los grupos 8 a 11, las pagas aparte ni las fórmulas:
// en estas nóminas no hay ninguno. Eso, en tests/unit/nomina/bruto.test.ts.
interface Contrato extends FilaContrato { persona: string; jornada: string; coef: string }
const CONTRATOS = leer('contratos.txt').split('\n').map((l): Contrato => {
  const [persona, , alta, baja, jornada, coef] = l.split('|')
  return { persona, fecha_alta: alta, fecha_baja: baja || null, fecha_fin_prevista: null, antiguedad_reconocida: null, jornada, coef }
})
const contratoDe = (n: Nomina): { contrato: Contrato; aviso: string | null } => {
  const { contratos, aviso } = contratosDelMes(CONTRATOS.filter((c) => c.persona === n.persona), n.anio, n.mes)
  return { contrato: contratos[Number(n.recibo) - 1], aviso }
}
/** Los de Madrid que caen entre semana: con ellos salen los días laborables del listado. */
const FESTIVOS = ['2023-12-06', '2023-12-08', '2023-12-25', '2024-01-01', '2024-03-28', '2024-03-29', '2024-05-01', '2024-05-02', '2024-05-15', '2024-07-25', '2024-08-15', '2024-11-01', '2024-12-06', '2024-12-25',
  '2025-01-01', '2025-01-06', '2025-04-17', '2025-04-18', '2025-05-01', '2025-05-02', '2025-05-15', '2025-07-25', '2025-08-15', '2025-11-10', '2025-12-08', '2025-12-25',
  '2026-01-01', '2026-01-06', '2026-04-02', '2026-04-03', '2026-05-01', '2026-05-15']
const brutoCon = (n: Nomina, c: Contrato, minimo: number, conBaja = false) => calcularBruto({
  anio: n.anio, mes: n.mes, contrato: c, horasDia: 8, festivos: FESTIVOS, conceptos: CONCEPTOS, ausencias: conBaja ? [{ nombre: 'baja', desde: c.fecha_alta ?? '', hasta: null }] : [],
  condiciones: [{ vigente_desde: c.fecha_alta ?? '', vigente_hasta: null, grupo_cotizacion: '4', jornada: c.jornada, coef_parcial: c.coef, horas_semana: null, pagas_anuales: 14, pagas_prorrateadas: true }],
  salario: [{ concepto_codigo: '1', importe: minimo / 100, periodicidad: 'paga', origen: 'convenio', vigente_desde: c.fecha_alta ?? '', vigente_hasta: null, lote_id: null }],
})
const lineaDe = (b: Bruto, codigo: string): number => b.calculo.lineas.find((l) => l.codigo === codigo)?.centimos ?? 0
const cuentas = { iguales: 0, baja: 0, enteros: 0, enterosIguales: 0, seguidos: 0, netoIgual: 0, netoAntes: 0 }
const porQue = new Map<string, number>()
for (const n of NOMINAS) {
  const { contrato, aviso } = contratoDe(n)
  if (aviso) cuentas.seguidos++
  const suyo = valor('salario_minimo_mes', fecha(n))
  if (DIAS.get(n)?.baja) {
    if (brutoCon(n, contrato, suyo, true).ok) throw new Error('Una baja no puede salir calculada.')
    cuentas.baja++
    continue
  }
  const probar = (minimo: number) => {
    const r = brutoCon(n, contrato, minimo)
    if (!r.ok) throw new Error(r.faltan.join(' '))
    return { b: r.bruto, sueldo: lineaDe(r.bruto, '1') - de(n, '1', '704'), pagas: lineaDe(r.bruto, 'prorrata_pagas') - de(n, '60') }
  }
  const x = probar(suyo), antes = probar((n.mes <= 2 && valor('salario_minimo_mes', `${n.anio - 1}-12-31`)) || suyo)
  const iguales = (y: typeof x): boolean => y.sueldo === 0 && y.pagas === 0
  if (entero(n)) cuentas.enteros++
  // Y si los días y las horas que salen del contrato valen para el neto, con los importes de la nómina.
  const c = caso(n), suyos = distintas(n, { ...c, datos: { ...c.datos, ...x.b.datos, parcial: x.b.datos.parcial } })
  if (!distintas(n, c).length) cuentas.netoAntes++
  if (!suyos.length) cuentas.netoIgual++
  if (modo === 'detalle' && !suyos.length !== !distintas(n, c).length) console.log(`DÍAS ${n.persona} ${n.mes}/${n.anio}/${n.recibo} · ${suyos.length ? 'deja de ser igual' : 'pasa a ser igual'} · ${suyos.join(' · ')} · ${JSON.stringify(x.b.datos)} ${JSON.stringify(c.datos.parcial)}`)
  if (iguales(x)) { cuentas.iguales++; if (entero(n)) cuentas.enterosIguales++; continue }
  // El mismo cálculo, con el medio céntimo hacia abajo al llevar la parte de las pagas a su jornada.
  const mitadAbajo = Math.round(Math.ceil(Math.round(suyo / 12) * 2 * (Number(contrato.coef) || 1) - 0.5) * x.b.datos.dias / 30)
  const suma = (y: typeof x): boolean => Math.abs(y.sueldo + y.pagas) <= 1 && Math.abs(y.sueldo) <= 3 && Math.abs(y.pagas) <= 3
  const causa = iguales(antes) ? 'Se supo después · Cobró el salario mínimo del año anterior: el nuevo aún no estaba publicado'
    : x.sueldo === 0 && mitadAbajo === de(n, '60') ? 'Cegid lo hizo de otra manera · Medio céntimo hacia abajo en la parte de las pagas a tiempo parcial'
      : suma(x) ? 'Cegid lo hizo de otra manera · Dos o tres céntimos cambiados entre sueldo y pagas: suma lo mismo, o uno menos'
        : de(n, '704') > 0 && x.sueldo + x.pagas === 0 ? 'Cegid lo hizo de otra manera · Puso el plus del convenio y rebajó sueldo y pagas: el total es el mismo'
        : suma(antes) ? 'Se supo después · El salario mínimo del año anterior, y un céntimo cambiado de sueldo a pagas'
          : x.sueldo < 0 && x.sueldo * 2 === -de(n, '1') && x.pagas * 2 === -de(n, '60') && Number(contrato.coef) === 0.5 ? 'Cegid lo hizo de otra manera · Pagó a jornada completa con un contrato de media jornada'
            : x.pagas === 0 && Math.abs(x.sueldo) > 100 && Array.from({ length: 31 }, (_, k) => Math.round(suyo * (k + 1) / 30)).every((s) => s !== de(n, '1')) ? 'Cegid lo hizo de otra manera · Sueldo puesto a mano: las pagas son las de sus días y el sueldo no sale con ningún número de días'
              : 'SIN CAUSA'
  porQue.set(causa, (porQue.get(causa) ?? 0) + 1)
  if (modo === 'detalle') console.log(`BRUTO ${n.persona} ${n.mes}/${n.anio}/${n.recibo} · ${causa} · sueldo ${x.sueldo} (${antes.sueldo}), pagas ${x.pagas} (${antes.pagas}) · días ${x.b.datos.dias}, Cegid ${n.dias}`)
}
console.log(`\nDel contrato al bruto: ${NOMINAS.length} nóminas. Con baja, no se calculan: ${cuentas.baja}. Se comparan ${NOMINAS.length - cuentas.baja}: iguales ${cuentas.iguales}, distintas ${NOMINAS.length - cuentas.baja - cuentas.iguales}.`)
console.log(`De las que son de un mes entero, ${cuentas.enteros}: iguales ${cuentas.enterosIguales}. Con dos contratos seguidos que no suman 30 días: ${cuentas.seguidos}.`)
console.log(`Con los días y las horas del contrato, el neto sale igual en ${cuentas.netoIgual} (con los del listado, en ${cuentas.netoAntes}).`)
for (const [k, v] of [...porQue].sort()) console.log(`  ${String(v).padStart(3)} · ${k}`)
if (porQue.has('SIN CAUSA') || cuentas.netoIgual < cuentas.netoAntes) process.exitCode = 1

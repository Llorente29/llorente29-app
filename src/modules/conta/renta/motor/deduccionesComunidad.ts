// REN12 · Las deducciones del IRPF de 2026 de las comunidades, aparte de Madrid (deduccionesMadrid.ts). Leídas en boe.es el 25/12/2026:
//   Cataluña               DLeg 1/2024, arts. 612-1 a 612-15 (BOE-A-2024-6951)
//   Castilla-La Mancha     Ley 8/2013, arts. 1 a 13 (BOE-A-2014-1368)
//   Comunitat Valenciana   Ley 13/1997, art. 4 (BOE-A-1998-8202)
//   Galicia                DLeg 1/2011, art. 5 (BOE-A-2011-18161)
//
// Aquí se comprueba lo que depende de números: edad, grado de discapacidad, bases, hijos e incompatibilidades. Los demás requisitos (fianza,
// convivencia, inscripción de la entidad…) los comprueba quien prepara la renta: apuntar el dato es decir que se cumplen.
// Cada línea lleva su artículo y no una casilla: el modelo de 2026 no se publica hasta marzo de 2027.
//
// Lo que NO está y se apunta a mano en «Otras deducciones de su comunidad»: Cataluña, alquiler de víctimas de violencia machista (612-11) y
// talidomida (612-13); Valencia, bicicleta y patinete eléctricos (letra y), ayudas a la rehabilitación de barrios (letra m, 2.º) y las extraordinarias por la dana.

const r = (x: number) => Math.round(x + 1e-9)
const euros = (x: number) => `${(x / 100).toLocaleString('es-ES', { useGrouping: 'always' } as Intl.NumberFormatOptions)} €`
/** Un porcentaje de lo pagado, con su base y su deducción máximas. */
const pct = (x: number, tanto: number, maximo = Infinity, base = Infinity) => Math.min(r((Math.min(x, base) * tanto) / 100), maximo)

export interface DeduccionesComunidad {
  /** Lo apuntado: importes en céntimos, cuántos son, y 1 si es que sí. Las claves, en prerenta/camposComunidad.ts. */
  propias: Readonly<Record<string, number>>
  /** Alquiler pagado por la vivienda habitual. */
  alquiler?: number
  numerosa?: 'general' | 'especial'
  /** Tiene cónyuge y declaran por separado: lo que da derecho a los dos va a medias. */
  conConyuge?: boolean
  /** Las bases imponibles del otro progenitor y de los hijos; sin saberlas, no se cuenta lo que las mira. */
  otrasBases?: number
}
export interface FamiliarComunidad { edad: number; grado?: number; parte?: number; /** AAAA-MM-DD. */ nacimiento?: string }
export interface ContextoComunidad {
  ejercicio: number
  conjunta: boolean
  /** Las del declarante y, en una conjunta, la del cónyuge. */
  edades: readonly number[]
  grados: readonly number[]
  hijos: readonly FamiliarComunidad[]
  mayores: readonly FamiliarComunidad[]
  /** General y del ahorro. */
  baseImponible: number
  baseLiquidable: number
  /** El mínimo personal y familiar autonómico (0520), y la parte de los descendientes. */
  minimo: number
  minimoHijos: number
  cuotaIntegra: number
  cuotaEstatal: number
  /** Tipos medios generales, estatal más autonómico, en centésimas. */
  tipoMedio: number
  /** Lo demás que resta de la cuota autonómica. */
  otrasDeducciones: number
}
export interface LineaComunidad { casilla: string; importe: number; como: string }

class Cuaderno {
  readonly out: LineaComunidad[] = []
  readonly nombre: string
  readonly d: DeduccionesComunidad
  readonly c: ContextoComunidad
  readonly reparto: number
  /** El mayor grado de discapacidad de quien declara. */
  readonly grado: number
  constructor(nombre: string, d: DeduccionesComunidad, c: ContextoComunidad) {
    this.nombre = nombre; this.d = d; this.c = c
    this.reparto = d.conConyuge && !c.conjunta ? 0.5 : 1
    this.grado = Math.max(0, ...c.grados)
  }
  /** Lo apuntado con esa clave; 0 si no hay nada. */
  de = (clave: string) => Math.max(0, this.d.propias[clave] ?? 0)
  /** `no`: por qué no le corresponde. Lo que da cero no se escribe. */
  pon(articulo: string, importe: number, que: string, no: string | null | false = null) {
    if (importe <= 0) return
    this.out.push({ casilla: `${this.nombre}, ${articulo}`, importe: no ? 0 : r(importe), como: no ? `${que}: no le corresponde, ${no}` : `${que} (${articulo})` })
  }
  /** Por qué no toca, si la cifra pasa del límite de la individual o de la conjunta. */
  pasa(cifra: number, individual: number, conjunta: number, que = 'su base imponible') { const l = this.c.conjunta ? conjunta : individual; return cifra > l ? `${que} pasa de ${euros(l)}` : null }
  queda = () => Math.max(0, this.c.cuotaIntegra - this.c.otrasDeducciones - this.out.reduce((s, x) => s + x.importe, 0))
  alguno = (f: (edad: number) => boolean) => this.c.edades.some(f)
}
const parte = (x: FamiliarComunidad) => x.parte ?? 1
const suma = <T>(xs: readonly T[], f: (x: T, i: number) => number) => xs.reduce((s, x, i) => s + f(x, i), 0)
/** Los hijos en su orden, el mayor primero, como en el mínimo por descendientes. */
const enOrden = (hijos: readonly FamiliarComunidad[]) => [...hijos].sort((a, b) => b.edad - a.edad)
const nacidoEn = (x: FamiliarComunidad, c: ContextoComunidad) => c.ejercicio - x.edad
/** Nacieron este año el mismo día que otro. */
const deParto = (x: FamiliarComunidad, c: ContextoComunidad) => (x.edad === 0 ? c.hijos.filter((y) => y === x || (y.edad === 0 && !!x.nacimiento && y.nacimiento === x.nacimiento)).length : 0)

const dia = (y: number, m: number, d: number) => Date.UTC(y, m - 1, d) / 86_400_000
/** Qué parte del año tuvo menos de tres. Sin su fecha, todo el año hasta el que los cumple, que no cuenta. */
export function parteDelAnioConMenosDeTres(x: FamiliarComunidad, ejercicio: number): number {
  const f = /^(\d{4})-(\d\d)-(\d\d)$/.exec(x.nacimiento ?? '')
  if (!f) return x.edad < 3 ? 1 : 0
  const [y, m, d] = f.slice(1).map(Number), inicio = dia(ejercicio, 1, 1), fin = dia(ejercicio + 1, 1, 1)
  return Math.max(0, Math.min(fin, dia(y + 3, m, d)) - Math.max(inicio, dia(y, m, d))) / (fin - inicio)
}
/** En cuántos meses del año acaba el mes con tres o cuatro años cumplidos. */
export function mesesDeTresACuatro(x: FamiliarComunidad, ejercicio: number): number {
  const f = /^(\d{4})-(\d\d)-(\d\d)$/.exec(x.nacimiento ?? '')
  if (!f) return x.edad === 4 ? 12 : 0
  const [y, m, d] = f.slice(1).map(Number)
  let n = 0
  for (let k = 1; k <= 12; k++) { const ultimo = dia(ejercicio, k + 1, 1) - 1; if (ultimo >= dia(y + 3, m, d) && ultimo < dia(y + 5, m, d)) n++ }
  return n
}

// ── Cataluña ──
function cataluna(q: Cuaderno) {
  const { c, d, de } = q, nacidos = c.hijos.filter((x) => x.edad === 0)
  q.pon('art. 612-1', suma(nacidos, (x) => 300_00 * parte(x)) + de('acogidos') * 300_00 * q.reparto, 'Nacimiento, adopción o acogida: 300 € por cada uno, 150 € si son dos a declararlo')
  if (de('viudo')) q.pon('art. 612-2', c.hijos.length ? 300_00 : 150_00, 'Quedarse viudo, este año o en los dos anteriores')
  if (d.alquiler) {
    const familia = !!d.numerosa || !!de('monoparental')
    const alguna = q.alguno((e) => e <= 35) || !!de('paro') || q.grado >= 65 || (!!de('esViudo') && q.alguno((e) => e >= 65))
    q.pon('art. 612-3', pct(d.alquiler, 10, familia || c.conjunta ? 1_000_00 : 500_00), `Alquiler de la vivienda habitual: 10 %, máximo ${familia || c.conjunta ? '1.000' : '500'} €`,
      !familia && !alguna ? 'pide 35 años o menos, medio año en paro, discapacidad del 65 %, viudedad con 65 años, o familia numerosa o monoparental' : q.pasa(c.baseImponible - c.minimo, 30_000_00, 45_000_00, 'su base menos el mínimo personal y familiar'))
  }
  q.pon('art. 612-4', pct(de('rehabilitacion'), 1.5, Infinity, 9_040_00), 'Rehabilitar la vivienda habitual: 1,5 %, base máxima 9.040 €')
  q.pon('art. 612-5', de('interesesMaster'), 'Intereses de préstamos de la AGAUR para máster o doctorado')
  q.pon('art. 612-6', pct(de('donativoLengua'), 15, pct(c.cuotaIntegra, 10)), 'Donativos para la lengua catalana u occitana: 15 %, hasta el 10 % de la cuota')
  q.pon('art. 612-7', pct(de('donativoInvestigacion'), 30, pct(c.cuotaIntegra, 10)), 'Donativos para investigación: 30 %, hasta el 10 % de la cuota')
  q.pon('art. 612-8', pct(de('donativoAmbiente'), 15, pct(c.cuotaIntegra, 5)), 'Donativos para el medio ambiente: 15 %, hasta el 5 % de la cuota')
  q.pon('art. 612-9', Math.min(pct(de('empresasNuevas'), 40) + pct(de('empresasUniversidad'), 50), 12_000_00), 'Acciones de empresas nuevas: 40 %, o 50 % si son de universidades, máximo 12.000 €')
  if (de('dosPagadores')) q.pon('art. 612-10', c.cuotaIntegra - c.cuotaEstatal, 'Obligado a declarar por tener más de un pagador: lo que la cuota catalana pasa de la estatal')
  q.pon('art. 612-12', pct(de('cooperativas'), 20, 3_000_00), 'Aportaciones a cooperativas agrarias y de vivienda: 20 %, máximo 3.000 €')
  q.pon('art. 612-14', pct(de('bosques'), 15, pct(c.cuotaIntegra, 5)), 'Inversiones en terrenos forestales: 15 %, hasta el 5 % de la cuota')
  q.pon('art. 612-15', de('celiacos') * 250_00 * q.reparto, 'Celíacos en la familia: 250 € por cada uno, a medias con el cónyuge')
}

// ── Castilla-La Mancha ──
function castillaLaMancha(q: Cuaderno) {
  const { c, d, de } = q
  const general = q.pasa(c.baseImponible, 27_000_00, 36_000_00), baja = q.pasa(c.baseImponible, 12_500_00, 25_000_00), menosHijos = c.baseImponible - c.minimoHijos
  // Sin contar el prorrateo: 100 € por un nacido, 500 € por dos y 900 € por tres o más.
  const nacidos = c.hijos.filter((x) => x.edad === 0)
  if (nacidos.length) q.pon('art. 1', [100_00, 500_00, 900_00][Math.min(nacidos.length, 3) - 1] * parte(nacidos[0]), 'Nacimiento o adopción: 100 €, 500 € si son dos y 900 € si son tres o más', general)

  // Arts. 2, 2 bis y 4, y los alquileres que son incompatibles con cada uno (art. 13.3): se queda lo que más quita.
  const con65 = c.hijos.some((x) => (x.grado ?? 0) >= 65) || q.grado >= 65
  const fijas = [
    { articulo: 'art. 2', importe: general || !d.numerosa ? 0 : (d.numerosa === 'especial' ? (con65 ? 900_00 : 400_00) : con65 ? 300_00 : 200_00) * q.reparto, que: 'Familia numerosa', pide: !!d.numerosa },
    { articulo: 'art. 2 bis', importe: general || !de('monoparental') ? 0 : 200_00, que: 'Familia monoparental: 200 €', pide: !!de('monoparental') },
    { articulo: 'art. 4', importe: general ? 0 : c.grados.filter((g) => g >= 65).length * 300_00, que: 'Discapacidad del 65 % o más: 300 €', pide: q.grado >= 65 },
  ]
  if (d.alquiler) {
    const joven = q.alguno((e) => e < 36), pequeno = joven && !!de('municipioPequeno'), libre = joven || !!de('dacion')
    const importe = pequeno ? pct(d.alquiler, 20, 612_00) : pct(d.alquiler, 15, 500_00)
    const no = q.pasa(menosHijos, 12_500_00, 25_000_00, 'su base menos el mínimo por descendientes')
    const cambio = libre ? undefined : fijas.filter((x) => x.pide).sort((a, b) => a.importe - b.importe)[0]
    const que = pequeno ? 'Alquiler de la vivienda habitual en un municipio pequeño: 20 %, máximo 612 €' : 'Alquiler de la vivienda habitual: 15 %, máximo 500 €'
    if (!libre && !cambio) q.pon('art. 9', importe, que, 'pide menos de 36 años, familia numerosa o monoparental, discapacidad del 65 % o venir de una dación en pago')
    else if (no || !cambio || importe > cambio.importe) { q.pon('art. 9', importe, que, no); if (cambio && !no) cambio.importe = 0 }
  }
  for (const f of fijas) if (f.pide && (f.importe || general)) q.pon(f.articulo, f.importe || 1, f.que, general)

  const [n, numerosa] = [c.hijos.length, !!d.numerosa]
  const porHijo = numerosa ? (menosHijos <= (c.conjunta ? 40_000_00 : 30_000_00) ? (c.conjunta ? 300_00 : 150_00) : 0)
    : (c.conjunta ? [[12_000_00, 200_00], [20_000_00, 100_00], [25_000_00, 75_00]] : [[6_500_00, 100_00], [10_000_00, 75_00], [12_500_00, 50_00]]).find(([hasta]) => menosHijos <= hasta)?.[1] ?? 0
  const estudios = de('libros') + pct(de('actividades'), 15)
  q.pon('art. 3', porHijo ? Math.min(estudios, porHijo * n) : estudios, 'Libros de texto, y 15 % de idiomas, refuerzo y residencia de estudiantes, con un máximo por hijo', !n ? 'pide hijos con derecho al mínimo' : porHijo ? null : 'su base menos el mínimo por descendientes pasa del límite')
  const topes = suma(c.hijos, (x) => (x.edad < 3 ? 500_00 : x.edad === 3 ? 250_00 : 0) * parte(x)), media = c.hijos.length ? parte(enOrden(c.hijos)[n - 1]) : 1
  q.pon('art. 3 bis', topes ? Math.min(pct(de('guarderia'), 30) * media, topes) : pct(de('guarderia'), 30), 'Guardería: 30 %, máximo 500 € por hijo menor de 3 años', topes ? general : 'pide hijos menores de 3 años')
  q.pon('art. 5', suma([...c.hijos, ...c.mayores].filter((x) => (x.grado ?? 0) >= 65), (x) => 300_00 * parte(x)), 'Hijos o mayores a cargo con discapacidad del 65 % o más: 300 € por cada uno', general)
  const suyos = c.edades.filter((e, i) => e >= 75 && (c.grados[i] ?? 0) < 65).length
  q.pon('art. 6', suyos * 150_00 + suma(c.mayores.filter((x) => x.edad >= 75 && (x.grado ?? 0) < 65), (x) => 150_00 * parte(x)), 'Mayores de 75 años: 150 € por cada uno', general)
  const menores = de('acogidos')
  q.pon('art. 7', (menores ? 500_00 + (menores - 1) * 600_00 : 0) * q.reparto, 'Menores acogidos: 500 € por el primero y 600 € por los demás', baja)
  q.pon('art. 8', de('mayoresAcogidos') * 600_00 * q.reparto, 'Mayores o personas con discapacidad acogidos: 600 € por cada uno', baja)
  q.pon('art. 10', pct(Math.min(de('donativos'), pct(c.baseLiquidable, 10)), 15), 'Donativos para cooperación, pobreza y discapacidad: 15 %, hasta el 10 % de la base liquidable')
  q.pon('art. 11', pct(de('donativoInvestigacion'), 15, pct(c.cuotaIntegra, 10)), 'Donativos para investigación: 15 %, hasta el 10 % de la cuota')
  q.pon('art. 11 bis', pct(Math.min(de('donativoCultura'), pct(c.baseLiquidable, 10)), 15), 'Donativos y restauración del patrimonio cultural: 15 %, hasta el 10 % de la base liquidable')

  // Los arts. 12 y 12 ter son incompatibles entre sí.
  const rural = pct(de('viviendaRural'), 15, Infinity, 12_000_00)
  const intereses = q.alguno((e) => e < 40) && !general ? Math.min(de('interesesVariable'), baja ? 100_00 : 150_00) : 0
  if (rural >= intereses) q.pon('art. 12 ter', rural, 'Comprar o rehabilitar la vivienda habitual en un municipio rural: 15 %, base máxima 12.000 €')
  if (intereses > rural || (!rural && !intereses)) q.pon('art. 12', intereses || de('interesesVariable'), 'Intereses de la primera vivienda, con préstamo a interés variable: máximo 150 €, o 100 € según su base', intereses ? null : general ?? 'es para menores de 40 años')
  q.pon('art. 12 bis', pct(c.cuotaIntegra, de('zonaRural')), `Vivir en una zona despoblada: ${de('zonaRural')} % de la cuota autonómica`)
  if (de('traslado')) q.pon('art. 12 quater', 500_00, 'Mudarse por trabajo a una zona despoblada: 500 €', q.pasa(c.baseLiquidable, 22_945_99, 31_484_99, 'su base liquidable'))
  q.pon('art. 12 sexies', pct(de('empresasNuevas'), 20, 4_000_00), 'Acciones de empresas nuevas: 20 %, máximo 4.000 €')
  q.pon('art. 12 septies', pct(de('economiaSocial'), 20, 4_000_00), 'Aportaciones a cooperativas y economía social: 20 %, máximo 4.000 €')
  q.pon('art. 12 octies', pct(de('cuentaVivienda'), 15, 750_00), 'Cuenta para comprar la primera vivienda: 15 %, máximo 750 €', q.alguno((e) => e <= 36) ? general : 'es para menores de 36 años')
  q.pon('art. 12 nonies', pct(de('perroAsistencia'), 30, 100_00), 'Veterinario del perro de asistencia: 30 %, máximo 100 €', general)
}

// ── Comunitat Valenciana ──
function valenciana(q: Cuaderno) {
  const { c, d, de } = q, bl = c.baseLiquidable, familia = !!d.numerosa || !!de('monoparental')
  /** Art. 4.Cuatro y Cinco: entero hasta un punto, y de ahí al límite baja en línea recta. */
  const tramo = (individual: number, conjunta: number, ancho: number) => {
    const limite = c.conjunta ? conjunta : individual, desde = limite - ancho
    return { f: bl > limite ? 0 : bl > desde ? 1 - (bl - desde) / ancho : 1, no: bl >= limite ? `su base liquidable llega a ${euros(limite)}` : null }
  }
  const general = tramo(30_000_00, 47_000_00, 3_000_00), especial = tramo(35_000_00, 58_000_00, 4_000_00), salud = tramo(60_000_00, 78_000_00, 6_000_00)
  /** Si baja por la base, se dice. */
  const pon = (letra: string, importe: (f: number) => number, que: string, t = general, no: string | null = null) => {
    const falta = no ?? t.no
    q.pon(`art. 4.Uno.${letra}`, importe(falta ? 1 : t.f), t.f > 0 && t.f < 1 && !falta ? `${que}; reducida al ${Math.round(t.f * 100)} % por su base` : que, falta)
  }
  const orden = [600_00, 750_00, 900_00], hijos = enOrden(c.hijos)
  // Los nacidos antes de 2025 siguen con los 300 € de la ley de entonces.
  pon('a', (f) => suma(hijos, (x, i) => (x.edad <= 2 ? (nacidoEn(x, c) < 2025 ? 300_00 : orden[Math.min(i, 2)]) * parte(x) * f : 0)) + suma(Array.from({ length: Math.min(de('acogidos'), 20) }), (_, i) => orden[Math.min(i, 2)] * q.reparto * f),
    'Hijos nacidos este año o en los dos anteriores, y menores acogidos: 600 €, 750 € o 900 € según el orden')
  const mellizos = hijos.find((x) => deParto(x, c) > 1)
  if (mellizos) pon('b', (f) => 246_00 * parte(mellizos) * f, 'Parto o adopción múltiple: 246 €')
  const nacidos65 = hijos.filter((x) => x.edad === 0 && (x.grado ?? 0) >= 65)
  pon('c', (f) => suma(nacidos65, (x) => (hijos.filter((y) => (y.grado ?? 0) >= 65).length > 1 ? 303_00 : 246_00) * parte(x) * f), 'Nacimiento de un hijo con discapacidad del 65 % o más: 246 €, o 303 € si convive con otro')
  if (familia) pon('d', (f) => (d.numerosa === 'especial' ? 660_00 : 330_00) * q.reparto * f, 'Familia numerosa o monoparental: 330 €, o 660 € la especial', d.numerosa === 'especial' ? especial : general)

  // La persona empleada en casa (letra i) es incompatible con la guardería (e), la conciliación (f) y los ascendientes (h).
  const conDerecho = (x: FamiliarComunidad) => x.edad >= 75 || (x.edad >= 65 && (x.grado ?? 0) >= 65)
  const menosDe3 = suma(hijos, (x) => parteDelAnioConMenosDeTres(x, c.ejercicio) * parte(x)), media = hijos.length ? parte(hijos[hijos.length - 1]) : 1
  const guarderia = (f: number) => (menosDe3 ? Math.min(pct(de('guarderia'), 15) * media, 297_00 * menosDe3 * f) : pct(de('guarderia'), 15))
  const conciliacion = (f: number) => (de('madreTrabaja') ? suma(hijos, (x) => (460_00 * mesesDeTresACuatro(x, c.ejercicio)) / 12) * f : 0)
  const mayores = (f: number) => suma(c.mayores.filter(conDerecho), (x) => 197_00 * parte(x) * f)
  const pequenos = hijos.filter((x) => x.edad < 5).length, ancianos = c.mayores.filter(conDerecho).length
  const topeHogar = pequenos ? (pequenos > 1 || de('monoparental') ? 1_100_00 : 660_00) : ancianos > 1 ? 550_00 : ancianos ? 330_00 : 0
  const hogar = (f: number) => (topeHogar ? Math.min(pct(de('empleadaDeHogar'), 50), topeHogar * q.reparto * f) : pct(de('empleadaDeHogar'), 50))
  const f = general.no ? 1 : general.f, otras = (menosDe3 ? guarderia(f) : 0) + conciliacion(f) + mayores(f)
  if (de('empleadaDeHogar') && (!topeHogar || hogar(f) > otras)) pon('i', hogar, 'Persona empleada en casa para cuidar: 50 % de sus cuotas, con un máximo', general, topeHogar ? null : 'pide hijos menores de 5 años o mayores a cargo de 75')
  if (!de('empleadaDeHogar') || !topeHogar || hogar(f) <= otras) {
    pon('e', guarderia, 'Guardería: 15 %, máximo 297 € por hijo menor de 3 años', general, menosDe3 ? null : 'pide hijos menores de 3 años')
    pon('f', conciliacion, 'Conciliación de la madre que trabaja: 460 € al año por hijo de 3 o 4 años, por meses')
    pon('h', mayores, 'Mayores de 75 años a cargo, o de 65 con discapacidad: 197 € por cada uno')
  }
  if (de('mayorConDiscapacidad')) pon('g', (x) => 197_00 * x, 'Mayor de 65 años con discapacidad: 197 €', general, c.edades.some((e, i) => e >= 65 && (c.grados[i] ?? 0) >= 33) ? null : 'pide 65 años y discapacidad del 33 %')
  q.pon('art. 4.Uno.j', pct(de('alquileresCobrados'), 5, Infinity, 3_300_00), 'Alquilar una vivienda sin pasar del precio de referencia: 5 % de lo cobrado, base máxima 3.300 €')
  pon('k', (x) => pct(de('compraJoven'), 5) * x, 'Primera vivienda antes de cumplir los 36: 5 % de lo pagado', general, q.alguno((e) => e <= 35) ? null : 'es hasta los 35 años')
  pon('l', (x) => pct(de('compraDiscapacidad'), 5) * x, 'Vivienda de quien tiene discapacidad: 5 % de lo pagado', general, q.grado >= 33 ? null : 'pide discapacidad del 65 %, o del 33 % si es intelectual o mental')
  if (de('ayudaVivienda') && !de('compraJoven') && !de('compraDiscapacidad')) q.pon('art. 4.Uno.m', 112_00, 'Vivienda pagada con ayudas de la Generalitat: 112 €')
  if (d.alquiler) {
    const cuantas = Math.min((q.alguno((e) => e <= 35) ? 1 : 0) + (q.grado >= 65 ? 1 : 0), 2), [t, m] = [[20, 800_00], [25, 950_00], [30, 1_100_00]][cuantas]
    pon('n', (x) => pct(d.alquiler!, t, m * q.reparto * x), `Alquiler de la vivienda habitual: ${t} %, máximo ${euros(m)}${q.reparto < 1 ? ' entre los dos' : ''}`)
  }
  pon('ñ', (x) => pct(de('alquilerTrabajo'), 10, 224_00 * x), 'Alquiler por trabajar en otro municipio, a más de 50 km: 10 %, máximo 224 €')
  q.pon('art. 4.Uno.o', pct(de('renovables'), 40, Infinity, 8_800_00) + pct(de('renovablesSegunda'), 20, Infinity, 8_800_00), 'Placas solares y otras renovables: 40 % en la vivienda habitual y 20 % en la segunda, base máxima 8.800 € en cada una')
  const donativo = (x: number) => pct(Math.min(x, 250_00), 20) + pct(Math.max(0, x - 250_00), 25)
  q.pon('art. 4.Uno.p', donativo(de('donativoAmbiente')), 'Donativos para el medio ambiente: 20 % de los primeros 250 € y 25 % del resto')
  // Las tres comparten la base máxima: el 30 % de la base liquidable (art. 4.Dos).
  let base = pct(bl, 30)
  for (const [letra, clave, que] of [['q', 'donativoPatrimonio', 'Donativos para el patrimonio cultural valenciano'], ['r', 'donativoValenciano', 'Donativos para fomentar el valenciano'], ['s', 'donativoCultura', 'Donativos para cultura, ciencia y deporte']] as const) {
    const x = Math.min(de(clave), base)
    base -= x
    q.pon(`art. 4.Uno.${letra}`, donativo(x), `${que}: 20 % de los primeros 250 € y 25 % del resto`)
  }
  pon('u', (x) => pct(de('interesesDeMas'), 50, 100_00 * x), 'Subida de los intereses de la hipoteca: 50 % de lo que han subido, máximo 100 €')
  pon('v', (x) => de('materialEscolar') * 110_00 * q.reparto * x, 'Material escolar con uno de los padres en paro: 110 € por hijo en primaria o ESO')
  const accesible = Math.min(de('obrasAccesibilidad'), 5_500_00)
  pon('w', (x) => (pct(accesible, 50) + pct(Math.min(de('obras'), 5_500_00 - accesible), 20)) * x, 'Obras en la vivienda habitual: 20 %, o 50 % las de accesibilidad, base máxima 5.500 €')
  q.pon('art. 4.Uno.x', pct(de('abonoCultural'), 21, Infinity, 165_00), 'Abono cultural: 21 %, base máxima 165 €', bl >= 50_000_00 ? 'su base liquidable llega a 50.000 €' : null)
  q.pon('art. 4.Uno.z', pct(de('empresasNuevas'), 30, 6_600_00) + pct(de('empresasInnovadoras'), 45, 15_000_00), 'Acciones de empresas nuevas: 30 % hasta 6.600 €, o 45 % hasta 15.000 € si son innovadoras')
  if (de('despoblacion')) {
    // Lo de más por hijo no se suma a las letras a, b y c por el mismo hijo.
    const libres = hijos.filter((x) => general.no || x.edad > 2), mas = libres.length ? [132_00, 198_00, 264_00][Math.min(libres.length, 3) - 1] * parte(libres[0]) : 0
    q.pon('art. 4.Uno.aa', 330_00 + mas, 'Vivir en un municipio en riesgo de despoblación: 330 €, y más con hijos')
  }
  if (de('fertilidad')) pon('ab', (x) => 100_00 * x, 'Tratamiento de fertilidad entre los 40 y los 45 años: 100 €')
  const enfermo = familia ? 150_00 : 100_00
  for (const [n, clave, t, m, que] of [[1, 'enfermedadRara', 100, enfermo, 'Enfermedades raras o crónicas complejas'], [2, 'alzheimer', 100, enfermo, 'Alzhéimer o daño cerebral'], [3, 'dentista', 30, 150_00, 'Dentista'], [4, 'saludMental', 30, 150_00, 'Salud mental'], [5, 'gafas', 30, 100_00, 'Gafas y lentillas']] as const)
    pon(`ac.${n}`, (x) => pct(de(clave), t, m * x), `${que}: ${t === 100 ? '' : `${t} %, `}máximo ${euros(m)}`, salud)
  const deporte = c.edades.some((e) => e >= 75) || q.grado >= 65 ? 100 : c.edades.some((e) => e >= 65) || q.grado >= 33 ? 50 : 30
  pon('ad', (x) => pct(de('deporte'), deporte, 150_00 * x), `Gimnasio, deporte y fisioterapia: ${deporte} %, máximo 150 €`, salud)
  pon('ae', (x) => Math.min(de('musica'), 150_00 * x), 'Estudios de música, instrumentos y conciertos: máximo 150 €', salud)
  // La última: mira lo que queda de cuota.
  if (c.hijos.length >= 2 && d.otrasBases != null) q.pon('art. 4.Uno.t', pct(q.queda(), 10), 'Dos o más hijos: 10 % de lo que queda de la cuota autonómica', c.baseImponible + d.otrasBases > 30_000_00 ? 'las bases de los padres y los hijos pasan de 30.000 €' : null)
}

// ── Galicia ──
function galicia(q: Cuaderno) {
  const { c, d, de } = q, neta = c.baseImponible - c.minimo, hijos = enOrden(c.hijos)
  const limite = q.pasa(neta, 22_000_00, 31_000_00, 'su base menos el mínimo personal y familiar')
  q.pon('art. 5.Dos', suma(hijos, (x, i) => {
    if (x.edad > 2 || (x.edad > 0 && neta > 31_000_00)) return 0
    const cuanto = neta <= 22_000_00 ? [360_00, 1_200_00, 2_400_00][Math.min(i, 2)] : deParto(x, c) > 1 ? 360_00 : 300_00
    return cuanto * (x.edad === 0 && de('municipioPequeno') ? 1.2 : 1) * ((x.grado ?? 0) >= 33 ? 2 : 1) * parte(x)
  }), 'Hijos nacidos este año o en los dos anteriores: de 300 € a 2.400 € según la base y el orden')
  const doble = q.grado >= 65 || hijos.some((x) => (x.grado ?? 0) >= 65) ? 2 : 1, media = hijos.length ? parte(hijos[hijos.length - 1]) : q.reparto
  if (d.numerosa) q.pon('art. 5.Tres', ((d.numerosa === 'especial' ? 400_00 : 250_00) + 250_00 * Math.max(0, hijos.length - 2)) * doble * media, 'Familia numerosa: 250 €, o 400 € la especial, y 250 € más por cada hijo desde el tercero')
  else if (hijos.length === 2) q.pon('art. 5.Tres', 250_00 * doble * media, 'Familia con dos hijos: 250 €')
  q.pon('art. 5.Cuatro', de('acogidos') * 300_00 * q.reparto, 'Menores acogidos: 300 € por cada uno')
  const pequenos = hijos.filter((x) => x.edad <= 3)
  q.pon('art. 5.Cinco', pct(de('cuidadoHijos'), 30, pequenos.length > 1 ? 600_00 : 400_00) * media, 'Escuela infantil o empleada para cuidar a los hijos: 30 %, máximo 400 €, o 600 € si son dos o más', pequenos.length ? limite : 'pide hijos de 3 años o menos')
  q.pon('art. 5.Seis', pct(de('ayudaTerceros'), 10, 600_00), 'Ayuda de terceras personas: 10 %, máximo 600 €', c.edades.some((e, i) => e >= 65 && (c.grados[i] ?? 0) >= 65) ? limite : 'pide 65 años y discapacidad del 65 %')
  if (d.alquiler) {
    const dos = hijos.filter((x) => x.edad < 18).length >= 2, x2 = q.grado >= 33 ? 2 : 1, [t, m] = dos ? [20 * x2, 600_00 * x2] : [10 * x2, 300_00 * x2]
    q.pon('art. 5.Siete', pct(d.alquiler, t, m * q.reparto), `Alquiler de la vivienda habitual: ${t} %, máximo ${euros(m)}${q.reparto < 1 ? ' entre los dos' : ''}`, q.alguno((e) => e <= 35) ? q.pasa(c.baseImponible, 22_000_00, 22_000_00) : 'es hasta los 35 años')
  }
  q.pon('art. 5.Ocho', pct(de('internet'), 30, 100_00), 'Contratar internet de alta velocidad en casa: 30 %, máximo 100 €')
  q.pon('art. 5.Nueve', pct(de('empresasNuevas'), 30, 6_000_00) + pct(de('empresasInnovadoras'), 45, 9_000_00), 'Acciones de empresas nuevas: 30 % hasta 6.000 €, o 45 % hasta 9.000 € si son innovadoras')
  q.pon('art. 5.Diez', pct(de('empresasFinanciadas'), 30, 20_000_00) + pct(de('empresasFinanciadasInnovadoras'), 45, 35_000_00), 'Capital, préstamos y avales a empresas nuevas: 30 % hasta 20.000 €, o 45 % hasta 35.000 € si son innovadoras')
  q.pon('art. 5.Once', pct(de('empresasExpansion'), 15, 4_000_00) / 4, 'Empresas en expansión, en bolsa: 15 %, máximo 4.000 €, en cuatro años')
  q.pon('art. 5.Doce', pct(de('donativoInvestigacion'), 25, pct(c.cuotaIntegra, 10)), 'Donativos para investigación: 25 %, hasta el 10 % de la cuota')
  // Las renovables (trece) y la eficiencia energética (dieciocho) son incompatibles: la que más quita.
  const renovables = pct(de('renovables'), 5, 280_00), eficiencia = pct(de('eficiencia'), 15, Infinity, 9_000_00) + Math.min(de('certificadoEnergetico'), 150_00)
  if (renovables > eficiencia) q.pon('art. 5.Trece', renovables, 'Calefacción o agua caliente con renovables: 5 %, máximo 280 €')
  else q.pon('art. 5.Dieciocho', eficiencia, 'Obras de eficiencia energética: 15 %, base máxima 9.000 €, y hasta 150 € del certificado')
  q.pon('art. 5.Catorce', pct(de('centroHistorico'), 15, 9_000_00), 'Rehabilitar en un centro histórico: 15 %, máximo 9.000 €')
  q.pon('art. 5.Quince', pct(de('empresasAgrarias'), 20, 20_000_00), 'Invertir en empresas agrarias: 20 %, máximo 20.000 €')
  q.pon('arts. 5.Dieciséis, Diecinueve, Veinticuatro y Veintiséis', (de('ayudasPublicas') * c.tipoMedio) / 10_000, 'Ayudas públicas que no deben pagar: su importe por los tipos medios')
  q.pon('art. 5.Veinte', pct(de('aldeaHabitual'), 15, Infinity, 9_000_00) + pct(de('aldeaOtra'), 15, Infinity, 4_500_00), 'Vivienda en una aldea modelo: 15 %, base máxima 9.000 € la habitual y 4.500 € otra')
  q.pon('art. 5.Veintiuno', pct(de('proyectosInteres'), 20, Infinity, 10_000_00), 'Proyectos de especial interés: 20 %, base máxima 10.000 €')
  q.pon('art. 5.Veintidós', pct(de('arreglarParaAlquilar'), 15, Infinity, 3_000_00), 'Arreglar una vivienda vacía para alquilarla: 15 %, base máxima 3.000 € al año')
  q.pon('art. 5.Veintitrés', de('viviendasVacias') * 500_00, 'Viviendas vacías que se alquilan: 500 € por cada una')
  const colegio = hijos.filter((x) => x.edad >= 6 && x.edad <= 17)
  q.pon('art. 5.Veinticinco', pct(de('librosTexto'), 15, colegio.length ? 105_00 * colegio.length : Infinity) * media, 'Libros de texto y material escolar: 15 %, máximo 105 € por hijo', colegio.length ? null : 'pide hijos en primaria o ESO')
}

/** Por la clave de `Datos.ccaa`. */
const DE: Readonly<Record<string, { nombre: string; desde: number; calcula: (q: Cuaderno) => void }>> = {
  CATALUNA: { nombre: 'Cataluña', desde: 2026, calcula: cataluna },
  CASTILLA_LA_MANCHA: { nombre: 'Castilla-La Mancha', desde: 2026, calcula: castillaLaMancha },
  VALENCIANA: { nombre: 'Comunitat Valenciana', desde: 2026, calcula: valenciana },
  GALICIA: { nombre: 'Galicia', desde: 2026, calcula: galicia },
}
/** Si el motor calcula las de esa comunidad en ese ejercicio. `comunidad`: como en mesa/comunidades.ts o en mayúsculas. */
export const calculaLasDe = (comunidad: string | null, ejercicio: number) => { const x = DE[(comunidad ?? '').toUpperCase()]; return !!x && ejercicio >= x.desde }

export function calcularComunidad(ccaa: string, d: DeduccionesComunidad, c: ContextoComunidad): LineaComunidad[] {
  if (!calculaLasDe(ccaa, c.ejercicio)) throw new Error(`Las deducciones de ${DE[ccaa]?.nombre ?? ccaa} de ${c.ejercicio} no se calculan`)
  const q = new Cuaderno(DE[ccaa].nombre, d, c)
  DE[ccaa].calcula(q)
  return q.out
}

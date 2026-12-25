// Las deducciones de la Comunidad de Madrid en el IRPF: DLeg 1/2010 (BOCM-m-2010-90068), arts. 4 a 18, leído en boe.es el 24/12/2026.
// Son las mismas en 2025 y 2026, menos la de estudios de los jóvenes que trabajan (art. 12 ter), nueva en 2026.
//
// Aquí se comprueban los límites que dependen de números (edad, bases, importes). Lo demás (parentesco, tiempo de permanencia, fianza,
// inscripción de la fundación…) lo comprueba quien prepara la renta: apuntar el dato es decir que se cumple.
// El alquiler (art. 8) y el cuidado de ascendientes (art. 7 bis) están en calcular.ts, en las casillas 1130 y 1115.

const r = (x: number) => Math.round(x + 1e-9)

/** «parte»: 0,5 si el hijo o el acogido da derecho también a otro y declaran por separado. */
type Parte = { parte?: number }

export interface DeduccionesMadrid {
  /** Cuántos son en la unidad familiar y las bases imponibles de los demás: varias deducciones miran las de todos. */
  unidad?: { miembros: number; otrasBases: number }
  /** Art. 4: hijos nacidos o adoptados este año o en los dos anteriores. `multiple`: parto o adopción múltiple, y es su primer año. */
  nacimientos?: ({ multiple?: boolean } & Parte)[]
  /** Art. 5: adopciones internacionales del año. `conAmbos`: convive con los dos padres. */
  adopcionesInternacionales?: ({ conAmbos?: boolean } & Parte)[]
  /** Art. 6: menores acogidos más de 183 días, en su orden. Art. 7: mayores de 65 o con discapacidad, sin ser familia. */
  menoresAcogidos?: ({ orden: number } & Parte)[]
  mayoresAcogidos?: Parte[]
  /** Art. 8 bis: conservación, contrato, seguros y certificado de lo alquilado como vivienda. */
  gastosDeArrendador?: number
  /** Art. 8 ter: viviendas vacías alquiladas este año; `parte`, su porcentaje de propiedad en tanto por uno. */
  viviendasVacias?: Parte[]
  /** Art. 9: donativos a fundaciones y clubes deportivos de Madrid. */
  donativos?: number
  /** Art. 10: lo pagado de más en intereses frente al euríbor de diciembre de 2022. */
  interesesDeMas?: number
  /** Art. 10 bis: contribuyentes que se mudan a un municipio de menos de 2.500 habitantes (este año o el pasado). */
  mudanzaDespoblacion?: number
  /** Arts. 10 ter y 13: precio, con gastos, de la vivienda comprada en los diez últimos años. */
  viviendaDespoblacion?: number
  viviendaPorNacimiento?: number
  /** Art. 11: lo pagado por cada hijo, ya sin becas. `primerCiclo`: infantil de 0 a 3 años, donde solo cuenta la escolaridad. */
  estudios?: ({ escolaridad?: number; idiomas?: number; uniforme?: number; primerCiclo?: boolean } & Parte)[]
  /** Art. 11 bis: cuotas de la Seguridad Social de la persona empleada en casa. */
  empleadaDeHogar?: { cuotas: number; numerosa?: boolean }
  /** Art. 12: intereses de la hipoteca hasta el mes anterior a cumplir los 30. */
  interesesHipotecaJoven?: number
  /** Art. 12 bis: intereses de préstamos para estudiar. Art. 12 ter (2026): matrícula de quien estudia y trabaja. */
  interesesEstudios?: number
  matricula?: number
  /** Art. 13 bis: familia numerosa reconocida este año o en los dos anteriores. */
  numerosa?: 'general' | 'especial'
  /** Art. 14: con dos descendientes o más, la suma de las bases del otro progenitor y de los hijos. */
  dosDescendientes?: { otrasBases: number }
  /** Art. 15: acciones de empresas nuevas; y de las de universidades, laborales y cooperativas. */
  empresasNuevas?: number
  empresasUniversidadOLaborales?: number
  /** Art. 16: contribuyentes que se dan de alta como autónomos por primera vez. */
  autoempleo?: number
  /** Art. 17: ampliaciones de capital y salidas a bolsa en el segmento de empresas en expansión. */
  mercadoAlternativo?: number
  /** Art. 17 bis: inversiones de quien se muda del extranjero, y lo pendiente de años anteriores. */
  inversionDesdeExtranjero?: number
  desdeExtranjeroPendiente?: number
}

/** Art. 12 ter: nueva en 2026, sin casilla hasta que la AEAT publique el modelo. */
export const MATRICULA_2026 = 'Madrid, art. 12 ter'
/** Las casillas que suman en la (0564), además del alquiler y los ascendientes. */
export const CASILLAS_MADRID = ['1039', '1040', '1041', '1042', '1116', '2021', '1049', '2020', '2026', '2027', '1044', '1050', '1117', '1118', MATRICULA_2026, '1119', '1120', '1046', '1047', '1048', '1045', '2030'] as const

/** Quita lo que pide menos años de los que tiene. Se mira persona a persona, también antes de juntar una conjunta. */
export function soloPorEdad(d: DeduccionesMadrid, edad: number): DeduccionesMadrid {
  const x = { ...d }
  if (edad >= 35) { delete x.mudanzaDespoblacion; delete x.autoempleo }
  if (edad > 30) delete x.interesesHipotecaJoven
  if (edad >= 30) delete x.matricula
  return x
}

export interface ContextoMadrid {
  ejercicio: number
  conjunta: boolean
  descendientes: number
  /** Base imponible general y del ahorro. */
  baseImponible: number
  baseLiquidable: number
  cuotaIntegra: number
  /** Lo demás que resta de la cuota autonómica: la parte autonómica de las estatales, el alquiler y los ascendientes. */
  otrasDeducciones: number
}

/** Límites del art. 18. */
export const LIMITES_MADRID = { acogidosYAlquiler: { individual: 26_414_22, conjunta: 37_322_20 }, nacimiento: { individual: 30_930_00, conjunta: 37_322_20 }, unidad: 61_860_00, porMiembro: 30_930_00 }

export function calcularMadrid(d: DeduccionesMadrid, c: ContextoMadrid): { casilla: string; importe: number; como: string }[] {
  const out: { casilla: string; importe: number; como: string }[] = []
  const modo = c.conjunta ? 'conjunta' : 'individual'
  const e = (x: number) => `${(x / 100).toLocaleString('es-ES', { useGrouping: 'always' } as Intl.NumberFormatOptions)} €`
  const unidad = () => {
    if (!d.unidad) throw new Error('Deducciones de Madrid: faltan cuántos son en la unidad familiar y las bases de los demás')
    return { suma: c.baseImponible + d.unidad.otrasBases, tope: LIMITES_MADRID.porMiembro * d.unidad.miembros }
  }
  /** `limite`: por qué no toca, si no toca. */
  const pon = (casilla: string, importe: number, que: string, limite: string | null = null) => {
    if (limite) out.push({ casilla, importe: 0, como: `${que}: no le corresponde, ${limite}` })
    else if (importe > 0) out.push({ casilla, importe, como: que })
  }
  const pasaBase = (l: { individual: number; conjunta: number }) => (c.baseImponible > l[modo] ? `su base imponible pasa de ${e(l[modo])}` : null)
  const pasaUnidad = () => { const u = unidad(); return u.suma > u.tope ? `las bases de la unidad familiar pasan de ${e(u.tope)}` : null }
  const pct = (x: number, tanto: number, maximo = Infinity) => Math.min(r((x * tanto) / 100), maximo)
  const cadaUno = <T extends Parte>(xs: T[] | undefined, f: (x: T) => number) => (xs ?? []).reduce((s, x) => s + r(f(x) * (x.parte ?? 1)), 0)

  if (d.nacimientos?.length) {
    pon('1039', cadaUno(d.nacimientos, (x) => 721_70 * (x.multiple ? 2 : 1)), 'Nacimiento o adopción: 721,70 € por hijo (art. 4)',
      pasaBase(LIMITES_MADRID.nacimiento) ?? (unidad().suma > LIMITES_MADRID.unidad ? `las bases de la unidad familiar pasan de ${e(LIMITES_MADRID.unidad)}` : null))
  }
  pon('1040', cadaUno(d.adopcionesInternacionales, (x) => 721_70 * (x.conAmbos ? 1.5 : 1)), 'Adopción internacional (art. 5)')
  if (d.menoresAcogidos?.length) pon('1041', cadaUno(d.menoresAcogidos, (x) => [618_60, 773_25, 927_90][Math.min(x.orden, 3) - 1]), 'Acogimiento de menores (art. 6)', pasaBase(LIMITES_MADRID.acogidosYAlquiler))
  if (d.mayoresAcogidos?.length) pon('1042', cadaUno(d.mayoresAcogidos, () => 1_546_50), 'Acogimiento de mayores o personas con discapacidad (art. 7)', pasaBase(LIMITES_MADRID.acogidosYAlquiler))
  if (d.gastosDeArrendador) pon('1116', pct(d.gastosDeArrendador, 10, 154_65), 'Gastos de alquilar viviendas: 10 %, máximo 154,65 € (art. 8 bis)')
  pon('2021', cadaUno(d.viviendasVacias, () => 1_000_00), 'Viviendas vacías que se alquilan: 1.000 € cada una (art. 8 ter)')
  if (d.donativos) pon('1049', pct(Math.min(d.donativos, pct(c.baseLiquidable, 10)), 15), 'Donativos a fundaciones y clubes: 15 %, hasta el 10 % de la base liquidable (arts. 9 y 18.3)')
  if (d.interesesDeMas) {
    if (d.interesesHipotecaJoven) throw new Error('Deducciones de Madrid: la de los intereses que han subido y la de la hipoteca de menores de 30 son incompatibles (art. 10.4)')
    pon('2020', pct(d.interesesDeMas, 25, 300_00), 'Subida de los tipos de la hipoteca: 25 %, máximo 300 € (art. 10)', pasaUnidad())
  }
  if (d.mudanzaDespoblacion) pon('2026', 1_000_00 * d.mudanzaDespoblacion, 'Mudarse a un municipio en riesgo de despoblación: 1.000 € (art. 10 bis)', pasaUnidad())
  if (d.viviendaDespoblacion) pon('2027', pct(d.viviendaDespoblacion, 1, 1_546_50), 'Comprar en un municipio en riesgo de despoblación: 1 % del precio al año, máximo 1.546,50 € (art. 10 ter)', pasaUnidad())
  if (d.estudios?.length) {
    pon('1044', cadaUno(d.estudios, (x) => x.primerCiclo ? pct(x.escolaridad ?? 0, 15, 1_031_00) : Math.min(r(((x.escolaridad ?? 0) + (x.idiomas ?? 0)) * 0.15) + pct(x.uniforme ?? 0, 5), x.escolaridad ? 927_90 : 412_40)),
      'Gastos educativos: 15 % de escolaridad e idiomas y 5 % del uniforme, con un máximo por hijo (art. 11)', pasaUnidad())
  }
  if (d.empleadaDeHogar) {
    const [t, m] = d.empleadaDeHogar.numerosa ? [40, 618_60] : [25, 463_95]
    pon('1050', pct(d.empleadaDeHogar.cuotas, t, m), `Persona empleada en casa: ${t} % de las cuotas, máximo ${e(m)} (art. 11 bis)`, pasaUnidad())
  }
  if (d.interesesHipotecaJoven) pon('1117', pct(d.interesesHipotecaJoven, 25, 1_031_00), 'Intereses de la hipoteca de menores de 30 años: 25 %, máximo 1.031 € (art. 12)')
  if (d.interesesEstudios) pon('1118', d.interesesEstudios, 'Intereses de préstamos para estudiar (art. 12 bis)')
  if (d.matricula && c.ejercicio >= 2026) pon(MATRICULA_2026, pct(d.matricula, 50, 400_00), 'Matrícula de menores de 30 que trabajan: 50 %, máximo 400 € (art. 12 ter)')
  if (d.viviendaPorNacimiento) pon('1119', pct(d.viviendaPorNacimiento, 1, 1_546_50), 'Vivienda comprada por el nacimiento de un hijo: 1 % del precio al año, máximo 1.546,50 € (art. 13)', pasaUnidad())
  if (d.numerosa) {
    const [t, m] = d.numerosa === 'especial' ? [100, 12_372_00] : [50, 6_186_00]
    pon('1120', pct(c.cuotaIntegra, t, m * (c.conjunta ? 2 : 1)), `Nueva familia numerosa: ${t} % de la cuota autonómica, máximo ${e(m * (c.conjunta ? 2 : 1))} (art. 13 bis)`, pasaUnidad())
  }
  const nuevas = pct(d.empresasNuevas ?? 0, 40, 9_279_00) + pct(d.empresasUniversidadOLaborales ?? 0, 50, 12_372_00)
  pon('1046', nuevas, 'Acciones de empresas nuevas (art. 15)')
  if (d.autoempleo) pon('1047', 1_031_00 * d.autoempleo, 'Primer alta como autónomo antes de los 35: 1.031 € (art. 16)')
  if (d.mercadoAlternativo) pon('1048', pct(d.mercadoAlternativo, 20, 10_310_00), 'Empresas en expansión: 20 %, máximo 10.310 € (art. 17)')

  // Estas dos miran lo que queda de cuota después de todas las demás.
  const queda = () => Math.max(0, c.cuotaIntegra - c.otrasDeducciones - out.reduce((s, x) => s + x.importe, 0))
  if (d.dosDescendientes) {
    pon('1045', pct(queda(), 10), 'Dos o más descendientes e ingresos reducidos: 10 % de lo que queda de la cuota autonómica (art. 14)',
      c.descendientes < 2 ? 'hacen falta dos descendientes con derecho al mínimo' : c.baseImponible + d.dosDescendientes.otrasBases > 24_744_00 ? 'las bases de los padres y los hijos pasan de 24.744 €' : null)
  }
  const extranjero = (d.desdeExtranjeroPendiente ?? 0) + pct(d.inversionDesdeExtranjero ?? 0, 20)
  if (extranjero) {
    const cabe = Math.min(extranjero, queda())
    pon('2030', cabe, `Inversiones de quien viene del extranjero: 20 % (art. 17 bis)${cabe < extranjero ? `; quedan ${e(extranjero - cabe)} para los cinco años siguientes a cada inversión` : ''}`)
  }
  return out
}

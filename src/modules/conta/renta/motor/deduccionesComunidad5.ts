// REN12 (25/12) · Las deducciones de 2026 de Aragón, Asturias, Illes Balears, Canarias y La Rioja. Leídas en boe.es el 25/12/2026, en el texto
// vigente el 31/12/2026:
//   Aragón          DLeg 1/2005, arts. 110-2 a 110-22 (BOA-d-2005-90006)
//   Asturias        DLeg 2/2014, arts. 3 a 14 novodecies (BOE-A-2015-945)
//   Illes Balears   DLeg 1/2014, arts. 3 a 7 ter (BOE-A-2014-6925)
//   Canarias        DLeg 1/2009, arts. 3 a 18 (BOC-j-2009-90008)
//   La Rioja        Ley 10/2017, art. 32 y disposición transitoria 1.ª (BOE-A-2017-13750)
//
// Como en deduccionesComunidad.ts: se comprueba lo que depende de números; los demás requisitos, quien prepara la renta. Ante la duda, lo que menos
// quita. Lo que NO está y se apunta a mano en «Otras deducciones de su comunidad»: Aragón, los abonos de transporte (110-20: sin su reglamento no
// se aplica); Illes Balears, lo que le abona la comunidad si no le cabe la de nacimiento (6 ter.7).
import { enOrden, euros, mesesAntesDe, parte, pct, suma, type Cuaderno, type FamiliarComunidad } from './cuadernoComunidad'

const con65 = (x: FamiliarComunidad) => (x.grado ?? 0) >= 65
/** Lo que paga la familia se reparte como los hijos: a medias, o entero si está solo con ellos. */
const mediaDe = (hijos: readonly FamiliarComunidad[], reparto: number) => (hijos.length ? parte(hijos[hijos.length - 1]) : reparto)
const EN_CLASE = 'pide hijos en primaria o ESO'
const enPrimariaOEso = (x: FamiliarComunidad) => x.edad >= 6 && x.edad <= 17
/** El máximo por hijo según la base: el primer tramo en el que cabe; 0 si pasa del último. */
const porTramos = (base: number, tramos: readonly (readonly [number, number])[]) => tramos.find(([hasta]) => base <= hasta)?.[1] ?? 0

// ── Aragón ──
export function calcularAragon(q: Cuaderno) {
  const { c, d, de } = q, hijos = enOrden(c.hijos), media = mediaDe(hijos, q.reparto), bi = c.baseImponible, joven = q.alguno((e) => e < 36)
  const alta = q.pasa(bi - c.minimoPropio - c.minimoHijos, 21_000_00, 35_000_00, 'su base menos el mínimo propio y por descendientes'), media23 = q.pasa(bi, 23_000_00, 35_000_00)
  q.pon('art. 110-2', suma(hijos, (x, i) => (x.edad === 0 && i >= 2 ? (alta ? 500_00 : 600_00) * parte(x) : 0)), `Nacimiento del tercer hijo o siguientes: ${alta ? 500 : 600} €`)
  // El primero o el segundo, en un municipio pequeño, es incompatible con la de discapacidad del mismo hijo: la que más quita.
  const rural = (i: number) => (de('municipioPequeno') && i < 2 ? [100_00, 150_00][i] * (media23 ? 1 : 2) : 0), nacidos = hijos.map((x, i) => ({ x, i })).filter(({ x }) => x.edad === 0)
  const porGrado = nacidos.filter(({ x, i }) => (x.grado ?? 0) >= 33 && 200_00 >= rural(i))
  q.pon('art. 110-3', suma(porGrado, ({ x }) => 200_00 * parte(x)), 'Nacimiento de un hijo con discapacidad del 33 % o más: 200 €')
  q.pon('art. 110-4', de('adopciones') * 600_00 * q.reparto, 'Adopción internacional: 600 €')
  q.pon('art. 110-5', suma([...hijos.filter(con65), ...c.mayores.filter((x) => x.edad > 75 || con65(x))], (x) => 150_00 * parte(x)), 'Cuidado de mayores de 75 años o personas con discapacidad del 65 %: 150 € por cada una', alta)
  q.pon('art. 110-6', pct(de('donativos'), 20, pct(c.cuotaIntegra, 10)), 'Donativos para el medio ambiente o la investigación: 20 %, hasta el 10 % de la cuota')
  q.pon('art. 110-7', pct(de('viviendaTerrorismo'), 3, Infinity, 9_040_00), 'Vivienda protegida de una víctima del terrorismo: 3 %, base máxima 9.040 €')
  q.pon('art. 110-8', pct(de('empresasExpansion'), 20, 10_000_00), 'Empresas en expansión, en bolsa: 20 %, máximo 10.000 €')
  // La ley solo premia lo que pasa de la base máxima de la deducción estatal.
  q.pon('art. 110-9', pct(Math.max(0, de('empresasNuevas') - 100_000_00), 20, 4_000_00), 'Acciones de empresas nuevas: 20 % de lo que pasa de 100.000 €, máximo 4.000 €')
  q.pon('art. 110-10', pct(de('viviendaRural'), 5, Infinity, 9_040_00), 'Vivienda habitual en un municipio de menos de 3.000 habitantes: 5 %, base máxima 9.040 €', joven ? alta : 'es para menores de 36 años')
  /** Para los libros, las clases y la formación: con familia numerosa, un máximo y otra base; sin ella, por tramos. */
  const gasto = (articulo: string, pagado: number, tanto: number, conNumerosa: number, tramos: readonly (readonly [number, number])[], cuantos: readonly FamiliarComunidad[], que: string, pide: string) => {
    const tope = d.numerosa ? porTramos(bi, [[c.conjunta ? 40_000_00 : 30_000_00, conNumerosa]]) : porTramos(bi, tramos)
    q.pon(articulo, Math.min(pct(pagado, tanto) * media, (tope || Infinity) * Math.max(1, cuantos.length)), `${que}${tope ? `, máximo ${euros(tope)} por hijo` : ''}`, !cuantos.length ? pide : !tope ? 'su base imponible pasa del límite' : null)
  }
  gasto('art. 110-11', de('libros'), 100, c.conjunta ? 150_00 : 75_00, c.conjunta ? [[12_000_00, 100_00], [20_000_00, 50_00], [25_000_00, 37_50]] : [[6_500_00, 50_00], [10_000_00, 37_50], [12_500_00, 25_00]], hijos.filter(enPrimariaOEso), 'Libros de texto y material escolar', EN_CLASE)
  if (d.alquiler && de('dacion')) q.pon('art. 110-12', pct(d.alquiler, 10, Infinity, 4_800_00), 'Alquiler después de entregar su casa al banco: 10 %, base máxima 4.800 €', q.pasa(bi, 15_000_00, 25_000_00))
  // La cuota que toca a esos alquileres, por el tipo medio autonómico.
  q.pon('art. 110-13', pct((de('viviendaSocial') * c.tipoMedioAutonomico) / 10_000, 30), 'Vivienda cedida para alquiler social: 30 % de la cuota autonómica de ese rendimiento')
  q.pon('art. 110-14', c.edades.filter((e) => e >= 70).length * 75_00, '70 años o más: 75 €', media23)
  q.pon('art. 110-16', suma(nacidos.filter((n) => !porGrado.includes(n)), ({ x, i }) => rural(i) * parte(x)), 'Primer o segundo hijo en un municipio de menos de 10.000 habitantes: 100 € y 150 €, o el doble según su base')
  const pequenos = hijos.filter((x) => x.edad <= 3), tope = suma(pequenos, (x) => (x.edad === 3 ? 125_00 : 250_00) * parte(x))
  q.pon('art. 110-17', tope ? Math.min(pct(de('guarderia'), 15) * media, tope) : pct(de('guarderia'), 15), 'Guardería: 15 %, máximo 250 € por hijo menor de 3 años, y 125 € el año en que los cumple',
    !tope ? 'pide hijos menores de 3 años' : c.baseAhorro > 4_000_00 ? 'su base del ahorro pasa de 4.000 €' : c.baseLiquidable >= (c.conjunta ? 50_000_00 : 35_000_00) ? `su base liquidable llega a ${c.conjunta ? '50.000' : '35.000'} €` : null)
  q.pon('art. 110-19', pct(de('economiaSocial'), 20, 4_000_00), 'Aportaciones a la economía social: 20 %, máximo 4.000 €')
  const tramosClases = c.conjunta ? [[12_000_00, 200_00], [20_000_00, 100_00], [25_000_00, 80_00]] as const : [[6_500_00, 100_00], [10_000_00, 80_00], [12_500_00, 50_00]] as const
  gasto('art. 110-21', de('clases'), 25, 300_00, tramosClases, hijos.filter((x) => x.edad <= 17), 'Clases de apoyo: 25 %', 'pide hijos que estudien')
  gasto('art. 110-22', de('autonomia'), 25, 300_00, tramosClases, hijos.filter((x) => x.edad < 18 && con65(x)), 'Formación para la autonomía: 25 %', 'pide hijos menores con discapacidad del 65 %')
}

// ── Asturias ──
export function calcularAsturias(q: Cuaderno) {
  const { c, d, de } = q, hijos = enOrden(c.hijos), media = mediaDe(hijos, q.reparto), bi = c.baseImponible, despoblado = !!de('despoblacion'), joven = q.alguno((e) => e <= 35)
  const general = q.pasa(bi, 35_000_00, 45_000_00), baja = q.pasa(bi, 26_000_00, 37_000_00), familia = !!d.numerosa || !!de('monoparental')
  q.pon('art. 3', de('mayoresAcogidos') * 500_00 * q.reparto, 'Mayores de 65 años acogidos sin cobrar: 500 € por cada uno', baja)
  q.pon('art. 4', pct(de('viviendaDiscapacidad'), 3, Infinity, 15_000_00), 'Vivienda adecuada a una discapacidad del 65 %: 3 %, base máxima 15.000 €', de('conyugeDiscapacidad') || q.grado >= 65 || [...hijos, ...c.mayores].some(con65) ? null : 'pide una discapacidad del 65 % en casa')
  if (d.alquiler) {
    const mas = despoblado || joven || familia || !!de('violencia'), [t, m] = mas ? [30, 1_500_00] : [10, 500_00]
    q.pon('art. 7', pct(d.alquiler, t, m * q.reparto), `Alquiler de la vivienda habitual: ${t} %, máximo ${euros(m)}${q.reparto < 1 ? ' entre los dos' : ''}`, general)
  }
  q.pon('art. 9', de('adopciones') * 1_500_00 * q.reparto, 'Adopción internacional: 1.500 €')
  const mellizos = hijos.filter((x) => x.edad === 0 && hijos.some((y) => y !== x && y.edad === 0 && !!x.nacimiento && y.nacimiento === x.nacimiento))
  q.pon('art. 10', suma(mellizos, (x) => 1_000_00 * parte(x)), 'Parto múltiple: 1.000 € por hijo')
  // Quien tiene dos hijos cuenta como familia numerosa general, pero con límite de renta.
  if (d.numerosa) q.pon('art. 11', (d.numerosa === 'especial' ? 2_000_00 : 1_000_00) * media, 'Familia numerosa: 1.000 €, o 2.000 € la especial')
  else if (hijos.length === 2) q.pon('art. 11', 1_000_00 * media, 'Dos hijos: 1.000 €, como la familia numerosa', general)
  if (de('monoparental')) q.pon('art. 12', 500_00, 'Familia monoparental: 500 €', q.pasa(bi, 45_000_00, 45_000_00))
  q.pon('art. 13', (de('acogidos') * 500_00 + de('acogidosPocoTiempo') * 250_00) * q.reparto, 'Menores acogidos: 500 € por cada uno, o 250 € si fueron de 90 a 183 días')
  q.pon('art. 14', pct(de('certificacionForestal'), 30, 1_000_00), 'Certificar la gestión forestal: 30 %, máximo 1.000 €')
  // Los centros de 0 a 3 años y los 600 € por hijo son incompatibles: lo que más quita, para toda la familia.
  const [t0, m0] = despoblado ? [30, 1_000_00] : [15, 500_00], tope = suma(hijos, (x) => (m0 * mesesAntesDe(x, 3, c.ejercicio) * parte(x)) / 12), noCentro = !tope ? 'pide hijos menores de 3 años' : despoblado ? general : baja
  const centro = tope ? Math.min(pct(de('guarderia'), t0) * media, tope) : pct(de('guarderia'), t0), cuidado = suma(hijos.filter((x) => x.edad <= 25), (x) => 600_00 * parte(x))
  if (centro && (noCentro || general || centro > cuidado)) q.pon('art. 14 bis', centro, `Centros de 0 a 3 años: ${t0} %, máximo ${euros(m0)} por hijo`, noCentro)
  if (!centro || noCentro || (!general && cuidado >= centro)) q.pon('art. 14 duodecies', cuidado, 'Hijos de hasta 25 años: 600 € por cada uno', general)
  const alumnos = hijos.filter(enPrimariaOEso).length, porHijo = porTramos(bi, c.conjunta ? [[12_000_00, 100_00], [20_000_00, 75_00], [37_000_00, 50_00]] : [[6_500_00, 50_00], [10_000_00, 37_50], [26_000_00, 25_00]])
  const topeLibros = d.numerosa ? (c.conjunta ? 150_00 : 75_00) : porHijo * alumnos
  q.pon('art. 14 ter', Math.min(de('libros') * media, topeLibros || Infinity), `Libros de texto y material escolar: máximo ${euros(topeLibros)}`, alumnos ? baja : EN_CLASE)
  if (despoblado) {
    q.pon('art. 14 quater', suma(hijos, (x, i) => (x.edad === 0 && i >= 1 ? 300_00 * parte(x) : 0)), 'Segundo hijo o siguientes, en un concejo en riesgo de despoblamiento: 300 €', general)
    if (de('nuevoAutonomo')) q.pon('art. 14 quinquies', 1_000_00, 'Darse de alta como autónomo en un concejo en riesgo de despoblamiento: 1.000 €', general)
    q.pon('art. 14 sexies', Math.min(de('transporte'), 100_00 * c.edades.length) + Math.min(pct(de('transporteHijos'), 10) * media, 300_00 * Math.max(1, hijos.filter((x) => x.edad >= 16).length) * media), 'Abonos de transporte: hasta 100 €, y el 10 % del de los hijos que estudian fuera, máximo 300 € por hijo', general)
  }
  const formacion = Math.min(de('formacion'), 2_000_00), traslado = pct(de('gastosTraslado'), 15, de('cualificado') ? 2_000_00 : 1_000_00)
  if (formacion && (!de('cualificado') || formacion >= traslado)) q.pon('art. 14 septies', formacion, 'Formación para un trabajo muy cualificado: máximo 2.000 €')
  if (traslado && (!formacion || !de('cualificado') || traslado > formacion)) q.pon('art. 14 octies', traslado, `Venir a vivir a Asturias por trabajo: 15 % de los gastos, máximo ${de('cualificado') ? '2.000' : '1.000'} €`)
  q.pon('arts. 14 nonies y 14 quaterdecies', (de('ayudasPublicas') * c.tipoMedio) / 10_000, 'Ayudas del Principado que no deben pagar: su importe por los tipos medios')
  const [tv, noVivienda] = despoblado ? [joven || familia ? 10 : 5, null] : [5, joven ? null : 'fuera de un concejo en riesgo de despoblamiento es para menores de 36 años']
  q.pon('art. 14 decies', pct(de('vivienda'), tv, Infinity, 10_000_00 * q.reparto), `Comprar o rehabilitar su casa: ${tv} %, base máxima 10.000 €${q.reparto < 1 ? ' entre los dos' : ''}`, noVivienda ?? general)
  if (c.ejercicio <= 2026) q.pon('art. 14 undecies', pct(de('cocheElectrico'), 15, Infinity, 50_000_00), 'Coche eléctrico o enchufable: 15 %, base máxima 50.000 €')
  q.pon('art. 14 terdecies', Math.min(de('emancipacion'), 1_000_00), 'Independizarse este año con 35 años o menos: máximo 1.000 €', joven ? general : 'es hasta los 35 años')
  q.pon('art. 14 quindecies', Math.min(de('gastosDeArrendador'), 500_00), 'Alquilar una vivienda a precio sostenible: sus gastos, máximo 500 €')
  const edad = Math.min(...c.edades), vital = edad <= 25 ? 2_000_00 : edad <= 30 ? 1_500_00 : 1_000_00
  q.pon('art. 14 sexdecies', Math.min(de('gastosVitales'), vital), `Gastos vitales de los jóvenes: máximo ${euros(vital)}`, joven ? q.pasa(bi, 28_000_00, 28_000_00) : 'es hasta los 35 años')
  if (de('accidenteLaboral')) q.pon('art. 14 septendecies', hijos.length * 1_000_00, 'Fallecimiento del otro progenitor en un accidente laboral: 1.000 € por hijo')
  q.pon('art. 14 octodecies', pct(de('empresasNuevas'), 30, 6_000_00), 'Acciones de empresas nuevas: 30 %, máximo 6.000 €')
  q.pon('art. 14 novodecies', de('celiacos') * 100_00 * q.reparto, 'Celíacos en la familia: 100 € por cada uno, a medias con el cónyuge', general)
  // La última (art. 6.5): lo que no cabe en la cuota queda para los tres años siguientes, y va detrás de las del año.
  const protegida = Math.min(de('viviendaProtegida'), (de('protegidaEsteAno') ? 5_000_00 : 1_000_00) * q.reparto) + de('protegidaPendiente'), cabe = Math.min(protegida, q.queda())
  q.pon('art. 6', cabe, `Vivienda protegida: lo pagado, hasta 5.000 € el año en que se compra y 1.000 € los siguientes${cabe < protegida ? `; quedan ${euros(protegida - cabe)} para los tres años siguientes` : ''}`)
}

// ── Illes Balears ──
export function calcularBaleares(q: Cuaderno) {
  const { c, d, de } = q, hijos = enOrden(c.hijos), media = mediaDe(hijos, q.reparto), bi = c.baseImponible
  const familia = !!d.numerosa || !!de('monoparental'), mas = d.numerosa === 'especial' ? 1.3 : familia ? 1.2 : 1
  const baja = q.pasa(bi, 33_000_00, 52_800_00), bajaConMas = q.pasa(bi, 33_000_00 * mas, 52_800_00 * mas), alta = q.pasa(bi, 52_800_00, 84_480_00)
  /** Quien se lleva el porcentaje mayor: muy joven, con discapacidad en casa, familia numerosa o monoparental, o autónomo medio año. */
  const colectivo = (edad: number) => !!de('autonomo') || familia || q.alguno((e) => e < edad) || q.grado >= 33 || [...hijos, ...c.mayores].some((x) => (x.grado ?? 0) >= 33)
  // La de nacimiento va la primera (art. 6 ter.7), y quien pasa del límite se queda con la mitad.
  const orden = [900_00, 1_200_00, 1_500_00, 1_800_00], altaConMas = q.pasa(bi, 52_800_00 * (familia ? 1.2 : 1), 84_480_00 * (familia ? 1.2 : 1))
  q.pon('art. 6 ter', suma(hijos, (x, i) => (x.edad === 0 ? orden[Math.min(i, 3)] * parte(x) : 0)) * (altaConMas ? 0.5 : 1), `Nacimiento: 900 €, 1.200 €, 1.500 € o 1.800 € según el orden${altaConMas ? ', a la mitad por su base' : ''}`)
  q.pon('art. 6 quater', suma(Array.from({ length: Math.min(de('adopciones'), 20) }), (_, i) => orden[Math.min(Math.max(0, hijos.length - de('adopciones')) + i, 3)] * q.reparto), 'Adopción: 900 €, 1.200 €, 1.500 € o 1.800 € según el orden', q.pasa(bi, 33_000_00 * (familia ? 1.2 : 1), 52_800_00 * (familia ? 1.2 : 1)))
  q.pon('art. 3', pct(de('sostenibilidad'), 50, Infinity, 10_000_00), 'Obras que mejoran la energía o el agua de la vivienda: 50 %, base máxima 10.000 €', baja)
  if (d.alquiler) {
    const [t, m] = colectivo(30) ? [20, 650_00] : [15, 530_00], puede = q.alguno((e) => e < 36) || (q.alguno((e) => e > 65) && !!de('sinActividad')) || colectivo(30)
    q.pon('art. 3 bis', pct(d.alquiler, t, m), `Alquiler de la vivienda habitual: ${t} %, máximo ${euros(m)}`, puede ? bajaConMas : 'pide menos de 36 años, más de 65 sin trabajar, discapacidad, familia numerosa o monoparental, o ser autónomo medio año')
  }
  q.pon('arts. 3 ter y 3 sexties', (de('ayudasPublicas') * c.tipoMedio) / 10_000, 'Ayudas por emergencias o por la talidomida: su importe por los tipos medios')
  q.pon('art. 3 quinquies', (de('ayudasGuerra') * c.tipoMedioAutonomico) / 10_000, 'Ayudas de 2026 por la guerra en Oriente Medio: su importe por el tipo medio autonómico')
  if (c.ejercicio === 2026) q.pon('art. 3 quater', Math.min(de('interesesDeMas'), 400_00 * c.edades.length), 'Subida de los intereses de la hipoteca frente a 2025: máximo 400 €', baja)
  const estudian = hijos.filter((x) => x.edad >= 3).length, libro = colectivo(30) ? 350_00 : 220_00
  q.pon('art. 4', Math.min(de('libros'), libro * Math.max(1, estudian)) * media, `Libros de texto: máximo ${euros(libro)} por hijo`, estudian ? bajaConMas : 'pide hijos que estudien')
  q.pon('art. 4 bis', pct(de('idiomas'), 15, 110_00 * Math.max(1, estudian)) * media, 'Idiomas fuera del colegio: 15 %, máximo 110 € por hijo', estudian ? baja : 'pide hijos que estudien')
  q.pon('art. 4 ter', Math.min(de('estudianFuera') * 1_800_00 * media, pct(c.cuotaIntegra, 50)), 'Hijos con estudios superiores fuera de su isla: 1.800 € por cada uno, hasta el 50 % de la cuota', baja)
  q.pon('art. 4 quater.1', pct(de('seguroImpago'), 75, 440_00), 'Seguro de impago de lo que alquila: 75 %, máximo 440 €', alta)
  // Los gastos de la vivienda que se alquila por primera vez y el no subir la renta son incompatibles: lo que más quita.
  const gastos = pct(de('gastosDeArrendador'), 50, de('alquilaALaComunidad') ? 1_800_00 : 1_500_00), sinSubir = pct(de('alquilerSinSubir'), 50, 2_000_00)
  if (gastos >= sinSubir) q.pon('art. 4 quater.2', gastos, `Gastos de una vivienda que llevaba dos años sin alquilar: 50 %, máximo ${de('alquilaALaComunidad') ? '1.800' : '1.500'} €`, alta)
  else q.pon('art. 4 quater.3', sinSubir, 'Renovar un alquiler sin subirlo: 50 % del rendimiento, máximo 2.000 €', alta)
  q.pon('art. 4 quinquies', pct(de('alquilerTrabajo'), 15, 440_00), 'Alquiler por trabajar un tiempo en otra isla: 15 %, máximo 440 €', baja)
  q.pon('art. 4 sexties', pct(de('viviendaOcupada'), 40, 500_00), 'Gastos de una vivienda ocupada: 40 %, máximo 500 €', baja)
  q.pon('art. 5', pct(de('donativoInvestigacion'), 25, pct(c.cuotaIntegra, 15)), 'Donativos para investigación: 25 %, hasta el 15 % de la cuota')
  q.pon('art. 5 bis.1', pct(de('mecenazgo'), 15, 660_00), 'Mecenazgo cultural o científico: 15 %, máximo 660 €', baja)
  q.pon('art. 5 bis.4', pct(de('mecenazgoPublico'), 25, 1_200_00), 'Mecenazgo de un proyecto de la comunidad: 25 %, máximo 1.200 €')
  q.pon('art. 5 ter', pct(de('mecenazgoDeportivo'), 15, 660_00), 'Mecenazgo deportivo: 15 %, máximo 660 €', baja)
  q.pon('art. 5 quater', pct(de('donativoLengua'), 15, pct(c.cuotaIntegra, 10)), 'Donativos para la lengua catalana: 15 %, hasta el 10 % de la cuota')
  q.pon('art. 5 quinquies', pct(de('tercerSector'), 25, Infinity, 165_00), 'Donativos a entidades sociales: 25 %, base máxima 165 €')
  const grados = [...c.grados, ...hijos.filter((x) => x.edad < 18).map((x) => x.grado ?? 0)].filter((g) => g >= 33), leves = grados.filter((g) => g < 65).length
  q.pon('art. 6', leves * 88_00 + (grados.length - leves) * 165_00 + Math.min(de('psiquica'), leves) * 77_00, 'Discapacidad en la familia: 88 €, o 165 € desde el 65 % o si es psíquica', baja)
  const [t6, m6] = colectivo(36) ? [50, 900_00] : [40, 660_00], meses6 = Math.max(0, ...hijos.map((x) => mesesAntesDe(x, 6, c.ejercicio)))
  const menores = Math.min(pct(de('cuidadoHijos'), t6), meses6 ? (m6 * meses6) / 12 : m6) * media, mayores = pct(de('cuidadoMayores'), 40, 660_00)
  const noMenores = meses6 ? bajaConMas : 'pide hijos menores de 6 años', noMayores = q.alguno((e) => e > 65) || q.grado >= 33 || c.mayores.length || hijos.some((x) => (x.grado ?? 0) >= 33) ? baja : 'pide una persona mayor de 65 años o con discapacidad en casa'
  // Los gastos de los menores y los de los mayores son incompatibles: lo que más quita.
  if (menores && (noMayores || !mayores || (!noMenores && menores >= mayores))) q.pon('art. 6 bis', menores, `Guardería, comedor, extraescolares o empleada para menores de 6 años: ${t6} %, máximo ${euros(m6)}`, noMenores)
  else q.pon('art. 6 quinquies', mayores, 'Cuidado de mayores de 65 años o personas con discapacidad: 40 %, máximo 660 €', noMayores)
  q.pon('art. 6 sexties', Math.min(de('ela'), 3_500_00), 'Gastos de ELA: máximo 3.500 €', alta)
  q.pon('art. 7', pct(de('empresasNuevas'), 30, 6_000_00) + pct(de('empresasUniversidad'), 50, 12_000_00), 'Acciones de empresas nuevas: 30 %, máximo 6.000 €, o 50 % y 12.000 € si son de universidades')
  if (de('autoempleo')) q.pon('art. 7 bis', 1_000_00, 'Darse de alta como autónomo por primera vez: 1.000 €', baja)
  const isla = de('policiaEnIsla') === 1 ? 0.7 : de('policiaEnIsla') === 2 ? 1.3 : 1
  q.pon('art. 7 ter', pct(de('puestoDificil'), 40, (baja ? 1_000_00 : 2_000_00) * isla), `Puesto de difícil cobertura: 40 % de la vivienda o del transporte entre islas, máximo ${euros((baja ? 1_000_00 : 2_000_00) * isla)}`, alta)
}

// ── Canarias ──
export function calcularCanarias(q: Cuaderno) {
  const { c, d, de } = q, hijos = enOrden(c.hijos), media = mediaDe(hijos, q.reparto), bi = c.baseImponible, limite = q.pasa(bi, 46_455_00, 61_770_00, 'su renta')
  q.pon('art. 3', pct(de('donativoAmbiente'), 10, Math.min(150_00, pct(c.cuotaIntegra, 10))), 'Donativos para el medio ambiente: 10 %, máximo 150 €')
  q.pon('art. 4', pct(de('donativoPatrimonio'), 20, Math.min(150_00, pct(c.cuotaIntegra, 10))), 'Donativos para el patrimonio histórico: 20 %, máximo 150 €')
  q.pon('art. 4 bis', pct(de('donativoCultura'), 15, pct(c.cuotaIntegra, 5), 50_000_00), 'Donativos para cultura, deporte, investigación o docencia: 15 %, hasta el 5 % de la cuota')
  const donado = Math.min(de('donativos'), pct(c.baseLiquidable, 10))
  q.pon('art. 4 ter', pct(Math.min(donado, 150_00), 20) + pct(Math.max(0, donado - 150_00), de('donativosRepetidos') ? 17.5 : 15), 'Donativos a entidades sin ánimo de lucro: 20 % de los primeros 150 € y 15 % del resto, o 17,5 % si repite')
  const fuera = c.baseLiquidable < 37_062_00 ? 1_920_00 : 1_800_00
  q.pon('art. 7', Math.min((de('estudianFuera') * fuera + de('estudianEnLaIsla') * 900_00) * media, pct(c.cuotaIntegra, 40)), `Hijos con estudios superiores: ${euros(fuera)} fuera de la isla y 900 € en ella, hasta el 40 % de la cuota`, limite)
  const enClase = hijos.filter((x) => x.edad <= 18).length
  q.pon('art. 7 bis', Math.min(de('estudios'), 133_00 + 66_00 * Math.max(0, enClase - 1)) * media, 'Libros, transporte, uniforme y comedor: máximo 133 €, y 66 € más por cada otro hijo', enClase ? limite : 'pide hijos en el colegio')
  if (de('traslado')) q.pon('art. 8', 300_00, 'Mudarse de isla por trabajo, este año o el anterior: 300 €', limite)
  q.pon('art. 9', pct(de('empresasNuevas'), 20, 4_000_00) + pct(de('empresasUniversidad'), 30, 6_000_00), 'Acciones de empresas nuevas: 20 %, máximo 4.000 €, o 30 % y 6.000 € si son de universidades, laborales o cooperativas')
  const conGrave = hijos.filter(con65).length
  q.pon('art. 10', suma(hijos, (x, i) => (x.edad === 0 ? ([265_00, 265_00, 530_00, 796_00, 928_00][Math.min(i, 4)] + (con65(x) ? (conGrave > 2 ? 1_100_00 : 600_00) : 0)) * parte(x) : 0)), 'Nacimiento: 265 €, 530 €, 796 € o 928 € según el orden, y más con discapacidad del 65 %', limite)
  q.pon('art. 11', c.grados.filter((g) => g >= 33).length * 400_00 + c.edades.filter((e) => e > 65).length * 160_00, 'Discapacidad: 400 €; y más de 65 años: 160 €', limite)
  q.pon('art. 11 bis', de('acogidos') * 330_00 * q.reparto, 'Menores acogidos: 330 € por cada uno')
  if (de('monoparental')) q.pon('art. 11 ter', 133_00, 'Familia monoparental: 133 €', limite)
  const tope = suma(hijos, (x) => (530_00 * mesesAntesDe(x, 3, c.ejercicio) * parte(x)) / 12)
  q.pon('art. 12', tope ? Math.min(pct(de('guarderia'), 18) * media, tope) : pct(de('guarderia'), 18), 'Guardería: 18 %, máximo 530 € por hijo menor de 3 años', tope ? limite : 'pide hijos menores de 3 años')
  if (d.numerosa) {
    const grave = q.grado >= 65 || conGrave > 0 || !!de('conyugeDiscapacidad'), especial = d.numerosa === 'especial'
    q.pon('art. 13', (grave ? (especial ? 1_459_00 : 1_326_00) : especial ? 796_00 : 597_00) * media, `Familia numerosa: 597 €, o 796 € la especial${grave ? '; con discapacidad del 65 %, 1.326 € y 1.459 €' : ''}`)
  }
  // Las cuatro de la vivienda no pasan juntas del 15 % de la cuota (art. 14 quater).
  let queda = pct(c.cuotaIntegra, 15)
  const vivienda = (articulo: string, importe: number, que: string, no: string | null = null) => { const x = Math.min(importe, queda); if (!no) queda -= x; q.pon(articulo, no ? importe : x, `${que}${!no && x < importe ? ', hasta el 15 % de la cuota' : ''}`, no) }
  const joven = q.alguno((e) => e < 40), t14 = (bi < 26_035_00 ? 5 : 3.5) + (joven ? 0.5 : 0)
  vivienda('art. 14', pct(de('vivienda'), t14, Infinity, 6_000_00), `Comprar la vivienda habitual: ${t14.toLocaleString('es-ES')} %, base máxima 6.000 €`, bi >= 46_455_00 ? 'su renta llega a 46.455 €' : null)
  const mayor = q.alguno((e) => e > 65), hayGrave = !!de('conyugeDiscapacidad') || q.grado >= 65 || conGrave > 0 || c.mayores.some(con65), t14ter = (q.grado >= 65 && mayor) || c.mayores.some((x) => con65(x) && x.edad > 65) ? 18 : 14
  vivienda('art. 14 ter', pct(de('adecuacion'), t14ter, Infinity, 15_000_00), `Adecuar la vivienda a una discapacidad: ${t14ter} %, base máxima 15.000 €`, hayGrave ? null : 'pide una discapacidad del 65 % en casa')
  vivienda('art. 14 bis', pct(de('rehabilitacionEnergetica'), 12, pct(c.cuotaIntegra, 10), 7_000_00), 'Rehabilitación energética de su casa: 12 %, base máxima 7.000 €, hasta el 10 % de la cuota')
  vivienda('art. 6', pct(de('patrimonio'), 10, pct(c.cuotaIntegra, 10)), 'Restaurar un inmueble de interés cultural: 10 %, hasta el 10 % de la cuota')
  if (d.alquiler) {
    // Sobre una misma casa no van las dos (art. 18.2): con la dación en pago, siempre la suya, que quita más.
    const m = joven || q.alguno((e) => e >= 75) ? 760_00 : 740_00
    if (de('dacion')) q.pon('art. 15 bis', pct(d.alquiler, 25, 1_200_00), 'Alquiler después de entregar su casa al banco: 25 %, máximo 1.200 €', limite)
    else q.pon('art. 15', pct(d.alquiler, 24, m), `Alquiler de la vivienda habitual: 24 %, máximo ${euros(m)}`, limite ?? (d.alquiler * 10 <= bi ? 'lo pagado no pasa del 10 % de su renta' : null))
  }
  q.pon('art. 15 ter', pct(de('gastosDeArrendador'), 10, 150_00), 'Preparar una vivienda para alquilarla: 10 %, máximo 150 €')
  q.pon('art. 15 quater', pct(de('seguroImpago'), 75, 150_00), 'Seguro de impago de lo que alquila: 75 %, máximo 150 €')
  q.pon('art. 16', Math.min(de('viviendasVacias'), 5) * 1_000_00, 'Viviendas que se ponen en alquiler: 1.000 € por cada una, hasta cinco')
  if (de('paro')) q.pon('art. 16 bis', 120_00, 'Cobrar el paro: 120 €')
  // En la individual, 100 € más con más de 65 años o discapacidad del 65 %; quien pasa del límite de renta se queda en 150 €.
  const medico = limite ? 150_00 : c.conjunta ? 700_00 : 500_00 + (mayor || q.grado >= 65 ? 100_00 : 0)
  q.pon('art. 16 ter', pct(de('medicos'), 12, medico), `Médicos, dentista, gafas y lentillas: 12 %, máximo ${euros(medico)}`)
  const dependientes = [...hijos, ...c.mayores].filter(con65)
  q.pon('art. 16 quater.1', suma(dependientes, (x) => 600_00 * parte(x)), 'Hijos o mayores a cargo con discapacidad del 65 %: 600 € por cada uno', limite)
  q.pon('art. 16 quater.4', pct(de('empleadaDiscapacidad'), 20, 500_00), 'Persona empleada para cuidar a quien tiene discapacidad: 20 % de sus cuotas, máximo 500 €', dependientes.length ? null : 'pide hijos o mayores a cargo con discapacidad del 65 %')
  q.pon('art. 16 quinquies', pct(de('empleadaDeHogar'), 20, 500_00), 'Seguridad Social de la persona empleada en casa: 20 %, máximo 500 €', hijos.length || q.alguno((e) => e >= 75) || c.edades.some((e, i) => e > 65 && (c.grados[i] ?? 0) >= 33) ? null : 'pide hijos, 75 años, o 65 con discapacidad')
}

// ── La Rioja ──
export function calcularRioja(q: Cuaderno) {
  const { c, d, de } = q, hijos = enOrden(c.hijos), media = mediaDe(hijos, q.reparto), pequeno = !!de('municipioPequeno'), joven = q.alguno((e) => e < 36)
  const general = Math.max(0, c.baseLiquidable - c.baseLiquidableAhorro)
  const limite = q.pasa(general, 18_030_00, 30_050_00, 'su base liquidable general') ?? (c.baseLiquidableAhorro > 1_800_00 ? 'su base liquidable del ahorro pasa de 1.800 €' : null), soloJoven = joven ? limite : 'es para menores de 36 años'
  const varios = (x: FamiliarComunidad) => hijos.some((y) => y !== x && y.edad === 0 && !!x.nacimiento && y.nacimiento === x.nacimiento)
  q.pon('art. 32.1', suma(hijos, (x, i) => (x.edad === 0 ? ([600_00, 750_00, 900_00][Math.min(i, 2)] + (varios(x) ? 60_00 : 0)) * parte(x) : 0)), 'Nacimiento: 600 €, 750 € o 900 € según el orden, y 60 € más si es múltiple')
  // La misma casa no va en la de los municipios pequeños y en la de menores de 36 años a la vez: la que más quita.
  if (pequeno && soloJoven) q.pon('art. 32.2', pct(de('vivienda'), 5, 452_00, 9_040_00), 'Vivienda habitual en un municipio pequeño: 5 %, máximo 452 €')
  else q.pon('art. 32.11', pct(de('vivienda'), 15, Infinity, 9_000_00), 'Vivienda habitual antes de los 36 años: 15 %, base máxima 9.000 €', soloJoven)
  // La escuela infantil solo va una vez: en un municipio pequeño, al 30 %.
  const topeEscuela = suma(hijos.filter((x) => mesesAntesDe(x, 3, c.ejercicio) > 0), (x) => 600_00 * parte(x)), t = pequeno ? 30 : 20
  q.pon(pequeno ? 'art. 32.3' : 'art. 32.6', topeEscuela ? Math.min(pct(de('guarderia'), t) * media, topeEscuela) : pct(de('guarderia'), t), `Escuela infantil${pequeno ? ' o cuidadora' : ''}: ${t} %, máximo 600 € por hijo de 0 a 3 años`, topeEscuela ? limite : 'pide hijos menores de 3 años')
  q.pon('art. 32.4', (de('acogidos') * 300_00 + de('acogidosPocoTiempo') * 150_00) * q.reparto, 'Menores acogidos: 300 € por cada uno, o 150 € si fueron de 90 a 183 días')
  if (pequeno) q.pon('art. 32.5', suma(hijos, (x) => 100_00 * mesesAntesDe(x, 3, c.ejercicio) * parte(x)), 'Hijos menores de 3 años en un municipio pequeño: 100 € al mes por cada uno')
  // Un solo vehículo por persona y año.
  const coche = de('cocheElectrico') <= 50_000_00 ? pct(de('cocheElectrico'), 15, 300_00) : 0, bici = pct(de('biciElectrica'), 15, 225_00)
  q.pon('art. 32.7', Math.max(coche, bici), 'Vehículo eléctrico: 15 %, máximo 300 €, o 225 € la bicicleta')
  const solo = !!de('monoparental'), internet = solo || pequeno ? 40 : 30, luz = solo ? 25 : pequeno ? 20 : 15
  q.pon('art. 32.9', pct(de('internet'), internet), `Contratar internet en su primera casa: ${internet} %`, soloJoven)
  q.pon('art. 32.10', pct(de('luzYGas'), luz), `Contratar la luz y el gas en su primera casa: ${luz} %`, soloJoven)
  if (d.alquiler) { const [ta, m] = pequeno ? [20, 400_00] : [10, 300_00]; q.pon('art. 32.12', pct(d.alquiler, ta, m * q.reparto), `Alquiler de la vivienda habitual: ${ta} %, máximo ${euros(m)}${q.reparto < 1 ? ' entre los dos' : ''}`, soloJoven) }
  q.pon('art. 32.13', pct(de('bicicleta'), 15, 100_00) * q.reparto, 'Bicicletas: 15 %, máximo 50 € por cada una y dos por familia')
  // El mecenazgo general y el de empresas o bienes culturales son incompatibles: lo que más quita, hasta el 30 % de la cuota.
  const generalM = pct(de('mecenazgo'), 15, 500_00), cultural = pct(de('donativoCultura'), 20, 500_00) + pct(de('bienesCulturales'), 20, 500_00)
  q.pon('art. 32.14', Math.min(Math.max(generalM, cultural), pct(c.cuotaIntegra, 30)), generalM >= cultural ? 'Mecenazgo: 15 %, máximo 500 €' : 'Donativos a empresas culturales y de bienes culturales: 20 %, máximo 500 € cada uno')
  q.pon('art. 32.15', pct(de('patrimonio'), 15, 500_00), 'Conservar un bien propio del patrimonio histórico: 15 %, máximo 500 €')
  const td = q.alguno((e) => e > 65) || q.grado >= 33 ? 100 : 30
  q.pon('art. 32.17', pct(de('deporte'), td, 300_00) * q.reparto, `Gimnasio y deporte: ${td} %, máximo 300 € entre los dos`)
  q.pon('art. 32.18', pct(de('ela'), 50, 2_000_00), 'Gastos de ELA: 50 %, máximo 2.000 €')
  q.pon('art. 32.19', Math.min(de('organizacionAgraria'), 100_00 * c.edades.length), 'Cuotas a una organización agraria: máximo 100 €')
  q.pon('art. 32.20', de('celiacos') * 250_00 * q.reparto, 'Celíacos en la familia: 250 € por cada uno, a medias con el cónyuge')
  const obras = Math.min(de('rehabilitacionAntigua'), 9_040_00), tr = joven ? (limite ? 5 : 7) : 2
  q.pon('disp. transitoria 1.ª a', pct(obras, tr), `Rehabilitación de su casa empezada antes de 2013: ${tr} %, base máxima 9.040 €`)
  q.pon('disp. transitoria 1.ª c', pct(de('segundaVivienda'), 8, 450_76, 9_040_00), 'Segunda vivienda rural comprada antes de 2013: 8 %, máximo 450,76 €')
  q.pon('disp. transitoria 1.ª d', pct(Math.min(de('adecuacionAntigua'), 9_040_00 - obras), 15), 'Adecuar a una discapacidad una casa comprada antes de 2013: 15 %, base máxima 9.040 €', q.grado >= 33 ? null : 'pide discapacidad del 33 %')
}

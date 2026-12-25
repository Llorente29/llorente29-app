// REN12 · Lo que se pregunta para las deducciones de cada comunidad y no se pregunta ya para todas (prerenta/apuntado.ts). Las claves son las que
// lee el motor (motor/deduccionesComunidad.ts); las de Madrid, prerenta/apuntado.ts. Se guardan como «comunidad.clave»: importes en céntimos,
// cuántos son, o 1 si es que sí. Sin red ni pantalla.
import { calculaLasDe } from '@/modules/conta/renta/motor/deduccionesComunidad'
import type { Grupo } from './apuntado'

export type TipoCampo = 'euros' | 'cuantos' | 'si' | 'opcion'
export interface CampoComunidad { clave: string; comunidad: string; grupo: Grupo; tipo: TipoCampo; texto: string; ayuda?: string; opciones?: readonly { valor: number; texto: string }[] }
type Suelto = Omit<CampoComunidad, 'clave' | 'comunidad'> & { corta: string }

const campo = (tipo: TipoCampo) => (corta: string, grupo: Grupo, texto: string, ayuda?: string): Suelto => ({ corta, grupo, tipo, texto, ...(ayuda ? { ayuda } : {}) })
const euros = campo('euros'), cuantos = campo('cuantos'), si = campo('si')

const DE: Readonly<Record<string, readonly Suelto[]>> = {
  madrid: [
    cuantos('menoresAcogidos', 'familia', 'Menores acogidos', 'Más de medio año'),
    cuantos('mayoresAcogidos', 'familia', 'Mayores o personas con discapacidad acogidos', 'Sin ser familia y sin ayudas'),
    cuantos('adopciones', 'familia', 'Adopciones internacionales de este año'),
    euros('desdeExtranjero', 'inversion', 'Inversión de quien viene a vivir del extranjero'),
    euros('desdeExtranjeroPendiente', 'inversion', 'Lo que quedó pendiente de esa deducción', 'De los cinco años anteriores'),
  ],
  cataluna: [
    si('paro', 'casa', 'Ha estado en paro medio año o más'),
    euros('rehabilitacion', 'casa', 'Rehabilitar su vivienda habitual'),
    si('monoparental', 'familia', 'Tiene título de familia monoparental'),
    si('viudo', 'familia', 'Enviudó este año o en los dos anteriores'),
    si('esViudo', 'familia', 'Es viudo o viuda y tiene 65 años o más'),
    cuantos('acogidos', 'familia', 'Menores acogidos este año'),
    cuantos('celiacos', 'familia', 'Celíacos en la familia', 'Con diagnóstico: quien declara y quienes le dan derecho al mínimo'),
    euros('interesesMaster', 'familia', 'Intereses de préstamos para máster o doctorado', 'De los préstamos de la AGAUR'),
    euros('donativoLengua', 'inversion', 'Donativos para la lengua catalana u occitana'),
    euros('donativoInvestigacion', 'inversion', 'Donativos para investigación'),
    euros('donativoAmbiente', 'inversion', 'Donativos para el medio ambiente'),
    euros('empresasNuevas', 'inversion', 'Acciones de empresas nuevas de Cataluña'),
    euros('empresasUniversidad', 'inversion', 'Acciones de empresas creadas por universidades'),
    euros('cooperativas', 'inversion', 'Aportaciones a cooperativas agrarias o de vivienda'),
    euros('bosques', 'inversion', 'Inversiones en terrenos forestales'),
    si('dosPagadores', 'otras', 'Solo declara por haber tenido más de un pagador'),
  ],
  castilla_la_mancha: [
    si('municipioPequeno', 'casa', 'Alquila en un municipio pequeño', 'De hasta 2.500 habitantes, o de hasta 10.000 lejos de otro mayor de 50.000'),
    si('dacion', 'casa', 'Alquila después de entregar su casa al banco'),
    euros('interesesVariable', 'casa', 'Intereses de la primera vivienda', 'Con préstamo a interés variable y menos de 40 años'),
    euros('viviendaRural', 'casa', 'Comprar o rehabilitar en un municipio rural'),
    euros('cuentaVivienda', 'casa', 'Cuenta para comprar la primera vivienda', 'Con 36 años o menos'),
    { corta: 'zonaRural', grupo: 'casa', tipo: 'opcion', texto: 'Vive en una zona despoblada', ayuda: 'El porcentaje depende de la zona y de los habitantes', opciones: [25, 20, 15, 10].map((x) => ({ valor: x, texto: `Sí: ${x} %` })) },
    si('traslado', 'casa', 'Se ha mudado por trabajo a una zona despoblada, este año o el anterior'),
    si('monoparental', 'familia', 'Tiene título de familia monoparental'),
    euros('guarderia', 'familia', 'Guardería de los menores de 3 años'),
    euros('libros', 'familia', 'Libros de texto'),
    euros('actividades', 'familia', 'Idiomas, refuerzo y residencia de estudiantes'),
    cuantos('acogidos', 'familia', 'Menores acogidos', 'Más de medio año'),
    cuantos('mayoresAcogidos', 'familia', 'Mayores o personas con discapacidad acogidos', 'Más de medio año y sin ayudas'),
    euros('perroAsistencia', 'familia', 'Veterinario del perro de asistencia'),
    euros('donativos', 'inversion', 'Donativos para cooperación, pobreza o discapacidad'),
    euros('donativoInvestigacion', 'inversion', 'Donativos para investigación'),
    euros('donativoCultura', 'inversion', 'Donativos para cultura, y restaurar patrimonio'),
    euros('empresasNuevas', 'inversion', 'Acciones de empresas nuevas de la región'),
    euros('economiaSocial', 'inversion', 'Aportaciones a cooperativas y economía social'),
  ],
  valenciana: [
    euros('compraJoven', 'casa', 'Primera vivienda: lo pagado con 35 años o menos', 'Sin los intereses'),
    euros('compraDiscapacidad', 'casa', 'Vivienda de quien tiene discapacidad: lo pagado', 'Del 65 %, o del 33 % si es intelectual o mental; sin los intereses'),
    si('ayudaVivienda', 'casa', 'Ha comprado o rehabilitado su casa con ayudas de la Generalitat'),
    euros('interesesDeMas', 'casa', 'Hipoteca: intereses de más por la subida', 'Lo que ha pagado de más que el año anterior'),
    euros('alquilerTrabajo', 'casa', 'Alquiler por trabajar en otro municipio', 'A más de 50 km de su casa'),
    euros('alquileresCobrados', 'casa', 'Lo cobrado por alquilar una vivienda', 'Contrato nuevo y sin pasar del precio de referencia'),
    euros('obras', 'casa', 'Obras de conservación o mejora de su casa', 'Sin las de placas ni accesibilidad'),
    euros('obrasAccesibilidad', 'casa', 'Obras de accesibilidad en su casa', 'Por una discapacidad del 33 % o más'),
    si('despoblacion', 'casa', 'Vive en un municipio en riesgo de despoblación'),
    si('monoparental', 'familia', 'Tiene título de familia monoparental'),
    si('madreTrabaja', 'familia', 'Declara la madre, trabaja y tiene hijos de 3 o 4 años'),
    si('mayorConDiscapacidad', 'familia', 'Tiene 65 años, discapacidad y no cobra una pensión exenta por ella'),
    euros('guarderia', 'familia', 'Guardería de los menores de 3 años'),
    euros('empleadaDeHogar', 'familia', 'Seguridad Social de la persona empleada en casa', 'Para cuidar a menores de 5 años o a mayores'),
    cuantos('materialEscolar', 'familia', 'Hijos en primaria o ESO', 'Solo si uno de los padres está en paro'),
    cuantos('acogidos', 'familia', 'Menores acogidos este año o en los dos anteriores'),
    si('fertilidad', 'familia', 'Mujer de 40 a 45 años con tratamiento de fertilidad este año'),
    euros('dentista', 'familia', 'Dentista', 'Sin lo estético'),
    euros('gafas', 'familia', 'Gafas y lentillas'),
    euros('saludMental', 'familia', 'Atención de salud mental'),
    euros('enfermedadRara', 'familia', 'Gastos de enfermedades raras o crónicas complejas'),
    euros('alzheimer', 'familia', 'Gastos de alzhéimer o daño cerebral'),
    euros('deporte', 'familia', 'Gimnasio, deporte y fisioterapia'),
    euros('musica', 'familia', 'Estudios de música, instrumentos y conciertos'),
    euros('abonoCultural', 'familia', 'Abono cultural valenciano'),
    euros('renovables', 'eficiencia', 'Placas y renovables en la vivienda habitual', 'Además de la deducción estatal'),
    euros('renovablesSegunda', 'eficiencia', 'Placas y renovables en la segunda vivienda', 'Además de la deducción estatal'),
    euros('donativoAmbiente', 'inversion', 'Donativos para el medio ambiente'),
    euros('donativoPatrimonio', 'inversion', 'Donativos para el patrimonio cultural valenciano'),
    euros('donativoValenciano', 'inversion', 'Donativos para fomentar el valenciano'),
    euros('donativoCultura', 'inversion', 'Donativos para cultura, ciencia y deporte'),
    euros('empresasNuevas', 'inversion', 'Acciones de empresas nuevas valencianas'),
    euros('empresasInnovadoras', 'inversion', 'Acciones de empresas nuevas innovadoras', 'O de zonas en riesgo de despoblación'),
  ],
  galicia: [
    si('municipioPequeno', 'casa', 'Vive en un municipio de menos de 5.000 habitantes'),
    euros('internet', 'casa', 'Alta y cuotas de internet de alta velocidad', 'Solo el año en que lo contrata'),
    euros('centroHistorico', 'casa', 'Rehabilitar en un centro histórico'),
    euros('aldeaHabitual', 'casa', 'Vivienda habitual en una aldea modelo'),
    euros('aldeaOtra', 'casa', 'Otra vivienda en una aldea modelo'),
    euros('arreglarParaAlquilar', 'casa', 'Arreglar una vivienda vacía para alquilarla'),
    cuantos('viviendasVacias', 'casa', 'Viviendas vacías que ha alquilado este año'),
    euros('cuidadoHijos', 'familia', 'Escuela infantil o empleada para los hijos de hasta 3 años'),
    euros('librosTexto', 'familia', 'Libros de texto y material escolar', 'Primaria y ESO, si la renta por persona no pasa de 30.000 €'),
    euros('ayudaTerceros', 'familia', 'Ayuda de terceras personas', 'Con 65 años y discapacidad del 65 %'),
    cuantos('acogidos', 'familia', 'Menores acogidos', 'Más de medio año'),
    euros('renovables', 'eficiencia', 'Calefacción o agua caliente con renovables'),
    euros('eficiencia', 'eficiencia', 'Obras que mejoran el certificado energético'),
    euros('certificadoEnergetico', 'eficiencia', 'Los certificados energéticos de esas obras'),
    euros('empresasNuevas', 'inversion', 'Acciones de empresas nuevas de Galicia'),
    euros('empresasInnovadoras', 'inversion', 'Acciones de empresas nuevas innovadoras'),
    euros('empresasFinanciadas', 'inversion', 'Acciones, préstamos o avales a empresas nuevas', 'Es otra deducción: la misma inversión no va en las dos'),
    euros('empresasFinanciadasInnovadoras', 'inversion', 'Lo mismo, si son innovadoras'),
    euros('empresasExpansion', 'inversion', 'Empresas en expansión, en bolsa', 'Lo invertido este año'),
    euros('empresasAgrarias', 'inversion', 'Acciones de empresas agrarias'),
    euros('proyectosInteres', 'inversion', 'Proyectos de especial interés'),
    euros('donativoInvestigacion', 'inversion', 'Donativos para investigación'),
    euros('ayudasPublicas', 'otras', 'Ayudas públicas que suman en su renta y no deben pagar', 'Incendios, deporte de alto nivel, ELA o talidomida'),
  ],
}

export const CAMPOS_COMUNIDAD: readonly CampoComunidad[] = Object.entries(DE).flatMap(([comunidad, cs]) => cs.map(({ corta, ...c }) => ({ ...c, comunidad, clave: `${comunidad}.${corta}` })))
/** Los que se preguntan a quien vive allí ese año. */
export const camposDe = (comunidad: string | null, ejercicio: number) => (comunidad === 'madrid' || calculaLasDe(comunidad, ejercicio) ? CAMPOS_COMUNIDAD.filter((c) => c.comunidad === comunidad) : [])

/** Un acogido o una vivienda no pasan de veinte: más es que se ha escrito un importe. */
export const MAXIMO_CUANTOS = 20
const vale = (c: CampoComunidad, x: unknown): x is number => typeof x === 'number' && Number.isInteger(x) && x >= 0
  && (c.tipo === 'euros' || (c.tipo === 'cuantos' && x > 0 && x <= MAXIMO_CUANTOS) || (c.tipo === 'si' && x === 1) || (c.tipo === 'opcion' && !!c.opciones?.some((o) => o.valor === x)))
export const leerPropias = (o: Record<string, unknown>): Record<string, number> => Object.fromEntries(CAMPOS_COMUNIDAD.flatMap((c) => { const x = o[c.clave]; return vale(c, x) ? [[c.clave, x]] : [] }))
/** Las de una comunidad, con la clave corta que lee el motor. */
export const propiasDe = (propias: Readonly<Record<string, number>>, comunidad: string | null, ejercicio: number): Record<string, number> =>
  Object.fromEntries(camposDe(comunidad, ejercicio).flatMap((c) => (propias[c.clave] ? [[c.clave.slice(c.comunidad.length + 1), propias[c.clave]]] : [])))

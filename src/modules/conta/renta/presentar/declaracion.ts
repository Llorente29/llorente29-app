// src/modules/conta/renta/presentar/declaracion.ts
//
// REN19 (25/12) · De lo calculado al fichero oficial del modelo 100 (formato de 2025). Sale de lo mismo con lo que se ha calculado: los datos de
// entrada del motor van a la «toma de datos» y sus casillas, a los resultados. Hacienda vuelve a calcularlo todo y rechaza el que no cuadre, así que
// un hueco aquí no se cuela: por eso, lo que todavía no se sabe escribir se dice en `noCabe` y no hay fichero. Sin red ni pantalla.
import { calcular, type Casillas, type Datos } from '@/modules/conta/renta/motor/calcular'
import { CASILLAS_MADRID } from '@/modules/conta/renta/motor/deduccionesMadrid'
import { PARAMETROS_2025 } from '@/modules/conta/renta/motor/parametros2025'
import { aXml, poner, type Esquema, type Nodo } from './xml'
import esquema from './esquema2025.json'
import casillas from './casillas2025.json'

export const EJERCICIO_DEL_FORMATO = 2025
export type EstadoCivil = 'soltero' | 'casado' | 'viudo' | 'separado'
export interface Titular { nif: string; /** «APELLIDO APELLIDO NOMBRE», como en Hacienda. */ nombre: string; nacimiento: string; sexo: 'H' | 'M' | null; discapacidad?: number | null; ayuda?: boolean }
export interface Familiar { nif?: string; nombre: string; nacimiento: string; discapacidad?: number | null; ayuda?: boolean; /** De un hijo: de los dos cónyuges, o solo del declarante. */ deLosDos?: boolean; /** De un hijo que también vive con su otro progenitor sin estar casados: quién es. */ otro?: { nombre: string; nif: string; sexo: 'H' | 'M' | null }; /** De un mayor: entre cuántos se reparte. */ convive?: number }
export interface CasaDeclarada { referencia: string; direccion: string; propiedad: number; /** El valor catastral entero, no solo su parte. */ catastral: number; /** Días en que ha sido su vivienda habitual. */ habitual?: number }
/** Meses del año, de 1 a 12. */
type Meses = number[]
const MESES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]
export interface AlquilerDeclarado extends CasaDeclarada {
  inquilinos: string[]
  /** Del contrato y de la compra, AAAA-MM-DD. */
  contrato: string; compra: string
  dias: number
  /** Su parte: lo que costó, con sus gastos e impuestos, y el valor catastral de la construcción. */
  coste: number; gastosDeCompra?: number; construccion: number
  heredada?: boolean
  /** En qué se fueron los gastos: suman los que se dieron para calcular. */
  gastos: { intereses?: number; reparaciones?: number; tributos?: number; comunidad?: number; seguros?: number; suministros?: number; otros?: number }
}
/** Lo de cada uno: lo que recibió el motor y lo que devolvió con su declaración individual. */
export interface Rentas {
  entrada: Casillas; datos: Datos; resultado: Casillas
  /** De cada actividad en directa, por orden: su epígrafe del IAE, con la sección delante («1 653.2»). */
  epigrafes: (string | null)[]
  viviendaHabitual?: CasaDeclarada | null
  /** Las casas a su disposición, por el orden de `datos.inmueblesImputados`. */
  casas?: CasaDeclarada[]
  /** Por el orden de `datos.inmueblesAlquilados`. */
  alquileres?: (AlquilerDeclarado | undefined)[]
  /** La vivienda comprada antes de 2013: de cuándo es y el número del préstamo. */
  hipoteca?: { compra: string; prestamo: string } | null
  /** Lo dado en el año, por clases: a entidades de la Ley 49/2002 (y si ya dio a la misma los dos años anteriores), a otras de utilidad pública y a partidos. */
  donativos?: { ley49?: number; ley49Repetido?: number; utilidadPublica?: number; partidos?: number } | null
  /** De cada venta, por el orden de `datos.transmisiones`: la empresa de las acciones o la moneda, el NIF del fondo, o la referencia de la casa y sus fechas, AAAA-MM-DD. */
  ventas?: { nombre?: string; nif?: string; referencia?: string; vendida?: string; comprada?: string }[]
}
export interface EntradaDeclaracion extends Rentas {
  ejercicio: number
  comunidad: string
  declarante: Titular & { estadoCivil: EstadoCivil | null }
  /** Casado: quién es, aunque cada uno presente la suya. Sus rentas, solo en la conjunta. */
  conyuge?: (Titular & { rentas?: Rentas }) | null
  hijos: Familiar[]
  mayores?: Familiar[]
  /** Por el orden de `hijos`: los meses de la deducción por maternidad y de guardería. */
  maternidad?: ({ meses: Meses; alAlta?: { mes: number; anio: number } | null; guarderia?: { gastos: number; meses: Meses } } | undefined)[]
  /** El título de familia numerosa. `ascendientes`: cuántos reparten la deducción. */
  numerosa?: { titulo: string; especial?: boolean; ascendientes: number; desde?: string | null; hasta?: string | null; hijosDeMas?: number } | null
  /** Ha cotizado 100 € o más todos los meses, o ha cobrado pensión o paro todo el año. */
  todoElAnio?: 'cotizando' | 'cobrando' | null
  /** Presentan una para los dos: lo que devolvió el motor con la conjunta. */
  conjunta?: Casillas | null
  iban: string | null
}
export interface Declaracion { xml: string | null; /** Lo que hay que saber antes de poder sacarlo. */ faltan: string[]; /** Lo que esta renta tiene y el fichero aún no lleva. */ noCabe: string[] }

/** Su número en el modelo, y dónde va la suma de sus deducciones. */
export const COMUNIDADES: Record<string, { codigo: string; suma?: string }> = {
  ANDALUCIA: { codigo: '01', suma: 'AndaluciaRes/DEDAUTA' },
  ARAGON: { codigo: '02', suma: 'AragonRes/DEDAUTAR' },
  ASTURIAS: { codigo: '03', suma: 'AsturiasRes/DEDAUTPA' },
  BALEARES: { codigo: '04', suma: 'IBalearesRes/DEDAUTIB' },
  CANARIAS: { codigo: '05', suma: 'CanariasRes/DEDAUTCAN' },
  CANTABRIA: { codigo: '06', suma: 'CantabriaRes/DEDAUTCANT' },
  CASTILLA_LA_MANCHA: { codigo: '07', suma: 'CastillaLaManchaRes/DEDAUTCM' },
  CASTILLA_Y_LEON: { codigo: '08', suma: 'CastillaYLeonRes/DEDAUTCL' },
  CATALUNA: { codigo: '09', suma: 'CatalunyaRes/DEDAUTCT' },
  EXTREMADURA: { codigo: '10', suma: 'ExtremaduraRes/DEDAUTE' },
  GALICIA: { codigo: '11', suma: 'GaliciaRes/DEDAUTGA' },
  MADRID: { codigo: '12', suma: 'MadridRes/DEDAUTM' },
  MURCIA: { codigo: '13', suma: 'MurciaRes/DEDAUTMU' },
  LA_RIOJA: { codigo: '16', suma: 'LaRiojaRes/DEDAUTLR' },
  VALENCIANA: { codigo: '17', suma: 'CValencianaRes/DEDAUTVA' },
  CEUTA: { codigo: '18' }, MELILLA: { codigo: '19' },
}
const ESTADOS: Record<EstadoCivil, string> = { soltero: '1', casado: '2', viudo: '3', separado: '4' }
const DECLARANTE = '2', CONYUGE = '3'
type Grupo = Exclude<Nodo, string>

export const euros = (centimos: number) => (centimos / 100).toFixed(2)
/** Mayúsculas y solo las letras y signos que admite Hacienda. */
export const nombreOficial = (s: string) => s.toUpperCase().replace(/[^A-ZÑÇÁÉÍÓÚÀÈÌÒÙÄËÏÖÜÂÊÎÔÛ·ª.\-_:,'()\s]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80)
const direccionOficial = (s: string) => s.toUpperCase().replace(/[^A-Z0-9ÑÇÁÉÍÓÚÀÈÌÒÙÄËÏÖÜ.\-/,()\s]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 65)
const fecha = (iso: string) => iso.split('-').reverse().join('/')
/** 1: del 33 al 64 %. 2: lo mismo con ayuda o movilidad reducida. 3: desde el 65 %. */
const grado = (g: number | null | undefined, ayuda: boolean | undefined) => ((g ?? 0) >= 65 ? '3' : (g ?? 0) >= 33 ? (ayuda ? '2' : '1') : undefined)
export const nifValido = (nif: string) => { const m = /^([XYZ]?)(\d{7,8})([A-Z])$/.exec(nif); return !!m && (m[1] ? m[2].length === 7 : m[2].length === 8) && 'TRWAGMYFPDXBNJZSQVHLCKE'[Number(`${m[1] ? 'XYZ'.indexOf(m[1]) : ''}${m[2]}`) % 23] === m[3] }
/** La clase de actividad del modelo 100, por la sección del IAE. */
function claseDeActividad(epigrafe: string): string | null {
  const seccion = /^([123])\s/.exec(epigrafe)?.[1]
  return seccion === '1' ? 'A03' : seccion === '2' ? 'A05' : seccion === '3' ? 'A04' : null
}

/** Sin sección ni punto, y con tres cifras como poco («3 11» es «011»). */
const epigrafeOficial = (iae: string) => iae.replace(/^[123]\s+/, '').replace('.', '').padStart(3, '0')

/** De cada casilla de una actividad: dónde se apunta y dónde sale. */
const INGRESOS = { '0171': 1, '0172': 2, '0173': 3, '0174': 4, '0175': 5, '0176': 6, '0177': 7, '0178': 8, '0179': 9 } as const
const GASTOS: Record<string, string> = {
  '0181': '1', '0182': '2', '0183': '3', '0184': '4', '0185': '5', '0186': '6', '0195': '6B', '0196': '28', '0197': '29', '0187': '7', '0188': '8', '0189': '9', '0190': '10', '0191': '11', '0192': '12', '0193': '13',
  '0194': '14', '0198': '15', '0199': '16', '0200': '17', '0202': '18', '0203': '19', '0205': '20', '0206': '21', '0208': '22', '0227': '23', '0214': '24', '0215': '25', '0216': '26', '0217': '27',
}
const TOTALES: Record<string, string> = { '0180': 'E1INGRESO', '0218': 'E1SUMA', '0219': 'E1N1', '0220': 'E1NGD', '0221': 'E1S1', '0222': 'E1S2', '0223': 'E1SGD', '0224': 'E1RN', '0226': 'E1RNR' }

/** Lo que el motor sabe calcular y el fichero todavía no lleva. */
const SIN_ESCRIBIR: [keyof Datos, string][] = [
  ['modulos', 'Módulos'],
  ['agrarias', 'Campo en módulos'], ['deduccionesEstatales', 'Deducciones estatales'], ['ceutaMelilla', 'Rentas de Ceuta y Melilla'],
   ['irregulares', 'Rendimientos irregulares del trabajo'], ['conjunta', 'Declaración conjunta'],
]
/** Casillas de entrada que se saben escribir; con otra, no hay fichero. */
const ENTRADAS = new Set(['0003', '0013', '0014', '0015', '0016', '0027', '0029', '0031', '0037', '0596', '0597', '0598', '0599', '0603', '0604', '0723', ...Object.keys(INGRESOS), ...Object.keys(GASTOS), '0219'])
const NOMBRE_ENTRADA: Record<string, string> = { '0004': 'Sueldo en especie', '0008': 'Plan de pensiones de la empresa', '0011': 'Reducciones del certificado de trabajo', '0020': 'Mudanza por trabajo', '0021': 'Trabajo con discapacidad', '0155': 'Casas tomadas del año anterior', '0156': 'Alquileres', '0598': 'Retenciones de alquileres', '0600': 'Comunidad de bienes', '1605': 'Comunidad de bienes', '0603': 'Retenciones de ventas y premios', '0612': 'Maternidad cobrada por adelantado', '0723': 'Donativos' }

/** Los totales que van a la toma de datos o a los resultados, cada casilla en su sitio. */
const SITIOS = casillas as Record<string, string[]>, EN_LA_TOMA = 'TomaDatosAmpliada/'
/** Las que piden su sitio aunque valgan cero. */
const SIEMPRE = new Set(['0505', '0610', '0670'])
const planDe = (d: Datos) => (d.previsionSocial && !Array.isArray(d.previsionSocial) ? d.previsionSocial : null)

/** Comprada en esos meses, la mitad de lo que se gana con ella no paga (disposición adicional 37.ª). */
const URBANO_MITAD: [string, string][] = [['2012-05-12', '2012-12-31']]

/** Por su vivienda comprada antes de 2013. */
const pagadoDe = (d: Datos) => (d.viviendaHabitual ?? []).reduce((a, x) => a + x.pagado, 0), TOPE_VIVIENDA = PARAMETROS_2025.viviendaHabitual.baseMaxima

/** Lo que declara uno de los titulares. `quien` va delante de lo que le falte. */
function tomaDe(e: Rentas, quien: string, faltan: string[], noCabe: string[]): Grupo {
  const toma: Grupo = {}, de = e.entrada, r = e.resultado, uno = planDe(e.datos), falta = (x: string) => faltan.push(quien ? `${quien}: ${x.charAt(0).toLowerCase()}${x.slice(1)}` : x)
  for (const [clave, texto] of SIN_ESCRIBIR) { const v = e.datos[clave]; if (Array.isArray(v) ? v.length : v) noCabe.push(texto) }
  for (const c of Object.keys(de)) if (de[c] && !ENTRADAS.has(c)) noCabe.push(NOMBRE_ENTRADA[c] ?? `Casilla ${c}`)

  for (const [c, x] of Object.entries(r)) {
    // Lo del plan de autónomos va en su propia casilla.
    const v = c === '0465' && uno?.autonomo ? x - uno.autonomo : x
    if (v) for (const ruta of SITIOS[c] ?? []) if (ruta.startsWith(EN_LA_TOMA)) poner(toma, ruta.slice(EN_LA_TOMA.length), euros(v))
  }
  if (uno?.autonomo) poner(toma, 'RedBaseImponible/RedPrevisionSocial/RedRegimenGeneral/RGAPEI', euros(uno.autonomo))

  // ── El trabajo ──
  const trabajo: Record<string, string> = {}
  for (const [c, n] of [['0003', 'IDII'], ['0596', 'IDRE'], ['0013', 'GSS'], ['0014', 'GCS'], ['0015', 'GCC'], ['0016', 'GDJ']] as const) if (de[c]) trabajo[n] = euros(de[c])
  if (Object.keys(trabajo).length) poner(toma, 'RdtoTrabajo/RendimientoTrabajo', [trabajo])
  // La deducción de los sueldos bajos pide aparte lo que la da.
  if (r['0414']) poner(toma, 'CalculoImpuesto/CuotaAutoliquidacion/RDTOTRABAJO', { IDICLDED2: euros(de['0003'] ?? 0), ...(de['0013'] ? { GSSCLDED2: euros(de['0013']) } : {}) })

  // ── Bancos: la retención va entera en la primera clase que haya, porque Hacienda solo mira la suma ──
  let retencion = de['0597'] ?? 0
  for (const [c, n] of [['0027', '11'], ['0029', '13'], ['0031', '15']] as const) {
    if (!de[c]) continue
    const gastos = c === '0029' ? 'IMP3DB13' : null
    poner(toma, `RdtoCapitalMobiliario/RdtoCapitalMobiliarioAhorro/B${n}`, { '@valor': euros(de[c]), [`RegistroB${n}`]: [{ [`IMP1DB${n}`]: euros(de[c]), ...(retencion ? { [`IMP2DB${n}`]: euros(retencion) } : {}), ...(gastos && de['0037'] ? { [gastos]: euros(de['0037']) } : {}) }] })
    retencion = 0
  }
  if (retencion) noCabe.push('Retenciones de bancos sin ningún interés ni dividendo')
  if (de['0037'] && !de['0029']) noCabe.push('Gastos de administrar valores sin dividendos')

  // ── Actividades en directa ──
  const conAlgo = (c: Casillas) => Object.keys(c).some((x) => (x in INGRESOS || x in GASTOS) && c[x])
  const deMas = e.datos.actividades ?? []
  if (conAlgo(de) || deMas.length) {
    // Las demás actividades, calculadas: el motor devuelve en su resultado solo las casillas de la primera.
    const calculadas = deMas.length ? calcular(de, e.datos, PARAMETROS_2025).actividades ?? [] : []
    const todas = [...(conAlgo(de) ? [{ de, r, inicio: !!e.datos.inicioActividad }] : []), ...deMas.map((a, k) => ({ de: a.casillas, r: calculadas[k] ?? {}, inicio: !!a.inicio }))]
    for (const a of deMas) for (const c of Object.keys(a.casillas)) if (a.casillas[c] && !(c in INGRESOS || c in GASTOS || c === '0219')) noCabe.push(`Casilla ${c}`)
    poner(toma, 'RegEstimaDirecta/ActividadEstDirecta', todas.map((x, k) => {
      const iae = e.epigrafes[k] ?? '', clase = claseDeActividad(iae)
      if (!clase) falta(todas.length > 1 ? `El epígrafe del IAE de su actividad ${k + 1}` : 'El epígrafe del IAE de su actividad')
      const ingresos: Record<string, string> = {}, a: Record<string, Nodo> = { TACT: clase ?? 'A03', E1MED: e.datos.modalidad === 'normal' ? 'N' : 'S', IAE: epigrafeOficial(iae) }
      for (const [c, n] of Object.entries(INGRESOS)) if (x.de[c]) { ingresos[`VE1II${n}`] = euros(x.de[c]); a[`E1II${n}`] = euros(x.de[c]) }
      // Las retenciones van enteras en la primera: Hacienda solo mira la suma.
      if (k === 0 && de['0599']) ingresos.RETENED = euros(de['0599'])
      for (const [c, n] of Object.entries(GASTOS)) if (x.de[c]) a[`E1G${n}`] = euros(x.de[c])
      for (const [c, n] of Object.entries(TOTALES)) if (x.r[c]) a[n] = euros(x.r[c])
      if (x.inicio && (x.r['0226'] ?? 0) > 0) a.DECE1RED3 = '1'
      a.IngresosIntegros = ingresos
      return a
    }))
    if (todas.length > 6) noCabe.push('Más de seis actividades')
  }
  if (de['0604']) poner(toma, 'CalculoImpuesto/Retenciones/IMPRET9', euros(de['0604']))

  // ── Casas ──
  const casas: Nodo[] = []
  const usos = (cual: 'habitual' | 'disposicion' | 'alquilada', c: CasaDeclarada, dentro: Record<string, string>): Nodo => ({
    PC: c.propiedad.toFixed(2), CL: '1', RC: c.referencia, CURBA: '1', CDIRECCION: direccionOficial(c.direccion), VACATOT: euros(c.catastral),
    ViviendaHabitual: cual === 'habitual' ? { USOHAB: '1', ...dentro } : { USOHAB: '0' }, ViviendaExconyuge: { USODIVOR: '0' }, ViviendaAE: { USOAE: '0' },
    DisposicionTitulares: cual === 'disposicion' ? { USODISP: '1', ...dentro } : { USODISP: '0' }, InmuebleAccesorio: { USOARRACC: '0' }, InmuebleArrendado: { USOARR: '0' },
  })
  const completa = (c: CasaDeclarada | undefined) => !!c && /^[0-9A-Z]{20}$/.test(c.referencia) && !!c.direccion.trim() && c.propiedad > 0 && c.catastral > 0
  if (e.viviendaHabitual) casas.push(usos('habitual', e.viviendaHabitual, { C_DIASVH: String(e.viviendaHabitual.habitual ?? 365) }))
  ;(e.datos.inmueblesImputados ?? []).forEach((i, k) => {
    const c = e.casas?.[k]
    if (!c || !completa(c)) { falta(`La referencia catastral y la dirección de su casa ${k + 1}`); return }
    const imputada = Math.round((i.valorCatastral * i.porcentaje * i.dias) / 36500 + 1e-9)
    casas.push(usos('disposicion', c, { C_VC: euros(i.valorCatastral), C_REV: i.porcentaje === 1.1 ? 'SI' : 'NO', C_DIAS: String(i.dias), C_RII: euros(imputada) }))
  })

  ;(e.datos.inmueblesAlquilados ?? []).forEach((i, k) => {
    const c = e.alquileres?.[k], g = c?.gastos ?? {}, vivienda = i.reduccion > 0
    if (!c || !completa(c) || !c.compra || (vivienda && !(c.contrato && c.inquilinos.length && c.inquilinos.every(nifValido)))) { falta(`La referencia catastral, la dirección, el contrato, el NIF de los inquilinos y lo que costó la casa que alquila (${k + 1})`); return }
    const financiacion = (g.intereses ?? 0) + (g.reparaciones ?? 0), demas = (g.tributos ?? 0) + (g.comunidad ?? 0) + (g.seguros ?? 0) + (g.suministros ?? 0) + (g.otros ?? 0)
    if (financiacion !== (i.financiacionReparacion ?? 0) || demas !== i.gastos) { falta(`En qué se fueron los gastos de la casa que alquila (${k + 1})`); return }
    if (financiacion > i.ingresos) { noCabe.push('Intereses y reparaciones de una casa que pasan de lo cobrado'); return }
    if (![0, 50, 60, 70, 90].includes(i.reduccion)) { noCabe.push(`Alquiler con una reducción del ${i.reduccion} %`); return }
    const antiguo = c.contrato < '2023-05-26', si = (n: string, v: number | undefined) => (v ? { [n]: euros(v) } : {})
    const suya = Math.round((c.catastral * c.propiedad) / 100), compra = c.coste + (c.gastosDeCompra ?? 0), base = Math.max(c.construccion, Math.round((compra * c.construccion) / suya))
    const amortizado = Math.round(((i.baseAmortizacion ?? 0) * 3) / 100), segunHacienda = Math.round((base * 3 * c.dias) / (100 * 365))
    if (Math.abs(amortizado - segunHacienda) > 1) { falta(`Lo que se amortiza de la casa que alquila (${k + 1}): con lo que costó salen ${euros(segunHacienda)} € y se ha calculado con ${euros(amortizado)} €`); return }
    // La retención del inquilino va entera en la primera: Hacienda solo mira la suma.
    const retenido = k === 0 ? de['0598'] : 0
    const neto = i.ingresos - i.gastos - financiacion - amortizado, reducido = neto > 0 ? Math.round((neto * i.reduccion) / 100) : 0
    casas.push({
      ...(usos('alquilada', c, {}) as Grupo), [c.heredada ? 'C_LUCRATIVA' : 'C_ONEROSA']: '1',
      ...(vivienda ? { C_TIPAR1: '1' } : {}), C_IIC: euros(i.ingresos), ...si('C_GASFIN', g.intereses), ...si('C_GRCEA', g.reparaciones), ...si('C_INTGRCEA', financiacion), ...si('C_GCOM', g.comunidad), ...si('C_SERVSUMI', g.suministros),
      ...si('C_PRIMCONTRA', g.seguros), ...si('C_TASA', g.tributos), ...si('C_OGD', g.otros), C_DIASARRAM: String(c.dias), C_VCARR: euros(suya), C_VCC: euros(c.construccion), C_PORVCC: ((c.construccion * 100) / suya).toFixed(2),
      C_COSTEAD: euros(c.coste), ...si('C_TRIBUAD', c.gastosDeCompra), C_BASEAMOR: euros(base), C_AMORT: euros(amortizado), C_RN: euros(neto), ...si('C_REDARR', reducido), C_RNR: euros(neto - reducido), ...si('C_RET', retenido),
      InmuebleArrendado: {
        USOARR: '1',
        DatosArrendamiento: {
          C_DIASARR: String(c.dias), NUMACC: '0', FADQINM: fecha(c.compra), PCAMDLG: c.propiedad.toFixed(2), VACATOTAM: euros(c.catastral),
          VACCATOTAM: euros(Math.round((c.construccion * 100) / c.propiedad)), VC: euros(suya), VCC: euros(c.construccion), COSTEAD: euros(c.coste), ...si('TRIBUAD', c.gastosDeCompra),
        },
        Arrendamiento: [{
            ElemTAR: { [vivienda ? 'TAR1' : 'TAR2']: '1' }, ...(vivienda ? { ElemFAR: { [antiguo ? 'FAR1' : 'FAR2']: '1' } } : {}),
            ...(vivienda && !antiguo && i.reduccion !== 50 ? { ElemRAR: { [{ 90: 'RAR1', 70: 'RAR2', 60: 'RAR3' }[i.reduccion as 90 | 70 | 60]]: '1' } } : {}),
            ...(vivienda ? { TAFECHACONTRATO: fecha(c.contrato), ...Object.fromEntries(c.inquilinos.slice(0, 3).map((n, j) => [`TANIFARREND${j + 1}`, n])) } : {}),
            DIASARRAM: String(c.dias), V02II: euros(i.ingresos),
            GastosReparacionConservacionEjercicio: { ...si('IMP6GCEM0', g.reparaciones), ...si('IGFEM0', g.intereses) }, ...si('V02TASA', g.tributos), ...si('V02GCOM', g.comunidad), ...si('V02SERVSUMI', g.suministros), ...si('V02PRIMCONTRA', g.seguros), ...si('V02OG', g.otros), ...si('V02RET', retenido),
        }],
      },
    })
  })
  if (de['0598'] && !e.datos.inmueblesAlquilados?.length) noCabe.push('Retenciones de alquileres sin ningún alquiler')
  if (casas.length) poner(toma, 'Inmuebles/Inmueble', casas)

  // ── Vivienda comprada antes de 2013 y donativos ──
  const pagado = pagadoDe(e.datos)
  if (pagado) {
    if (!e.hipoteca?.compra || !e.hipoteca.prestamo) falta('Cuándo compró su vivienda y el número de la hipoteca')
    else poner(toma, 'AnexoA/DeduccionViviendaHabitual', { BASE1: euros(pagado), VFA1: fecha(e.hipoteca.compra), VNI1: e.hipoteca.prestamo.replace(/\W/g, '').toUpperCase().slice(0, 20), TPC1: '100.00' })
  }
  if (de['0723']) {
    const dado = Object.entries({ IMP1L49: e.donativos?.ley49, IMP2L49: e.donativos?.ley49Repetido, IMPFAUP: e.donativos?.utilidadPublica, IMPPPOL: e.donativos?.partidos }).filter(([, v]) => v)
    if (!dado.length) falta('A qué clase de entidades dio los donativos')
    else poner(toma, 'AnexoA/DeduccionDonativos', Object.fromEntries(dado.map(([n, v]) => [n, euros(v!)])))
  }

  // ── Ventas ──
  const acciones: Nodo[] = [], fondos: Nodo[] = [], monedas: Nodo[] = [], inmuebles: Nodo[] = []
  ;(e.datos.transmisiones ?? []).forEach((t, k) => {
    const v = e.ventas?.[k], gana = Math.max(0, t.transmision - t.adquisicion), pierde = Math.max(0, t.adquisicion - t.transmision), cuenta = t.noComputable ? 0 : pierde
    const T = euros(t.transmision), A = euros(t.adquisicion)
    if (t.tipo === 'accion') {
      if (!v?.nombre?.trim()) { falta(`De qué empresa eran las acciones de la venta ${k + 1}`); return }
      const empresa = direccionOficial(v.nombre).slice(0, 20)
      acciones.push({ G2B_DE: empresa, G2B_A: { '@valor': T, ENTIDAD: empresa, TRANSACCION: [{ IT: T, IA: A, ...(t.noComputable ? { VTX: '1' } : {}) }] }, G2B_B: A, ...(gana ? { G2B_C: euros(gana), G2B_D: euros(gana) } : {}), ...(pierde ? { G2B_E: euros(pierde), G2B_F: euros(cuenta) } : {}) })
    } else if (t.tipo === 'fondo') {
      if (!v?.nif) { falta(`El NIF del fondo de la venta ${k + 1}`); return }
      fondos.push({ G2A_NIF: v.nif, NIFFIN: v.nif, VT1: T, VAD1: A, ...(t.noComputable ? { VTX1: '1' } : {}), G2VTTF: T, G2VATF: A, ...(gana ? { G2GANF: euros(gana), G2A_R0: euros(gana) } : {}), ...(pierde ? { G2PERF: euros(pierde), G2A_R1: euros(cuenta) } : {}) })
    } else if (t.tipo === 'inmueble') {
      if (!v || !/^[0-9A-Z]{20}$/.test(v.referencia ?? '') || !v.vendida || !v.comprada) { falta(`La referencia catastral y cuándo se compró y se vendió la casa de la venta ${k + 1}`); return }
      if (v.comprada < '1995-01-01') { noCabe.push('Venta de una casa comprada antes de 1995'); return }
      if (URBANO_MITAD.some(([d, h]) => v.comprada! >= d && v.comprada! <= h) && gana) { noCabe.push('Venta de una casa comprada entre mayo y diciembre de 2012, que solo paga por la mitad'); return }
      inmuebles.push({
        G2DINMB: { '@valor': 'I', EP1: '1', TIPOIN1: '1', CLAVEIN: '1', REFERENCIA: v.referencia! }, G2INMCL: '1', G2INMRC1: v.referencia!, F2INMONEROSA: '1',
        G2DINMC: { '@valor': fecha(v.vendida), ONEROSAINMNA: '1', FECHA1INMNA: fecha(v.vendida), FECHA2INMNA: fecha(v.comprada), VTINMNA: { IMP1VTINMNA: T }, VAINMNA: { IMP1VAINMNA: A } },
        G2DINMD: fecha(v.comprada), G2DINME: T, G2INMITR: T, G2DINMF: A, G2INMIAO: A,
        ...(gana ? { G2DINMI: euros(gana), G2INMNDEX: euros(gana), G2DINMO: euros(gana), G2DINMP: euros(gana) } : {}), ...(pierde ? { G2DINMG: euros(pierde), G2DINMH: euros(cuenta) } : {}),
      })
    } else {
      if (!v?.nombre?.trim()) { falta(`Qué moneda vendió en la venta ${k + 1}`); return }
      const moneda = direccionOficial(v.nombre).slice(0, 25)
      monedas.push({ G2CRIDEN: moneda, G2DCRIB: 'F', G2DCRIE: { '@valor': T, MONEDA: moneda, CLAVECRI: 'F', VTCRI: { IMP1VTCRI: T }, VACRI: { IMP1VACRI: A } }, G2DCRIF: A, ...(gana ? { G2DCRII: euros(gana), G2CRINDEX: euros(gana), G2DCRIP: euros(gana) } : {}), ...(pierde ? { G2DCRIG: euros(pierde), G2DCRIH: euros(cuenta) } : {}) })
    }
  })
  if (monedas.length) poner(toma, 'GPOtrosCriptomonedas/ElementoCriptomoneda', monedas)
  if (inmuebles.length) poner(toma, 'GPOtrosInmuebles/ElementoInmueble', inmuebles)

  // ── La retención de lo que se vendió va en un fondo, y la de los premios en el juego: Hacienda solo mira la suma ──
  const retenido = de['0603'] ?? 0
  if (retenido && fondos.length) Object.assign(fondos[0] as Grupo, { RET: euros(retenido) })
  else if (retenido && !e.datos.otrasGanancias?.juego?.ganado) noCabe.push('Retenciones de una venta o de una ayuda sin fondos ni premios')

  // ── Ayudas y juego ──
  const o = e.datos.otrasGanancias
  if (o?.juego?.ganado) poner(toma, 'GPPremios/Juegos', { PremiosMetalicoNoPubli: { '@G1RT4': euros(o.juego.ganado), V01I1G1RT4: euros(o.juego.ganado), ...(retenido && !fondos.length ? { V01C1G1RT4: euros(retenido) } : {}) }, ...(o.juego.perdido ? { G1RT6: euros(o.juego.perdido) } : {}) })
  if (o?.demas) poner(toma, 'GPPremios/Otras/G16', euros(o.demas))
  if (o?.perdidas) poner(toma, 'GPPremios/Otras/G14', euros(o.perdidas))
  if (acciones.length) poner(toma, 'GPAcciones/EntidadAccion', acciones)
  if (fondos.length) poner(toma, 'GPFondos/Fondo', fondos)

  // ── Planes de pensiones: los suyos. Los de la empresa piden el NIF de quien paga ──
  if (uno?.empresa || uno?.trabajadorEmpleo || Array.isArray(e.datos.previsionSocial)) noCabe.push('Plan de pensiones de la empresa')
  if (uno?.propias) poner(toma, 'RedBaseImponible/RedPrevisionSocial/RedRegimenGeneral/V01PP2ORGEA', euros(uno.propias))
  if (uno?.autonomo) poner(toma, 'RedBaseImponible/RedPrevisionSocial/RedRegimenGeneral/V01PP4RGEA', euros(uno.autonomo))
  return toma
}

/** Lo que quedó sin compensar, por clases: dónde se apunta lo de cada año, del más antiguo al último, y con qué letras empieza en el anexo C. */
const DE_OTROS_ANIOS = {
  perdida_general: { toma: [1, 2, 3, 4].map((n) => `BaseImponible/BaseImponibleGeneral/IMP${n}HSALDO1`), anexo: 'SaldosNegGyPGeneralRes/C2PP', titular: 'PT' },
  perdida_ahorro: { toma: ['43', '44', '44B', '44C'].map((n) => `BaseImponible/BaseImponibleAhorro/HSALDO41/IMPHSALDO${n}`), anexo: 'SaldosNegGyPAhorroRes/C2PPA', titular: 'PT' },
  rcm_negativo: { toma: ['53', '54', '54B', '54C'].map((n) => `BaseImponible/BaseImponibleAhorro/HSALDO51/IMPHSALDO${n}`), anexo: 'RdtosCMNegativosRes/C2RC', titular: 'PT' },
  base_general_negativa: { toma: [1, 2, 3, 4].map((n) => `BaseLiquidable/IMP${n}JCOMPE`), anexo: 'BaseLiqNegRes/C3BL', titular: 'T' },
} as const
/** En la base del ahorro, contra lo suyo primero y contra lo otro después, año a año. */
const AHORRO = { perdida_ahorro: [['43', '44', '44B', '44C'], ['56', '57', '57B', '57C']], rcm_negativo: [['53', '54', '54B', '54C'], ['46', '47', '47B', '47C']] } as const

/** Lo pendiente de los cuatro años anteriores: cuánto había, cuánto se usa y cuánto queda; y lo que este año deja para los siguientes. */
function deOtrosAnios(e: EntradaDeclaracion, conjunta: Casillas | null, toma: Grupo, eco: Grupo, noCabe: string[]) {
  const viejos = e.datos.arrastres ?? [], r = conjunta ?? e.resultado
  if (viejos.some((x) => !(x.tipo in DE_OTROS_ANIOS))) { noCabe.push('Gastos o aportaciones que quedaron pendientes de otros años'); return }
  if (viejos.length && conjunta) { noCabe.push('Pérdidas de años anteriores en una conjunta'); return }
  const a = conjunta ? undefined : calcular(e.entrada, e.datos, PARAMETROS_2025).arrastres
  // En la conjunta, lo que queda de este año sale de sus casillas.
  const nuevo = (t: string) => (conjunta ? { perdida_general: (r['0421'] ?? 0) - (r['0433'] ?? 0), perdida_ahorro: (r['0425'] ?? 0) - (r['0446'] ?? 0), rcm_negativo: (r['0430'] ?? 0) - (r['0436'] ?? 0) }[t] ?? 0
    : (a?.pendientes ?? []).filter((x) => x.tipo === t && x.ejercicioOrigen === e.ejercicio).reduce((s, x) => s + x.importe, 0))
  for (const [tipo, sitio] of Object.entries(DE_OTROS_ANIOS)) {
    const suma = (l: readonly { tipo: string; ejercicioOrigen: number }[] | undefined, anio: number, cual: 'importe' | 'aplicado') =>
      (l ?? []).filter((x) => x.tipo === tipo && x.ejercicioOrigen === anio).reduce((s, x) => s + ((x as unknown as Record<string, number>)[cual] ?? 0), 0)
    const res = `Resultados/AnexoCRes/${sitio.anexo}`, usados = [0, 0, 0, 0]
    let algo = false
    sitio.toma.forEach((ruta, k) => {
      const anio = e.ejercicio - 4 + k, habia = suma(viejos, anio, 'importe'), usado = suma(a?.aplicados, anio, 'aplicado')
      if (!habia) return
      algo = true; usados[k] = usado
      poner(toma, ruta, euros(habia)); poner(eco, `${res}PEM${4 - k}`, euros(habia))
      if (usado) poner(eco, `${res}AEM${4 - k}`, euros(usado))
      // Lo del año más antiguo ya no pasa al siguiente.
      if (k > 0 && habia > usado) poner(eco, `${res}PFEM${4 - k}`, euros(habia - usado))
    })
    const deEste = tipo === 'base_general_negativa' ? 0 : nuevo(tipo)
    if (deEste > 0) { algo = true; poner(eco, `${res}PFEM0`, euros(deEste)) }
    if (algo && !(tipo === 'base_general_negativa' && r['1391'])) poner(eco, res + sitio.titular, DECLARANTE)
    if (tipo === 'perdida_ahorro' || tipo === 'rcm_negativo') {
      let contraLoSuyo = Math.max(0, tipo === 'perdida_ahorro' ? (r['0424'] ?? 0) - (r['0436'] ?? 0) : (r['0429'] ?? 0) - (r['0446'] ?? 0))
      usados.forEach((u, k) => {
        const uno = Math.min(u, contraLoSuyo); contraLoSuyo -= uno
        if (uno) poner(eco, `Resultados/BaseImponibleRes/HSALDO${AHORRO[tipo][0][k]}`, euros(uno))
        if (u - uno) poner(eco, `Resultados/BaseImponibleRes/HSALDO${AHORRO[tipo][1][k]}`, euros(u - uno))
      })
    }
  }
}

/** Las deducciones de Madrid que se saben escribir: por nacimiento, donativos y gastos de estudios. Las demás se dicen por su nombre. */
const DE_MADRID: Record<string, { sale: string; nombre: string }> = {
  '1039': { sale: 'M1', nombre: 'nacimiento de hijos' }, '1049': { sale: 'M14', nombre: 'donativos' }, '1044': { sale: 'M8', nombre: 'gastos educativos' }, '1040': { sale: '', nombre: 'adopción internacional' },
  '1041': { sale: '', nombre: 'acogimiento de menores' }, '1042': { sale: '', nombre: 'acogimiento de mayores' }, '1116': { sale: '', nombre: 'gastos de alquilar una vivienda' }, '2021': { sale: '', nombre: 'alquilar viviendas vacías' },
  '2020': { sale: '', nombre: 'subida de los intereses de la hipoteca' }, '1050': { sale: '', nombre: 'empleada del hogar' }, '1117': { sale: '', nombre: 'intereses de la vivienda de jóvenes' }, '1118': { sale: '', nombre: 'intereses de préstamos de estudios' },
  '1119': { sale: '', nombre: 'vivienda por nacimiento de hijos' },
}
function deSuComunidad(e: EntradaDeclaracion, r: Casillas, toma: Grupo, eco: Grupo, noCabe: string[]) {
  const m = e.datos.deduccionesMadrid
  const suyas = CASILLAS_MADRID.filter((c) => m && r[c])
  // Lo que resta su comunidad y no es de estas (alquiler, inversiones) ya va con sus casillas.
  if (e.datos.deduccionesComunidad && (r['0564'] ?? 0) > (r['1130'] ?? 0) + (r['1115'] ?? 0)) noCabe.push('Deducciones de su comunidad')
  for (const c of suyas) {
    const x = DE_MADRID[c], ruta = `DeduccionAutonomica/Madrid/${x?.sale}`
    if (!x?.sale || e.conjunta) { noCabe.push(`Deducción de Madrid: ${x?.nombre ?? c}`); continue }
    if (c === '1049') poner(toma, `${ruta}/IMPM14`, euros(m!.donativos!))
    if (c === '1039') {
      const de = (h: Familiar, desde: number, hasta: number) => { const a = Number(h.nacimiento.slice(0, 4)); return a >= desde && a <= hasta }
      const cuenta = (comun: boolean, desde: number, hasta: number) => e.hijos.filter((h) => (h.deLosDos !== false) === comun && de(h, desde, hasta)).length
      const comunes = [cuenta(true, e.ejercicio, e.ejercicio), cuenta(true, e.ejercicio - 2, e.ejercicio - 1)], solos = [cuenta(false, e.ejercicio, e.ejercicio), cuenta(false, e.ejercicio - 2, e.ejercicio - 1)]
      if (m!.nacimientos!.some((n) => n.multiple) || comunes[0] + comunes[1] + solos[0] + solos[1] !== m!.nacimientos!.length) { noCabe.push('Deducción de Madrid: parto múltiple o adopción'); continue }
      const conv = e.declarante.estadoCivil === 'casado' ? 'SI' : 'NO'
      poner(toma, ruta, {
        ...(comunes[0] ? { COM1M1: String(comunes[0]) } : {}), ...(solos[0] ? { DEC1M1: String(solos[0]) } : {}), ...(solos[0] ? { CONVM1: conv } : {}),
        ...(comunes[1] ? { COM3M1: String(comunes[1]) } : {}), ...(solos[1] ? { DEC3M1: String(solos[1]) } : {}), ...(solos[1] ? { CONV2M1: conv } : {}),
      })
    }
    if (c === '1044') {
      if (m!.estudios!.length > 6) { noCabe.push('Deducción de Madrid: más de seis hijos estudiando'); continue }
      poner(toma, ruta, Object.fromEntries([...m!.estudios!.map((h) => {
        // Lo que se escribe es su parte del gasto; que viva con los dos solo parte el máximo.
        const suya = (x?: number) => (x ? Math.round(x * (h.parte ?? 1)) : 0)
        return { ...h, escolaridad: suya(h.escolaridad), idiomas: suya(h.idiomas), uniforme: suya(h.uniforme) }
      }).flatMap((h, k) => [
        ...(h.escolaridad ? [[`IMP${k + 1}AM8`, euros(h.escolaridad)]] : []), ...(h.primerCiclo ? [[`PRIM${k + 1}M8`, '1']] : []), ...(h.idiomas ? [[`IMP${k + 1}BM8`, euros(h.idiomas)]] : []), ...(h.uniforme ? [[`IMP${k + 1}CM8`, euros(h.uniforme)]] : []),
        [`CONV${k + 1}M8`, (h.parte ?? 1) < 1 ? 'SI' : 'NO'],
      ]), ...(m!.estudios!.some((h) => (h.parte ?? 1) < 1) ? [['NUMEROM8', String(m!.unidad?.miembros ?? 1)]] : [])]) as Record<string, string>)
    }
    poner(eco, `Resultados/DeduccionAutonomicaRes/MadridRes/${x.sale}`, euros(r[c]))
  }
}

export function armarDeclaracion(e: EntradaDeclaracion): Declaracion {
  const faltan: string[] = [], noCabe: string[] = [], d = e.declarante, codigo = COMUNIDADES[e.comunidad]?.codigo
  if (e.ejercicio !== EJERCICIO_DEL_FORMATO) noCabe.push(`Hacienda aún no ha publicado el formato de la renta de ${e.ejercicio}`)
  if (!nifValido(d.nif)) faltan.push('Su NIF')
  if (!nombreOficial(d.nombre)) faltan.push('Su nombre y apellidos')
  if (!d.nacimiento) faltan.push('Su fecha de nacimiento')
  if (!d.sexo) faltan.push('Su sexo, como consta en el DNI')
  if (!d.estadoCivil) faltan.push(`Su estado civil el 31/12/${e.ejercicio}`)
  if (!COMUNIDADES[e.comunidad]) faltan.push('Su comunidad')
  const c = e.conyuge, conjunta = e.conjunta ?? null, r = conjunta ?? e.resultado
  if (d.estadoCivil === 'casado' && !(c && nifValido(c.nif) && nombreOficial(c.nombre) && c.nacimiento && c.sexo)) faltan.push('El nombre, el NIF, la fecha de nacimiento y el sexo de su cónyuge')
  const tomas: Nodo[] = [{ '@codigoCA': codigo, '@titular': DECLARANTE, '@nif': d.nif, ...tomaDe(e, '', faltan, noCabe) }]
  // El cónyuge lleva siempre su comunidad; sus rentas, solo en la conjunta.
  if (c) tomas.push({ '@codigoCA': codigo, '@titular': CONYUGE, '@nif': c.nif, ...(conjunta && c.rentas ? tomaDe(c.rentas, 'De su cónyuge', faltan, noCabe) : {}) })

  // ── Los resultados ──
  const eco: Grupo = {}, suma = COMUNIDADES[e.comunidad]?.suma
  for (const [casilla, v] of Object.entries(r)) {
    // Ceuta y Melilla no son una comunidad que reciba su parte.
    if (!suma && (casilla === '0671' || casilla === '0675')) continue
    if (v || SIEMPRE.has(casilla)) for (const ruta of SITIOS[casilla] ?? []) if (!ruta.startsWith(EN_LA_TOMA)) poner(eco, ruta, euros(v))
  }
  if (r['0564'] && suma) poner(eco, `Resultados/DeduccionAutonomicaRes/${suma}`, euros(r['0564']))
  if (r['1391']) poner(eco, 'Resultados/AnexoCRes/BaseLiqNegRes/C3BLT', DECLARANTE)
  if (r['0598']) poner(eco, 'Resultados/InmueblesRes/CRETING', euros(r['0598']))
  const juego = (conjunta ? null : e.datos.otrasGanancias?.juego) ?? null
  if (juego?.ganado) { poner(eco, 'Resultados/GPPremiosRes/JuegosRes/SUMGAN', euros(juego.ganado)); if (juego.perdido) poner(eco, 'Resultados/GPPremiosRes/JuegosRes/SUMPER', euros(juego.perdido)) }
  deSuComunidad(e, r, tomas[0] as Grupo, eco, noCabe)
  deOtrosAnios(e, conjunta, tomas[0] as Grupo, eco, noCabe)
  poner(eco, 'Resultados/IngresoDevolucionRes/RESINGDEV', euros(r['0670'] ?? 0))

  if (conjunta && c?.rentas && (pagadoDe(c.rentas.datos) || c.rentas.entrada['0723'])) noCabe.push('En la conjunta, hipoteca o donativos a nombre del cónyuge')
  const h = e.hipoteca, dado = e.donativos
  if (pagadoDe(e.datos) && h) {
    poner(eco, 'Resultados/AnexoARes/DeduccionViviendaHabitualRes/VHADQ', euros(Math.min(TOPE_VIVIENDA, pagadoDe(e.datos))))
    poner(eco, 'Resultados/AnexoARes/DeduccionViviendaHabitualRes/VIVFA', fecha(h.compra))
    poner(eco, 'Resultados/AnexoARes/DeduccionViviendaHabitualRes/VIVPORC', '100.00')
  }
  if (e.entrada['0723'] && dado) for (const [n, v] of [['L49', (dado.ley49 ?? 0) + (dado.ley49Repetido ?? 0)], ['FAUP', dado.utilidadPublica], ['PPOL', dado.partidos]] as const) if (v) poner(eco, `Resultados/AnexoARes/DeduccionDonativosRes/${n}`, euros(v))

  // ── Su familia ──
  const mayores = e.mayores ?? []
  if ((e.datos.ascendientes?.length ?? 0) && mayores.some((m) => !nifValido(m.nif ?? ''))) faltan.push('El NIF de los mayores a su cargo')
  const conOtro = (h: Familiar) => h.deLosDos !== false && d.estadoCivil !== 'casado'
  if (d.estadoCivil && e.hijos.some((h) => conOtro(h) && !(h.otro && nombreOficial(h.otro.nombre) && nifValido(h.otro.nif) && h.otro.sexo))) faltan.push('El nombre, el NIF y el sexo del otro progenitor de sus hijos')
  if (e.hijos.some((h) => !nombreOficial(h.nombre))) faltan.push('El nombre de algún hijo')

  // ── Lo que Hacienda ayuda por los hijos: maternidad, guardería y familia numerosa ──
  const deHijos = e.datos.maternidad ?? [], conMaternidad = (e.maternidad ?? []).filter((m) => m)
  if (deHijos.length !== conMaternidad.length) faltan.push('Los meses de maternidad y de guardería de cada hijo')
  const aCargo = e.datos.aCargo ?? [], n = e.numerosa
  const delTipo = (t: string) => aCargo.filter((x) => x.tipo === t), numerosas = delTipo('numerosa')
  if (aCargo.some((x) => x.tipo !== 'numerosa' && x.tipo !== 'monoparental') || numerosas.length > 1) noCabe.push('Personas con discapacidad a cargo')
  else if (numerosas.length && !n?.titulo.trim()) faltan.push('El número del título de familia numerosa')
  if ((deHijos.length || aCargo.length) && !e.todoElAnio) noCabe.push('Maternidad, familia numerosa o personas a cargo sin cotizar todo el año')
  // La maternidad es de la madre: en una individual del padre, o en una conjunta con la madre de cónyuge, hay que mirarla a mano.
  if (deHijos.length && d.sexo === 'H' && d.estadoCivil === 'casado') noCabe.push('Maternidad en la declaración del padre')
  if (delTipo('monoparental').length) {
    if (delTipo('monoparental')[0].meses < 12) noCabe.push('Familia de un solo progenitor sin ser todo el año')
    poner(tomas[0] as Grupo, 'CalculoImpuesto/CuotaDiferencial/DeducMonoparental/VMONO', '1')
  }
  if (numerosas.length && n && !faltan.length) {
    poner(eco, `Resultados/CalculoImpuestoRes/DeducFamiliaNumerosaRes/${n.especial ? 'CATFN2' : 'CATFN1'}`, '1')
    poner(eco, 'Resultados/CalculoImpuestoRes/DeducFamiliaNumerosaRes/NUMTITFN', String(n.ascendientes))
    if (n.hijosDeMas) poner(eco, 'Resultados/CalculoImpuestoRes/DeducFamiliaNumerosaRes/MINIMO', '1')
    poner(tomas[0] as Grupo, 'CalculoImpuesto/CuotaDiferencial/DeducFamiliaNumerosa/FamiliaNumerosa', [{
      VNIFN: n.titulo.replace(/[^A-Z0-9/]/gi, '').toUpperCase().slice(0, 30), [n.especial ? 'ESP' : 'GRL']: '1', ...(n.desde ? { VFECHA1FN: fecha(n.desde) } : { VFECHA1FNAA: '1' }), ...(n.hasta ? { VFECHA2FN: fecha(n.hasta) } : {}), VVNUMFN: String(n.ascendientes),
      ...(n.hijosDeMas ? { Excesos: Object.fromEntries(MESES.map((m) => [`EXCESO${m}`, String(n.hijosDeMas)])) } : {}),
    }])
  }
  if (e.todoElAnio && (deHijos.length || aCargo.length)) poner(tomas[0] as Grupo, 'CalculoImpuesto/CotizacionesTIT', { [e.todoElAnio === 'cotizando' ? 'MAY100TIT' : 'ANUALPTIT']: '1' })
  if (c && numerosas.length && n && n.ascendientes > 1) poner(tomas[0] as Grupo, 'CalculoImpuesto/CotizacionesConyuge', { MAY100Conyuge: '1' })
  const maternidadDe = (k: number): Grupo => {
    const m = e.maternidad?.[k]
    if (!m) return {}
    return {
      DeduccionMaternidad: { DeduccionDeclarante: m.alAlta ? { MESMOMATERD: String(m.alAlta.mes), ANOMOMATERD: String(m.alAlta.anio) } : { NACMOMATERD: '1' }, ...Object.fromEntries(m.meses.map((x) => [`MESPE${x}`, '1'])) },
      ...(m.guarderia ? { DeduccionGuarderia: { GASTOSMATER: euros(m.guarderia.gastos), ...Object.fromEntries(m.guarderia.meses.map((x) => [`MESG${x}`, '1'])) } } : {}),
    }
  }

  // ── Ingreso o devolución ──
  const importe = r['0670'] ?? 0, iban = e.iban?.replace(/\s/g, '').toUpperCase() ?? ''
  if (importe && !/^ES\d{22}$/.test(iban)) faltan.push(importe > 0 ? 'La cuenta para domiciliar el pago' : 'La cuenta para la devolución')

  if (faltan.length || noCabe.length) return { xml: null, faltan, noCabe: [...new Set(noCabe)] }

  const conDatos = (o: Record<string, string | undefined>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Record<string, string>
  const arbol: Grupo = {
    '@modelo': '100', '@ejercicio': String(e.ejercicio), '@periodo': '0A', '@versionxsd': '1.02',
    Aux: { Idioma: 'E', VERSION: '1.02' },
    DatosIdentificativos: {
      Declarante: conDatos({ DPNIF_D: d.nif, DP_APENOM_D: nombreOficial(d.nombre), ECIVIL: ESTADOS[d.estadoCivil!], DPFNAC_D: fecha(d.nacimiento), SEXO_D: d.sexo!, DPGMIN_D: grado(d.discapacidad, d.ayuda) }),
      ...(c ? { Conyuge: conDatos({ DPNIF_C: c.nif, DP_APENOM_C: nombreOficial(c.nombre), DPFNAC_C: fecha(c.nacimiento), SEXO_C: c.sexo!, DPGMIN_C: grado(c.discapacidad, c.ayuda) }) } : {}),
      ...(e.hijos.length ? { Hijos: { Hijo: e.hijos.map((h, k) => ({ ...maternidadDe(k), ...conDatos({ NIFDLG: h.nif || undefined, APENOMDLG: nombreOficial(h.nombre), FNACDLG: fecha(h.nacimiento), VINCUDLG: h.deLosDos === false ? 'B' : d.estadoCivil === 'casado' ? 'A' : 'D', MINUSDLG: grado(h.discapacidad, h.ayuda) }), ...(conOtro(h) ? { DatosOtroProgenitor: { NOMAPEOPDLG: nombreOficial(h.otro!.nombre), NIFOPDLG: h.otro!.nif, SEXOOPDLG: h.otro!.sexo! } } : {}) })) } } : {}),
      ...(mayores.length ? { Ascendientes: { Ascendiente: mayores.map((m) => conDatos({ DNIASDLG: m.nif, APENOMDLG_ASC: nombreOficial(m.nombre), ANOASDLG: fecha(m.nacimiento), VINASDLG: 'D', PCTMINASDLG: grado(m.discapacidad, m.ayuda), CONVASDLG: m.convive && m.convive > 1 ? String(m.convive) : undefined })) } } : {}),
    },
    DatosEconomicos: { '@codigoCADeclaracion': codigo, '@TIPOTRIBUTACION': conjunta ? '2' : '1', TomaDatosAmpliada: tomas, ...eco },
    DatosIngresoDevolucion: {
      TIPODECLARACION: importe > 0 ? 'U' : importe < 0 ? 'D' : 'N',
      ...(importe > 0 ? { AINGRESAR: { PAGONOFRACC: { ING_IMPORTE: euros(importe), ING_CUENTACORRIENTE: iban } } }
        : importe < 0 ? { ADEVOLVER: { DEV_IMPORTE: euros(-importe), DEV_CUENTACORRIENTE: iban } } : {}),
    },
  }
  return { xml: aXml(esquema as Esquema, 'Declaracion', arbol), faltan: [], noCabe: [] }
}

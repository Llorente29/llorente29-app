// src/modules/conta/renta/presentar/declaracion.ts
//
// REN19 (25/12) · De lo calculado al fichero oficial del modelo 100 (formato de 2025). Sale de lo mismo con lo que se ha calculado: los datos de
// entrada del motor van a la «toma de datos» y sus casillas, a los resultados. Hacienda vuelve a calcularlo todo y rechaza el que no cuadre, así que
// un hueco aquí no se cuela: por eso, lo que todavía no se sabe escribir se dice en `noCabe` y no hay fichero. Sin red ni pantalla.
import type { Casillas, Datos } from '@/modules/conta/renta/motor/calcular'
import { aXml, poner, type Esquema, type Nodo } from './xml'
import esquema from './esquema2025.json'
import casillas from './casillas2025.json'

export const EJERCICIO_DEL_FORMATO = 2025
export type EstadoCivil = 'soltero' | 'casado' | 'viudo' | 'separado'
export interface Titular { nif: string; /** «APELLIDO APELLIDO NOMBRE», como en Hacienda. */ nombre: string; nacimiento: string; sexo: 'H' | 'M' | null; discapacidad?: number | null; ayuda?: boolean }
export interface Familiar { nif?: string; nombre: string; nacimiento: string; discapacidad?: number | null; ayuda?: boolean; /** De un hijo: de los dos cónyuges, o solo del declarante. */ deLosDos?: boolean; /** De un hijo que también vive con su otro progenitor sin estar casados: quién es. */ otro?: { nombre: string; nif: string; sexo: 'H' | 'M' | null }; /** De un mayor: entre cuántos se reparte. */ convive?: number }
export interface CasaDeclarada { referencia: string; direccion: string; propiedad: number; /** El valor catastral entero, no solo su parte. */ catastral: number; /** Días en que ha sido su vivienda habitual. */ habitual?: number }
/** Lo de cada uno: lo que recibió el motor y lo que devolvió con su declaración individual. */
export interface Rentas {
  entrada: Casillas; datos: Datos; resultado: Casillas
  /** De cada actividad en directa, por orden: su epígrafe del IAE, con la sección delante («1 653.2»). */
  epigrafes: (string | null)[]
  viviendaHabitual?: CasaDeclarada | null
  /** Las casas a su disposición, por el orden de `datos.inmueblesImputados`. */
  casas?: CasaDeclarada[]
  /** De cada venta, por el orden de `datos.transmisiones`: la empresa de las acciones, o el NIF del fondo. */
  ventas?: { nombre?: string; nif?: string }[]
}
export interface EntradaDeclaracion extends Rentas {
  ejercicio: number
  comunidad: string
  declarante: Titular & { estadoCivil: EstadoCivil | null }
  /** Casado: quién es, aunque cada uno presente la suya. Sus rentas, solo en la conjunta. */
  conyuge?: (Titular & { rentas?: Rentas }) | null
  hijos: Familiar[]
  mayores?: Familiar[]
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
  ['inmueblesAlquilados', 'Alquileres'], ['viviendaHabitual', 'Vivienda comprada antes de 2013'],
  ['maternidad', 'Maternidad y guardería'], ['aCargo', 'Familia numerosa o personas con discapacidad a cargo'], ['otrasGanancias', 'Ayudas y premios'], ['arrastres', 'Pérdidas de años anteriores'], ['modulos', 'Módulos'],
  ['agrarias', 'Campo en módulos'], ['deduccionesEstatales', 'Deducciones estatales'], ['ceutaMelilla', 'Rentas de Ceuta y Melilla'], ['deduccionesMadrid', 'Deducciones de la Comunidad de Madrid'],
  ['deduccionesComunidad', 'Deducciones de su comunidad'], ['irregulares', 'Rendimientos irregulares del trabajo'], ['conjunta', 'Declaración conjunta'],
]
/** Casillas de entrada que se saben escribir; con otra, no hay fichero. */
const ENTRADAS = new Set(['0003', '0013', '0014', '0015', '0016', '0027', '0029', '0031', '0037', '0596', '0597', '0599', '0604', ...Object.keys(INGRESOS), ...Object.keys(GASTOS), '0219'])
const NOMBRE_ENTRADA: Record<string, string> = { '0004': 'Sueldo en especie', '0008': 'Plan de pensiones de la empresa', '0011': 'Reducciones del certificado de trabajo', '0020': 'Mudanza por trabajo', '0021': 'Trabajo con discapacidad', '0155': 'Casas tomadas del año anterior', '0156': 'Alquileres', '0598': 'Retenciones de alquileres', '0600': 'Comunidad de bienes', '1605': 'Comunidad de bienes', '0603': 'Retenciones de ventas y premios', '0612': 'Maternidad cobrada por adelantado', '0723': 'Donativos' }

/** Los totales que van a la toma de datos o a los resultados, cada casilla en su sitio. */
const SITIOS = casillas as Record<string, string[]>, EN_LA_TOMA = 'TomaDatosAmpliada/'
/** Las que piden su sitio aunque valgan cero. */
const SIEMPRE = new Set(['0505', '0610', '0670'])
const planDe = (d: Datos) => (d.previsionSocial && !Array.isArray(d.previsionSocial) ? d.previsionSocial : null)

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
  const hayActividad = Object.keys(de).some((c) => (c in INGRESOS || c in GASTOS) && de[c])
  if (hayActividad) {
    if (e.datos.actividades?.length) noCabe.push('Más de una actividad')
    const iae = e.epigrafes[0] ?? '', clase = claseDeActividad(iae)
    if (!clase) falta('El epígrafe del IAE de su actividad')
    const ingresos: Record<string, string> = {}, a: Record<string, Nodo> = { TACT: clase ?? 'A03', E1MED: e.datos.modalidad === 'normal' ? 'N' : 'S', IAE: epigrafeOficial(iae) }
    for (const [c, n] of Object.entries(INGRESOS)) if (de[c]) { ingresos[`VE1II${n}`] = euros(de[c]); a[`E1II${n}`] = euros(de[c]) }
    if (de['0599']) ingresos.RETENED = euros(de['0599'])
    for (const [c, n] of Object.entries(GASTOS)) if (de[c]) a[`E1G${n}`] = euros(de[c])
    for (const [c, n] of Object.entries(TOTALES)) if (r[c]) a[n] = euros(r[c])
    if (r['0234']) a.DECE1RED3 = '1'
    a.IngresosIntegros = ingresos
    poner(toma, 'RegEstimaDirecta/ActividadEstDirecta', [a])
  }
  if (de['0604']) poner(toma, 'CalculoImpuesto/Retenciones/IMPRET9', euros(de['0604']))

  // ── Casas ──
  const casas: Nodo[] = []
  const usos = (cual: 'habitual' | 'disposicion', c: CasaDeclarada, dentro: Record<string, string>): Nodo => ({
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
  if (casas.length) poner(toma, 'Inmuebles/Inmueble', casas)

  // ── Ventas de acciones y fondos ──
  const acciones: Nodo[] = [], fondos: Nodo[] = []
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
    } else noCabe.push(t.tipo === 'inmueble' ? 'Venta de una casa, local o terreno' : 'Venta de criptomonedas u otra cosa')
  })
  if (acciones.length) poner(toma, 'GPAcciones/EntidadAccion', acciones)
  if (fondos.length) poner(toma, 'GPFondos/Fondo', fondos)

  // ── Planes de pensiones: los suyos. Los de la empresa piden el NIF de quien paga ──
  if (uno?.empresa || uno?.trabajadorEmpleo || Array.isArray(e.datos.previsionSocial)) noCabe.push('Plan de pensiones de la empresa')
  if (uno?.propias) poner(toma, 'RedBaseImponible/RedPrevisionSocial/RedRegimenGeneral/V01PP2ORGEA', euros(uno.propias))
  if (uno?.autonomo) poner(toma, 'RedBaseImponible/RedPrevisionSocial/RedRegimenGeneral/V01PP4RGEA', euros(uno.autonomo))
  return toma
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
  poner(eco, 'Resultados/IngresoDevolucionRes/RESINGDEV', euros(r['0670'] ?? 0))

  // ── Su familia ──
  const mayores = e.mayores ?? []
  if ((e.datos.ascendientes?.length ?? 0) && mayores.some((m) => !nifValido(m.nif ?? ''))) faltan.push('El NIF de los mayores a su cargo')
  const conOtro = (h: Familiar) => h.deLosDos !== false && d.estadoCivil !== 'casado'
  if (d.estadoCivil && e.hijos.some((h) => conOtro(h) && !(h.otro && nombreOficial(h.otro.nombre) && nifValido(h.otro.nif) && h.otro.sexo))) faltan.push('El nombre, el NIF y el sexo del otro progenitor de sus hijos')
  if (e.hijos.some((h) => !nombreOficial(h.nombre))) faltan.push('El nombre de algún hijo')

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
      ...(e.hijos.length ? { Hijos: { Hijo: e.hijos.map((h) => ({ ...conDatos({ NIFDLG: h.nif || undefined, APENOMDLG: nombreOficial(h.nombre), FNACDLG: fecha(h.nacimiento), VINCUDLG: h.deLosDos === false ? 'B' : d.estadoCivil === 'casado' ? 'A' : 'D', MINUSDLG: grado(h.discapacidad, h.ayuda) }), ...(conOtro(h) ? { DatosOtroProgenitor: { NOMAPEOPDLG: nombreOficial(h.otro!.nombre), NIFOPDLG: h.otro!.nif, SEXOOPDLG: h.otro!.sexo! } } : {}) })) } } : {}),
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

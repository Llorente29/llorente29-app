// ALT1 · La propuesta de alta de un autónomo en Sumied con solo su código de ERP10. PURO: sin base ni red.
// Recibe lo que dijo ERP10 (/api/parametros, /api/actividades y un resumen de sus facturas) y devuelve lo que se escribiría
// (ficha, perfil, actividades, modelos), los frenos que lo impiden y los avisos. No escribe nada: la escritura es ALT2.
// Especificación: ALT_especificacion.md (§2 decisiones, §3 frenos). Nada de nombres ni NIF en registros.

import { cifDeParametros, nifLimpio, nombreDeParametros } from './erp10Cliente.ts'
import { epigrafeCifras, epigrafeTalCual } from './erp10Libros.ts'
import { epigrafeEnLaOrden, porqueSinTabla, tablaDe } from './estimacion/modulosTablas.ts'
import { tablaIvaDe } from './estimacion/modulosIva.ts'

type Fila = Record<string, unknown>

export const LIMITE_SIMPLIFICADA = 600_000

/** «modulos» (estimación objetiva) la dice ERP10 (TipoContabilidad 2); entre simplificada y normal elige la persona. */
export type Modalidad = 'simplificada' | 'normal' | 'modulos'
export type ActividadKind = 'business' | 'professional'

export interface ResumenEjercicio {
  /** Ejercicio abierto (el de las emitidas contadas). */
  ejercicio: number
  /** Emitidas del ejercicio por número de actividad de ERP10. */
  emitidasPorActividad: Record<number, number>
  /** Importe de las emitidas del ejercicio anterior (cifra de negocios). */
  emitidasAnteriorImporte: number
  /** Emitidas del ejercicio con alguna cuota de IVA (si 0, el territorio se pide en la vista previa). */
  emitidasConIva: number
  /** Emitidas del ejercicio anterior con alguna cuota de IVA (20/12: si el año abierto no trae, el anterior también dice península). */
  emitidasAnteriorConIva?: number
  /** Recibidas del ejercicio con retención. */
  recibidasConRetencion: number
  /** Recibidas del ejercicio (todas). Con las emitidas, son los documentos cuyo PDF se baja de ERP10 (§2.6). */
  recibidasTotal?: number
}

export interface FilaDespachoE7b { nif: string | null; poblacion: string | null; provincia: string | null }

export interface CodigoPostal { fuente: string; cp: string }

export interface EntradaAlta {
  codigo: string
  parametros: unknown
  actividades: readonly Fila[]
  resumen: ResumenEjercicio
  /** La fila de la lista del despacho (E7b) para ese código, si la lista está conectada. */
  filaE7b?: FilaDespachoE7b | null
  /** Los códigos de iae_heading (p. ej. «1_8495»). */
  catalogoIae: ReadonlySet<string>
  /** Frenos 1 y 2, calculados con la base (ALT2/ALT3 los pasan; aquí solo se dicen). */
  codigoYaEnDespacho?: { nombre: string } | null
  nifEnCuenta?: { nombre: string } | null
  /** 22/12 · Los códigos postales que Sumied ya tiene de él y su fuente, para cuando ni la provincia ni las emitidas aclaran el territorio. */
  codigosPostales?: readonly CodigoPostal[]
}

export interface ActividadPropuesta {
  erp10_number: number
  erp10_epigrafe: string
  description: string
  iae_code: string
  kind: ActividadKind
  started_on: string | null
  ended_on: string | null
  income_group: string | null
  expense_group: string | null
  vat_regime: 'recargo_equivalencia' | null
  is_main: boolean
}

export interface Propuesta {
  ok: boolean
  /** Frases en palabras de oficina; si hay alguno, no se escribe. */
  frenos: string[]
  avisos: string[]
  ficha: null | { legal_name: string; trade_name: string | null; tax_id: string; tax_id_type: 'nif_es'; entity_kind: 'self_employed'; fiscal_country: 'ES'; is_active: true; setup_step: 'hecho'; poblacion: string | null; provincia: string | null; falta_direccion: boolean }
  perfil: null | { tax_regime_propuesto: Modalidad; puede_elegir_simplificada: boolean; chart_kind: 'pymes'; account_digits: 8; vat_period: 'quarterly'; sii: false; tax_territory: 'peninsula_baleares' | null; territorio_a_elegir: boolean;
    /** En módulos, su I.V.A.: el simplificado va con ellos; si todo lo que tiene vivo va en recargo de equivalencia, ese. En directa, nulo (como siempre). */
    vat_scheme_code: 'simplificado' | 'recargo_equivalencia' | null }
  actividades: ActividadPropuesta[]
  modelos: string[]
  /** §2.6 · Documentos del ejercicio que entrarían con su PDF de ERP10 (para decir «PDF N de M» en la comprobación). */
  documentos: { emitidas: number; recibidas: number } | null
  salida: null | { codigo_erp10: string; encendida: true; libro_sola: false; largo_subcuenta: 8 }
}

const txt = (x: unknown) => (x == null ? '' : String(x).trim())
const ent = (x: unknown): number | null => {
  const n = typeof x === 'number' ? x : Number(txt(x).replace(',', '.'))
  return Number.isFinite(n) ? Math.trunc(n) : null
}

/** ERP10 da las fechas como aaaammdd (número) o como ISO; 0 o vacío = sin fecha. */
export function fechaIso(x: unknown): string | null {
  const t = txt(x)
  if (!t || t === '0') return null
  const m = /^(\d{4})-?(\d{2})-?(\d{2})/.exec(t)
  if (!m) return null
  const [, a, mm, d] = m
  if (Number(a) < 1900 || Number(mm) < 1 || Number(mm) > 12 || Number(d) < 1 || Number(d) > 31) return null
  return `${a}-${mm}-${d}`
}

const grupo = (x: unknown): string | null => {
  const n = ent(x)
  return n && n > 0 ? String(n).padStart(2, '0') : null
}

/** TipoActividad: 1 empresarial, 2 profesional, 3 artistas (sección 3, se lleva como profesional). */
export function kindDe(tipo: number): ActividadKind | null {
  if (tipo === 1) return 'business'
  if (tipo === 2 || tipo === 3) return 'professional'
  return null
}

/**
 * §2.2 · El código del catálogo: «<TipoActividad>_<cifras>»; si no está, el único con esas cifras; si no, null + porqué.
 * 29/12 · Un epígrafe que no existe pero sí su grupo de tres cifras (en ERP10 hay «999.1» y «511.2»): el grupo, con `aviso` para que se revise.
 */
export function iaeDe(tipo: number, epigrafe: string, catalogo: ReadonlySet<string>): { code: string | null; porque: string | null; aviso?: string } {
  const cifras = epigrafeCifras(epigrafe)
  if (!cifras) return { code: null, porque: 'no trae epígrafe' }
  const directo = `${tipo}_${cifras}`
  if (catalogo.has(directo)) return { code: directo, porque: null }
  const iguales = [...catalogo].filter((c) => c.replace(/^[123]_/, '') === cifras)
  if (iguales.length === 1) return { code: iguales[0], porque: null }
  // Solo con el punto («999.1»): sin él, «2131» puede ser la sección 2 y el 131, y el grupo saldría equivocado.
  if (iguales.length === 0 && /^\d{3}[.,]\d+$/.test(epigrafe.trim())) {
    const grupo = iaeDe(tipo, cifras.slice(0, 3), catalogo)
    if (grupo.code) return { ...grupo, aviso: `el epígrafe ${epigrafe} de ERP10 no existe en el I.A.E.: entra con el ${cifras.slice(0, 3)}, su grupo. Revísalo en la ficha` }
  }
  if (iguales.length === 0) return { code: null, porque: `el epígrafe ${epigrafe} no está en el catálogo del I.A.E.` }
  return { code: null, porque: `el epígrafe ${epigrafe} está en varias secciones (${iguales.sort().join(', ')}) y ERP10 dice la ${tipo}` }
}

/** Quita tildes, puntos y espacios de más: «S.C. Tenerife» → «SC TENERIFE», «A Coruña» → «A CORUNA». */
const normProvincia = (x: string | null | undefined): string =>
  String(x ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z /]/g, '').replace(/\s+/g, ' ').trim()
/** «Araba/Álava» → ['ARABA', 'ALAVA']: cada nombre por separado. */
const partesProvincia = (p: string): string[] => p.split('/').map((x) => x.trim()).filter(Boolean)

/** Provincias de la península y Baleares de régimen común (sin las forales, que no son de la AEAT). Con sus otros nombres. */
const PROVINCIAS_COMUN = new Set([
  'ALBACETE', 'ALICANTE', 'ALACANT', 'ALMERIA', 'ASTURIAS', 'AVILA', 'BADAJOZ', 'BARCELONA', 'BURGOS', 'CACERES', 'CADIZ', 'CANTABRIA',
  'CASTELLON', 'CASTELLO', 'CIUDAD REAL', 'CORDOBA', 'A CORUNA', 'LA CORUNA', 'CORUNA', 'CUENCA', 'GIRONA', 'GERONA', 'GRANADA', 'GUADALAJARA',
  'HUELVA', 'HUESCA', 'BALEARES', 'ILLES BALEARS', 'ISLAS BALEARES', 'JAEN', 'LEON', 'LLEIDA', 'LERIDA', 'LUGO', 'MADRID', 'MALAGA', 'MURCIA',
  'OURENSE', 'ORENSE', 'PALENCIA', 'PONTEVEDRA', 'LA RIOJA', 'RIOJA', 'SALAMANCA', 'SEGOVIA', 'SEVILLA', 'SORIA', 'TARRAGONA', 'TERUEL',
  'TOLEDO', 'VALENCIA', 'VALLADOLID', 'ZAMORA', 'ZARAGOZA',
])
const PROVINCIAS_FORALES = new Set(['ALAVA', 'ARABA', 'GUIPUZCOA', 'GIPUZKOA', 'VIZCAYA', 'BIZKAIA', 'NAVARRA', 'NAFARROA'])
/** Canarias, Ceuta y Melilla: basta con que el nombre lleve una de estas palabras («Sta. Cruz de Tenerife», «Palmas de Gran Canaria»). */
const SIN_IVA = /\b(TENERIFE|PALMAS|CANARIA|CANARIAS|CEUTA|MELILLA)\b/

/** ¿La provincia de la lista del despacho obliga a elegir a mano? (foral, Canarias, Ceuta o Melilla). */
const provinciaAMano = (provincia: string | null | undefined): boolean => {
  const p = normProvincia(provincia)
  return partesProvincia(p).some((x) => PROVINCIAS_FORALES.has(x)) || SIN_IVA.test(p)
}

/**
 * 20/12 · El territorio que se propone. Península y Baleares si hay prueba: emitidas con IVA del año abierto o del anterior, o la provincia
 * de la lista del despacho es de régimen común. Canarias, Ceuta, Melilla y las forales (o una provincia que no se reconoce y sin IVA en
 * las emitidas) no se proponen: se eligen a mano, con su porqué. Una provincia foral o sin IVA manda sobre las emitidas.
 */
export function territorioDeLaPropuesta(r: Pick<ResumenEjercicio, 'emitidasConIva' | 'emitidasAnteriorConIva'>, provincia: string | null | undefined): { territorio: 'peninsula_baleares' | null; aviso: string | null } {
  const p = normProvincia(provincia)
  const partes = partesProvincia(p)
  if (partes.some((x) => PROVINCIAS_FORALES.has(x))) return { territorio: null, aviso: `La provincia de la lista del despacho (${provincia}) es foral: el territorio se elige a mano.` }
  if (SIN_IVA.test(p)) return { territorio: null, aviso: `La provincia de la lista del despacho (${provincia}) no lleva IVA (IGIC o IPSI): el territorio se elige a mano.` }
  if (r.emitidasConIva > 0 || (r.emitidasAnteriorConIva ?? 0) > 0 || (partes.length > 0 && partes.every((x) => PROVINCIAS_COMUN.has(x)))) return { territorio: 'peninsula_baleares', aviso: null }
  return { territorio: null, aviso: 'Ni las emitidas de este año ni las del anterior llevan IVA, y la provincia de la lista del despacho no lo aclara: hay que elegir el territorio.' }
}

const PREFIJOS_A_MANO = new Set(['01', '20', '31', '48', '35', '38', '51', '52'])
/**
 * 22/12 (Julio) · El territorio por los códigos postales. Península y Baleares solo si TODOS son de una provincia de régimen común; si alguno
 * es foral, de Canarias, Ceuta o Melilla, o no hay ninguno, se elige a mano. El aviso dice de dónde sale.
 */
export function territorioPorCodigosPostales(cps: readonly CodigoPostal[]): { territorio: 'peninsula_baleares' | null; aviso: string | null } {
  const buenos = cps.filter((c) => /^(0[1-9]|[1-4]\d|5[0-2])\d{3}$/.test(c.cp))
  if (!buenos.length) return { territorio: null, aviso: null }
  const fuentes = [...new Set(buenos.map((c) => c.fuente))].join(', ')
  if (buenos.some((c) => PREFIJOS_A_MANO.has(c.cp.slice(0, 2)))) {
    const vistos = [...new Set(buenos.map((c) => c.cp))].join(', ')
    return { territorio: null, aviso: `Sus códigos postales (${vistos}; ${fuentes}) no son todos de península y Baleares de régimen común: el territorio se elige a mano.` }
  }
  return { territorio: 'peninsula_baleares', aviso: `Territorio: península y Baleares, por su código postal (${fuentes}).` }
}

/** Lo que queda por hacer tras dar de alta a un autónomo en módulos: ERP10 no da sus datos-base, y de algún epígrafe Sumied no tiene la tabla. */
export function avisosDeModulos(actividades: readonly ActividadPropuesta[], ejercicio: number): string[] {
  const vivas = actividades.filter((a) => !a.ended_on)
  const delAnio = actividades.filter((a) => !a.ended_on || Number(a.ended_on.slice(0, 4)) >= ejercicio)
  const enRecargo = delAnio.filter((a) => a.vat_regime === 'recargo_equivalencia').length
  const avisos = [`Está en módulos. ERP10 no da sus datos-base (personal, vehículos, metros…): hay que ponerlos en «Modelo 131». Hasta entonces, ${enRecargo === delAnio.length && enRecargo > 0 ? 'el 131 no da' : 'ni el 131 ni el 303 dan'} resultado.`]
  if (enRecargo > 0 && enRecargo < delAnio.length) avisos.push(`En ${ejercicio} tiene actividades en recargo de equivalencia y otras que no: Sumied todavía no calcula el 303 con las dos cosas. Los libros sí entran.`)
  for (const a of vivas) {
    if (epigrafeEnLaOrden(ejercicio, a.erp10_epigrafe) === false) { avisos.push(`Actividad ${a.erp10_number}: ${porqueSinTabla(ejercicio, a.erp10_epigrafe)}.`); continue }
    const faltan = [...(tablaDe(ejercicio, a.erp10_epigrafe) ? [] : ['131']), ...(a.vat_regime === 'recargo_equivalencia' || tablaIvaDe(ejercicio, a.erp10_epigrafe) ? [] : ['303'])]
    if (faltan.length) avisos.push(`Actividad ${a.erp10_number} (epígrafe ${a.erp10_epigrafe}): Sumied aún no tiene su tabla de módulos de ${ejercicio} para el ${faltan.join(' ni el ')}, y no lo calcula.`)
  }
  return avisos
}

export function proponerAlta(e: EntradaAlta): Propuesta {
  const frenos: string[] = []
  const avisos: string[] = []
  const vacia = (): Propuesta => ({ ok: false, frenos, avisos, ficha: null, perfil: null, actividades: [], modelos: [], documentos: null, salida: null })
  const codigo = txt(e.codigo)

  // Freno 1 y 2 (los pasa quien llama con lo que vio en la base)
  if (e.codigoYaEnDespacho) frenos.push(`Ya está: ${codigo} es ${e.codigoYaEnDespacho.nombre}.`)
  if (e.nifEnCuenta) frenos.push(`El NIF ya está en una empresa de la cuenta (${e.nifEnCuenta.nombre}). ¿Es esta? Atarla al código ${codigo}.`)

  // Freno 3: régimen
  const p = (e.parametros ?? {}) as Fila
  const tipoCont = ent(p.TipoContabilidad)
  const enModulos = tipoCont === 2
  /** 28/12 · Tipo 3 = directa normal (la lista del despacho la llama «directa», tipoOpcionFiscal 4, uno más que aquí, como los demás). */
  const enNormal = tipoCont === 3
  if (tipoCont !== 1 && !enModulos && !enNormal) frenos.push(`ERP10 trae un tipo de contabilidad que Sumied no conoce (${tipoCont ?? 'vacío'}).`)

  // Freno 5: CIF y nombre
  const cif = cifDeParametros(e.parametros)
  const nombre = nombreDeParametros(e.parametros)
  const fiscal = txt(p.NombreFiscal) || null
  if (!cif || !nifLimpio(cif)) frenos.push('ERP10 no da el CIF de la empresa.')
  if (!fiscal && !nombre) frenos.push('ERP10 no da el nombre de la empresa.')

  // Freno 6: la lista del despacho (si está) dice otro NIF
  if (e.filaE7b?.nif && cif && nifLimpio(e.filaE7b.nif) !== nifLimpio(cif)) frenos.push('El NIF de la lista del despacho para este código no es el que da ERP10.')

  // Actividades (§2.2)
  const actividades: ActividadPropuesta[] = []
  const lista = e.actividades
    .map((a) => ({ a, n: ent(a.Codigo) }))
    .filter((x): x is { a: Fila; n: number } => x.n != null && x.n >= 0)
    .sort((x, y) => x.n - y.n)
  if (!lista.length) frenos.push('ERP10 no trae ninguna actividad.')
  for (const { a, n } of lista) {
    const tipo = ent(a.TipoActividad) ?? 0
    const kind = kindDe(tipo)
    const epi = epigrafeTalCual(a.Epigrafe)
    if (!kind) { frenos.push(`La actividad ${n} trae un tipo de actividad que Sumied no conoce (${tipo}).`); continue }
    const iae = iaeDe(tipo, epi, e.catalogoIae)
    if (!iae.code) { frenos.push(`La actividad ${n}: ${iae.porque}.`); continue }
    if (iae.aviso) avisos.push(`La actividad ${n}: ${iae.aviso}.`)
    actividades.push({
      erp10_number: n,
      erp10_epigrafe: epi,
      description: txt(a.NombreFiscal) || `Epígrafe ${epi}`,
      iae_code: iae.code,
      kind,
      started_on: fechaIso(a.FechaInicio),
      ended_on: fechaIso(a.FechaFin),
      income_group: grupo(a.GrupoIngresos),
      expense_group: grupo(a.GrupoGastos),
      vat_regime: ent(a.RecargoEquivalencia) === 1 ? 'recargo_equivalencia' : null,
      is_main: false,
    })
  }
  // is_main: la viva con más emitidas; una sola viva, esa; sin vivas, la de baja más reciente
  const vivas = actividades.filter((a) => !a.ended_on)
  if (vivas.length) {
    const mas = [...vivas].sort((x, y) => (e.resumen.emitidasPorActividad[y.erp10_number] ?? 0) - (e.resumen.emitidasPorActividad[x.erp10_number] ?? 0) || x.erp10_number - y.erp10_number)[0]
    mas.is_main = true
  } else if (actividades.length) {
    const rec = [...actividades].sort((x, y) => String(y.ended_on).localeCompare(String(x.ended_on)) || x.erp10_number - y.erp10_number)[0]
    rec.is_main = true
    avisos.push('Todas las actividades están de baja en ERP10.')
  }

  if (frenos.length) return vacia()

  // Modalidad (§2.1): simplificada salvo > 600.000 € el año anterior; nunca se pone sola (lo confirma la persona). Módulos: la dice ERP10.
  const superaLimite = !enModulos && e.resumen.emitidasAnteriorImporte > LIMITE_SIMPLIFICADA
  const modalidad: Modalidad = enModulos ? 'modulos' : superaLimite || enNormal ? 'normal' : 'simplificada'
  if (superaLimite) avisos.push('Más de 600.000 € de cifra de negocios el año anterior: modalidad normal obligatoria.')

  // Resto de la ficha (§2.4)
  const poblacion = txt(e.filaE7b?.poblacion) || null
  const provincia = txt(e.filaE7b?.provincia) || null
  const ficha: Propuesta['ficha'] = {
    legal_name: fiscal ?? nombre!,
    trade_name: p.NombreComercial && txt(p.NombreComercial) && txt(p.NombreComercial) !== (fiscal ?? '') ? txt(p.NombreComercial) : null,
    tax_id: nifLimpio(cif!),
    tax_id_type: 'nif_es',
    entity_kind: 'self_employed',
    fiscal_country: 'ES',
    is_active: true,
    setup_step: 'hecho',
    poblacion,
    provincia,
    falta_direccion: true,
  }
  let terr: { territorio: 'peninsula_baleares' | null; aviso: string | null } = territorioDeLaPropuesta(e.resumen, provincia)
  // Una provincia foral, de Canarias, Ceuta o Melilla manda: el código postal solo decide cuando nadie más lo aclara.
  if (!terr.territorio && !provinciaAMano(provincia)) {
    const porCp = territorioPorCodigosPostales(e.codigosPostales ?? [])
    if (porCp.aviso) terr = porCp
  }
  const territorioAElegir = terr.territorio == null
  if (terr.aviso) avisos.push(terr.aviso)
  // Módulos: el 131 en vez del 130, y sin 390 (su resumen va en el 303 del 4T); todo en recargo de equivalencia, tampoco el 303.
  const cuentan = vivas.length ? vivas : actividades
  const todoRecargo = cuentan.every((a) => a.vat_regime === 'recargo_equivalencia')
  const deRenta = !enModulos ? ['303', '390', '130'] : todoRecargo ? ['131'] : ['303', '131']
  const modelos = [...deRenta, ...(e.resumen.recibidasConRetencion > 0 ? ['111', '190'] : [])]
  if (enModulos) avisos.push(...avisosDeModulos(actividades, e.resumen.ejercicio))
  if (enNormal) avisos.push('ERP10 la lleva en estimación directa normal: esa es su modalidad.')

  return {
    ok: true,
    frenos,
    avisos,
    ficha,
    perfil: {
      tax_regime_propuesto: modalidad,
      puede_elegir_simplificada: !enModulos && !enNormal && !superaLimite,
      chart_kind: 'pymes',
      account_digits: 8,
      vat_period: 'quarterly',
      sii: false,
      tax_territory: terr.territorio,
      territorio_a_elegir: territorioAElegir,
      vat_scheme_code: !enModulos ? null : todoRecargo ? 'recargo_equivalencia' : 'simplificado',
    },
    actividades,
    modelos,
    documentos: { emitidas: Object.values(e.resumen.emitidasPorActividad).reduce((t, n) => t + n, 0), recibidas: e.resumen.recibidasTotal ?? 0 },
    salida: { codigo_erp10: codigo, encendida: true, libro_sola: false, largo_subcuenta: 8 },
  }
}

/**
 * 21/12 (Julio) · Un cliente con TODAS sus actividades de baja en ERP10 se pasa igual (se conservan sus datos), pero entra como
 * empresa NO ACTIVA: la selección de empresa lo separa («Incluir no activas»). Sin actividades, no se sabe: activa.
 * 24/12 · Una baja con fecha de hoy o de después (la 711: el 31/12/2026) aún no ha llegado: ese día todavía trabaja, y entra activa.
 */
export const todasDeBaja = (actividades: readonly { ended_on: string | null }[] | null | undefined, hoy: string): boolean =>
  !!actividades && actividades.length > 0 && actividades.every((a) => !!a.ended_on && a.ended_on.slice(0, 10) < hoy)

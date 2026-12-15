// supabase/functions/_shared/erp10ImportarEmpresa.ts
//
// IMP3 (14/12) · LO QUE HACE «IMPORTACIÓN EMPRESA», FASE A FASE Y TROZO A TROZO. Antes vivía dentro de conta-importar-empresa;
// sale aquí para que la misma función se pueda pasar en local contra una base (regla 31: el fichero de verdad, sin producción) y
// para probar los trozos y el reanudar con una base de mentira. Lo que cambia respecto al IMP2:
//
//   · Cada llamada abre el .zip y lee SOLO lo que necesita su fase: el alta, los datos de la empresa (los años y los recuentos,
//     sin leer los libros); un trozo de libros, sus filas (FILAS_POR_TROZO, en el orden de la clave de ERP10) y los terceros; el
//     final, la clave y el total de cada documento. Medido con el fichero de la autónoma: la lectura de antes se llevaba unos 3 s
//     de CPU en cada llamada (la función tiene 2); ahora, ninguna fase pasa de unos 0,3 s.
//   · Los libros van en trozos («libros» con «trozo» = N), cada uno en su llamada; lo que contesta la base se suma en el estado
//     (erp10Trozos.ts) y las frases del final salen de esa suma.
//   · Si un trozo falla por algo que se arregla repitiendo (un corte, un tiempo agotado), la importación se PARA en ese trozo y lo
//     dice («parado», con lo que hay que mandar para seguir); la pantalla lo reanuda desde ahí. Si la función se cae sin poder
//     decir nada, la pantalla repite el trozo una vez y, si vuelve a caerse, dice en qué trozo paró.
//   · El registro de la importación guarda por dónde va (resultado.avance): si una importación se quedó a medias sin acabar (la
//     función se cayó y nadie la reanudó), al volver a importar el fichero pasados unos minutos se da por parada y se sigue en la
//     misma empresa; nada se duplica (las claves de ERP10, de los asientos, de las subcuentas y de los terceros).
//
// IMP4 (14/12) · LA EMPRESA YA ESTÁ EN EL DESPACHO (su N.I.F., o importada antes con ese código): el alta no escribe nada y la
// importación PREGUNTA («pregunta», con la empresa de Sumied); con la respuesta «sí» (la llamada del alta con «existente» = su
// id) trae los libros a esa empresa SIN darla de alta ni cambiar su ficha: ni régimen, ni ejercicios, ni bancos, ni subcuentas
// (en estimación; en contabilidad, los ejercicios y las subcuentas que falten, que los asientos necesitan). Volver a importar
// más adelante (otro fichero) trae solo lo nuevo: la clave de ERP10 no duplica nada.
//
// BIE1 (14/12) · AL FINAL (estimación), LAS CUATRO TABLAS QUE FALTABAN: los bienes de inversión (016), su amortización por año
// (017), el personal (018) y los meses de cada actividad (092), con conta_importar_empresa_erp10_bienes (lo que ya está no se
// pisa ni se duplica). La comprobación las cuenta en el fichero y en Sumied (filas y una cifra de control) y solo salen en
// verde si son iguales.
//
// FIX2 (14/12) · La 013 (los meses abiertos en la pantalla de personal de ERP10, cabecera de la 018) también entra
// (conta_importar_empresa_erp10_personal_meses) y se cuenta como las del BIE1. Las actividades guardan su epígrafe TAL COMO
// VIENE DE ERP10 («849.5», en epigrafe_erp10), además de la clave del catálogo para atarlas.

import {
  aImportar, cuantasFilas, datosDeAlta, ErrorExportacion, fraseResultado, leerExportacion, regimenDeAlta,
  type CabeceraSdm, type Consulta, type EmpresaLeida,
} from './erp10Exportacion.ts'
import { convertirAsiento, claveDiez } from './diezMapeo.ts'
import { enTandas, ordenarAsientos, paraLaBase } from './diezImportar.ts'
import {
  actividadesDelFichero, comprobar, COLUMNAS_DOCUMENTO, documentosDelFichero, epigrafeCifras, epigrafeTalCual, fraseComprobacion, librosDeFilas, modelos130DelFichero, pagosDelFichero,
  TABLA_LIBRO, tercerosDelFichero, type Comprobacion, type DocSumied, type Fuera, type Libro,
} from './erp10Libros.ts'
import { explicarTablas } from './erp10Inventario.ts'
import { bienesDelFichero, cifrasDelFichero, textoCifra, type TablaContada } from './erp10Bienes.ts'
import { fechaIso as fechaApi, grupoSumied } from './erp10EstimacionTraer.ts'
import { errorQueNoSeArreglaRepitiendo, FILAS_POR_TROZO, juntarAvisos, planDeTrozos, sumarTraido, textoParado, textosTraido, textoTrozo, traidoVacio, type Traido, type Trozo } from './erp10Trozos.ts'

/** Por llamada de la fase «asientos»: como mucho estos asientos o este tiempo; lo demás, la llamada siguiente. */
const ASIENTOS_POR_LLAMADA = 2000
const TOPE_MS = 100_000
/** Una importación que lleva este tiempo sin avanzar se da por parada (la función se cayó y nadie la reanudó). */
export const PARADA_TRAS_MS = 10 * 60 * 1000

export type Fase = 'alta' | 'asientos' | 'libros' | 'fin'

/** Lo que una fase deja a la siguiente (la pantalla lo devuelve tal cual; el servidor comprueba la empresa con su registro). */
export interface Estado {
  company_id: string; run_id: string; registro_id: string
  /** IMP4 · Los libros van a una empresa que ya estaba en el despacho (no la ha dado de alta esta importación). */
  existente?: boolean
  asientos: { traidos: number; yaEstaban: number; rechazados: { clave: string; motivo: string }[] }
  /**
   * IMP3 · Los libros, trozo a trozo: lo traído sumado, los avisos de la base (sin repetir) y lo que no se mandó con su porqué
   * (los que tienen clave; los que no, los vuelve a ver la comprobación). `error`: un fallo que no se arregla repitiendo.
   */
  libros: { textos: string[]; avisos: string[]; error: string | null; traido?: Traido; fuera?: Fuera[]; modelos?: string | null }
  terceros: { bancos: number; bancosSinIban: number; terceros: number }
  actividades: { nuevas: number; atadas: number; ya: number; avisos: string[] }
}
export interface LineaTabla { tabla: string; filas: number; que: string; estado: string; porque: string | null; rojo: boolean; enSumied?: number | null }
export interface ComprobacionEmpresa {
  cuadra: boolean
  frase: string
  libros: Comprobacion | null
  asientos: { fichero: number; sumied: number; faltan: { clave: string; porque: string }[] } | null
  tablas: LineaTabla[]
  pagosSinAplicar: Record<string, number>
}
export type Resultado = { fichero: string; ok: boolean; texto: string; codigo?: number; empresa?: string; nif?: string; tipo?: string; company_id?: string; comprobacion?: ComprobacionEmpresa; /** IMP4 · En una empresa que ya estaba. */ existente?: boolean }
/** Lo que hay que mandar para seguir (la siguiente llamada, o la misma otra vez si se paró). */
export interface Pide { fase: Fase; desde?: number; trozo?: number; estado: Estado }
/** IMP4 · La empresa de Sumied que ya está en el despacho: por su N.I.F. o porque se importó antes con ese código. */
export interface YaEnElDespacho { company_id: string; nombre: string | null; nif: string | null; por: 'nif' | 'codigo'; importada_el: string | null }
export type Paso =
  | { fichero: string; fase: 'leyendo' }
  | { fichero: string; fase: 'dando_de_alta'; empresa: string; nif?: string; tipo: string; asientos: number }
  | { fichero: string; fase: 'asientos'; hechos: number; total: number }
  | { fichero: string; fase: 'terceros' }
  | { fichero: string; fase: 'libros'; texto: string }
  /** IMP3 · El trozo de libros que empieza: cuál de cuántos, y su texto («Facturas emitidas de 2019 · trozo 5 de 43»). */
  | { fichero: string; fase: 'trozo'; trozo: number; trozos: number; texto: string }
  | { fichero: string; fase: 'comprobando' }
  | { fichero: string; fase: 'siguiente'; siguiente: Fase; desde?: number; trozo?: number; estado: Estado }
  /** IMP3 · Se ha parado en un trozo: qué decir y qué mandar para seguir desde ahí. */
  | { fichero: string; fase: 'parado'; texto: string; reanudar: Pide }
  /** IMP4 · La empresa ya está en el despacho: no se ha escrito nada; la pantalla pregunta si se traen los libros a ella. */
  | { fichero: string; fase: 'pregunta'; empresa: string; nif?: string; tipo: string; existe: YaEnElDespacho }
  | { fichero: string; fase: 'fin'; resultado: Resultado }

/** Lo que la importación pide a la base (en la función, supabase-js; en local, una conexión directa; en las pruebas, de mentira). */
export interface Base {
  /** Una función de la base con la clave de servicio. Un error, con su mensaje. */
  servicio(fn: string, args: Record<string, unknown>): Promise<unknown>
  /** Una función de la base con la sesión de quien importa (la base mira que pueda escribir en la empresa). */
  usuario(fn: string, args: Record<string, unknown>): Promise<unknown>
  /** ¿Ese registro de importación es de esta cuenta y de esa empresa? */
  registroEs(registroId: string, companyId: string): Promise<boolean>
  /** El tipo de régimen de una empresa recién dada de alta, si no lo tiene. */
  ponerRegimen(companyId: string, regimen: string): Promise<void>
  /**
   * Lo traído de ERP10 que hay en la empresa, documento a documento (conta_importar_empresa_erp10_comprobar), ENTERO. IMP3: con
   * la clave de servicio y por páginas: con la sesión de quien importa, las reglas de acceso fila a fila se llevaban 9,5 s con
   * 42.000 documentos (el tope es 8), y la API da como mucho 1.000 filas por llamada. La empresa ya está comprobada (registroEs).
   */
  documentosEnSumied(companyId: string): Promise<DocSumied[]>
  /** Las claves («año/serie/número») de los asientos traídos de ERP10 que ya hay en la empresa. */
  clavesAsientos(companyId: string): Promise<Set<string>>
  /** Deja escrito en el registro por dónde va (resultado.avance). Si no puede, no para nada. */
  avance(registroId: string, avance: Record<string, unknown>): Promise<void>
  /** El registro de este código que está «importando», si lo hay: cuándo avanzó por última vez. */
  aMedias(codigo: number): Promise<{ registro_id: string; ultimo: string } | null>
}

export interface Contexto {
  cuenta: string
  usuarioId: string
  quien: string | null
  /** Abre el .zip (en la función y en local, abrirZip de erp10AbrirZip.ts; en las pruebas, tablas hechas a mano). */
  abrir: (bytes: Uint8Array) => Promise<Abierto>
  /** Filas por trozo (las pruebas lo bajan). */
  filasPorTrozo?: number
  /** La hora (las pruebas la fijan). */
  ahora?: () => number
}

// ── El .zip abierto (erp10AbrirZip.ts: fflate y sql.js; las pruebas dan uno de mentira) ──────────────────────────────────

/** La consulta sobre el .SDB: tablas, filas (solo las columnas pedidas), recuentos y un trozo de filas en el orden de la clave. */
export interface ConsultaSdb extends Consulta {
  columnas(t: string): string[]
  cuantas(t: string): number
  trozo(t: string, desde: number, filas: number): Record<string, unknown>[]
}
/** El .zip abierto: su cabecera, la consulta sobre el .SDB y cómo cerrarlo. */
export interface Abierto { cab: CabeceraSdm; c: ConsultaSdb; pre: string; t: (n: string, columnas?: readonly string[]) => Record<string, unknown>[]; cerrar: () => void }

/** Las actividades que van a la base: las de la 002 (estimación) o la 049 (contabilidad, mismas columnas). */
function actividadesParaLaBase(a: Abierto) {
  if (a.cab.aplicacion === 'estimacion') return actividadesDelFichero(a.t)
  return a.t('049').map((x) => ({
    numero: Math.trunc(Number(x.COD) || 0), seccion: ['1', '2', '3'].includes(String(x.TIP ?? '').trim()) ? String(x.TIP).trim() : null,
    epigrafe: epigrafeCifras(x.EPI), epigrafe_erp10: epigrafeTalCual(x.EPI), nombre: String(x.NOM ?? '').trim(), inicio: fechaApi(x.FECINI), fin: fechaApi(x.FECFIN),
    grupo_ingresos: grupoSumied(x.GRUING), grupo_gastos: grupoSumied(x.GRUGAS),
  })).filter((x) => x.numero > 0)
}

/** Los trozos de libros de este fichero (estimación); en contabilidad, ninguno. */
function trozosDe(a: Abierto, porTrozo: number): Trozo[] {
  if (a.cab.aplicacion !== 'estimacion') return []
  const cuantas: Partial<Record<Libro, number>> = {}
  for (const l of Object.keys(TABLA_LIBRO) as Libro[]) cuantas[l] = cuantasFilas(a.c, `${a.pre}${TABLA_LIBRO[l]}`)
  return planDeTrozos(cuantas, porTrozo)
}

const tipoDe = (cab: CabeceraSdm) => (cab.aplicacion === 'estimacion' ? 'Estimación' : 'Contabilidad')
const mensaje = (x: unknown) => (x instanceof Error ? x.message : String(x))

// ── La importación de un fichero ──────────────────────────────────────────────────────────────────────────────────────

export interface Llamada { fase: Fase | null; desde: number; trozo: number; estado: Estado | null; /** IMP4 · La respuesta «sí»: el id de la empresa que ya existe. */ existente?: string | null }

export function importador(base: Base, ctx: Contexto) {
  const porTrozo = ctx.filasPorTrozo ?? FILAS_POR_TROZO
  const ahora = ctx.ahora ?? (() => Date.now())
  const avance = async (s: Estado | null, x: Record<string, unknown>) => {
    if (!s) return
    try { await base.avance(s.registro_id, { ...x, en: new Date(ahora()).toISOString() }) } catch { /* no para la importación */ }
  }

  async function comprobarEstado(s: Estado | null): Promise<Estado> {
    if (!s || !/^[0-9a-f-]{36}$/i.test(String(s.company_id)) || !/^[0-9a-f-]{36}$/i.test(String(s.registro_id))) throw new ErrorExportacion('El estado de la fase anterior no es válido.')
    if (!(await base.registroEs(s.registro_id, s.company_id))) throw new ErrorExportacion('Esa empresa no la ha dado de alta esta importación.')
    return s
  }

  /** Una importación del mismo código que se quedó a medias hace más de PARADA_TRAS_MS: se da por parada (la reutiliza el alta). */
  async function soltarAMedias(cab: CabeceraSdm) {
    const m = await base.aMedias(cab.codigo)
    if (!m) return
    const desde = ahora() - Date.parse(m.ultimo)
    if (Number.isFinite(desde) && desde < PARADA_TRAS_MS) {
      const hora = new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit' }).format(new Date(m.ultimo))
      throw new ErrorExportacion(`Esta empresa se está importando ahora mismo (lo último, a las ${hora}). Si se ha parado, vuelve a importarla dentro de unos minutos: seguirá donde se quedó, sin duplicar nada.`)
    }
    await base.servicio('conta_importar_empresa_erp10_fin', { p_registro: m.registro_id, p_ok: false, p_texto: 'Se paró a medias y se ha vuelto a importar: sigue en la importación de después.', p_resultado: {} })
  }

  async function faseAlta(nombre: string, a: Abierto, avisar: (p: Paso) => void, existente: string | null = null): Promise<Estado | null> {
    const e = leerExportacion(a.cab, a.c)
    avisar({ fichero: nombre, fase: 'dando_de_alta', empresa: e.nombre, nif: e.nif ?? undefined, tipo: tipoDe(a.cab), asientos: e.apuntes.length })
    await soltarAMedias(a.cab)
    const datos = { ...datosDeAlta(e, nombre), ...(existente ? { empresa_existente: existente } : {}) }
    const alta = await base.servicio('conta_importar_empresa_erp10_alta', { p_account: ctx.cuenta, p_datos: datos, p_quien: ctx.usuarioId, p_quien_nombre: ctx.quien }) as
      { company_id: string; run_id: string; registro_id: string; existente?: boolean; pregunta?: YaEnElDespacho }
    // IMP4 · Ya está en el despacho: no se ha escrito nada; se pregunta.
    if (alta.pregunta) { avisar({ fichero: nombre, fase: 'pregunta', empresa: e.nombre, nif: e.nif ?? undefined, tipo: tipoDe(a.cab), existe: alta.pregunta }); return null }
    const yaEstaba = alta.existente === true
    try { return await despuesDelAlta(nombre, a, e, alta, yaEstaba, avisar) } catch (err) {
      // IMP4 · Si algo falla después de crear el registro, el registro dice «fallida» con su porqué (antes se quedaba
      // «importando» y la siguiente importación tenía que esperar 10 minutos para darla por parada).
      try { await base.servicio('conta_importar_empresa_erp10_fin', { p_registro: alta.registro_id, p_ok: false, p_texto: mensaje(err), p_resultado: {} }) } catch { /* lo dice el error */ }
      throw err
    }
  }

  async function despuesDelAlta(nombre: string, a: Abierto, e: EmpresaLeida, alta: { company_id: string; run_id: string; registro_id: string }, yaEstaba: boolean, avisar: (p: Paso) => void): Promise<Estado> {
    const convertidos = await Promise.all(e.apuntes.map((x) => convertirAsiento(x)))
    const asientos = ordenarAsientos(convertidos.flatMap((c) => ('ok' in c ? [c.ok] : [])))
    const plan = aImportar(e, asientos)
    if (!yaEstaba) {
      const regimen = regimenDeAlta(e.cabecera.aplicacion)
      if (regimen) await base.ponerRegimen(alta.company_id, regimen)
    }
    // IMP4 · En una que ya estaba, los ejercicios y las subcuentas solo si van a entrar asientos (contabilidad): los que falten.
    if (!yaEstaba || e.apuntes.length) {
      for (const y of e.ejercicios) await base.servicio('conta_diez_ejercicio', { p_company: alta.company_id, p_code: y.codigo, p_starts: y.inicio, p_ends: y.fin })
      if (plan.subcuentas.length) await base.servicio('conta_diez_subcuentas', { p_company: alta.company_id, p_run: alta.run_id, p_cuentas: plan.subcuentas })
    }
    avisar({ fichero: nombre, fase: 'terceros' })
    // IMP4 · En una que ya estaba, sus bancos no se tocan; la ficha de los terceros de ERP10 sí se guarda (sin pisar la que haya).
    const tb = await base.servicio('conta_importar_empresa_erp10_terceros', { p_company: alta.company_id, p_run: alta.run_id, p_bancos: yaEstaba ? [] : e.bancos, p_terceros: plan.terceros }) as Estado['terceros']
    let act: Estado['actividades'] = { nuevas: 0, atadas: 0, ya: 0, avisos: [] }
    const acts = actividadesParaLaBase(a)
    if (acts.length) {
      const x = await base.usuario('conta_importar_empresa_erp10_actividades', { p_company: alta.company_id, p_actividades: acts }) as { nuevas: number; atadas: number; ya: number; avisos: string[] }
      act = { nuevas: x.nuevas, atadas: x.atadas, ya: x.ya, avisos: x.avisos ?? [] }
    }
    return {
      company_id: alta.company_id, run_id: alta.run_id, registro_id: alta.registro_id, ...(yaEstaba ? { existente: true } : {}),
      asientos: { traidos: 0, yaEstaban: 0, rechazados: convertidos.flatMap((c) => ('rechazo' in c ? [c.rechazo] : [])) },
      libros: { textos: [], avisos: [], error: null, traido: traidoVacio(), fuera: [], modelos: null }, terceros: tb, actividades: act,
    }
  }

  async function faseAsientos(nombre: string, e: EmpresaLeida, s: Estado, desdeN: number, avisar: (p: Paso) => void, sinTope: boolean): Promise<number | null> {
    const convertidos = await Promise.all(e.apuntes.map((x) => convertirAsiento(x)))
    const asientos = ordenarAsientos(convertidos.flatMap((c) => ('ok' in c ? [c.ok] : [])))
    const t0 = Date.now()
    let hechos = desdeN
    avisar({ fichero: nombre, fase: 'asientos', hechos, total: asientos.length })
    for (const tanda of enTandas(asientos.slice(desdeN), 200)) {
      const x = await base.servicio('conta_diez_importar', { p_company: s.company_id, p_run: s.run_id, p_asientos: tanda.map(paraLaBase) }) as { traidos: number; yaEstaban: number; rechazados: { clave: string; motivo: string }[] }
      s.asientos.traidos += x.traidos; s.asientos.yaEstaban += x.yaEstaban; s.asientos.rechazados.push(...x.rechazados)
      hechos += tanda.length
      avisar({ fichero: nombre, fase: 'asientos', hechos, total: asientos.length })
      if (!sinTope && hechos < asientos.length && (hechos - desdeN >= ASIENTOS_POR_LLAMADA || Date.now() - t0 > TOPE_MS)) return hechos
    }
    s.asientos.rechazados = s.asientos.rechazados.slice(0, 500)
    return null
  }

  /**
   * Un trozo de libros. Devuelve 'ok' (ha entrado; sigue el siguiente), 'error' (un fallo que no se arregla repitiendo: los libros
   * no entran, se dice en la comprobación) o { parado } (se puede reanudar en este mismo trozo).
   */
  async function faseTrozo(nombre: string, a: Abierto, s: Estado, plan: Trozo[], k: number, avisar: (p: Paso) => void): Promise<'ok' | 'error' | { parado: string }> {
    const tr = plan[k]
    const filas = a.c.trozo(`${a.pre}${TABLA_LIBRO[tr.libro]}`, tr.desde, tr.filas)
    const texto = textoTrozo(tr, k, plan.length, [...new Set(filas.map((r) => Math.trunc(Number(r.ANO) || 0)))])
    avisar({ fichero: nombre, fase: 'trozo', trozo: k, trozos: plan.length, texto })
    await avance(s, { fase: 'libros', trozo: k, trozos: plan.length, texto })
    const lb = s.libros
    lb.traido ??= traidoVacio(); lb.fuera ??= []
    try {
      // El mapa de actividades: el mismo que dejó el alta (la base lo vuelve a dar: ya están, no se duplican).
      const m = await base.usuario('conta_importar_empresa_erp10_actividades', { p_company: s.company_id, p_actividades: actividadesDelFichero(a.t) }) as { actividades: { numero: number; actividad_id: string }[]; avisos: string[] }
      const mapa = (m.actividades ?? []).map((x) => ({ numero: x.numero, actividad_id: x.actividad_id }))
      if (k === 0) {
        lb.avisos = juntarAvisos(lb.avisos, m.avisos ?? [])
        // M130 · Los 130 presentados en ERP10, una vez (con el primer trozo). Que no entren no para los libros: se dice.
        const modelos = modelos130DelFichero(a.t)
        try {
          const md = await base.usuario('conta_modelo_traer_erp10', { p_company: s.company_id, p_modelos: modelos, p_quien_nombre: ctx.quien }) as { texto: string }
          lb.modelos = md.texto ?? null
        } catch (x) {
          lb.avisos = juntarAvisos(lb.avisos, [`Los modelos 130 de ERP10 no han entrado (${mensaje(x)}): la casilla 05 del 130 no los contará.`])
        }
      }
      const x = librosDeFilas(tr.libro, filas, tercerosDelFichero(a.t), tr.libro === 'otro_gasto' ? a.t('040') : [])
      lb.fuera = [...lb.fuera, ...x.fuera.filter((f) => f.clave)].slice(0, 2000)
      if (tr.libro === 'recibida' || tr.libro === 'otro_gasto') {
        const g = await base.usuario('conta_estimacion_traer_erp10', { p_company: s.company_id, p_recibidas: x.recibidas, p_otros: x.otrosGastos, p_actividades: mapa, p_ensayo: false, p_quien_nombre: ctx.quien }) as Record<string, unknown>
        lb.traido = sumarTraido(lb.traido, 'gastos', g)
        lb.avisos = juntarAvisos(lb.avisos, (g.avisos as unknown[]) ?? [])
      } else {
        const i = await base.usuario('conta_estimacion_traer_erp10_ingresos', { p_company: s.company_id, p_emitidas: x.emitidas, p_otros: x.otrosIngresos, p_actividades: mapa, p_ensayo: false, p_quien_nombre: ctx.quien }) as Record<string, unknown>
        lb.traido = sumarTraido(lb.traido, 'ingresos', i)
        lb.avisos = juntarAvisos(lb.avisos, (i.avisos as unknown[]) ?? [])
      }
      lb.textos = [...textosTraido(lb.traido), ...(lb.modelos ? [lb.modelos] : [])]
      avisar({ fichero: nombre, fase: 'libros', texto: lb.textos.join(' ') })
      return 'ok'
    } catch (err) {
      const m = mensaje(err)
      if (errorQueNoSeArreglaRepitiendo(m)) {
        // En palabras del usuario: un fallo de la base (una función o una tabla que falta) no sale con su nombre técnico.
        lb.error = 'Sumied aún no está preparado para traer los libros de esta empresa: avísanos'
        return 'error'
      }
      return { parado: textoParado(texto, m) }
    }
  }

  /** BIE1 · Las cuatro tablas que faltaban (estimación). Devuelve los avisos (un fallo no para la importación: lo dice la comprobación). */
  async function traerBienes(a: Abierto, s: Estado): Promise<string[]> {
    if (a.cab.aplicacion !== 'estimacion') return []
    const b = bienesDelFichero(a.t)
    const avisos = [...b.fuera]
    if (b.bienes.length || b.amortizaciones.length || b.personal.length || b.meses.length) {
      try {
        const x = await base.usuario('conta_importar_empresa_erp10_bienes', { p_company: s.company_id, p_bienes: b.bienes, p_amortizaciones: b.amortizaciones, p_personal: b.personal, p_meses: b.meses }) as { avisos?: string[] }
        avisos.push(...(x.avisos ?? []))
      } catch (err) {
        const m = mensaje(err)
        avisos.push(errorQueNoSeArreglaRepitiendo(m) ? 'Los bienes de inversión, el personal y los meses de las actividades no han entrado: Sumied aún no está preparado para traerlos; avísanos' : `Los bienes de inversión, el personal y los meses de las actividades no han entrado (${m}): vuelve a importar.`)
      }
    }
    // FIX2 · Los meses abiertos en la pantalla de personal de ERP10 (013), tengan o no trabajadores.
    if (b.mesesPersonal.length) {
      try {
        const x = await base.usuario('conta_importar_empresa_erp10_personal_meses', { p_company: s.company_id, p_meses: b.mesesPersonal }) as { avisos?: string[] }
        avisos.push(...(x.avisos ?? []))
      } catch (err) {
        const m = mensaje(err)
        avisos.push(errorQueNoSeArreglaRepitiendo(m) ? 'Los meses de la pantalla de personal de ERP10 no han entrado: Sumied aún no está preparado para traerlos; avísanos' : `Los meses de la pantalla de personal de ERP10 no han entrado (${m}): vuelve a importar.`)
      }
    }
    return avisos
  }

  async function comprobarEmpresa(a: Abierto, e: EmpresaLeida, s: Estado, avisosBienes: string[] = []): Promise<ComprobacionEmpresa> {
    let libros: Comprobacion | null = null
    let pagos: Record<string, number> = {}
    if (a.cab.aplicacion === 'estimacion') {
      const enSumied = (await base.documentosEnSumied(s.company_id)).map((d) => ({ ...d, total: Number(d.total) }))
      const doc = documentosDelFichero(a.t)
      const fuera: Fuera[] = [...doc.fuera, ...(s.libros.fuera ?? [])]
      const avisos = s.libros.error ? [] : s.libros.avisos
      libros = comprobar(doc.documentos, enSumied, fuera, avisos)
      if (s.libros.error) for (const x of libros.lineas) for (const y of x.faltan) if (y.porque.startsWith('no está en Sumied')) y.porque = `los libros no han entrado: ${s.libros.error}`
      const otros = a.t(TABLA_LIBRO.otro_gasto, [...COLUMNAS_DOCUMENTO('otro_gasto'), 'FECPAG']).map((r) => ({ ejercicio: Math.trunc(Number(r.ANO) || 0), actividad: Math.trunc(Number(r.ACT) || 0), numero: Math.trunc(Number(r.NUM) || 0), pagada: fechaApi(r.FECPAG) }))
      pagos = pagosDelFichero(a.t('040'), otros).sinAplicar
    }
    let asientos: ComprobacionEmpresa['asientos'] = null
    if (e.apuntes.length) {
      const claves = await base.clavesAsientos(s.company_id)
      const motivo = new Map(s.asientos.rechazados.map((r) => [r.clave, r.motivo]))
      const faltan = e.apuntes.map((x) => claveDiez(x)).filter((k) => !claves.has(k)).map((k) => ({ clave: k, porque: motivo.get(k) ?? 'no está en Sumied y no se sabe por qué' }))
      asientos = { fichero: e.apuntes.length, sumied: e.apuntes.length - faltan.length, faltan: faltan.slice(0, 200) }
    }
    const tablas: LineaTabla[] = explicarTablas(a.pre, a.cab.aplicacion!, a.c.tablas().map((nombre) => ({ nombre, filas: a.c.cuantas(nombre), columnas: a.c.columnas(nombre) })))
    // BIE1 · Las que trae el BIE1: sus filas y su cifra de control, en el fichero y en Sumied. Solo en verde si son iguales.
    const deBie1 = tablas.filter((t) => t.estado === 'trae_bie1')
    if (deBie1.length) {
      type Recuento = Record<string, { filas: number; importe: number }>
      // FIX2 · La 013 se cuenta con su función (la de los bienes no se toca); las dos, juntas.
      const [rb, rp] = await Promise.all([
        (base.servicio('conta_importar_empresa_erp10_bienes_recuento', { p_company: s.company_id }) as Promise<Recuento>).catch(() => null),
        deBie1.some((t) => t.tabla === '013') ? (base.servicio('conta_importar_empresa_erp10_personal_meses_recuento', { p_company: s.company_id }) as Promise<Recuento>).catch(() => null) : Promise.resolve({} as Recuento),
      ])
      const enSumied: Recuento | null = rb || rp ? { ...(rb ?? {}), ...(rp ?? {}) } : null
      const fichero = cifrasDelFichero(a.t)
      for (const t of deBie1) {
        const k = t.tabla as TablaContada
        const f = fichero[k], x = enSumied?.[k] ? { filas: Number(enSumied[k].filas), importe: Number(enSumied[k].importe) } : null
        t.enSumied = x?.filas ?? null
        if (x && x.filas === f.filas && Math.abs(x.importe - f.importe) < 0.005) { t.rojo = false; t.porque = `${textoCifra(k, f)}, igual que en ERP10 (${t.porque})` }
        else { t.rojo = true; t.porque = x ? `en ERP10 ${textoCifra(k, f)}; en Sumied ${textoCifra(k, x)}` : 'no se ha podido contar lo que hay en Sumied' }
      }
    }
    const rojoTablas = tablas.some((t) => t.rojo)
    const cuadraLibros = libros ? libros.cuadra : true
    const cuadraAsientos = asientos ? asientos.faltan.length === 0 : true
    const partes: string[] = []
    if (libros) partes.push(fraseComprobacion(libros))
    if (asientos) partes.push(asientos.faltan.length ? `${asientos.sumied} de ${asientos.fichero} asientos.` : `${asientos.fichero} asientos, igual que en ERP10.`)
    const noTrae = tablas.filter((t) => t.rojo && t.estado !== 'trae_bie1').length, noCuadran = tablas.filter((t) => t.rojo && t.estado === 'trae_bie1').length
    if (noTrae) partes.push(`${noTrae} ${noTrae === 1 ? 'tabla con datos que Sumied no trae' : 'tablas con datos que Sumied no trae'}: mira el detalle.`)
    if (noCuadran) partes.push(`${noCuadran} ${noCuadran === 1 ? 'tabla que no cuadra' : 'tablas que no cuadran'} con ERP10: mira el detalle.`)
    // BIE1 · Con todas las tablas en verde, se dice (antes, sin rojo no se decía nada de ellas).
    if (!rojoTablas && deBie1.length) partes.push(`${deBie1.map((t) => t.porque?.split(', igual')[0]).join(' · ')}, igual que en ERP10.`)
    if (s.libros.error) partes.push(`Los libros no han entrado: ${s.libros.error}`)
    if (avisosBienes.length) partes.push(avisosBienes.join(' '))
    return { cuadra: cuadraLibros && cuadraAsientos && !rojoTablas && !s.libros.error, frase: partes.join(' '), libros, asientos, tablas, pagosSinAplicar: pagos }
  }

  async function faseFin(nombre: string, a: Abierto, s: Estado, avisar: (p: Paso) => void): Promise<Resultado> {
    avisar({ fichero: nombre, fase: 'comprobando' })
    await avance(s, { fase: 'fin', texto: 'Comprobando con el fichero' })
    const e = leerExportacion(a.cab, a.c)
    const avisosBienes = await traerBienes(a, s)
    const comp = await comprobarEmpresa(a, e, s, avisosBienes)
    const texto = `${fraseResultado({ asientos: s.asientos.traidos + s.asientos.yaEstaban, ejercicios: e.ejercicios.map((y) => y.codigo), subcuentas: aImportar(e, []).subcuentas.length, libros: e.libros, aplicacion: e.cabecera.aplicacion!, existente: s.existente === true })} ${comp.frase}`.trim()
    await base.servicio('conta_importar_empresa_erp10_fin', {
      p_registro: s.registro_id, p_ok: true, p_texto: texto,
      p_resultado: { ejercicios: e.ejercicios.length, asientos: s.asientos.traidos, yaEstaban: s.asientos.yaEstaban, bancos: s.terceros.bancos, bancosSinIban: s.terceros.bancosSinIban,
        terceros: s.terceros.terceros, libros: e.libros, traido: s.libros.traido ?? null, actividades: s.actividades, rechazados: s.asientos.rechazados.slice(0, 200), comprobacion: comp },
    })
    return { fichero: nombre, ok: true, texto, codigo: a.cab.codigo, empresa: e.nombre, nif: e.nif, tipo: tipoDe(a.cab), company_id: s.company_id, comprobacion: comp, ...(s.existente ? { existente: true } : {}) }
  }

  /**
   * Un fichero: una fase (con «fase»; los libros, un trozo) o todas seguidas (sin ella, como antes). Lo que pasa lo cuenta con
   * `avisar`; acaba siempre con «siguiente», «parado» o «fin».
   */
  async function importarUno(nombre: string, bytes: Uint8Array, ll: Llamada, avisar: (p: Paso) => void): Promise<Resultado | null> {
    const r: Resultado = { fichero: nombre, ok: false, texto: '' }
    let s: Estado | null = null
    let a: Abierto | null = null
    try {
      avisar({ fichero: nombre, fase: 'leyendo' })
      a = await ctx.abrir(bytes)
      r.codigo = a.cab.codigo; r.empresa = a.cab.nombre; r.tipo = tipoDe(a.cab)
      const plan = trozosDe(a, porTrozo)
      const conAsientos = a.cab.aplicacion === 'contabilidad' && cuantasFilas(a.c, `${a.pre}007`) > 0
      const tras = (x: Fase): Fase | null => x === 'alta' ? (conAsientos ? 'asientos' : plan.length ? 'libros' : 'fin') : x === 'asientos' ? (plan.length ? 'libros' : 'fin') : x === 'libros' ? 'fin' : null
      const parar = (texto: string, reanudar: Pide) => { avisar({ fichero: nombre, fase: 'parado', texto, reanudar }); return null }

      if (!ll.fase) {
        s = await faseAlta(nombre, a, avisar, ll.existente ?? null)
        if (!s) return null
        if (conAsientos) await faseAsientos(nombre, leerExportacion(a.cab, a.c), s, 0, avisar, true)
        for (let k = 0; k < plan.length; k++) {
          const x = await faseTrozo(nombre, a, s, plan, k, avisar)
          if (x === 'error') break
          if (typeof x === 'object') return parar(x.parado, { fase: 'libros', trozo: k, estado: s })
        }
        const fin = await faseFin(nombre, a, s, avisar)
        avisar({ fichero: nombre, fase: 'fin', resultado: fin })
        return fin
      }
      if (ll.fase === 'alta') {
        s = await faseAlta(nombre, a, avisar, ll.existente ?? null)
        if (!s) return null
      } else s = await comprobarEstado(ll.estado)
      if (ll.fase === 'asientos') {
        const quedan = await faseAsientos(nombre, leerExportacion(a.cab, a.c), s, ll.desde, avisar, false)
        if (quedan != null) { avisar({ fichero: nombre, fase: 'siguiente', siguiente: 'asientos', desde: quedan, estado: s }); return null }
      }
      if (ll.fase === 'libros') {
        const k = ll.trozo
        if (k < plan.length) {
          const x = await faseTrozo(nombre, a, s, plan, k, avisar)
          if (typeof x === 'object') { await avance(s, { fase: 'libros', trozo: k, trozos: plan.length, parado: x.parado }); return parar(x.parado, { fase: 'libros', trozo: k, estado: s }) }
          if (x === 'ok' && k + 1 < plan.length) { avisar({ fichero: nombre, fase: 'siguiente', siguiente: 'libros', trozo: k + 1, estado: s }); return null }
        }
        avisar({ fichero: nombre, fase: 'siguiente', siguiente: 'fin', estado: s })
        return null
      }
      if (ll.fase === 'fin') {
        const fin = await faseFin(nombre, a, s, avisar)
        avisar({ fichero: nombre, fase: 'fin', resultado: fin })
        return fin
      }
      const sig = tras(ll.fase)!
      avisar({ fichero: nombre, fase: 'siguiente', siguiente: sig, ...(sig === 'libros' ? { trozo: 0 } : {}), estado: s })
      return null
    } catch (err) {
      r.ok = false
      r.texto = err instanceof ErrorExportacion ? err.message : `No se ha podido importar: ${mensaje(err)}`
      const reg = s?.registro_id ?? ll.estado?.registro_id
      if (reg) { try { await base.servicio('conta_importar_empresa_erp10_fin', { p_registro: reg, p_ok: false, p_texto: r.texto, p_resultado: {} }) } catch { /* lo dice r */ } }
      r.company_id = s?.company_id
      console.log(JSON.stringify({ fichero: nombre, fase: ll.fase, trozo: ll.trozo, error: r.texto }))
      avisar({ fichero: nombre, fase: 'fin', resultado: r })
      return r
    } finally {
      try { a?.cerrar() } catch { /* ya cerrado */ }
    }
  }

  return { importarUno }
}

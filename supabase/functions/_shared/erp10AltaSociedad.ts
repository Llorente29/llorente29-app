// supabase/functions/_shared/erp10AltaSociedad.ts
//
// SOC2 (24/12) · UNA PASADA DEL ALTA DE UNA SOCIEDAD: con el turno que da conta_alta_sociedad_reservar, sigue por donde iba y hace lo que cabe.
//
//   leer → comprobar → empresa → libros (cada ejercicio: cargar, comparar, dar por bueno; luego lo del día de inicio en adelante) → activar
//
// ERP10 SOLO SE LEE: aquí solo entra un lector con `get`, y solo se usa al leer y, al final, para mirar que nada de antes ha cambiado. En Sumied se
// escribe únicamente por conta_alta_sociedad_*, que comprueba el turno en cada llamada. Todo lo hecho queda en la base: si la pasada se corta, la
// siguiente mira cómo está (la carga a medias se sigue, lo que ya entró no se repite) y continúa.
//
// No hay red ni base de verdad dentro: llegan en `Contexto`. Lo prueba tests/conta/erp10/altaSociedad.test.ts.

import { causaDeError } from './erp10AltaCausa.ts'
import { fichaDeParametros, leerResumen, leerSociedad, periodoDelIva, type Cursor, type LectorSociedad } from './erp10LeerSociedad.ts'
import { FalloAlTraer, type ApunteT, type FacturaT, type FilaT, type ResumenT, type SubcuentaT } from './erp10Traer.ts'
import { claveErp10 } from './traer/loNuevo.ts'
import { SociedadPreparada, type CargaHecha } from './traer/sociedad.ts'

/** Lo que devuelve conta_alta_sociedad_reservar. */
export interface TurnoSociedad {
  item_id: string; turno: string; codigo: string
  paso: 'leer' | 'comprobar' | 'empresa' | 'libros'
  inicio: string; ejercicios: string[]
  cursor: Cursor | null; resumen: ResumenT[] | null
  company_id: string | null
  /** ejercicio → su carga (import_run). */
  cargas: Record<string, string>
  intentos: number
}

type Respuesta = { data: unknown; error: { code?: string; message?: string; hint?: string | null } | null }
// deno-lint-ignore no-explicit-any
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export interface BaseDeSumied { rpc(fn: string, args: Record<string, unknown>): PromiseLike<Respuesta>; from(tabla: string): any }

export interface Contexto {
  srv: BaseDeSumied
  /** Abre ERP10 (solo lectura). No se llama en las pasadas que no leen de allí. */
  erp: () => Promise<LectorSociedad>
  /** Milisegundos desde que empezó la función. */
  llevo: () => number
  espera: (ms: number) => Promise<void>
}

/** La función muere a los 150 s; a los 135 se suelta el turno, así que nada empieza si no puede acabar antes. */
export const LIMITE_MS = 135_000
/** Una página de facturas de una sociedad grande tarda 14 s de media, y se ha visto una de 59 (medido el 23/12). */
const TOPE_PAGINA_MS = 55_000, MS_PAGINA = 78_000
/** Pasado ese tope solo se pide otra página si cabe el triple de lo que ha tardado la más lenta de esta pasada, y nunca menos de esto. */
const MARGEN_PAGINA_MS = 25_000
/** Las llamadas a la base que pueden llegar a su tope de 55 s, y las cortas (seguir una carga o meter 40 asientos son unos 4 s). */
const LARGA_MS = 58_000, CORTA_MS = 25_000
const ESPERA_MS = 5_000, EN_COLA_MS = 45 * 60_000

export interface Resultado {
  /** «sigue»: ha avanzado y le queda. «espera»: los libros se están dando por buenos en segundo plano. */
  estado: 'dentro' | 'sigue' | 'espera' | 'fallo' | 'sin_turno'
  paso: string
  causa: string | null
}

/** Un fallo que ya se sabe qué es: se apunta tal cual. */
class Fallo extends Error {
  constructor(readonly causa: string, texto: string, readonly pasajero = false) { super(texto); this.name = 'Fallo' }
}
/** Lo que dice la base cuando no hace lo pedido. */
class ErrorDeLaBase extends Error {
  constructor(readonly code: string, m: string, readonly hint: string) { super(m); this.name = 'ErrorDeLaBase' }
}
const PASAJEROS = new Set(['57014', '55P03', '40001', '40P01', '53300', '53400', '57P01', '57P02', '57P03', 'PGRST000', 'PGRST001', 'PGRST002', 'PGRST003'])
/** Una conexión que se corta a media respuesta no siempre llega como TypeError. */
const DE_RED = /fetch|network|connect|connection|request|closed|reset|eof|broken pipe|timed? ?out|no se ha podido preguntar si la cuenta puede salir/i

/** De un error a lo que se apunta. Lo de la base lleva su aviso (hint) como causa; su texto se queda en la cola, nunca en el registro. */
export function falloDe(e: unknown): { causa: string; texto: string; pasajero: boolean } {
  if (e instanceof Fallo) return { causa: e.causa, texto: e.message, pasajero: e.pasajero }
  if (e instanceof ErrorDeLaBase) {
    if (/^[a-z0-9_]{3,40}$/.test(e.hint)) return { causa: e.hint, texto: e.message, pasajero: false }
    // Sin código no ha contestado la base (la red, o su puerta de entrada).
    if (!e.code || PASAJEROS.has(e.code) || e.code.startsWith('08')) return { causa: 'base_tarda', texto: 'La base de Sumied no ha contestado a tiempo.', pasajero: true }
    return { causa: `base_${e.code.toLowerCase().replace(/[^a-z0-9]/g, '')}`, texto: e.message, pasajero: false }
  }
  const o = (e ?? {}) as { name?: string; status?: number }
  if (o.name === 'LecturaCambiada') return { causa: 'lectura_cambiada', texto: (e as Error).message, pasajero: true }
  if (o.name === 'ErrorErp10' && !o.status) return { causa: 'erp10_tarde', texto: 'ERP10 tarda demasiado en contestar.', pasajero: true }
  // Un 200 que no es una lista (una página de mantenimiento, una respuesta cortada) no dice que el código no exista.
  if (o.name === 'FalloAlTraer' && o.status === 200) return { causa: 'erp10_5xx', texto: 'ERP10 ha contestado algo que no se entiende.', pasajero: true }
  const v = causaDeError(e), deRed = e instanceof Error && !o.status && DE_RED.test(`${e.name} ${e.message}`)
  const raro = v.tipo !== 'fallo' || v.causa === 'alta_00000'
  if (raro && deRed) return { causa: 'red_cortada', texto: 'Se ha cortado la conexión a media respuesta.', pasajero: true }
  // Un fallo de programación también es un TypeError: no es ERP10, y no se reintenta. Al registro va dónde, no el texto, que puede llevar nombres.
  if (v.tipo !== 'fallo' || raro || (e instanceof TypeError && !deRed)) {
    console.error(`erp10AltaSociedad · ${o.name ?? 'error'} ${e instanceof Error ? (e.stack ?? '').split('\n').filter((l) => /^\s+at /.test(l)).slice(0, 6).join(' ') : ''}`)
    return { causa: 'alta_00000', texto: 'Fallo inesperado del servidor (mira el registro de la función).', pasajero: false }
  }
  // ERP10 dice a ratos que las claves de UN código no valen y al momento abre (LOTE22): se vuelve a intentar antes de darlo por fallido.
  return { causa: v.causa, texto: v.texto, pasajero: v.pasajero || v.causa === 'erp10_claves' }
}

type Carga = { id: string; status: string }
const trozoDePaginas = 20

export async function pasadaAlta(ctx: Contexto, it: TurnoSociedad): Promise<Resultado> {
  let paso: string = it.paso, corte: ReturnType<typeof setTimeout> | undefined, parada = false
  const cabe = (ms: number) => !parada && ctx.llevo() + ms <= LIMITE_MS

  const rpc = async <T>(fn: string, args: Record<string, unknown> = {}): Promise<T> => {
    const { data, error } = await ctx.srv.rpc(`conta_alta_sociedad_${fn}`, { p_item: it.item_id, p_turno: it.turno, ...args })
    if (error) throw new ErrorDeLaBase(error.code ?? '', error.message ?? '', error.hint ?? '')
    return data as T
  }
  const traer = <T>(que: string, args: Record<string, unknown>) => rpc<T>('traer', { p_que: que, p_args: args })
  const leido = async <T>(q: PromiseLike<Respuesta>): Promise<T> => {
    const { data, error } = await q
    if (error) throw new ErrorDeLaBase(error.code ?? '', error.message ?? '', '')
    return data as T
  }

  /** Lo guardado de una parte, a trozos: entero no cabe en los 8 s de una lectura. */
  const guardado = async <T extends FilaT>(que: string): Promise<T[]> => {
    const filas: T[] = []
    for (let i = 0; ; i += trozoDePaginas) {
      const ps = await leido<{ filas: T[] }[]>(ctx.srv.from('conta_alta_sociedad_pagina').select('filas').eq('item_id', it.item_id).eq('que', que)
        .order('mes').order('pagina').range(i, i + trozoDePaginas - 1))
      for (const p of ps) for (const f of p.filas) filas.push(f)
      if (ps.length < trozoDePaginas) {
        // Con la lectura comprobada siempre hay asientos: si no salen, no se han podido leer, y no se sigue como si no los hubiera.
        if (que === 'apuntes' && !filas.length) throw new Fallo('sin_paginas', 'No se encuentra lo leído de ERP10 de esta sociedad.')
        return filas
      }
    }
  }
  let preparada: SociedadPreparada | null = null
  const sociedad = async () => {
    if (preparada) return preparada
    const [subcuentas, apuntes, facturas] = [await guardado<SubcuentaT>('subcuentas'), await guardado<ApunteT>('apuntes'), await guardado<FacturaT>('facturas')]
    preparada = new SociedadPreparada({ inicio: it.inicio, ejercicios: it.ejercicios, subcuentas, apuntes, facturas })
    return preparada
  }

  // ── Los pasos. Cada uno devuelve si ha acabado; si no, la pasada suelta el turno y sigue la próxima ──
  const leer = async (): Promise<boolean> => {
    const erp = await ctx.erp()
    if (!it.resumen) {
      const par = await erp.get<unknown>('/api/parametros')
      if (par.status !== 200) throw new FalloAlTraer('ERP10 no abre la empresa.', par.status)
      const resumen = (await leerResumen(erp, it.ejercicios)).filas
      await rpc('empezar', { p_resumen: resumen, p_ficha: fichaDeParametros(par.json) })
      it.resumen = resumen; it.cursor = null
    }
    // El reloj despierta cada minuto: una pasada de 57 s pierde el siguiente y ERP10 se queda parado casi la mitad del tiempo (medido el 29/12).
    let masLenta = 0, marca = ctx.llevo()
    return await leerSociedad({
      erp, ejercicios: it.ejercicios, resumen: it.resumen, desde: it.cursor, msPagina: MS_PAGINA,
      hayTiempo: () => !parada && (ctx.llevo() < TOPE_PAGINA_MS || (masLenta > 0 && cabe(Math.max(3 * masLenta, MARGEN_PAGINA_MS)))),
      guardar: async (p, sigue) => {
        await rpc('pagina_guardar', { p_pagina: { que: p.que, mes: p.mes, ejercicio: p.ejercicio, pagina: p.pagina, filas: p.filas }, p_sigue: sigue })
        masLenta = Math.max(masLenta, ctx.llevo() - marca); marca = ctx.llevo()
      },
    }) === null
  }

  const comprobar = async (): Promise<boolean> => {
    if (!cabe(LARGA_MS)) return false
    const r = await rpc<{ ok: boolean; causa: string; texto: string }>('comprobar')
    if (!r.ok) throw new Fallo(r.causa, r.texto, r.causa === 'lectura_cambiada')
    return true
  }

  const empresa = async (): Promise<boolean> => {
    if (!cabe(LARGA_MS)) return false
    // Los modelos y el periodo del IVA ERP10 no los da: el periodo se deduce de sus liquidaciones y los dos quedan «por confirmar».
    const { periodo } = periodoDelIva(await guardado<ApunteT>('apuntes'))
    it.company_id = (await rpc<{ company_id: string }>('empresa', { p_extra: periodo ? { periodo_iva: periodo === 'mensual' ? 'monthly' : 'quarterly' } : {} })).company_id
    return true
  }

  /** Un ejercicio, desde como esté hasta darlo por bueno. */
  const ejercicio = async (y: string): Promise<'hecho' | 'sigue' | 'espera'> => {
    const id = it.cargas[y]
    let carga = id ? await leido<Carga | null>(ctx.srv.from('import_run').select('id, status').eq('id', id).maybeSingle()) : null
    if (carga?.status === 'dada_por_buena') return 'hecho'
    if (!carga || carga.status === 'deshecha') {
      if (!cabe(LARGA_MS + CORTA_MS)) return 'sigue'
      const datos = (await sociedad()).ejercicio(y)
      if (!cabe(LARGA_MS)) return 'sigue'
      const r = await traer<{ carga: string; acabado: boolean }>('cargar', { ejercicio: y, datos })
      it.cargas[y] = r.carga
      carga = { id: r.carga, status: r.acabado ? 'en_prueba' : 'cargando' }
    }
    while (carga.status === 'cargando') {
      if (!cabe(CORTA_MS)) return 'sigue'
      if ((await traer<{ acabado: boolean }>('seguir', { carga: carga.id })).acabado) carga.status = 'en_prueba'
    }
    if (carga.status !== 'en_prueba') throw new Fallo('carga_rara', `La carga de ${y} está «${carga.status}».`)

    type Avance = { estado: string; texto?: string; motivo?: string; pedido_en?: string; terminado_en?: string }
    let a = await traer<Avance>('avance', { carga: carga.id })
    if (a.estado === 'fallo') {
      // Falló antes del último «Seguir» de un administrador, o se cortó en el servidor: se pide otra vez. Cada corte cuenta como un intento.
      const { ok_en } = await leido<{ ok_en: string }>(ctx.srv.from('conta_alta_sociedad').select('ok_en').eq('id', it.item_id).single())
      const cortado = a.motivo === 'cortado', deAntes = !!a.terminado_en && Date.parse(a.terminado_en) < Date.parse(ok_en)
      if (!cortado && !deAntes) throw new Fallo('libros', a.texto ?? 'Los libros no se han podido dar por buenos.')
      if (!cabe(LARGA_MS)) return 'sigue'
      await traer('dar_por_bueno', { carga: carga.id })
      if (cortado && !deAntes) throw new Fallo('libros_cortado', `Dar por buenos los libros de ${y} se cortó en el servidor: se ha vuelto a pedir.`, true)
      a = await traer<Avance>('avance', { carga: carga.id })
    }
    if (a.estado === 'nada') {
      if (!cabe(LARGA_MS)) return 'sigue'
      const c = await traer<{ comparado?: boolean; diferencias?: unknown[] }>('comparar', { carga: carga.id })
      if (!c.comparado || c.diferencias?.length) throw new Fallo('no_cuadra', `Lo cargado de ${y} no cuadra con ERP10: ${c.diferencias?.length ?? 0} cuentas con otro saldo.`)
      if (!cabe(LARGA_MS)) return 'sigue'
      a = await traer<Avance>('dar_por_bueno', { carga: carga.id })
    }
    // Lo hace el servidor en segundo plano, empezando antes de medio minuto. Mientras quepa, se le espera aquí.
    while (a.estado !== 'hecho') {
      if (a.estado === 'fallo') throw new Fallo('libros', a.texto ?? 'Los libros no se han podido dar por buenos.')
      // Pedido hace mucho y nadie lo ha cogido: el servidor que da los libros por buenos no trabaja. Se dice, en vez de tapar la cola esperando.
      if (a.estado === 'en_cola' && a.pedido_en && Date.now() - Date.parse(a.pedido_en) > EN_COLA_MS) throw new Fallo('libros_sin_coger', `Dar por buenos los libros de ${y} lleva más de 45 minutos sin empezar.`, true)
      if (!cabe(ESPERA_MS + CORTA_MS)) return 'espera'
      await ctx.espera(ESPERA_MS)
      a = await traer<Avance>('avance', { carga: carga.id })
    }
    return 'hecho'
  }

  const libros = async (): Promise<'hecho' | 'sigue' | 'espera'> => {
    const mesInicio = it.inicio.slice(0, 7)
    const deAntes = new Set((it.resumen ?? []).filter((r) => r.lineas > 0 && `${r.ejercicio}-${String(r.mes).padStart(2, '0')}` < mesInicio).map((r) => String(r.ejercicio)))
    for (const y of it.ejercicios) if (deAntes.has(y)) { const r = await ejercicio(y); if (r !== 'hecho') return r }

    // Lo del día de inicio en adelante, 40 asientos cada vez. Los que ya entraron en otra pasada no se vuelven a mandar.
    if (!cabe(LARGA_MS + CORTA_MS)) return 'sigue'
    const ya = new Set<string>()
    for (let i = 0; ; i += 1000) {
      const js = await leido<{ external_year: string; external_series: string; external_number: string }[]>(ctx.srv.from('journal_entry').select('external_year, external_series, external_number')
        .eq('company_id', it.company_id).gte('entry_date', it.inicio).not('external_number', 'is', null).order('id').range(i, i + 999))
      for (const j of js) ya.add(claveErp10(j.external_year, j.external_series, j.external_number))
      if (js.length < 1000) break
    }
    const hasta = `${it.ejercicios[it.ejercicios.length - 1]}-12-31`
    for (const datos of (await sociedad()).desdeElInicio(ya)) {
      if (!cabe(CORTA_MS)) return 'sigue'
      await traer('lo_nuevo', { desde: it.inicio, hasta, datos })
    }
    return 'hecho'
  }

  const activar = async (): Promise<boolean> => {
    if (!cabe(LARGA_MS + CORTA_MS)) return false
    const cargas = await leido<CargaHecha[]>(ctx.srv.from('import_run').select('counts, mirar:detail->mirar').eq('company_id', it.company_id).eq('kind', 'carga').eq('status', 'dada_por_buena'))
    const fuera = (await sociedad()).motivosDeFuera(cargas)
    const resumen = (await leerResumen(await ctx.erp(), it.ejercicios)).filas
    if (!cabe(LARGA_MS)) return false
    const r = await rpc<{ hecho: boolean; causa?: string; texto: string }>('activar', { p_resumen: resumen, p_fuera: fuera })
    if (!r.hecho) throw new Fallo(r.causa ?? 'no_cuadra', r.texto)
    return true
  }

  const todo = async (): Promise<Resultado> => {
    const sigue = (): Resultado => ({ estado: 'sigue', paso, causa: null })
    if (paso === 'leer') { if (!(await leer())) return sigue(); paso = 'comprobar' }
    if (paso === 'comprobar') { if (!(await comprobar())) return sigue(); paso = 'empresa' }
    if (paso === 'empresa') { if (!(await empresa())) return sigue(); paso = 'libros' }
    const l = await libros()
    if (l !== 'hecho') return { estado: l, paso, causa: null }
    if (!(await activar())) return sigue()
    return { estado: 'dentro', paso: 'hecho', causa: null }
  }

  // ── Y al acabar, se suelta el turno: sin fallo, o diciendo cuál ──
  let r: Resultado, fallo: ReturnType<typeof falloDe> | null = null
  try {
    const p = todo()
    p.catch(() => {}) // si se corta, su fallo ya no es de nadie
    r = await Promise.race([p, new Promise<never>((_, mal) => {
      corte = setTimeout(() => { parada = true; mal(new Fallo('cortada', 'La pasada se ha acercado al límite de tiempo y se ha cortado.', true)) }, Math.max(0, LIMITE_MS - ctx.llevo()))
    })])
  } catch (e) {
    if (e instanceof ErrorDeLaBase && e.hint === 'sin_turno') return { estado: 'sin_turno', paso, causa: null }
    fallo = falloDe(e)
    r = { estado: 'fallo', paso, causa: fallo.causa }
  } finally { clearTimeout(corte) }
  if (r.estado === 'dentro') return r
  const { error } = await ctx.srv.rpc('conta_alta_sociedad_apuntar', { p_item: it.item_id, p_turno: it.turno, p_fallo: fallo && { ...fallo, texto: fallo.texto.slice(0, 300) } })
  // Si no se puede ni apuntar, el turno caduca a los 5 minutos y la próxima pasada lo cuenta como un corte.
  if (error && error.hint !== 'sin_turno') return { ...r, causa: r.causa ?? 'sin_apuntar' }
  return r
}

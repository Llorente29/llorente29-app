// supabase/functions/_shared/diezCliente.ts
//
// C04b · T3 · El único sitio que habla con Diez (apiCON de Cegid).
//
// Sin nada de Deno ni de Node: lo usa la edge function que trae y envía, y lo
// prueban las unitarias contra el Diez simulado (scripts/conta/diez/falso.mjs).
//
// Los FRENOS, que no se quitan nunca (Julio, 12/10):
//   · C0001 —la base personal de Julio— vetada: ni se entra.
//   · Solo se habla con bases conocidas: C0008 (Llorente29) y C0009 (pruebas),
//     y —C06, autorizado por Julio en la respuesta 1— la base que Folvy tiene
//     REGISTRADA para la empresa (conta_diez_base: una por empresa, con
//     registro, escrita solo con service_role). Quien llama la lee de esa
//     tabla y la pasa en `baseRegistrada`; nunca sale de lo que pida el
//     cliente. Al entrar, la base que dice Diez (DataBaseName) tiene que ser
//     la pedida; si no, no se lee nada.
//   · Siempre https (http solo para el Diez simulado en esta máquina), sin
//     seguir redirecciones, y ninguna petición espera más de 90 s.
//   · Una lectura que Diez contesta con 429 o con 5xx se repite (hasta 3 veces
//     en total); una escritura, nunca: no se sabe si entró (17/10).
//   · Escribir es una lista cerrada (apuntes/add y facturas/add) y hace falta
//     pedirlo: `escribir: true`. En C0008 además `escribirEnReal: true`
//     (regla 4 del encargo: primero el entorno de pruebas). Y lo mismo en
//     CUALQUIER base que no sea la de pruebas (C06): una base registrada de
//     otra empresa es real.
//   · Ningún envío lleva un grupo vetado de la analítica (JDH, José del
//     Hierro: no es un local abierto), ni un subgrupo vetado (el 9: Lovers
//     Burgers va siempre con el 11). Ver GRUPOS_VETADOS y SUBGRUPOS_VETADOS.
//
// El TOKEN dura 14 días y es de UNA base (la que abre al entrar). Se guarda fuera
// (Vault, por connector_token_save) con esa base, solo vale para ella (B01r26), y
// se renueva cuando le quedan menos de 2 días. Renovar es UN intento: si falla,
// la conexión pasa a «caída» (connector_mark_down) y se para. No hay bucles.
//
// Las RAREZAS de Diez, medidas en los runs 7 a 10:
//   · la página máxima es de 200, pidas lo que pidas;
//   · `$skip` cuenta PÁGINAS, no elementos;
//   · pasado el final, devuelve otra vez la primera página, sin avisar.
// Por eso se pagina con $top=200 y $skip = índice de página, se para en cuanto
// una página repite CUALQUIERA de las ya leídas, y lo leído tiene que sumar el
// total que dice Diez: si no, es un error, no un resultado.

import { conTextosDiez } from './diezTexto.ts'

export const BASES_PROHIBIDAS = ['C0001'] as const
export const BASE_REAL = 'C0008'
export const BASE_PRUEBAS = 'C0009'
export const BASES_CONOCIDAS = [BASE_REAL, BASE_PRUEBAS] as const
// Grupos de la analítica (Local en la pantalla de Diez) que NINGÚN envío puede
// llevar (Julio, 12/10): José del Hierro (JDH) no es un local abierto ni tiene
// ventas. La C0009 es copia de la C0008 y lleva el mismo freno. BAR NO está
// aquí: es Carabanchel al leer (Scandal Burger, Glovo no cambió la dirección),
// y al enviar Carabanchel va siempre con CAM (diezAnalitica.ts).
export const GRUPOS_VETADOS: Record<string, readonly string[]> = { C0008: ['JDH'], C0009: ['JDH'] }
// Subgrupos (Marca en la pantalla de Diez) que NINGÚN envío puede llevar
// (Julio, 12/10): el 9 («French Tacos Club» en Diez) es Lovers Burgers, la
// misma tienda de Glovo que el 11; se unifican y al enviar va SIEMPRE el 11.
export const SUBGRUPOS_VETADOS: Record<string, readonly string[]> = { C0008: ['9'], C0009: ['9'] }

/** Todos los valores del campo `clave` (sin mayúsculas) que aparezcan en un cuerpo, a cualquier profundidad. */
function valoresEn(x: unknown, clave: string, fuera: string[]): string[] {
  if (Array.isArray(x)) for (const y of x) valoresEn(y, clave, fuera)
  else if (x && typeof x === 'object') {
    for (const [k, v] of Object.entries(x as Record<string, unknown>)) {
      if (k.toLowerCase() === clave && v != null && typeof v !== 'object') fuera.push(String(v).trim().toUpperCase())
      else valoresEn(v, clave, fuera)
    }
  }
  return fuera
}
/** Todos los valores de `Grupo` que aparezcan en un cuerpo, a cualquier profundidad. */
export const gruposEn = (x: unknown): string[] => valoresEn(x, 'grupo', [])
/** Todos los valores de `Subgrupo` que aparezcan en un cuerpo, a cualquier profundidad. */
export const subgruposEn = (x: unknown): string[] => valoresEn(x, 'subgrupo', []).map((v) => v.replace(/^0+(?=\d)/, ''))
export const TAM_PAGINA = 200
export const MARGEN_RENOVAR_MS = 2 * 24 * 3600 * 1000
export const MAX_INTENTOS = 3 // regla 5 del encargo

export type Credenciales = {
  grant_type?: string
  client_id: string
  client_secret: string
  username: string
  password: string
}

export type TokenGuardado = { token: string; expiresAt: string }

/** Dónde vive el token entre llamadas (en la edge function: Vault). */
export interface AlmacenToken {
  leer(): Promise<TokenGuardado | null>
  guardar(token: string, expiresAt: string): Promise<void>
  /** La renovación falló: conexión caída, con su porqué. */
  caida(error: string): Promise<void>
}

export type ConfigDiez = {
  base: string
  nombreBd: string
  credenciales: Credenciales
  almacen: AlmacenToken
  escribir?: boolean
  escribirEnReal?: boolean
  /**
   * C06 · La base que Folvy tiene registrada para ESTA empresa en
   * conta_diez_base (leída por quien llama con service_role). Es la única base,
   * además de C0008 y C0009, con la que se habla. C0001 no vale nunca.
   */
  baseRegistrada?: string | null
  fetch?: typeof fetch
  ahora?: () => number
  pausaMs?: number
}

export class FrenoDiez extends Error {
  constructor(m: string) { super(`Freno: ${m}`); this.name = 'FrenoDiez' }
}
export class ConexionCaida extends Error {
  constructor(m: string) { super(m); this.name = 'ConexionCaida' }
}
export class ErrorDiez extends Error {
  readonly status: number
  readonly cuerpo: unknown
  constructor(m: string, status: number, cuerpo: unknown) { super(m); this.name = 'ErrorDiez'; this.status = status; this.cuerpo = cuerpo }
}

// ── Lo que devuelve y recibe Diez (Swagger, run 13) ──────────────────────────
export type DetalleApunte = {
  Ejercicio?: string; Serie?: string; Documento?: number; Linea?: number
  Cuenta?: string; Fecha?: number; Debe?: number; Haber?: number
  Descripcion?: string; Contrapartida?: string; Justificante?: string; Tercero?: string
}
export type Apunte = {
  Ejercicio: string; Serie: string; Documento?: number; TipoAsiento?: number
  Fecha?: number; Descripcion?: string; Debe?: number; Haber?: number
  Detalles?: DetalleApunte[]
}
export type ApunteSimplificado = {
  Ejercicio: string; Serie: string; Documento?: number; Fecha: number; Descripcion?: string
  Detalles: { Linea?: number; Cuenta: string; Debe?: number; Haber?: number; Descripcion?: string; Contrapartida?: string }[]
}
export type Factura = Record<string, unknown> & {
  Ejercicio: string; Serie: string; Documento?: number; TipoAsiento: number; Fecha: number
  CuentaCliente: string; FechaFactura?: number; NumeroFactura?: string; CifCliente?: string; TotalFactura?: number
}
export type FacturaData = Record<string, unknown> & {
  Ejercicio: string; Serie: string; Documento?: number; TipoAsiento: number
  CuentaCliente: string; FechaFactura: number; NumeroFactura?: string; CifCliente?: string
}
export type AnaliticaDiez = {
  Subcuenta?: string; Grupo?: string; Subgrupo?: string; Nivel3?: string; TablaReparto?: string | null
  Descripcion?: string; Fecha?: number; TipoImporte?: number; ImporteDebe?: number; ImporteHaber?: number
}
type Paginada<T> = { Datos: T[]; ResultadosTotales?: number; PaginaActual?: number; ElementosPorPagina?: number }

// Las únicas rutas que se pueden escribir, y con qué método.
// C04b R5: y el alta de una subcuenta que Diez no tiene (con el mismo código y
// nombre que en Folvy), antes de enviar el asiento que la usa.
// C04b R14: y el documento (PDF) de una factura ya dada de alta (facturas/upload, DatosDocumento).
const ESCRITURAS: Record<string, 'POST'> = { '/api/apuntes/add': 'POST', '/api/facturas/add': 'POST', '/api/subcuentas/add': 'POST', '/api/facturas/upload': 'POST' }
/** FRC1 (26/12) · Cambiar un asiento que ya está (PUT): sin probar en una sociedad. Solo en la base de pruebas, aunque se pida escribir en real. */
const SOLO_EN_PRUEBAS: Record<string, 'PUT'> = { '/api/apuntes/update': 'PUT' }

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms))
const esLocal = (b: string) => /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(b)
const q = (o: Record<string, string | number>) => Object.entries(o).map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`).join('&')
const huella = (x: unknown) => JSON.stringify(x ?? null)
/** AAAAMMDD de un mes (AAAAMM): primero y último día. */
export function limitesMes(aaaamm: string): [number, number] {
  const y = Number(aaaamm.slice(0, 4)), m = Number(aaaamm.slice(4, 6))
  if (!y || !m || m > 12) throw new Error(`Mes no válido: ${aaaamm}`)
  const ultimo = new Date(Date.UTC(y, m, 0)).getUTCDate()
  return [y * 10000 + m * 100 + 1, y * 10000 + m * 100 + ultimo]
}
/** El día siguiente de un AAAAMMDD numérico, dentro del mismo mes (para recorrer un mes día a día). */
export const siguienteDia = (d: number) => d + 1

/**
 * B01r26 (14/11) · LO QUE SE LEE DE DIEZ UNA VEZ Y SE REAPROVECHA, por servidor y
 * base, entre los clientes de la misma función (el traspaso crea uno por asiento).
 * En el ensayo de octubre en la C0009 el traspaso iba a unos 5 asientos por minuto:
 * cada asiento releía todos los apuntes del mes y preguntaba una a una por sus
 * subcuentas. Ahora:
 *   · las subcuentas de la base, una lectura (la lista), 10 minutos; lo que crea
 *     Sumied se añade;
 *   · los apuntes de un mes, una lectura, 10 minutos; lo que escribe Sumied se
 *     añade. Para leerlos de vuelta después de escribir, `fresco`.
 * Solo para lo que escribe Sumied: lo que alguien apunte a mano en Diez se ve a los
 * 10 minutos como mucho (la búsqueda de «nunca dos veces» lo mira entonces).
 */
const VIDA_CACHE_MS = 10 * 60 * 1000
type Cache = { subcuentas?: { en: number; m: Map<string, Record<string, unknown>> }; meses: Map<string, { en: number; filas: Apunte[] }> }
const CACHES = new Map<string, Cache>()
/** B01r26 (14/11): el token se guarda con la base que abrió. */
const PREFIJO_BD = 'diez-bd:'
export const tokenConLaBase = (bd: string, token: string) => `${PREFIJO_BD}${bd.trim().toUpperCase()}|${token}`
/** La base y el token de lo guardado; null si es de antes (sin base): no se sabe para qué base se sacó. */
export function tokenDeLaBase(guardado: string): { bd: string; token: string } | null {
  if (!guardado.startsWith(PREFIJO_BD)) return null
  const i = guardado.indexOf('|')
  if (i < 0) return null
  const bd = guardado.slice(PREFIJO_BD.length, i).trim().toUpperCase()
  const token = guardado.slice(i + 1)
  return bd && token ? { bd, token } : null
}

/** Para las pruebas: empezar sin nada leído. */
export function olvidarLoLeido() { CACHES.clear() }
/**
 * B01r26 (14/11): olvidar los apuntes de los meses ya leídos (todas las bases); las
 * subcuentas se quedan. El traspaso lo llama al empezar cada tanda: cada tanda lee el
 * mes de Diez de nuevo una vez, y lo que cambie en Diez entre tanda y tanda se ve.
 */
export function olvidarLosMeses() { for (const c of CACHES.values()) c.meses.clear() }

export class ClienteDiez {
  private readonly base: string
  private readonly f: typeof fetch
  private readonly ahora: () => number
  private token: string | null = null
  /** Métrica de la sesión (para el registro de la lectura: solo recuentos). */
  readonly metrica = { peticiones: 0, reintentos429: 0, reintentos5xx: 0 }

  private readonly cfg: ConfigDiez

  constructor(cfg: ConfigDiez) {
    this.cfg = cfg
    const bd = String(cfg.nombreBd ?? '').trim().toUpperCase()
    if ((BASES_PROHIBIDAS as readonly string[]).includes(bd)) throw new FrenoDiez(`la base ${bd} no se toca nunca`)
    const registrada = String(cfg.baseRegistrada ?? '').trim().toUpperCase()
    if (!(BASES_CONOCIDAS as readonly string[]).includes(bd) && !(registrada !== '' && registrada === bd)) {
      throw new FrenoDiez(`base ${bd || '(vacía)'} desconocida; solo ${BASES_CONOCIDAS.join(' y ')}${registrada ? ` o la registrada para la empresa (${registrada})` : ' o la registrada para la empresa'}`)
    }
    const b = String(cfg.base ?? '').replace(/\/$/, '')
    if (!b.startsWith('https://') && !esLocal(b)) throw new FrenoDiez('sin https no sale nada')
    this.base = b
    this.f = cfg.fetch ?? fetch
    this.ahora = cfg.ahora ?? Date.now
  }

  get nombreBd() { return this.cfg.nombreBd.trim().toUpperCase() }
  private get cache(): Cache {
    const k = `${this.base}|${this.nombreBd}`
    let c = CACHES.get(k)
    if (!c) { c = { meses: new Map() }; CACHES.set(k, c) }
    return c
  }

  // ── Hablar ───────────────────────────────────────────────────────────────────
  private async llamar(metodo: 'GET' | 'POST' | 'PUT', ruta: string, cuerpo?: unknown, form?: Record<string, string>): Promise<{ status: number; json: unknown }> {
    const camino = ruta.split('?')[0]
    const esEntrar = metodo === 'POST' && camino === '/token'
    if (metodo !== 'GET' && !esEntrar) {
      if (SOLO_EN_PRUEBAS[camino] === metodo) {
        if (this.nombreBd !== BASE_PRUEBAS) throw new FrenoDiez(`${metodo} ${camino} solo en ${BASE_PRUEBAS}: no está probado en una real`)
      } else if (ESCRITURAS[camino] !== metodo) throw new FrenoDiez(`${metodo} ${camino} no está en la lista de escrituras`)
      if (!this.cfg.escribir) throw new FrenoDiez(`escribir en Diez no está pedido (${camino})`)
      // Toda base que no es la de pruebas es real: C0008 y la registrada de otra empresa (C06).
      if (this.nombreBd !== BASE_PRUEBAS && !this.cfg.escribirEnReal) throw new FrenoDiez(`escribir en ${this.nombreBd} exige escribirEnReal; primero ${BASE_PRUEBAS}`)
      const vetados = gruposEn(cuerpo).filter((g) => (GRUPOS_VETADOS[this.nombreBd] ?? []).includes(g))
      if (vetados.length) throw new FrenoDiez(`el grupo ${[...new Set(vetados)].join(', ')} de la analítica no se envía nunca (no es un local abierto)`)
      const subVetados = subgruposEn(cuerpo).filter((g) => (SUBGRUPOS_VETADOS[this.nombreBd] ?? []).includes(g))
      if (subVetados.length) throw new FrenoDiez(`el subgrupo ${[...new Set(subVetados)].join(', ')} de la analítica no se envía nunca (Lovers Burgers va siempre con el 11)`)
    }
    if (!camino.startsWith('/api/') && !esEntrar) throw new FrenoDiez(`ruta ${camino} fuera de /api`)
    const cab: Record<string, string> = { accept: 'application/json' }
    let body: string | undefined
    if (form) { cab['content-type'] = 'application/x-www-form-urlencoded'; body = new URLSearchParams(form).toString() }
    else if (cuerpo !== undefined) { cab['content-type'] = 'application/json'; body = JSON.stringify(cuerpo) }
    if (!esEntrar) cab.authorization = `Bearer ${await this.asegurarToken()}`
    const inicio = this.ahora()
    for (let intento = 1; ; intento++) {
      if (this.cfg.pausaMs) await espera(this.cfg.pausaMs)
      this.metrica.peticiones++
      const r = await this.f(this.base + ruta, { method: metodo, headers: cab, body, redirect: 'manual', signal: AbortSignal.timeout(90_000) })
      if (r.status >= 300 && r.status < 400) throw new FrenoDiez(`${metodo} ${camino} redirige (${r.status}); no se sigue`)
      // 429: espera y otra vez, hasta MAX_INTENTOS en total. Solo en lectura:
      // una escritura que no se sabe si entró no se repite a ciegas.
      if (r.status === 429 && metodo === 'GET' && intento < MAX_INTENTOS) {
        this.metrica.reintentos429++
        await r.arrayBuffer().catch(() => null)
        const ra = r.headers.get('retry-after')
        const s = ra != null && ra.trim() !== '' && Number.isFinite(Number(ra)) ? Number(ra) : 5 * intento
        await espera(Math.min(s, 60) * 1000)
        continue
      }
      const txt = await r.text()
      // 17/10 · Diez contesta 500 a ratos (medido en C0008, run 39004201118: la
      // misma lectura falla y a la vez siguiente contesta). Una LECTURA se repite
      // como el 429, hasta MAX_INTENTOS y sin pasar de un minuto en total; una
      // escritura nunca (no se sabe si entró). «No existe el contenedor» (R14) no
      // es un fallo pasajero: se devuelve a la primera.
      if (r.status >= 500 && metodo === 'GET' && intento < MAX_INTENTOS && this.ahora() - inicio < 60_000 && !/container does not exist/i.test(txt)) {
        this.metrica.reintentos5xx++
        await espera(2000 * intento)
        continue
      }
      let json: unknown = null
      try { json = txt ? JSON.parse(txt) : null } catch { json = txt }
      return { status: r.status, json }
    }
  }

  // ── El token ─────────────────────────────────────────────────────────────────
  /** Entra (un intento). Comprueba que Diez abre la base pedida. */
  async entrar(): Promise<TokenGuardado> {
    const c = this.cfg.credenciales
    const form = {
      grant_type: c.grant_type ?? 'password', client_id: c.client_id, client_secret: c.client_secret,
      username: c.username, password: c.password, nombre_bd: this.nombreBd,
    }
    const r = await this.llamar('POST', '/token', undefined, form)
    const j = (r.json ?? {}) as Record<string, unknown>
    if (r.status !== 200 || typeof j.access_token !== 'string') {
      // El mensaje de Diez, nunca las credenciales.
      throw new ErrorDiez(`Diez no deja entrar (${r.status}): ${String(j.error_description ?? j.error ?? 'sin motivo')}`, r.status, null)
    }
    const abierta = String(j.DataBaseName ?? '').trim().toUpperCase()
    if (abierta !== this.nombreBd) throw new FrenoDiez(`Diez ha abierto ${abierta || '(ninguna)'} y se pidió ${this.nombreBd}; no se lee nada`)
    const segundos = Number(j.expires_in) || 0
    const expiresAt = new Date(this.ahora() + segundos * 1000).toISOString()
    return { token: j.access_token, expiresAt }
  }

  /**
   * El token vigente; si caduca en menos de 2 días, uno nuevo (un intento).
   * B01r26 (14/11): el token de Diez va ligado a la base que abrió (nombre_bd al
   * entrar). Se guarda con ella («diez-bd:C0008|…») y solo se reutiliza si es de la
   * base que se pide: el de la C0009 del ensayo siguió guardado cuando la conexión
   * volvió a la C0008, y el traspaso de octubre leyó y escribió en la C0009. Uno
   * sin base (de antes de esto) o de otra base no se usa: se entra de nuevo.
   */
  async asegurarToken(): Promise<string> {
    if (this.token) return this.token
    const g = await this.cfg.almacen.leer()
    const deLaBase = g ? tokenDeLaBase(g.token) : null
    if (g && deLaBase && deLaBase.bd === this.nombreBd && Date.parse(g.expiresAt) - this.ahora() > MARGEN_RENOVAR_MS) return (this.token = deLaBase.token)
    try {
      const n = await this.entrar()
      await this.cfg.almacen.guardar(tokenConLaBase(this.nombreBd, n.token), n.expiresAt)
      return (this.token = n.token)
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      // Caída, con su porqué, y se para. En ningún caso se reintenta.
      await this.cfg.almacen.caida(`La renovación del token falló: ${msg}`)
      if (e instanceof FrenoDiez) throw e
      throw new ConexionCaida(`Conexión con Diez caída: ${msg}`)
    }
  }

  // ── Leer ─────────────────────────────────────────────────────────────────────
  async get<T>(ruta: string): Promise<T> {
    const r = await this.llamar('GET', ruta)
    if (r.status !== 200) throw new ErrorDiez(`GET ${ruta.split('?')[0]} → ${r.status}`, r.status, r.json)
    return r.json as T
  }

  /** Todas las filas de un listado paginado, con las tres rarezas cubiertas. */
  async todas<T>(ruta: string, tam = TAM_PAGINA): Promise<T[]> {
    const sep = ruta.includes('?') ? '&' : '?'
    const filas: T[] = []
    const vistas = new Set<string>()
    let total: number | null = null
    for (let pag = 0; pag < 5000; pag++) {
      const j = await this.get<Paginada<T> | T[]>(`${ruta}${sep}${q({ $top: tam, $skip: pag })}`)
      const d = Array.isArray(j) ? j : j?.Datos
      if (!Array.isArray(d)) throw new ErrorDiez(`${ruta.split('?')[0]}: forma inesperada`, 200, null)
      if (!Array.isArray(j) && typeof j.ResultadosTotales === 'number') total = j.ResultadosTotales
      if (d.length === 0) break
      const primero = huella(d[0])
      if (vistas.has(primero)) break // Diez ha vuelto al principio
      vistas.add(primero)
      filas.push(...d)
      if (total != null ? filas.length >= total : d.length < tam) break
    }
    if (total != null && filas.length !== total) {
      throw new ErrorDiez(`${ruta.split('?')[0]}: Diez dice ${total} y se han leído ${filas.length}`, 200, null)
    }
    return filas
  }

  private filtroMes(aaaamm: string) {
    const [a, b] = limitesMes(aaaamm)
    return q({ $filter: `Fecha ge ${a} and Fecha le ${b}` })
  }
  /** Los apuntes del mes; leídos una vez y reaprovechados (B01r26), salvo con `fresco`. */
  async apuntesDelMes(aaaamm: string, o: { fresco?: boolean } = {}): Promise<Apunte[]> {
    const c = this.cache.meses.get(aaaamm)
    if (!o.fresco && c && this.ahora() - c.en < VIDA_CACHE_MS) return c.filas
    const filas = await this.todas<Apunte>(`/api/apuntes?${this.filtroMes(aaaamm)}`)
    this.cache.meses.set(aaaamm, { en: this.ahora(), filas })
    return filas
  }
  facturasDelMes(aaaamm: string) { return this.todas<Factura>(`/api/facturas?${this.filtroMes(aaaamm)}`) }

  /**
   * B01r26 (ensayo del 14/11) · Las facturas del mes como se pueda: en la C0009,
   * después de importar el Excel con los PDF, «GET /api/facturas» del mes dio 500.
   * Primero el mes en páginas de 200; si Diez da 500, en páginas de 25; si aún falla,
   * día a día (en páginas de 10). Los días que Diez no deje leer se devuelven
   * aparte: quien llama los dice, no los da por vacíos (regla 7).
   */
  async facturasDelMesComoSePueda(aaaamm: string): Promise<{ facturas: Factura[]; diasSinLeer: string[]; como: 'mes' | 'mes_25' | 'dia' }> {
    const ruta = `/api/facturas?${this.filtroMes(aaaamm)}`
    const es500 = (x: unknown) => x instanceof ErrorDiez && x.status >= 500
    try { return { facturas: await this.todas<Factura>(ruta), diasSinLeer: [], como: 'mes' } } catch (x) { if (!es500(x)) throw x }
    try { return { facturas: await this.todas<Factura>(ruta, 25), diasSinLeer: [], como: 'mes_25' } } catch (x) { if (!es500(x)) throw x }
    const [a, b] = limitesMes(aaaamm)
    const facturas: Factura[] = []; const diasSinLeer: string[] = []
    for (let d = a; d <= b; d = siguienteDia(d)) {
      try { facturas.push(...await this.todas<Factura>(`/api/facturas?${q({ $filter: `Fecha ge ${d} and Fecha le ${d}` })}`, 10)) } catch (x) { if (!es500(x)) throw x; diasSinLeer.push(String(d)) }
    }
    return { facturas, diasSinLeer, como: 'dia' }
  }
  subcuentas() { return this.todas<Record<string, unknown>>('/api/subcuentas') }
  series() { return this.todas<{ Codigo: string; Descripcion: string }>('/api/series') }

  /**
   * C06b R7 · UNA subcuenta por su código (GET /api/subcuentas/subcuenta/{código}):
   * Codigo, Descripcion (el nombre que Diez pone al cliente en sus facturas),
   * NIF, NombreComercial… Null si Diez no la tiene.
   */
  async subcuenta(codigo: string): Promise<Record<string, unknown> | null> {
    // B01r26 (14/11): primero la lista de la base, leída una vez. Si no está en ella, no existe.
    const lista = await this.listaDeSubcuentas().catch(() => null)
    if (lista) {
      const x = lista.get(codigo.trim())
      if (!x) return null
      if (String(x.Descripcion ?? '').trim()) return x
    }
    const r = await this.llamar('GET', `/api/subcuentas/subcuenta/${encodeURIComponent(codigo)}`)
    if (r.status === 404 || r.json == null) return null
    // Diez contesta 500 «Object reference not set to an instance of an object» a la
    // subcuenta que NO existe en esa base, en vez de 404 (C0009, ensayo del 14/11:
    // 47 asientos cortados). Con la lista leída, eso ya se sabe arriba; sin ella, no
    // se adivina: se corta, como hasta hoy.
    if (r.status === 500 && lista && !lista.has(codigo.trim())) return null
    if (r.status !== 200) throw new ErrorDiez(`GET subcuenta → ${r.status}`, r.status, r.json)
    return r.json as Record<string, unknown>
  }

  /** B01r26 (14/11) · Que la próxima consulta de subcuentas lea la lista de Diez otra vez (antes y después de crear). */
  olvidarSubcuentas() { this.cache.subcuentas = undefined }

  /** Las subcuentas de la base, por código; una lectura cada 10 minutos (B01r26). */
  private async listaDeSubcuentas(): Promise<Map<string, Record<string, unknown>>> {
    const c = this.cache.subcuentas
    if (c && this.ahora() - c.en < VIDA_CACHE_MS) return c.m
    const xs = await this.subcuentas()
    const m = new Map(xs.map((x) => [String(x.Codigo ?? '').trim(), x] as const).filter(([k]) => k !== ''))
    this.cache.subcuentas = { en: this.ahora(), m }
    return m
  }

  /** ¿Existe ya el asiento con esa clave? (para no enviar dos veces). */
  async asiento(ejercicio: string, serie: string, documento: number): Promise<Factura | null> {
    const r = await this.llamar('GET', `/api/apuntes/asiento/${encodeURIComponent(ejercicio)}/${encodeURIComponent(serie)}/${documento}`)
    if (r.status === 404 || r.json == null) return null
    if (r.status !== 200) throw new ErrorDiez(`GET asiento → ${r.status}`, r.status, r.json)
    return r.json as Factura
  }

  /**
   * La analítica de un asiento (Grupo = local, Subgrupo = marca, Nivel3 =
   * plataforma en la pantalla de Diez). Medido en la C0009 el 12/10:
   * facturas/factura NO la devuelve aunque esté guardada; solo esta ruta.
   */
  async analiticaDe(ejercicio: string, serie: string, documento: number): Promise<AnaliticaDiez[]> {
    const j = await this.get<unknown>(`/api/analitica/asiento/${encodeURIComponent(ejercicio)}/${encodeURIComponent(serie)}/${documento}`)
    return (Array.isArray(j) ? j : j && typeof j === 'object' ? [j] : []) as AnaliticaDiez[]
  }

  /**
   * ¿Está ya en Diez esta factura? Serie + número de factura + NIF (respuesta 1).
   * Diez no busca por número: se lee el mes de la fecha de la factura y se casa
   * aquí. Devuelve TODAS las que casan: si hay más de una, quien llama no elige.
   */
  async buscarFactura(serie: string, numeroFactura: string, nif: string, fechaFactura: number): Promise<Factura[]> {
    const norm = (s: unknown) => String(s ?? '').toUpperCase().replace(/[\s.\-/]/g, '').replace(/^ES(?=[A-Z0-9]{9}$)/, '')
    const mes = String(fechaFactura).slice(0, 6)
    const delMes = await this.facturasDelMes(mes)
    return delMes.filter((f) => String(f.Serie) === serie && norm(f.NumeroFactura) === norm(numeroFactura) && norm(f.CifCliente) === norm(nif))
  }

  // ── Escribir ─────────────────────────────────────────────────────────────────
  async enviarAsiento(a: ApunteSimplificado): Promise<Apunte> {
    // D07a: Diez no admite más de 40 caracteres en la descripción (ni en la de cada línea).
    const r = await this.llamar('POST', '/api/apuntes/add', conTextosDiez(a))
    if (r.status !== 200) throw new ErrorDiez(`apuntes/add → ${r.status}`, r.status, r.json)
    const creado = r.json as Apunte
    // B01r26: lo que escribe Sumied, a los apuntes del mes ya leídos (para «nunca dos veces» en esta misma tanda).
    const mes = String(a.Fecha).slice(0, 6)
    const c = this.cache.meses.get(mes)
    if (c) c.filas = [...c.filas, { ...a, ...(creado ?? {}), Detalles: (creado as Apunte | null)?.Detalles ?? a.Detalles } as Apunte]
    return creado
  }
  /** FRC1 · Cambia un asiento que ya está, por su número. Solo en la base de pruebas (SOLO_EN_PRUEBAS). Los apuntes del mes se vuelven a leer. */
  async corregirAsiento(a: ApunteSimplificado & { Documento: number }): Promise<{ status: number; json: unknown }> {
    const r = await this.llamar('PUT', '/api/apuntes/update', conTextosDiez(a))
    this.cache.meses.delete(String(a.Fecha).slice(0, 6))
    return r
  }
  /** Alta de una subcuenta (SubCuentaCompleta: Codigo y Descripcion, las dos obligatorias). */
  async crearSubcuenta(sc: { Codigo: string; Descripcion: string }): Promise<unknown> {
    const r = await this.llamar('POST', '/api/subcuentas/add', sc)
    if (r.status !== 200) throw new ErrorDiez(`subcuentas/add → ${r.status}`, r.status, r.json)
    // B01r26: la nueva, a la lista ya leída.
    this.cache.subcuentas?.m.set(sc.Codigo.trim(), { ...sc })
    return r.json
  }
  /**
   * C04b R14 · Adjunta un documento (el PDF) a una factura que ya está en Diez:
   * POST /api/facturas/upload con DatosDocumento (Archivo en base64). Devuelve
   * el código y el cuerpo tal cual, sin lanzar: quien llama decide.
   */
  async adjuntarDocumentoFactura(d: { Ejercicio: string; Serie: string; Documento: number; NombreArchivo: string; Archivo: string }): Promise<{ status: number; json: unknown }> {
    return this.llamar('POST', '/api/facturas/upload', d)
  }
  /** C04b R14 · El documento de una factura (getfile): el código y el cuerpo tal cual. */
  async documentoDeFactura(ejercicio: string, serie: string, documento: number): Promise<{ status: number; json: unknown }> {
    return this.llamar('GET', `/api/facturas/getfile/${encodeURIComponent(ejercicio)}/${encodeURIComponent(serie)}/${documento}`)
  }
  async enviarFactura(fd: FacturaData): Promise<Factura> {
    // D07a: Diez rechaza `factura.Descripcion` de más de 40 caracteres; el mismo límite para los conceptos y la analítica.
    const r = await this.llamar('POST', '/api/facturas/add', conTextosDiez(fd))
    if (r.status !== 200) throw new ErrorDiez(`facturas/add → ${r.status}`, r.status, r.json)
    return r.json as Factura
  }
}

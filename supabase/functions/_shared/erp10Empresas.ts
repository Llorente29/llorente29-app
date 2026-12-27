// supabase/functions/_shared/erp10Empresas.ts
//
// E7b · LA LISTA DE EMPRESAS DEL DESPACHO EN ERP10 (API «DiezERP», apierp.diezsoftware.com, v1), SOLO LEYENDO.
//   · El login: POST /api/Auth/login con las cuatro claves (userName, password, clientId, clientSecret). Sin empresa: la
//     API de la lista es la del despacho, no la de una sociedad.
//   · Solo dos lecturas: GET /api/Company/getOwnCompany (el código del despacho, para «Probar») y GET
//     /api/Company/getCompanies (la lista). Nada más sale: ni /api/User (la API da los usuarios del despacho, y Sumied
//     no los lee: no se pide ni se guarda nada de ellos), ni expedientes, ni tiempos. Cualquier otra ruta PARA antes de
//     salir.
//   · getCompanies va por páginas con $skip y $orderby=codigo. La API no dice si $skip es la página o el número de
//     filas (DiezREC usa la página); se mira con la segunda llamada y se sigue con lo que sea. Lo repetido no cuenta dos
//     veces (por código).
//   · Lo que se lee se pasa a la forma corta (EmpresaErp10): código, NIF, nombre, nombre comercial, población, provincia,
//     alta, baja y lo que le lleva el despacho. NO se guardan la dirección, los teléfonos, los correos, la persona de
//     contacto ni el representante: la lista no los necesita (RGPD: lo justo).
// Sin dependencias de Deno: fetch se pasa desde fuera. Lo prueba tests/unit/modules/conta/e7b/erp10Empresas.test.ts.

export const BASE_DIEZERP = 'https://apierp.diezsoftware.com'
/** Como mucho, estas páginas (de las que da la API) en una lectura: con 1.000 empresas sobra. */
export const MAX_PAGINAS = 200

export interface ClavesDiezErp { client_id: string; client_secret: string; username: string; password: string }

export class FalloDiezErp extends Error {
  constructor(mensaje: string, readonly status: number | null = null) { super(mensaje) }
}

type Fila = Record<string, unknown>

/** La contabilidad que le lleva el despacho (tipoOpcionFiscal), en las palabras de los filtros de ERP10. */
export type Contabilidad = 'general' | 'directa' | 'modulos'

/** Una empresa de la lista de ERP10, en corto (lo que guarda Sumied). */
export interface EmpresaErp10 {
  codigo: string
  nif: string | null
  nombre: string | null
  comercial: string | null
  poblacion: string | null
  provincia: string | null
  /** AAAA-MM-DD, o null. */
  alta: string | null
  baja: string | null
  laboral: boolean
  /** Lleva la contabilidad (disponeOpcionFiscal) y de qué clase. */
  contabilidad: Contabilidad | null
  obligaciones: boolean
  renta: boolean
  facturacion: boolean
  /** La facturación es «de servicios» (tipoOpcionFacturacion 1); la otra es la gestión comercial. */
  facturacionServicios: boolean
}

const txt = (v: unknown) => (v === null || v === undefined ? null : String(v).trim() || null)
const si = (v: unknown) => v === true || v === 1 || (typeof v === 'string' && /^(true|1|s|si|sí|\*)$/i.test(v.trim()))

/** El NIF para casar: sin espacios, puntos ni guiones, en mayúscula. */
export const nifLimpio = (v: unknown): string | null => {
  const t = txt(v)
  return t ? t.replace(/[\s.-]/g, '').toUpperCase() || null : null
}

/**
 * Una fecha de ERP10 (entero): AAAAMMDD, como el resto de Diez; si no lo parece, días de Clarion (desde el 28/12/1800),
 * que es como la guardan sus programas. 0 o vacía: sin fecha. Sin claves aún no se ha visto una de verdad: si llega otra
 * cosa, null (no se inventa).
 */
export function fechaErp10(v: unknown): string | null {
  const n = typeof v === 'number' ? Math.trunc(v) : typeof v === 'string' && /^\d+$/.test(v.trim()) ? Number(v.trim()) : NaN
  if (!Number.isFinite(n) || n <= 0) return null
  const iso = (d: Date) => (Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10))
  if (n >= 19000101 && n <= 21001231) {
    const a = Math.floor(n / 10000), m = Math.floor(n / 100) % 100, d = n % 100
    const f = new Date(Date.UTC(a, m - 1, d))
    return f.getUTCMonth() === m - 1 && f.getUTCDate() === d ? iso(f) : null
  }
  // Clarion: el día 4 es el 01/01/1801. De 1900 a 2100: entre 36163 y 109211.
  if (n >= 36163 && n <= 109211) return iso(new Date(Date.UTC(1800, 11, 28) + n * 86_400_000))
  return null
}

/** De una fila de getCompanies a la forma corta. Sin código, null. */
export function empresaErp10(x: Fila): EmpresaErp10 | null {
  const c = typeof x.codigo === 'number' ? String(Math.trunc(x.codigo)) : txt(x.codigo)
  if (!c || !/^[0-9A-Za-z]{1,10}$/.test(c)) return null
  const fiscal = si(x.disponeOpcionFiscal)
  const tf = Number(x.tipoOpcionFiscal)
  const contabilidad: Contabilidad | null = !fiscal ? null : tf === 1 ? 'general' : tf === 2 || tf === 4 ? 'directa' : tf === 3 ? 'modulos' : null
  const facturacion = si(x.disponeOpcionFacturacion)
  return {
    codigo: c, nif: nifLimpio(x.nifCif), nombre: txt(x.nombre), comercial: txt(x.nombreComercial),
    poblacion: txt(x.poblacion), provincia: txt(x.provincia), alta: fechaErp10(x.fechaAlta), baja: fechaErp10(x.fechaBaja),
    laboral: si(x.disponeOpcionLaboral), contabilidad, obligaciones: si(x.disponeOpcionObligaciones), renta: si(x.disponeOpcionRenta),
    facturacion, facturacionServicios: facturacion && Number(x.tipoOpcionFacturacion) === 1,
  }
}

/** Las filas de una página: «datos» es una lista (la API la documenta como lista de listas: se aplana). */
export function filasDePagina(j: unknown): Fila[] {
  const datos = (j && typeof j === 'object' ? (j as Fila).datos : null)
  if (!Array.isArray(datos)) return []
  return datos.flat(2).filter((x): x is Fila => !!x && typeof x === 'object' && !Array.isArray(x))
}

const q = (o: Record<string, string | number>) => Object.entries(o).map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`).join('&')
export const rutaEmpresas = (skip: number) => `/api/Company/getCompanies?${q({ $orderby: 'codigo', $skip: skip })}`
export const RUTA_PROPIA = '/api/Company/getOwnCompany'

/** El motivo de un error de la API, en corto y sin nada de lo enviado. */
export function motivoDeError(j: unknown): string {
  if (typeof j === 'string') return j.slice(0, 200) || 'sin motivo'
  if (j && typeof j === 'object') {
    const o = j as Fila
    if (typeof o.title === 'string') return o.title.slice(0, 200)
    if (typeof o.message === 'string') return o.message.slice(0, 200)
    if (typeof o.statusCode === 'number') return `código ${o.statusCode}`
  }
  return 'sin motivo'
}

export interface Respuesta { status: number; json: unknown }

/** Cuando Cegid contesta una página (su servidor parado o caído) en vez de datos, la frase; si no, null. */
export function servidorCaido(r: Respuesta): string | null {
  return typeof r.json === 'string' && /^\s*</.test(r.json) ? `El servidor de Cegid no está disponible (${r.status}).` : null
}
export type Fetch = (url: string, init: { method: string; headers: Record<string, string>; body?: string }) => Promise<{ status: number; text(): Promise<string> }>

/** Lo que dice «Probar». */
export interface Probado { idCliente: string | null; despacho: number | null; empresas: number | null }

export class ClienteDiezErp {
  private token: string | null = null
  idCliente: string | null = null
  constructor(private readonly o: { claves: ClavesDiezErp; base?: string; fetch: Fetch }) {}

  /** Solo el login y las dos lecturas de la lista. */
  static puede(metodo: string, ruta: string): boolean {
    if (metodo === 'POST') return ruta === '/api/Auth/login'
    if (metodo !== 'GET') return false
    return ruta === RUTA_PROPIA || /^\/api\/Company\/getCompanies(\?|$)/.test(ruta)
  }

  private async llamar(metodo: 'GET' | 'POST', ruta: string, cuerpo?: Fila): Promise<Respuesta> {
    if (!ClienteDiezErp.puede(metodo, ruta)) throw new FalloDiezErp(`Sumied solo lee la lista de empresas de ERP10: ${metodo} ${ruta.split('?')[0]} no sale.`)
    const headers: Record<string, string> = { Accept: 'application/json' }
    if (cuerpo) headers['Content-Type'] = 'application/json'
    if (this.token && ruta !== '/api/Auth/login') headers.Authorization = `Bearer ${this.token}`
    const r = await this.o.fetch(`${this.o.base ?? BASE_DIEZERP}${ruta}`, { method: metodo, headers, body: cuerpo ? JSON.stringify(cuerpo) : undefined })
    const texto = await r.text()
    let json: unknown
    try { json = texto ? JSON.parse(texto) : null } catch { json = texto }
    // ERP10 a veces devuelve el JSON dentro de una cadena (doble codificación): se desenvuelve una vez.
    if (typeof json === 'string' && /^\s*[{[]/.test(json)) { try { json = JSON.parse(json) } catch { /* se queda como texto */ } }
    return { status: r.status, json }
  }

  /** El login. Nunca deja las claves en el error. */
  async entrar(): Promise<void> {
    const k = this.o.claves
    const r = await this.llamar('POST', '/api/Auth/login', { userName: k.username, password: k.password, clientId: k.client_id, clientSecret: k.client_secret })
    const tok = (r.json as Fila | null)?.auth_token
    if (r.status === 200 && typeof tok === 'string' && tok) { this.token = tok; this.idCliente = txt((r.json as Fila).id); return }
    const caido = servidorCaido(r)
    if (caido) throw new FalloDiezErp(caido, r.status)
    // Con un 200 el cuerpo trae el token: jamás se enseña.
    const porque = r.status === 200 ? 'ha contestado sin el token esperado (auth_token)' : r.status === 400 ? 'el usuario, la contraseña o las claves de Cegid no son correctos, o ese usuario no tiene acceso a la API'
      : motivoDeError(r.json)
    throw new FalloDiezErp(`ERP10 no ha dejado entrar (${r.status}): ${porque}.`, r.status)
  }

  /** GET con el token; con un 401 (caducado), vuelve a entrar una vez. */
  async get(ruta: string): Promise<Respuesta> {
    if (!this.token) await this.entrar()
    let r = await this.llamar('GET', ruta)
    if (r.status === 401) { this.token = null; await this.entrar(); r = await this.llamar('GET', ruta) }
    return r
  }

  private async pagina(skip: number): Promise<{ filas: Fila[]; total: number | null; paginas: number | null }> {
    const r = await this.get(rutaEmpresas(skip))
    if (r.status === 204) return { filas: [], total: 0, paginas: 0 }
    const caido = servidorCaido(r)
    if (caido) throw new FalloDiezErp(caido, r.status)
    if (r.status !== 200) throw new FalloDiezErp(`ERP10 no ha dado la lista de empresas (${r.status}): ${motivoDeError(r.json)}.`, r.status)
    const j = (r.json ?? {}) as Fila
    const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null)
    return { filas: filasDePagina(j), total: n(j.resultadosTotales), paginas: n(j.numeroDePaginas) }
  }

  /** «Probar»: entra, el código del despacho y cuántas empresas tiene la lista (una sola página). */
  async probar(): Promise<Probado> {
    await this.entrar()
    const p = await this.get(RUTA_PROPIA)
    const despacho = p.status === 200 && typeof p.json === 'number' ? p.json : p.status === 200 && Number.isFinite(Number(p.json)) ? Number(p.json) : null
    const una = await this.pagina(0)
    return { idCliente: this.idCliente, despacho, empresas: una.total ?? una.filas.length }
  }

  /**
   * La lista entera. $skip: se prueba como página (como DiezREC); si la segunda «página» empieza por la segunda fila de
   * la primera, es el número de filas y se sigue así. Para cuando una página no trae nada nuevo o se llega al total.
   */
  async lista(): Promise<{ empresas: EmpresaErp10[]; total: number | null; descartadas: number }> {
    const vistas = new Map<string, EmpresaErp10>()
    let descartadas = 0
    let leidas = 0
    const meter = (fs: Fila[]) => {
      let nuevas = 0
      leidas += fs.length
      for (const f of fs) {
        const e = empresaErp10(f)
        if (!e) { descartadas++; continue }
        if (!vistas.has(e.codigo)) { vistas.set(e.codigo, e); nuevas++ }
      }
      return nuevas
    }
    const p0 = await this.pagina(0)
    meter(p0.filas)
    const total = p0.total
    if (p0.filas.length === 0 || (total !== null && vistas.size + descartadas >= total)) return { empresas: [...vistas.values()], total, descartadas }
    const p1 = await this.pagina(1)
    const porFilas = p1.filas.length > 0 && p0.filas.length > 1 && empresaErp10(p1.filas[0])?.codigo === empresaErp10(p0.filas[1])?.codigo
    if (porFilas) {
      // $skip = filas ya leídas.
      meter(p1.filas)
      for (let k = 0; k < MAX_PAGINAS; k++) {
        if (total !== null && vistas.size + descartadas >= total) break
        const p = await this.pagina(vistas.size + descartadas)
        if (meter(p.filas) === 0) break
      }
    } else {
      if (meter(p1.filas) > 0) {
        // Manda el total, no numeroDePaginas: si viene corto, la última página se queda sin leer (23/12: 1.400
        // empresas justas y ninguna de los códigos 1411 a 1556, los clientes de 2026).
        for (let k = 2; k < MAX_PAGINAS; k++) {
          if (total !== null ? leidas >= total : p0.paginas !== null && k > p0.paginas) break
          const p = await this.pagina(k)
          if (meter(p.filas) === 0) break
        }
      }
    }
    // Media lista no se guarda: lo que falta saldría como «ya no está en ERP10».
    if (total !== null && leidas < total) throw new FalloDiezErp(`ERP10 dice que tiene ${total} empresas y solo ha dado ${leidas}: no se ha cambiado nada. Vuelve a intentarlo en un rato.`)
    return { empresas: [...vistas.values()], total, descartadas }
  }
}

/** La frase de «Probar» (regla 8: confirma con contenido). */
export function fraseProbado(p: Probado): string {
  const n = p.empresas === null ? 'no ha dicho cuántas empresas tiene' : `${new Intl.NumberFormat('es-ES').format(p.empresas)} ${p.empresas === 1 ? 'empresa' : 'empresas'} en la lista`
  return `Conectada con ERP10${p.despacho !== null ? ` (despacho ${p.despacho})` : ''}: ${n}.`
}

const miles = (n: number) => new Intl.NumberFormat('es-ES').format(n)

/** Lo que ha pasado al leer, en palabras. */
export function fraseLeida(r: Record<string, unknown>): string {
  const n = (k: string) => Number(r[k] ?? 0)
  const partes = [`${miles(n('total'))} ${n('total') === 1 ? 'empresa' : 'empresas'} en ERP10`]
  if (n('nuevas')) partes.push(`${miles(n('nuevas'))} ${n('nuevas') === 1 ? 'nueva' : 'nuevas'}`)
  if (n('cambiadas')) partes.push(`${miles(n('cambiadas'))} con cambios`)
  if (n('bajas')) partes.push(`${miles(n('bajas'))} de baja`)
  if (n('faltan')) partes.push(`${miles(n('faltan'))} que ya no están en ERP10 (no se borran)`)
  const rep = Array.isArray(r.codigo_repetido) ? (r.codigo_repetido as string[]) : []
  const repetidos = rep.length ? ` Sin poner ${rep.length === 1 ? 'el código' : 'los códigos'} ${rep.join(', ')}: otra empresa del despacho ya ${rep.length === 1 ? 'lo' : 'los'} tiene en Sumied.` : ''
  return `Lista leída de ERP10: ${partes.join(', ')}.${repetidos}`
}

// supabase/functions/_shared/erp10Laboral.ts
//
// LCN1 · EL LABORAL DE CEGID (API «DiezNOM», apinom.diezsoftware.com), SOLO LEYENDO.
//   · El login: POST /api/Auth/login con las cuatro claves y el codigoEmpresa. Cada empresa, su entrada y su token: por
//     eso el código va en el constructor. El token vuelve en auth_token.
//   · La API también escribe y borra (93 operaciones: tests/unit/modules/conta/lcn1/rutas-diezNom.txt). Aquí solo salen
//     ese POST y las lecturas de la lista blanca (puede()), comparando el camino ENTERO; cualquier otra PARA antes de salir.
//   · Con «Error 5 - Cliente no autorizado» no se reintenta: es Cegid quien tiene que dar permiso, no la contraseña.
//     Un 401 a media lectura (token caducado) vuelve a entrar una sola vez.
//   · Ningún error lleva claves, token ni texto de Cegid: solo el código de estado. Solo lo que contesta a una ENTRADA
//     fallida (sin datos de nadie, con las claves tapadas) queda en entradaFallida, para el registro del servidor.
// Sin dependencias de Deno: fetch se pasa desde fuera. Lo prueba tests/unit/modules/conta/lcn1/erp10Laboral.test.ts.
// SIN PROBAR contra Cegid (26/12): faltan las claves de laboral y Cegid niega los permisos nuevos.

import { servidorCaido, type ClavesDiezErp, type Fetch, type Respuesta } from './erp10Empresas.ts'

export const BASE_DIEZNOM = 'https://apinom.diezsoftware.com'
export const LOGIN = '/api/Auth/login'
export const SIN_PERMISO = 'Cegid no deja entrar a esta conexión. No es la contraseña: tiene que dar permiso Cegid.'

export class FalloDiezNom extends Error {
  constructor(mensaje: string, readonly status: number | null = null) { super(mensaje) }
}

type Fila = Record<string, unknown>
const N = '[0-9]+'
/** Las lecturas que pueden salir: el camino entero, sin la consulta. */
const LECTURAS: readonly RegExp[] = [
  '/api/Company/getEmpresa', '/api/Company/getListado',
  '/api/Employees/getEmpleados', '/api/Employees/getEmpleadosLITE', '/api/Employees/getEmpleado',
  `/api/WorkPlace/getListado/${N}`,
  `/api/Stats/GetResumenMovimientos/${N}/${N}`,
  `/api/Payroll/getListadoNominas/${N}/${N}/${N}`,
  `/api/Payroll/getNomina/${N}/${N}/${N}/${N}/${N}`,
  `/api/Payroll/getPDFNomina/${N}/${N}/${N}/${N}/${N}`,
].map((r) => new RegExp(`^${r}$`))

export const rutaEmpleadosLite = (empresa: number) => `/api/Employees/getEmpleadosLITE?empresa=${empresa}`

/** El código de la empresa como lo pide la API (un entero). Si no lo es, null. */
export function codigoDiezNom(codigo: unknown): number | null {
  const t = typeof codigo === 'string' ? codigo.trim() : typeof codigo === 'number' ? String(codigo) : ''
  if (!/^\d{1,9}$/.test(t)) return null
  return Number(t) > 0 ? Number(t) : null
}

const sinPermiso = (j: unknown) => /error\s*5\b|cliente no autorizado|invalid_client/i.test(typeof j === 'string' ? j : JSON.stringify(j ?? ''))

export class ClienteDiezNom {
  private token: string | null = null
  /** Lo que contestó Cegid a una entrada fallida, para el registro del servidor: sin claves. */
  entradaFallida: string | null = null
  constructor(private readonly o: { claves: ClavesDiezErp; codigoEmpresa: number; base?: string; fetch: Fetch }) {}

  static puede(metodo: string, ruta: string): boolean {
    const camino = ruta.split('?')[0]
    if (metodo === 'POST') return ruta === LOGIN
    if (metodo !== 'GET') return false
    return LECTURAS.some((r) => r.test(camino))
  }

  private async llamar(metodo: 'GET' | 'POST', ruta: string, cuerpo?: Fila): Promise<Respuesta> {
    if (!ClienteDiezNom.puede(metodo, ruta)) throw new FalloDiezNom(`Sumied solo lee del laboral de Cegid: ${metodo} ${ruta.split('?')[0]} no sale.`)
    const headers: Record<string, string> = { Accept: 'application/json' }
    if (cuerpo) headers['Content-Type'] = 'application/json'
    if (this.token && ruta !== LOGIN) headers.Authorization = `Bearer ${this.token}`
    const r = await this.o.fetch(`${this.o.base ?? BASE_DIEZNOM}${ruta}`, { method: metodo, headers, body: cuerpo ? JSON.stringify(cuerpo) : undefined })
    const texto = await r.text()
    let json: unknown
    try { json = texto ? JSON.parse(texto) : null } catch { json = texto }
    // Cegid a veces devuelve el JSON dentro de una cadena (doble codificación): se desenvuelve una vez.
    if (typeof json === 'string' && /^\s*[{[]/.test(json)) { try { json = JSON.parse(json) } catch { /* se queda como texto */ } }
    return { status: r.status, json }
  }

  /** Tapa las claves ANTES de recortar, para que no se escape un trozo. */
  private sinClaves(j: unknown): string {
    const k = this.o.claves
    return [k.client_secret, k.password, k.client_id, k.username]
      .reduce((s, v) => (v ? s.split(v).join('…') : s), typeof j === 'string' ? j : JSON.stringify(j ?? null))
      .slice(0, 1500)
  }

  /** El login: un solo intento. */
  async entrar(): Promise<void> {
    const k = this.o.claves
    this.token = null
    const r = await this.llamar('POST', LOGIN, { userName: k.username, password: k.password, clientId: k.client_id, clientSecret: k.client_secret, codigoEmpresa: this.o.codigoEmpresa })
    const tok = (r.json as Fila | null)?.auth_token
    if (r.status === 200 && typeof tok === 'string' && tok) { this.token = tok; return }
    // Con un 200 el cuerpo puede traer un token: jamás se enseña ni se apunta.
    if (r.status !== 200) this.entradaFallida = `${r.status} ${this.sinClaves(r.json)}`
    const caido = servidorCaido(r)
    if (caido) throw new FalloDiezNom(caido, r.status)
    if (r.status !== 200 && sinPermiso(r.json)) throw new FalloDiezNom(SIN_PERMISO, r.status)
    const porque = r.status === 200 ? 'ha contestado sin el token esperado (auth_token)'
      : r.status === 400 ? 'el usuario, la contraseña o las claves de Cegid no son correctos, o ese usuario no tiene acceso a esta empresa'
      : 'ha contestado con un error'
    throw new FalloDiezNom(`Cegid no ha dejado entrar (${r.status}): ${porque}.`, r.status)
  }

  /** GET con el token; con un 401 (caducado), vuelve a entrar una vez. */
  async get(ruta: string): Promise<Respuesta> {
    // La ruta se mira antes de entrar: algo que no puede salir no gasta ni el login.
    if (!ClienteDiezNom.puede('GET', ruta)) throw new FalloDiezNom(`Sumied solo lee del laboral de Cegid: GET ${ruta.split('?')[0]} no sale.`)
    if (!this.token) await this.entrar()
    let r = await this.llamar('GET', ruta)
    if (r.status === 401 && !sinPermiso(r.json)) { await this.entrar(); r = await this.llamar('GET', ruta) }
    if (r.status !== 200 && r.status !== 204) {
      const caido = servidorCaido(r)
      if (caido) throw new FalloDiezNom(caido, r.status)
      if (sinPermiso(r.json)) throw new FalloDiezNom(SIN_PERMISO, r.status)
      throw new FalloDiezNom(`Cegid no ha dado la lectura (${r.status}).`, r.status)
    }
    return r
  }

  /** «Probar»: entra y pide la lista corta de trabajadores. Solo se cuentan: nada de lo leído sale de aquí. */
  async probar(): Promise<{ trabajadores: number }> {
    await this.entrar()
    const r = await this.get(rutaEmpleadosLite(this.o.codigoEmpresa))
    if (r.status === 204) return { trabajadores: 0 }
    const j = (r.json ?? {}) as Fila
    if (typeof j.resultadosTotales === 'number' && Number.isFinite(j.resultadosTotales)) return { trabajadores: j.resultadosTotales }
    if (Array.isArray(j.datos)) return { trabajadores: j.datos.flat(2).filter(Boolean).length }
    throw new FalloDiezNom('Cegid ha contestado, pero no con una lista de trabajadores.', r.status)
  }
}

/** La frase de «Probar» (regla 8: confirma con contenido). */
export function fraseProbadoLaboral(codigo: number, nombre: string | null, trabajadores: number): string {
  const quien = nombre ? `${codigo} · ${nombre}` : String(codigo)
  const n = new Intl.NumberFormat('es-ES').format(trabajadores)
  return `Conectada con el laboral de Cegid: ${quien}, ${n} ${trabajadores === 1 ? 'trabajador' : 'trabajadores'}.`
}

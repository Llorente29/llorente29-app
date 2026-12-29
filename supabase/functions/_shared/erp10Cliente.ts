// supabase/functions/_shared/erp10Cliente.ts
//
// X10 (19/11) · ERP10 POR LA API, FASE 1: SOLO LEER. El ERP10 de un despacho
// (Cegid, apiCON: la misma API que Diez) visto desde Sumied, para comprobar que
// lo que ha salido queda igual sin subir un Excel.
//
// No es el cliente de Diez (_shared/diezCliente.ts) ni lo toca: Diez abre una
// base por empresa y su freno es el DataBaseName del token; ERP10 abre la base
// del DESPACHO, con empresas de otros clientes dentro, y su respuesta al token
// no trae DataBaseName. Aquí los frenos son otros:
//
//   1. La lista cerrada. Solo se entra con un código de empresa que esté en la
//      lista de la cuenta (las sociedades conectadas, cada una con el código que
//      teclea Julio). Uno que no esté, para ANTES de pedir el token. Sumied no
//      pide a Cegid la lista de empresas.
//   2. El NIF. Nada más entrar, GET /api/parametros (modelo Empresa, campo CIF:
//      Swagger del 19/11). Si no es el de la sociedad de Sumied, para y no lee
//      nada más; el token no se guarda. Se mira una vez por cliente, también con
//      un token guardado.
//   3. Solo GET (y POST /token), salvo que quien lo crea pida escribir (X10b, fase 2): entonces
//      también las tres rutas de ESCRITURAS (alta de subcuenta, alta de factura y su PDF), y
//      ninguna más. No hay DELETE en la API: lo que entra no se puede borrar por aquí.
//
// Cómo se entra (medido por Julio el 19/11, no se vuelve a descubrir): POST
// /token en formulario (en JSON contesta invalid_clientId), con grant_type
// password, client_id y client_secret del correo de Cegid, el usuario del
// despacho, el código que da el panel de QBO como password, nombre_bd (la base
// del despacho) y cod_empresa, OBLIGATORIO: sin él el token sale y cada lectura
// da 500 («Error al comprobar … si la empresa tiene Contabilidad…»). El token
// va por empresa.
//
// Lo prueba tests/conta/erp10/cliente.test.ts, contra un ERP10 simulado.

import { limitesMes } from './diezCliente.ts'

export const TAM_PAGINA = 200
export const MARGEN_RENOVAR_MS = 2 * 24 * 3600 * 1000
/** SOC5 · Si ERP10 niega la renovación, el token guardado se usa mientras le quede al menos esto. */
export const VIDA_MINIMA_MS = 30 * 60 * 1000
const MAX_INTENTOS = 3

/** Las frases de la pantalla (regla 8: el fallo, en palabras). */
export const FRASES = {
  claves: 'ERP10 no reconoce las claves',
  espera: 'ERP10 no da permisos nuevos a Sumied: se espera y se vuelve a intentar solo',
  sinCodigo: 'Falta el código de empresa',
  nif: 'El NIF de la empresa de ERP10 no es el de esta sociedad',
  fueraDeLaLista: 'Ese código de empresa no es de ninguna sociedad de esta cuenta: Sumied solo entra en las sociedades que tienes conectadas',
  sinNif: 'ERP10 no dice el NIF de la empresa abierta: Sumied no lee nada sin comprobarlo',
  sinNifSociedad: 'Esta sociedad no tiene NIF en Sumied: ponlo en su ficha antes de entrar en ERP10',
} as const

export type ClavesErp10 = { client_id: string; client_secret: string; username: string; password: string; grant_type?: string }
export type TokenGuardado = { token: string; expiresAt: string }
export interface AlmacenToken {
  leer(): Promise<TokenGuardado | null>
  guardar(token: string, expiresAt: string): Promise<void>
  /** La conexión queda caída y su token se borra. */
  caida(error: string): Promise<void>
  /** SOC5 · ERP10 ha negado la renovación y el token guardado sigue valiendo: se apunta, sin borrar nada. */
  renovacionNegada?(error: string): Promise<void>
  /** SOC5 · ERP10 acaba de negar entradas: ahora no se le pide otra (con cientos de sociedades sería llamar a la puerta sin parar). */
  noInsistir?(): Promise<boolean>
}
/**
 * Una sociedad de la lista cerrada: su código en ERP10 y su NIF en Sumied. X38 · `pruebas`: el código es el de la empresa de
 * pruebas del despacho (otro NIF): el NIF se mira y se dice, pero no para.
 */
export type EmpresaDeLaLista = { companyId: string; codEmpresa: string; nif: string | null; pruebas?: boolean }

export type ConfigErp10 = {
  base: string
  /** La base del despacho (nombre_bd). */
  nombreBd: string
  claves: ClavesErp10
  /** La lista cerrada: las sociedades de la cuenta conectadas a ERP10, con su código. */
  lista: readonly EmpresaDeLaLista[]
  /** El código de la empresa en la que se entra. */
  codEmpresa: string
  almacen: AlmacenToken
  /** X10b · Escribir (las rutas de ESCRITURAS). Sin esto, solo se lee. */
  escribir?: boolean
  /**
   * ALT1 · Modo alta: se entra en una empresa que aún no está en Sumied. No hace falta su NIF en la lista: se toma el CIF de
   * /api/parametros como el de la empresa, sin comparar. Solo GET (`escribir` queda en falso, diga lo que diga).
   */
  alta?: boolean
  fetch?: typeof fetch
  ahora?: () => number
  pausaMs?: number
}

export class FrenoErp10 extends Error {
  constructor(m: string) { super(m); this.name = 'FrenoErp10' }
}
export class ErrorErp10 extends Error {
  readonly status: number
  constructor(m: string, status: number) { super(m); this.name = 'ErrorErp10'; this.status = status }
}

export type DetalleApunte = { Cuenta?: string; Debe?: number; Haber?: number; Fecha?: number }
export type Apunte = { Ejercicio?: string; Serie?: string; Documento?: number; TipoAsiento?: number; Fecha?: number; Detalles?: DetalleApunte[] }
type Paginada<T> = { Datos: T[]; ResultadosTotales?: number }

/** El código de empresa, como número entero sin ceros delante (cod_empresa es int32). */
export function codigoLimpio(x: unknown): string {
  const t = String(x ?? '').trim()
  if (!/^\d{1,9}$/.test(t)) return ''
  return String(Number(t))
}
/** Un NIF comparable: sin espacios, guiones ni puntos, sin «ES» delante, en mayúsculas. */
export function nifLimpio(x: unknown): string {
  const t = String(x ?? '').toUpperCase().replace(/[^0-9A-Z]/g, '')
  return t.startsWith('ES') && t.length > 9 ? t.slice(2) : t
}
/** «…terminado en 678»: lo que se enseña del NIF (nunca entero en un registro). */
export const finalDelNif = (nif: string) => nifLimpio(nif).slice(-3)

/** El token se guarda con la empresa que abrió: uno de otra empresa no se usa. */
const PREFIJO = 'erp10-emp:'
export const tokenConLaEmpresa = (cod: string, token: string) => `${PREFIJO}${codigoLimpio(cod)}|${token}`
export function tokenDeLaEmpresa(guardado: string): { cod: string; token: string } | null {
  if (!guardado.startsWith(PREFIJO)) return null
  const i = guardado.indexOf('|')
  if (i < 0) return null
  const cod = guardado.slice(PREFIJO.length, i)
  const token = guardado.slice(i + 1)
  return cod && token ? { cod, token } : null
}

/** X10b · Las únicas rutas que se escriben, y con qué método. */
// X10d: y el alta de asiento (/api/apuntes/add, ApunteSimplificado).
// SYN2b (18/12): el alta de una recibida de estimación y su PDF. SYN3 (18/12): el cambio (PUT) de una emitida y de una recibida
// de estimación que ya están en ERP10 (la API no tiene DELETE: lo que entra se corrige, no se borra).
const ESCRITURAS: Record<string, 'POST' | 'PUT'> = {
  '/api/subcuentas/add': 'POST', '/api/facturas/add': 'POST', '/api/facturas/upload': 'POST', '/api/apuntes/add': 'POST',
  // FRC2 (26/12, medido en la C0009 con el sí de Julio): corregir el asiento que ERP10 ha hecho mal de una factura que acaba de mandar Sumied.
  '/api/apuntes/update': 'PUT',
  '/api/facturasestimaciones/add/emitida': 'POST', '/api/facturasestimaciones/uploademitida': 'POST',
  '/api/facturasestimaciones/add/recibida': 'POST', '/api/facturasestimaciones/uploadrecibida': 'POST',
  '/api/facturasestimaciones/update/emitida': 'PUT', '/api/facturasestimaciones/update/recibida': 'PUT',
  // API3 (19/12): otros ingresos y otros gastos, y bienes de inversión (inmovilizados). Sin DELETE ni PUT: lo que entra no se borra.
  '/api/otros/add/ingreso': 'POST', '/api/otros/add/gasto': 'POST', '/api/facturasestimaciones/add/inmovilizado': 'POST',
}

/** FRC2 · Ningún asiento de antes de este día se corrige en ERP10. */
export const CORRIGE_DESDE = 20261001

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms))
const esLocal = (b: string) => /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(b)
const q = (o: Record<string, string | number>) => Object.entries(o).map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`).join('&')

/** AAAAMMDD de un día ISO (AAAA-MM-DD). */
export const aaaammdd = (iso: string) => Number(iso.slice(0, 10).replace(/-/g, ''))

/** El CIF de lo que devuelve /api/parametros (un objeto Empresa, una lista o algo envuelto). */
export function cifDeParametros(j: unknown): string | null {
  const mira = (o: unknown, prof = 0): string | null => {
    if (!o || typeof o !== 'object' || prof > 3) return null
    if (Array.isArray(o)) { for (const x of o) { const r = mira(x, prof + 1); if (r) return r } return null }
    const r = o as Record<string, unknown>
    for (const k of Object.keys(r)) if (/^(cif|nif)$/i.test(k) && typeof r[k] === 'string' && String(r[k]).trim()) return String(r[k])
    for (const k of Object.keys(r)) { const x = mira(r[k], prof + 1); if (x) return x }
    return null
  }
  return mira(j)
}

/** X38 · El nombre de la empresa en /api/parametros (modelo Empresa del Swagger: NombreComercial y NombreFiscal). */
export function nombreDeParametros(j: unknown): string | null {
  const o = (Array.isArray(j) ? j[0] : j) as Record<string, unknown> | null
  if (!o || typeof o !== 'object') return null
  const n = [o.NombreComercial, o.NombreFiscal].map((x) => String(x ?? '').trim()).find(Boolean)
  return n ? n.slice(0, 80) : null
}

/**
 * X38 · Lo que dice ERP10 de una factura con su asiento, para compararlo con lo que manda Sumied: los campos de la
 * retención, la serie, los tipos, los totales y cómo cuadran, y las cuentas del asiento con su lado. Sin nombres ni NIF.
 */
export function facturaEnTexto(f: Record<string, unknown> | null, a: Apunte | null, pasos: readonly string[] = []): string {
  const noLeido = pasos.length ? ['Lo que no se ha podido leer:', ...pasos.map((p) => `  ${p}`)] : []
  if (!f) {
    const sinFactura = ['ERP10 no da ninguna factura con ese asiento.', ...noLeido]
    if (a?.Detalles?.length) {
      sinFactura.push('Su asiento:')
      for (const l of a.Detalles) sinFactura.push(`  ${String(l.Cuenta ?? '').trim()} · debe ${Number(l.Debe ?? 0)} · haber ${Number(l.Haber ?? 0)}`)
    }
    return sinFactura.join('\n')
  }
  const n = (x: unknown) => Number(x ?? 0)
  const bases = [1, 2, 3, 4, 5, 6, 7, 8].reduce((t, i) => t + n(f[`BaseImponible${i}`]), 0)
  const cuotas = [1, 2, 3, 4, 5, 6, 7, 8].reduce((t, i) => t + n(f[`CuotaIVA${i}`]), 0)
  const r2 = (x: number) => Math.round(x * 100) / 100
  const lineas = [
    `Ejercicio ${f.Ejercicio ?? '—'} · Serie ${f.Serie ?? '—'} · Documento ${f.Documento ?? '—'}`,
    `TipoAsiento ${f.TipoAsiento ?? '—'} · TipoFactura ${f.TipoFactura ?? '—'} · ClaveTipoFactura ${f.ClaveTipoFactura ?? '—'}`,
    `TipoRetencion ${f.TipoRetencion ?? '—'} · BaseRetencion ${f.BaseRetencion ?? '—'} · PorcentajeRetencion ${f.PorcentajeRetencion ?? '—'} · CuotaRetencion ${f.CuotaRetencion ?? '—'}`,
    `Bases ${r2(bases)} · Cuotas ${r2(cuotas)} · TotalFactura ${f.TotalFactura ?? '—'} · TotalGastosIngresos ${f.TotalGastosIngresos ?? '—'}`,
    `TotalFactura = bases + cuotas − retención: ${r2(bases + cuotas - n(f.CuotaRetencion)) === r2(n(f.TotalFactura)) ? 'sí' : 'no'} · = bases + cuotas: ${r2(bases + cuotas) === r2(n(f.TotalFactura)) ? 'sí' : 'no'}`,
  ]
  // A28 · Todo lo demás que trae la factura con valor (para ver cómo marca ERP10 una inversión del sujeto pasivo: su tipo de
  // operación, sus claves del SII, la fecha de operación…), menos lo que identifica a alguien (nombres, NIF, señas, textos).
  const otros = Object.entries(f)
    .filter(([k, v]) => !YA_DICHOS.test(k) && !QUE_IDENTIFICA.test(k) && v !== null && v !== undefined && v !== '' && typeof v !== 'object')
    .map(([k, v]) => `${k} ${v}`)
  if (otros.length) lineas.push(`Más campos con valor: ${otros.join(' · ')}`)
  const propios = Array.isArray(f.Apuntes) ? f.Apuntes as Record<string, unknown>[] : []
  if (propios.length) lineas.push(`Sus Apuntes (de la factura): ${propios.map((x) => `${String(x.Cuenta ?? '').trim()} ${n(x.Importe)}`).join(' · ')}`)
  const listas = Object.entries(f).filter(([k, v]) => k !== 'Apuntes' && Array.isArray(v) && v.length).map(([k, v]) => `${k} (${(v as unknown[]).length})`)
  if (listas.length) lineas.push(`Más listas: ${listas.join(' · ')}`)
  if (a?.Detalles?.length) {
    lineas.push('Su asiento:')
    for (const l of a.Detalles) lineas.push(`  ${String(l.Cuenta ?? '').trim()} · debe ${n(l.Debe)} · haber ${n(l.Haber)}`)
  } else lineas.push('Su asiento: ERP10 no lo da.')
  lineas.push(...noLeido)
  return lineas.join('\n')
}
/** A28 · Los campos que el texto ya dice arriba. */
const YA_DICHOS = /^(Ejercicio|Serie|Documento|TipoAsiento|TipoFactura|ClaveTipoFactura|TipoRetencion|BaseRetencion|PorcentajeRetencion|CuotaRetencion|TotalFactura|TotalGastosIngresos|BaseImponible\d|CuotaIVA\d)$/
/** A28 · Lo que identifica a alguien o es texto libre: no sale en «Mirar» (se pega tal cual en un chat o un PR). */
const QUE_IDENTIFICA = /nombre|cif|nif|direcc|domicil|poblac|provinc|postal|pais|mail|telef|movil|fax|iban|banco|descrip|concepto|observ|texto|archivo|numerofactura|referencia|contacto|web|razon/i

/** ¿Es el 500 de «sin cod_empresa» (medido el 19/11)? */
const esSinEmpresa = (txt: string) => /error al comprobar/i.test(txt) && /empresa/i.test(txt)

/** ¿ERP10 dice que no valen las claves? (OAuth: invalid_grant, invalid_client…). Un 400 que no lo dice es un fallo suyo. */
const deLasClaves = (txt: string) => /invalid_(grant|client|clientid)/i.test(txt)

/**
 * SOC4 (26/12) · Lo que contesta ERP10 al negar la entrada, para el registro de la función: su código y su frase, sin las claves con las que se ha
 * entrado ni nada que parezca un correo o un número largo. Sin esto, «no reconoce las claves» no distingue una contraseña cambiada de un usuario
 * bloqueado o de un acceso caducado.
 */
export function negativaDeEntrada(status: number, json: unknown, claves: ClavesErp10): string {
  const j = (json ?? {}) as Record<string, unknown>
  let t = [j.error, j.error_description].filter((x) => typeof x === 'string' && x).join(': ').slice(0, 300)
  for (const c of [claves.client_id, claves.client_secret, claves.username, claves.password]) if (c) t = t.split(c).join('***')
  t = t.replace(/[^\s(),]+@[^\s(),]+/g, '***').replace(/\d{5,}/g, '***').replace(/\s+/g, ' ').trim()
  return `erp10 · no deja entrar (${status})${t ? `: ${t}` : ', sin decir por qué'}`
}

export class ClienteErp10 {
  private readonly base: string
  private readonly f: typeof fetch
  private readonly ahora: () => number
  private readonly cfg: ConfigErp10
  private readonly empresa: EmpresaDeLaLista
  private token: string | null = null
  private nifVisto: string | null = null
  /** A20u · Las subcuentas que ya se sabe que tiene ERP10 (vistas o dadas de alta en esta conexión). */
  private readonly subcuentasVistas = new Set<string>()
  /** X38 · El nombre de la empresa abierta, el que dice ERP10 (/api/parametros: NombreComercial o NombreFiscal). */
  private nombreVisto: string | null = null
  /** X38 · En la empresa de pruebas: el NIF de ERP10 no es el de la sociedad (no para; se dice). */
  private nifDistinto = false
  readonly metrica = { peticiones: 0 }

  constructor(cfg: ConfigErp10) {
    this.cfg = cfg.alta ? { ...cfg, escribir: false } : cfg
    const cod = codigoLimpio(cfg.codEmpresa)
    if (!String(cfg.codEmpresa ?? '').trim()) throw new FrenoErp10(FRASES.sinCodigo)
    // 1. La lista cerrada, antes de nada (antes de pedir el token).
    const e = cfg.alta ? { companyId: '', codEmpresa: cod, nif: null } : cod ? cfg.lista.find((x) => codigoLimpio(x.codEmpresa) === cod) : undefined
    if (!e) throw new FrenoErp10(FRASES.fueraDeLaLista)
    if (!cfg.alta && !nifLimpio(e.nif)) throw new FrenoErp10(FRASES.sinNifSociedad)
    if (cfg.alta && !cod) throw new FrenoErp10(FRASES.sinCodigo)
    this.empresa = { ...e, codEmpresa: cod }
    if (!String(cfg.nombreBd ?? '').trim()) throw new FrenoErp10('Falta la base del despacho en las claves de ERP10')
    const b = String(cfg.base ?? '').replace(/\/$/, '')
    if (!b.startsWith('https://') && !esLocal(b)) throw new FrenoErp10('sin https no sale nada')
    this.base = b
    this.f = cfg.fetch ?? fetch
    this.ahora = cfg.ahora ?? Date.now
  }

  get codEmpresa() { return this.empresa.codEmpresa }
  get companyId() { return this.empresa.companyId }

  private async llamar(metodo: 'GET' | 'POST' | 'PUT', ruta: string, form?: Record<string, string>, cuerpo?: unknown, ms = 90_000, binario = false): Promise<{ status: number; json: unknown; txt: string; bytes?: Uint8Array }> {
    const camino = ruta.split('?')[0]
    const esEntrar = metodo === 'POST' && camino === '/token'
    // 3. Solo leer, salvo las rutas de ESCRITURAS cuando se ha pedido escribir.
    if (metodo !== 'GET' && !esEntrar) {
      if (!this.cfg.escribir) throw new FrenoErp10(`${metodo} ${camino}: en esta fase Sumied no escribe nada en ERP10`)
      if (ESCRITURAS[camino] !== metodo) throw new FrenoErp10(`${metodo} ${camino} no está en la lista de lo que Sumied escribe en ERP10`)
    }
    if (!camino.startsWith('/api/') && !esEntrar) throw new FrenoErp10(`ruta ${camino} fuera de /api`)
    const cab: Record<string, string> = { accept: 'application/json' }
    let body: string | undefined
    if (form) { cab['content-type'] = 'application/x-www-form-urlencoded'; body = new URLSearchParams(form).toString() }
    else if (cuerpo !== undefined) { cab['content-type'] = 'application/json'; body = JSON.stringify(cuerpo) }
    if (!esEntrar) cab.authorization = `Bearer ${await this.asegurarToken()}`
    const inicio = this.ahora()
    for (let intento = 1; ; intento++) {
      if (this.cfg.pausaMs) await espera(this.cfg.pausaMs)
      this.metrica.peticiones++
      const r = await this.f(this.base + ruta, { method: metodo, headers: cab, body, redirect: 'manual', signal: AbortSignal.timeout(ms) })
      if (r.status >= 300 && r.status < 400) throw new FrenoErp10(`${metodo} ${camino} redirige (${r.status}); no se sigue`)
      if (r.status === 429 && metodo === 'GET' && intento < MAX_INTENTOS) {
        await r.arrayBuffer().catch(() => null)
        await espera(5000 * intento)
        continue
      }
      // ALT4b · Un PDF (getfile) llega en bruto: leído como texto se estropea; con `binario` se guardan los bytes tal cual.
      const bytes = binario && r.status === 200 ? new Uint8Array(await r.arrayBuffer()) : undefined
      const txt = bytes ? '' : await r.text()
      // Un 500 pasajero de una lectura se repite; el de «sin empresa» y el de «no existe el contenedor», no.
      if (r.status >= 500 && metodo === 'GET' && intento < MAX_INTENTOS && this.ahora() - inicio < Math.min(60_000, ms / 2) && !esSinEmpresa(txt) && !/container does not exist/i.test(txt)) {
        await espera(2000 * intento)
        continue
      }
      if (bytes) return { status: r.status, json: null, txt, bytes }
      let json: unknown
      try { json = txt ? JSON.parse(txt) : null } catch { json = txt }
      return { status: r.status, json, txt }
    }
  }

  /**
   * Entra en la empresa de la lista. Las claves nunca salen en un mensaje. LOTE22 (22/12, medido en el 196): a ratos ERP10 contesta un 400 al
   * entrar que NO dice que las claves no valgan, y al momento abre. Ese 400 se repite (hasta 3 veces); si sigue, es un fallo de ERP10, no de
   * las claves. El que dice «invalid_grant / invalid_client» (o un 401) sí es de las claves, a la primera.
   */
  async entrar(): Promise<TokenGuardado> {
    const c = this.cfg.claves
    const form = {
      grant_type: c.grant_type ?? 'password', client_id: c.client_id, client_secret: c.client_secret,
      username: c.username, password: c.password, nombre_bd: this.cfg.nombreBd.trim(), cod_empresa: this.empresa.codEmpresa,
    }
    let r = await this.llamar('POST', '/token', form)
    for (let intento = 1; intento < MAX_INTENTOS && r.status === 400 && !deLasClaves(r.txt); intento++) {
      await espera(2000 * intento)
      r = await this.llamar('POST', '/token', form)
    }
    const j = (r.json ?? {}) as Record<string, unknown>
    if (r.status !== 200 || typeof j.access_token !== 'string') {
      console.warn(negativaDeEntrada(r.status, r.json, c))
      const motivo = String(j.error_description ?? j.error ?? '').slice(0, 120)
      if (r.status === 401 || deLasClaves(r.txt)) throw new FrenoErp10(FRASES.claves)
      throw new ErrorErp10(`ERP10 no deja entrar (${r.status})${motivo ? `: ${motivo}` : ''}`, r.status)
    }
    const segundos = Number(j.expires_in) || 0
    return { token: j.access_token, expiresAt: new Date(this.ahora() + segundos * 1000).toISOString() }
  }

  /** 2. El NIF de la empresa abierta contra el de la sociedad. Si no coincide, para. */
  private async comprobarNif(token: string): Promise<void> {
    if (this.nifVisto) return
    this.token = token
    const r = await this.llamar('GET', '/api/parametros')
    if (r.status >= 500 && esSinEmpresa(r.txt)) throw new FrenoErp10(FRASES.sinCodigo)
    if (r.status === 401) throw new FrenoErp10(FRASES.claves)
    if (r.status !== 200) throw new ErrorErp10(`ERP10 no contesta a qué empresa ha abierto (${r.status})`, r.status)
    const cif = cifDeParametros(r.json)
    if (!cif || !nifLimpio(cif)) throw new FrenoErp10(FRASES.sinNif)
    // X38 · En la empresa de pruebas del despacho el NIF es otro: no para, y se dice (empresaAbierta).
    this.nifDistinto = !this.cfg.alta && nifLimpio(cif) !== nifLimpio(this.empresa.nif)
    if (this.nifDistinto && !this.empresa.pruebas) throw new FrenoErp10(FRASES.nif)
    this.nifVisto = nifLimpio(cif)
    this.nombreVisto = nombreDeParametros(r.json)
  }

  /**
   * El token vigente de ESTA empresa, con el NIF comprobado. Uno guardado de otra
   * empresa, o que caduca en menos de 2 días, no vale: se entra de nuevo. Si el NIF
   * no coincide, el token nuevo no se guarda.
   *
   * SOC5 (26/12) · ERP10 dejó de dar tokens nuevos («Error 5 - Cliente no autorizado») con los guardados aún buenos. Si al
   * renovar no deja entrar, se sigue con el guardado hasta que caduque, sin borrarlo. Y si acaba de negar entradas (noInsistir),
   * no se le pide otra: con el guardado bueno se sigue; sin él, para aquí, sin contarlo como otra negativa.
   */
  async asegurarToken(): Promise<string> {
    if (this.token && this.nifVisto) return this.token
    if (this.token) return this.token // dentro de comprobarNif
    const g = await this.cfg.almacen.leer()
    const deLaEmpresa = g ? tokenDeLaEmpresa(g.token) : null
    const guardado = g && deLaEmpresa && deLaEmpresa.cod === this.empresa.codEmpresa ? deLaEmpresa.token : null
    const leQueda = g && guardado ? Date.parse(g.expiresAt) - this.ahora() : 0
    const conElGuardado = async (token: string) => {
      try { await this.comprobarNif(token) } catch (e) { this.token = null; throw e }
      return token
    }
    if (guardado && leQueda > MARGEN_RENOVAR_MS) return conElGuardado(guardado)
    const sigueValiendo = leQueda > VIDA_MINIMA_MS ? guardado : null
    if (await this.cfg.almacen.noInsistir?.()) {
      if (sigueValiendo) return conElGuardado(sigueValiendo)
      // El suyo acaba de caducar: queda caída, para que las colas la dejen esperando en vez de gastar sus intentos.
      if (g) await this.cfg.almacen.caida(FRASES.espera)
      throw new FrenoErp10(FRASES.espera)
    }
    let n: TokenGuardado
    try { n = await this.entrar() } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      if (sigueValiendo) {
        await this.cfg.almacen.renovacionNegada?.(msg)
        return conElGuardado(sigueValiendo)
      }
      await this.cfg.almacen.caida(msg)
      throw e
    }
    try { await this.comprobarNif(n.token) } catch (e) {
      this.token = null
      await this.cfg.almacen.caida(e instanceof Error ? e.message : String(e))
      throw e
    }
    await this.cfg.almacen.guardar(tokenConLaEmpresa(this.empresa.codEmpresa, n.token), n.expiresAt)
    return n.token
  }

  /** X38 · La empresa de ERP10 en la que se entra: su código y su nombre (el de ERP10; null si no lo dice). Entra y comprueba el NIF. */
  async empresaAbierta(): Promise<{ codigo: string; nombre: string | null; pruebas: boolean; nifDistinto: boolean }> {
    await this.asegurarToken()
    if (this.nombreVisto === null || !this.nifVisto) {
      // Con un token guardado no se ha pasado por comprobarNif en esta llamada: se lee lo que dice ERP10.
      const r = await this.get<unknown>('/api/parametros')
      if (r.status === 200) {
        this.nombreVisto = nombreDeParametros(r.json)
        const cif = cifDeParametros(r.json)
        if (cif && !this.cfg.alta) this.nifDistinto = nifLimpio(cif) !== nifLimpio(this.empresa.nif)
      }
    }
    return { codigo: this.empresa.codEmpresa, nombre: this.nombreVisto, pruebas: this.empresa.pruebas === true, nifDistinto: this.nifDistinto }
  }

  /** X38 · Los códigos de las series de la empresa (GET /api/series). Null si ERP10 no las da. */
  async series(): Promise<string[] | null> {
    const r = await this.get<unknown>(`/api/series?${q({ $top: TAM_PAGINA, $skip: 0 })}`)
    if (r.status !== 200) return null
    const j = r.json as Paginada<Record<string, unknown>> | Record<string, unknown>[] | null
    const d = Array.isArray(j) ? j : j?.Datos
    if (!Array.isArray(d)) return null
    return d.map((x) => String(x?.Codigo ?? '').trim()).filter(Boolean)
  }

  /**
   * X38 · Una factura que ya está en ERP10, por su asiento (ejercicio, serie y documento), y las líneas de su asiento: para
   * comparar cómo guarda ERP10 una factura metida a mano. SOLO LEE.
   *
   * A28 (05/12) · Nunca se queda colgada ni falla entera. Con la 2026/2/372 de QBO (una inversión del sujeto pasivo) una de las
   * dos lecturas no contestaba: el fetch esperaba 90 s, saltaba «Signal timed out», la función daba 502 a los 91 s y la
   * pantalla no enseñaba nada. Ahora: las dos a la vez, cada una con su tope (`ms`); la que no contesta, por otro camino (la
   * factura, en el listado filtrado por su serie y documento; el asiento, en los apuntes de su día); y lo que no se ha podido
   * leer se dice en `pasos`, con el resto.
   */
  async facturaConSuAsiento(ejercicio: string, serie: string, documento: number, o: { ms?: number } = {}): Promise<{ factura: Record<string, unknown> | null; asiento: Apunte | null; status: number; pasos: string[] }> {
    const ms = o.ms ?? 25_000
    const seg = Math.round(ms / 1000)
    const ruta = `${encodeURIComponent(ejercicio)}/${encodeURIComponent(serie)}/${documento}`
    const una = (j: unknown) => { const x = (Array.isArray(j) ? j[0] : j) as Record<string, unknown> | null; return x && typeof x === 'object' ? x : null }
    const filas = (j: unknown) => { const d = Array.isArray(j) ? j : (j as Paginada<Record<string, unknown>> | null)?.Datos; return Array.isArray(d) ? d : [] }
    const esSuyo = (x: Record<string, unknown>) => String(x.Serie ?? '').trim() === serie && Number(x.Documento) === documento && (x.Ejercicio == null || String(x.Ejercicio).trim() === ejercicio)
    const pasos: string[] = []
    const intento = async (que: string, camino: string, r: Promise<{ status: number; json: unknown }>) => {
      const t0 = this.ahora()
      try {
        const x = await r
        if (x.status !== 200) pasos.push(`${que} (${camino}): ERP10 contesta ${x.status}.`)
        return x
      } catch (e) {
        const n = e instanceof Error ? e.name : ''
        pasos.push(n === 'TimeoutError' || n === 'AbortError' ? `${que} (${camino}): ERP10 no contesta en ${seg} s.` : `${que} (${camino}): ${e instanceof Error ? e.message : String(e)}`.slice(0, 200))
        if (e instanceof FrenoErp10) throw e
        return { status: 0, json: null, ms: this.ahora() - t0 }
      }
    }
    await this.asegurarToken()
    const [f, a] = await Promise.all([
      intento('La factura', '/api/facturas/factura', this.get<unknown>(`/api/facturas/factura/${ruta}`, ms)),
      intento('El asiento', '/api/apuntes/asiento', this.get<unknown>(`/api/apuntes/asiento/${ruta}`, ms)),
    ])
    let factura = f.status === 200 ? una(f.json) : null
    let asiento = a.status === 200 ? una(a.json) as Apunte | null : null
    if (!factura) {
      const filtro = q({ $filter: `Serie eq '${serie.replace(/'/g, '')}' and Documento eq ${documento}`, $top: 20, $skip: 0 })
      const x = await intento('La factura, en el listado', '/api/facturas?$filter', this.get<unknown>(`/api/facturas?${filtro}`, ms))
      factura = x.status === 200 ? filas(x.json).find(esSuyo) ?? null : null
      if (x.status === 200 && !factura) pasos.push('La factura, en el listado (/api/facturas?$filter): no está.')
    }
    const dia = Number(factura?.Fecha ?? 0)
    if (!asiento && dia > 19000000) {
      const d = String(dia)
      const filtro = q({ $filter: `Fecha ge ${d} and Fecha le ${d}`, $top: TAM_PAGINA, $skip: 0 })
      const x = await intento('El asiento, en los apuntes de su día', '/api/apuntes?$filter=Fecha', this.get<unknown>(`/api/apuntes?${filtro}`, ms))
      asiento = x.status === 200 ? (filas(x.json).find(esSuyo) as Apunte | undefined) ?? null : null
      if (x.status === 200 && !asiento) pasos.push(`El asiento, en los apuntes de su día (${d}): no está en la primera página.`)
    }
    return { status: f.status, factura, asiento, pasos }
  }

  /** Entra y comprueba el NIF; devuelve el NIF visto (para decir «terminado en …»). */
  async probar(): Promise<string> {
    await this.asegurarToken()
    return this.nifVisto ?? ''
  }

  /** `ms`: A28 · lo más que se espera a ERP10 en esta lectura (por defecto, 90 s). */
  async get<T>(ruta: string, ms?: number): Promise<{ status: number; json: T; txt: string }> {
    await this.asegurarToken()
    const r = await this.llamar('GET', ruta, undefined, undefined, ms)
    if (r.status >= 500 && esSinEmpresa(r.txt)) throw new FrenoErp10(FRASES.sinCodigo)
    return r as { status: number; json: T; txt: string }
  }
  private async leer<T>(ruta: string): Promise<T> {
    const r = await this.get<T>(ruta)
    if (r.status !== 200) throw new ErrorErp10(`ERP10 contesta ${r.status} al leer ${ruta.split('?')[0]}`, r.status)
    return r.json
  }

  /** Todas las filas de un listado paginado ($top, $skip por página), como el de Diez. */
  async todas<T>(ruta: string, tam = TAM_PAGINA, estricto = false): Promise<T[]> {
    const sep = ruta.includes('?') ? '&' : '?'
    const filas: T[] = []
    const vistas = new Set<string>()
    let total: number | null = null
    for (let pag = 0; pag < 5000; pag++) {
      const j = await this.leer<Paginada<T> | T[]>(`${ruta}${sep}${q({ $top: tam, $skip: pag })}`)
      const d = Array.isArray(j) ? j : j?.Datos
      if (!Array.isArray(d)) throw new ErrorErp10(`${ruta.split('?')[0]}: forma inesperada`, 200)
      if (!Array.isArray(j) && typeof j.ResultadosTotales === 'number') total = j.ResultadosTotales
      if (d.length === 0) break
      const primero = JSON.stringify(d[0])
      if (vistas.has(primero)) { if (estricto) throw new ErrorErp10(`${ruta.split('?')[0]}: ERP10 vuelve a dar una página ya leída`, 200); break }
      vistas.add(primero)
      filas.push(...d)
      if (total != null ? filas.length >= total : d.length < tam) break
    }
    if (estricto && total == null) throw new ErrorErp10(`${ruta.split('?')[0]}: ERP10 no dice cuántas filas hay (sin ResultadosTotales)`, 200)
    if (total != null && filas.length !== total) throw new ErrorErp10(`${ruta.split('?')[0]}: ERP10 dice ${total} y se han leído ${filas.length}`, 200)
    return filas
  }

  /** Los apuntes entre dos días (AAAA-MM-DD, los dos incluidos). */
  apuntesEntre(desde: string, hasta: string): Promise<Apunte[]> {
    return this.todas<Apunte>(`/api/apuntes?${q({ $filter: `Fecha ge ${aaaammdd(desde)} and Fecha le ${aaaammdd(hasta)}` })}`)
  }
  /** Los apuntes de un mes (AAAA-MM). */
  apuntesDelMes(aaaa_mm: string): Promise<Apunte[]> {
    const [a, b] = limitesMes(aaaa_mm.replace('-', ''))
    return this.todas<Apunte>(`/api/apuntes?${q({ $filter: `Fecha ge ${a} and Fecha le ${b}` })}`)
  }
  /** /api/apuntes/resumen de un mes (lo que ERP10 resume por tipo). */
  async resumenDelMes(aaaa_mm: string): Promise<{ status: number; json: unknown }> {
    const [a, b] = limitesMes(aaaa_mm.replace('-', ''))
    const r = await this.get<unknown>(`/api/apuntes/resumen?${q({ fechaInicio: a, fechaFinal: b })}`)
    return { status: r.status, json: r.json }
  }
  /** X10b · El resumen entero, sin fechas (de todos los meses que tenga ERP10). */
  async resumenEntero(): Promise<{ status: number; json: unknown }> {
    const r = await this.get<unknown>('/api/apuntes/resumen')
    return { status: r.status, json: r.json }
  }
  /** X10b · ¿Tiene apuntes ese mes (AAAA-MM)? Una página de uno. */
  async hayApuntesEnMes(aaaa_mm: string): Promise<boolean> {
    const [a, b] = limitesMes(aaaa_mm.replace('-', ''))
    const j = await this.leer<Paginada<Apunte> | Apunte[]>(`/api/apuntes?${q({ $filter: `Fecha ge ${a} and Fecha le ${b}`, $top: 1, $skip: 0 })}`)
    const d = Array.isArray(j) ? j : j?.Datos
    return Array.isArray(d) && d.length > 0
  }
  /**
   * X10b · El último mes con apuntes en ERP10 (antes de `hasta`, AAAA-MM incluido) y sus líneas:
   * del resumen entero si trae año y mes; si no, mes a mes hacia atrás (como mucho `meses`).
   */
  async ultimoMesConApuntes(hasta: string, meses = 36): Promise<{ mes: string; lineas: number; de: 'resumen' | 'apuntes' } | null> {
    const r = await this.resumenEntero().catch(() => null)
    const delResumen = r && r.status === 200 ? ultimoMesDelResumen(r.json, hasta) : null
    if (delResumen) return { ...delResumen, de: 'resumen' }
    let [a, m] = hasta.split('-').map(Number)
    for (let i = 0; i < meses; i++) {
      const mes = `${a}-${String(m).padStart(2, '0')}`
      if (await this.hayApuntesEnMes(mes)) return { mes, lineas: lineas(await this.apuntesDelMes(mes)), de: 'apuntes' }
      m--; if (m < 1) { m = 12; a-- }
    }
    return null
  }
  facturasDelMes(aaaa_mm: string): Promise<Record<string, unknown>[]> {
    const [a, b] = limitesMes(aaaa_mm.replace('-', ''))
    // ESP5 · En orden: sin él, ERP10 da páginas que se pisan (unas facturas dos veces y otras ninguna, con el total cuadrando), y
    // la que no se ve se volvería a meter.
    return this.todas<Record<string, unknown>>(`/api/facturas?${q({ $filter: `Fecha ge ${a} and Fecha le ${b}`, $orderby: 'Serie,Documento' })}`)
  }
  // ── X10b · Escribir (solo con `escribir`) ─────────────────────────────────────
  /** EMC13 · De quién es una subcuenta (su ficha del listado filtrado por su código); null si ERP10 no la da. */
  async fichaSubcuenta(codigo: string): Promise<{ nif: string; nombre: string } | null> {
    const k = codigo.trim()
    const l = await this.get<Paginada<Record<string, unknown>> | Record<string, unknown>[]>(`/api/subcuentas?${q({ $filter: `Codigo eq '${k}'`, $top: 5, $skip: 0 })}`)
    const filas = l.status === 200 ? (Array.isArray(l.json) ? l.json : l.json?.Datos) : null
    const f = Array.isArray(filas) ? filas.find((x) => String(x.Codigo ?? '').trim() === k) : null
    return f ? { nif: String(f.NIF ?? '').trim(), nombre: String(f.Descripcion ?? '').trim() } : null
  }
  /** ¿Tiene ERP10 la subcuenta? */
  // A20u (04/12) · Una subcuenta, una o dos preguntas. «GET /api/subcuentas/{código}» no existe en ERP10 (405) y leer el
  // listado entero de QBO pasa de los 150 s de la función (A20t). Primero el listado filtrado por ese código (una página):
  // si la trae, la tiene; si viene vacío, no. Si trae otras (ERP10 no ha filtrado), la ficha suelta
  // («/api/subcuentas/subcuenta/{código}»): 200 con su código, la tiene; 404 o vacía, no; otra cosa, no se adivina: se para.
  async tieneSubcuenta(codigo: string): Promise<boolean> {
    const k = codigo.trim()
    if (this.subcuentasVistas.has(k)) return true
    const l = await this.get<Paginada<Record<string, unknown>> | Record<string, unknown>[]>(`/api/subcuentas?${q({ $filter: `Codigo eq '${k}'`, $top: 5, $skip: 0 })}`)
    const filas = l.status === 200 ? (Array.isArray(l.json) ? l.json : l.json?.Datos) : null
    if (Array.isArray(filas)) {
      if (filas.some((x) => String(x.Codigo ?? '').trim() === k)) { this.subcuentasVistas.add(k); return true }
      if (filas.length === 0) return false
    }
    const r = await this.get<unknown>(`/api/subcuentas/subcuenta/${encodeURIComponent(k)}`)
    const ficha = (Array.isArray(r.json) ? r.json[0] : r.json) as Record<string, unknown> | null | undefined
    if (r.status === 200 && ficha && String(ficha.Codigo ?? '').trim() === k) { this.subcuentasVistas.add(k); return true }
    if (r.status === 404 || r.status === 204 || (r.status === 200 && (ficha == null || Object.keys(ficha).length === 0))) return false
    throw new ErrorErp10(`ERP10 no dice si tiene la subcuenta ${k} (listado ${l.status}, ficha ${r.status}): no se adivina`, r.status)
  }
  /** Da de alta una subcuenta (código y nombre; NIF si lo tiene). */
  async crearSubcuenta(sc: { Codigo: string; Descripcion: string; NIF?: string | null }): Promise<void> {
    await this.asegurarToken()
    const cuerpo = { Codigo: sc.Codigo, Descripcion: sc.Descripcion.slice(0, 60), ...(sc.NIF ? { NIF: sc.NIF.slice(0, 14) } : {}) }
    const r = await this.llamar('POST', '/api/subcuentas/add', undefined, cuerpo)
    if (r.status !== 200) throw new ErrorErp10(`ERP10 no ha dado de alta la subcuenta ${sc.Codigo} (${r.status}): ${motivoDe(r.json, r.txt)}`, r.status)
    this.subcuentasVistas.add(sc.Codigo.trim())
  }
  /** Da de alta una factura (FacturaData); devuelve la que ERP10 guarda, con su Documento. */
  async altaFactura(fd: Record<string, unknown>): Promise<Record<string, unknown>> {
    await this.asegurarToken()
    const r = await this.llamar('POST', '/api/facturas/add', undefined, fd)
    if (r.status !== 200) throw new ErrorErp10(`ERP10 no ha dado de alta la factura (${r.status}): ${motivoDe(r.json, r.txt)}`, r.status)
    const j = (Array.isArray(r.json) ? r.json[0] : r.json) as Record<string, unknown> | null
    if (!j || !(Number(j.Documento) > 0)) throw new ErrorErp10('ERP10 ha contestado al alta sin el número de documento', r.status)
    return j
  }
  /** ESP5 · Una factura por su ejercicio, serie y documento; null si no está o ERP10 no la da en 15 s. */
  async facturaSuelta(ejercicio: string, serie: string, documento: number): Promise<Record<string, unknown> | null> {
    const r = await this.get<unknown>(`/api/facturas/factura/${encodeURIComponent(ejercicio)}/${encodeURIComponent(serie)}/${documento}`, 15_000)
    if (r.status !== 200) return null
    const f = (Array.isArray(r.json) ? r.json[0] : r.json) as Record<string, unknown> | null | undefined
    return f && Number(f.Documento) === documento ? f : null
  }
  /** FRC1 · El asiento del diario por su número (el que ERP10 hace de una factura); null si no lo da. */
  async asientoSuelto(ejercicio: string, serie: string, documento: number): Promise<Apunte | null> {
    const r = await this.get<unknown>(`/api/apuntes/asiento/${encodeURIComponent(ejercicio)}/${encodeURIComponent(serie)}/${documento}`, 15_000)
    if (r.status !== 200) return null
    const j = r.json as Record<string, unknown> | unknown[] | null
    const a = (Array.isArray(j) ? j[0] : Array.isArray(j?.Datos) ? j.Datos[0] : j) as Apunte | null | undefined
    return a && Number(a.Documento) === documento ? a : null
  }
  /** X10d · Da de alta un asiento (ApunteSimplificado); devuelve el que ERP10 guarda, con su Documento. */
  async altaApunte(ap: Record<string, unknown>): Promise<Record<string, unknown>> {
    await this.asegurarToken()
    const r = await this.llamar('POST', '/api/apuntes/add', undefined, ap)
    if (r.status !== 200) throw new ErrorErp10(`ERP10 no ha dado de alta el asiento (${r.status}): ${motivoDe(r.json, r.txt)}`, r.status)
    const j = (Array.isArray(r.json) ? r.json[0] : r.json) as Record<string, unknown> | null
    if (!j || !(Number(j.Documento) > 0)) throw new ErrorErp10('ERP10 ha contestado al alta del asiento sin el número de documento', r.status)
    return j
  }
  /**
   * FRC2 · Cambia un asiento que ya está, por su número (ApunteSimplificado). Solo del 01/10/2026 en adelante (Julio, 23/12: lo
   * presentado no se toca) y solo si cuadra. Quien llama comprueba antes que es el de una factura que ha mandado Sumied.
   */
  async corregirAsiento(ap: { Ejercicio: string; Serie: string; Documento: number; Fecha: number; Descripcion?: string; Detalles: { Linea: number; Cuenta: string; Debe: number; Haber: number; Descripcion?: string }[] }): Promise<void> {
    if (!(ap.Documento > 0) || !(ap.Fecha >= CORRIGE_DESDE)) throw new FrenoErp10('Ese asiento de ERP10 no se corrige por aquí: solo los del 01/10/2026 en adelante.')
    if (ap.Detalles.length < 2 || Math.round(ap.Detalles.reduce((t, l) => t + l.Debe - l.Haber, 0) * 100) !== 0) throw new FrenoErp10('El asiento corregido no cuadra: no se manda.')
    await this.asegurarToken()
    const r = await this.llamar('PUT', '/api/apuntes/update', undefined, ap)
    if (r.status !== 200) throw new ErrorErp10(`ERP10 no ha corregido el asiento (${r.status}): ${motivoDe(r.json, r.txt)}`, r.status)
  }
  /** Sube el PDF de una factura que ya está (DatosDocumento: el archivo en base64). */
  async subirDocumento(d: { Ejercicio: string; Serie: string; Documento: number; NombreArchivo: string; Archivo: string }): Promise<{ status: number; motivo: string | null }> {
    await this.asegurarToken()
    const r = await this.llamar('POST', '/api/facturas/upload', undefined, d)
    return { status: r.status, motivo: r.status === 200 ? null : motivoDe(r.json, r.txt) }
  }

  // ── API1 (17/12) · Las emitidas de un AUTÓNOMO en estimación (libro de ingresos), sin Excel ──────────────────────────
  /**
   * Las emitidas de ERP10 de ese ejercicio y esa actividad, la más alta primero (por Numero): `buscar` filtra además por el
   * número de factura (ERP10 NO frena un número repetido: antes de escribir, se mira). Una sola página de `top` filas.
   * Medido en la 99999 (17/12): la respuesta es paginada (PaginaActual, ElementosEnPagina, la lista en Datos).
   */
  async emitidasEstimacion(o: { ejercicio: number; actividad: number; numeroFactura?: string; top?: number }): Promise<Record<string, unknown>[]> {
    const f = [`Ejercicio eq ${o.ejercicio}`, `Actividad eq ${o.actividad}`, ...(o.numeroFactura ? [`NumeroFactura eq '${o.numeroFactura.replace(/'/g, "''")}'`] : [])].join(' and ')
    // ERP10 falla a ratos (visto el 17/12 en la real: un 400 suelto al leer las emitidas, y 500 en PDF que luego entraban): se
    // reintenta hasta 3 veces, y si sigue, el aviso lleva lo que ERP10 dice.
    let r = await this.get<Paginada<Record<string, unknown>> | Record<string, unknown>[]>('/api/facturasestimaciones/emitidas?' + q({ $filter: f, $orderby: 'Numero desc', $top: o.top ?? 5, $skip: 0 }))
    for (let k = 1; r.status !== 200 && r.status >= 400 && k < 3; k++) {
      await espera(1500 * k)
      r = await this.get('/api/facturasestimaciones/emitidas?' + q({ $filter: f, $orderby: 'Numero desc', $top: o.top ?? 5, $skip: 0 }))
    }
    if (r.status !== 200) throw new ErrorErp10(`ERP10 contesta ${r.status} al leer las emitidas de la actividad: ${motivoDe(r.json, r.txt)}`, r.status)
    const filas = Array.isArray(r.json) ? r.json : r.json?.Datos
    return Array.isArray(filas) ? filas : []
  }
  /** Da de alta una factura emitida de estimación (FacturaEmitida); devuelve la que ERP10 guarda. El Numero lo pone quien llama. */
  async altaEmitidaEstimacion(cuerpo: Record<string, unknown>): Promise<Record<string, unknown>> {
    await this.asegurarToken()
    const r = await this.llamar('POST', '/api/facturasestimaciones/add/emitida', undefined, cuerpo)
    if (r.status !== 200) throw new ErrorErp10(`ERP10 no ha dado de alta la factura (${r.status}): ${motivoDe(r.json, r.txt)}`, r.status)
    const j = (Array.isArray(r.json) ? r.json[0] : r.json) as Record<string, unknown> | null
    if (!j || Number(j.Numero) !== Number(cuerpo.Numero)) throw new ErrorErp10('ERP10 ha contestado al alta sin devolver el número que se le mandó', r.status)
    return j
  }
  /** Sube el PDF de una emitida de estimación ya dada de alta (el archivo en base64). */
  async subirPdfEmitidaEstimacion(d: { Ejercicio: number; Empresa: number; Actividad: number; Numero: number; NombreArchivo: string; Archivo: string }): Promise<{ status: number; motivo: string | null }> {
    await this.asegurarToken()
    const r = await this.llamar('POST', '/api/facturasestimaciones/uploademitida', undefined, d)
    return { status: r.status, motivo: r.status === 200 ? null : motivoDe(r.json, r.txt) }
  }

  /**
   * SYN2b · Las recibidas de ERP10 de ese ejercicio y esa actividad, la más alta primero (por Numero). `numeroFactura` y `nif`
   * filtran además por el número de factura del proveedor y su N.I.F.: es la clave de «no sale dos veces» (ERP10 no frena un
   * número repetido, y dos proveedores pueden usar el mismo número). Una sola página de `top` filas, con hasta 3 intentos.
   */
  async recibidasEstimacion(o: { ejercicio: number; actividad: number; numeroFactura?: string; nif?: string; numero?: number; top?: number }): Promise<Record<string, unknown>[]> {
    const t = (x: string) => `'${x.replace(/'/g, "''")}'`
    const f = [`Ejercicio eq ${o.ejercicio}`, `Actividad eq ${o.actividad}`, ...(o.numeroFactura ? [`NumeroFactura eq ${t(o.numeroFactura)}`] : []), ...(o.nif ? [`CifProveedor eq ${t(o.nif)}`] : []), ...(o.numero ? [`Numero eq ${o.numero}`] : [])].join(' and ')
    const ruta = () => '/api/facturasestimaciones/recibidas?' + q({ $filter: f, $orderby: 'Numero desc', $top: o.top ?? 5, $skip: 0 })
    let r = await this.get<Paginada<Record<string, unknown>> | Record<string, unknown>[]>(ruta())
    for (let k = 1; r.status !== 200 && r.status >= 400 && k < 3; k++) { await espera(1500 * k); r = await this.get(ruta()) }
    if (r.status !== 200) throw new ErrorErp10(`ERP10 contesta ${r.status} al leer las recibidas de la actividad: ${motivoDe(r.json, r.txt)}`, r.status)
    const filas = Array.isArray(r.json) ? r.json : r.json?.Datos
    return Array.isArray(filas) ? filas : []
  }
  /** SYN2b · Da de alta una recibida de estimación (FacturaRecibida); devuelve la que ERP10 guarda. El Numero lo pone quien llama. */
  async altaRecibidaEstimacion(cuerpo: Record<string, unknown>): Promise<Record<string, unknown>> {
    await this.asegurarToken()
    const r = await this.llamar('POST', '/api/facturasestimaciones/add/recibida', undefined, cuerpo)
    if (r.status !== 200) throw new ErrorErp10(`ERP10 no ha dado de alta la recibida (${r.status}): ${motivoDe(r.json, r.txt)}`, r.status)
    const j = (Array.isArray(r.json) ? r.json[0] : r.json) as Record<string, unknown> | null
    if (!j || Number(j.Numero) !== Number(cuerpo.Numero)) throw new ErrorErp10('ERP10 ha contestado al alta sin devolver el número que se le mandó', r.status)
    return j
  }
  /** SYN2b · Sube el PDF de una recibida de estimación ya dada de alta (el archivo en base64). */
  async subirPdfRecibidaEstimacion(d: { Ejercicio: number; Empresa: number; Actividad: number; Numero: number; NombreArchivo: string; Archivo: string }): Promise<{ status: number; motivo: string | null }> {
    await this.asegurarToken()
    const r = await this.llamar('POST', '/api/facturasestimaciones/uploadrecibida', undefined, d)
    return { status: r.status, motivo: r.status === 200 ? null : motivoDe(r.json, r.txt) }
  }
  /** SYN2b · El PDF de una recibida de estimación (getfile): estado y tamaño. Solo lee. */
  async pdfRecibidaEstimacion(ejercicio: number, actividad: number, numero: number, empresa: number): Promise<{ status: number; bytes: number; motivo: string | null }> {
    // Medido el 18/12 (Swagger): la de las recibidas lleva también la empresa: …/recibida/getfile/{ejercicio}/{empresa}/{numero}/{actividad}.
    const r = await this.get<unknown>(`/api/facturasestimaciones/recibida/getfile/${ejercicio}/${empresa}/${numero}/${actividad}`)
    return { status: r.status, bytes: r.txt.length, motivo: r.status === 200 ? null : motivoDe(r.json, r.txt) }
  }
  /**
   * API3 · Los otros ingresos u otros gastos de ERP10 de ese ejercicio y esa actividad, el más alto primero (por Numero); `numero`
   * filtra por uno. Una sola página de `top` filas, con hasta 3 intentos (ERP10 falla a ratos).
   */
  async otrosEstimacion(tipo: 'ingreso' | 'gasto', o: { ejercicio: number; actividad: number; numero?: number; top?: number }): Promise<Record<string, unknown>[]> {
    const f = [`Ejercicio eq ${o.ejercicio}`, `Actividad eq ${o.actividad}`, ...(o.numero ? [`Numero eq ${o.numero}`] : [])].join(' and ')
    const ruta = () => `/api/otros/${tipo === 'ingreso' ? 'ingresos' : 'gastos'}?` + q({ $filter: f, $orderby: 'Numero desc', $top: o.top ?? 5, $skip: 0 })
    let r = await this.get<Paginada<Record<string, unknown>> | Record<string, unknown>[]>(ruta())
    for (let k = 1; r.status !== 200 && r.status >= 400 && k < 3; k++) { await espera(1500 * k); r = await this.get(ruta()) }
    if (r.status !== 200) throw new ErrorErp10(`ERP10 contesta ${r.status} al leer los otros ${tipo === 'ingreso' ? 'ingresos' : 'gastos'}: ${motivoDe(r.json, r.txt)}`, r.status)
    const filas = Array.isArray(r.json) ? r.json : r.json?.Datos
    return Array.isArray(filas) ? filas : []
  }
  /** API3 · Da de alta un otro ingreso u otro gasto (OtroIngreso / OtroGasto); devuelve el que ERP10 guarda. El Numero lo pone quien llama. */
  async altaOtroEstimacion(tipo: 'ingreso' | 'gasto', cuerpo: Record<string, unknown>): Promise<Record<string, unknown>> {
    await this.asegurarToken()
    const r = await this.llamar('POST', `/api/otros/add/${tipo}`, undefined, cuerpo)
    if (r.status !== 200) throw new ErrorErp10(`ERP10 no ha dado de alta el otro ${tipo} (${r.status}): ${motivoDe(r.json, r.txt)}`, r.status)
    const j = (Array.isArray(r.json) ? r.json[0] : r.json) as Record<string, unknown> | null
    if (!j || Number(j.Numero) !== Number(cuerpo.Numero)) throw new ErrorErp10('ERP10 ha contestado al alta sin devolver el número que se le mandó', r.status)
    return j
  }
  /** API3 · Los bienes de inversión (inmovilizados) de una empresa de ERP10. Solo lee. Con hasta 3 intentos. */
  async inmovilizadosEstimacion(empresa: number): Promise<Record<string, unknown>[]> {
    const ruta = `/api/facturasestimaciones/inmovilizados/${empresa}`
    let r = await this.get<Paginada<Record<string, unknown>> | Record<string, unknown>[]>(ruta)
    for (let k = 1; r.status !== 200 && r.status >= 400 && k < 3; k++) { await espera(1500 * k); r = await this.get(ruta) }
    if (r.status !== 200) throw new ErrorErp10(`ERP10 contesta ${r.status} al leer los bienes de inversión: ${motivoDe(r.json, r.txt)}`, r.status)
    // Una forma rara o una lista a medias no es «no tiene bienes»: se daría de alta otra vez lo que ya está.
    const j = r.json as { Datos?: unknown; ResultadosTotales?: unknown } | null
    const filas = Array.isArray(r.json) ? r.json : j?.Datos
    if (!Array.isArray(filas)) throw new ErrorErp10('ERP10 no ha dado la lista de bienes de inversión en la forma esperada: no se manda nada', r.status)
    if (Number(j?.ResultadosTotales ?? 0) > filas.length) throw new ErrorErp10('ERP10 solo ha dado una parte de los bienes de inversión: no se manda nada', r.status)
    return filas as Record<string, unknown>[]
  }
  /** API3 · Da de alta un bien de inversión (Inmovilizado). El Codigo lo pone quien llama; ERP10 no deja borrarlo por la API. */
  async altaInmovilizadoEstimacion(cuerpo: Record<string, unknown>): Promise<{ status: number; json: unknown }> {
    await this.asegurarToken()
    const r = await this.llamar('POST', '/api/facturasestimaciones/add/inmovilizado', undefined, cuerpo)
    if (r.status !== 200) throw new ErrorErp10(`ERP10 no ha dado de alta el bien (${r.status}): ${motivoDe(r.json, r.txt)}`, r.status)
    return { status: r.status, json: r.json }
  }
  /**
   * SYN3 · Cambia (PUT …/update/emitida o …/update/recibida) un documento de estimación que YA está en ERP10: el cuerpo entero,
   * con su Ejercicio, Actividad y Numero (los de ERP10). Devuelve lo que contesta ERP10; quien llama lo lee de vuelta y compara.
   */
  async cambiarEstimacion(libro: 'emitida' | 'recibida', cuerpo: Record<string, unknown>): Promise<{ status: number; motivo: string | null; json?: unknown }> {
    await this.asegurarToken()
    if (!(Number(cuerpo.Numero) > 0)) throw new FrenoErp10('Para cambiar un documento de ERP10 hace falta su número de ERP10')
    const r = await this.llamar('PUT', `/api/facturasestimaciones/update/${libro}`, undefined, cuerpo)
    return { status: r.status, motivo: r.status === 200 ? null : motivoDe(r.json, r.txt), json: r.json }
  }

  /** El PDF de una emitida de estimación (getfile): estado y tamaño de lo que contesta ERP10. Solo lee. */
  async pdfEmitidaEstimacion(ejercicio: number, actividad: number, numero: number): Promise<{ status: number; bytes: number; motivo: string | null }> {
    const r = await this.get<unknown>(`/api/facturasestimaciones/emitida/getfile/${ejercicio}/${numero}/${actividad}`)
    return { status: r.status, bytes: r.txt.length, motivo: r.status === 200 ? null : motivoDe(r.json, r.txt) }
  }

  /**
   * ALT4b · BAJA el PDF de un documento de estimación traído de ERP10 (getfile; solo GET). 200 con los bytes de un PDF (%PDF-) = tiene;
   * 404, o 200 vacío / que no es un PDF = ERP10 no lo tiene (sin_pdf); el resto (500 a ratos, 401…) = a reintentar.
   */
  async bajarPdfEstimacion(libro: 'emitida' | 'recibida', o: { ejercicio: number; actividad: number; numero: number; empresa: number }): Promise<{ resultado: 'pdf' | 'sin_pdf' | 'reintentar'; status: number; pdf?: Uint8Array; motivo?: string }> {
    await this.asegurarToken()
    const ruta = libro === 'emitida'
      ? `/api/facturasestimaciones/emitida/getfile/${o.ejercicio}/${o.numero}/${o.actividad}`
      : `/api/facturasestimaciones/recibida/getfile/${o.ejercicio}/${o.empresa}/${o.numero}/${o.actividad}`
    return await this.bajarPdf(ruta)
  }

  /** EMC7 · BAJA el PDF de una factura de una sociedad (getfile; solo GET), con las mismas respuestas que el de estimación. */
  async bajarPdfFactura(ejercicio: string, serie: string, documento: number): Promise<{ resultado: 'pdf' | 'sin_pdf' | 'reintentar'; status: number; pdf?: Uint8Array; motivo?: string }> {
    await this.asegurarToken()
    return await this.bajarPdf(`/api/facturas/getfile/${encodeURIComponent(ejercicio)}/${encodeURIComponent(serie)}/${documento}`)
  }

  private async bajarPdf(ruta: string): Promise<{ resultado: 'pdf' | 'sin_pdf' | 'reintentar'; status: number; pdf?: Uint8Array; motivo?: string }> {
    const r = await this.llamar('GET', ruta, undefined, undefined, 45_000, true)
    if (r.status === 200 && r.bytes) {
      const marca = String.fromCharCode(...r.bytes.subarray(0, 5))
      if (marca === '%PDF-') return { resultado: 'pdf', status: 200, pdf: r.bytes }
      return { resultado: 'sin_pdf', status: 200, motivo: r.bytes.length === 0 ? 'ERP10 contesta vacío' : 'ERP10 no da un PDF' }
    }
    if (r.status === 200) return { resultado: 'sin_pdf', status: 200, motivo: 'ERP10 contesta vacío' }
    if (r.status === 404) return { resultado: 'sin_pdf', status: 404, motivo: 'ERP10 no tiene este PDF' }
    // Sin fichero en su almacén: ERP10 lo dice con un 500 que no pasa nunca (no es un fallo pasajero).
    if (r.status === 500 && /container does not exist|blob does not exist|not found/i.test(r.txt)) return { resultado: 'sin_pdf', status: 500, motivo: 'ERP10 no tiene este PDF' }
    return { resultado: 'reintentar', status: r.status, motivo: `ERP10 contesta ${r.status}` }
  }

  /** El PDF de una factura (getfile), solo para ver si se baja: estado y tamaño. */
  async documento(ejercicio: string, serie: string, documento: number): Promise<{ status: number; bytes: number; motivo: string | null }> {
    const r = await this.get<unknown>(`/api/facturas/getfile/${encodeURIComponent(ejercicio)}/${encodeURIComponent(serie)}/${documento}`)
    const motivo = r.status === 200 ? null : String((r.json as Record<string, unknown> | null)?.Message ?? (r.json as Record<string, unknown> | null)?.message ?? r.txt ?? '').slice(0, 120)
    return { status: r.status, bytes: r.txt.length, motivo }
  }
}

/** Lo que dice ERP10 cuando no quiere, en una línea y sin datos de más. */
function motivoDe(j: unknown, txt: string): string {
  const o = (j && typeof j === 'object' ? j : {}) as Record<string, unknown>
  return String(o.Message ?? o.message ?? o.error_description ?? o.error ?? txt ?? '').replace(/\s+/g, ' ').trim().slice(0, 200) || 'sin motivo'
}

// ── Lo que se hace con lo leído (puro) ───────────────────────────────────────────────

const cent = (x: unknown) => Math.round(Number(x ?? 0) * 100)
const subcuenta = (x: unknown) => String(x ?? '').replace(/\D/g, '')

/**
 * Las líneas de los apuntes sumadas por cuenta, como el sumas y saldos de ERP10
 * (céntimos: debe, haber y el saldo partido en deudor y acreedor). Como el traspaso
 * de Diez (lineasDeApuntes): las líneas de los apuntes, no getSumasYsaldos, que en
 * Diez devuelve líneas y no saldos (docs/conta/contraste.md).
 */
export function sumarPorCuenta(apuntes: readonly Apunte[]): { subcuenta: string; nombre: string; debe: number; haber: number; deudor: number; acreedor: number }[] {
  const m = new Map<string, { debe: number; haber: number }>()
  for (const a of apuntes) for (const l of a.Detalles ?? []) {
    const c = subcuenta(l.Cuenta)
    if (!c) continue
    const x = m.get(c) ?? { debe: 0, haber: 0 }
    x.debe += cent(l.Debe)
    x.haber += cent(l.Haber)
    m.set(c, x)
  }
  return [...m.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([c, x]) => {
    const s = x.debe - x.haber
    return { subcuenta: c, nombre: '', debe: x.debe, haber: x.haber, deudor: s > 0 ? s : 0, acreedor: s < 0 ? -s : 0 }
  })
}

/**
 * X10b · Del resumen entero de ERP10, el último mes (hasta AAAA-MM) con líneas: los campos
 * de año y mes, y «Numero» (cuenta líneas). Null si el resumen no trae año y mes.
 */
export function ultimoMesDelResumen(j: unknown, hasta: string): { mes: string; lineas: number } | null {
  const filas = (Array.isArray(j) ? j : (j && typeof j === 'object' && Array.isArray((j as Paginada<unknown>).Datos) ? (j as Paginada<unknown>).Datos : [])) as Record<string, unknown>[]
  const por = new Map<string, number>()
  for (const f of filas) {
    const kA = Object.keys(f).find((k) => /^(ejercicio|anio|año|ano|year)$/i.test(k))
    const kM = Object.keys(f).find((k) => /^(mes|month|periodo)$/i.test(k))
    const a = kA ? Number(f[kA]) : NaN, m = kM ? Number(f[kM]) : NaN
    const n = Number(f.Numero ?? 0)
    if (!Number.isInteger(a) || !Number.isInteger(m) || m < 1 || m > 12 || !(n > 0)) continue
    const mes = `${a}-${String(m).padStart(2, '0')}`
    if (mes > hasta) continue
    por.set(mes, (por.get(mes) ?? 0) + n)
  }
  if (!por.size) return null
  const mes = [...por.keys()].sort().pop()!
  return { mes, lineas: por.get(mes)! }
}

/** Cuántas líneas tiene una lista de apuntes. */
export const lineas = (apuntes: readonly Apunte[]) => apuntes.reduce((t, a) => t + (a.Detalles?.length ?? 0), 0)

/** Por tipo de asiento: cuántos asientos y cuántas líneas (para «qué hay en ERP10»). */
export function porTipo(apuntes: readonly Apunte[]): { tipo: number | null; asientos: number; lineas: number }[] {
  const m = new Map<number | null, { asientos: number; lineas: number }>()
  for (const a of apuntes) {
    const k = typeof a.TipoAsiento === 'number' ? a.TipoAsiento : null
    const x = m.get(k) ?? { asientos: 0, lineas: 0 }
    x.asientos++
    x.lineas += a.Detalles?.length ?? 0
    m.set(k, x)
  }
  return [...m.entries()].sort(([a], [b]) => (a ?? -1) - (b ?? -1)).map(([tipo, x]) => ({ tipo, ...x }))
}

/**
 * Del resumen de ERP10, solo lo que no es dato de nadie: los campos de texto que
 * nombran el tipo (TipoX, DescripcionTipoIntroduccion: «Por factura», «DiezBank»…) y los
 * números enteros (recuentos: «Numero» cuenta líneas, no asientos). Ni importes, ni
 * nombres, ni NIF.
 */
export function resumenSinDatos(j: unknown): Record<string, string | number>[] {
  const filas = Array.isArray(j) ? j : (j && typeof j === 'object' && Array.isArray((j as Paginada<unknown>).Datos) ? (j as Paginada<unknown>).Datos : [])
  return filas.map((f) => {
    const o: Record<string, string | number> = {}
    for (const [k, v] of Object.entries((f ?? {}) as Record<string, unknown>)) {
      // X10b: DescripcionTipoIntroduccion es el nombre del tipo («Por factura», «DiezBank»…), no un dato de nadie.
      const esTipo = /^(tipo|descripciontipo)/i.test(k)
      if (/importe|debe|haber|saldo|total|cif|nif|nombre|razon|tercero|cuenta|concepto|descripcion$/i.test(k) && !esTipo) continue
      if (typeof v === 'number' && Number.isInteger(v)) o[k] = v
      else if (typeof v === 'string' && esTipo && v.length <= 60) o[k] = v
    }
    return o
  })
}

// supabase/functions/invitar-persona/pedido.ts
//
// DM1 · PR 1 (30/10/2026). Lo de invitar-persona que no necesita Deno, para
// probarlo solo (tests/unit/multitenancy/invitarPersona.test.ts): leer el
// pedido y decir en palabras lo que ha pasado (regla 8).

export type Rol = 'admin' | 'manager' | 'worker'
/** CRMREP B · Los accesos que se guardan con conta_acceso_guardar (con el token de quien invita) antes del correo. */
export interface AccesoInvitacion {
  perfil: string
  modulos: Record<string, number>
  apartados: Record<string, number>
  todasEmpresas: boolean
  empresas: string[]
}
export interface PedidoInvitacion {
  correo: string
  cuentas: { accountId: string; rol: Rol; acceso: AccesoInvitacion | null }[]
  marca: 'folvy' | 'sumied'
  /** Sin `enviar` en el pedido: true (lo de siempre). Con false: todo igual, pero ni enlace ni correo. */
  enviar: boolean
  /** `enviar: true` escrito en el pedido (no el de por defecto): permite reenviar a quien ya está y no terminó la bienvenida. */
  enviarPedido: boolean
}

/** El motivo que se devuelve cuando quien invita pidió no mandar el correo todavía. */
export const MOTIVO_SIN_ENVIAR = 'sin enviar: lo pidió quien invita'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function leerInvitacion(b: Record<string, unknown> | null): { ok: true; pedido: PedidoInvitacion } | { ok: false; error: string } {
  const correo = String(b?.correo ?? '').trim().toLowerCase()
  if (!CORREO.test(correo) || correo.length > 254) return { ok: false, error: 'Escribe un correo válido.' }
  const crudas = Array.isArray(b?.cuentas) ? (b?.cuentas as unknown[]) : []
  if (crudas.length === 0) return { ok: false, error: 'Elige al menos una empresa.' }
  const cuentas: PedidoInvitacion['cuentas'] = []
  for (const c of crudas) {
    const x = c as Record<string, unknown>
    const accountId = String(x?.account_id ?? '')
    const rol = String(x?.rol ?? '')
    if (!UUID.test(accountId)) return { ok: false, error: 'Una de las empresas no es válida.' }
    if (rol !== 'admin' && rol !== 'manager' && rol !== 'worker') return { ok: false, error: 'El permiso tiene que ser «Todo (administrador)», «Encargado» o «Trabajador».' }
    if (cuentas.some((y) => y.accountId === accountId)) return { ok: false, error: 'Una empresa está dos veces.' }
    const acceso = leerAcceso(x?.acceso)
    if (acceso === 'mal') return { ok: false, error: 'Los accesos de una empresa no son válidos.' }
    // Sin fila de accesos se entra a TODO (_acc_nivel = 3): un trabajador siempre llega con sus accesos.
    if (rol === 'worker' && !acceso) return { ok: false, error: 'A un trabajador hay que darle sus accesos al invitarlo.' }
    cuentas.push({ accountId, rol, acceso })
  }
  const marca = b?.marca === 'sumied' ? 'sumied' : 'folvy'
  if (b?.enviar != null && typeof b.enviar !== 'boolean') return { ok: false, error: '«enviar» tiene que ser verdadero o falso.' }
  const enviar = b?.enviar !== false
  return { ok: true, pedido: { correo, cuentas, marca, enviar, enviarPedido: b?.enviar === true } }
}

const NIVELES = (o: unknown): Record<string, number> | null => {
  if (o == null) return {}
  if (typeof o !== 'object' || Array.isArray(o)) return null
  const r: Record<string, number> = {}
  for (const [k, v] of Object.entries(o as Record<string, unknown>)) {
    if (typeof v !== 'number' || !Number.isInteger(v) || v < 0 || v > 3) return null
    r[k] = v
  }
  return r
}

/** Los accesos del pedido (o null si no trae). La base los vuelve a comprobar (conta_acceso_guardar). */
export function leerAcceso(a: unknown): AccesoInvitacion | null | 'mal' {
  if (a == null) return null
  if (typeof a !== 'object' || Array.isArray(a)) return 'mal'
  const x = a as Record<string, unknown>
  const perfil = String(x.perfil ?? '')
  if (!/^[a-z]{3,20}$/.test(perfil)) return 'mal'
  const modulos = NIVELES(x.modulos)
  const apartados = NIVELES(x.apartados)
  if (!modulos || !apartados) return 'mal'
  const empresas = Array.isArray(x.empresas) ? x.empresas.map(String) : []
  if (empresas.some((e) => !UUID.test(e))) return 'mal'
  return { perfil, modulos, apartados, todasEmpresas: x.todas_empresas !== false, empresas }
}

/** «Foodint y Casa Lola», «A, B y C». */
export function lista(nombres: string[]): string {
  if (nombres.length <= 1) return nombres[0] ?? ''
  return `${nombres.slice(0, -1).join(', ')} y ${nombres[nombres.length - 1]}`
}

export interface Resultado {
  nuevo: boolean
  anadidas: string[]
  yaEstaba: string[]
  enviada: boolean
  motivo: string | null
}

/** Lo que dice la pantalla al acabar: qué ha pasado, con contenido (regla 8). */
export function fraseDelResultado(correo: string, r: Resultado): string {
  const partes: string[] = []
  if (r.anadidas.length) {
    partes.push(r.nuevo
      ? `Invitación a ${correo} para ${lista(r.anadidas)}.`
      : `${correo} ya tenía usuario: se le ha dado acceso a ${lista(r.anadidas)}. Entra con su contraseña de siempre y elige la empresa arriba.`)
  }
  if (r.yaEstaba.length) partes.push(`Ya entraba en ${lista(r.yaEstaba)}: no se ha cambiado nada ahí.`)
  if (r.nuevo && !r.enviada && r.motivo === MOTIVO_SIN_ENVIAR) {
    partes.push(`No se ha mandado ningún correo (${MOTIVO_SIN_ENVIAR}): cuando quieras, vuelve a pedir el envío y le llegará el enlace para poner su contraseña.`)
  } else if (r.nuevo) {
    partes.push(r.enviada
      ? 'Le ha llegado un correo para poner su contraseña; el enlace caduca en 7 días.'
      : `El correo no ha salido${r.motivo ? ` (${r.motivo})` : ''}: vuelve a invitarla más tarde y le llegará otro.`)
  }
  return partes.join(' ')
}

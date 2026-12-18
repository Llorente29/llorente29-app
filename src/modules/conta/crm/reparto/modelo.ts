// src/modules/conta/crm/reparto/modelo.ts
//
// CRMREP · «Responsables de Bitrix24»: lo que devuelve conta_crm_reparto_diagnostico (solo lee) y cómo se cuenta en
// pantalla. Puro: lo prueban las unitarias (tests/unit/modules/conta/crm/repartoResponsables.test.ts).

export interface EntidadReparto {
  tipo: string; nombre: string; fichas: number; con_responsable: number; responsables: number; casan: number; fichas_sin_casar: number
}
export interface SinCasar {
  bitrix_id: string; nombre: string | null; correo: string | null; activo: boolean | null; tipo: string | null
  fichas: number; por_tipo: Record<string, number> | null; persona: string | null
}
export interface Diagnostico {
  copia: { encendida: boolean; ultima_pasada_at: string | null; ultimo_error: string | null } | null
  usuarios_sumied: number
  responsables: { total: number; casan: number } | null
  entidades: EntidadReparto[]
  sin_casar: SinCasar[]
  propuestas: { pendientes: number; con_usuario: number; sin_usuario: number }
  tareas_sin_responsable: { total: number; automaticas: number; contestar: number; otras: number }
  tareas_dobles: number
}

const n = (x: number) => x.toLocaleString('es-ES')

export function filasDeEntidades(d: Diagnostico) {
  return d.entidades.map((e) => ({
    tipo: e.tipo, nombre: e.nombre, fichas: e.fichas, conResponsable: e.con_responsable,
    casanTexto: e.responsables === 0 ? '—' : `${n(e.casan)} de ${n(e.responsables)}`, sinCasar: e.fichas_sin_casar,
  }))
}

/** La causa, en una frase con cifras (regla 5: que se vea con sus datos qué pasa). */
export function avisoDelDiagnostico(d: Diagnostico): string {
  const total = d.responsables?.total ?? 0
  const casan = d.responsables?.casan ?? 0
  if (total === 0) return 'Las fichas copiadas de Bitrix24 no traen responsable.'
  if (casan === total && d.propuestas.sin_usuario === 0) return 'Todos los responsables de Bitrix24 tienen usuario en Sumied.'
  const fichas = d.entidades.reduce((a, e) => a + e.fichas_sin_casar, 0)
  return `${n(total - casan)} de ${n(total)} responsables de Bitrix24 no tienen usuario en Sumied: ${n(fichas)} fichas y ${n(d.propuestas.sin_usuario)} propuestas se quedan sin nadie.`
}

export const nombreDeTipo = (d: Diagnostico, tipo: string) => d.entidades.find((e) => e.tipo === tipo)?.nombre ?? tipo

// ── CRMREP B · Crear e invitar, unir a mano y duplicados (conta_crm_reparto_personas, 20261217T2330) ─────────────────

export interface BitrixSinUsuario {
  bitrix_id: string; nombre: string | null; correo: string | null; cargo: string | null
  fichas: number; persona: string | null; correo_ya_es: string | null
}
export interface UsuarioSumied {
  user_id: string; nombre: string; correo: string; rol_app: string; rol_crm: string; bitrix_id: string | null
  tareas: number; fichas: number; clientes: number
}
export interface Unido { user_id: string; unido_a: string; unido_at: string; nombre: string | null; recuento: Record<string, number> | null }
export interface PersonasReparto {
  puede: boolean
  bitrix_sin_usuario: BitrixSinUsuario[]
  usuarios: UsuarioSumied[]
  duplicados: string[][]
  unidos: Unido[]
}

export type IdModulo = 'administracion' | 'despacho' | 'contabilidad' | 'facturacion' | 'impuestos' | 'personal'
export interface AccesoNuevo {
  perfil: 'personalizado'; modulos: Record<IdModulo, number>; apartados: Record<string, number>; todas_empresas: true; empresas: string[]
}

/** Lo que se guarda SIEMPRE al invitar: personalizado, todo a 0 salvo Despacho en «Modificar» (decisión de Julio). */
export function accesoInicial(): AccesoNuevo {
  return {
    perfil: 'personalizado',
    modulos: { administracion: 0, despacho: 2, contabilidad: 0, facturacion: 0, impuestos: 0, personal: 0 },
    apartados: {}, todas_empresas: true, empresas: [],
  }
}

/** Una fila se puede invitar si tiene correo y ese correo no es ya de un usuario de la cuenta. */
export function motivoNoInvitable(b: BitrixSinUsuario): string | null {
  if (!b.correo) return 'Sin correo en Bitrix24'
  if (b.correo_ya_es) return 'Ese correo ya tiene usuario: pulsa «Recalcular»'
  return null
}

/** Los roles del CRM que se pueden dar al invitar: nunca uno que cambie los ajustes. «empleado» por defecto. */
export function rolesParaInvitar<R extends { clave: string; ajustes: boolean }>(roles: R[]): { elegibles: R[]; porDefecto: string | null } {
  const elegibles = roles.filter((r) => !r.ajustes)
  const porDefecto = elegibles.find((r) => r.clave === 'empleado')?.clave ?? elegibles[0]?.clave ?? null
  return { elegibles, porDefecto }
}

export interface ResultadoInvitar { nombre: string; ok: boolean; enviada: boolean; motivo: string | null }

const plural = (k: number, uno: string, varios: string) => `${n(k)} ${k === 1 ? uno : varios}`

/** «Creados 9 usuarios. Invitaciones enviadas a 9 correos.» y, si hay, los que fallan con su motivo (regla 8). */
export function fraseDelLote(rs: ResultadoInvitar[], enviar = true): { frase: string; fallos: string[] } {
  const bien = rs.filter((r) => r.ok)
  const enviadas = bien.filter((r) => r.enviada).length
  const partes: string[] = []
  if (bien.length && !enviar) {
    partes.push(`Creados ${plural(bien.length, 'usuario', 'usuarios')}. No se ha mandado ningún correo: cuando quieras, pulsa «Enviar invitación» en cada uno o «Enviar a todos los pendientes».`)
  } else if (bien.length) partes.push(`Creados ${plural(bien.length, 'usuario', 'usuarios')}. Invitaciones enviadas a ${plural(enviadas, 'correo', 'correos')}.`)
  else partes.push('No se ha creado ningún usuario.')
  const fallos = [
    ...rs.filter((r) => !r.ok).map((r) => `${r.nombre}: ${r.motivo ?? 'sin motivo'}`),
    ...(enviar ? bien.filter((r) => !r.enviada) : []).map((r) => `${r.nombre}: creado, pero el correo no ha salido${r.motivo ? ` (${r.motivo})` : ''}`),
  ]
  return { frase: partes.join(' '), fallos }
}

/** Los grupos de posibles duplicados, con sus usuarios (los que ya no están, fuera; grupos de dos o más). */
export function gruposDeDuplicados(p: PersonasReparto): UsuarioSumied[][] {
  const por = new Map(p.usuarios.map((u) => [u.user_id, u]))
  const vistos = new Set<string>()
  const grupos: UsuarioSumied[][] = []
  for (const g of p.duplicados) {
    const clave = [...g].sort().join(',')
    if (vistos.has(clave)) continue
    vistos.add(clave)
    const us = g.map((id) => por.get(id)).filter((u): u is UsuarioSumied => !!u)
    if (us.length > 1) grupos.push(us)
  }
  return grupos
}

// ── Usuarios creados sin invitar: los que nunca terminaron la bienvenida (user_profiles.welcome_completed_at nulo) ───

export interface PerfilBienvenida { userId: string; welcomeCompletedAt: string | null; active: boolean }

/** Los usuarios de la lista que siguen sin terminar la bienvenida (los mismos a los que invitar-persona manda el enlace). */
export function sinInvitar(p: PersonasReparto, perfiles: PerfilBienvenida[]): UsuarioSumied[] {
  const pendientes = new Set(perfiles.filter((x) => x.active && !x.welcomeCompletedAt).map((x) => x.userId))
  return p.usuarios.filter((u) => pendientes.has(u.user_id))
}

/** Lo que se pregunta antes de mandar a todos: «Se mandará el correo de bienvenida a 3 personas: A, B y C.» */
export function preguntaEnviarATodos(us: { nombre: string; correo: string }[]): string {
  const nombres = us.map((u) => u.nombre || u.correo)
  const lista = nombres.length <= 1 ? nombres.join('') : `${nombres.slice(0, -1).join(', ')} y ${nombres[nombres.length - 1]}`
  return `Se mandará el correo de bienvenida a ${plural(us.length, 'persona', 'personas')}: ${lista}.`
}

export interface ResultadoEnvio { nombre: string; ok: boolean; enviada: boolean; motivo: string | null }

/** Un envío (o un lote), con contenido: a quién ha salido y a quién no, con su motivo (regla 8). */
export function fraseDelEnvio(rs: ResultadoEnvio[]): { frase: string; fallos: string[]; hecho: boolean } {
  const enviadas = rs.filter((r) => r.ok && r.enviada)
  const frase = rs.length === 1 && enviadas.length === 1
    ? `Invitación enviada a ${enviadas[0].nombre}: le ha llegado el correo para poner su contraseña; el enlace caduca en 7 días.`
    : `Invitaciones enviadas a ${plural(enviadas.length, 'persona', 'personas')} de ${n(rs.length)}${enviadas.length ? `: ${enviadas.map((r) => r.nombre).join(', ')}` : ''}.`
  const fallos = rs.filter((r) => !r.ok || !r.enviada).map((r) => `${r.nombre}: ${r.ok ? 'el correo no ha salido' : 'no se ha podido'}${r.motivo ? ` (${r.motivo})` : ''}`)
  return { frase, fallos, hecho: enviadas.length > 0 }
}

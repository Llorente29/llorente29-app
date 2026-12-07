// src/modules/conta/administracion/usuarios.ts
// Usuarios y entrada (05/12) · Lo de «Mantenimiento de usuarios» que no es pantalla: el tipo, el borrador vacío y las
// palabras (fechas y permisos).
import { rpc, tabla } from '@/modules/conta/services/bd'

export interface UsuarioDespacho {
  id: string; numero: number; nombre: string; apellidos: string | null; nif: string | null; correo: string | null
  categoria: string | null; cargo: string | null; area: string | null; clave_temporal: boolean; caduca_el: string | null
  alta_el: string; baja_el: string | null; notas_agenda: boolean; rol: string | null; ultima_entrada: string | null
}

export type Borrador = Partial<UsuarioDespacho> & { rol?: string | null }

export const VACIO: Borrador = { nombre: '', apellidos: '', nif: '', correo: '', categoria: '', cargo: '', area: '', caduca_el: null, notas_agenda: false, rol: 'worker' }

/** dd/mm/aaaa desde AAAA-MM-DD; vacío si no hay. */
export function fecha(d: string | null | undefined): string {
  return d ? d.slice(0, 10).split('-').reverse().join('/') : ''
}

/** El rol en palabras, como los permisos de ERP10. */
export function rolEnPalabras(rol: string | null | undefined): string {
  return rol === 'admin' ? 'Administrador' : rol === 'manager' ? 'Encargado' : 'Usuario'
}


/** Lo que pinta la pantalla: los usuarios, si quien mira es administrador y la dirección del despacho. */
export async function leerUsuarios(cuenta: string): Promise<{ lista: UsuarioDespacho[]; esAdmin: boolean; direccion: string | null }> {
  const [lista, esAdmin, { data: cuentaFila }] = await Promise.all([
    rpc<UsuarioDespacho[]>('conta_usuarios_del_despacho', { p_account: cuenta }),
    rpc<boolean>('current_user_es_admin_de', { p_account: cuenta }),
    tabla('accounts').select('despacho_direccion').eq('id', cuenta).maybeSingle(),
  ])
  return { lista: lista ?? [], esAdmin: esAdmin === true, direccion: (cuentaFila as { despacho_direccion?: string | null } | null)?.despacho_direccion ?? null }
}

/**
 * Permisos · «Administrador», como ERP10: marcado, el rol de administrador; desmarcado, el que tenía si no era
 * administrador (un «Encargado» de antes sigue siéndolo) y, si lo era, usuario normal.
 */
export function rolAlMarcar(administrador: boolean, rolAnterior: string | null | undefined): string {
  if (administrador) return 'admin'
  return rolAnterior === 'manager' ? 'manager' : 'worker'
}

/**
 * Dar de baja como ERP10: con la Fecha baja de la ficha. Qué hay que hacer al guardar (null: nada): poner la fecha nueva
 * («baja») o, si se ha quitado, volver a darle de alta («alta»).
 */
export function cambiosDeBaja(antes: string | null | undefined, ahora: string | null | undefined): { accion: 'baja'; fecha: string } | { accion: 'alta'; fecha?: undefined } | null {
  const a = antes || null, b = ahora || null
  if (a === b) return null
  if (b) return { accion: 'baja', fecha: b }
  return { accion: 'alta' }
}

// ── Administración › Configuración («Configuración de la aplicación» de ERP10) ─────────────────────────────────────────

/** Lo que Sumied ya sabe y la ventana enseña en su sitio de ERP10. Todo puede faltar (null). */
export interface DatosConfiguracion {
  /** Empresa del despacho: el nombre (razón social de la cuenta, o su nombre). */
  empresaDespacho: string | null
  /** Datos administrador: el primer administrador del despacho dado de alta (por número). */
  administrador: string | null
  /** Datos generales del presentante: los de la cuenta del despacho. */
  presentante: { nif: string | null; nombre: string | null; domicilio: string | null; codigoPostal: string | null; poblacion: string | null
    provincia: string | null; telefono: string | null; correo: string | null }
}

const txt = (v: unknown): string | null => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null)

/** Pura: de la fila de `accounts` y la lista de usuarios, lo que pinta la ventana. Sin inventar nada. */
export function datosConfiguracion(fila: Record<string, unknown> | null, usuarios: Pick<UsuarioDespacho, 'numero' | 'nombre' | 'apellidos' | 'rol' | 'baja_el'>[]): DatosConfiguracion {
  const f = fila ?? {}
  const b = f.billing_address && typeof f.billing_address === 'object' ? f.billing_address as Record<string, unknown> : {}
  const razon = txt(f.legal_name) ?? txt(f.name)
  const admin = [...usuarios].sort((a, z) => a.numero - z.numero).find((u) => u.rol === 'admin' && !u.baja_el)
  return {
    empresaDespacho: razon,
    administrador: admin ? [admin.nombre, admin.apellidos].map(txt).filter(Boolean).join(' ') || null : null,
    presentante: {
      nif: txt(f.cif), nombre: txt(f.legal_name), domicilio: txt(b.street), codigoPostal: txt(b.postalCode), poblacion: txt(b.city),
      provincia: txt(b.province), telefono: txt(f.billing_phone), correo: txt(f.billing_email),
    },
  }
}

/** Administración › Configuración: la dirección del despacho, si quien mira es administrador y lo demás que ya hay. */
export async function leerConfiguracion(cuenta: string): Promise<{ esAdmin: boolean; direccion: string | null; datos: DatosConfiguracion }> {
  const [esAdmin, lista, { data }] = await Promise.all([
    rpc<boolean>('current_user_es_admin_de', { p_account: cuenta }),
    rpc<UsuarioDespacho[]>('conta_usuarios_del_despacho', { p_account: cuenta }).catch(() => [] as UsuarioDespacho[]),
    tabla('accounts').select('despacho_direccion, name, legal_name, cif, billing_address, billing_email, billing_phone').eq('id', cuenta).maybeSingle(),
  ])
  const fila = (data as Record<string, unknown> | null) ?? null
  return { esAdmin: esAdmin === true, direccion: txt(fila?.despacho_direccion), datos: datosConfiguracion(fila, lista ?? []) }
}

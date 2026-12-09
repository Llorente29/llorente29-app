// src/modules/conta/inicio/modulos/administracion/vista.ts
//
// D5 · El Inicio de Administración, sin React ni base. NO calcula nada nuevo: cuenta lo que ya enseñan sus pantallas.
//   · Usuarios: los de «Mantenimiento de usuarios» (conta_usuarios_del_despacho): activos, de baja, con la clave
//     provisional, con la clave que caduca y los que nunca han entrado.
//   · Permisos: los de «Permisos por usuario» (conta_acceso_por_modulo): cuántos con cada perfil.
//   · Conexiones: ERP10 (la conexión de la cuenta y de la empresa abierta) y los bancos conectados (las mismas palabras
//     que Bancos, lineaConexion).
// Lo prueba tests/unit/modules/conta/d5inicio.

import type { UsuarioDespacho } from '@/modules/conta/administracion/usuarios'
import { PERFILES, type PersonaAcceso } from '@/modules/conta/administracion/permisos'
import type { ConexionErp10 } from '@/modules/conta/services/erp10ApiService'
import { lineaConexion, type ConexionCuenta } from '@/modules/conta/lib/agregadorBanco'
import type { Catalogo, DefTarjeta } from '../../marco/configInicio'

export type IdTarjetaAdministracion = 'usuarios' | 'permisos' | 'conexiones'

export const TARJETAS_ADMINISTRACION: readonly DefTarjeta<IdTarjetaAdministracion>[] = [
  { id: 'usuarios', titulo: 'Usuarios', dice: 'Quién entra, quién está de baja y lo que les falta (la clave, la primera entrada)', fuente: '«Mantenimiento de usuarios»' },
  { id: 'permisos', titulo: 'Permisos', dice: 'Cuántos usuarios con cada perfil', fuente: '«Permisos por usuario»' },
  { id: 'conexiones', titulo: 'Conexiones', dice: 'ERP10 y los bancos conectados: si están al día o fallan', fuente: 'La conexión con ERP10 y las cuentas conectadas de Bancos' },
]

export const CATALOGO_ADMINISTRACION: Catalogo<IdTarjetaAdministracion> = {
  tarjetas: TARJETAS_ADMINISTRACION,
  estandar: { version: 1, tarjetas: [{ id: 'usuarios', tamano: 'estrecho' }, { id: 'permisos', tamano: 'estrecho' }, { id: 'conexiones', tamano: 'estrecho' }] },
}

export function resumenUsuarios(us: readonly UsuarioDespacho[], hoy: string) {
  const activos = us.filter((u) => !u.baja_el || u.baja_el > hoy)
  const en30 = (d: string | null) => !!d && d.slice(0, 10) >= hoy && Date.parse(d.slice(0, 10)) - Date.parse(hoy) <= 30 * 86_400_000
  return {
    activos: activos.length,
    deBaja: us.length - activos.length,
    administradores: activos.filter((u) => u.rol === 'admin').length,
    clavePorCambiar: activos.filter((u) => u.clave_temporal).length,
    caduca: activos.filter((u) => en30(u.caduca_el)).length,
    caducada: activos.filter((u) => !!u.caduca_el && u.caduca_el.slice(0, 10) < hoy).length,
    nuncaEntro: activos.filter((u) => !u.ultima_entrada).length,
  }
}

/** Cuántas personas activas con cada perfil (en el orden de los perfiles; «Personalizado» al final). Sin ceros. */
export function porPerfil(ps: readonly PersonaAcceso[]): { perfil: string; etiqueta: string; n: number }[] {
  const activos = ps.filter((p) => p.activo)
  const etiquetas = [...PERFILES.map((p) => ({ id: p.id as string, etiqueta: p.etiqueta })), { id: 'personalizado', etiqueta: 'Personalizado' }]
  return etiquetas.map((e) => ({ perfil: e.id, etiqueta: e.etiqueta, n: activos.filter((p) => p.perfil === e.id).length })).filter((x) => x.n > 0)
}

export type EstadoErp10 = { nivel: 'ok' | 'aviso' | 'error' | 'no'; texto: string }

/** La conexión con ERP10, en palabras: sin claves, sin la empresa, conectada o con fallo. */
export function estadoErp10(c: ConexionErp10 | null, nombreEmpresa: string): EstadoErp10 {
  if (!c || !c.conClaves) return { nivel: 'no', texto: 'Sin conectar: no hay claves de ERP10 en la cuenta' }
  if (!c.sociedadId || !c.codigo.trim()) return { nivel: 'aviso', texto: `Las claves están; ${nombreEmpresa} no tiene su código de ERP10` }
  if (c.estado === 'connected') return { nivel: 'ok', texto: `Conectada · ${nombreEmpresa}, código ${c.codigo}` }
  return { nivel: 'error', texto: `${nombreEmpresa}: ${c.ultimoFallo ?? 'la conexión no está activa'}` }
}

/** Cada banco conectado, con la línea de Bancos. */
export const lineasBancos = (cs: readonly ConexionCuenta[], ahora: Date) => cs.map((c) => ({ banco: c.banco, linea: lineaConexion(c, ahora)! }))

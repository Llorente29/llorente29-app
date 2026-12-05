// src/modules/conta/administracion/permisos.ts
//
// Permisos como en ERP10 (Julio, 05/12, 20:26) · Lo que no es pantalla de «Control de accesos del usuario»: los módulos y
// sus apartados, los cinco perfiles (los mismos que conta_acceso_perfil en la base: lo comprueba la prueba unitaria), el
// resumen en una línea, a qué módulo y apartado va cada botón de la cinta (para apagar lo que no se puede) y las
// llamadas a la base. Lo que manda es el servidor (la puerta y la RLS de la 20261211T0200-0220): aquí solo se enseña.

import { rpc } from '@/modules/conta/services/bd'

export type IdModuloAcceso = 'administracion' | 'despacho' | 'contabilidad' | 'facturacion' | 'impuestos' | 'personal'
export type Nivel = 0 | 1 | 2 | 3
export type IdPerfil = 'administrador' | 'contable' | 'laboral' | 'consulta' | 'facturacion' | 'personalizado'

export interface ModuloAcceso { id: IdModuloAcceso; letra: string; etiqueta: string; apartados: { id: string; etiqueta: string }[] }

/** Los módulos de la ventana, en el orden de la barra de ERP10, y lo de dentro de cada uno. */
export const MODULOS_ACCESO: ModuloAcceso[] = [
  { id: 'administracion', letra: 'A', etiqueta: 'Administración', apartados: [{ id: 'usuarios', etiqueta: 'Usuarios, permisos e informe de accesos' }] },
  { id: 'despacho', letra: 'D', etiqueta: 'Despacho', apartados: [{ id: 'clientes', etiqueta: 'Clientes del despacho' }, { id: 'portal', etiqueta: 'Portal de los clientes' }] },
  { id: 'personal', letra: 'L', etiqueta: 'Laboral', apartados: [{ id: 'laboral', etiqueta: 'Personas, contratos y nóminas' }] },
  {
    id: 'contabilidad', letra: 'C', etiqueta: 'Contabilidad', apartados: [
      { id: 'definiciones', etiqueta: 'Definiciones' }, { id: 'asientos', etiqueta: 'Asientos' }, { id: 'tesoreria', etiqueta: 'Bancos y tesorería' },
      { id: 'importaciones', etiqueta: 'Importaciones' }, { id: 'listados', etiqueta: 'Listados' }, { id: 'cierre', etiqueta: 'Cierre y apertura' },
    ],
  },
  {
    id: 'facturacion', letra: 'F', etiqueta: 'Facturación', apartados: [
      { id: 'ventas', etiqueta: 'Ventas y cobros' }, { id: 'compras', etiqueta: 'Compras y pagos' }, { id: 'cuotas', etiqueta: 'Clientes y cuotas' },
      { id: 'emitir', etiqueta: 'Emitir y salida a ERP10' }, { id: 'envio', etiqueta: 'Enviar las facturas' },
    ],
  },
  { id: 'impuestos', letra: 'O', etiqueta: 'Obligaciones', apartados: [{ id: 'impuestos', etiqueta: 'Impuestos' }, { id: 'certificados', etiqueta: 'Certificados' }] },
]

export const NIVELES: { n: Nivel; etiqueta: string }[] = [{ n: 1, etiqueta: 'Ver' }, { n: 2, etiqueta: 'Modificar' }, { n: 3, etiqueta: 'Borrar' }]

export type Modulos = Partial<Record<IdModuloAcceso, Nivel>>
export type Apartados = Record<string, Nivel>

/** Los cinco perfiles de partida. IGUAL que conta_acceso_perfil (20261211T0200): lo comprueba la prueba unitaria. */
export const PERFILES: { id: Exclude<IdPerfil, 'personalizado'>; etiqueta: string; modulos: Record<IdModuloAcceso, Nivel>; apartados: Apartados }[] = [
  { id: 'administrador', etiqueta: 'Administrador', modulos: { administracion: 3, despacho: 3, contabilidad: 3, facturacion: 3, impuestos: 3, personal: 3 }, apartados: {} },
  { id: 'contable', etiqueta: 'Contable', modulos: { administracion: 0, despacho: 3, contabilidad: 3, facturacion: 3, impuestos: 3, personal: 0 }, apartados: {} },
  { id: 'laboral', etiqueta: 'Laboral', modulos: { administracion: 0, despacho: 1, contabilidad: 0, facturacion: 0, impuestos: 0, personal: 3 }, apartados: {} },
  { id: 'consulta', etiqueta: 'Solo consulta', modulos: { administracion: 0, despacho: 1, contabilidad: 1, facturacion: 1, impuestos: 1, personal: 1 }, apartados: {} },
  { id: 'facturacion', etiqueta: 'Facturación', modulos: { administracion: 0, despacho: 1, contabilidad: 0, facturacion: 2, impuestos: 0, personal: 0 }, apartados: { 'facturacion.emitir': 1 } },
]

export const ETIQUETA_PERFIL: Record<IdPerfil, string> = {
  administrador: 'Administrador', contable: 'Contable', laboral: 'Laboral', consulta: 'Solo consulta', facturacion: 'Facturación', personalizado: 'Personalizado',
}

export interface Acceso {
  perfil: IdPerfil; modulos: Modulos; apartados: Apartados; todas: boolean; empresas: string[]
  rol?: string; sin_guardar?: boolean; cambiado_at?: string
}

/** Los míos (conta_acceso_mio): libre = sin límites (sin fila o Administrador). */
export type AccesoMio = ({ libre: true } | ({ libre: false } & Acceso)) | null

/** El nivel en un módulo y apartado: el del apartado si lo tiene; si no, el del módulo. */
export function nivelEn(a: Pick<Acceso, 'modulos' | 'apartados'>, modulo: IdModuloAcceso, apartado?: string | null): Nivel {
  const k = apartado ? `${modulo}.${apartado}` : null
  if (k && k in a.apartados) return a.apartados[k] ?? 0
  return a.modulos[modulo] ?? 0
}

/** El perfil que es: el de la lista si coincide en todo, si no «personalizado». */
export function perfilQueEs(modulos: Modulos, apartados: Apartados): IdPerfil {
  const limpio = (x: Apartados) => JSON.stringify(Object.keys(x).sort().map((k) => [k, x[k]]))
  const p = PERFILES.find((p) => MODULOS_ACCESO.every((m) => (modulos[m.id] ?? 0) === p.modulos[m.id]) && limpio(apartados) === limpio(p.apartados))
  return p?.id ?? 'personalizado'
}

/** El de partida de un perfil (copia: se puede tocar). */
export function dePerfil(id: Exclude<IdPerfil, 'personalizado'>): { modulos: Modulos; apartados: Apartados } {
  const p = PERFILES.find((x) => x.id === id) ?? PERFILES[0]
  return { modulos: { ...p.modulos }, apartados: { ...p.apartados } }
}

/** Quita los apartados que dicen lo mismo que su módulo (así «Igual para todo el módulo» no deja restos). */
export function sinRepetidos(modulos: Modulos, apartados: Apartados): Apartados {
  return Object.fromEntries(Object.entries(apartados).filter(([k, n]) => (modulos[k.split('.')[0] as IdModuloAcceso] ?? 0) !== n))
}

/**
 * El resumen, en una línea: «Jenny · Contable: Despacho, Contabilidad, Facturación y Obligaciones · 12 empresas · sin borrar».
 * Los módulos que entra; las empresas (todas o cuántas); y lo que no puede (sin borrar, solo ver) si vale para todos.
 */
export function resumen(nombre: string, a: Pick<Acceso, 'perfil' | 'modulos' | 'apartados' | 'todas' | 'empresas'>): string {
  const entra = MODULOS_ACCESO.filter((m) => nivelEn(a, m.id) >= 1 || m.apartados.some((x) => nivelEn(a, m.id, x.id) >= 1))
  if (!entra.length) return `${nombre} · ${ETIQUETA_PERFIL[a.perfil]}: no entra en ningún módulo`
  const nombres = entra.map((m) => m.etiqueta)
  const lista = nombres.length > 1 ? `${nombres.slice(0, -1).join(', ')} y ${nombres[nombres.length - 1]}` : nombres[0]
  const niveles = entra.flatMap((m) => [nivelEn(a, m.id), ...m.apartados.map((x) => nivelEn(a, m.id, x.id))]).filter((n) => n >= 1)
  const tope = Math.max(...niveles)
  const limite = tope === 1 ? ' · solo ver' : tope === 2 ? ' · sin borrar' : ''
  const empresas = a.todas ? 'todas las empresas' : a.empresas.length === 1 ? '1 empresa' : `${a.empresas.length} empresas`
  return `${nombre} · ${ETIQUETA_PERFIL[a.perfil]}: ${lista} · ${empresas}${limite}`
}

/**
 * A qué módulo y apartado va un botón de la cinta (para apagar lo que no se puede). Lo de la gestoría (cuotas, facturar el
 * mes) vive en la cinta de Despacho pero es Facturación, como decidió el P01f; los bancos de Utilidades, Tesorería.
 */
export function accesoDeBoton(modulo: string, pestana: string, grupo: string, boton: string): [IdModuloAcceso, string | null] | null {
  if (boton.startsWith('fav.')) return null
  switch (modulo) {
    case 'administracion': return ['administracion', 'usuarios']
    case 'personal': return ['personal', 'laboral']
    case 'impuestos': return ['impuestos', boton === 'certificados' ? 'certificados' : 'impuestos']
    case 'facturacion': return ['facturacion', pestana === 'compras' ? 'compras' : 'ventas']
    case 'despacho':
      if (boton === 'despacho') return ['despacho', 'clientes']
      if (boton === 'facturarMes') return ['facturacion', 'emitir']
      return ['facturacion', 'cuotas']
    case 'contabilidad':
      if (pestana === 'favoritos') return null
      if (pestana === 'sociedades') return ['impuestos', 'impuestos']
      if (pestana === 'utilidades') return grupo === 'Cierre' ? ['contabilidad', 'cierre'] : grupo === 'Bancos' ? ['contabilidad', 'tesoreria'] : ['contabilidad', null]
      if (pestana === 'asientos') return boton === 'conciliar' || boton === 'tesoreria' ? ['contabilidad', 'tesoreria'] : grupo === 'Cierre y apertura' ? ['contabilidad', 'cierre'] : ['contabilidad', 'asientos']
      if (pestana === 'definiciones' || pestana === 'importaciones' || pestana === 'listados') return ['contabilidad', pestana]
      return ['contabilidad', null]
    default: return null
  }
}

/** ¿Se puede pulsar? Sin límites, sí; con límites, si llega a ver en su módulo y apartado. */
export function puedeBoton(mio: AccesoMio, modulo: string, pestana: string, grupo: string, boton: string): boolean {
  if (!mio || mio.libre) return true
  const d = accesoDeBoton(modulo, pestana, grupo, boton)
  return !d || nivelEn(mio, d[0], d[1]) >= 1
}

/** ¿Sale el módulo en la barra? Con límites, solo si entra en algo de él (Despacho también por la gestoría). */
export function puedeModulo(mio: AccesoMio, modulo: string): boolean {
  if (!mio || mio.libre) return true
  const m = MODULOS_ACCESO.find((x) => x.id === modulo)
  if (!m) return true
  const algo = nivelEn(mio, m.id) >= 1 || m.apartados.some((x) => nivelEn(mio, m.id, x.id) >= 1)
  if (modulo === 'despacho') return algo || nivelEn(mio, 'facturacion', 'cuotas') >= 1 || nivelEn(mio, 'facturacion', 'emitir') >= 1
  return algo
}

// ── La base ─────────────────────────────────────────────────────────────────────────────────────────────────────────

export interface PersonaAcceso { user_id: string; nombre: string; rol: string; activo: boolean; perfil: string; modulos: Modulos; apartados: Apartados; todas: boolean; empresas: number }
export interface EmpresaAcceso { id: string; nombre: string; nif: string | null; lleva: string | null }
export interface FilaInforme { cuando: string; user_id: string | null; quien: string | null; sujeto: string | null; operacion: string; detalle: Record<string, unknown> }

export const leerMio = () => rpc<AccesoMio>('conta_acceso_mio', {})
export const leerDe = (cuenta: string, usuario: string) => rpc<Acceso>('conta_acceso_de', { p_account_id: cuenta, p_user_id: usuario })
export const leerPersonas = async (cuenta: string) => (await rpc<PersonaAcceso[]>('conta_acceso_por_modulo', { p_account_id: cuenta })) ?? []
export const leerEmpresas = async (cuenta: string) => (await rpc<EmpresaAcceso[]>('conta_acceso_empresas', { p_account_id: cuenta })) ?? []
export const guardarAcceso = (cuenta: string, usuario: string, a: Pick<Acceso, 'perfil' | 'modulos' | 'apartados' | 'todas' | 'empresas'>) =>
  rpc<Acceso>('conta_acceso_guardar', {
    p_account_id: cuenta, p_user_id: usuario, p_perfil: a.perfil, p_modulos: a.modulos, p_apartados: sinRepetidos(a.modulos, a.apartados),
    p_todas: a.todas, p_empresas: a.todas ? [] : a.empresas,
  })
export const leerInforme = async (cuenta: string, f: { desde?: string; hasta?: string; usuario?: string; operacion?: string }) =>
  (await rpc<FilaInforme[]>('conta_acceso_informe', {
    p_account_id: cuenta, p_desde: f.desde || null, p_hasta: f.hasta || null, p_user_id: f.usuario || null, p_operacion: f.operacion || null,
  })) ?? []

/** Las operaciones del informe, en palabras. */
export const OPERACIONES: Record<string, string> = {
  login_success: 'Entrada', login_failed: 'Entrada fallida', logout: 'Salida', welcome_completed: 'Primera entrada completada',
  password_reset_requested: 'Pide nueva contraseña', password_reset_completed: 'Contraseña repuesta',
  entrada_usuario: 'Entrada con usuario', entrada_usuario_fallida: 'Entrada con usuario fallida',
  permisos_cambiados: 'Permisos cambiados', usuario_alta: 'Alta de usuario', usuario_baja: 'Baja de usuario',
  usuario_vuelve: 'Vuelve a dar de alta', usuario_guardado: 'Ficha del usuario cambiada', clave_nueva: 'Clave temporal nueva',
  enlace_primera_entrada: 'Enlace de primera entrada',
}

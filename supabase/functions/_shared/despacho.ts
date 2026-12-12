// supabase/functions/_shared/despacho.ts
//
// Usuarios y entrada, como ERP10 (Julio, 05/12: «un usuario, su clave y a funcionar; en Administración les das de alta»;
// 20:26: la dirección propia por despacho). Lo puro, sin red ni base: lo usan las funciones de borde (conta-usuarios,
// conta-entrar) y la pantalla de entrada, para que digan lo mismo.
//
//   · La dirección del despacho sale del subdominio: qbo.sumied.com → «qbo». app, www, staging… no son despachos.
//   · Cada usuario de un despacho tiene su número (1, 2, 3…, como ERP10) y entra con su número o su nombre y su clave.
//     Por dentro es un usuario de Supabase con un correo interno que nadie ve (el patrón de Folvy con sus trabajadores,
//     manage-employee): u<número>.<cuenta>@usuario.sumied.app.
//   · Bloqueo: 5 fallos seguidos de un usuario en 15 minutos lo paran 15 minutos; 20 fallos desde una misma conexión
//     en 15 minutos, también. Siempre el mismo mensaje: nunca se dice si el usuario existe.

/** Dominio de Sumied: <dirección>.sumied.com es la entrada de un despacho. */
export const DOMINIO_SUMIED = 'sumied.com'

/** Subdominios que no son despachos: los de la aplicación, el correo y los que se reservan para Sumied. */
export const RESERVADAS = new Set([
  'app', 'www', 'staging', 'entrada', 'api', 'mail', 'correo', 'admin', 'soporte', 'ayuda', 'blog', 'static',
  'cdn', 'demo', 'pruebas', 'test', 'dev', 'sumied', 'folvy',
])

/** Dominio de los correos internos de los usuarios de despacho (nunca recibe correo; no se enseña). */
export const DOMINIO_INTERNO = 'usuario.sumied.app'

/** Minúsculas, sin tildes ni espacios a los lados. */
export function normalizarDireccion(raw: string): string {
  return raw.normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase()
}

/** Una dirección vale si tiene de 2 a 30 letras, cifras o guiones, no empieza ni acaba en guion y no está reservada. */
export function esDireccionValida(raw: string): boolean {
  const d = normalizarDireccion(raw)
  return /^[a-z0-9](?:[a-z0-9-]{0,28}[a-z0-9])?$/.test(d) && d.length >= 2 && !RESERVADAS.has(d)
}

/** Por qué no vale una dirección, en palabras; null si vale. */
export function porQueNoValeLaDireccion(raw: string): string | null {
  const d = normalizarDireccion(raw)
  if (d.length < 2) return 'La dirección tiene que tener al menos 2 letras.'
  if (d.length > 30) return 'La dirección no puede pasar de 30 letras.'
  if (!/^[a-z0-9-]+$/.test(d)) return 'Solo letras sin tildes, cifras y guiones (por ejemplo «qbo» o «asesoria-perez»).'
  if (d.startsWith('-') || d.endsWith('-')) return 'No puede empezar ni acabar en guion.'
  if (RESERVADAS.has(d)) return `«${d}» está reservada: elige otra.`
  return null
}

/**
 * La dirección del despacho por el nombre del ordenador al que se ha entrado (window.location.hostname).
 * qbo.sumied.com → «qbo». app.sumied.com, sumied.com, localhost, vistas previas… → null.
 */
export function direccionDeHost(host: string): string | null {
  const h = (host || '').trim().toLowerCase().replace(/\.$/, '')
  const sufijo = `.${DOMINIO_SUMIED}`
  if (!h.endsWith(sufijo)) return null
  const resto = h.slice(0, -sufijo.length)
  if (!resto || resto.includes('.')) return null
  return esDireccionValida(resto) ? resto : null
}

/** La dirección web de la entrada de un despacho. */
export function urlDelDespacho(direccion: string): string {
  return `https://${normalizarDireccion(direccion)}.${DOMINIO_SUMIED}`
}

/** El correo interno de un usuario de despacho: único por cuenta y número, y no cambia si cambia la dirección. */
export function correoInterno(cuentaId: string, numero: number): string {
  if (!Number.isInteger(numero) || numero < 1) throw new Error('El número de usuario tiene que ser 1 o más.')
  if (!/^[0-9a-f-]{36}$/i.test(cuentaId)) throw new Error('La cuenta no es válida.')
  return `u${numero}.${cuentaId.toLowerCase()}@${DOMINIO_INTERNO}`
}

/** ¿Es un correo interno de usuario de despacho? (no se le manda nada ni se enseña). */
export function esCorreoInterno(correo: string | null | undefined): boolean {
  return !!correo && correo.toLowerCase().endsWith(`@${DOMINIO_INTERNO}`)
}

/** Nombre para buscar: minúsculas, sin tildes y con un solo espacio. */
export function normalizarNombre(raw: string): string {
  return raw.normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase().replace(/\s+/g, ' ')
}

/** Lo que se ha escrito en «Usuario»: un número de usuario o un nombre. */
export function leerUsuario(raw: string): { numero: number } | { nombre: string } | null {
  const t = (raw || '').trim()
  if (!t) return null
  if (/^\d{1,6}$/.test(t)) {
    const n = Number(t)
    return n >= 1 ? { numero: n } : null
  }
  const nombre = normalizarNombre(t)
  return nombre.length >= 2 ? { nombre } : null
}

// ── Claves ────────────────────────────────────────────────────────────────────────────────────────────────────────────
//
// Julio, 05/12 00:22: «prefiero poner una contraseña en la pantalla de usuario y ya está. Y la contraseña simple».
// La pone el administrador en Administración › Usuarios; Sumied no añade reglas propias (ni mayúsculas, ni cifras): solo
// el mínimo de Supabase Auth (6 por defecto). Si el proyecto pide más, lo dice Supabase y se traduce (claveRechazada).

/** Lo mínimo que se pide a una contraseña: lo mismo que Supabase Auth por defecto. */
export const MINIMO_CLAVE = 6
/** Lo máximo que admite Supabase Auth. */
export const MAXIMO_CLAVE = 72

/** Por qué no vale una contraseña, en palabras; null si vale. Solo largo: nada de mayúsculas ni cifras. */
export function porQueNoValeLaClave(clave: string | null | undefined): string | null {
  const c = clave ?? ''
  if (!c) return 'Escribe la contraseña.'
  if ([...c].length < MINIMO_CLAVE) return `Mínimo ${MINIMO_CLAVE} caracteres.`
  if (c.length > MAXIMO_CLAVE) return `Máximo ${MAXIMO_CLAVE} caracteres.`
  return null
}

/**
 * Si Supabase Auth no acepta la contraseña (la política del proyecto pide más que Sumied), qué decirle al administrador.
 * null si el fallo no es de la contraseña.
 */
export function claveRechazada(fallo: { code?: string | null; message?: string | null } | null | undefined): string | null {
  const m = fallo?.message ?? ''
  const largo = /at least (\d+) characters/i.exec(m)
  if (largo) return `Mínimo ${largo[1]} caracteres.`
  if (/contain at least one character/i.test(m)) return 'Ahora mismo el sistema pide mayúsculas, minúsculas y números en la contraseña.'
  if (/known to be weak|easy to guess|pwned/i.test(m)) return 'Esa contraseña es de las más usadas y no se admite. Escribe otra.'
  if (fallo?.code === 'weak_password') return 'Esa contraseña no se admite. Escribe otra.'
  return null
}

// ── Bloqueo por intentos ──────────────────────────────────────────────────────────────────────────────────────────────

export const FALLOS_POR_USUARIO = 5
export const FALLOS_POR_CONEXION = 20
export const MINUTOS_VENTANA = 15

export interface Intento { ok: boolean; at: string }

/**
 * ¿Está parado? Cuenta los fallos dentro de la ventana desde el último acierto (un acierto pone el contador a cero).
 * Devuelve hasta cuándo, o null si puede intentarlo.
 */
export function paradoHasta(intentos: Intento[], limite: number, ahora: Date, minutos = MINUTOS_VENTANA): Date | null {
  const desde = ahora.getTime() - minutos * 60_000
  const orden = [...intentos].sort((a, b) => a.at.localeCompare(b.at))
  let fallos: number[] = []
  for (const i of orden) {
    const t = Date.parse(i.at)
    if (Number.isNaN(t)) continue
    if (i.ok) { fallos = []; continue }
    if (t >= desde) fallos.push(t)
  }
  if (fallos.length < limite) return null
  const ultimo = fallos[fallos.length - 1]
  const hasta = new Date(ultimo + minutos * 60_000)
  return hasta > ahora ? hasta : null
}

/** El mensaje de siempre cuando no se entra: no dice si el usuario existe. */
export const MENSAJE_NO_ENTRA = 'Usuario o clave no válidos.'
export const MENSAJE_PARADO = 'Demasiados intentos. Espera 15 minutos o pide a tu administrador que te ponga una clave nueva.'

// ── Estado del usuario ────────────────────────────────────────────────────────────────────────────────────────────────

export interface EstadoUsuario {
  baja_el: string | null
  caduca_el: string | null
}

/** ¿Puede entrar hoy? Con fecha de baja pasada o con la caducidad vencida, no. Fechas AAAA-MM-DD de Madrid. */
export function puedeEntrar(u: EstadoUsuario, hoy: string): boolean {
  if (u.baja_el && u.baja_el <= hoy) return false
  if (u.caduca_el && u.caduca_el < hoy) return false
  return true
}

/** Hoy en Madrid, AAAA-MM-DD. */
export function hoyMadrid(ahora: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' }).format(ahora)
}

/** Las horas que vale el enlace o el QR de primera entrada. */
export const HORAS_ENLACE = 48

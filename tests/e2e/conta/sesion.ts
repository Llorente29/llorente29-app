/// <reference lib="dom" />
// tests/e2e/conta/sesion.ts
//
// Entrar en staging-conta como uno de los dos usuarios de prueba SIN pasar por
// la pantalla de login: se pide la sesión a la API de autenticación y se deja
// en el almacenamiento del navegador, que es donde la busca supabase-js.
//
// Por qué no por la pantalla: el login llama a la edge function
// check-account-status y necesita los claims del custom_access_token_hook, y
// staging-conta solo tiene la base (ver docs/conta/staging.md). La app, una
// vez dentro, no usa esos claims.
//
// La contraseña llega por la variable CLAVE_PRUEBAS, que el workflow genera
// al azar en cada ejecución y no se imprime. Nunca está en el repositorio.
//
// USUARIOS POR FRENTE (C06, respuesta 2): cada frente (A, B, C y D) tiene sus
// propios dobles de los cuatro usuarios de prueba (seed_e2e_frentes_staging.sql),
// y su e2e solo cambia la contraseña de los suyos: dos frentes a la vez ya no se
// pisan. El frente lo pone el workflow en E2E_FRENTE, sacado de la rama. Sin
// frente, los de siempre. Las cuentas A y B son las mismas para todos; la C (la
// que vive sin empresa) es una por frente, porque el alta borra todas las suyas.

import { test, type Page } from '@playwright/test'
import { CON_EL_MENU_DE_ANTES } from './menuDeAntes'

export const STAGING_URL = 'https://oseymswjlzplqoxrfjzi.supabase.co'
export const CLAVE_STORAGE = 'sb-oseymswjlzplqoxrfjzi-auth-token'

/** El frente de esta ejecución ('a', 'b', 'c' o 'd'), o null: los usuarios de siempre. */
export const FRENTE = frenteDe(process.env.E2E_FRENTE)

// CARRIL (W02, paso 1c, 16/10): cada e2e entra en SU copia de las cuentas de
// prueba (scripts/e2e/carril.sh). El workflow pone el número en E2E_CARRIL.
// Un id de la plantilla en el carril N lleva su segundo grupo XOR N (los de
// las semillas, 0000, quedan con N en hexadecimal); un correo, «.carril-N»
// detrás de la parte local. La misma regla que
// scripts/e2e/carril/comun.sql: la comprueba tests/unit/e2e/carril.test.ts.
// Sin carril (otra rama con el workflow de antes), todo como antes.

/** El carril de esta ejecución (1 a 4095), o null. */
export const CARRIL = carrilDe(process.env.E2E_CARRIL)

export function carrilDe(valor: string | undefined): number | null {
  const v = (valor ?? '').trim()
  if (v === '') return null
  const n = Number(v)
  if (!Number.isInteger(n) || n < 1 || n > 4095) throw new Error(`E2E_CARRIL tiene que ser un número de 1 a 4095 o nada; es «${valor}».`)
  return n
}

/** El id de una fila de la plantilla en el carril (sin carril, el mismo). */
export function enCarril(id: string, carril: number | null = CARRIL): string {
  if (carril === null) return id
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id)) throw new Error(`enCarril: «${id}» no es un uuid`)
  return `${id.slice(0, 9)}${(parseInt(id.slice(9, 13), 16) ^ carril).toString(16).padStart(4, '0')}${id.slice(13)}`
}

/** El correo de un usuario de la plantilla en el carril: parte local + «.carril-N». */
export function correoDelCarril(correo: string, carril: number | null = CARRIL): string {
  if (carril === null) return correo
  const [local, dominio] = correo.toLowerCase().split('@')
  return `${local}.carril-${carril}@${dominio}`
}

/** El correo con el que entra esta ejecución: el del carril, si lo hay; si no, el del frente. */
export function correoDePrueba(correo: string): string {
  return CARRIL !== null ? correoDelCarril(correo) : correoDelFrente(correo)
}

export type Frente = 'a' | 'b' | 'c' | 'd'

export function frenteDe(valor: string | undefined): Frente | null {
  const v = (valor ?? '').trim().toLowerCase()
  if (v === '') return null
  if (v === 'a' || v === 'b' || v === 'c' || v === 'd') return v
  throw new Error(`E2E_FRENTE tiene que ser a, b, c, d o nada; es «${valor}».`)
}

/** El correo del usuario de prueba para el frente: a.admin@… → a.admin.frente-b@…; sin frente, el de siempre. */
export function correoDelFrente(correo: string, frente: Frente | null = FRENTE): string {
  if (!frente) return correo
  const [local, dominio] = correo.split('@')
  return `${local}.frente-${frente}@${dominio}`
}

export const CUENTA_A = { id: enCarril('c01a0000-0000-4000-8000-00000000000a'), email: correoDePrueba('a.admin@prueba.folvy.test') }
export const CUENTA_B = { id: enCarril('c01b0000-0000-4000-8000-00000000000b'), email: correoDePrueba('b.admin@prueba.folvy.test') }
/**
 * S01 · La cuenta SIN hostelería (Julio, 17/10): «Asesoría de Prueba Oeste», de
 * otra actividad, con su empresa marcada como no de hostelería. Semilla
 * seed_s01_cuenta_d_sin_hosteleria_staging.sql. Solo existe en los carriles.
 */
export const CUENTA_D = { id: enCarril('c01d0000-0000-4000-8000-00000000000d'), email: correoDePrueba('d.admin@prueba.folvy.test') }
/** El encargado de A (rol manager, no administrador): semilla seed_c00_encargado_prueba.sql. */
export const ENCARGADO_A = { id: enCarril('c01a0000-0000-4000-8000-0000000000a6'), email: correoDePrueba('a.encargado@prueba.folvy.test') }
/**
 * Una cuenta SIN empresa, para el alta a pantalla completa (N1bAlta): semilla
 * seed_c00_cuenta_c_sin_empresa.sql; con frente, la C de ese frente.
 */
export const CUENTA_C = {
  id: CARRIL !== null ? enCarril('c01c0000-0000-4000-8000-00000000000c')
    : FRENTE ? `e2e0000${FRENTE}-0000-4000-8000-00000000000c` : 'c01c0000-0000-4000-8000-00000000000c',
  email: correoDePrueba('c.admin@prueba.folvy.test'),
}
/**
 * DM1 · PR 1b · Una persona en DOS empresas: administradora de A (con
 * contabilidad) y de B (sin ella). Semilla seed_dm1_dos_empresas_staging.sql.
 */
export const DOS_EMPRESAS = { id: enCarril('c01a0000-0000-4000-8000-0000000000a8'), email: correoDePrueba('dos.empresas@prueba.folvy.test') }
/**
 * DM1 · El alta no encierra: administradora de «Obrador de Prueba Vacío» (sin
 * sociedad, la que abre la base) y de A. Semilla seed_dm1_alta_no_encierra_staging.sql.
 */
export const ALTA_DOS = { id: enCarril('d1e00000-0000-4000-8000-0000000000e1'), email: correoDePrueba('alta.dos@prueba.folvy.test') }
export const CUENTA_VACIA = enCarril('d1e00000-0000-4000-8000-00000000000e')
export const HERMANOS_RUIZ = enCarril('c01a0000-0000-4000-8000-0000000000a3')
export const CARNES_SUR = enCarril('c01b0000-0000-4000-8000-0000000000b3')

export function anonKey(): string {
  const k = process.env.VITE_SUPABASE_ANON_KEY
  if (!k) throw new Error('Falta VITE_SUPABASE_ANON_KEY')
  return k
}

export interface Sesion { access_token: string; refresh_token: string; expires_at: number; user: { id: string } }

/**
 * 26/12 · Las pruebas entran con el menú nuevo, el de todos. Las que aún miran el marco de antes están en una sola lista,
 * menuDeAntes.ts; quien pase `{ menu }` manda sobre ella. Va en el perfil tal como lo lee la app (la sesión guardada), sin
 * escribir nada en la base. `E2E_MENU=nuevo` pasa todas con el nuevo, para ver cuáles se pueden quitar de la lista.
 */
export type MenuDePrueba = 'nuevo' | 'antes'

/** El fichero de la prueba que corre, dentro de tests/e2e/conta/. */
const fichero = (): string => test.info().file.replaceAll('\\', '/').split('/tests/e2e/conta/')[1] ?? ''

function menuDeFabrica(): MenuDePrueba {
  const pedido = process.env.E2E_MENU
  if (pedido === 'nuevo' || pedido === 'antes') return pedido
  return CON_EL_MENU_DE_ANTES.has(fichero()) ? 'antes' : 'nuevo'
}

export async function pedirSesion(email: string, { menu = menuDeFabrica() }: { menu?: MenuDePrueba } = {}): Promise<Sesion> {
  const clave = process.env.CLAVE_PRUEBAS
  if (!clave) throw new Error('Falta CLAVE_PRUEBAS (la genera el workflow)')
  const r = await fetch(`${STAGING_URL}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: anonKey(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: clave }),
  })
  if (!r.ok) throw new Error(`No se pudo entrar como ${email}: HTTP ${r.status}`)
  const s = await r.json() as Sesion & { user: { user_metadata?: Record<string, unknown> } }
  // Nexo sale de fábrica en el menú de un despacho; las cuentas de prueba son empresas, así que las pruebas de Nexo lo encienden.
  const deNexo = fichero().startsWith('crm/') ? { sumied_crm: 'encendido' } : {}
  return { ...s, user: { ...s.user, user_metadata: { ...(s.user.user_metadata ?? {}), ...deNexo, sumied_menu: menu } } } as Sesion
}

/**
 * Deja la sesión en el navegador ANTES de que cargue la app.
 *
 * D6 · `aspecto`: el aspecto que ha ELEGIDO esta persona (de fábrica es el nuevo). Las pruebas de las pantallas de antes
 * piden `{ aspecto: 'hoy' }`: va en su perfil tal como lo lee la app (la sesión guardada) y en este navegador, sin
 * escribir nada en la base, así que no depende de lo que otra prueba dejara en el perfil.
 */
export async function entrarComo(page: Page, email: string, { aspecto, menu }: { aspecto?: 'hoy' | 'nuevo'; menu?: MenuDePrueba } = {}): Promise<Sesion> {
  const s = await pedirSesion(email, { menu })
  const guardada = aspecto
    ? { ...s, user: { ...s.user, user_metadata: { ...((s.user as { user_metadata?: Record<string, unknown> }).user_metadata ?? {}), sumied_aspecto: aspecto } } }
    : s
  await page.addInitScript(([clave, valor, elegido]) => {
    window.localStorage.setItem(clave, valor)
    if (elegido) window.localStorage.setItem('sumied.aspecto', elegido)
    // La franja «NO ES PRODUCCIÓN» va encima del menú nuevo y le quita alto. En producción no está: fuera, para medir la pantalla como la ve la persona.
    document.addEventListener('DOMContentLoaded', () => {
      const estilo = document.createElement('style')
      estilo.textContent = 'html:has(.m-marco) div[role="status"].bg-warning.sticky { display: none !important; }'
      document.head.append(estilo)
    })
  }, [CLAVE_STORAGE, JSON.stringify(guardada), aspecto ?? ''] as const)
  return s
}

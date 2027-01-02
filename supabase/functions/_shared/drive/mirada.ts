// supabase/functions/_shared/drive/mirada.ts
//
// REC4 (Julio, 02/01/2027) · CUÁNTAS CARPETAS TIENE CADA CLIENTE ACTIVO, quién las usa y quién entra en ellas. Solo lee Drive: ni crea, ni mueve, ni junta, ni borra, ni
// cambia permisos. Puro: la red entra por `f` (tests/conta/rec4/).

import { CARPETA } from './escritor.ts'
import type { Fetch } from './lector.ts'
import { rastrear, type CarpetaVista, type Por, type SinCarpeta } from './rastreo.ts'

const API = 'https://www.googleapis.com/drive/v3'
const SEIS_MESES_MS = 183 * 86_400_000
const DE_UNA_VEZ = 40
const MAX_DENTRO = 2000

export type Hallada = { party_id: string; folder_id: string; nombre: string; ruta: string; por: Por | 'suya'; en_clientes: boolean; de_varios: boolean; dentro: string[] }
export type PorMirar = { party_id: string | null; folder_id: string; dentro: string[] }
export type Acceso = { correo: string | null; tipo: string; rol: string; heredado: boolean; /** En una carpeta de dentro, no en la del cliente. */ dentro: boolean }
export type Mano = { correo: string; n: number; ultimo: string }
export type Mirada = {
  party_id: string | null; folder_id: string; ficheros: number | null; hay_mas: boolean; ultimo_en: string | null; ultimo_por: string | null; ultimo_persona_en: string | null
  manos: Mano[]; dueno: string | null; unidad: string | null; accesos: Acceso[]; se_puede_guardar: boolean | null; fallo: string | null
}

/** Las carpetas que hay dentro de una, a cualquier hondura. */
function losDeDentro(carpetas: readonly CarpetaVista[]): (id: string) => string[] {
  const hijas = new Map<string, string[]>()
  for (const c of carpetas) if (c.padre) (hijas.get(c.padre) ?? hijas.set(c.padre, []).get(c.padre)!).push(c.id)
  return (id) => {
    const r: string[] = [], visto = new Set([id])
    for (let cola = [id]; cola.length && r.length < MAX_DENTRO;) {
      const sig = cola.flatMap((x) => hijas.get(x) ?? []).filter((x) => !visto.has(x) && visto.add(x))
      r.push(...sig); cola = sig
    }
    return r.slice(0, MAX_DENTRO)
  }
}

/** Las carpetas de cada cliente: la que usa Sumied y las demás que pueden ser suyas, con todas las de dentro. */
export function hallar(o: { carpetas: readonly CarpetaVista[]; madre: string; clientes: readonly SinCarpeta[]; puestas: readonly { party_id: string; folder_id: string }[]; ocupadas: readonly string[] }): Hallada[] {
  const mapa = new Map(o.carpetas.map((c) => [c.id, c]))
  const dentro = losDeDentro(o.carpetas)
  const camino = (id: string) => {
    const r: string[] = []
    for (let x = mapa.get(id)?.padre ?? null; x && !r.includes(x) && r.length < 40; x = mapa.get(x)?.padre ?? null) r.push(x)
    return r
  }
  const otras = rastrear({ carpetas: o.carpetas, ficheros: { filas: [], completa: true }, madre: o.madre, ocupadas: new Set(o.ocupadas), clientes: o.clientes })
  return [
    ...o.puestas.map((p): Hallada => {
      const c = camino(p.folder_id)
      return { ...p, nombre: mapa.get(p.folder_id)?.nombre ?? '(no se ve)', ruta: [...c].reverse().map((x) => mapa.get(x)?.nombre ?? '…').join(' / '), por: 'suya', en_clientes: c.includes(o.madre), de_varios: false, dentro: dentro(p.folder_id) }
    }),
    ...otras.map((x): Hallada => ({ party_id: x.company_id, folder_id: x.folder_id, nombre: x.nombre, ruta: x.ruta, por: x.por, en_clientes: x.en_clientes, de_varios: x.de_varios, dentro: dentro(x.folder_id) })),
  ]
}

/**
 * REC5 · Las que alguien ha compartido: con dueño, y sin que se vea la de arriba (está en el Drive del dueño, y de ahí solo se ve esta). Quién es del despacho y de qué
 * cliente es cada correo lo dice la base.
 */
export function compartidas(carpetas: readonly CarpetaVista[]): { folder_id: string; nombre: string; dueno: string; dentro: string[] }[] {
  const vistas = new Set(carpetas.map((c) => c.id)), dentro = losDeDentro(carpetas)
  return carpetas.filter((c) => c.dueno && !c.unidad && !(c.padre && vistas.has(c.padre))).map((c) => ({ folder_id: c.id, nombre: c.nombre, dueno: c.dueno!, dentro: dentro(c.id) }))
}

type Permiso = { type?: string; role?: string; emailAddress?: string; permissionDetails?: { inherited?: boolean }[] }
type Papel = { createdTime?: string; modifiedTime?: string; lastModifyingUser?: { emailAddress?: string }; owners?: { emailAddress?: string }[]; appProperties?: Record<string, string> }

async function pedir<T>(f: Fetch, token: string, url: string): Promise<T> {
  for (let n = 0; ; n++) {
    const r = await f(url, { headers: { Authorization: `Bearer ${token}` } })
    const j = await r.json().catch(() => null) as (T & { error?: { message?: string } }) | null
    if (r.ok && j) return j
    if (n < 2 && (r.status === 429 || r.status >= 500)) { await new Promise((ok) => setTimeout(ok, 400 * (n + 1))); continue }
    throw new Error(`Drive: ${j?.error?.message ?? `HTTP ${r.status}`}`)
  }
}

const trozos = <T>(x: readonly T[], n: number) => Array.from({ length: Math.ceil(x.length / n) }, (_, i) => x.slice(i * n, i * n + n))
const accesosDe = (ps: readonly Permiso[] | undefined, dentro: boolean): Acceso[] => (ps ?? []).map((p) => ({
  correo: p.emailAddress?.toLowerCase() ?? null, tipo: p.type ?? '', rol: p.role ?? '', dentro,
  // Sin ningún detalle no se sabe: se toma por directo, que es lo que no hay que perder.
  heredado: !!p.permissionDetails?.length && p.permissionDetails.every((d) => d.inherited === true),
}))
/** Cuándo llegó: la fecha de dentro de un PDF subido puede ser de hace años, y la de subida, de hoy. */
const cuando = (p: Papel) => [p.createdTime, p.modifiedTime].filter((x): x is string => !!x).sort().at(-1) ?? null

/** Una carpeta por dentro: sus papeles más nuevos, quién los ha puesto y quién entra. */
export async function mirarUna(f: Fetch, token: string, c: PorMirar, ahora: number): Promise<Mirada> {
  const r: Mirada = { party_id: c.party_id, folder_id: c.folder_id, ficheros: null, hay_mas: false, ultimo_en: null, ultimo_por: null, ultimo_persona_en: null, manos: [], dueno: null, unidad: null, accesos: [], se_puede_guardar: null, fallo: null }
  try {
    const campos = 'driveId, owners(emailAddress), capabilities(canAddChildren), permissions(type,role,emailAddress,permissionDetails(inherited))'
    const raiz = await pedir<{ driveId?: string; owners?: { emailAddress?: string }[]; capabilities?: { canAddChildren?: boolean }; permissions?: Permiso[] }>(f, token, `${API}/files/${encodeURIComponent(c.folder_id)}?${new URLSearchParams({ fields: campos, supportsAllDrives: 'true' })}`)
    r.dueno = raiz.owners?.[0]?.emailAddress?.toLowerCase() ?? null
    r.unidad = raiz.driveId ?? null
    r.se_puede_guardar = raiz.capabilities?.canAddChildren ?? null
    const todos = accesosDe(raiz.permissions, false)
    if (r.unidad && !raiz.permissions) { // en una unidad compartida no vienen con la carpeta: se piden aparte
      const p = await pedir<{ permissions?: Permiso[] }>(f, token, `${API}/files/${encodeURIComponent(c.folder_id)}/permissions?${new URLSearchParams({ fields: 'permissions(type,role,emailAddress,permissionDetails(inherited))', pageSize: '100', supportsAllDrives: 'true' })}`).catch(() => ({ permissions: [] }))
      todos.push(...accesosDe(p.permissions, false))
    }
    const en = { includeItemsFromAllDrives: 'true', supportsAllDrives: 'true', corpora: 'allDrives' }
    const padres = (ids: readonly string[]) => `(${ids.map((x) => `'${x}' in parents`).join(' or ')}) and trashed = false`
    const papeles: Papel[] = []
    for (const ids of trozos([c.folder_id, ...c.dentro], DE_UNA_VEZ)) {
      const [p, h] = await Promise.all([
        pedir<{ files?: Papel[]; nextPageToken?: string }>(f, token, `${API}/files?${new URLSearchParams({ ...en, q: `${padres(ids)} and mimeType != '${CARPETA}'`, orderBy: 'createdTime desc', pageSize: '200', fields: 'nextPageToken, files(createdTime, modifiedTime, lastModifyingUser(emailAddress), owners(emailAddress), appProperties)' })}`),
        // A la de dentro se le puede haber dado permiso a alguien que no lo tiene en la de fuera: el cliente que solo ve «FACTURAS».
        c.dentro.length ? pedir<{ files?: { permissions?: Permiso[] }[] }>(f, token, `${API}/files?${new URLSearchParams({ ...en, q: `${padres(ids)} and mimeType = '${CARPETA}'`, pageSize: '200', fields: 'files(permissions(type,role,emailAddress,permissionDetails(inherited)))' })}`) : Promise.resolve({ files: [] as { permissions?: Permiso[] }[] }),
      ])
      papeles.push(...(p.files ?? []))
      if (p.nextPageToken) r.hay_mas = true
      for (const x of h.files ?? []) todos.push(...accesosDe(x.permissions, true).filter((a) => !a.heredado))
    }
    r.accesos = [...new Map(todos.map((a) => [`${a.correo}|${a.tipo}|${a.rol}|${a.heredado}|${a.dentro}`, a])).values()].slice(0, 200)
    r.ficheros = papeles.length
    const manos = new Map<string, Mano>()
    for (const p of papeles) {
      const t = cuando(p)
      if (!t) continue
      const correo = (p.lastModifyingUser?.emailAddress ?? p.owners?.[0]?.emailAddress)?.toLowerCase() ?? null
      const deSumied = !!p.appProperties?.gdr1_sha256
      if (!r.ultimo_en || t > r.ultimo_en) { r.ultimo_en = t; r.ultimo_por = deSumied ? 'Sumied' : correo }
      if (deSumied) continue
      if (!r.ultimo_persona_en || t > r.ultimo_persona_en) r.ultimo_persona_en = t
      if (!correo || ahora - Date.parse(t) > SEIS_MESES_MS) continue
      const m = manos.get(correo) ?? { correo, n: 0, ultimo: t }
      m.n++; if (t > m.ultimo) m.ultimo = t
      manos.set(correo, m)
    }
    r.manos = [...manos.values()].sort((a, b) => b.n - a.n).slice(0, 20)
  } catch (e) { r.fallo = (e as Error).message }
  return r
}

/** Todas las que dé tiempo, unas cuantas a la vez. Las demás, en la vuelta siguiente. */
export async function mirarTodas(f: Fetch, token: string, filas: readonly PorMirar[], ahora: () => number, hastaMs: number, aLaVez = 8): Promise<Mirada[]> {
  const hechas: Mirada[] = []
  let i = 0
  await Promise.all(Array.from({ length: aLaVez }, async () => {
    while (i < filas.length && ahora() < hastaMs) { const x = filas[i++]; hechas.push(await mirarUna(f, token, x, ahora())) }
  }))
  return hechas
}

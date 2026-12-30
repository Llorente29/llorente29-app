// supabase/functions/_shared/drive/rastreo.ts
//
// DRV2 (Julio, 24/12) · ¿DÓNDE ESTÁN LAS CARPETAS DE LOS CLIENTES QUE NO ESTÁN SUELTAS EN «CLIENTES»? Se miran todas las carpetas que alcanza el permiso
// de Drive del despacho (su unidad, las compartidas con él y las unidades compartidas) y se apuntan las que pueden ser de cada uno, con el porqué, para
// que decida una persona. No enciende ninguna lectura, no abre ningún fichero y no cambia nada en Drive. Puro: la red entra por `f` (tests/conta/drv2/).

import { nifLimpio, nifsDe, normalizarNombre } from './guardar.ts'
import { CARPETA } from './escritor.ts'
import type { Fetch } from './lector.ts'
import { porQueNoSeLee } from './aPunto.ts'

const ACCESO_DIRECTO = 'application/vnd.google-apps.shortcut'
const API = 'https://www.googleapis.com/drive/v3'
const MAX_BYTES = 10 * 1024 * 1024

export type CarpetaVista = { id: string; nombre: string; padre: string | null; unidad: string | null; /** El correo de su dueño; una unidad compartida no tiene. */ dueno?: string | null }
export type FicheroVisto = { nombre: string; padre: string | null; bytes: number | null; dueno?: string | null }
export type Lista<T> = { filas: T[]; completa: boolean }
export type Por = 'nif' | 'nombre' | 'comercial' | 'contiene' | 'codigo' | 'parte'
export type SinCarpeta = { company_id: string; nombres: string[]; comercial: string | null; nif: string | null; codigo: string | null }
export type Candidata = { company_id: string; folder_id: string; nombre: string; ruta: string; por: Por; en_clientes: boolean; unidad: string | null; de_varios: boolean; ficheros: number | null }

/** Todas las páginas de una consulta, hasta que se acabe el tiempo. */
async function paginas(f: Fetch, token: string, q: string, campos: string, ahora: () => number, hastaMs: number): Promise<Lista<Record<string, unknown>>> {
  const filas: Record<string, unknown>[] = []
  let pagina: string | undefined
  let completa = true
  do {
    if (ahora() > hastaMs) return { filas, completa: false }
    const p = new URLSearchParams({
      q, fields: `nextPageToken, incompleteSearch, files(${campos})`, pageSize: '1000', corpora: 'allDrives', includeItemsFromAllDrives: 'true', supportsAllDrives: 'true',
      ...(pagina ? { pageToken: pagina } : {}),
    })
    const r = await f(`${API}/files?${p}`, { headers: { Authorization: `Bearer ${token}` } })
    const j = await r.json().catch(() => null) as { files?: Record<string, unknown>[]; nextPageToken?: string; incompleteSearch?: boolean; error?: { message?: string } } | null
    if (!r.ok || !j) throw new Error(`Drive: ${j?.error?.message ?? `HTTP ${r.status}`}`)
    filas.push(...(j.files ?? []))
    if (j.incompleteSearch) completa = false
    pagina = j.nextPageToken
  } while (pagina)
  return { filas, completa }
}

const texto = (x: unknown) => (typeof x === 'string' ? x : null)
const correoDe = (x: unknown) => (Array.isArray(x) ? texto((x[0] as { emailAddress?: unknown } | undefined)?.emailAddress)?.toLowerCase() ?? null : null)
const primero = (x: unknown) => (Array.isArray(x) ? texto(x[0]) : null)

/** Las carpetas, y los accesos directos a una carpeta (cuentan como la carpeta a la que llevan, en el sitio donde está el acceso). */
export async function todasLasCarpetas(f: Fetch, token: string, ahora: () => number, hastaMs: number): Promise<Lista<CarpetaVista>> {
  const q = `(mimeType = '${CARPETA}' or (mimeType = '${ACCESO_DIRECTO}' and shortcutDetails.targetMimeType = '${CARPETA}')) and trashed = false`
  const r = await paginas(f, token, q, 'id, name, parents, driveId, owners(emailAddress), shortcutDetails(targetId)', ahora, hastaMs)
  const porId = new Map<string, CarpetaVista>()
  const directos: CarpetaVista[] = []
  for (const x of r.filas) {
    const destino = texto((x.shortcutDetails as { targetId?: unknown } | undefined)?.targetId)
    const c = { id: destino ?? String(x.id), nombre: String(x.name ?? ''), padre: primero(x.parents), unidad: texto(x.driveId), ...(correoDe(x.owners) ? { dueno: correoDe(x.owners) } : {}) }
    if (destino) directos.push(c)
    else porId.set(c.id, c)
  }
  for (const d of directos) if (!porId.has(d.id)) porId.set(d.id, d)
  return { filas: [...porId.values()], completa: r.completa }
}

/** Los PDF y las fotos subidos desde un día. */
export async function ficherosDesde(f: Fetch, token: string, desde: string, ahora: () => number, hastaMs: number): Promise<Lista<FicheroVisto>> {
  const q = `(mimeType = 'application/pdf' or mimeType contains 'image/') and createdTime >= '${desde}T00:00:00' and trashed = false`
  const r = await paginas(f, token, q, 'name, parents, size, owners(emailAddress)', ahora, hastaMs)
  return { completa: r.completa, filas: r.filas.map((x) => ({ nombre: String(x.name ?? ''), padre: primero(x.parents), bytes: x.size == null ? null : Number(x.size), ...(correoDe(x.owners) ? { dueno: correoDe(x.owners) } : {}) })) }
}

const palabras = (s: string | null) => normalizarNombre(s).split(' ').filter(Boolean)
const clave = (p: readonly string[]) => [...p].sort().join(' ')
const VACIAS = new Set(['DE', 'DEL', 'LA', 'LAS', 'LOS', 'EL', 'Y', 'E', 'EN', 'SL', 'SLU', 'SA', 'CB', 'SC'])
const deVerdad = (p: readonly string[]) => [...new Set(p.filter((x) => x.length > 1 && !VACIAS.has(x)))]
const ORDEN: Por[] = ['nif', 'nombre', 'comercial', 'contiene', 'codigo', 'parte']

/** Por qué una carpeta puede ser de un cliente, o null. De más seguro a menos: solo NIF y nombre bastan por sí solos; lo demás lo confirma una persona. */
export function porQueEsSuya(carpeta: string, c: SinCarpeta): Por | null {
  const nif = nifLimpio(c.nif)
  if (nif.length >= 8 && nifLimpio(carpeta).includes(nif)) return 'nif'
  if (nif && nifsDe(carpeta).some((x) => x !== nif)) return null // lleva el NIF de otro
  const h = palabras(carpeta), hv = new Set(deVerdad(h))
  const nombres = c.nombres.map(palabras).filter((n) => n.length)
  if (nombres.some((n) => n.length >= 2 && clave(n) === clave(h))) return 'nombre'
  const com = palabras(c.comercial)
  if (com.join('').length >= 4 && clave(com) === clave(h)) return 'comercial'
  const suyos = nombres.map(deVerdad)
  if (suyos.some((n) => n.length >= 2 && n.every((x) => hv.has(x)))) return 'contiene'
  const comunes = Math.max(0, ...suyos.map((n) => n.filter((x) => hv.has(x)).length))
  const cod = (c.codigo ?? '').replace(/^0+/, '')
  if (cod && comunes >= 1 && h.some((x) => /^\d+$/.test(x) && x.replace(/^0+/, '') === cod)) return 'codigo'
  // «Ana Pérez» para «Ana Pérez Gil»: todo lo que dice la carpeta está en su nombre.
  if (hv.size >= 2 && suyos.some((n) => [...hv].every((x) => n.includes(x)))) return 'parte'
  return null
}

export function rastrear(o: { carpetas: readonly CarpetaVista[]; ficheros: Lista<FicheroVisto>; madre: string; ocupadas: ReadonlySet<string>; clientes: readonly SinCarpeta[] }): Candidata[] {
  const mapa = new Map(o.carpetas.map((c) => [c.id, c]))
  const arriba = (id: string | null) => {
    const r: string[] = []
    for (let x = id; x && !r.includes(x) && r.length < 40; x = mapa.get(x)?.padre ?? null) r.push(x)
    return r
  }
  // Qué carpetas comparten alguna palabra con quién: comparar cada cliente con todas sería lento.
  const indice = new Map<string, Set<number>>()
  o.carpetas.forEach((c, i) => {
    for (const p of [...palabras(c.nombre), ...nifsDe(c.nombre)]) { if (!indice.has(p)) indice.set(p, new Set()); indice.get(p)!.add(i) }
  })
  const limpias = o.carpetas.map((c) => nifLimpio(c.nombre))
  const halladas: Candidata[] = []
  for (const c of o.clientes) {
    const cuales = new Set<number>()
    for (const p of [...c.nombres.flatMap(palabras), ...palabras(c.comercial)]) if (!VACIAS.has(p)) for (const i of indice.get(p) ?? []) cuales.add(i)
    const nif = nifLimpio(c.nif)
    if (nif.length >= 8) limpias.forEach((n, i) => { if (n.includes(nif)) cuales.add(i) })
    const suyas = new Map<string, Por>()
    for (const i of cuales) {
      const h = o.carpetas[i]
      if (h.id === o.madre || arriba(h.id).some((x) => o.ocupadas.has(x))) continue
      const por = porQueEsSuya(h.nombre, c)
      if (por) suyas.set(h.id, por)
    }
    // Con una segura, las dudosas sobran; y de una dentro de otra, la de fuera.
    const mejor = Math.min(...[...suyas.values()].map((p) => ORDEN.indexOf(p)))
    const valen = [...suyas].filter(([, p]) => (mejor <= 1 ? ORDEN.indexOf(p) <= 1 : ORDEN.indexOf(p) === mejor))
    const ids = new Set(valen.map(([id]) => id))
    for (const [id, por] of valen) {
      const camino = arriba(id)
      if (camino.slice(1).some((x) => ids.has(x))) continue
      const h = mapa.get(id)!
      halladas.push({ company_id: c.company_id, folder_id: id, nombre: h.nombre, ruta: camino.slice(1).reverse().map((x) => mapa.get(x)?.nombre ?? '…').join(' / '),
        por, en_clientes: camino.includes(o.madre), unidad: h.unidad, de_varios: false, ficheros: null })
    }
  }
  const veces = new Map<string, number>()
  for (const x of halladas) veces.set(x.folder_id, (veces.get(x.folder_id) ?? 0) + 1)
  // Cuántos papeles se leerían de cada una: los de dentro, a cualquier hondura, sin los que por su nombre no son facturas recibidas.
  const cuenta = new Map<string, number>()
  for (const f of o.ficheros.filas) {
    if (f.bytes != null && f.bytes > MAX_BYTES) continue
    const camino = arriba(f.padre)
    camino.forEach((id, i) => {
      if (!veces.has(id)) return
      const ruta = camino.slice(0, i).reverse().map((x) => mapa.get(x)?.nombre ?? '').join('/')
      if (!porQueNoSeLee({ nombre: f.nombre, ruta })) cuenta.set(id, (cuenta.get(id) ?? 0) + 1)
    })
  }
  return halladas.map((x) => ({ ...x, de_varios: veces.get(x.folder_id)! > 1, ficheros: cuenta.get(x.folder_id) ?? 0 }))
}

/**
 * DRV6 · Un cliente al que puede referirse una carpeta aunque no diga su nombre entero: comparte con él dos palabras, o una de seis letras o más que no lleva
 * ningún otro («FACTURAS LUMBREX 2026»). Es una pista para quien lo mire: no se guarda como candidata ni se enciende nada.
 */
export function pistas(clientes: readonly SinCarpeta[]): (carpeta: string) => string[] {
  const de = new Map<string, Set<string>>()
  for (const c of clientes) for (const p of deVerdad([...c.nombres.flatMap(palabras), ...palabras(c.comercial)])) (de.get(p) ?? de.set(p, new Set()).get(p)!).add(c.company_id)
  return (carpeta) => {
    const veces = new Map<string, number>(), fuera = new Set<string>()
    for (const p of deVerdad(palabras(carpeta))) {
      const suyos = de.get(p)
      if (!suyos) continue
      if (p.length >= 6 && !/^\d+$/.test(p) && suyos.size === 1) fuera.add([...suyos][0])
      for (const c of suyos) veces.set(c, (veces.get(c) ?? 0) + 1)
    }
    const dos = [...veces].filter(([, n]) => n >= 2).map(([c]) => c)
    if (dos.length === 1) return dos // dos palabras de uno solo mandan sobre una suelta
    return [...fuera].slice(0, 3)
  }
}

export type SinDueno = { id: string | null; carpeta: string; dueno: string | null; en_clientes: boolean; ficheros: number; quizas: string[]; dentro: { ruta: string; ficheros: number; quizas: string[] }[] }

/**
 * DRV4 · Los papeles subidos desde ese día que no están ni en la carpeta de un cliente conocido ni en una que se le parezca. Sin esto, «no hay papeles de los
 * demás» era una suposición. DRV6: por la carpeta de más arriba que se ve, con el correo de su dueño (la que ha compartido un cliente es suya) y las pistas de
 * su nombre. Los sueltos, sin carpeta a la vista, por el dueño del fichero.
 */
export function sinCliente(o: { carpetas: readonly CarpetaVista[]; ficheros: Lista<FicheroVisto>; madre: string; conocidas: ReadonlySet<string>; clientes?: readonly SinCarpeta[] }, cuantas = 150): { ficheros: number; donde: SinDueno[] } {
  const mapa = new Map(o.carpetas.map((c) => [c.id, c]))
  const pista = pistas(o.clientes ?? [])
  const donde = new Map<string, SinDueno & { por: Map<string, { ruta: string; ficheros: number; quizas: string[] }> }>()
  let total = 0
  for (const f of o.ficheros.filas) {
    const camino: string[] = []
    for (let x = f.padre; x && !camino.includes(x) && camino.length < 40; x = mapa.get(x)?.padre ?? null) camino.push(x)
    if (camino.some((x) => o.conocidas.has(x))) continue
    total++
    // De arriba abajo, desde la primera que se ve: por encima puede haber carpetas del cliente que no ha compartido.
    const vistas = camino.reverse().filter((x) => mapa.has(x))
    const raiz = vistas.length ? mapa.get(vistas[0])! : null
    const dueno = raiz ? raiz.dueno ?? null : f.dueno ?? null
    const k = raiz ? raiz.id : `suelto:${dueno ?? ''}`
    const d = donde.get(k) ?? { id: raiz?.id ?? null, carpeta: raiz?.nombre ?? '(sin carpeta a la vista)', dueno, en_clientes: camino.includes(o.madre), ficheros: 0, quizas: raiz ? pista(raiz.nombre) : [], dentro: [], por: new Map() }
    d.ficheros++
    const dos = vistas.slice(1, 3).map((x) => mapa.get(x)!.nombre)
    const ruta = dos.join(' / ')
    const h = d.por.get(ruta) ?? { ruta, ficheros: 0, quizas: [...new Set(dos.flatMap(pista))] }
    h.ficheros++
    d.por.set(ruta, h)
    donde.set(k, d)
  }
  const mas = <T extends { ficheros: number }>(a: T, b: T) => b.ficheros - a.ficheros
  return {
    ficheros: total,
    donde: [...donde.values()].sort((a, b) => mas(a, b) || a.carpeta.localeCompare(b.carpeta)).slice(0, cuantas)
      .map(({ por, ...d }) => ({ ...d, dentro: [...por.values()].sort((a, b) => mas(a, b) || a.ruta.localeCompare(b.ruta)).slice(0, 40) })),
  }
}

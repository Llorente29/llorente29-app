// supabase/functions/_shared/crm/papelesPedidos.ts
//
// RECL1 · Lo que manda la página del cliente (mis-documentos.html), mirado antes de creérselo. Sin red (tests/unit/modules/conta/crm/papelesPedidos.test.ts).
export const MAX_FICHEROS = 40
export interface Envio { clave: string; ficheros: { ruta: string; nombre: string }[] }

const ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/

/** Los envíos bien formados, o null si algo no cuadra: ni uno a medias, ni dos veces el mismo documento o fichero. */
export function leerEnvios(x: unknown): Envio[] | null {
  if (!Array.isArray(x) || !x.length || x.length > 50) return null
  const claves = new Set<string>(), rutas = new Set<string>(), envios: Envio[] = []
  for (const e of x as { clave?: unknown; ficheros?: unknown }[]) {
    if (typeof e?.clave !== 'string' || !ID.test(e.clave) || claves.has(e.clave) || !Array.isArray(e.ficheros) || !e.ficheros.length || e.ficheros.length > 20) return null
    claves.add(e.clave)
    const ficheros: Envio['ficheros'] = []
    for (const f of e.ficheros as { ruta?: unknown; nombre?: unknown }[]) {
      if (typeof f?.ruta !== 'string' || typeof f.nombre !== 'string' || !f.nombre.trim() || rutas.has(f.ruta)) return null
      rutas.add(f.ruta); ficheros.push({ ruta: f.ruta, nombre: f.nombre.trim().slice(0, 120) })
    }
    envios.push({ clave: e.clave, ficheros })
  }
  return envios
}

/** ¿Está justo dentro de la carpeta de la petición? Ni en otra ni en una de dentro. */
export const esDeLaCarpeta = (ruta: string, carpeta: string): boolean =>
  ruta.startsWith(`${carpeta}/`) && /^[0-9a-f-]{36}-[^/\\]+$/.test(ruta.slice(carpeta.length + 1))

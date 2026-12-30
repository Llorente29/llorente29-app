// supabase/functions/conta-bdns/leer.ts
//
// SUB1 · Lo que contesta la web pública de la Base de Datos Nacional de Subvenciones, puesto como lo guarda conta_cyn_bdns_apuntar. Puro, para la prueba.
// Es tolerante a propósito: un campo que falte o cambie de forma queda vacío y la convocatoria sale «por mirar»; no se inventa nada.

export const BASE = 'https://www.infosubvenciones.es/bdnstrans/api'
export const POR_PAGINA = 200

const texto = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null)
const lista = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : [])
const llano = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase()
/** «2026-12-30», «2026-12-30T00:00:00» o «30/12/2026» → «2026-12-30». */
export function dia(v: unknown): string | null {
  const t = texto(v)
  const iso = t?.match(/^(\d{4})-(\d{2})-(\d{2})/), es = t?.match(/^(\d{2})\/(\d{2})\/(\d{4})/)
  const d = iso ? `${iso[1]}-${iso[2]}-${iso[3]}` : es ? `${es[3]}-${es[2]}-${es[1]}` : null
  return d && !Number.isNaN(Date.parse(d)) && new Date(d).toISOString().startsWith(d) ? d : null
}
const comoPide = (iso: string) => iso.split('-').reverse().join('%2F')
/** Solo una dirección de web: lo que venga de fuera acaba en un enlace de la pantalla. */
export function enlace(v: unknown): string | null {
  const t = texto(v)
  try { const u = new URL(t && /^[\w-]+(\.[\w-]+)+([/?#]|$)/.test(t) ? `https://${t}` : t ?? ''); return /^https?:$/.test(u.protocol) ? u.href : null } catch { return null }
}

export const urlLista = (desde: string, hasta: string, pagina: number): string =>
  `${BASE}/convocatorias/busqueda?vpd=GE&page=${pagina}&pageSize=${POR_PAGINA}&order=numeroConvocatoria&direccion=asc&fechaDesde=${comoPide(desde)}&fechaHasta=${comoPide(hasta)}`
export const urlDetalle = (numero: string): string => `${BASE}/convocatorias?vpd=GE&numConv=${encodeURIComponent(numero)}`

/** De tres en tres días: conta_cyn_bdns_desde vuelve tres atrás, así que un tramo a medias se repite entero en la pasada siguiente. */
export function tramos(desde: string, hoy: string): [string, string][] {
  const mas = (d: string, n: number) => new Date(Date.parse(d) + n * 86_400_000).toISOString().slice(0, 10), r: [string, string][] = []
  for (let a = desde; a <= hoy; a = mas(a, 3)) { const b = mas(a, 2); r.push([a, b < hoy ? b : hoy]) }
  return r
}

export interface FilaIndice { numero: string; titulo: string | null; nivel1: string | null; nivel2: string | null; nivel3: string | null; recibida_el: string }
export function leerLista(j: unknown): { filas: FilaIndice[]; ultima: boolean } {
  const o = (j ?? {}) as Record<string, unknown>
  if (!Array.isArray(o.content)) throw new Error('la lista no viene como se esperaba')
  const filas = lista(o.content).flatMap((c) => {
    const numero = String(c.numeroConvocatoria ?? '').trim(), recibida = dia(c.fechaRecepcion)
    return /^\d{1,12}$/.test(numero) && recibida ? [{ numero, titulo: texto(c.descripcion), nivel1: texto(c.nivel1), nivel2: texto(c.nivel2), nivel3: texto(c.nivel3), recibida_el: recibida }] : []
  })
  return { filas, ultima: o.last === true || o.content.length < POR_PAGINA }
}

export type Para = 'pyme' | 'gran_empresa' | 'entidad' | 'persona'
export function paraQuien(tipos: unknown): Para[] {
  const r = new Set<Para>()
  for (const t of lista(tipos).map((x) => llano(texto(x.descripcion) ?? ''))) {
    if (/PYME|QUE DESARROLLAN ACTIVIDAD/.test(t)) r.add('pyme')
    else if (/GRAN EMPRESA/.test(t)) r.add('gran_empresa')
    else if (/JURIDICAS QUE NO/.test(t)) r.add('entidad')
    else if (/FISICAS QUE NO/.test(t)) r.add('persona')
  }
  return [...r]
}

// Las letras de la CNAE cambiaron en 2025 (la Q era sanidad y ahora es educación) y la BDNS no dice cuál usa: con una letra manda el nombre.
const NOMBRES: [RegExp, string][] = [[/AGRICULTURA/, 'A'], [/EXTRACTIVAS/, 'B'], [/MANUFACTURERA/, 'C'], [/SUMINISTRO DE ENERGIA/, 'D'], [/SUMINISTRO DE AGUA/, 'E'], [/CONSTRUCCION/, 'F'], [/COMERCIO/, 'G'], [/TRANSPORTE/, 'H'],
  [/HOSTELERIA/, 'I'], [/FINANCIERAS/, 'L'], [/INMOBILIARIAS/, 'M'], [/CIENTIFICAS/, 'N'], [/ADMINISTRATIVAS/, 'O'], [/ADMINISTRACION PUBLICA/, 'P'], [/SANITARIAS/, 'R'], [/ARTISTICAS/, 'S'], [/EDUCACION/, 'Q'],
  [/EDICION/, 'J'], [/TELECOMUNICACIONES|INFORMATICA/, 'K'], [/OTROS SERVICIOS/, 'T'], [/HOGARES/, 'U'], [/EXTRATERRITORIALES/, 'V']]
/** La sección de la CNAE 2025, de «I» con su nombre, «56», «56.10» o «I.56». Nulo si no se entiende. */
export function seccion(codigo: unknown, nombre?: unknown): string | null {
  const t = String(codigo ?? '').trim().toUpperCase(), cifras = t.match(/^(?:[A-V]\W?)?(\d{2})/)
  if (cifras) {
    const d = Number(cifras[1])
    const tabla: [number, number, string][] = [[1, 3, 'A'], [5, 9, 'B'], [10, 33, 'C'], [35, 35, 'D'], [36, 39, 'E'], [41, 43, 'F'], [45, 47, 'G'], [49, 53, 'H'], [55, 56, 'I'], [58, 60, 'J'], [61, 63, 'K'], [64, 66, 'L'],
      [68, 68, 'M'], [69, 75, 'N'], [77, 82, 'O'], [84, 84, 'P'], [85, 85, 'Q'], [86, 88, 'R'], [90, 93, 'S'], [94, 96, 'T'], [97, 98, 'U'], [99, 99, 'V']]
    return tabla.find(([a, z]) => d >= a && d <= z)?.[2] ?? null
  }
  return /^[A-V]$/.test(t) ? NOMBRES.find(([r]) => r.test(llano(texto(nombre) ?? '')))?.[1] ?? null : null
}

/** El municipio, si la convoca un ayuntamiento o algo suyo: en lo LOCAL, el segundo nivel es el nombre del municipio o el de quien reúne a varios. */
export function municipio(nivel1: string | null, nivel2: string | null): string | null {
  return nivel1 && llano(nivel1) === 'LOCAL' && nivel2 && !/DIPUTACI|MANCOMUNI|COMARCA|CABILDO|CONSEJO|CONSELL|CONSORCI|FORAL|\bAREA\b|FEDERACI|ENTIDAD|AGRUPACI/.test(llano(nivel2)) ? nivel2 : null
}
/** Los códigos NUTS de España. «Todo el mundo» también es aquí. */
const zonas = (r: string[]) => [...new Set(r.flatMap((x) => (/^ES\d{0,3}\b/.test(x) ? [x.match(/^ES\d{0,3}/)![0]] : /TODO EL MUNDO|EUROPA/.test(llano(x)) ? ['ES'] : [])))]

/** El detalle. «fuera_por»: no le sirve a ningún cliente de un despacho, y por qué. */
export function leerDetalle(j: unknown): Record<string, unknown> {
  const o = (j ?? {}) as Record<string, unknown>
  if (!texto(o.descripcion) && !o.organo) throw new Error('el detalle no viene como se esperaba')
  const para = paraQuien(o.tiposBeneficiarios), tipo = texto(o.tipoConvocatoria)
  if (/concesi[oó]n directa.*instrumental/i.test(tipo ?? '')) return { fuera_por: 'Concesión directa: ya tiene quien la recibe' }
  if (para.length && !para.includes('pyme') && !para.includes('entidad')) return { fuera_por: para.includes('gran_empresa') ? 'Solo para grandes empresas' : 'Para personas sin actividad económica' }
  const organo = (o.organo ?? {}) as Record<string, unknown>, sectores = lista(o.sectores), regiones = lista(o.regiones).map((r) => texto(r.descripcion) ?? '').filter(Boolean)
  const secciones = sectores.map((s) => seccion(s.codigo, s.descripcion))
  const presupuesto = typeof o.presupuestoTotal === 'number' && Number.isFinite(o.presupuestoTotal) ? o.presupuestoTotal : null
  return {
    titulo: texto(o.descripcion), tipo, presupuesto, inicio: dia(o.fechaInicioSolicitud), fin: dia(o.fechaFinSolicitud), abierta: typeof o.abierto === 'boolean' ? o.abierto : null,
    texto_inicio: texto(o.textInicio), texto_fin: texto(o.textFin), para,
    regiones: zonas(regiones), regiones_nombre: regiones.map((r) => r.replace(/^[A-Z]{2,4}\d{0,3}\s*-\s*/, '')),
    municipio: municipio(texto(organo.nivel1), texto(organo.nivel2)),
    // Con un sector que no se entiende no se filtra por actividad: podría dejar fuera a quien sí puede.
    secciones: secciones.some((s) => !s) ? [] : [...new Set(secciones)], sectores_nombre: sectores.map((s) => texto(s.descripcion)).filter(Boolean),
    finalidad: texto(o.descripcionFinalidad), instrumentos: lista(o.instrumentos).map((i) => texto(i.descripcion)).filter(Boolean),
    bases_url: enlace(o.urlBasesReguladoras), sede_url: enlace(o.sedeElectronica),
  }
}

// supabase/functions/_shared/erp10LaboralNominas.ts
//
// LAB3g · LAS NÓMINAS ANTERIORES DE UNA EMPRESA, por la conexión con el laboral de Cegid y SOLO LEYENDO (erp10Laboral.ts).
//   · Qué meses tiene (totalNominas), las nóminas de cada mes con sus importes (getListadoNominas) y el PDF de cada una (getPDFNomina).
//   · Un mes se da entero o falla: el total que dice Cegid tiene que ser lo que ha llegado, y no menos de lo que decía la lista de meses.
//   · La lista de nóminas no trae el NIF: sale del trabajador (getEmpleadosLITE). De quién es cada una lo decide la base, por empresa y NIF.
//   · Un importe que Cegid no da es null, no cero.
//   · Los fallos se dicen sin datos de nadie: ni nombres, ni NIF, ni importes.
// Sin dependencias de Deno: la base y el almacén se pasan desde fuera. Lo prueba tests/unit/modules/conta/laboral/erp10LaboralNominas.test.ts.

import { fechaErp10 } from './erp10Empresas.ts'
import { codigoDiezNom, FalloDiezNom, SIN_PERMISO, type ClienteDiezNom } from './erp10Laboral.ts'
import { listaDeTrabajadores } from './erp10LaboralTraer.ts'

type Fila = Record<string, unknown>
export interface MesCegid { anio: number; mes: number; nominas: number }
export interface NominaLeida {
  trabajador: number; contrato: number; recibo: number; liquidacion: boolean; nif: string | null; desde: string | null; hasta: string | null
  devengado: number | null; deducciones: number | null; liquido: number | null; prorrata_pagas: number | null
  ss_empresa: number | null; ss_trabajador: number | null; base_irpf: number | null; pct_irpf: number | null; irpf: number | null
}

const lista = (v: unknown): Fila[] =>
  (Array.isArray(v) ? v.flat(3) : [v]).filter((f): f is Fila => !!f && typeof f === 'object' && !Array.isArray(f))
const num = (v: unknown): number | null => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && /^\s*-?\d+([.,]\d+)?\s*$/.test(v) ? Number(v.replace(',', '.')) : NaN
  return Number.isFinite(n) ? Math.round((n + Math.sign(n) * 1e-9) * 100) / 100 : null
}
const entero = (v: unknown): number | null => { const n = num(v); return n !== null && Number.isInteger(n) && n >= 0 ? n : null }

/** El primer y el último día de una nómina: Cegid da el número del día dentro del mes (1 a 31). Si algún día diera la fecha entera, también vale. */
const dia = (v: unknown, anio: number, mes: number): string | null => {
  const n = entero(v)
  if (n === null || n < 1 || n > 31) return fechaErp10(v)
  return n <= new Date(Date.UTC(anio, mes, 0)).getUTCDate() ? `${anio}-${String(mes).padStart(2, '0')}-${String(n).padStart(2, '0')}` : null
}

/** Todas las filas de una lista paginada. Si no llegan las que dice Cegid, o llega alguna repetida al pasar de página, falla. */
async function listaEntera(api: ClienteDiezNom, ruta: string, orden: string, que: string): Promise<Fila[]> {
  const pagina = async (extra: string): Promise<{ filas: Fila[]; total: number | null }> => {
    const r = await api.get(`${ruta}${extra}`)
    if (r.status === 204) return { filas: [], total: 0 }
    const j = r.json as Fila | null
    if (!j || typeof j !== 'object' || !('datos' in j)) throw new FalloDiezNom(`Cegid ha contestado, pero no con ${que}.`, r.status)
    return { filas: lista(j.datos ?? []), total: entero(j.resultadosTotales) }
  }
  const primera = await pagina('')
  if (primera.total === null) throw new FalloDiezNom(`Cegid no dice cuántas filas tiene ${que}: no se puede saber si está entero.`)
  if (primera.filas.length === primera.total) return primera.filas
  const vistas = new Map<string, Fila>()
  let leidas = 0
  const junto = ruta.includes('?') ? '&' : '?'
  while (leidas < primera.total) {
    const p = await pagina(`${junto}$orderby=${orden}&$skip=${leidas}`)
    if (!p.filas.length) break
    leidas += p.filas.length
    for (const f of p.filas) vistas.set(JSON.stringify(f), f)
  }
  if (leidas !== primera.total || vistas.size !== primera.total) {
    throw new FalloDiezNom(`Cegid dice que ${que} tiene ${primera.total} filas y ha dado ${vistas.size}. No se guarda a medias.`)
  }
  return [...vistas.values()]
}

/** Los trabajadores de la empresa: el NIF de cada código y el año del alta más antigua. */
export async function trabajadoresDe(api: ClienteDiezNom, empresa: number, hoy: string): Promise<{ nifs: Map<number, string>; total: number; primerAnio: number | null }> {
  // Si contesta con otra empresa, no se sigue: serían las nóminas de otro cliente. Si no da la ficha, se sigue: la entrada ya es de esa empresa.
  let ficha: Fila | undefined
  try { ficha = lista((await api.get(`/api/Company/getEmpresa?empresa=${empresa}`)).json)[0] } catch (x) { if (paraTodo(x, api)) throw x }
  const suya = codigoDiezNom(ficha?.codigo)
  if (suya !== null && suya !== empresa) throw new FalloDiezNom(`Se ha pedido la empresa ${empresa} y Cegid ha contestado con la ${suya}.`)
  const todos = await listaDeTrabajadores(api, empresa)
  const nifs = new Map<number, string>()
  const anios: number[] = []
  for (const t of todos) {
    const c = codigoDiezNom(t.codigo), nif = typeof t.nif === 'string' ? t.nif.replace(/[^A-Za-z0-9]/g, '').toUpperCase() : ''
    if (c !== null && nif && !/^0*$/.test(nif)) nifs.set(c, nif)
    const alta = fechaErp10(t.fechaAlta)
    if (alta && alta <= hoy) anios.push(Number(alta.slice(0, 4)))
  }
  return { nifs, total: todos.length, primerAnio: anios.length ? Math.min(...anios) : null }
}

/**
 * Los meses con nóminas. Sin pedir año, puede que Cegid no los dé todos: si contesta con dos años o menos y hay gente de antes, se pregunta año a año;
 * si contesta con más, solo por el anterior al más viejo, y si ese tiene, por todos. De tres en tres.
 */
export async function mesesConNominas(api: ClienteDiezNom, empresa: number, primerAnio: number | null, hoy: string): Promise<MesCegid[]> {
  const ruta = `/api/Payroll/totalNominas/${empresa}`
  const meses = new Map<string, MesCegid>()
  const meter = (filas: Fila[], pedido: number | null) => {
    for (const f of filas) {
      const anio = entero(f.anio), mes = entero(f.mes), nominas = entero(f.nominas)
      if (anio === null || mes === null || nominas === null || anio < 1980 || mes < 1 || mes > 12) throw new FalloDiezNom('No se entiende la lista de meses con nóminas de Cegid.')
      if (pedido !== null && anio !== pedido) throw new FalloDiezNom(`Se han pedido las nóminas de ${pedido} y Cegid ha contestado con las de ${anio}.`)
      if (nominas > 0) meses.set(`${anio}-${mes}`, { anio, mes, nominas })
    }
  }
  meter(await listaEntera(api, ruta, 'anio,mes', 'la lista de meses con nóminas'), null)
  const actual = Number(hoy.slice(0, 4))
  const vistos = new Set([...meses.values()].map((m) => m.anio))
  const primero = Math.max(primerAnio ?? actual, 1980)
  const pedir = async (a: number) => {
    const filas = await listaEntera(api, `${ruta}?anio=${a}`, 'anio,mes', `la lista de meses con nóminas de ${a}`)
    meter(filas, a)
    return filas.length > 0
  }
  const anterior = Math.min(...vistos) - 1
  let todos = vistos.size <= 2
  if (!todos && anterior >= primero) todos = await pedir(anterior)
  if (todos) {
    const faltan: number[] = []
    for (let a = actual; a >= primero; a--) if (!vistos.has(a) && a !== (vistos.size > 2 ? anterior : null)) faltan.push(a)
    for (let i = 0; i < faltan.length; i += 3) await Promise.all(faltan.slice(i, i + 3).map(pedir))
  }
  return [...meses.values()].sort((a, b) => b.anio - a.anio || b.mes - a.mes)
}

/** Las nóminas de un mes, con el recibo numerado por trabajador: primero la mensual, después la liquidación. */
export async function nominasDelMes(api: ClienteDiezNom, empresa: number, anio: number, mes: number, nifs: Map<number, string>, esperadas = 0): Promise<NominaLeida[]> {
  const filas = await listaEntera(api, `/api/Payroll/getListadoNominas/${empresa}/${anio}/${mes}`, 'codigoTrabajador,codigoContratacionTrabajador', `la lista de nóminas de ${mes}/${anio}`)
  if (filas.length < esperadas) throw new FalloDiezNom(`Cegid dice que ${mes}/${anio} tiene ${esperadas} nóminas y ha dado ${filas.length}. No se guarda a medias.`)
  const leidas = filas.map((f): NominaLeida => {
    const trabajador = codigoDiezNom(f.codigoTrabajador), contrato = entero(f.codigoContratacionTrabajador)
    if (trabajador === null || contrato === null) throw new FalloDiezNom(`Una nómina de ${mes}/${anio} viene sin su trabajador o su contrato.`)
    if ((entero(f.ano) ?? anio) !== anio || (entero(f.mes) ?? mes) !== mes) throw new FalloDiezNom(`Se han pedido las nóminas de ${mes}/${anio} y Cegid ha contestado con otro mes.`)
    let desde = dia(f.primerDiaNominaMes, anio, mes), hasta = dia(f.ultimoDiaNominaMes, anio, mes)
    // Unas fechas que no son un tramo no se guardan.
    if (!desde || !hasta || hasta < desde) desde = hasta = null
    return {
      trabajador, contrato, recibo: 0, liquidacion: f.liquidacion === true || f.liquidacion === 'true' || f.liquidacion === 1, nif: nifs.get(trabajador) ?? null, desde, hasta,
      devengado: num(f.totalDevengado), deducciones: num(f.totalDeducciones), liquido: num(f.importeLiquido), prorrata_pagas: num(f.prorratasPagas),
      ss_empresa: num(f.importeSSocialEmpresa), ss_trabajador: num(f.importeSSocialTrabajador), base_irpf: num(f.baseIrpf), pct_irpf: num(f.porcIrpf), irpf: num(f.cuotaIrpf),
    }
  }).sort((a, b) => a.trabajador - b.trabajador || a.contrato - b.contrato || Number(a.liquidacion) - Number(b.liquidacion)
    || (a.desde ?? '').localeCompare(b.desde ?? '') || (a.devengado ?? 0) - (b.devengado ?? 0))
  const van = new Map<number, number>()
  for (const n of leidas) { n.recibo = (van.get(n.trabajador) ?? 0) + 1; van.set(n.trabajador, n.recibo) }
  return leidas
}

const empiezaPorPdf = (b: Uint8Array) => b.length > 4 && b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46

/** Una respuesta como texto. Si es un PDF en crudo, en base64: leerlo como texto lo rompería. */
export function textoDeRespuesta(b: Uint8Array): string {
  if (!empiezaPorPdf(b)) return new TextDecoder().decode(b)
  let s = ''
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000))
  return btoa(s)
}

/** Cegid contesta, pero esa nómina no tiene PDF: es cosa de ella, no de la conexión. */
export class SinPdf extends FalloDiezNom {}

/**
 * Si el PDF pinta algo: una letra, una imagen o una curva (hay quien dibuja las letras). Uno en blanco no se guarda como si fuera la nómina. Si no se puede mirar por dentro (cifrado,
 * otra compresión), se da por bueno: aquí solo se descarta lo que se ha visto vacío.
 */
export async function pintaAlgo(b: Uint8Array): Promise<boolean> {
  let s = ''
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000))
  if (/\/Encrypt\b/.test(s)) return true
  let mirados = 0
  for (const m of s.matchAll(/stream\r?\n/g)) {
    if (s.slice(Math.max(0, m.index - 3), m.index) === 'end') continue
    const desde = m.index + m[0].length, hasta = s.indexOf('endstream', desde)
    if (hasta < 0) return true
    const cabecera = s.slice(Math.max(0, s.lastIndexOf('obj', m.index)), m.index)
    if (/\/Subtype\s*\/Image\b/.test(cabecera)) return true
    // Una letra incrustada o los metadatos no pintan nada.
    if (/\/(FontFile|Length1|Metadata|XRef)\b/.test(cabecera)) continue
    let texto = s.slice(desde, hasta)
    if (/\/Filter/.test(cabecera)) {
      if (!/\/FlateDecode/.test(cabecera) || /\/Filter\s*\[\s*\/\w+\s*\//.test(cabecera)) return true
      try {
        const abierto = new Blob([b.subarray(desde, hasta)]).stream().pipeThrough(new DecompressionStream('deflate')).getReader()
        const d = new TextDecoder('latin1')
        texto = ''
        // El salto de línea de antes de «endstream» sobra y hace fallar el final: lo ya abierto vale.
        try { for (let t = await abierto.read(); !t.done; t = await abierto.read()) texto += d.decode(t.value, { stream: true }) } catch { if (!texto) return true }
      } catch { return true }
    }
    mirados++
    if (/[)>\]]\s*(Tj|TJ|'|")/.test(texto) || /\bBI\b[\s\S]*\bID\b/.test(texto) || /[\d.]\s+[cvy]\s/.test(texto)) return true
  }
  return mirados === 0
}

/** El PDF de una nómina, venga en crudo, en base64 o como lista de bytes. */
export async function pdfDeNomina(api: ClienteDiezNom, empresa: number, n: { anio: number; mes: number; trabajador: number; contrato: number }): Promise<Uint8Array> {
  let r
  try { r = await api.get(`/api/Payroll/getPDFNomina/${n.anio}/${n.mes}/${n.trabajador}/${empresa}/${n.contrato}`) } catch (x) {
    // Medido el 28/12: con unas nóminas da el PDF y con otras, un 500 en el acto y siempre las mismas. Es de esa nómina: se sigue con las demás.
    if (x instanceof FalloDiezNom && x.status === 500 && !/no está disponible/.test(x.message) && x.message !== SIN_PERMISO) throw new SinPdf('Cegid no ha podido hacer el PDF de esa nómina (500).', 500)
    throw x
  }
  let bytes: Uint8Array | null = null
  const v = r.json
  if (typeof v === 'string') {
    try { bytes = Uint8Array.from(atob(v.replace(/\s+/g, '')), (c) => c.charCodeAt(0)) } catch { /* no es base64 */ }
  } else if (Array.isArray(v) && v.every((x) => Number.isInteger(x) && (x as number) >= 0 && (x as number) < 256)) bytes = Uint8Array.from(v as number[])
  if (!bytes || !empiezaPorPdf(bytes)) throw new SinPdf('Cegid no ha dado un PDF para esa nómina.', r.status)
  if (!(await pintaAlgo(bytes))) throw new SinPdf('Cegid ha dado un PDF en blanco para esa nómina.', r.status)
  return bytes
}

const CONOCIDOS = ['object reference', 'timeout', 'timed out', 'deadlock', 'sequence contains', 'out of range', 'input string', 'could not find', 'not found', 'no existe', 'access denied', 'permission',
  'license', 'out of memory', 'printer', 'null', 'plantilla', 'connection', 'invalid column', 'truncated', 'convert']
/**
 * De un error de Cegid, lo que se puede apuntar en el registro: el tipo de excepción y cuáles de unas frases conocidas trae. Nunca su texto, que
 * puede llevar el nombre o el NIF de alguien.
 */
export function motivoDeCegid(texto: string): string {
  const tipos = [...new Set(texto.match(/\b(?:[A-Z][A-Za-z]+\.)*[A-Z][A-Za-z]{2,40}Exception\b/g) ?? [])].slice(0, 3)
  const bajo = texto.toLowerCase()
  return [`${texto.length} letras`, ...tipos, ...CONOCIDOS.filter((c) => bajo.includes(c))].join(' · ')
}

/** Lo que hace falta de fuera: la base y el almacén. */
export interface Fuera {
  guardarIndice(trabajadores: number, meses: MesCegid[]): Promise<void>
  falta(): Promise<{ meses: { anio: number; mes: number; nominas: number }[]; pdf: { anio: number; mes: number; trabajador: number; contrato: number }[] }>
  /** Guarda el mes y quita del almacén los PDF que ya no son de ninguna nómina. */
  guardarMes(anio: number, mes: number, filas: NominaLeida[]): Promise<{ guardadas: number; sin_persona: number; sin_nif: number }>
  mesFallido(anio: number, mes: number, porque: string): Promise<void>
  guardarPdf(n: { anio: number; mes: number; trabajador: number; contrato: number }, pdf: Uint8Array): Promise<void>
  pdfFallido(n: { anio: number; mes: number; trabajador: number; contrato: number }, porque: string): Promise<void>
}
export interface Vuelta { meses: number; nominas: number; sinPersona: number; sinNif: number; pdf: number; fallos: number; acabada: boolean; fallo: string | null }

/** Un fallo de Cegid, con su frase; lo demás (la red, el tiempo), sin decir más. */
export const porque = (x: unknown) => (x instanceof FalloDiezNom ? x.message : 'Cegid no ha contestado.')
/** Con esto no se sigue: no hay servidor o no hay permiso. */
const paraTodo = (x: unknown, api: ClienteDiezNom) => !api.dentro || (x instanceof FalloDiezNom && (x.message === SIN_PERMISO || /no está disponible/.test(x.message)))
const SEGUIDOS = 3

/** Una vuelta de una empresa: qué meses tiene (si toca), los meses que faltan y, con lo que quede de tiempo, los PDF. Lo guardado, guardado queda. */
export async function vuelta(api: ClienteDiezNom, o: { empresa: number; indice: boolean; hoy: string; queda: () => boolean }, f: Fuera): Promise<Vuelta> {
  const v: Vuelta = { meses: 0, nominas: 0, sinPersona: 0, sinNif: 0, pdf: 0, fallos: 0, acabada: false, fallo: null }
  let seguidos = 0
  // Solo lo que falla en Cegid se apunta y se sigue; un fallo al guardar es nuestro y para la vuelta.
  const leer = async <T>(que: () => Promise<T>, apuntar: (p: string) => Promise<void>): Promise<T | null> => {
    try { const r = await que(); seguidos = 0; return r } catch (x) {
      if (paraTodo(x, api)) throw x
      v.fallos++
      await apuntar(porque(x))
      if (!(x instanceof SinPdf) && ++seguidos >= SEGUIDOS) throw x
      return null
    }
  }
  try {
    const gente = await trabajadoresDe(api, o.empresa, o.hoy)
    if (o.indice) await f.guardarIndice(gente.total, await mesesConNominas(api, o.empresa, gente.primerAnio, o.hoy))
    for (const m of (await f.falta()).meses) {
      if (!o.queda()) return v
      const filas = await leer(() => nominasDelMes(api, o.empresa, m.anio, m.mes, gente.nifs, m.nominas), (p) => f.mesFallido(m.anio, m.mes, p))
      if (!filas) continue
      const r = await f.guardarMes(m.anio, m.mes, filas)
      v.meses++; v.nominas += r.guardadas; v.sinPersona += r.sin_persona; v.sinNif += r.sin_nif
    }
    // Los PDF se piden después de los meses: la lista se vuelve a mirar.
    const { pdf } = await f.falta()
    for (const n of pdf) {
      if (!o.queda()) return v
      const b = await leer(() => pdfDeNomina(api, o.empresa, n), (p) => f.pdfFallido(n, p))
      if (!b) continue
      await f.guardarPdf(n, b)
      v.pdf++
    }
    v.acabada = true
  } catch (x) {
    v.fallo = x instanceof FalloNuestro ? x.message : porque(x)
  }
  return v
}

/** Un fallo de la base o del almacén: no es de Cegid, y su frase no lleva datos de nadie. */
export class FalloNuestro extends Error {}

// supabase/functions/_shared/erp10LaboralLote.ts
//
// LAB3f · De lo leído en el laboral de Cegid a las fichas de Sumied, empresa a empresa, por las lab_listado_* de siempre. Una sola lógica para los dos
// caminos: la pantalla de una empresa (importar/traerConexion.ts, con la sesión) y «Actualizar con Cegid» (conta-laboral-actualizar, en el servidor).
// La base entra por «BaseLote». Sin red ni Deno. Lo prueba tests/unit/modules/conta/laboral/erp10LaboralTraer.test.ts.

/** Un fallo con una frase de aquí, que se puede enseñar y guardar: no nombra a nadie. */
export class FalloDeLote extends Error {}

export interface EmpresaAbierta { id: string; codigo: string; nombre: string }

/** Lo que devuelve la acción «traer»: total = deAlta + deBaja; filas, una por persona. */
export interface LecturaCegid {
  empresa: { codigo: number; nombre: string | null; nif: string | null }
  /** false: Cegid no ha dado la ficha de la empresa (va sin su NIF ni su cuenta de cotización). */
  empresaLeida: boolean
  total: number; deAlta: number; deBaja: number; pedidos: number
  columnas: [columna: string, dato: string][]
  columnasContratos: [columna: string, dato: string][]
  /** contratos: el que está en vigor (o el último) y los que ya acabaron, del más nuevo al más antiguo. */
  filas: { codigo: number; datos: Record<string, string>; contratos: Record<string, string>[]; vacio: string[]; avisos: string[]; aparta: string | null }[]
  avisos: string[]
}

export type HojaListado = 'trabajadores' | 'contratos'
export interface FilaDeLote { fila: number; datos: Record<string, string> }
export interface LeidoDeConexion {
  columnas: string[]; filas: FilaDeLote[]; ejemplos: Record<string, string[]>
  fuera: { totales: number; soloEmpresa: number; vacias: number }; filaCabecera: number; avisos: string[]
}

export interface ResumenEnsayo {
  filas: number
  acciones: { crear: number; completar: number; igual: number; espera_empresa: number; duda: number; ignorar: number }
  empresas: { crear: number; completar: number; espera_empresa: number }
  con_diferencias: number
  con_avisos: number
  centros_sin_casar: { company_id: string | null; centro: string; filas: number }[]
  ya_no_vienen: { employee_id: string; nombre: string; company_id: string }[]
  huella: string
}

export interface FilaEnsayada {
  id: string
  fila_n: number
  accion: 'crear' | 'completar' | 'igual' | 'espera_empresa' | 'duda' | 'ignorar' | null
  mensajes: string[]
  diferencias: number
  /** Ya hay otro contrato abierto en Sumied con otra fecha: no se crea ninguno sin que alguien lo diga. */
  otroContrato: boolean
  /** Desde cuándo es ese otro contrato, si se sabe. */
  abiertoDesde?: string | null
  /** En Sumied está de alta y en Cegid de baja, o al revés: no se cambia sin que alguien lo diga. */
  situacion: boolean
  /** Lo que se haría con el contrato de esa fila. */
  contrato: 'crear' | 'completar' | null
  elegido: { accion?: string } | null
}
/** Lo que se pide de lab_import_fila para una FilaEnsayada. */
export const COLUMNAS_ENSAYADAS = 'id, fila_n, accion, mensajes, elegido, plan'
export function filaEnsayada(x: unknown): FilaEnsayada {
  const f = x as { id: string; fila_n: number; accion: FilaEnsayada['accion']; mensajes: string[] | null; elegido: FilaEnsayada['elegido']; plan: { diferencias?: { campo?: string; hay?: string; elegida?: boolean }[]; contrato?: { id?: string } | null } | null }
  const dif = f.plan?.diferencias ?? []
  // Una diferencia elegida (en «Actualizar con Cegid», casi todas) se escribe: ya no hay nada que decidir.
  const nuevo = dif.find((d) => d.campo === 'lab_contrato.nuevo' && !d.elegida)
  const [, dd, mm, aaaa] = /(\d\d)\/(\d\d)\/(\d{4})/.exec(nuevo?.hay ?? '') ?? []
  return {
    id: f.id, fila_n: f.fila_n, accion: f.accion, mensajes: f.mensajes ?? [], diferencias: dif.length, elegido: f.elegido,
    otroContrato: !!nuevo, abiertoDesde: aaaa ? `${aaaa}-${mm}-${dd}` : null, situacion: dif.some((d) => d.campo === 'employees.situacion' && !d.elegida),
    contrato: f.plan?.contrato ? (f.plan.contrato.id ? 'completar' : 'crear') : null,
  }
}

/** Las lab_listado_* que hacen falta aquí. Cada camino pone las suyas. */
export interface BaseLote {
  abrir(nombre: string, huella: string, columnas: string[], contratos: string[]): Promise<{ id: string; repetido: boolean; estado: string }>
  cargar(lote: string, filas: FilaDeLote[], deNuevo: boolean, hoja: HojaListado): Promise<unknown>
  mapear(lote: string, mapeo: Record<string, string>, contratos: Record<string, string>): Promise<unknown>
  ensayar(lote: string, filas: number): Promise<ResumenEnsayo>
  elegir(lote: string, fila: string, accion: 'ignorar' | 'crear' | null): Promise<unknown>
  filas(lote: string, hoja: HojaListado): Promise<FilaEnsayada[]>
}
/** Y las del servidor, que además trae. */
export interface BaseQueTrae extends BaseLote {
  aplicar(lote: string, resumen: ResumenEnsayo): Promise<unknown>
  /** Lo que el listado no recoge: el IRPF del contrato y el sueldo por conceptos (_lab_cegid_ficha). Solo de quien está de alta. */
  ficha(lote: string): Promise<unknown>
  deshacer(lote: string): Promise<unknown>
}

// ─────────────────────────── Lo leído, en la forma de un listado ───────────────────────────

/** Lo leído, como un listado: una fila por persona, con sus columnas ya sabidas. */
export function listadoDeLectura(l: LecturaCegid): { leido: LeidoDeConexion; mapeo: Record<string, string> } {
  const columnas = l.columnas.map(([c]) => c)
  const filas = l.filas.map((f, i) => ({ fila: i + 1, datos: f.datos }))
  return {
    leido: { columnas, filas, ejemplos: {}, fuera: { totales: 0, soloEmpresa: 0, vacias: 0 }, filaCabecera: 0, avisos: l.avisos },
    mapeo: Object.fromEntries(l.columnas),
  }
}

/** Lo que da nombre al contenido: si Cegid no ha cambiado, es el mismo lote de la otra vez. */
export const contenidoDeLectura = (l: LecturaCegid): string =>
  JSON.stringify([l.empresa.codigo, l.columnas, l.columnasContratos, l.filas.map((f) => [f.datos, ...f.contratos].map((d) => Object.entries(d).sort(([a], [b]) => (a < b ? -1 : 1))))])

/** El nombre del lote, con el código de la empresa al final: por él se sabe de qué empresa es. */
export const nombreDeLectura = (e: Pick<EmpresaAbierta, 'nombre' | 'codigo'>): string => `Conexión con Cegid · ${e.nombre} (${e.codigo})`
export const codigoDelNombre = (nombre: string): string => /\((\d+)\)$/.exec(nombre.trim())?.[1] ?? ''

/** Hasta cuántos contratos caben por persona: la fila de un contrato es la de su persona por mil, más su orden. */
const POR_PERSONA = 1000
/** De qué persona es la fila de un contrato. */
export const personaDeContrato = (fila: number): number => Math.floor(fila / POR_PERSONA)

/**
 * Los contratos de esas personas, como filas de la hoja «contratos». El número de Cegid se pone solo a quien se crea: en una ficha
 * que ya estaba, los contratos llevan la numeración de Sumied, y el 1 de aquí no tiene por qué ser el 1 de allí.
 */
export function filasDeContratos(l: LecturaCegid, personas: ReadonlyMap<number, { nueva: boolean; situacion?: boolean }>): FilaDeLote[] {
  if (l.filas.length >= 9999 || l.filas.some((f) => f.contratos.length >= POR_PERSONA)) throw new FalloDeLote('Son demasiados contratos para traerlos de una vez.')
  return l.filas.flatMap((f, i) => {
    const p = personas.get(i + 1)
    if (!p) return []
    return f.contratos.map((c, j) => {
      const datos = { ...c }
      if (!p.nueva) delete datos['Número de contrato']
      // Si Sumied y Cegid no dicen lo mismo de si sigue de alta, su final cerraría aquí el contrato sin que nadie lo haya dicho.
      if (p.situacion && j === 0) delete datos['Final del contrato']
      return { fila: (i + 1) * POR_PERSONA + j, datos }
    })
  })
}

/** Cada persona con lo suyo y lo de sus contratos: si algo de ellos cambia, la persona se completa; si uno no entra, se dice en su fila. */
export function juntarContratos(personas: readonly FilaEnsayada[], contratos: readonly FilaEnsayada[]): { personas: FilaEnsayada[]; nuevos: number } {
  const de = new Map<number, FilaEnsayada[]>()
  for (const c of contratos) { const p = personaDeContrato(c.fila_n); de.set(p, [...(de.get(p) ?? []), c]) }
  let nuevos = 0
  const juntas = personas.map((p) => {
    const suyos = (de.get(p.fila_n) ?? []).filter((c) => c.elegido?.accion !== 'ignorar')
    const seTrae = p.accion === 'crear' || p.accion === 'completar' || p.accion === 'igual'
    if (!seTrae) return p
    const cambian = suyos.filter((c) => c.accion === 'completar')
    nuevos += cambian.filter((c) => c.contrato === 'crear').length
    const aparte = p.otroContrato ? ['En Sumied ya tiene abierto un contrato con otra fecha: sus contratos de Cegid no se traen.'] : []
    if (p.situacion) aparte.push('En Sumied y en Cegid no dice lo mismo de si sigue de alta: en Sumied no se cambia.')
    const mensajes = [...aparte, ...new Set(suyos.flatMap((c) => c.mensajes.map((m) => (c.accion === 'duda' ? `Un contrato suyo no entra: ${m}` : m))))].filter((m) => !p.mensajes.includes(m))
    return {
      ...p, accion: p.accion === 'igual' && cambian.length ? 'completar' as const : p.accion, mensajes: [...p.mensajes, ...mensajes],
      diferencias: p.diferencias + suyos.reduce((n, c) => n + c.diferencias, 0),
    }
  })
  return { personas: juntas, nuevos: nuevos + personas.filter((p) => p.contrato === 'crear' && (p.accion === 'crear' || p.accion === 'completar')).length }
}

/** Cuántas personas hay en cada grupo. */
export function contarAcciones(personas: readonly FilaEnsayada[]): ResumenEnsayo['acciones'] {
  const n = { crear: 0, completar: 0, igual: 0, espera_empresa: 0, duda: 0, ignorar: 0 }
  for (const p of personas) n[p.accion ?? 'duda']++
  return n
}

/** Las filas que no entran sin que alguien lo diga: no se sabe si siguen de alta. */
export const filasPorAclarar = (l: LecturaCegid): Set<number> => new Set(l.filas.flatMap((f, i) => (f.aparta ? [i + 1] : [])))

/** Qué está vacío o a cero en Cegid y a cuántas personas, de más a menos. */
export function resumenDeVacios(l: LecturaCegid): { que: string; n: number }[] {
  const m = new Map<string, number>()
  for (const f of l.filas) {
    for (const x of new Set(f.vacio.map((v) => (v.startsWith('importe de ') ? 'importe de algún concepto del sueldo' : v)))) m.set(x, (m.get(x) ?? 0) + 1)
  }
  return [...m].map(([que, n]) => ({ que, n })).sort((a, b) => b.n - a.n || a.que.localeCompare(b.que))
}

/** Qué filas no traen contrato ni afiliación (solo si el listado dice cuál es cada una de las dos columnas). */
export function filasSinContratoNiAfiliacion(filas: readonly { fila: number; datos: Record<string, string> }[], colContrato?: string, colNaf?: string): Set<number> {
  if (!colContrato || !colNaf) return new Set()
  return new Set(filas.filter((f) => !f.datos[colContrato] && !f.datos[colNaf]).map((f) => f.fila))
}

// ─────────────────────────── De lo leído a lo ensayado ───────────────────────────

const conDato = (columnas: readonly (readonly [string, string])[]) => Object.fromEntries(columnas.filter(([, d]) => d))

/** Abre el lote de esa empresa y guarda sus personas. «de» separa los lotes del servidor de los de una pantalla: no se pisan. */
export async function guardarLote<L extends { id: string; repetido: boolean; estado: string }>(base: Omit<BaseLote, 'abrir'> & { abrir(...a: Parameters<BaseLote['abrir']>): Promise<L> }, empresa: EmpresaAbierta, l: LecturaCegid, de = ''): Promise<L> {
  const { leido } = listadoDeLectura(l)
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(de + contenidoDeLectura(l)))
  const huella = [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('')
  const lote = await base.abrir(nombreDeLectura(empresa), huella, leido.columnas, l.columnasContratos.map(([c]) => c))
  await base.cargar(lote.id, leido.filas, lote.repetido && lote.estado !== 'aplicado', 'trabajadores')
  await base.mapear(lote.id, conDato(l.columnas), conDato(l.columnasContratos))
  return lote
}

/** Por qué no entra sola cada persona, por su fila: sin contrato ni afiliación, o sin saber si sigue de alta. */
export function porDecidirDeLectura(l: LecturaCegid): Set<number> {
  return new Set([...sinContratoNiAfiliacion(l), ...filasPorAclarar(l)])
}
function sinContratoNiAfiliacion(l: LecturaCegid): Set<number> {
  const col = (dato: string) => l.columnas.find(([, d]) => d === dato)?.[0]
  return filasSinContratoNiAfiliacion(listadoDeLectura(l).leido.filas, col('contrato_codigo'), col('naf'))
}

/** Lo que alguien ya ha dicho de esa empresa, por el código de Cegid de cada persona. */
export interface Decisiones {
  traer: ReadonlySet<number>; noTraer: ReadonlySet<number>
  /** Se trajeron y alguien las borró en Sumied, o las pasó a otra empresa: no se vuelven a crear sin preguntar, aunque la primera vez se dijera que sí. */
  borrados: ReadonlySet<number>
}
/** La base dice que hay una ficha con su mismo nombre y sin código: puede ser la misma persona. */
const mismoNombre = (f: FilaEnsayada): boolean => f.accion === 'duda' && f.mensajes.some((m) => m.includes('con el mismo nombre y sin código de Cegid'))
const NADA_DICHO: Decisiones = { traer: new Set(), noTraer: new Set(), borrados: new Set() }

export interface EnsayoConexion {
  /** El de la base (su huella es la que pide «traer»), con las cuentas en personas. */
  resumen: ResumenEnsayo
  personas: FilaEnsayada[]
  /** Contratos que se crean, contando el de cada persona nueva. */
  contratos: number
}

/**
 * Ensaya, aparta a quien no se sabe si es trabajador o si sigue de alta, y añade los contratos de quien se trae. A quien ya tiene en Sumied otro contrato
 * abierto no se le añade ninguno: lo mira una persona. No trae a nadie.
 * espejo («Actualizar con Cegid»): Sumied queda como Cegid. Entra también quien no tiene contrato ni afiliación: es un socio o un administrador que está allí.
 * yaDecididas: las filas que una persona (o un ensayo anterior) ya ha decidido en la pantalla; no se vuelven a apartar solas.
 */
export async function ensayarLote(base: BaseLote, lote: string, l: LecturaCegid, yaDecididas: Set<string>, dicho: Decisiones = NADA_DICHO, espejo = false): Promise<EnsayoConexion> {
  const leer = async (): Promise<[FilaEnsayada[], FilaEnsayada[]]> => {
    const [p, c] = await Promise.all([base.filas(lote, 'trabajadores'), base.filas(lote, 'contratos')])
    // El contrato abierto en Sumied es uno de los que da Cegid: no es otro, es que ha empezado uno nuevo. Entran todos, y el de antes se cierra si allí ha acabado.
    const esSuyo = (f: FilaEnsayada) => !!f.abiertoDesde && !!l.filas[f.fila_n - 1]?.contratos.some((k) => k['Inicio del contrato'] === f.abiertoDesde)
    return [espejo ? p.map((f) => (f.otroContrato && esSuyo(f) ? { ...f, otroContrato: false } : f)) : p, c]
  }
  let resumen = await base.ensayar(lote, l.filas.length + (await base.filas(lote, 'contratos')).length)
  let [personas, contratos] = await leer()

  const sinContrato = espejo ? new Set<number>() : sinContratoNiAfiliacion(l), porAclarar = filasPorAclarar(l)
  const decidir = (f: FilaEnsayada): 'ignorar' | 'crear' | null => {
    const codigo = l.filas[f.fila_n - 1]?.codigo
    if (dicho.noTraer.has(codigo)) return f.elegido?.accion === 'ignorar' ? null : 'ignorar'
    if (dicho.borrados.has(codigo) && f.accion === 'crear') return 'ignorar'
    if (dicho.traer.has(codigo)) return f.elegido?.accion === 'crear' ? null : 'crear'
    if (f.accion === 'ignorar' || f.elegido !== null || yaDecididas.has(f.id)) return null
    // Que quizá ya esté en Sumied pesa más que si es socio o autónomo: es lo que hay que saber para no repetirla.
    if (mismoNombre(f)) return null
    // Quien ya está en Sumied es trabajador: que en Cegid le falte el contrato no lo saca de ahí.
    const fuera = porAclarar.has(f.fila_n) || (sinContrato.has(f.fila_n) && f.accion !== 'completar' && f.accion !== 'igual')
    return fuera ? 'ignorar' : null
  }
  const elegidas = personas.flatMap((f): [FilaEnsayada, 'ignorar' | 'crear'][] => { const q = decidir(f); return q ? [[f, q]] : [] })
  const elegirVarias = async (xs: [string, 'ignorar' | 'crear' | null][]) => {
    for (let i = 0; i < xs.length; i += 10) await Promise.all(xs.slice(i, i + 10).map(([id, que]) => base.elegir(lote, id, que)))
  }
  for (const [f] of elegidas) yaDecididas.add(f.id)
  const entra = elegidas.some(([, q]) => q === 'crear') || elegidas.some(([f, q]) => q === 'ignorar' && f.accion === 'duda')
  if (entra) {
    // Un sí (o quitar uno de dos códigos repetidos) cambia qué pasa con los demás: se ensaya antes de mirar los contratos.
    await elegirVarias(elegidas.map(([f, q]) => [f.id, q]))
    resumen = await base.ensayar(lote, l.filas.length + contratos.length)
    ;[personas, contratos] = await leer()
    elegidas.length = 0
  }
  const fuera = new Set(elegidas.map(([f]) => f.fila_n))
  // «situacion»: en espejo, lo decidido en Sumied lo guarda la base, contrato a contrato.
  const conContratos = new Map(personas
    .filter((p) => !fuera.has(p.fila_n) && !p.otroContrato && (p.accion === 'crear' || p.accion === 'completar' || p.accion === 'igual'))
    .map((p) => [p.fila_n, { nueva: p.accion === 'crear', situacion: p.situacion && !espejo }]))
  const yaEstan = new Set(contratos.map((c) => c.fila_n))
  const nuevos = filasDeContratos(l, conContratos).filter((f) => !yaEstan.has(f.fila))
  const quitar = contratos.filter((c) => !conContratos.has(personaDeContrato(c.fila_n)) && c.elegido?.accion !== 'ignorar')
  const devolver = contratos.filter((c) => conContratos.has(personaDeContrato(c.fila_n)) && c.elegido?.accion === 'ignorar')

  if (elegidas.length || nuevos.length || quitar.length || devolver.length) {
    await elegirVarias([...elegidas.map(([f, q]): [string, 'ignorar' | 'crear'] => [f.id, q]), ...quitar.map((f): [string, 'ignorar'] => [f.id, 'ignorar']), ...devolver.map((f): [string, null] => [f.id, null])])
    if (nuevos.length) await base.cargar(lote, nuevos, false, 'contratos')
    resumen = await base.ensayar(lote, l.filas.length + contratos.length + nuevos.length)
    ;[personas, contratos] = await leer()
  }
  const j = juntarContratos(personas, contratos)
  // En la base una fila puede ser un contrato: aquí se cuentan personas.
  const cCentro = l.columnas.find(([, d]) => d === 'centro')?.[0]
  const centros = resumen.centros_sin_casar.map((c) => ({ ...c, filas: cCentro ? l.filas.filter((f) => f.datos[cCentro] === c.centro).length : c.filas })).filter((c) => c.filas > 0)
  return { resumen: { ...resumen, filas: j.personas.length, acciones: contarAcciones(j.personas), centros_sin_casar: centros }, personas: j.personas, contratos: j.nuevos }
}

// ─────────────────────────── «Actualizar con Cegid»: una empresa entera ───────────────────────────

export interface CuentaEmpresa {
  /** personas = crear + completar + igual + revisar + noTraer. Las tres primeras son las que están en Sumied al acabar. */
  personas: number; deAlta: number; deBaja: number
  crear: number; completar: number; igual: number; revisar: number; noTraer: number
  contratos: number
  /** Personas con otro contrato abierto en Sumied, con otra fecha: los suyos de Cegid no se traen. */
  otroContrato: number
  /** Con una baja, una prórroga o un indefinido decididos en Sumied que Cegid aún no tiene: se respetan. */
  situacion: number
  sinCentro: number
  /** Personas que están en Sumied con algo de Cegid que no vale: un NIF, una afiliación o un IBAN incorrectos, o un contrato que no entra. */
  conAviso: number
  /** Lo que ha entrado desde que se pidió: lo suma la base. */
  entran?: { crear: number; completar: number; contratos: number }
  /** Fichas de más en Cegid: la misma persona, con dos códigos en la empresa. Aquí tiene una sola, y no están en «personas». */
  repetidas?: number
  /** Qué trae Cegid vacío o a cero, y a cuántas personas. */
  vacios: Record<string, number>
}
/** que: 'duda' (el motivo lo dice la base), por qué no entra sola, o 'no' (se ha dicho que no; no cuenta como pendiente). Sin nombres: solo la fila y el código. */
export interface PorRevisar { fila: number; codigo: number; que: 'no' | 'duda' | 'mismo_nombre' | 'por_aclarar' | 'borrada' | 'apartada'; motivo?: string }

/** Lo que dice la base de un dato que no vale o de un contrato que no entra. */
const MAL = /no es correct|[Nn]o se entiende|contrato suyo no entra|no está en el catálogo|ya no está en Cegid/

export interface Actualizada { estado: 'hecha' | 'sin_nadie'; lote: string | null; cuenta: CuentaEmpresa | null; revisar: PorRevisar[] }

type Leida = LecturaCegid['filas'][number]
const deLetras = (x: string | undefined) => (x ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]/g, '')
const comoSeLlama = (f: Leida) => deLetras([f.datos.Nombre, f.datos['Primer apellido'], f.datos['Segundo apellido']].join(''))
const afiliacion = (f: Leida) => (f.datos['Afiliación'] ?? '').replace(/\D/g, '').replace(/^0+/, '')
/** Un NIF mal puesto no junta a dos personas: tienen que coincidir también la afiliación, el nombre o, si falta alguna afiliación, el nacimiento (y con otro NIF, la afiliación y el nombre). Es el mismo criterio que _lab_misma_persona en la base. */
function mismaPersona(a: Leida, b: Leida): boolean {
  const iguales = (x: string, y: string) => x !== '' && x === y
  const mismoNif = iguales(deLetras(a.datos.NIF), deLetras(b.datos.NIF)), mismaAfiliacion = iguales(afiliacion(a), afiliacion(b)), seLlamaIgual = iguales(comoSeLlama(a), comoSeLlama(b))
  return mismoNif ? mismaAfiliacion || seLlamaIgual || (iguales(a.datos.Nacimiento ?? '', b.datos.Nacimiento ?? '') && !(afiliacion(a) && afiliacion(b))) : mismaAfiliacion && seLlamaIgual
}

/**
 * Cegid da un código nuevo a quien vuelve a entrar en la empresa, y guarda el de antes: son dos fichas de la misma persona. En Sumied es una,
 * la que sigue de alta (o la última), con los contratos de todas.
 */
export function unirRepetidas(l: LecturaCegid, hoy: string): { lectura: LecturaCegid; repetidas: number } {
  const deBaja = (f: Leida) => !!f.datos.Baja && f.datos.Baja < hoy
  const grupos: Leida[][] = []
  const por = new Map<string, Leida[][]>()  // los grupos con ese NIF o esa afiliación
  for (const f of l.filas) {
    const claves = [`N${deLetras(f.datos.NIF)}`, `A${afiliacion(f)}`].filter((k) => k.length > 1)
    let g = claves.flatMap((k) => por.get(k) ?? []).find((x) => x.some((o) => mismaPersona(o, f)))
    if (g) g.push(f); else grupos.push(g = [f])
    for (const k of claves) { const suyos = por.get(k) ?? []; if (!suyos.includes(g)) por.set(k, [...suyos, g]) }
  }
  if (grupos.length === l.filas.length) return { lectura: l, repetidas: 0 }
  let bajas = 0
  const filas = grupos.map((g) => {
    const [f, ...otras] = [...g].sort((a, b) => Number(deBaja(a)) - Number(deBaja(b)) || (b.datos.Alta ?? '').localeCompare(a.datos.Alta ?? '') || b.codigo - a.codigo)
    if (!otras.length) return f
    bajas += otras.filter(deBaja).length
    const contratos = [...f.contratos]
    for (const k of otras.flatMap((o) => o.contratos)) {
      if (contratos.some((c) => c['Inicio del contrato'] === k['Inicio del contrato'])) continue
      const suyo: Record<string, string> = { ...k, 'Código': String(f.codigo) }
      if (f.datos.NIF) suyo.NIF = f.datos.NIF
      // El número es el de su otra ficha: aquí chocaría con el de esta.
      delete suyo['Número de contrato']
      contratos.push(suyo)
    }
    return { ...f, contratos }
  })
  const repetidas = l.filas.length - filas.length
  return { lectura: { ...l, filas, total: l.total - repetidas, deBaja: l.deBaja - bajas, deAlta: l.deAlta - (repetidas - bajas) }, repetidas }
}

/** Guarda, ensaya y trae: Sumied queda como Cegid. Lo que no está claro queda en «revisar» y no frena al resto. */
export async function actualizarEmpresa(base: BaseQueTrae, empresa: EmpresaAbierta, leida: LecturaCegid, dicho: Decisiones, hoy = new Date().toISOString().slice(0, 10)): Promise<Actualizada> {
  const { lectura: l, repetidas } = unirRepetidas(leida, hoy)
  if (!l.filas.length) return { estado: 'sin_nadie', lote: null, cuenta: null, revisar: [] }
  if (!l.empresaLeida) throw new FalloDeLote('Cegid no ha dado la ficha de la empresa, y sin ella los trabajadores irían sin su centro ni su cuenta de cotización.')
  // Cada lectura, en su lote: volver a pasar uno ya traído reharía contratos que alguien haya corregido después.
  const lote = await guardarLote(base, empresa, l, `servidor·${crypto.randomUUID()}·`)
  const x = await ensayarLote(base, lote.id, l, new Set(), dicho, true)

  const revisar: PorRevisar[] = []
  let noTraer = 0
  for (const p of x.personas) {
    if (p.accion === 'crear' || p.accion === 'completar' || p.accion === 'igual') continue
    const f = l.filas[p.fila_n - 1]
    const suya = { fila: p.fila_n, codigo: f.codigo }
    if (dicho.noTraer.has(f.codigo)) { noTraer++; revisar.push({ ...suya, que: 'no', motivo: 'Has dicho que no se traiga.' }) }
    else if (mismoNombre(p)) revisar.push({ ...suya, que: 'mismo_nombre', motivo: 'En Sumied hay una ficha con su mismo nombre y sin código de Cegid. Si es la misma persona, ponle el NIF en su ficha y vuelve a actualizar; si es otra, pulsa «Traer».' })
    else if (p.accion !== 'ignorar') revisar.push({ ...suya, que: 'duda' })
    else if (f.aparta) revisar.push({ ...suya, que: 'por_aclarar', motivo: f.aparta })
    else if (dicho.borrados.has(f.codigo)) revisar.push({ ...suya, que: 'borrada', motivo: 'Ya se trajo, y alguien la quitó en Sumied o la pasó a otra empresa.' })
    else revisar.push({ ...suya, que: 'apartada', motivo: 'Está apartada.' })
  }
  const pendientes = revisar.length - noTraer
  const entra = (p: FilaEnsayada) => p.accion === 'crear' || p.accion === 'completar' || p.accion === 'igual'
  const n = x.resumen.acciones
  const cCentro = l.columnas.find(([, d]) => d === 'centro')?.[0]
  const sinCasar = new Set(x.resumen.centros_sin_casar.map((c) => c.centro))
  const cuenta: CuentaEmpresa = {
    personas: l.filas.length, deAlta: l.deAlta, deBaja: l.deBaja, crear: n.crear, completar: n.completar, igual: n.igual, revisar: pendientes, noTraer, contratos: x.contratos,
    otroContrato: x.personas.filter((p) => p.otroContrato).length, situacion: x.personas.filter((p) => p.situacion).length,
    sinCentro: x.personas.filter((p) => entra(p) && cCentro !== undefined && sinCasar.has(l.filas[p.fila_n - 1]?.datos[cCentro])).length,
    conAviso: x.personas.filter((p) => entra(p) && p.mensajes.some((m) => MAL.test(m))).length,
    ...(repetidas ? { repetidas } : {}),
    vacios: Object.fromEntries(resumenDeVacios(l).map((v) => [v.que, v.n])),
  }
  if (cuenta.crear + cuenta.completar + cuenta.igual + pendientes + noTraer !== cuenta.personas) throw new FalloDeLote('Las cuentas de la empresa no suman sus trabajadores.')

  let queda: string | null = lote.id
  if (n.crear + n.completar > 0) await base.aplicar(lote.id, x.resumen)
  // El IRPF y el sueldo por conceptos, también de quien ya estaba igual: antes de que se descarte lo leído.
  await base.ficha(lote.id)
  // Sin nada que traer, lo leído no hace falta: lleva datos personales. Se guarda solo si alguien tiene que mirar a una persona.
  if (n.crear + n.completar === 0 && lote.estado !== 'aplicado' && !revisar.length) { await base.deshacer(lote.id); queda = null }
  return { estado: 'hecha', lote: queda, cuenta, revisar }
}

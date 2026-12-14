// src/modules/conta/administracion/progreso.ts
//
// IMP3 (14/12) · Por trozos: la fila dice qué trozo de libros va («Facturas emitidas de 2019 · trozo 5 de 43») y, si se para,
// dónde y que se sigue pulsando «Importar» (estado «parado»), sin repetir lo ya hecho.
//
// A01b · Cómo va «Importación empresa» (Julio, 05/12 22:09): una barra por fichero y otra para todo («Importando 3 de
// 12…»), y el estado de cada fila: en cola, leyendo, dando de alta, hecho o error. La función conta-importar-empresa
// cuenta cada paso según pasa (eventos «data: {…}»); aquí, sin red, se convierten en lo que se pinta. Puro: se prueba
// solo (tests/conta/a01/progreso.test.ts).

/**
 * IMP3 · «parado»: se paró en un trozo y se puede seguir desde ahí (vuelve a pulsar «Importar»).
 * IMP4 · «pregunta»: la empresa ya está en el despacho; no se ha escrito nada y espera la respuesta («Sí, traer sus libros» / «No»).
 */
export type EstadoFila = 'en_cola' | 'leyendo' | 'dando_de_alta' | 'hecho' | 'error' | 'parado' | 'pregunta'

/** IMP4 · La empresa de Sumied que ya está en el despacho (por su N.I.F. o porque se importó antes con ese código). */
export interface YaEnElDespacho { company_id: string; nombre: string | null; nif: string | null; por: 'nif' | 'codigo'; importada_el: string | null }

/** IMP2 · La comprobación de una empresa importada: el fichero contra lo que hay en Sumied (la arma conta-importar-empresa). */
export interface ComprobacionLinea {
  libro: 'recibida' | 'otro_gasto' | 'emitida' | 'otro_ingreso'; ejercicio: number; trimestre: number
  fichero: { n: number; total: number }; sumied: { n: number; total: number }
  faltan: { numero: string; total: number; porque: string }[]; distintos: { numero: string; fichero: number; sumied: number }[]; cuadra: boolean
}
export interface ComprobacionEmpresa {
  cuadra: boolean
  frase: string
  libros: { lineas: ComprobacionLinea[]; cuadra: boolean } | null
  asientos: { fichero: number; sumied: number; faltan: { clave: string; porque: string }[] } | null
  tablas: { tabla: string; filas: number; que: string; estado: string; porque: string | null; rojo: boolean }[]
  pagosSinAplicar: Record<string, number>
}

export type ResultadoFichero = { fichero: string; ok: boolean; texto: string; codigo?: number; empresa?: string; nif?: string; tipo?: string; company_id?: string; comprobacion?: ComprobacionEmpresa; /** IMP4 · En una empresa que ya estaba. */ existente?: boolean }

/** Lo que manda la función por cada paso (el mismo tipo que «Paso» en conta-importar-empresa). */
export type Paso =
  | { fichero: string; fase: 'leyendo' }
  | { fichero: string; fase: 'dando_de_alta'; empresa: string; nif?: string; tipo: string; asientos: number }
  | { fichero: string; fase: 'asientos'; hechos: number; total: number }
  | { fichero: string; fase: 'terceros' }
  /** IMP2 · Los libros de estimación (la frase de la base), la comprobación y, por fases, lo que pide la siguiente llamada. */
  | { fichero: string; fase: 'libros'; texto: string }
  | { fichero: string; fase: 'comprobando' }
  | { fichero: string; fase: 'siguiente'; siguiente: 'alta' | 'asientos' | 'libros' | 'fin'; desde?: number; trozo?: number; estado: unknown }
  /** IMP3 · Los libros, por trozos: cuál empieza, de cuántos, y su texto («Facturas emitidas de 2019 · trozo 5 de 43»). */
  | { fichero: string; fase: 'trozo'; trozo: number; trozos: number; texto: string }
  /** IMP3 · Se ha parado en un trozo: qué decir y qué mandar para seguir desde ahí. */
  | { fichero: string; fase: 'parado'; texto: string; reanudar: Reanudar }
  /** IMP4 · La empresa ya está en el despacho: se pregunta si se traen sus libros a ella. */
  | { fichero: string; fase: 'pregunta'; empresa: string; nif?: string; tipo: string; existe: YaEnElDespacho }
  | { fichero: string; fase: 'fin'; resultado: ResultadoFichero }

/** IMP3 · Lo que hay que mandar a la función para seguir una importación donde se paró. */
export interface Reanudar { fase: 'alta' | 'asientos' | 'libros' | 'fin'; desde?: number; trozo?: number; estado?: unknown; /** IMP4 · La respuesta «sí»: el id de la empresa que ya existe. */ existente?: string }

export interface FilaImportacion {
  fichero: string
  estado: EstadoFila
  /** De 0 a 100. */
  pct: number
  empresa?: string
  nif?: string
  tipo?: string
  company_id?: string
  /** Asientos metidos de cuántos (mientras se da de alta). */
  asientos?: { hechos: number; total: number }
  /** El resultado, al acabar. */
  texto: string
  ok: boolean
  /** IMP2 · Lo que dice la base de los libros mientras entran, y la comprobación al acabar. */
  libros?: string
  comprobacion?: ComprobacionEmpresa
  /** IMP3 · El trozo de libros en curso («Facturas emitidas de 2019 · trozo 5 de 43»). */
  trozo?: string
  /** IMP3 · Si se ha parado: lo que hay que mandar para seguir. */
  reanudar?: Reanudar
  /** IMP4 · Si la empresa ya está en el despacho: cuál (espera la respuesta). */
  existe?: YaEnElDespacho
  /** IMP4 · Los libros fueron a una empresa que ya estaba: no se ofrece «Eliminar». */
  existente?: boolean
}

export const filaEnCola = (fichero: string): FilaImportacion => ({ fichero, estado: 'en_cola', pct: 0, texto: '', ok: false })

/** Un paso, en la fila de su fichero. Leer es lo primero (5 %); dar de alta, lo que más tarda (de 20 a 90 %, por asientos). */
export function aplicarPaso(f: FilaImportacion, p: Paso): FilaImportacion {
  if (p.fichero !== f.fichero) return f
  switch (p.fase) {
    case 'leyendo': return { ...f, estado: 'leyendo', pct: Math.max(f.pct, 5) }
    case 'dando_de_alta': return { ...f, estado: 'dando_de_alta', pct: Math.max(f.pct, 20), empresa: p.empresa, nif: p.nif, tipo: p.tipo }
    case 'asientos': {
      const pct = p.total > 0 ? 20 + Math.round((70 * Math.min(p.hechos, p.total)) / p.total) : 90
      return { ...f, estado: 'dando_de_alta', pct: Math.max(f.pct, pct), asientos: { hechos: p.hechos, total: p.total } }
    }
    case 'terceros': return { ...f, estado: 'dando_de_alta', pct: Math.max(f.pct, f.asientos ? 92 : 40) }
    // IMP3 · La frase de la base, ya sumada de todos los trozos: sustituye a la anterior.
    case 'libros': return { ...f, estado: 'dando_de_alta', pct: Math.max(f.pct, 30), libros: p.texto }
    // IMP3 · Cada trozo mueve la barra de 30 a 92 %.
    case 'trozo': return { ...f, estado: 'dando_de_alta', pct: Math.max(f.pct, p.trozos > 0 ? 30 + Math.round((62 * p.trozo) / p.trozos) : 30), trozo: p.texto, reanudar: undefined }
    case 'parado': return { ...f, estado: 'parado', ok: false, texto: p.texto, reanudar: p.reanudar, asientos: undefined }
    case 'pregunta': return { ...f, estado: 'pregunta', pct: 0, ok: false, texto: textoPregunta(p.existe), empresa: p.empresa, nif: p.nif, tipo: p.tipo, existe: p.existe, asientos: undefined, trozo: undefined, reanudar: undefined }
    case 'comprobando': return { ...f, estado: 'dando_de_alta', pct: Math.max(f.pct, 95), libros: undefined, asientos: undefined, trozo: undefined }
    case 'siguiente': return f
    case 'fin': {
      const r = p.resultado
      return {
        ...f, estado: r.ok ? 'hecho' : 'error', pct: 100, ok: r.ok, texto: r.texto, asientos: undefined, trozo: undefined, reanudar: undefined,
        empresa: r.empresa ?? f.empresa, nif: r.nif ?? f.nif, tipo: r.tipo ?? f.tipo, company_id: r.company_id, comprobacion: r.comprobacion, libros: undefined,
        existe: undefined, existente: r.existente === true,
      }
    }
  }
}

/** IMP4 · La pregunta, en lenguaje de oficina. */
export function textoPregunta(x: YaEnElDespacho): string {
  const quien = x.nombre ? `«${x.nombre}»` : 'Esta empresa'
  const por = x.por === 'codigo' ? `ya se importó${x.importada_el ? ` el ${x.importada_el}` : ''}` : `ya está en el despacho${x.nif ? ` con el N.I.F. ${x.nif}` : ''}`
  return `${quien} ${por}. ¿Traer sus libros de ERP10 a la empresa que ya existe?`
}

/** IMP4 · Lo que dice la fila si se contesta «No». */
export const TEXTO_NO_TRAER = 'No se ha importado: la empresa ya estaba en el despacho y no se han traído sus libros.'

const miles = (n: number) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.')

/** Lo que dice la fila: «En cola», «Leyendo…», «Dando de alta · 400 de 1.200 asientos…» o el resultado. */
export function textoFila(f: FilaImportacion): string {
  switch (f.estado) {
    case 'en_cola': return 'En cola'
    case 'leyendo': return 'Leyendo…'
    case 'dando_de_alta':
      if (f.pct >= 95 && !f.asientos && !f.libros) return 'Comprobando con el fichero…'
      if (f.trozo) return `${f.trozo}…`
      if (f.libros) return `Libros · ${f.libros}`
      return f.asientos && f.asientos.total > 0 ? `Dando de alta · ${miles(f.asientos.hechos)} de ${miles(f.asientos.total)} asientos…` : 'Dando de alta…'
    default: return f.texto || (f.estado === 'hecho' ? 'Hecho' : 'Error')
  }
}

export interface Resumen { hechas: number; total: number; altas: number; errores: number; /** IMP3 · Paradas, que se pueden seguir. */ paradas: number; /** IMP4 · Esperando la respuesta. */ preguntas: number; pct: number; frase: string }

/** La barra de todo: la media de las barras; «Importando 3 de 12…» mientras va, y al acabar, cuántas y cuántos errores. */
export function resumen(filas: readonly FilaImportacion[], trabajando: boolean): Resumen {
  const total = filas.length
  const hechas = filas.filter((f) => f.estado === 'hecho' || f.estado === 'error').length
  // IMP4 · Las que se trajeron a una empresa que ya estaba no se han «dado de alta»: se cuentan aparte.
  const altas = filas.filter((f) => f.estado === 'hecho' && !f.existente).length
  const traidas = filas.filter((f) => f.estado === 'hecho' && f.existente).length
  const errores = filas.filter((f) => f.estado === 'error').length
  const paradas = filas.filter((f) => f.estado === 'parado').length
  const preguntas = filas.filter((f) => f.estado === 'pregunta').length
  const pct = total ? Math.round(filas.reduce((s, f) => s + f.pct, 0) / total) : 0
  const ficheros = `${total} ${total === 1 ? 'fichero' : 'ficheros'}`
  const cuentas = `${altas} ${altas === 1 ? 'dada' : 'dadas'} de alta${traidas ? ` · ${traidas} ${traidas === 1 ? 'traída a la empresa que ya estaba' : 'traídas a las empresas que ya estaban'}` : ''} · ${errores} con error${paradas ? ` · ${paradas} ${paradas === 1 ? 'parada: pulsa «Importar» para seguir' : 'paradas: pulsa «Importar» para seguir'}` : ''}${preguntas ? ` · ${preguntas} ${preguntas === 1 ? 'ya estaba en el despacho: contesta la pregunta' : 'ya estaban en el despacho: contesta las preguntas'}` : ''}`
  const frase = !total ? ''
    : trabajando ? `Importando ${Math.min(hechas + 1, total)} de ${total}… · ${cuentas}`
    : hechas + paradas + preguntas === 0 ? `${ficheros} por importar`
    : hechas + paradas + preguntas < total ? `${ficheros} · ${cuentas} · ${total - hechas - paradas - preguntas} sin importar`
    : `${ficheros} · ${cuentas}`
  return { hechas, total, altas, errores, paradas, preguntas, pct, frase }
}

/**
 * Los eventos que han llegado enteros (separados por una línea en blanco, «data: {…}»); lo que queda a medias se
 * devuelve para juntarlo con lo siguiente. Una línea que no se entiende se salta.
 */
export function leerEventos(texto: string): { pasos: Paso[]; resto: string } {
  const trozos = texto.split(/\r?\n\r?\n/)
  const resto = trozos.pop() ?? ''
  const pasos: Paso[] = []
  for (const t of trozos) {
    const datos = t.split(/\r?\n/).filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trim()).join('')
    if (!datos) continue
    try {
      const p = JSON.parse(datos) as Paso
      if (p && typeof p.fichero === 'string' && typeof p.fase === 'string') pasos.push(p)
    } catch { /* se salta */ }
  }
  return { pasos, resto }
}

/**
 * Los ficheros en lotes, para que ninguna llamada pase del tiempo de la función: como mucho `porLote` ficheros y
 * `maxBytes` por lote (uno más grande va solo). Con 200 empresas, 200 llamadas de una (porLote 1): cada una contesta
 * su barra y un fallo no para las demás.
 */
export function enLotes<T extends { size: number }>(ficheros: readonly T[], porLote = 1, maxBytes = 20 * 1024 * 1024): T[][] {
  const lotes: T[][] = []
  let lote: T[] = [], bytes = 0
  for (const f of ficheros) {
    if (lote.length && (lote.length >= porLote || bytes + f.size > maxBytes)) { lotes.push(lote); lote = []; bytes = 0 }
    lote.push(f); bytes += f.size
  }
  if (lote.length) lotes.push(lote)
  return lotes
}

/** Los .zip elegidos, sin repetir el mismo nombre (el segundo se quita: sería la misma empresa dos veces). */
export function ficherosParaImportar<T extends { name: string }>(fs: readonly T[]): T[] {
  const vistos = new Set<string>()
  return fs.filter((f) => /\.zip$/i.test(f.name) && !vistos.has(f.name.toLowerCase()) && (vistos.add(f.name.toLowerCase()), true))
}

/** IMP2 · El nombre de cada libro en la comprobación, como en ERP10. */
export const NOMBRE_LIBRO_PANTALLA: Record<ComprobacionLinea['libro'], string> = {
  emitida: 'Facturas emitidas', otro_ingreso: 'Otros ingresos', recibida: 'Facturas recibidas', otro_gasto: 'Otros gastos',
}

/** 1234.5 → «1.234,50». */
export function euros(n: number): string {
  const c = Math.round(n * 100), a = Math.abs(c)
  return `${c < 0 ? '-' : ''}${miles(Math.floor(a / 100))},${String(a % 100).padStart(2, '0')}`
}

/** IMP2 · Lo que pasa con una tabla del fichero, en una frase. */
export function textoEstadoTabla(t: ComprobacionEmpresa['tablas'][number]): string {
  const por = t.porque ? `: ${t.porque}` : ''
  switch (t.estado) {
    case 'trae': return `Entra${por}`
    case 'trae_imp2': return `Entra${por}`
    case 'trae_bie1': return t.rojo ? `No cuadra${por}` : `Entra${por}`
    case 'config': return `No se copia${por}`
    case 'declaracion': return `No se copia${por}`
    case 'no': return `No se trae${por}`
    default: return `Sin clasificar${por}`
  }
}

// supabase/functions/_shared/justificantes/clasificar.ts
//
// A22 · «Banco sin justificante»: lo que decide, sin red ni base (lo prueban las unitarias: tests/conta/a22/).
// El mismo código en la pantalla (Bancos › Sin justificante) y cada mañana (conta-banco-justificantes).
//
// Cada movimiento del banco busca su justificante, en este orden (encargo A22, 04/12):
//   1. Ya casado o ya contabilizado: casado en Bancos, o un apunte del banco (57…) del mismo importe y fecha cercana. Tener
//      asiento no basta (Julio, 24/12: conciliar es movimiento, asiento, tercero Y documento; sirve para ver el que falta):
//      · contra un proveedor, un cliente o una nómina (40, 41, 43, 44, 465, 476), hace falta su documento en el libro de esa
//        cuenta (documentosDelLibro): la factura, la nómina o el cierre del día. Si está sin su papel, «apuntado, falta el PDF»;
//        si no está, «falta el documento»;
//      · un impuesto, su modelo presentado; un préstamo, su contrato; los socios y el efectivo retirado, su explicación;
//      · una comisión del banco o un traspaso entre cuentas propias no necesitan documento;
//      · un gasto llevado directamente (6…, 2…): «falta el documento»; un anticipo (407, 438) o una partida pendiente (555)
//        sigue «sin justificante».
//   2. Una factura contabilizada que case por importe, fecha cercana y tercero, aunque no esté casada: «falta casarla».
//   3. Una factura recibida sin contabilizar que case igual: «documento sin contabilizar».
//   4. Las reglas de «no lleva factura» (las de serie y las de la empresa) y lo dicho a mano. Una nómina, un impuesto o un
//      préstamo sin contabilizar no lleva factura, pero sí su papel: se dice cuál falta (PAPELES).
//   5. Lo demás: «sin justificante».
// Antes que todo eso manda lo dicho a mano y, después, lo revisado uno a uno por una persona (Revision): el cierre de caja de
// otro programa o el PDF que guarda otra gestoría no están en Sumied, y ninguna regla los puede ver. Una revisión deja de
// mandar si el movimiento se casa con otro asiento o si después llega el documento que faltaba.
// Ningún asiento se crea: esto solo mira.

// ── Lo que da la base (conta_banco_justificantes_datos) ──────────────────────────────────────────────────────────────────

export interface MovimientoBanco {
  id: string; banco: string | null; banco_nombre?: string | null; fecha: string; importe: number; concepto: string
  contraparte?: string | null; estado?: string | null; ignorado?: string | null
}
export interface Casado { mov: string; tipo: string; asiento: string | null; recibida: boolean; emitida: boolean; liquidacion: boolean; otro_mov: boolean; impuesto: boolean; cuentas: string[]
  /** Un cobro o un pago de una factura con este mismo movimiento o asiento. */
  enlazada?: boolean
  /** Cuándo se enlazó por última vez con una factura. */
  enlazada_el?: string | null
  /** Su factura está en los libros, pero sin el papel en Sumied. */
  sin_papel?: boolean
  /** Efectivo que sale del banco a la caja. */
  caja?: boolean
  /** Enlazado con varios asientos: cada uno (unoPorMovimiento). */
  partes?: Casado[] }
export interface Apunte { asiento: string; fecha: string; importe: number; concepto: string | null; cuentas: string[]; factura: boolean; sin_papel?: boolean; caja?: boolean }
/** Una línea del libro de un tercero: asiento (solo los del banco), cuenta, fecha, importe (debe menos haber), qué es, número de la factura y texto. */
export interface LineaLibro { a?: string | null; c: string; f: string; i: number; q: 'banco' | 'papel' | 'apuntado'; n?: string | null; t?: string | null }
export interface ModeloPresentado { modelo: string; periodo: string; importe: number; llego?: string | null }
export interface FacturaCandidata { id: string; fecha: string; total: number; retencion: number; nombre: string; numero?: string | null; contabilizada: boolean; pagada?: boolean; llego?: string | null; pdf?: boolean }
export interface Documento { id: string; tipo: 'factura' | 'correo'; llego: string; fecha: string | null; importe: number | null; nombre: string; estado: string }
export interface Proveedor { nombre: string; base: number; iva: number; facturas?: number; correo?: string | null }
export interface FacturaDelMes { n: string; m: string; t: number }
export interface Decision { mov: string; motivo: string; quien: string; el: string }
/** Lo que encontró una persona al revisar un movimiento contra sus documentos, uno a uno. */
export interface Revision {
  mov: string; estado: 'con_documento' | 'apuntado' | 'no_lleva' | 'falta'
  /** Qué documento es o cuál falta, en una frase. */
  documento: string
  motivo?: string | null
  /** Lo que falta es una factura. */
  pide_factura?: boolean
  /** El número en la lista de lo que se pide al cliente. */
  lista?: number | null
  /** El asiento con el que estaba casado entonces. */
  asiento?: string | null
  el: string
}
export interface ReglaEmpresa { id: string; contiene: string; motivo: string; activa: boolean; quien?: string | null; el?: string }
export interface CargoAntiguo { f: string; i: number; c: string }

export interface DatosJustificantes {
  empresa?: { id: string; nombre: string; inicio: string | null; correo?: string | null }
  desde?: string; hasta?: string; hoy?: string
  movimientos: MovimientoBanco[]
  casados?: Casado[]
  apuntes?: Apunte[]
  libro?: LineaLibro[]
  impuestos?: ModeloPresentado[]
  /** Las cuentas de los préstamos con su contrato guardado. */
  contratos?: string[]
  /** De cada una de esas cuentas, cuándo se guardó su contrato. */
  contratos_llego?: Record<string, string>
  revisiones?: Revision[]
  recibidas?: FacturaCandidata[]
  emitidas?: FacturaCandidata[]
  documentos?: Documento[]
  proveedores?: Proveedor[]
  recientes?: FacturaDelMes[]
  historial?: CargoAntiguo[]
  decisiones?: Decision[]
  reglas?: ReglaEmpresa[]
}

// ── Lo que sale ───────────────────────────────────────────────────────────────────────────────────────────────────────

export type Estado = 'justificado' | 'sin_papel' | 'falta_casar' | 'documento' | 'no_lleva' | 'sin_factura' | 'sin_justificante'

/** El nombre de cada estado, en palabras de oficina. */
export const NOMBRE_ESTADO: Record<Estado, string> = {
  justificado: 'Tiene su documento',
  sin_papel: 'Apuntado, falta el PDF',
  falta_casar: 'Tiene factura, falta casarla',
  documento: 'Factura sin contabilizar',
  no_lleva: 'No lleva factura',
  sin_factura: 'Falta el documento',
  sin_justificante: 'Sin justificante',
}

/** Lo que falta: sin justificante, también lo contabilizado sin su documento. Lo apuntado sin el papel va aparte. */
export const esPendiente = (e: Estado) => e === 'sin_justificante' || e === 'sin_factura'

export interface FilaJustificante {
  id: string
  fecha: string
  concepto: string
  importe: number
  banco: string | null
  estado: Estado
  /** Por qué está así, en una frase corta. */
  porque: string
  /** El motivo de «no lleva factura». */
  motivo?: string
  /** Lo que falta no es una factura (es la nómina, el modelo, el contrato…): ni se pide al proveedor ni pone IVA en riesgo. */
  otroPapel?: boolean
  /** Lo dijo una persona (se puede deshacer). */
  aMano?: { quien: string; el: string }
  /** La factura o el documento que lo justifica (o que falta casar). */
  factura?: { id: string; nombre: string; fecha: string; numero: string | null }
  /** El IVA que se pierde si no llega la factura (euros), o null si el historial no lo dice. */
  iva: number | null
  /** El tipo de IVA del historial del proveedor (21, 10, 4, 0) o null. */
  tipoIva: number | null
  /** De quién es, según el historial (para pedir la factura). */
  proveedor: string | null
  correo: string | null
  /** Días que lleva (desde la fecha del banco hasta hoy). */
  dias: number
  /** El texto para una regla («siempre que el banco diga …»). */
  clave: string
}

// ── El texto ──────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Mayúsculas y sin acentos (la Ñ se queda). */
export function normal(x: string | null | undefined): string {
  return String(x ?? '').toUpperCase().normalize('NFD').replace(/(?!̃)[̀-ͯ]/g, '').normalize('NFC')
}

/** Lo que el banco pone delante y no dice de quién es. */
const RUIDO = new Set([
  'TRANSFER', 'TRANSFERENCIA', 'INMEDIATA', 'TRANSF', 'FAVOR', 'TRASPASO', 'PAGO', 'PAGOS', 'RECIBO', 'RECIBOS', 'ADEUDO', 'COMPRA', 'TARJ', 'TARJETA',
  'CON', 'DEL', 'DE', 'LA', 'LAS', 'LOS', 'EL', 'EN', 'POR', 'PARA', 'SU', 'SUS', 'FRA', 'FRAS', 'FACTURA', 'FACTURAS', 'CARGO', 'ABONO', 'ORDEN',
  'SPAIN', 'ESPANA', 'SOCIEDAD', 'LIMITADA', 'ANONIMA', 'SLU', 'SAU', 'GMBH', 'LTD', 'INC', 'SARL', 'CIA', 'GRUPO', 'SERVICIOS', 'MADRID',
  'NOVIEMBRE', 'OCTUBRE', 'DICIEMBRE', 'ENERO', 'FEBRERO', 'MARZO', 'ABRIL', 'MAYO', 'JUNIO', 'JULIO', 'AGOSTO', 'SEPTIEMBRE', 'MES',
  'ENTIDAD', 'PREVIS', 'VARIOS', 'NOTIFICACION', 'SOLICITUD', 'COBRO', 'COBROS',
])

/** Las palabras que dicen de quién es (4 letras o más, sin números ni ruido). */
export function palabras(x: string | null | undefined): string[] {
  const t = normal(x).replace(/[^A-ZÑ0-9]+/g, ' ').split(' ')
  return [...new Set(t.filter((w) => w.length >= 4 && !/\d/.test(w) && !RUIDO.has(w)))]
}

/**
 * ¿Es del mismo tercero? Una palabra en común, o una palabra de cinco letras o más de uno que esté dentro del nombre del
 * otro escrito sin espacios («TEAMVIEWER» en «TEAM VIEWER GERMANY GMBH», «INNOV» en «CENTRO DE INNOVACIÓN…»).
 */
export function mismoTercero(a: string | null | undefined, b: string | null | undefined): boolean {
  const pa = palabras(a); const pb = palabras(b)
  if (!pa.length || !pb.length) return false
  if (pa.some((w) => pb.includes(w))) return true
  const ja = normal(a).replace(/[^A-ZÑ]/g, ''); const jb = normal(b).replace(/[^A-ZÑ]/g, '')
  return pa.some((w) => w.length >= 5 && jb.includes(w)) || pb.some((w) => w.length >= 5 && ja.includes(w))
}

/** Cuántas palabras tienen en común: entre dos clientes que comparten una («CLIENTE…», «GARCIA…»), gana el que más se parece. */
const enComun = (a: string | null | undefined, b: string | null | undefined) => { const pb = palabras(b); return palabras(a).filter((w) => pb.includes(w)).length }

/** Lo que identifica a un cargo para las reglas y los fijos: las dos primeras palabras que dicen algo («CAIXARENTING ARV»). */
export function claveDe(concepto: string): string {
  const t = normal(concepto).replace(/[^A-ZÑ0-9* ]+/g, ' ').split(/\s+/).filter((w) => w.length >= 3 && !/\d/.test(w) && !RUIDO.has(w))
  return t.slice(0, 2).join(' ')
}

const cent = (x: number) => Math.round(Number(x) * 100)
const diasEntre = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000)

// ── Las reglas de «no lleva factura» ───────────────────────────────────────────────────────────────────────────────────

export interface ReglaDeSerie {
  /** El texto con el que se ve y se apaga (conta_justificante_regla.contiene con activa = false). */
  texto: string
  busca: RegExp
  /** -1 solo cargos, 1 solo abonos. */
  signo?: -1 | 1
  motivo: string
  /** Solo cuando tiene su devolución del mismo importe (la preautorización de Uber). */
  emparejar?: boolean
  /** El cargo y su devolución: el mismo importe exacto, al revés, en 7 días, del mismo concepto o del mismo tercero. */
  devuelto?: boolean
}

/** Las de serie, para cualquier empresa (encargo A22, punto 4). La empresa las amplía o apaga en su tabla. */
export const REGLAS_DE_SERIE: readonly ReglaDeSerie[] = [
  { texto: 'COMISION', busca: /\bCOMISION|\bCUOTA T\.|\bMANTENIMIENTO (DE )?CUENTA|PLANAMYCOMMERCE|\bBONIFICACION/, motivo: 'Comisión o bonificación del banco' },
  { texto: 'DEVOLUCION', busca: /\bDEVOLUCION\b/, signo: -1, motivo: 'Devolución a un cliente' },
  { texto: 'GOCARDLESS', busca: /GOCARDLESS/, signo: 1, motivo: 'Cobro de clientes por GoCardless' },
  { texto: 'COMERCIA GLOBAL PAYMENTS', busca: /COMERCIA GLOBAL PAYMENTS/, signo: 1, motivo: 'Cobros con tarjeta (TPV)' },
  { texto: 'UBER PENDING', busca: /\bUBER\b.*\bPENDING\b/, motivo: 'Preautorización de Uber (con su devolución)', emparejar: true },
  // Julio, 04/12: un pago y un ingreso del mismo importe exacto, del mismo concepto o tercero, a 7 días o menos (la DEH, Decathlon).
  // Si después aparece su factura, manda la factura (los pasos 1 a 3 van antes).
  { texto: 'CARGO DEVUELTO', busca: /[\s\S]/, motivo: 'Cargo devuelto', devuelto: true },
]

/** Lo que no lleva factura pero sí otro papel: si no está contabilizado, se dice cuál falta. No son fijos con factura. */
export const PAPELES: readonly { busca: RegExp; porque: string }[] = [
  { busca: /\bNOMINAS?\b/, porque: 'Falta la nómina.' },
  { busca: /\bTGSS\b|SEGURIDAD SOCIAL/, porque: 'Falta el recibo de la Seguridad Social.' },
  { busca: /\bAEAT\b|AGENCIA TRIBUTARIA|\bMODELO \d{3}\b|\bMOD\.? ?\d{3}\b|\bI\.?R\.?P\.?F\.?(?=\s|$)|HACIENDA PUBLICA/, porque: 'Falta el modelo presentado o la carta de pago.' },
  { busca: /\bPRESTAMO|\bCREDITO\b|\bCRED\.|\bAMORTIZACION\b/, porque: 'Falta el contrato o el cuadro del préstamo.' },
]

/** Los motivos que se eligen al decir «No lleva factura» a mano (y «Otro motivo»). */
export const MOTIVOS = [
  'Nómina', 'Seguridad Social', 'Impuestos (Hacienda)', 'Préstamo o crédito', 'Traspaso entre cuentas propias',
  'Comisión o bonificación del banco', 'Devolución a un cliente', 'Cobro de clientes ya casado', 'Preautorización de Uber (con su devolución)',
] as const

interface ReglaViva { texto: string; motivo: string; busca: (c: string) => boolean; signo?: -1 | 1; emparejar?: boolean; devuelto?: boolean; deLaEmpresa: boolean }

/** Las reglas que valen para la empresa: las suyas (activas) y las de serie que no ha apagado. */
export function reglasVivas(deLaEmpresa: readonly ReglaEmpresa[] = []): ReglaViva[] {
  const apagadas = new Set(deLaEmpresa.filter((r) => !r.activa).map((r) => normal(r.contiene).trim()))
  const suyas = deLaEmpresa.filter((r) => r.activa).map((r): ReglaViva => {
    const t = normal(r.contiene).trim()
    return { texto: t, motivo: r.motivo, busca: (c) => normal(c).includes(t), deLaEmpresa: true }
  })
  const serie = REGLAS_DE_SERIE.filter((r) => !apagadas.has(r.texto)).map((r): ReglaViva => ({
    texto: r.texto, motivo: r.motivo, busca: (c) => r.busca.test(normal(c)), signo: r.signo, emparejar: r.emparejar, devuelto: r.devuelto, deLaEmpresa: false,
  }))
  return [...suyas, ...serie]
}

// ── Lo que dice la contrapartida de un apunte ──────────────────────────────────────────────────────────────────────────

type Veredicto = { estado: Estado; porque: string; motivo?: string; otroPapel?: boolean }

/** El documento que cubre un pago o un cobro contra un tercero, según el libro de su cuenta. */
export interface Cubierto { q: 'papel' | 'apuntado' | 'devuelto'; numero: string | null }

const DIAS_ANTES_DOCUMENTO = 120
const DIAS_ANTES_NOMINA = 45
const DIAS_DESPUES_DOCUMENTO = 60
const DIAS_DESPUES_A_CUENTA = 7
const DIAS_CARGO_DEVUELTO = 7
const llano = (x: string | null | undefined) => normal(x).replace(/[^A-Z0-9]/g, '')
const claveLibro = (asiento: string | null | undefined, cuenta: string) => `${asiento ?? ''}|${cuenta}`

/**
 * Qué documento cubre cada apunte del banco contra un tercero (un proveedor, un cliente, las nóminas). Cada documento se
 * gasta una sola vez, también con los pagos de antes del periodo: si falta la factura de un mes, su pago se queda sin nada.
 * En cada cuenta, por este orden:
 *   1. Un cargo y su devolución (el mismo importe al revés, en 7 días): no hace falta documento.
 *   2. La factura cuyo número dice el apunte.
 *   3. La del mismo importe, la de fecha más cercana.
 *   4. Los pagos de varias facturas o de una parte: lo que quede sin pagar de los cuatro meses de antes, si llega.
 * Lo que no esté en la lista que devuelve no tiene documento. La clave es «asiento|cuenta».
 */
export function documentosDelLibro(libro: readonly LineaLibro[]): Map<string, Cubierto> {
  const sale = new Map<string, Cubierto>()
  const cuentas = new Map<string, LineaLibro[]>()
  for (const l of libro) { const x = cuentas.get(l.c); if (x) x.push(l); else cuentas.set(l.c, [l]) }
  for (const lineas of cuentas.values()) {
    const orden = [...lineas].sort((a, b) => a.f.localeCompare(b.f) || (a.a ?? '').localeCompare(b.a ?? ''))
    const banco = orden.filter((l) => l.q === 'banco').map((l) => ({ l, i: cent(l.i) }))
    const docs = orden.filter((l) => l.q !== 'banco').map((l) => ({ l, queda: cent(l.i), num: llano(l.n) }))
    const hecho = (b: { l: LineaLibro }, v: Cubierto) => sale.set(claveLibro(b.l.a, b.l.c), v)
    const falta = (b: { l: LineaLibro }) => !sale.has(claveLibro(b.l.a, b.l.c))
    const tipo = (d: { l: LineaLibro }) => (d.l.q === 'papel' ? 'papel' as const : 'apuntado' as const)

    // 1 · El cargo y su devolución.
    for (const [k, b] of banco.entries()) {
      if (!falta(b)) continue
      const v = banco.slice(k + 1).find((x) => falta(x) && x.i === -b.i && diasEntre(b.l.f, x.l.f) <= DIAS_CARGO_DEVUELTO)
      if (v) { hecho(b, { q: 'devuelto', numero: null }); hecho(v, { q: 'devuelto', numero: null }) }
    }
    // 2 · El número de la factura, en el texto del apunte.
    for (const b of banco) {
      if (!falta(b)) continue
      const texto = llano(b.l.t)
      const d = docs.filter((x) => x.num.length >= 4 && x.queda !== 0 && Math.sign(x.queda) === -Math.sign(b.i) && texto.includes(x.num))
        .sort((x, y) => y.num.length - x.num.length)[0]
      if (!d) continue
      hecho(b, { q: tipo(d), numero: d.l.n ?? null })
      d.queda = Math.abs(b.i) >= Math.abs(d.queda) ? 0 : d.queda + b.i
    }
    // 3 · El mismo importe: primero las parejas de fecha más cercana.
    const porImporte = new Map<number, typeof docs>()
    for (const d of docs) if (d.queda === cent(d.l.i)) { const x = porImporte.get(-d.queda); if (x) x.push(d); else porImporte.set(-d.queda, [d]) }
    const parejas: { b: (typeof banco)[number]; d: (typeof docs)[number]; dias: number }[] = []
    for (const b of banco) {
      if (!falta(b)) continue
      for (const d of porImporte.get(b.i) ?? []) {
        const dias = diasEntre(d.l.f, b.l.f)
        if (dias <= DIAS_ANTES_DOCUMENTO && dias >= -DIAS_DESPUES_DOCUMENTO) parejas.push({ b, d, dias: Math.abs(dias) })
      }
    }
    for (const { b, d } of parejas.sort((x, y) => x.dias - y.dias)) {
      if (!falta(b) || d.queda === 0) continue
      hecho(b, { q: tipo(d), numero: d.l.n ?? null }); d.queda = 0
    }
    // Una factura y su rectificativa se anulan: no cubren nada.
    for (const [k, d] of docs.entries()) {
      if (d.queda === 0) continue
      const v = docs.slice(k + 1).find((x) => x.queda !== 0 && x.queda === -d.queda)
      if (v) { d.queda = 0; v.queda = 0 }
    }
    // 4 · Varias facturas en un pago (que sumen lo mismo) o una parte de una sola, de los cuatro meses de antes. De un
    //     cliente, solo facturas de verdad: el resumen de ventas de un día no dice qué explica un ingreso.
    //     Una nómina o los seguros sociales los pagan varios movimientos: basta con que quede nómina sin pagar del mes y
    //     medio de antes (con cinco céntimos de redondeo).
    const cliente = /^4[34]/.test(lineas[0].c)
    const nomina = /^4[67]/.test(lineas[0].c)
    for (const b of banco) {
      if (!falta(b)) continue
      const libres = docs.filter((d) => d.queda !== 0 && Math.sign(d.queda) === -Math.sign(b.i) && (!cliente || d.l.q === 'papel')
        && diasEntre(d.l.f, b.l.f) <= (nomina ? DIAS_ANTES_NOMINA : DIAS_ANTES_DOCUMENTO) && diasEntre(d.l.f, b.l.f) >= -DIAS_DESPUES_A_CUENTA)
      if (nomina) {
        let resta = Math.abs(b.i)
        if (!libres.length || libres.reduce((s, d) => s + Math.abs(d.queda), 0) < resta - 5) continue
        for (const d of libres) { const u = Math.min(resta, Math.abs(d.queda)); d.queda -= Math.sign(d.queda) * u; resta -= u }
        hecho(b, { q: libres.every((d) => d.l.q === 'papel') ? 'papel' : 'apuntado', numero: null })
        continue
      }
      const usados = seguidasQueSuman(libres, Math.abs(b.i)) ?? unaMayor(libres, Math.abs(b.i))
      if (!usados) continue
      hecho(b, { q: usados.every((d) => d.l.q === 'papel') ? 'papel' : 'apuntado', numero: usados.length === 1 ? usados[0].l.n ?? null : null })
      if (usados.length === 1) usados[0].queda += b.i
      else for (const d of usados) d.queda = 0
    }
  }
  return sale
}

interface Doc { l: LineaLibro; queda: number }
/** Facturas seguidas (por fecha) que suman justo el pago. */
function seguidasQueSuman<T extends Doc>(docs: readonly T[], total: number): T[] | null {
  for (let i = 0; i < docs.length; i++) {
    let s = 0
    for (let j = i; j < docs.length && s < total; j++) {
      s += Math.abs(docs[j].queda)
      if (s === total) return docs.slice(i, j + 1)
    }
  }
  return null
}
/** El pago de una parte: solo si hay una única factura sin pagar en la que quepa. */
function unaMayor<T extends Doc>(docs: readonly T[], total: number): T[] | null {
  const m = docs.filter((d) => Math.abs(d.queda) > total)
  return m.length === 1 ? m : null
}

/** Lo que se sabe del movimiento además de sus cuentas. */
export interface Contexto {
  importe?: number
  /** Su factura está en los libros, pero sin el papel. */
  sinPapel?: boolean
  /** Efectivo que sale a la caja. */
  caja?: boolean
  /** El documento que lo cubre en el libro del tercero. */
  documento?: Cubierto | null
  modelo?: ModeloPresentado | null
  contrato?: boolean
  /** Hay un movimiento igual al revés en otro banco de la empresa. */
  traspaso?: boolean
}

/** Lo que dice la contrapartida (cuentas que no son 57…) de un apunte del banco ya contabilizado, y si tiene su documento. */
export function porCuentas(cuentas: readonly string[], factura = false, x: Contexto = {}): Veredicto {
  const c = cuentas.map(String)
  const empieza = (...p: string[]) => c.some((y) => p.some((q) => y.startsWith(q)))
  const entra = (x.importe ?? -1) > 0
  const falta = (porque: string): Veredicto => ({ estado: 'sin_factura', porque })
  const faltaOtro = (porque: string): Veredicto => ({ estado: 'sin_factura', porque, otroPapel: true })
  const cubierto = (que: string): Veredicto | null => {
    const d = x.documento
    if (!d) return null
    if (d.q === 'devuelto') return { estado: 'no_lleva', porque: 'El cargo y su devolución, en 7 días o menos.', motivo: 'Cargo devuelto' }
    const n = d.numero ? ` ${d.numero}` : ''
    return d.q === 'papel' ? { estado: 'justificado', porque: `Contabilizado con su ${que}${n}.` }
      : { estado: 'sin_papel', porque: `Su ${que}${n} está en los libros, pero no su PDF.` }
  }
  if (factura) return x.sinPapel ? { estado: 'sin_papel', porque: 'Su factura está en los libros, pero no su PDF.' } : { estado: 'justificado', porque: 'Contabilizado con su factura.' }
  if (x.traspaso) return { estado: 'no_lleva', porque: 'Va con otro movimiento igual en otro banco de la empresa.', motivo: 'Traspaso entre cuentas propias' }
  if (c.some((y) => /^4[34]/.test(y) && !y.startsWith('438'))) {
    return cubierto('factura') ?? falta(entra ? 'Contabilizado contra el cliente, pero falta la factura o la liquidación.' : 'Devuelto a un cliente: falta la factura rectificativa.')
  }
  if (c.some((y) => /^4[01]/.test(y) && !y.startsWith('407'))) {
    return cubierto('factura') ?? falta(entra ? 'Entra de un proveedor: falta su abono o su liquidación.' : 'Contabilizado contra el proveedor, pero falta la factura.')
  }
  if (empieza('472')) return { estado: 'sin_papel', porque: 'Contabilizado con su IVA, pero no está la factura.' }
  if (!c.length) return x.caja ? faltaOtro('Efectivo retirado: falta en qué se gastó.') : { estado: 'no_lleva', porque: 'Contabilizado entre cuentas propias.', motivo: 'Traspaso entre cuentas propias' }
  if (empieza('465', '466', '640', '641')) return cubierto('nómina') ?? faltaOtro('Contabilizado como nómina: falta la nómina.')
  if (empieza('476', '642')) return cubierto('nómina') ?? faltaOtro('Falta el recibo de la Seguridad Social.')
  if (empieza('471')) return faltaOtro('Falta el recibo de la Seguridad Social.')
  if (empieza('470', '473', '474', '475', '479', '630', '631')) {
    return x.modelo ? { estado: 'justificado', porque: `Con su modelo ${x.modelo.modelo} presentado (${x.modelo.periodo}).` } : faltaOtro('Falta el modelo presentado o la carta de pago.')
  }
  if (empieza('16', '17', '520', '527')) {
    return x.contrato ? { estado: 'justificado', porque: 'Con el contrato de su préstamo.' } : faltaOtro('Falta el contrato o el cuadro del préstamo.')
  }
  if (empieza('626', '662', '663', '669', '769')) return { estado: 'no_lleva', porque: 'Contabilizado como comisión o interés del banco.', motivo: 'Comisión o bonificación del banco' }
  if (empieza('551', '552', '553')) return faltaOtro('Contabilizado en la cuenta con socios o empresas del grupo: falta el contrato o qué es.')
  if (empieza('407', '438')) return { estado: 'sin_justificante', porque: 'Apuntado como anticipo: falta la factura.' }
  if (empieza('555', '554')) return { estado: 'sin_justificante', porque: 'Apuntado en partidas pendientes: falta saber qué es.' }
  if (empieza('6', '2')) return falta('Llevado directamente a gasto, sin factura.')
  if (empieza('7')) return falta('Llevado directamente a ingreso, sin factura.')
  return falta(`Contabilizado en la ${c[0]}, sin documento.`)
}

// ── El IVA ────────────────────────────────────────────────────────────────────────────────────────────────────────────

const TIPOS = [21, 10, 5, 4, 0]

/** El tipo de IVA de un proveedor según su historial (el más cercano de los de España), o null si no hay base. */
export function tipoDelHistorial(p: Proveedor | null | undefined): number | null {
  if (!p || !(Number(p.base) > 0)) return null
  const t = (Number(p.iva) / Number(p.base)) * 100
  return TIPOS.reduce((a, b) => (Math.abs(b - t) < Math.abs(a - t) ? b : a))
}

/** El IVA que va dentro de un importe con el tipo t: importe · t / (100 + t), en euros con dos decimales. */
export const ivaDentro = (importe: number, t: number) => Math.round((Math.abs(cent(importe)) * t) / (100 + t)) / 100

/** El proveedor del historial que más se parece al concepto del banco (o null). */
export function proveedorDe(concepto: string, proveedores: readonly Proveedor[]): Proveedor | null {
  let mejor: Proveedor | null = null; let n = 0
  for (const p of proveedores) {
    if (!mismoTercero(concepto, p.nombre)) continue
    const k = Number(p.facturas ?? 1)
    if (k > n) { mejor = p; n = k }
  }
  return mejor
}

// ── Clasificar ────────────────────────────────────────────────────────────────────────────────────────────────────────

const DIAS_APUNTE = 3
const DIAS_ANTES_FACTURA = 60
const DIAS_DESPUES_FACTURA = 7
const DIAS_PAREJA = 15
const DIAS_TRASPASO = 2
const DIAS_DEVUELTO = 7

function buscarFactura(m: MovimientoBanco, lista: readonly FacturaCandidata[], usadas: Set<string>): FacturaCandidata | null {
  const imp = Math.abs(cent(m.importe))
  const c = lista.filter((f) => !usadas.has(f.id) && !f.pagada
    && (cent(f.total) === imp || cent(f.total - (f.retencion ?? 0)) === imp)
    && diasEntre(f.fecha, m.fecha) <= DIAS_ANTES_FACTURA && diasEntre(f.fecha, m.fecha) >= -DIAS_DESPUES_FACTURA
    && mismoTercero(`${m.concepto} ${m.contraparte ?? ''}`, f.nombre))
  if (!c.length) return null
  return c.sort((a, b) => Math.abs(diasEntre(a.fecha, m.fecha)) - Math.abs(diasEntre(b.fecha, m.fecha)))[0]
}

/**
 * Lo casado, uno por movimiento. El enlazado con varios asientos llega con una fila por asiento: tiene su documento solo
 * si lo tienen TODOS, y le falta el PDF si le falta a alguno. El asiento que lo nombra es siempre el mismo (el menor).
 */
export function unoPorMovimiento(casados: readonly Casado[]): Map<string, Casado> {
  const out = new Map<string, Casado>()
  for (const x of casados) {
    const y = out.get(x.mov)
    if (!y) { out.set(x.mov, x); continue }
    const partes = [...(y.partes ?? [y]), x].sort((a, b) => (a.asiento ?? '').localeCompare(b.asiento ?? ''))
    const todas = (f: (c: Casado) => boolean | undefined) => partes.every((c) => !!f(c))
    out.set(x.mov, { ...partes[0], partes, cuentas: [...new Set(partes.flatMap((c) => c.cuentas ?? []))],
      enlazada: todas((c) => c.enlazada), enlazada_el: !todas((c) => c.enlazada) ? null : partes.map((c) => c.enlazada_el).filter((f): f is string => !!f).sort().at(-1) ?? null,
      sin_papel: partes.some((c) => c.sin_papel), caja: todas((c) => c.caja), recibida: todas((c) => c.recibida), emitida: todas((c) => c.emitida) })
  }
  return out
}

/**
 * Cada movimiento, con su estado. `hoy` es el día de Madrid (AAAA-MM-DD). El orden de la lista es el de la base (por
 * fecha); el de la pantalla lo pone ordenar().
 */
export function clasificar(d: DatosJustificantes, hoy: string): FilaJustificante[] {
  const movs = d.movimientos ?? []
  const decisiones = new Map((d.decisiones ?? []).map((x) => [x.mov, x]))
  const casados = unoPorMovimiento(d.casados ?? [])
  const revisiones = new Map((d.revisiones ?? []).map((x) => [x.mov, x]))
  const reglas = reglasVivas(d.reglas ?? [])
  const proveedores = d.proveedores ?? []
  const usadosApunte = new Set<number>()
  const usadasFactura = new Set<string>()
  const apuntes = d.apuntes ?? []
  const libro = documentosDelLibro(d.libro ?? [])
  const contratos = new Set(d.contratos ?? [])
  const usadoModelo = new Set<number>()

  // Pasos 1 a 3, en el orden de la base (lo casado, lo contabilizado y las facturas, cada uno se usa una vez).
  const primeros = new Map(movs.map((m) => [m.id, antes(m)]))

  // Las parejas, solo entre lo que aún no tiene justificante: el traspaso entre dos bancos de la empresa, la preautorización
  // con su devolución y el cargo devuelto (si una de las dos ya tiene factura, no hay pareja).
  const pareja = new Map<string, string>()
  const libres = movs.filter((m) => !primeros.get(m.id)).sort((a, b) => a.fecha.localeCompare(b.fecha))
  const juntar = (a: MovimientoBanco, b: MovimientoBanco, tipo: string) => { pareja.set(a.id, `${tipo}:${b.id}`); pareja.set(b.id, `${tipo}:${a.id}`) }
  const devuelto = reglas.some((x) => x.devuelto)
  for (const tipo of ['traspaso', 'regla', 'devuelto'] as const) {
    for (const a of libres) {
      if (pareja.has(a.id)) continue
      const otras = libres.filter((b) => b.id !== a.id && !pareja.has(b.id) && cent(a.importe) !== 0 && cent(a.importe) === -cent(b.importe))
        .sort((x, y) => Math.abs(diasEntre(a.fecha, x.fecha)) - Math.abs(diasEntre(a.fecha, y.fecha)))
      for (const b of otras) {
        const dias = Math.abs(diasEntre(a.fecha, b.fecha))
        if (tipo === 'traspaso' && a.banco && b.banco && a.banco !== b.banco && dias <= DIAS_TRASPASO) { juntar(a, b, tipo); break }
        if (tipo === 'regla' && dias <= DIAS_PAREJA && reglas.some((x) => x.emparejar && x.busca(a.concepto) && x.busca(b.concepto))) { juntar(a, b, tipo); break }
        if (tipo === 'devuelto' && devuelto && dias <= DIAS_DEVUELTO && (a.banco ?? '') === (b.banco ?? '')
          && ((claveDe(a.concepto) !== '' && claveDe(a.concepto) === claveDe(b.concepto)) || mismoTercero(a.concepto, b.concepto))) { juntar(a, b, tipo); break }
      }
    }
  }

  const filas: FilaJustificante[] = []
  for (const m of movs) {
    const base = {
      id: m.id, fecha: m.fecha, concepto: m.concepto, importe: Number(m.importe), banco: m.banco_nombre ?? null,
      dias: Math.max(0, diasEntre(m.fecha, hoy)), clave: claveDe(m.concepto), iva: null as number | null, tipoIva: null as number | null,
      proveedor: null as string | null, correo: null as string | null,
    }
    const v = primeros.get(m.id) ?? despues(m)
    const fila: FilaJustificante = { ...base, ...v }
    if (esPendiente(fila.estado) && fila.importe < 0 && !fila.otroPapel) {
      const p = proveedorDe(m.concepto, proveedores)
      const t = tipoDelHistorial(p)
      fila.proveedor = p?.nombre ?? null
      fila.correo = p?.correo ?? null
      fila.tipoIva = t
      fila.iva = t === null ? null : ivaDentro(fila.importe, t)
    }
    filas.push(fila)
  }
  return filas

  /** Pasos 1 a 3 (y lo dicho a mano): su veredicto, o null si hay que mirar las reglas. */
  function antes(m: MovimientoBanco): Veredicto2 | null {
    const dicho = decisiones.get(m.id)
    if (dicho) return { estado: 'no_lleva', porque: `Lo dijo ${dicho.quien}.`, motivo: dicho.motivo, aMano: { quien: dicho.quien, el: dicho.el } }
    if (m.estado === 'ignorado') return { estado: 'no_lleva', porque: 'Ignorado en Bancos.', motivo: m.ignorado || 'Ignorado en Bancos' }

    const k = casados.get(m.id)
    const r = revisiones.get(m.id)
    const visto = r && (r.asiento ?? null) === (k?.asiento ?? null) ? revisado(m, r, k) : null
    if (visto) return visto

    // 1 · Casado en Bancos.
    if (k) {
      if (k.recibida || k.emitida) return k.sin_papel ? { estado: 'sin_papel', porque: 'Casado con su factura, pero falta su PDF.' } : { estado: 'justificado', porque: 'Casado con su factura.' }
      if (k.liquidacion) return { estado: 'justificado', porque: 'Casado con su liquidación.' }
      if (k.impuesto) return { estado: 'no_lleva', porque: 'Casado con el impuesto.', motivo: 'Impuestos (Hacienda)' }
      if (k.tipo === 'traspaso' || k.otro_mov) return { estado: 'no_lleva', porque: 'Casado como traspaso.', motivo: 'Traspaso entre cuentas propias' }
      if (k.tipo === 'contrato') return { estado: 'justificado', porque: 'Casado con su contrato.' }
      return conReglas(m, porCuentas(k.cuentas ?? [], k.enlazada, contexto(m, k.asiento, k)))
    }
    // 1 · Ya contabilizado: un apunte del banco del mismo importe en ±3 días (si hay varios, el del mismo tercero: el que más se le parece y, a igualdad, el más cercano).
    const imp = cent(m.importe)
    const cand = apuntes.map((a, i) => ({ a, i })).filter(({ a, i }) => !usadosApunte.has(i) && cent(a.importe) === imp && Math.abs(diasEntre(a.fecha, m.fecha)) <= DIAS_APUNTE)
    let elegido = cand.length === 1 ? cand[0] : cand.filter(({ a }) => mismoTercero(`${m.concepto} ${m.contraparte ?? ''}`, a.concepto))
      .sort((x, y) => enComun(m.concepto, y.a.concepto) - enComun(m.concepto, x.a.concepto)
        || Math.abs(diasEntre(x.a.fecha, m.fecha)) - Math.abs(diasEntre(y.a.fecha, m.fecha)))[0]
    if (!elegido && cand.length > 1) {
      const mismoDia = cand.filter(({ a }) => a.fecha === m.fecha)
      if (mismoDia.length === 1) elegido = mismoDia[0]
    }
    if (elegido) {
      usadosApunte.add(elegido.i)
      return conReglas(m, porCuentas(elegido.a.cuentas ?? [], elegido.a.factura, contexto(m, elegido.a.asiento, elegido.a)))
    }
    // 2 y 3 · Una factura del mismo importe, fecha cercana y del mismo tercero.
    const f = buscarFactura(m, m.importe < 0 ? (d.recibidas ?? []) : (d.emitidas ?? []), usadasFactura)
    if (f) {
      usadasFactura.add(f.id)
      const factura = { id: f.id, nombre: f.nombre, fecha: f.fecha, numero: f.numero ?? null }
      return f.contabilizada
        ? { estado: 'falta_casar', porque: 'Tiene su factura: falta casarla en Bancos.', factura }
        : { estado: 'documento', porque: 'Ha llegado la factura, pero falta contabilizarla.', factura }
    }
    return null
  }

  /** Lo que dice la revisión de una persona, si después no ha llegado lo que faltaba. */
  function revisado(m: MovimientoBanco, r: Revision, k: Casado | undefined): Veredicto2 {
    if (r.estado === 'con_documento') return { estado: 'justificado', porque: frase(r.documento) }
    if (r.estado === 'no_lleva') return { estado: 'no_lleva', porque: frase(r.documento), motivo: r.motivo ?? 'No necesita documento' }
    const luego = (el: string | null | undefined) => !!el && Date.parse(el) > Date.parse(r.el)
    if (k && !k.sin_papel && luego(k.enlazada_el)) return { estado: 'justificado', porque: 'Casado con su factura.' }
    // Lo que falta puede ser otra cosa (un contrato, un pago repetido): entonces, una factura no lo arregla.
    const nuevas = r.estado === 'falta' && !r.pide_factura ? [] : (m.importe < 0 ? (d.recibidas ?? []) : (d.emitidas ?? [])).filter((f) => f.pdf !== false && luego(f.llego))
    // La factura que nombra la revisión, por su número (todas, si nombra varias); si no, la del mismo importe y tercero.
    const nombra = nuevas.filter((f) => llano(f.numero).length >= 4 && sueltas(r.documento.replace(/\([^)]*\)/g, ' ')).includes(sueltas(f.numero)))
    const f = nombra.length >= r.documento.split(' + ').length ? nombra[0] : buscarFactura(m, nuevas.map((x) => ({ ...x, pagada: false })), usadasFactura)
    if (f) {
      if (!nombra.includes(f)) usadasFactura.add(f.id)
      const factura = { id: f.id, nombre: f.nombre, fecha: f.fecha, numero: f.numero ?? null }
      return f.contabilizada || r.estado === 'apuntado' ? { estado: 'justificado', porque: 'Ha llegado su factura.', factura }
        : { estado: 'documento', porque: 'Ha llegado la factura, pero falta contabilizarla.', factura }
    }
    if (r.estado === 'falta') {
      const cuentas = k?.cuentas ?? []
      if (cuentas.some((c) => luego(d.contratos_llego?.[c]))) return { estado: 'justificado', porque: 'Con el contrato de su préstamo.' }
      if (cuentas.some((c) => /^(47|63)/.test(c))) {
        const i = (d.impuestos ?? []).findIndex((t, n) => !usadoModelo.has(n) && luego(t.llego) && cent(t.importe) === -cent(m.importe))
        if (i >= 0) { usadoModelo.add(i); return { estado: 'justificado', porque: `Con su modelo ${d.impuestos![i].modelo} presentado (${d.impuestos![i].periodo}).` } }
      }
      return { estado: 'sin_factura', porque: frase(r.documento) + enLaLista(r), ...(r.pide_factura ? {} : { otroPapel: true }) }
    }
    return { estado: 'sin_papel', porque: frase(r.documento) + enLaLista(r) }
  }

  /** Lo contabilizado sin su documento, si una regla dice que ese texto no lleva factura, no la lleva (antes y después del asiento). */
  function conReglas(m: MovimientoBanco, v: Veredicto): Veredicto {
    if (v.estado !== 'sin_factura') return v
    // «COMISION» no: contra un proveedor o un gasto, «compra … comisión 1,14» es una compra, y sí lleva su factura.
    const r = reglas.find((x) => !x.emparejar && !x.devuelto && (x.deLaEmpresa || x.texto !== 'COMISION') && (!x.signo || x.signo === (m.importe < 0 ? -1 : 1)) && x.busca(m.concepto))
    return r ? porRegla(r) : v
  }
  function porRegla(r: ReglaViva): Veredicto {
    return { estado: 'no_lleva', porque: r.deLaEmpresa ? `Regla de la empresa: «${r.texto}».` : `Regla de serie: «${r.texto}».`, motivo: r.motivo }
  }

  function enElLibro(asiento: string | null, cuentas: readonly string[]): Cubierto | null {
    return cuentas.map((c) => libro.get(claveLibro(asiento, c))).find((v) => !!v) ?? null
  }
  /** De varios asientos: solo si cada uno está enlazado con su factura o tiene su documento en el libro. */
  function documentoDeTodas(partes: readonly Casado[]): Cubierto | null {
    const docs = partes.filter((c) => !c.enlazada).map((c) => enElLibro(c.asiento, c.cuentas ?? []))
    if (!docs.length || docs.some((x) => !x)) return null
    return docs.find((x) => x!.q === 'apuntado') ?? docs[0]
  }

  /** Lo que hace falta para saber si lo contabilizado tiene su documento. */
  function contexto(m: MovimientoBanco, asiento: string | null, k: { cuentas: string[]; sin_papel?: boolean; caja?: boolean; partes?: Casado[] }): Contexto {
    const cuentas = k.cuentas ?? []
    let modelo: ModeloPresentado | null = null
    if (m.importe < 0 && cuentas.some((c) => /^(47[03459]|63[01])/.test(c))) {
      const i = (d.impuestos ?? []).findIndex((t, n) => !usadoModelo.has(n) && cent(t.importe) === -cent(m.importe))
      if (i >= 0) { usadoModelo.add(i); modelo = d.impuestos![i] }
    }
    return {
      importe: m.importe, sinPapel: k.sin_papel, caja: k.caja, modelo, contrato: cuentas.some((c) => contratos.has(c)),
      documento: k.partes ? documentoDeTodas(k.partes) : enElLibro(asiento, cuentas),
      traspaso: cuentas.some((c) => /^(55[123]|4[0134])/.test(c)) && tieneSuOtraMitad(m),
    }
  }

  /**
   * El mismo importe, al revés, en otro banco de la empresa, en dos días. Si alguno de los dos está contra un proveedor o
   * un cliente, además uno de los dos tiene que decir que es un traspaso o el nombre de la empresa.
   */
  function tieneSuOtraMitad(m: MovimientoBanco): boolean {
    const propias = (x: MovimientoBanco) => (casados.get(x.id)?.cuentas ?? []).every((c) => /^55[123]/.test(c))
    const loDice = (x: MovimientoBanco) => /\bTRASPASO\b/.test(normal(x.concepto)) || (!!d.empresa?.nombre && mismoTercero(x.concepto, d.empresa.nombre))
    return movs.some((o) => o.id !== m.id && !!o.banco && !!m.banco && o.banco !== m.banco && cent(o.importe) === -cent(m.importe)
      && Math.abs(diasEntre(o.fecha, m.fecha)) <= DIAS_TRASPASO && ((propias(m) && propias(o)) || loDice(m) || loDice(o)))
  }

  /** Pasos 4 y 5: las reglas de «no lleva factura» y, si ninguna vale, sin justificante. */
  function despues(m: MovimientoBanco): Veredicto2 {
    // 4 · Las reglas de «no lleva factura».
    const p = pareja.get(m.id)
    if (p?.startsWith('traspaso:')) return { estado: 'no_lleva', porque: 'Va con otro movimiento igual en otro banco de la empresa.', motivo: 'Traspaso entre cuentas propias' }
    const signo = m.importe < 0 ? -1 : 1
    for (const r of reglas) {
      if (r.signo && r.signo !== signo) continue
      if (!r.busca(m.concepto)) continue
      if (r.emparejar && !p?.startsWith('regla:')) continue
      if (r.devuelto) {
        if (!p?.startsWith('devuelto:')) continue
        return { estado: 'no_lleva', porque: m.importe < 0 ? 'Lo devolvieron: hay un ingreso igual a 7 días o menos.' : 'Es la devolución de un cargo igual.', motivo: r.motivo }
      }
      return porRegla(r)
    }
    const papel = PAPELES.find((x) => m.importe < 0 && x.busca.test(normal(m.concepto)))
    if (papel) return { estado: 'sin_justificante', porque: papel.porque, otroPapel: true }
    // 5 · Sin justificante.
    return { estado: 'sin_justificante', porque: m.importe < 0 ? 'No hay factura ni documento de este pago.' : 'No hay factura de este cobro.' }
  }
}

const frase = (x: string) => (/[.!?]$/.test(x.trim()) ? x.trim() : `${x.trim()}.`)
/** Letras y cifras, cada trozo entre espacios: así «253» no está en «2253817», pero «MT 26066» sí está en «Factura MT 26066». */
const sueltas = (x: string | null | undefined) => ` ${normal(x).replace(/[^A-Z0-9]+/g, ' ').trim()} `
const enLaLista = (r: Revision) => (r.lista ? ` Nº ${r.lista} de la lista del cliente.` : '')

type Veredicto2 = Omit<FilaJustificante, 'id' | 'fecha' | 'concepto' | 'importe' | 'banco' | 'dias' | 'clave' | 'iva' | 'tipoIva' | 'proveedor' | 'correo'>

// ── El resumen y la línea de arriba ────────────────────────────────────────────────────────────────────────────────────

/** Días hábiles (lunes a viernes) entre dos fechas, sin contar el primero. */
export function diasHabiles(desde: string, hasta: string): number {
  let n = 0
  const d = new Date(`${desde.slice(0, 10)}T12:00:00Z`)
  const fin = Date.parse(`${hasta.slice(0, 10)}T12:00:00Z`)
  while (true) {
    d.setUTCDate(d.getUTCDate() + 1)
    if (d.getTime() > fin) break
    const s = d.getUTCDay()
    if (s !== 0 && s !== 6) n++
  }
  return n
}

/** Hasta qué día se presenta el 303 del trimestre de una fecha (20 de abril, julio y octubre; 30 de enero). Si cae en fin de semana, el lunes. */
export function plazo303(fecha: string): { trimestre: string; hasta: string } {
  const a = Number(fecha.slice(0, 4)); const m = Number(fecha.slice(5, 7))
  const q = Math.ceil(m / 3)
  const dia = q === 4 ? `${a + 1}-01-30` : `${a}-${String(q * 3 + 1).padStart(2, '0')}-20`
  const d = new Date(`${dia}T12:00:00Z`)
  while (d.getUTCDay() === 0 || d.getUTCDay() === 6) d.setUTCDate(d.getUTCDate() + 1)
  return { trimestre: `${q}T ${a}`, hasta: d.toISOString().slice(0, 10) }
}

export const DIAS_PARA_JUSTIFICAR = 7
export const DIAS_HABILES_PARA_CONTABILIZAR = 2

export interface Resumen {
  movimientos: number
  porEstado: Record<Estado, number>
  pendientes: number
  /** Euros de lo pendiente (en positivo). */
  importe: number
  /** IVA en riesgo de lo pendiente. */
  iva: number
  /** Pendientes con más de 7 días. */
  viejos: number
  documentos: number
  /** Documentos sin contabilizar con más de 2 días hábiles. */
  documentosViejos: number
  alDia: boolean
  /** La línea de arriba: «Todo al día» o «Faltan 12 justificantes · 5.120,00 € · 1.020,00 € de IVA en riesgo». */
  linea: string
  /** El 303 del pendiente más antiguo que aún está en plazo (o del trimestre de hoy). */
  plazo: { trimestre: string; hasta: string }
}

const MILES = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: true })
/** Un importe como «5.120,30 €» (con el punto de los miles también en 4 cifras). */
export function euros(x: number): string {
  const n = Math.abs(x)
  let t = MILES.format(n)
  if (n >= 1000 && n < 10000 && !t.includes('.')) t = t.replace(/^(\d)(\d{3})/, '$1.$2')
  return `${x < 0 ? '−' : ''}${t} €`
}
const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`

export function resumir(filas: readonly FilaJustificante[], documentos: readonly Documento[], hoy: string): Resumen {
  const porEstado = { justificado: 0, sin_papel: 0, falta_casar: 0, documento: 0, no_lleva: 0, sin_factura: 0, sin_justificante: 0 } as Record<Estado, number>
  for (const f of filas) porEstado[f.estado]++
  const pend = filas.filter((f) => esPendiente(f.estado))
  const importe = Math.round(pend.reduce((s, f) => s + Math.abs(cent(f.importe)), 0)) / 100
  const iva = Math.round(pend.reduce((s, f) => s + cent(f.iva ?? 0), 0)) / 100
  const viejos = pend.filter((f) => f.dias > DIAS_PARA_JUSTIFICAR).length
  const documentosViejos = documentos.filter((x) => diasHabiles(x.llego, hoy) > DIAS_HABILES_PARA_CONTABILIZAR).length
  const alDia = viejos === 0 && documentosViejos === 0
  // El plazo que aún corre: un trimestre que ya se presentó no se vuelve a presentar.
  const masAntiguo = pend.map((f) => f.fecha).sort().find((f) => plazo303(f).hasta >= hoy) ?? hoy
  let linea: string
  if (alDia) {
    linea = pend.length ? `Todo al día · ${plural(pend.length, 'movimiento de esta semana', 'movimientos de esta semana')} aún sin justificante` : 'Todo al día'
  } else {
    const partes = [`Faltan ${plural(pend.length, 'justificante', 'justificantes')}`, euros(importe)]
    if (iva > 0) partes.push(`${euros(iva)} de IVA en riesgo`)
    if (documentos.length) partes.push(plural(documentos.length, 'documento sin contabilizar', 'documentos sin contabilizar'))
    linea = partes.join(' · ')
  }
  return { movimientos: filas.length, porEstado, pendientes: pend.length, importe, iva, viejos, documentos: documentos.length, documentosViejos, alDia, linea, plazo: plazo303(masAntiguo) }
}

/** El orden de la lista: primero lo que falta (más IVA en riesgo, luego más días), después lo demás por fecha. */
export function ordenar(filas: readonly FilaJustificante[]): FilaJustificante[] {
  const peso = (e: Estado) => (esPendiente(e) ? 0 : e === 'documento' ? 1 : e === 'falta_casar' ? 2 : e === 'sin_papel' ? 3 : 4)
  return [...filas].sort((a, b) => peso(a.estado) - peso(b.estado)
    || (esPendiente(a.estado) ? (b.iva ?? 0) - (a.iva ?? 0) || b.dias - a.dias : 0)
    || b.fecha.localeCompare(a.fecha) || a.id.localeCompare(b.id))
}

// ── Los fijos previstos ───────────────────────────────────────────────────────────────────────────────────────────────

export interface Fijo {
  clave: string
  /** El concepto del último cargo. */
  concepto: string
  /** El importe de siempre (la mediana, en positivo). */
  importe: number
  /** El día del mes en que suele llegar. */
  dia: number
  tieneFactura: boolean
  /** Día 5 o después y sin factura del mes: aviso. */
  aviso: boolean
}

const mediana = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor((s.length - 1) / 2)] : 0 }
const mesAntes = (mes: string, n: number) => { const d = new Date(`${mes}-01T12:00:00Z`); d.setUTCMonth(d.getUTCMonth() - n); return d.toISOString().slice(0, 7) }

/**
 * Los cargos que llegan cada mes (en 3 de los 4 meses completos de antes, con un importe parecido: ±25 % de la mediana),
 * menos los que no llevan factura. Si desde el día 5 no hay factura del mes de ese proveedor —por el nombre o por el
 * importe—, aviso.
 */
export function fijosPrevistos(d: DatosJustificantes, filas: readonly FilaJustificante[], hoy: string): Fijo[] {
  const mes = hoy.slice(0, 7)
  const meses = [1, 2, 3, 4].map((n) => mesAntes(mes, n))
  const reglas = reglasVivas(d.reglas ?? [])
  const grupos = new Map<string, CargoAntiguo[]>()
  for (const c of d.historial ?? []) {
    if (!(Number(c.i) < 0)) continue
    const k = claveDe(c.c)
    if (!k) continue
    if (PAPELES.some((x) => x.busca.test(normal(c.c))) || reglas.some((r) => !r.devuelto && (!r.signo || r.signo === -1) && r.busca(c.c))) continue
    grupos.set(k, [...(grupos.get(k) ?? []), c])
  }
  const recientes = d.recientes ?? []
  const fijos: Fijo[] = []
  for (const [clave, cargos] of grupos) {
    const enMeses = cargos.filter((c) => meses.includes(c.f.slice(0, 7)))
    const conMes = new Set(enMeses.map((c) => c.f.slice(0, 7)))
    if (conMes.size < 3) continue
    const imp = mediana(enMeses.map((c) => Math.abs(Number(c.i))))
    if (enMeses.some((c) => Math.abs(Math.abs(Number(c.i)) - imp) > imp * 0.25)) continue
    const ultimo = [...cargos].sort((a, b) => b.f.localeCompare(a.f))[0]
    const delMes = recientes.filter((r) => r.m === mes)
    const porNombre = delMes.some((r) => mismoTercero(ultimo.c, r.n))
    const porImporte = delMes.some((r) => Math.abs(Math.abs(Number(r.t)) - imp) <= Math.max(0.01, imp * 0.01))
    const casado = filas.some((f) => f.fecha.startsWith(mes) && claveDe(f.concepto) === clave && (f.estado === 'justificado' || f.estado === 'sin_papel' || f.estado === 'falta_casar' || f.estado === 'documento'))
    const tieneFactura = porNombre || porImporte || casado
    fijos.push({ clave, concepto: ultimo.c, importe: Math.round(imp * 100) / 100, dia: Math.round(mediana(enMeses.map((c) => Number(c.f.slice(8, 10))))),
      tieneFactura, aviso: !tieneFactura && Number(hoy.slice(8, 10)) >= 5 })
  }
  return fijos.sort((a, b) => Number(b.aviso) - Number(a.aviso) || a.dia - b.dia || a.clave.localeCompare(b.clave))
}

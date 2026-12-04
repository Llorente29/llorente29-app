// supabase/functions/_shared/justificantes/clasificar.ts
//
// A22 · «Banco sin justificante»: lo que decide, sin red ni base (lo prueban las unitarias: tests/conta/a22/).
// El mismo código en la pantalla (Bancos › Sin justificante) y cada mañana (conta-banco-justificantes).
//
// Cada movimiento del banco busca su justificante, en este orden (encargo A22, 04/12):
//   1. Ya casado o ya contabilizado: casado en Bancos, o un apunte del banco (57…) del mismo importe y fecha cercana. Lo que
//      dice la contrapartida decide: un proveedor o cliente (40…, 41…, 43…, 44…) o IVA (472) es «tiene su factura»; nóminas,
//      Seguridad Social, impuestos, préstamos, comisiones o entre cuentas propias es «no lleva factura»; un gasto llevado
//      directamente (6…, 2…) es «contabilizado sin factura»; un anticipo (407, 438) o una partida pendiente (555) sigue
//      «sin justificante».
//   2. Una factura contabilizada que case por importe, fecha cercana y tercero, aunque no esté casada: «falta casarla».
//   3. Una factura recibida sin contabilizar que case igual: «documento sin contabilizar».
//   4. Las reglas de «no lleva factura» (las de serie y las de la empresa) y lo dicho a mano.
//   5. Lo demás: «sin justificante».
// Ningún asiento se crea: esto solo mira.

// ── Lo que da la base (conta_banco_justificantes_datos) ──────────────────────────────────────────────────────────────────

export interface MovimientoBanco {
  id: string; banco: string | null; banco_nombre?: string | null; fecha: string; importe: number; concepto: string
  contraparte?: string | null; estado?: string | null; ignorado?: string | null
}
export interface Casado { mov: string; tipo: string; asiento: string | null; recibida: boolean; emitida: boolean; liquidacion: boolean; otro_mov: boolean; impuesto: boolean; cuentas: string[] }
export interface Apunte { asiento: string; fecha: string; importe: number; concepto: string | null; cuentas: string[]; factura: boolean }
export interface FacturaCandidata { id: string; fecha: string; total: number; retencion: number; nombre: string; numero?: string | null; contabilizada: boolean; pagada?: boolean }
export interface Documento { id: string; tipo: 'factura' | 'correo'; llego: string; fecha: string | null; importe: number | null; nombre: string; estado: string }
export interface Proveedor { nombre: string; base: number; iva: number; facturas?: number; correo?: string | null }
export interface FacturaDelMes { n: string; m: string; t: number }
export interface Decision { mov: string; motivo: string; quien: string; el: string }
export interface ReglaEmpresa { id: string; contiene: string; motivo: string; activa: boolean; quien?: string | null; el?: string }
export interface CargoAntiguo { f: string; i: number; c: string }

export interface DatosJustificantes {
  empresa?: { id: string; nombre: string; inicio: string | null; correo?: string | null }
  desde?: string; hasta?: string; hoy?: string
  movimientos: MovimientoBanco[]
  casados?: Casado[]
  apuntes?: Apunte[]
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

export type Estado = 'justificado' | 'falta_casar' | 'documento' | 'no_lleva' | 'sin_factura' | 'sin_justificante'

/** El nombre de cada estado, en palabras de oficina. */
export const NOMBRE_ESTADO: Record<Estado, string> = {
  justificado: 'Tiene su factura',
  falta_casar: 'Tiene factura, falta casarla',
  documento: 'Factura sin contabilizar',
  no_lleva: 'No lleva factura',
  sin_factura: 'Contabilizado sin factura',
  sin_justificante: 'Sin justificante',
}

/** Lo que falta: sin justificante, también lo contabilizado sin factura. */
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
  { texto: 'NOMINA', busca: /\bNOMINAS?\b/, signo: -1, motivo: 'Nómina' },
  { texto: 'TGSS', busca: /\bTGSS\b|SEGURIDAD SOCIAL/, signo: -1, motivo: 'Seguridad Social' },
  { texto: 'HACIENDA', busca: /\bAEAT\b|AGENCIA TRIBUTARIA|\bMODELO \d{3}\b|\bMOD\.? ?\d{3}\b|\bI\.?R\.?P\.?F\.?(?=\s|$)|HACIENDA PUBLICA/, signo: -1, motivo: 'Impuestos (Hacienda)' },
  { texto: 'PRESTAMO', busca: /\bPRESTAMO|\bCREDITO\b|\bCRED\.|\bAMORTIZACION\b/, signo: -1, motivo: 'Préstamo o crédito' },
  { texto: 'COMISION', busca: /\bCOMISION|\bCUOTA T\.|\bMANTENIMIENTO (DE )?CUENTA|PLANAMYCOMMERCE|\bBONIFICACION/, motivo: 'Comisión o bonificación del banco' },
  { texto: 'DEVOLUCION', busca: /\bDEVOLUCION\b/, signo: -1, motivo: 'Devolución a un cliente' },
  { texto: 'GOCARDLESS', busca: /GOCARDLESS/, signo: 1, motivo: 'Cobro de clientes por GoCardless' },
  { texto: 'COMERCIA GLOBAL PAYMENTS', busca: /COMERCIA GLOBAL PAYMENTS/, signo: 1, motivo: 'Cobros con tarjeta (TPV)' },
  { texto: 'UBER PENDING', busca: /\bUBER\b.*\bPENDING\b/, motivo: 'Preautorización de Uber (con su devolución)', emparejar: true },
  // Julio, 04/12: un pago y un ingreso del mismo importe exacto, del mismo concepto o tercero, a 7 días o menos (la DEH, Decathlon).
  // Si después aparece su factura, manda la factura (los pasos 1 a 3 van antes).
  { texto: 'CARGO DEVUELTO', busca: /[\s\S]/, motivo: 'Cargo devuelto', devuelto: true },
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

type Veredicto = { estado: Estado; porque: string; motivo?: string }

/** Lo que dice la contrapartida (cuentas que no son 57…) de un apunte del banco ya contabilizado. */
export function porCuentas(cuentas: readonly string[], factura = false): Veredicto {
  const c = cuentas.map(String)
  const empieza = (...p: string[]) => c.some((x) => p.some((q) => x.startsWith(q)))
  if (factura) return { estado: 'justificado', porque: 'Contabilizado con su factura.' }
  if (c.some((x) => /^4[0134]/.test(x) && !x.startsWith('407') && !x.startsWith('438'))) {
    return { estado: 'justificado', porque: c.some((x) => x.startsWith('43') || x.startsWith('44')) ? 'Contabilizado contra el cliente.' : 'Contabilizado contra el proveedor.' }
  }
  if (empieza('472')) return { estado: 'justificado', porque: 'Contabilizado con su IVA (con factura).' }
  if (!c.length) return { estado: 'no_lleva', porque: 'Contabilizado entre cuentas propias.', motivo: 'Traspaso entre cuentas propias' }
  if (empieza('465', '466', '640', '641')) return { estado: 'no_lleva', porque: 'Contabilizado como nómina.', motivo: 'Nómina' }
  if (empieza('476', '642')) return { estado: 'no_lleva', porque: 'Contabilizado como Seguridad Social.', motivo: 'Seguridad Social' }
  if (empieza('470', '471', '473', '474', '475', '479', '630', '631')) return { estado: 'no_lleva', porque: 'Contabilizado como impuesto.', motivo: 'Impuestos (Hacienda)' }
  if (empieza('16', '17', '52')) return { estado: 'no_lleva', porque: 'Contabilizado como préstamo o crédito.', motivo: 'Préstamo o crédito' }
  if (empieza('626', '662', '663', '669', '769')) return { estado: 'no_lleva', porque: 'Contabilizado como comisión o interés del banco.', motivo: 'Comisión o bonificación del banco' }
  if (empieza('57')) return { estado: 'no_lleva', porque: 'Contabilizado entre cuentas propias.', motivo: 'Traspaso entre cuentas propias' }
  if (empieza('551', '552', '553')) return { estado: 'no_lleva', porque: 'Contabilizado en la cuenta con los socios.', motivo: 'Cuenta con socios o administradores' }
  if (empieza('407', '438')) return { estado: 'sin_justificante', porque: 'Apuntado como anticipo: falta la factura.' }
  if (empieza('555', '554')) return { estado: 'sin_justificante', porque: 'Apuntado en partidas pendientes: falta saber qué es.' }
  if (empieza('6', '2')) return { estado: 'sin_factura', porque: 'Llevado directamente a gasto, sin factura.' }
  if (empieza('7')) return { estado: 'sin_factura', porque: 'Llevado directamente a ingreso, sin factura.' }
  return { estado: 'sin_factura', porque: `Contabilizado en la ${c[0]}, sin factura.` }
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
 * Cada movimiento, con su estado. `hoy` es el día de Madrid (AAAA-MM-DD). El orden de la lista es el de la base (por
 * fecha); el de la pantalla lo pone ordenar().
 */
export function clasificar(d: DatosJustificantes, hoy: string): FilaJustificante[] {
  const movs = d.movimientos ?? []
  const decisiones = new Map((d.decisiones ?? []).map((x) => [x.mov, x]))
  const casados = new Map((d.casados ?? []).map((x) => [x.mov, x]))
  const reglas = reglasVivas(d.reglas ?? [])
  const proveedores = d.proveedores ?? []
  const usadosApunte = new Set<number>()
  const usadasFactura = new Set<string>()
  const apuntes = d.apuntes ?? []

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
    if (esPendiente(fila.estado) && fila.importe < 0) {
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

    // 1 · Casado en Bancos.
    const k = casados.get(m.id)
    if (k) {
      if (k.recibida || k.emitida) return { estado: 'justificado', porque: 'Casado con su factura.' }
      if (k.liquidacion) return { estado: 'justificado', porque: 'Casado con su liquidación.' }
      if (k.impuesto) return { estado: 'no_lleva', porque: 'Casado con el impuesto.', motivo: 'Impuestos (Hacienda)' }
      if (k.tipo === 'traspaso' || k.otro_mov) return { estado: 'no_lleva', porque: 'Casado como traspaso.', motivo: 'Traspaso entre cuentas propias' }
      if (k.tipo === 'contrato') return { estado: 'justificado', porque: 'Casado con su contrato.' }
      return porCuentas(k.cuentas ?? [])
    }
    // 1 · Ya contabilizado: un apunte del banco del mismo importe en ±3 días (el más cercano; si hay varios, el del mismo tercero).
    const imp = cent(m.importe)
    const cand = apuntes.map((a, i) => ({ a, i })).filter(({ a, i }) => !usadosApunte.has(i) && cent(a.importe) === imp && Math.abs(diasEntre(a.fecha, m.fecha)) <= DIAS_APUNTE)
    let elegido = cand.length === 1 ? cand[0] : cand.filter(({ a }) => mismoTercero(`${m.concepto} ${m.contraparte ?? ''}`, a.concepto))
      .sort((x, y) => Math.abs(diasEntre(x.a.fecha, m.fecha)) - Math.abs(diasEntre(y.a.fecha, m.fecha)))[0]
    if (!elegido && cand.length > 1) {
      const mismoDia = cand.filter(({ a }) => a.fecha === m.fecha)
      if (mismoDia.length === 1) elegido = mismoDia[0]
    }
    if (elegido) {
      usadosApunte.add(elegido.i)
      return porCuentas(elegido.a.cuentas ?? [], elegido.a.factura)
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
      return { estado: 'no_lleva', porque: r.deLaEmpresa ? `Regla de la empresa: «${r.texto}».` : `Regla de serie: «${r.texto}».`, motivo: r.motivo }
    }
    // 5 · Sin justificante.
    return { estado: 'sin_justificante', porque: m.importe < 0 ? 'No hay factura ni documento de este pago.' : 'No hay factura de este cobro.' }
  }
}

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
  /** El 303 del pendiente más antiguo (o del trimestre de hoy). */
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
  const porEstado = { justificado: 0, falta_casar: 0, documento: 0, no_lleva: 0, sin_factura: 0, sin_justificante: 0 } as Record<Estado, number>
  for (const f of filas) porEstado[f.estado]++
  const pend = filas.filter((f) => esPendiente(f.estado))
  const importe = Math.round(pend.reduce((s, f) => s + Math.abs(cent(f.importe)), 0)) / 100
  const iva = Math.round(pend.reduce((s, f) => s + cent(f.iva ?? 0), 0)) / 100
  const viejos = pend.filter((f) => f.dias > DIAS_PARA_JUSTIFICAR).length
  const documentosViejos = documentos.filter((x) => diasHabiles(x.llego, hoy) > DIAS_HABILES_PARA_CONTABILIZAR).length
  const alDia = viejos === 0 && documentosViejos === 0
  const masAntiguo = pend.map((f) => f.fecha).sort()[0] ?? hoy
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
  const peso = (e: Estado) => (esPendiente(e) ? 0 : e === 'documento' ? 1 : e === 'falta_casar' ? 2 : 3)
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
    if (reglas.some((r) => !r.devuelto && (!r.signo || r.signo === -1) && r.busca(c.c))) continue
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
    const casado = filas.some((f) => f.fecha.startsWith(mes) && claveDe(f.concepto) === clave && (f.estado === 'justificado' || f.estado === 'falta_casar' || f.estado === 'documento'))
    const tieneFactura = porNombre || porImporte || casado
    fijos.push({ clave, concepto: ultimo.c, importe: Math.round(imp * 100) / 100, dia: Math.round(mediana(enMeses.map((c) => Number(c.f.slice(8, 10))))),
      tieneFactura, aviso: !tieneFactura && Number(hoy.slice(8, 10)) >= 5 })
  }
  return fijos.sort((a, b) => Number(b.aviso) - Number(a.aviso) || a.dia - b.dia || a.clave.localeCompare(b.clave))
}

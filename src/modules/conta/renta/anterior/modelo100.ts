// src/modules/conta/renta/anterior/modelo100.ts
//
// REN5 (24/12) · Lo personal de un modelo 100 presentado, leído del texto de su PDF: familia, comunidad, casas, alquiler y resultado.
// El PDF de la AEAT va en ternas: el rótulo, el valor y el número de casilla. Los números se repiten entre apartados (0005 es el sexo del
// declarante y también una retribución), así que cada dato se busca por su casilla Y su rótulo.
// Determinista y sin red: lo que no se entiende no se inventa, se deja vacío o se rechaza diciendo por qué.
import { COMUNIDADES } from '@/modules/conta/renta/mesa/comunidades'

export type PapelAnterior = 'declarante' | 'conyuge' | 'descendiente' | 'ascendiente'
export interface PersonaAnterior { papel: PapelAnterior; nombre: string; nif?: string; nacimiento?: string; discapacidad?: number; /** La letra o el número de la clave de vinculación. */ vinculacion?: string }
export interface CasaAnterior {
  uso: 'habitual' | 'disposicion' | 'alquilada' | 'otro'
  direccion?: string; referencia?: string; porcentaje?: number
  /** Céntimos. */
  valorCatastral?: number; ingresos?: number
  /** Lo que se le imputó por tenerla a su disposición, y lo que quedó del alquiler (ya con gastos y reducción). Céntimos, su parte. */
  imputada?: number; neto?: number
  /** En una conjunta, la casa es del cónyuge. */
  delConyuge?: true
}
export interface RentaAnterior {
  nif: string; nombre: string; ejercicio: number
  /** Céntimos: negativo, a devolver. */
  resultado: number | null
  datos: {
    modalidad: 'individual' | 'conjunta' | null
    comunidad: string | null
    presentada?: string; justificante?: string
    personas: PersonaAnterior[]
    casas: CasaAnterior[]
    /** El alquiler de su vivienda, si se dedujo. Céntimos. */
    alquiler?: { arrendador?: string; pagado?: number }
    actividad?: 'directa' | 'objetiva'
  }
}
export class Modelo100NoLeido extends Error {}

const RUIDO = /^(Agencia Tributaria|Teléfono: .*|sede\.agenciatributaria\.gob\.es|Modelo|100|Impuesto sobre la Renta de las .*|Ejercicio 20\d\d|La autenticidad de este docume.*|de Verificación .*)$/
const NIF = /^([0-9XYZKLM]\d{7}[A-Z])$/
const llano = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

/** «1.234,56» → 123456; null si no es un importe. */
export function centimos(s: string): number | null {
  const m = /^(-?)(\d{1,3}(?:\.\d{3})*|\d+)(?:,(\d{1,2}))?$/.exec(s.trim())
  return m ? (m[1] ? -1 : 1) * (Number(m[2].replace(/\./g, '')) * 100 + Number((m[3] ?? '').padEnd(2, '0'))) : null
}
/** «01/02/1980» o «01-02-1980» → «1980-02-01»; undefined si no es una fecha de verdad. */
export function fecha(s: string): string | undefined {
  const m = /^(\d{2})[/-](\d{2})[/-](\d{4})/.exec(s.trim())
  if (!m) return undefined
  const iso = `${m[3]}-${m[2]}-${m[1]}`
  const d = new Date(`${iso}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(iso) ? iso : undefined
}
export function claveComunidad(s: string): string | null {
  const t = llano(s)
  if (/balear/.test(t)) return 'baleares'
  if (/valencia/.test(t)) return 'valenciana'
  return COMUNIDADES.find((c) => t.replace(/[^a-z]+/g, '_').includes(llano(c.nombre).replace(/[^a-z]+/g, '_')))?.clave ?? null
}

interface Terna { casilla: string; valor: string; rotulo: string }

/** `paginas`: los trozos de texto de cada página, en el orden del PDF. */
export function leerModelo100(paginas: readonly (readonly string[])[]): RentaAnterior {
  const todo = paginas.flatMap((p) => p.map((s) => s.trim()).filter(Boolean))
  if (todo.length < 20) throw new Modelo100NoLeido('No tiene texto: estará escaneado.')
  if (!todo.some((s) => /^Impuesto sobre la Renta de las/.test(s))) throw new Modelo100NoLeido('No es una declaración de la renta (modelo 100).')
  const ejercicio = Number(/Ejercicio (20\d\d)/.exec(todo.join('\n'))?.[1] ?? 0)
  if (!ejercicio) throw new Modelo100NoLeido('No dice de qué ejercicio es.')
  // Fuera las cabeceras y los pies, que se cuelan entre un rótulo y su valor al cambiar de página, y el número de página: cierra la página o va en su cabecera.
  const t = paginas.flatMap((p) => {
    const l = p.map((s) => s.trim()).filter(Boolean)
    if (/^\d{1,3}$/.test(l[l.length - 1] ?? '')) l.pop()
    return l.filter((s, k) => !RUIDO.test(s) && !(k < 12 && /^\d{1,3}$/.test(s) && (RUIDO.test(l[k - 1] ?? '') || RUIDO.test(l[k + 1] ?? ''))))
  })
  const ternas: Terna[] = []
  for (let k = 2; k < t.length; k++) if (/^\d{4}$/.test(t[k]) && !/^\d{4}$/.test(t[k - 1])) ternas.push({ casilla: t[k], valor: t[k - 1], rotulo: t[k - 2] })
  const una = (casilla: string, rotulo: RegExp) => ternas.find((x) => x.casilla === casilla && rotulo.test(x.rotulo))

  const nif = una('0001', /^NIF$/)?.valor.toUpperCase(), nombre = una('0002', /^Apellidos y nombre$/)?.valor
  if (!nif || !NIF.test(nif) || !nombre) throw new Modelo100NoLeido('No se encuentra el NIF o el nombre del declarante.')

  // ── La familia: cada persona empieza en su nombre, y su NIF, si lo tiene, va justo antes ──
  const personas: PersonaAnterior[] = [{ papel: 'declarante', nombre, nif, nacimiento: fecha(una('0010', /^Fecha de nacimiento/)?.valor ?? ''), discapacidad: grado(una('0011', /discapacidad/i)?.valor) }]
  const cony = una('0014', /^Apellidos y nombre$/)
  if (cony) personas.push({ papel: 'conyuge', nombre: cony.valor, nif: conNif(una('0013', /^NIF$/)?.valor), nacimiento: fecha(una('0060', /^Fecha de nacimiento/)?.valor ?? ''), discapacidad: grado(una('0061', /discapacidad/i)?.valor) })
  const deLaFamilia = (papel: PapelAnterior, c: { nif: string; nombre: string; nacimiento: string; hasta: string }) => {
    let quien: PersonaAnterior | null = null, suNif: string | undefined
    for (const x of ternas) {
      if (x.casilla === c.nif && x.rotulo === 'NIF') suNif = conNif(x.valor)
      else if (x.casilla === c.nombre && x.rotulo === 'Apellidos y nombre') { quien = { papel, nombre: x.valor, nif: suNif }; suNif = undefined; personas.push(quien) }
      else if (!quien || x.casilla > c.hasta || x.casilla < c.nif) continue
      else if (x.casilla === c.nacimiento && /^Fecha de nacimiento/.test(x.rotulo)) quien.nacimiento ??= fecha(x.valor)
      else if (/discapacidad/i.test(x.rotulo)) quien.discapacidad ??= grado(x.valor)
      else if (/^Vinculación/.test(x.rotulo)) quien.vinculacion ??= /^\((\w)\)/.exec(x.valor)?.[1]
    }
  }
  deLaFamilia('descendiente', { nif: '0075', nombre: '0076', nacimiento: '0077', hasta: '0084' })
  deLaFamilia('ascendiente', { nif: '0090', nombre: '0091', nacimiento: '0092', hasta: '0098' })

  // ── Las casas: cada una empieza en su titular ──
  const casas: CasaAnterior[] = []
  let casa: CasaAnterior | null = null
  for (const x of ternas) {
    if (x.casilla === '0062' && /^Contribuyente titular/.test(x.rotulo)) { casa = { uso: 'otro', ...(/^c[oó]nyuge$/i.test(x.valor) ? { delConyuge: true as const } : {}) }; casas.push(casa); continue }
    if (!casa) continue
    if (x.casilla === '0063' && /^Porcentaje/.test(x.rotulo)) { const p = centimos(x.valor); if (p != null) casa.porcentaje = p / 100 }
    else if (x.casilla === '0066' && /^Referencia/.test(x.rotulo)) casa.referencia = x.valor
    else if (x.casilla === '0069' && x.valor !== 'X' && !/^Tributación/.test(x.rotulo)) casa.direccion = x.valor
    else if (x.casilla === '0070' && x.valor === 'X') casa.uso = 'habitual'
    else if (x.casilla === '0073' && x.valor === 'X') casa.uso = 'disposicion'
    else if (x.casilla === '0075' && /^Arrendamiento/.test(x.rotulo)) casa.uso = 'alquilada'
    else if (x.casilla === '0083' && /^Valor catastral/.test(x.rotulo)) casa.valorCatastral = centimos(x.valor) ?? undefined
    else if (x.casilla === '0089' && /^Renta inmobiliaria imputada/.test(x.rotulo)) casa.imputada = centimos(x.valor) ?? undefined
    else if (x.casilla === '0154' && /^Rendimiento neto reducido/.test(x.rotulo)) casa.neto = centimos(x.valor) ?? undefined
    else if (x.casilla === '0102' && /^Ingresos/.test(x.rotulo)) casa.ingresos = centimos(x.valor) ?? undefined
  }

  const arrendador = ternas.find((x) => x.casilla === '1122'), pagado = ternas.find((x) => x.casilla === '1128')
  const comunidad = ternas.filter((x) => x.casilla === '0070' && x.valor !== 'X').map((x) => claveComunidad(x.valor)).find(Boolean) ?? null
  const resultado = una('0670', /^Resultado de la declaraci/)
  const hay = (re: RegExp) => t.some((s) => re.test(s))
  const tras = (re: RegExp) => { const k = todo.findIndex((s) => re.test(s)); return k < 0 ? '' : todo[k + 1] ?? '' }
  return sinVacios({
    nif, nombre, ejercicio, resultado: resultado ? centimos(resultado.valor) : null,
    datos: {
      modalidad: una('0069', /^Tributación conjunta/) ? 'conjunta' : una('0068', /^Tributación individual/) ? 'individual' : null,
      comunidad, presentada: fecha(tras(/^Presentación realizada el:?$/)), justificante: /^\d{13}$/.exec(tras(/^Número de justificante:?$/))?.[0],
      personas, casas,
      alquiler: arrendador || pagado ? sinVacios({ arrendador: conNif(arrendador?.valor), pagado: pagado ? centimos(pagado.valor) ?? undefined : undefined }) : undefined,
      actividad: hay(/actividades económicas.*estimación objetiva/i) ? 'objetiva' : hay(/actividades económicas.*estimación directa/i) ? 'directa' : undefined,
    },
  })
}

function conNif(s: string | undefined): string | undefined { const n = s?.trim().toUpperCase(); return n && NIF.test(n) ? n : undefined }
/** Los tres tramos del modelo: del 33 al 65 %, y del 65 % en adelante. */
function grado(s: string | undefined): number | undefined { return !s ? undefined : /^\(3\)|igual o superior al 65/i.test(s) ? 65 : /33/.test(s) ? 33 : undefined }
const sinVacios = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T

/** De varias de la misma persona y ejercicio (una rectificativa), la última presentada. */
export function sinRepetir(rs: readonly RentaAnterior[]): RentaAnterior[] {
  const m = new Map<string, RentaAnterior>()
  for (const r of rs) {
    const k = `${r.nif} ${r.ejercicio}`, ya = m.get(k)
    if (!ya || (r.datos.presentada ?? '') >= (ya.datos.presentada ?? '')) m.set(k, r)
  }
  return [...m.values()]
}

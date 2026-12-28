// NOM1b · El lenguaje de las fórmulas de un concepto de nómina. Cerrado: solo hace lo que está aquí escrito. Nada de eval ni SQL.
// Puro: no lee nada. Lo usan la función del servidor, la vista previa de la pantalla y las pruebas.
//
//   + - * / ( )   min(a; b)   max(a; b)   redondear(x) a dos decimales   entero(x) sin decimales
//   si(a >= b; lo que vale si se cumple; lo que vale si no)   con = <> < > <= >=
//   [salario_base] lo que vale otro concepto en un mes entero, antes de repartirlo por días
//   si_hay([antiguedad]; 0) lo que vale ese concepto si la persona lo tiene; si no, lo otro
//   importe, unidades, precio, dias, dias_mes, horas, horas_mes, coeficiente, antiguedad (años cumplidos)
//   Los números, con coma: 0,05. También 5 %. Los argumentos se separan con punto y coma.
//
// Se calcula con fracciones exactas y se redondea una vez, al final. Si falta un dato, no hay cero: no se calcula y se dice cuál.
// La base comprueba lo mismo al guardar (public._lab_formula_error); los dos se prueban con tests/unit/nomina/formulas-casos.json.

/** Un dato o una cuenta que no se puede manejar: ese concepto no se calcula y se dice por qué. */
export class DatoMalo extends Error {}
/** Más cifras que estas no salen de una nómina: es un dato mal puesto o una fórmula que se multiplica por sí misma. */
const TECHO = 10n ** 200n

/** Un número exacto: nada de decimales binarios. */
export class Fraccion {
  readonly n: bigint
  readonly d: bigint
  private constructor(n: bigint, d: bigint) { this.n = n; this.d = d }

  static de(n: bigint, d: bigint = 1n): Fraccion {
    if (d === 0n) throw new DatoMalo('Se divide entre cero.')
    let a = n < 0n ? -n : n, b = d < 0n ? -d : d
    if (a > TECHO || b > TECHO) throw new DatoMalo('La cuenta sale con demasiadas cifras.')
    while (b) [a, b] = [b, a % b]
    const s = d < 0n ? -1n : 1n
    return a === 0n ? new Fraccion(0n, 1n) : new Fraccion((s * n) / a, (s * d) / a)
  }
  /** «0.333» o 12 → exacto. Los decimales, todos los que dé la base (20/40 llega como 0.50000000000000000000). */
  static leer(valor: number | string): Fraccion {
    const m = /^(-?)(\d{1,15})(?:\.(\d{1,40}))?$/.exec(String(valor).trim())
    if (!m) throw new DatoMalo(`No es un número que se pueda usar: ${valor}.`)
    const dec = m[3] ?? ''
    return Fraccion.de((m[1] ? -1n : 1n) * BigInt(m[2] + dec), 10n ** BigInt(dec.length))
  }
  static centimos(c: number): Fraccion {
    if (!Number.isSafeInteger(c)) throw new DatoMalo(`Los céntimos son enteros: ${c}.`)
    return Fraccion.de(BigInt(c), 100n)
  }
  mas(o: Fraccion) { return Fraccion.de(this.n * o.d + o.n * this.d, this.d * o.d) }
  menos(o: Fraccion) { return Fraccion.de(this.n * o.d - o.n * this.d, this.d * o.d) }
  por(o: Fraccion) { return Fraccion.de(this.n * o.n, this.d * o.d) }
  entre(o: Fraccion) { return Fraccion.de(this.n * o.d, this.d * o.n) }
  comparar(o: Fraccion): number { const x = this.n * o.d - o.n * this.d; return x < 0n ? -1 : x > 0n ? 1 : 0 }
  /** Hacia cero: 3,9 → 3. */
  sinDecimales() { return Fraccion.de(this.n / this.d) }
  /** A céntimos enteros, con el medio céntimo alejándose de cero: 1,005 → 101; −1,005 → −101. */
  aCentimos(): number {
    const neg = this.n < 0n, abs = neg ? -this.n : this.n
    const c = (abs * 200n + this.d) / (this.d * 2n)
    const r = Number(neg ? -c : c)
    if (!Number.isSafeInteger(r)) throw new DatoMalo('El importe es demasiado grande.')
    return r === 0 ? 0 : r
  }
}

export const DATOS = ['importe', 'unidades', 'precio', 'dias', 'dias_mes', 'horas', 'horas_mes', 'coeficiente', 'antiguedad'] as const
export type Dato = (typeof DATOS)[number]
const FALTA_DATO: Record<Dato, string> = {
  importe: 'Falta el importe.', unidades: 'Faltan las unidades.', precio: 'Falta el precio.', dias: 'Faltan los días.', dias_mes: 'Faltan los días del mes.', horas: 'Faltan las horas.',
  horas_mes: 'Faltan las horas del mes.', coeficiente: 'Falta el coeficiente de jornada.', antiguedad: 'Faltan los años de antigüedad.',
}

type Comparador = '=' | '<>' | '<' | '>' | '<=' | '>='
type Nodo =
  | { t: 'numero'; v: Fraccion; escrito: string }
  | { t: 'dato'; v: Dato }
  | { t: 'concepto'; v: string }
  | { t: 'menos'; a: Nodo }
  | { t: 'op'; v: '+' | '-' | '*' | '/'; a: Nodo; b: Nodo }
  | { t: 'grupo'; a: Nodo }
  | { t: 'si_hay'; v: string; sino: Nodo }
  | { t: 'funcion'; v: 'min' | 'max' | 'redondear' | 'entero'; args: Nodo[] }
  | { t: 'si'; cmp: Comparador; a: Nodo; b: Nodo; entonces: Nodo; sino: Nodo }

export interface Formula { texto: string; nodo: Nodo; datos: Dato[]; conceptos: string[] }
export type Lectura = { ok: true; formula: Formula } | { ok: false; error: string; en: number }

class Fallo extends Error {
  readonly en: number
  constructor(mensaje: string, en: number) { super(mensaje); this.en = en }
}
interface Pieza { t: 'numero' | 'palabra' | 'concepto' | 'signo' | 'fin'; v: string; en: number }

const LARGO = 500
function trocear(texto: string): Pieza[] {
  const piezas: Pieza[] = []
  const re = / +|\[([A-Za-z0-9_]{1,30})\]|(\d+(?:,\d+)?(?: *%)?)|([A-Za-z_]+)|(<=|>=|<>|[-+*/();<>=])/y
  while (re.lastIndex < texto.length) {
    const en = re.lastIndex
    const m = re.exec(texto)
    if (!m) {
      const c = texto[en]
      throw new Fallo(c === '.' ? 'Los decimales van con coma, y los miles, sin punto.' : c === '[' ? 'Un concepto va entre corchetes, con su código: [salario_base].' : c === '\n' ? 'La fórmula va en una sola línea.' : `No se admite «${c}».`, en)
    }
    if (m[1] !== undefined) piezas.push({ t: 'concepto', v: m[1], en })
    else if (m[2] !== undefined) piezas.push({ t: 'numero', v: m[2], en })
    else if (m[3] !== undefined) piezas.push({ t: 'palabra', v: m[3].toLowerCase(), en })
    else if (m[4] !== undefined) piezas.push({ t: 'signo', v: m[4], en })
  }
  piezas.push({ t: 'fin', v: '', en: texto.length })
  return piezas
}

const COMPARADORES: readonly string[] = ['=', '<>', '<', '>', '<=', '>=']
class Lector {
  private i = 0
  readonly datos = new Set<Dato>()
  readonly conceptos = new Set<string>()
  private readonly p: Pieza[]
  constructor(p: Pieza[]) { this.p = p }

  todo(): Nodo {
    const n = this.suma()
    if (this.p[this.i].t !== 'fin') throw this.sobra()
    return n
  }
  private es(v: string): boolean { const x = this.p[this.i]; return x.t === 'signo' && x.v === v }
  private toma(v: string): boolean { if (!this.es(v)) return false; this.i++; return true }
  private pide(v: string, porque: string) { if (!this.toma(v)) throw new Fallo(porque, this.p[this.i].en) }
  private sobra(): Fallo {
    const x = this.p[this.i]
    if (x.t === 'fin') return new Fallo('La fórmula está sin acabar.', x.en)
    if (x.v === ';') return new Fallo('Hay un punto y coma de más.', x.en)
    if (COMPARADORES.includes(x.v)) return new Fallo('Solo se compara dentro de si(…).', x.en)
    return new Fallo(`Sobra «${x.t === 'concepto' ? `[${x.v}]` : x.v}», o falta un signo delante.`, x.en)
  }
  private suma(): Nodo {
    let n: Nodo = this.toma('-') ? { t: 'menos', a: this.producto() } : this.producto()
    for (;;) {
      if (this.toma('+')) n = { t: 'op', v: '+', a: n, b: this.producto() }
      else if (this.toma('-')) n = { t: 'op', v: '-', a: n, b: this.producto() }
      else return n
    }
  }
  private producto(): Nodo {
    let n = this.atomo()
    for (;;) {
      if (this.toma('*')) n = { t: 'op', v: '*', a: n, b: this.atomo() }
      else if (this.toma('/')) n = { t: 'op', v: '/', a: n, b: this.atomo() }
      else return n
    }
  }
  private atomo(): Nodo {
    const x = this.p[this.i]
    if (x.t === 'numero') {
      this.i++
      const pct = x.v.endsWith('%'), cifra = x.v.replace(/ *%$/, '')
      if (/\d{13}/.test(cifra)) throw new Fallo('Ese número es demasiado largo.', x.en)
      const v = Fraccion.leer(cifra.replace(',', '.'))
      return { t: 'numero', v: pct ? v.entre(Fraccion.de(100n)) : v, escrito: pct ? `${cifra} %` : cifra }
    }
    if (x.t === 'concepto') { this.i++; this.conceptos.add(x.v); return { t: 'concepto', v: x.v } }
    if (this.toma('(')) { const a = this.suma(); this.pide(')', 'Falta cerrar un paréntesis.'); return { t: 'grupo', a } }
    if (x.t !== 'palabra') throw this.sobra()
    this.i++
    if ((DATOS as readonly string[]).includes(x.v)) { this.datos.add(x.v as Dato); return { t: 'dato', v: x.v as Dato } }
    if (x.v === 'si') {
      this.pide('(', 'Después de «si» va un paréntesis.')
      const a = this.suma(), c = this.p[this.i]
      if (c.t !== 'signo' || !COMPARADORES.includes(c.v)) throw new Fallo('Dentro de «si» falta comparar dos cosas: si(antiguedad >= 3; …; …).', c.en)
      this.i++
      const b = this.suma()
      this.pide(';', 'En «si» falta lo que vale cuando se cumple.')
      const entonces = this.suma()
      this.pide(';', 'En «si» falta lo que vale cuando no se cumple.')
      const sino = this.suma()
      this.pide(')', 'Falta cerrar «si».')
      return { t: 'si', cmp: c.v as Comparador, a, b, entonces, sino }
    }
    if (x.v === 'si_hay') {
      this.pide('(', 'Después de «si_hay» va un paréntesis.')
      const c = this.p[this.i]
      if (c.t !== 'concepto') throw new Fallo('En «si_hay» va primero un concepto: si_hay([antiguedad]; 0).', c.en)
      this.i++
      this.conceptos.add(c.v)
      this.pide(';', 'En «si_hay» falta lo que vale cuando no lo tiene.')
      const sino = this.suma()
      this.pide(')', 'Falta cerrar «si_hay».')
      return { t: 'si_hay', v: c.v, sino }
    }
    if (x.v === 'min' || x.v === 'max' || x.v === 'redondear' || x.v === 'entero') {
      this.pide('(', `Después de «${x.v}» va un paréntesis.`)
      const args = [this.suma()]
      if (x.v === 'min' || x.v === 'max') {
        while (this.toma(';')) args.push(this.suma())
        if (args.length < 2) throw new Fallo(`En «${x.v}» van al menos dos cosas, separadas por punto y coma.`, this.p[this.i].en)
      }
      this.pide(')', `Falta cerrar «${x.v}».`)
      return { t: 'funcion', v: x.v, args }
    }
    throw new Fallo(`No se conoce «${x.v}». Los conceptos van entre corchetes.`, x.en)
  }
}

/** Lee una fórmula. Si está mal, dice qué y en qué letra. */
export function leerFormula(texto: string): Lectura {
  if (texto.replace(/ /g, '') === '') return { ok: false, error: 'La fórmula está vacía.', en: 0 }
  if (texto.length > LARGO) return { ok: false, error: `La fórmula pasa de ${LARGO} caracteres.`, en: LARGO }
  try {
    const l = new Lector(trocear(texto))
    const nodo = l.todo()
    return { ok: true, formula: { texto, nodo, datos: [...l.datos], conceptos: [...l.conceptos] } }
  } catch (e) {
    if (e instanceof Fallo) return { ok: false, error: e.message, en: e.en }
    throw e
  }
}

/** Los importes (importe, precio) y los demás datos, ya como números exactos. Lo que no venga, falta. */
export type Datos = Partial<Record<Dato, Fraccion>>
/** `hay` dice si la persona tiene ese concepto; sin él, se da por que sí. */
export interface Contexto { datos: Datos; concepto?: (codigo: string) => Fraccion | null; hay?: (codigo: string) => boolean }
/** Exacto y con la cuenta escrita: «1.200,00 × 5 %». Quien lo usa reparte y redondea. `factor` dice si va entre paréntesis al multiplicarlo. */
export type Resultado = { ok: true; valor: Fraccion; cuenta: string; factor: boolean } | { ok: false; faltan: string[] }

/** 120033 → «1.200,33». */
export function escribirCentimos(c: number): string {
  const s = String(Math.abs(c)).padStart(3, '0')
  return `${c < 0 ? '−' : ''}${s.slice(0, -2).replace(/\B(?=(\d{3})+$)/g, '.')},${s.slice(-2)}`
}
/** Un dato que no es dinero: 18, 0,5, 7,3333. Con hasta cuatro decimales. */
export function escribirNumero(f: Fraccion): string {
  const c = f.por(Fraccion.de(100n)).aCentimos()
  const s = String(Math.abs(c)).padStart(5, '0'), dec = s.slice(-4).replace(/0+$/, '')
  return `${c < 0 ? '−' : ''}${s.slice(0, -4).replace(/\B(?=(\d{3})+$)/g, '.')}${dec ? `,${dec}` : ''}`
}

class NoSeCalcula extends Error {}
interface Parte { v: Fraccion; cuenta: string; suelto: boolean }
const CUMPLE: Record<Comparador, (c: number) => boolean> = {
  '=': (c) => c === 0, '<>': (c) => c !== 0, '<': (c) => c < 0, '>': (c) => c > 0, '<=': (c) => c <= 0, '>=': (c) => c >= 0,
}

export function calcularFormula(f: Formula, ctx: Contexto): Resultado {
  const faltan = new Set<string>()
  const CERO: Parte = { v: Fraccion.de(0n), cuenta: '?', suelto: true }
  const deConcepto = (codigo: string): Parte => {
    const v = ctx.concepto?.(codigo) ?? null
    if (!v) { faltan.add(`Falta lo que vale «${codigo}».`); return CERO }
    // Con todos sus decimales si no son céntimos justos: la cuenta escrita tiene que dar lo que sale.
    return { v, cuenta: v.por(Fraccion.de(100n)).d === 1n ? escribirCentimos(v.aCentimos()) : escribirNumero(v), suelto: true }
  }
  const ir = (n: Nodo): Parte => {
    switch (n.t) {
      case 'numero': return { v: n.v, cuenta: n.escrito, suelto: true }
      case 'dato': {
        const v = ctx.datos[n.v]
        if (!v) { faltan.add(FALTA_DATO[n.v]); return CERO }
        return { v, cuenta: n.v === 'importe' || n.v === 'precio' ? escribirCentimos(v.aCentimos()) : escribirNumero(v), suelto: true }
      }
      case 'concepto': return deConcepto(n.v)
      case 'si_hay': {
        if (ctx.hay?.(n.v) ?? true) return deConcepto(n.v)
        const r = ir(n.sino)
        return r.suelto ? r : { v: r.v, cuenta: `(${r.cuenta})`, suelto: true }
      }
      case 'menos': { const a = ir(n.a); return { v: Fraccion.de(0n).menos(a.v), cuenta: `−${a.cuenta}`, suelto: false } }
      case 'grupo': { const a = ir(n.a); return a.suelto ? a : { v: a.v, cuenta: `(${a.cuenta})`, suelto: true } }
      case 'op': {
        const a = ir(n.a), b = ir(n.b)
        if (n.v === '+') return { v: a.v.mas(b.v), cuenta: `${a.cuenta} + ${b.cuenta}`, suelto: false }
        if (n.v === '-') return { v: a.v.menos(b.v), cuenta: `${a.cuenta} − ${b.cuenta}`, suelto: false }
        if (n.v === '*') return { v: a.v.por(b.v), cuenta: `${a.cuenta} × ${b.cuenta}`, suelto: false }
        if (b.v.n === 0n) { if (!faltan.size) throw new NoSeCalcula('La fórmula divide entre cero.'); return CERO }
        return { v: a.v.entre(b.v), cuenta: `${a.cuenta} / ${b.cuenta}`, suelto: false }
      }
      case 'funcion': {
        const args = n.args.map(ir)
        if (n.v === 'redondear') { const v = Fraccion.centimos(args[0].v.aCentimos()); return { v, cuenta: `redondear(${args[0].cuenta})`, suelto: true } }
        if (n.v === 'entero') return { v: args[0].v.sinDecimales(), cuenta: `entero(${args[0].cuenta})`, suelto: true }
        const signo = n.v === 'min' ? -1 : 1
        const v = args.reduce((m, x) => (x.v.comparar(m.v) === signo ? x : m)).v
        return { v, cuenta: `${n.v === 'min' ? 'el menor de' : 'el mayor de'} (${args.map((x) => x.cuenta).join('; ')})`, suelto: true }
      }
      case 'si': {
        const a = ir(n.a), b = ir(n.b)
        // Sin saber qué se compara no se elige rama: lo que falte en ellas no se pide de más.
        if (faltan.size) return CERO
        const r = ir(CUMPLE[n.cmp](a.v.comparar(b.v)) ? n.entonces : n.sino)
        return r.suelto ? r : { v: r.v, cuenta: `(${r.cuenta})`, suelto: true }
      }
    }
  }
  try {
    const r = ir(f.nodo)
    if (faltan.size) return { ok: false, faltan: [...faltan] }
    return { ok: true, valor: r.v, cuenta: r.cuenta, factor: r.suelto || (f.nodo.t === 'op' && (f.nodo.v === '*' || f.nodo.v === '/')) }
  } catch (e) {
    if (e instanceof NoSeCalcula || e instanceof DatoMalo) return { ok: false, faltan: [e.message] }
    throw e
  }
}

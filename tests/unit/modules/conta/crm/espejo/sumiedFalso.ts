// ESPJ · El lado de Sumied, de mentira y en memoria: contesta como conta_crm_tarea_espejo_leer y _aplicar. Que la base lo hace
// de verdad así lo prueba supabase/staging/sql/20261225_espj_tarea_espejo_prueba.sql. Todo inventado.
import type { ArchivoS, BaseSumied, ComentarioS, Par, PuntoS, Sumied } from '../../../../../../supabase/functions/conta-crm-tarea-espejo/espejo'

type Fila = Record<string, unknown>
export const ANA = 'usuario-ana'
export const BETO = 'usuario-beto'

export class SumiedFalso implements BaseSumied {
  n = 0
  reloj: () => number
  notas: string[] = []
  /** La siguiente escritura con ese nombre se cae después de que Bitrix24 ya lo haya hecho. */
  seCae: 'par' | 'espejo' | null = null
  d: Sumied = {
    espejo: { bitrix_id: null, chat_id: null, creando_at: null, gente: ['3', '27'], base: {}, leido_hasta: 0 },
    tarea: { titulo: 'Tarea inventada', detalle: 'Lo que hay que hacer', estado: 'pendiente', prioridad: 3, vence_at: '2027-01-30T17:00:00+00:00', responsable_id: BETO, cambiado_at: '2026-12-25T11:00:00Z' },
    personas: [{ bitrix_id: '3', user_id: ANA, nombre: 'Ana Inventada' }, { bitrix_id: '27', user_id: BETO, nombre: 'Beto Inventado' }],
    puntos: [], comentarios: [], archivos: [], pares: [],
  }
  constructor(reloj: () => number) { this.reloj = reloj }

  // Lo que hace una persona en Sumied.
  cambia(c: Partial<Sumied['tarea']>) { Object.assign(this.d.tarea, c, { cambiado_at: new Date(this.reloj()).toISOString() }) }
  punto(texto: string, lista = 'Banco', hecho = false): PuntoS { const p = { id: `p${++this.n}`, lista, texto, hecho, orden: this.n }; this.d.puntos.push(p); return p }
  comenta(quien: string, texto: string, respuesta_a: string | null = null): ComentarioS {
    const c = { id: `c${++this.n}`, autor_id: quien, autor: this.d.personas.find((p) => p.user_id === quien)!.nombre, texto, respuesta_a, borrado: false }
    this.d.comentarios.push(c); return c
  }
  archivo(quien: string, nombre: string): ArchivoS {
    const a = { id: `a${++this.n}`, ruta: `x/${nombre}`, nombre, bytes: 3, comentario_id: null, subido_por: quien, autor: this.d.personas.find((p) => p.user_id === quien)!.nombre, borrado: false }
    this.d.archivos.push(a); return a
  }

  leer = async () => structuredClone(this.d)
  aplicar = async (p: Fila) => {
    const no = { hecho: false, id: null, saltados: [] }
    const si = (id: string | null = null) => ({ hecho: true, id, saltados: [] })
    const antes = (p.antes ?? {}) as Fila; const cambios = (p.cambios ?? {}) as Fila
    const tipo = String(p.que).split('_')[0] as Par['tipo']
    const par = this.d.pares.find((x) => x.tipo === tipo && x.sumied_id === p.sumied_id)
    if (String(p.que).endsWith('_nuevo') && this.d.pares.some((x) => x.tipo === tipo && x.bitrix_id === p.bitrix_id)) return no
    const con = (id: string) => this.d.pares.push({ tipo, sumied_id: id, bitrix_id: String(p.bitrix_id), base: (p.base ?? {}) as Fila, estado: 'copiado', enviado_at: null })
    const autor = this.d.personas.find((x) => x.bitrix_id === p.autor)?.user_id ?? null
    if (p.que === 'nota') { this.notas.push(String(p.texto)); return si() }
    if (p.que === 'tarea') {
      const k = Object.keys(cambios)[0] as keyof Sumied['tarea']
      if ((this.d.tarea[k] ?? null) !== (antes[k] ?? null)) return no
      this.cambia(cambios); return si()
    }
    if (p.que === 'punto_nuevo') { const x = this.punto(String(p.texto), String(p.lista), p.hecho === true); con(x.id); return si(x.id) }
    if (p.que === 'punto') { Object.assign(this.d.puntos.find((x) => x.id === p.sumied_id)!, cambios); par!.base = p.base as Fila; return si() }
    if (p.que === 'punto_borrar') { this.d.puntos = this.d.puntos.filter((x) => x.id !== p.sumied_id); this.d.pares = this.d.pares.filter((x) => x !== par); return si() }
    if (p.que === 'comentario_nuevo') {
      const x: ComentarioS = { id: `c${++this.n}`, autor_id: autor, autor: String(p.nombre), texto: String(p.texto), respuesta_a: (p.respuesta_a as string) ?? null, borrado: false }
      this.d.comentarios.push(x); con(x.id); return si(x.id)
    }
    const com = this.d.comentarios.find((x) => x.id === p.sumied_id)
    if (p.que === 'comentario') { com!.texto = String(cambios.texto); par!.base = p.base as Fila; return si() }
    if (p.que === 'comentario_borrar') { com!.borrado = true; com!.texto = '(borrado)'; par!.estado = 'borrado'; return si() }
    if (p.que === 'archivo_nuevo') {
      const x = { id: `a${++this.n}`, ruta: String(p.ruta), nombre: String(p.nombre), bytes: Number(p.bytes), comentario_id: (p.comentario_id as string) ?? null, subido_por: autor, autor: '', borrado: false }
      this.d.archivos.push(x); con(x.id); return si(x.id)
    }
    if (p.que === 'archivo_borrar') { this.d.archivos.find((x) => x.id === p.sumied_id)!.borrado = true; par!.estado = 'borrado'; return si() }
    throw new Error(`No se sabe aplicar ${String(p.que)}`)
  }
  private cae(que: 'par' | 'espejo') { if (this.seCae === que) { this.seCae = null; throw new Error('Se ha cortado.') } }
  par = async (p: Par) => {
    if (p.estado === 'copiado') this.cae('par')
    const ya = this.d.pares.findIndex((x) => x.tipo === p.tipo && x.sumied_id === p.sumied_id)
    if (p.bitrix_id && this.d.pares.some((x, i) => i !== ya && x.tipo === p.tipo && x.bitrix_id === p.bitrix_id)) throw new Error('Pareja repetida.')
    if (ya >= 0) this.d.pares[ya] = structuredClone(p); else this.d.pares.push(structuredClone(p))
  }
  quitarPar = async (tipo: Par['tipo'], id: string) => { this.d.pares = this.d.pares.filter((x) => !(x.tipo === tipo && x.sumied_id === id)) }
  espejo = async (c: Fila) => { if (c.bitrix_id) this.cae('espejo'); Object.assign(this.d.espejo, structuredClone(c)) }
  sumar = async (id: string) => {
    if (!this.d.espejo.gente.includes(id)) { this.d.espejo.gente.push(id); this.d.personas.push({ bitrix_id: id, user_id: `usuario-${id}`, nombre: `Persona ${id}` }) }
    return structuredClone({ gente: this.d.espejo.gente, personas: this.d.personas })
  }
  bajar = async () => new Uint8Array([1, 2, 3])
  traer = async (disco: string) => (disco === '666' ? null : { nombre: `f${disco}.pdf`, tipo: 'application/pdf', bytes: 3, ruta: `x/b24-${disco}` })
}

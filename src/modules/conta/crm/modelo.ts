// src/modules/conta/crm/modelo.ts
//
// CRM03 · El modelo del CRM en el cliente: los tipos de lo que guarda la base (conta_crm_*) y lo que se calcula sin
// red. Puro: sin Supabase ni React, para que lo usen la pantalla, el móvil y las pruebas.
//   · normalizarTelefono / normalizarCorreo: los gemelos de _conta_crm_tel y _conta_crm_correo (20261210T1830), para
//     buscar y para no guardar dos veces el mismo contacto.
//   · columnasDelEmbudo: las tarjetas por paso, en el orden de los pasos y las más recientes arriba.
//   · fraseDeRegla: una automatización leída como frase («Cuando… si… entonces…»), sin programar.
//   · problemasDeRegla: lo que la base rechazaría al guardar, dicho antes de pulsar.

export type TipoActividad =
  | 'wa_entrada' | 'wa_salida' | 'correo_entrada' | 'correo_salida' | 'llamada' | 'nota' | 'tarea' | 'pago' | 'cambio' | 'sistema'

export interface Paso {
  id: string
  embudo_id: string
  clave: string
  nombre: string
  orden: number
  color: string | null
  dias_max: number | null
  cierre: 'ganado' | 'perdido' | null
  /** EMB3 · Los datos que pide el paso; solo lo leen los embudos de clientes. */
  exige?: { campo: string; modo: 'obligatorio' | 'avisar' }[]
}

export interface Ficha {
  id: string
  objeto_id: string
  embudo_id: string | null
  paso_id: string | null
  titulo: string
  responsable_id: string | null
  telefono: string | null
  correo: string | null
  importe: number | null
  datos: Record<string, unknown>
  paso_desde: string
  ultima_actividad_at: string
}

export interface Actividad {
  id: string
  registro_id: string
  tipo: TipoActividad
  datos: Record<string, unknown>
  origen: string
  autor_id: string | null
  regla_id: string | null
  at: string
}

export type Disparador =
  | { tipo: 'entra_paso'; paso_id: string; solo_si_sigue?: boolean; /** EMB8 · Se para en cuanto el cliente contesta, firma, paga o rellena un formulario. */ hasta_que_conteste?: boolean }
  | { tipo: 'cambia_campo'; campo: string }
  | { tipo: 'dias_sin_actividad'; dias: number }
  | { tipo: 'llega_fecha'; campo: string; dias_antes?: number }
  | { tipo: 'se_crea' }

export type Operador = 'igual' | 'distinto' | 'vacio' | 'no_vacio' | 'mayor' | 'menor' | 'contiene'
export interface Condicion { campo: string; op: Operador; valor?: string | number | null }

export type Accion =
  | { tipo: 'crear_tarea'; titulo: string; dias_vence?: number; responsable?: string; plantilla_id?: string; colaboradores?: string[]; observadores?: string[] }
  | { tipo: 'mover'; paso_id: string }
  | { tipo: 'asignar'; user_id: string }
  | { tipo: 'cambiar_dato'; campo: string; valor: string }
  | { tipo: 'esperar'; dias: number }
  | { tipo: 'avisar'; texto: string; user_id?: string }
  | { tipo: 'mandar_mensaje'; canal: 'whatsapp' | 'correo'; texto?: string; plantilla?: unknown; asunto?: string; formulario_id?: string; /** El origen de la página del formulario: lo pone quien guarda. */ base?: string }

export interface Regla {
  id: string
  objeto_id: string
  nombre: string
  activa: boolean
  disparador: Disparador
  condiciones: Condicion[]
  acciones: Accion[]
}

/** Lo mismo que _conta_crm_tel: E.164, +34 para 9 cifras españolas, país sin «+» (como lo da Meta) con «+». */
export function normalizarTelefono(t: string | null | undefined): string | null {
  if (t == null) return null
  let v = t.replace(/[^0-9+]/g, '')
  v = v.startsWith('+') ? '+' + v.slice(1).replace(/\+/g, '') : v.replace(/\+/g, '')
  if (v.startsWith('00')) v = '+' + v.slice(2)
  if (/^[6789][0-9]{8}$/.test(v)) return '+34' + v
  if (/^[1-9][0-9]{9,14}$/.test(v)) return '+' + v
  if (/^\+[0-9]{6,15}$/.test(v)) return v
  return v === '' ? null : v
}

/** Para leerlo: «+34 612 345 678». Los de fuera de España, el «+» y sus cifras; lo que no es un teléfono, tal y como está escrito. */
export function telefonoBonito(t: string | null | undefined): string {
  const v = normalizarTelefono(t)
  const es = v && /^\+34(\d{3})(\d{3})(\d{3})$/.exec(v)
  return es ? `+34 ${es[1]} ${es[2]} ${es[3]}` : v && v.length >= 10 ? v : t?.trim() ?? ''
}

/** Para marcar: siempre con su país, que es como lo entienden el móvil y una centralita. */
export const telefonoParaLlamar = (t: string) => `tel:${normalizarTelefono(t) ?? t}`

/** Lo mismo que _conta_crm_correo. */
export function normalizarCorreo(c: string | null | undefined): string | null {
  if (c == null) return null
  const v = c.trim().toLowerCase()
  return v === '' ? null : v
}

export interface Columna { paso: Paso; fichas: Ficha[]; importe: number; atascadas: number }

/** Las columnas del embudo: una por paso, en su orden; dentro, la llegada más reciente primero. */
export function columnasDelEmbudo(pasos: Paso[], fichas: Ficha[], ahora: Date = new Date()): Columna[] {
  const porPaso = new Map<string, Ficha[]>()
  for (const f of fichas) {
    if (!f.paso_id) continue
    const l = porPaso.get(f.paso_id) ?? []
    l.push(f)
    porPaso.set(f.paso_id, l)
  }
  return [...pasos].sort((a, b) => a.orden - b.orden).map((paso) => {
    const lista = (porPaso.get(paso.id) ?? []).sort((a, b) => b.paso_desde.localeCompare(a.paso_desde))
    const limite = paso.dias_max == null ? null : paso.dias_max * 86_400_000
    return {
      paso,
      fichas: lista,
      importe: Math.round(lista.reduce((s, f) => s + (f.importe ?? 0), 0) * 100) / 100,
      atascadas: limite == null ? 0 : lista.filter((f) => ahora.getTime() - new Date(f.paso_desde).getTime() > limite).length,
    }
  })
}

const OPERADORES: Record<Operador, string> = {
  igual: 'es', distinto: 'no es', vacio: 'está vacío', no_vacio: 'no está vacío', mayor: 'es mayor que', menor: 'es menor que', contiene: 'contiene',
}

export interface Nombres {
  paso: (id: string) => string | undefined
  campo: (clave: string) => string | undefined
  persona: (id: string) => string | undefined
}

const dias = (n: number) => (n === 1 ? '1 día' : `${n} días`)

/** Una automatización como frase: «Cuando entra en «Propuesta enviada», si Servicio es «alta_autonomo», entonces: …». */
export function fraseDeRegla(r: Pick<Regla, 'disparador' | 'condiciones' | 'acciones'>, n: Nombres): string {
  const campo = (c: string) => n.campo(c) ?? c.replace(/^datos\./, '')
  const d = r.disparador
  const cuando = d.tipo === 'entra_paso' ? `entra en «${n.paso(d.paso_id) ?? '?'}»`
    : d.tipo === 'cambia_campo' ? `cambia ${campo(d.campo)}`
    : d.tipo === 'dias_sin_actividad' ? `lleva ${dias(d.dias)} sin actividad`
    : d.tipo === 'llega_fecha' ? (d.dias_antes ? `faltan ${dias(d.dias_antes)} para ${campo(d.campo)}` : `llega ${campo(d.campo)}`)
    : 'se crea una ficha'
  const si = r.condiciones.map((c) =>
    c.op === 'vacio' || c.op === 'no_vacio' ? `${campo(c.campo)} ${OPERADORES[c.op]}` : `${campo(c.campo)} ${OPERADORES[c.op]} «${c.valor ?? ''}»`)
  const entonces = r.acciones.map((a) => {
    switch (a.tipo) {
      case 'crear_tarea': return `crear la tarea «${a.titulo}»${a.dias_vence ? ` para dentro de ${dias(a.dias_vence)}` : ''}`
      case 'mover': return `mover a «${n.paso(a.paso_id) ?? '?'}»`
      case 'asignar': return `asignar a ${n.persona(a.user_id) ?? 'otra persona'}`
      case 'cambiar_dato': return `poner ${campo(a.campo)}: «${a.valor}»`
      case 'esperar': return `esperar ${dias(a.dias)}`
      case 'avisar': return `avisar a ${a.user_id ? n.persona(a.user_id) ?? 'una persona' : 'su responsable'}`
      case 'mandar_mensaje': return `mandar un ${a.canal === 'whatsapp' ? 'WhatsApp' : 'correo'}`
    }
  })
  return `Cuando ${cuando}${si.length ? `, si ${si.join(' y ')}` : ''}, entonces: ${entonces.join(' · ')}.`
}

/** Lo que la base rechazaría (_conta_crm_regla_antes), dicho en la pantalla antes de guardar. Vacío = se puede. */
export function problemasDeRegla(r: Pick<Regla, 'nombre' | 'disparador' | 'condiciones' | 'acciones'>): string[] {
  const p: string[] = []
  if (!r.nombre.trim()) p.push('Ponle un nombre.')
  const d = r.disparador
  if (d.tipo === 'entra_paso' && !d.paso_id) p.push('Elige el paso.')
  if ((d.tipo === 'cambia_campo' || d.tipo === 'llega_fecha') && !d.campo) p.push('Elige el campo.')
  if (d.tipo === 'dias_sin_actividad' && !(d.dias >= 1 && d.dias <= 365)) p.push('Los días sin actividad van de 1 a 365.')
  if (r.acciones.length === 0) p.push('Añade al menos una acción.')
  if (r.acciones.length > 20) p.push('Como mucho, 20 acciones.')
  for (const a of r.acciones) {
    if (a.tipo === 'crear_tarea' && !a.titulo.trim()) p.push('La tarea necesita un título.')
    if (a.tipo === 'esperar' && !(a.dias > 0 && a.dias <= 365)) p.push('«Esperar» va de más de 0 a 365 días.')
    if (a.tipo === 'avisar' && !a.texto.trim()) p.push('El aviso necesita un texto.')
    if (a.tipo === 'mandar_mensaje' && !a.texto?.trim() && a.plantilla == null) p.push('El mensaje necesita un texto o una plantilla.')
  }
  return p
}

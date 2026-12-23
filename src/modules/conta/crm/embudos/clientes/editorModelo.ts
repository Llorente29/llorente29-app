// src/modules/conta/crm/embudos/clientes/editorModelo.ts
//
// EMB3 · «Crear un embudo» (maqueta «Embudos y Tareas», aprobada por Julio el 23/12): el borrador que se edita en pantalla,
// cómo se lee de la base y cómo se guarda de una vez (conta_crm_guardar_embudo). Cada automatización de un paso es una regla
// del motor (CRM03): cuándo, solo si, y una acción. Las que se hicieron con otra forma no se tocan: se leen como frase y se
// pueden apagar o quitar. Núcleo puro: tests/unit/modules/conta/crm/embudos/editor.test.ts.
import type { Accion, Condicion, Paso, Regla } from '@/modules/conta/crm/modelo'
import type { Exige } from '../modelo'
import type { Campo, Opcion } from './modelo'
import { elegibles, MOTIVO } from './pide'

export type Cuando = 'entrar' | 'despues' | 'sin_actividad'
export type Que = 'crear_tarea' | 'avisar' | 'asignar' | 'mover' | 'cambiar_dato' | 'mandar_correo'
/** Lo que se rellena de una automatización. Los textos de cada acción conviven: cambiar de acción no borra lo escrito. */
export interface Automatizacion {
  cuando: Cuando; dias: number; que: Que
  titulo: string; vence: number | null; para: string; texto: string; persona: string; paso: string; campo: string; valor: string
  /** EMB4 · De «crear una tarea»: la plantilla de la que sale su lista ('' = sin lista), quién más participa y quién la sigue. */
  plantilla: string; participan: string[]; siguen: string[]
  /** EMB8 · De «mandar un correo»: qué dice, el formulario que lleva ('' = ninguno) y cuántas veces se insiste si no contesta. */
  asunto: string; cuerpo: string; formulario: string; base: string; veces: number; cada: number
  si: Condicion[]
}
export interface ReglaBorrador { clave: string; id?: string; activa: boolean; forma: Automatizacion | null; original?: Regla }
export interface PasoBorrador { clave: string; id?: string; nombre: string; color: string; dias: string; cierre: 'ganado' | 'perdido' | null; exige: Exige[]; reglas: ReglaBorrador[] }
export interface Motivo { clave: string; nombre: string }
export interface Borrador { id: string | null; nombre: string; pasos: PasoBorrador[]; quitar: { paso_id: string; nombre: string; a: string }[]; reglasFuera: string[]; motivos: Motivo[] }

export const COLORES = ['#64748b', '#2f5fe8', '#0b7c9c', '#157f4e', '#4d6b0f', '#b85c0c', '#b3231b', '#a32a6b', '#6b4be0'] as const
export const MOTIVOS_DE_SERIE: readonly Motivo[] = [{ clave: 'precio', nombre: 'Precio' }, { clave: 'otro_despacho', nombre: 'Se va con otro' }, { clave: 'no_contesta', nombre: 'No contesta' }, { clave: 'no_encaja', nombre: 'No es para nosotros' }, { clave: 'otro', nombre: 'Otro motivo' }]

let cuenta = 0
/** Una clave de pantalla para lo que aún no está en la base. En las referencias a un paso nuevo va con «nuevo:» delante. */
export const claveNueva = (): string => `n${++cuenta}`
export const refPaso = (p: Pick<PasoBorrador, 'id' | 'clave'>): string => p.id ?? `nuevo:${p.clave}`

export const automatizacionNueva = (): Automatizacion => ({ cuando: 'entrar', dias: 3, que: 'crear_tarea', titulo: '', vence: 0, para: 'responsable', texto: '', persona: 'responsable', paso: '', campo: '', valor: '', plantilla: '', participan: [], siguen: [], asunto: '', cuerpo: '', formulario: '', base: '', veces: 1, cada: 3, si: [] })
const pasoNuevo = (nombre: string, color: string, x: Partial<PasoBorrador> = {}): PasoBorrador => ({ clave: claveNueva(), nombre, color, dias: '', cierre: null, exige: [], reglas: [], ...x })
const PIDE_MOTIVO: Exige[] = [{ campo: MOTIVO, modo: 'obligatorio' }]

export function embudoNuevo(motivos: readonly Motivo[] | null): Borrador {
  return {
    id: null, nombre: '', quitar: [], reglasFuera: [], motivos: [...(motivos ?? MOTIVOS_DE_SERIE)],
    pasos: [pasoNuevo('Nuevo', COLORES[0], { dias: '2' }), pasoNuevo('En marcha', COLORES[1], { dias: '7' }), pasoNuevo('Terminado', COLORES[3], { cierre: 'ganado' }), pasoNuevo('Perdido', COLORES[6], { cierre: 'perdido', exige: PIDE_MOTIVO })],
  }
}

/** Los motivos que se pueden elegir hoy; null si la cuenta aún no tiene ese campo. */
export const motivosDe = (campos: readonly Campo[]): Motivo[] | null => {
  const c = campos.find((x) => `datos.${x.clave}` === MOTIVO)
  return c ? elegibles((Array.isArray(c.opciones?.opciones) ? c.opciones.opciones : []) as Opcion[]).map(({ clave, nombre }) => ({ clave, nombre })) : null
}

const estarAqui = (c: Condicion, paso: string) => c.campo === 'paso_id' && c.op === 'igual' && c.valor === paso
/** El paso del que es una automatización; null si no es de ninguno (vale para todos los embudos). */
export const pasoDeRegla = (r: Pick<Regla, 'disparador' | 'condiciones'>): string | null =>
  r.disparador.tipo === 'entra_paso' ? r.disparador.paso_id : String(r.condiciones.find((c) => c.campo === 'paso_id' && c.op === 'igual')?.valor ?? '') || null

/** La regla como se rellena en pantalla; null si tiene otra forma (varias acciones, un mensaje, varias esperas…). */
export function formaDe(r: Pick<Regla, 'disparador' | 'condiciones' | 'acciones'>, paso: string): Automatizacion | null {
  const d = r.disparador, base = automatizacionNueva()
  let acciones = r.acciones, si = r.condiciones
  if (d.tipo === 'entra_paso') {
    const espera = acciones[0]
    if (espera?.tipo === 'esperar') {
      if (!d.solo_si_sigue || !Number.isInteger(espera.dias)) return null
      base.cuando = 'despues'; base.dias = espera.dias; acciones = acciones.slice(1)
    }
  } else if (d.tipo === 'dias_sin_actividad' && si.some((c) => estarAqui(c, paso))) {
    base.cuando = 'sin_actividad'; base.dias = d.dias; si = si.filter((c) => !estarAqui(c, paso))
  } else return null
  const a = acciones[0]
  base.si = si
  if (a?.tipo === 'mandar_mensaje') {
    // EMB8 · El mismo correo, una o varias veces, con la misma espera en medio. Con otra forma, se lee como frase.
    const veces = (acciones.length + 1) / 2, espera = acciones[1], cada = espera?.tipo === 'esperar' ? espera.dias : base.cada, para = d.tipo === 'entra_paso' && !!d.hasta_que_conteste && !!d.solo_si_sigue
    const igual = acciones.every((x, i) => JSON.stringify(x) === JSON.stringify(i % 2 ? espera : a))
    if (a.canal !== 'correo' || a.plantilla || !a.texto || !igual || !Number.isInteger(veces) || !Number.isInteger(cada) || para !== (base.cuando === 'despues' || veces > 1)) return null
    return { ...base, que: 'mandar_correo', asunto: a.asunto ?? '', cuerpo: a.texto, formulario: a.formulario_id ?? '', base: a.base ?? '', veces, cada }
  }
  if (acciones.length !== 1 || (d.tipo === 'entra_paso' && d.hasta_que_conteste)) return null
  switch (a.tipo) {
    case 'crear_tarea': return { ...base, que: a.tipo, titulo: a.titulo, vence: a.dias_vence ?? null, para: a.responsable ?? 'responsable', plantilla: a.plantilla_id ?? '', participan: a.colaboradores ?? [], siguen: a.observadores ?? [] }
    case 'avisar': return { ...base, que: a.tipo, texto: a.texto, persona: a.user_id ?? 'responsable' }
    case 'asignar': return { ...base, que: a.tipo, persona: a.user_id }
    case 'mover': return { ...base, que: a.tipo, paso: a.paso_id }
    case 'cambiar_dato': return { ...base, que: a.tipo, campo: a.campo, valor: a.valor }
    default: return null
  }
}

function accionDe(f: Automatizacion): Accion {
  switch (f.que) {
    case 'crear_tarea': return { tipo: 'crear_tarea', titulo: f.titulo.trim(), ...(f.vence !== null && { dias_vence: f.vence }), responsable: f.para, ...(f.plantilla && { plantilla_id: f.plantilla }), ...(f.participan.length > 0 && { colaboradores: f.participan }), ...(f.siguen.length > 0 && { observadores: f.siguen }) }
    case 'avisar': return { tipo: 'avisar', texto: f.texto.trim(), ...(f.persona !== 'responsable' && { user_id: f.persona }) }
    case 'asignar': return { tipo: 'asignar', user_id: f.persona }
    case 'mover': return { tipo: 'mover', paso_id: f.paso }
    case 'cambiar_dato': return { tipo: 'cambiar_dato', campo: f.campo, valor: f.campo === 'importe' ? f.valor.replace(',', '.') : f.valor.trim() }
    case 'mandar_correo': return { tipo: 'mandar_mensaje', canal: 'correo', asunto: f.asunto.trim(), texto: f.cuerpo.trim(), ...(f.formulario && { formulario_id: f.formulario, base: f.base }) }
  }
}
/** Cuántas veces se manda: con días sin actividad, una; al entrar o después, las que se pidan. */
const vecesDe = (f: Automatizacion): number => (f.que === 'mandar_correo' && f.cuando !== 'sin_actividad' ? f.veces : 1)
export function reglaDe(f: Automatizacion, paso: string): Pick<Regla, 'disparador' | 'condiciones' | 'acciones'> {
  const si = f.si.map((c) => (c.op === 'vacio' || c.op === 'no_vacio' ? { campo: c.campo, op: c.op } : c))
  if (f.cuando === 'sin_actividad') return { disparador: { tipo: 'dias_sin_actividad', dias: f.dias }, condiciones: [{ campo: 'paso_id', op: 'igual', valor: paso }, ...si], acciones: [accionDe(f)] }
  if (f.que === 'mandar_correo' && (f.cuando === 'despues' || vecesDe(f) > 1)) {
    const a = accionDe(f), acciones: Accion[] = f.cuando === 'despues' ? [{ tipo: 'esperar', dias: f.dias }, a] : [a]
    for (let i = 1; i < vecesDe(f); i++) acciones.push({ tipo: 'esperar', dias: f.cada }, a)
    return { disparador: { tipo: 'entra_paso', paso_id: paso, solo_si_sigue: true, hasta_que_conteste: true }, condiciones: si, acciones }
  }
  if (f.cuando === 'despues') return { disparador: { tipo: 'entra_paso', paso_id: paso, solo_si_sigue: true }, condiciones: si, acciones: [{ tipo: 'esperar', dias: f.dias }, accionDe(f)] }
  return { disparador: { tipo: 'entra_paso', paso_id: paso }, condiciones: si, acciones: [accionDe(f)] }
}

export function borradorDe(e: { id: string; nombre: string }, pasos: readonly Paso[], reglas: readonly Regla[], motivos: readonly Motivo[] | null, colorDe: (p: Paso, i: number) => string): Borrador {
  const orden = [...pasos].sort((a, b) => Number(!!a.cierre) - Number(!!b.cierre) || a.orden - b.orden)
  return {
    id: e.id, nombre: e.nombre, quitar: [], reglasFuera: [], motivos: [...(motivos ?? MOTIVOS_DE_SERIE)],
    pasos: orden.map((p, i) => ({
      clave: p.id, id: p.id, nombre: p.nombre, color: colorDe(p, i), dias: p.dias_max ? String(p.dias_max) : '', cierre: p.cierre, exige: p.exige ?? [],
      reglas: reglas.filter((r) => pasoDeRegla(r) === p.id).map((r) => ({ clave: r.id, id: r.id, activa: r.activa, forma: formaDe(r, p.id), original: r })),
    })),
  }
}

// ── Lo que se lee de cada una ──────────────────────────────────────────────────────────────────────────────────────
export interface Nombres { persona: (u: string) => string; paso: (ref: string) => string | null; campo: (c: string) => string | null; valor: (campo: string, v: string) => string; 
  /** EMB4 · La lista de puntos de una tarea: «con 17 puntos», y su plazo, que vale cuando la automatización no pone otro. */
  lista?: (id: string) => { texto: string; dias: number | null } | null
  /** EMB8 · Cómo se llama un formulario. */
  formulario?: (id: string) => string | null }
const dias = (n: number) => (n === 1 ? '1 día' : `${n} días`)
const OP: Record<Condicion['op'], string> = { igual: 'es', distinto: 'no es', vacio: 'está vacío', no_vacio: 'está puesto', mayor: 'es mayor que', menor: 'es menor que', contiene: 'contiene' }
export const OPERADORES = Object.entries(OP) as [Condicion['op'], string][]

export function queHace(f: Automatizacion, n: Nombres): string {
  switch (f.que) {
    case 'crear_tarea': return f.titulo.trim() || 'Tarea sin título'
    case 'avisar': return `Avisar a ${f.persona === 'responsable' ? 'quien lo lleva' : n.persona(f.persona)}`
    case 'asignar': return f.persona && f.persona !== 'responsable' ? `Pasa a llevarlo ${n.persona(f.persona)}` : 'Cambiar quién lo lleva'
    case 'mover': return `Pasar a «${n.paso(f.paso) ?? '?'}»`
    case 'cambiar_dato': return `${n.campo(f.campo) ?? 'Un dato'}: ${n.valor(f.campo, f.valor) || '?'}`
    case 'mandar_correo': return `Correo: ${f.asunto.trim() || 'sin asunto'}`
  }
}
export function cuandoLoHace(f: Automatizacion, n: Nombres): string {
  const lista = f.plantilla ? n.lista?.(f.plantilla) : null, vence = f.vence ?? lista?.dias ?? null
  const cuando = f.cuando === 'entrar' ? 'Al entrar' : f.cuando === 'despues' ? `A los ${dias(f.dias)}, si sigue aquí` : `Con ${dias(f.dias)} sin actividad`
  const detalle = f.que === 'crear_tarea'
    ? [vence === null ? null : vence === 0 ? 'para el mismo día' : vence === 1 ? 'para el día siguiente' : `a ${dias(vence)}`, f.para === 'responsable' ? 'a quien lo lleve' : `a ${n.persona(f.para)}`,
      f.plantilla ? lista?.texto ?? 'con su lista de puntos' : null]
    : f.que === 'avisar' ? [`«${f.texto.trim()}»`]
    : f.que === 'mandar_correo' ? [f.formulario ? `con el formulario «${n.formulario?.(f.formulario) ?? '?'}»` : null, vecesDe(f) > 1 ? `y otra vez cada ${f.cada === 1 ? 'día' : dias(f.cada)}, hasta ${f.veces} en total, mientras no conteste` : f.cuando === 'despues' ? 'y no ha contestado' : null] : []
  const si = f.si.map((c) => `${n.campo(c.campo) ?? c.campo} ${OP[c.op]}${c.op === 'vacio' || c.op === 'no_vacio' ? '' : ` ${n.valor(c.campo, String(c.valor ?? ''))}`}`)
  return [cuando, ...detalle].filter(Boolean).join(', ') + (si.length ? `. Solo si ${si.join(' y ')}` : '')
}

/** Lo que impide guardar una automatización; null si está completa. */
export function faltaEn(f: Automatizacion, aqui: string): string | null {
  if (f.cuando !== 'entrar' && !(Number.isInteger(f.dias) && f.dias >= 1 && f.dias <= 365)) return 'Los días van de 1 a 365.'
  if (f.que === 'crear_tarea' && !f.titulo.trim()) return 'Escribe qué hay que hacer.'
  if (f.que === 'crear_tarea' && f.vence !== null && !(Number.isInteger(f.vence) && f.vence >= 0 && f.vence <= 365)) return 'El plazo de la tarea va de 0 a 365 días.'
  if (f.que === 'avisar' && !f.texto.trim()) return 'Escribe el aviso.'
  if (f.que === 'mandar_correo') {
    if (!f.asunto.trim()) return 'Escribe el asunto del correo.'
    if (!f.cuerpo.trim()) return 'Escribe el correo.'
    if (f.cuerpo.includes('{formulario}') && !f.formulario) return 'Elige qué formulario lleva el correo, o quita {formulario} del texto.'
    if (f.formulario && !f.cuerpo.includes('{formulario}')) return 'Pon {formulario} en el correo, donde vaya su enlace.'
    if (vecesDe(f) > 1 && !(Number.isInteger(f.cada) && f.cada >= 1 && f.cada <= 365)) return 'Los días entre un correo y otro van de 1 a 365.'
  }
  if (f.que === 'asignar' && (!f.persona || f.persona === 'responsable')) return 'Elige quién lo lleva.'
  if (f.que === 'mover' && !f.paso) return 'Elige a qué paso va.'
  if (f.que === 'mover' && f.paso === aqui) return 'Ya está en ese paso: elige otro.'
  if (f.que === 'cambiar_dato' && (!f.campo || !f.valor.trim())) return 'Elige el dato y qué se pone.'
  if (f.que === 'cambiar_dato' && f.campo === 'importe' && !/^\d{1,10}([.,]\d{1,2})?$/.test(f.valor.trim())) return 'El importe tiene que ser un número, por ejemplo 1200 o 48,40.'
  if (f.si.some((c) => !c.campo || (c.op !== 'vacio' && c.op !== 'no_vacio' && !String(c.valor ?? '').trim()))) return 'Completa el «solo si», o quítalo.'
  return null
}

/** Lo que falta para guardar el embudo: qué y en qué paso, para llevar a él. null: se puede. */
export function problema(b: Borrador): { paso: string | null; texto: string } | null {
  if (!b.nombre.trim()) return { paso: null, texto: 'Ponle un nombre al embudo.' }
  if (!b.pasos.some((p) => !p.cierre)) return { paso: null, texto: 'Hace falta al menos un paso abierto.' }
  const vistos = new Set<string>()
  for (const p of b.pasos) {
    const n = p.nombre.trim().toLowerCase()
    if (!n) return { paso: p.clave, texto: 'A este paso le falta el nombre.' }
    if (vistos.has(n)) return { paso: p.clave, texto: `Hay dos pasos que se llaman «${p.nombre.trim()}».` }
    vistos.add(n)
    if (!p.cierre && p.dias.trim() && !(/^\d+$/.test(p.dias.trim()) && Number(p.dias) >= 1 && Number(p.dias) <= 3650)) return { paso: p.clave, texto: `Los días de «${p.nombre.trim()}» van de 1 a 3.650, o vacío para no avisar.` }
    for (const r of p.reglas) { const f = r.forma && faltaEn(r.forma, refPaso(p)); if (f) return { paso: p.clave, texto: `Una automatización de «${p.nombre.trim()}» está a medias. ${f}` } }
    if (p.exige.some((x) => x.campo === MOTIVO) && !b.motivos.some((m) => m.nombre.trim())) return { paso: p.clave, texto: `Escribe al menos un motivo en «${p.nombre.trim()}», o no lo pidas.` }
  }
  return null
}

/** Quitar un paso: si está en la base, sus fichas van a otro; lo que movía hacia él mueve al otro. */
export function quitarPaso(b: Borrador, clave: string, a: string): Borrador {
  const p = b.pasos.find((x) => x.clave === clave)
  if (!p) return b
  const viejo = refPaso(p)
  const cambia = (r: ReglaBorrador): ReglaBorrador => (r.forma?.paso === viejo ? { ...r, forma: { ...r.forma, paso: a } } : r)
  return {
    ...b, pasos: b.pasos.filter((x) => x !== p).map((x) => ({ ...x, reglas: x.reglas.map(cambia) })),
    quitar: [...b.quitar.map((q) => (q.a === viejo ? { ...q, a } : q)), ...(p.id ? [{ paso_id: p.id, nombre: p.nombre, a }] : [])],
  }
}
/** Un paso abierto, un sitio a la izquierda (-1) o a la derecha (1); no pasa de los que cierran. */
export function moverPaso(b: Borrador, clave: string, hacia: -1 | 1): Borrador {
  const i = b.pasos.findIndex((p) => p.clave === clave), j = i + hacia
  if (i < 0 || !b.pasos[j] || b.pasos[i].cierre !== b.pasos[j].cierre) return b
  const pasos = [...b.pasos];[pasos[i], pasos[j]] = [pasos[j], pasos[i]]
  return { ...b, pasos }
}
export function anadirPaso(b: Borrador): { borrador: Borrador; clave: string } {
  const abiertos = b.pasos.filter((p) => !p.cierre), nombres = new Set(b.pasos.map((p) => p.nombre.trim().toLowerCase()))
  let nombre = 'Paso nuevo'
  for (let i = 2; nombres.has(nombre.toLowerCase()); i++) nombre = `Paso nuevo ${i}`
  const p = pasoNuevo(nombre, COLORES.find((c) => !abiertos.some((x) => x.color.toLowerCase() === c)) ?? COLORES[1], { dias: '3' })
  return { borrador: { ...b, pasos: [...abiertos, p, ...b.pasos.filter((x) => x.cierre)] }, clave: p.clave }
}

const claveDeMotivo = (nombre: string, usadas: ReadonlySet<string>): string => {
  const base = nombre.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40) || 'motivo'
  let c = base
  for (let i = 2; usadas.has(c); i++) c = `${base.slice(0, 36)}_${i}`
  return c
}
/** Lo que espera conta_crm_guardar_embudo. Una automatización con otra forma va tal cual estaba. */
export function paraGuardar(b: Borrador, n: Nombres): Record<string, unknown> {
  const usadas = new Set(b.motivos.map((m) => m.clave).filter(Boolean))
  const motivos = b.motivos.filter((m) => m.nombre.trim()).map((m) => {
    const clave = m.clave || claveDeMotivo(m.nombre, usadas)
    usadas.add(clave)
    return { clave, nombre: m.nombre.trim() }
  })
  return {
    ...(b.id && { id: b.id }), nombre: b.nombre.trim(), motivos,
    quitar: b.quitar.map(({ paso_id, a }) => ({ paso_id, a })), reglas_fuera: b.reglasFuera,
    pasos: b.pasos.map((p) => ({
      ...(p.id ? { id: p.id } : { nuevo: p.clave }), nombre: p.nombre.trim(), color: p.color, dias_max: p.cierre || !p.dias.trim() ? null : Number(p.dias), cierre: p.cierre, exige: p.exige,
      reglas: p.reglas.map((r) => ({
        ...(r.id && { id: r.id }), activa: r.activa,
        ...(r.forma ? { nombre: queHace(r.forma, n).slice(0, 120), ...reglaDe(r.forma, refPaso(p)) }
          : { nombre: r.original!.nombre, disparador: r.original!.disparador, condiciones: r.original!.condiciones, acciones: r.original!.acciones }),
      })),
    })),
  }
}

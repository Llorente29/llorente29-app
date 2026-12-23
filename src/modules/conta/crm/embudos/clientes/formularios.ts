// src/modules/conta/crm/embudos/clientes/formularios.ts
//
// EMB8 · Los formularios del CRM: qué pregunta cada uno, a qué dato de la ficha va cada respuesta y qué pasa al contestar. La página que
// abre el cliente es formulario.html (src/publicas/formulario.ts). Núcleo puro: tests/unit/modules/conta/crm/embudos/formularios.test.ts.
import type { Campo } from './modelo'
import { MOTIVO } from './pide'

export interface PreguntaForm { campo: string; etiqueta: string; obligatorio: boolean }
export interface Formulario {
  id: string; nombre: string; titulo: string; texto: string | null; gracias: string | null; campos: PreguntaForm[]
  empresa_id: string; embudo_id: string; paso_id: string; responsable_id: string | null; token: string; activo: boolean; envios: number; ultimo_at: string | null
}
export interface BorradorForm {
  id: string | null; nombre: string; titulo: string; texto: string; gracias: string; campos: PreguntaForm[]
  empresa_id: string; paso_id: string; responsable_id: string; activo: boolean
}

/** Lo que se puede preguntar siempre; lo demás son los campos propios de la ficha. Con su pregunta de serie. */
const FIJAS: readonly { campo: string; nombre: string; etiqueta: string }[] = [
  { campo: 'titulo', nombre: 'Nombre', etiqueta: 'Nombre y apellidos, o empresa' }, { campo: 'telefono', nombre: 'Teléfono', etiqueta: 'Teléfono' },
  { campo: 'correo', nombre: 'Correo', etiqueta: 'Correo electrónico' }, { campo: 'nif', nombre: 'NIF', etiqueta: 'NIF, NIE o CIF' }, { campo: 'mensaje', nombre: 'Un mensaje', etiqueta: '¿En qué te podemos ayudar?' },
]
export const preguntables = (campos: readonly Campo[]): { campo: string; nombre: string; etiqueta: string }[] =>
  [...FIJAS, ...campos.filter((c) => `datos.${c.clave}` !== MOTIVO && !c.clave.startsWith('proximo_paso')).map((c) => ({ campo: `datos.${c.clave}`, nombre: c.nombre, etiqueta: c.nombre }))]
const preguntaDe = (campo: string, obligatorio = false): PreguntaForm => ({ campo, etiqueta: FIJAS.find((f) => f.campo === campo)!.etiqueta, obligatorio })

export const formularioNuevo = (empresa: string, paso: string): BorradorForm => ({
  id: null, nombre: '', titulo: '', texto: '', gracias: '', activo: true, empresa_id: empresa, paso_id: paso, responsable_id: '',
  campos: [preguntaDe('titulo', true), preguntaDe('telefono'), preguntaDe('correo', true), preguntaDe('mensaje')],
})
export const formularioDe = (f: Formulario): BorradorForm => ({
  id: f.id, nombre: f.nombre, titulo: f.titulo, texto: f.texto ?? '', gracias: f.gracias ?? '', campos: f.campos, empresa_id: f.empresa_id, paso_id: f.paso_id, responsable_id: f.responsable_id ?? '', activo: f.activo,
})

/** Lo que falta para guardar; null si se puede. La base vuelve a mirarlo. */
export function faltaEnFormulario(b: BorradorForm, campos: readonly Campo[]): string | null {
  if (!b.nombre.trim()) return 'Ponle un nombre al formulario, para reconocerlo tú.'
  if (!b.titulo.trim()) return 'Escribe el título que verá el cliente.'
  if (!b.empresa_id) return 'Elige qué empresa lo pide.'
  if (!b.paso_id) return 'Elige a qué paso va la ficha.'
  if (b.campos.some((c) => !c.etiqueta.trim())) return 'A una pregunta le falta el texto.'
  if (!b.campos.some((c) => c.campo === 'titulo')) return 'Tiene que pedir el nombre: sin él no se sabe de quién es.'
  if (!b.campos.some((c) => c.campo === 'telefono' || c.campo === 'correo')) return 'Tiene que pedir el teléfono o el correo, para poder contestarle.'
  const hay = new Set(preguntables(campos).map((p) => p.campo)), sin = b.campos.find((c) => !hay.has(c.campo))
  return sin ? `«${sin.etiqueta}» es de un dato que ya no está en la ficha: quítala.` : null
}
export const paraGuardarForm = (b: BorradorForm, embudoDe: (paso: string) => string | null): Record<string, unknown> => ({
  ...(b.id && { id: b.id }), nombre: b.nombre.trim(), titulo: b.titulo.trim(), texto: b.texto.trim() || null, gracias: b.gracias.trim() || null, activo: b.activo,
  empresa_id: b.empresa_id, embudo_id: embudoDe(b.paso_id), paso_id: b.paso_id, responsable_id: b.responsable_id || null, campos: b.campos.map((c) => ({ ...c, etiqueta: c.etiqueta.trim() })),
})
export function moverPregunta(l: readonly PreguntaForm[], i: number, hacia: -1 | 1): PreguntaForm[] {
  const r = [...l], j = i + hacia
  if (r[i] && r[j]) [r[i], r[j]] = [r[j], r[i]]
  return r
}

export const urlFormulario = (origen: string, token: string): string => `${origen}/formulario.html?t=${token}`
/** El trozo que se pega en una web: la página del formulario, dentro. */
export const codigoWeb = (url: string, titulo: string, preguntas: number): string =>
  `<iframe src="${url}" title="${titulo.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')}" style="width:100%;height:${360 + preguntas * 90}px;border:0"></iframe>`
/** Lo escrito, con el enlace al final: una sola vez aunque se pulse dos. */
export const conEnlace = (texto: string, url: string): string => (texto.includes(url) ? texto : `${texto.trimEnd() || 'Hola: necesitamos unos datos. Los puedes rellenar aquí:'}\n\n${url}`)

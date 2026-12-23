// src/modules/conta/crm/embudos/clientes/pide.ts
//
// EMB3 · Los datos que pide cada paso (conta_crm_paso.exige): en un paso abierto, para salir de él hacia delante; en uno que
// cierra, para entrar. El motivo de pérdida es uno más: lo pide el paso perdido. Es el gemelo de _conta_crm_falta
// (20261223T2100), que es quien manda: aquí se sabe antes de mover, para pedir lo que falta en vez de fallar. Núcleo puro:
// tests/unit/modules/conta/crm/embudos/pide.test.ts.
import type { Exige, PasoEmbudo } from '../modelo'
import type { Campo, Opcion, Prospecto } from './modelo'

export const MOTIVO = 'datos.motivo_perdida'
/** Los datos fijos de la ficha que puede pedir un paso; los demás son los campos propios («datos.<clave>»). */
export const FIJOS: readonly { campo: string; nombre: string }[] = [
  { campo: 'contacto', nombre: 'Teléfono o correo' }, { campo: 'importe', nombre: 'Importe' }, { campo: 'nif', nombre: 'NIF' }, { campo: 'responsable_id', nombre: 'Quién lo lleva' },
]
/** Lo que puede pedir un paso abierto, en el orden en que se lee. */
export const pedibles = (campos: readonly Campo[]): { campo: string; nombre: string }[] =>
  [...FIJOS, ...campos.filter((c) => `datos.${c.clave}` !== MOTIVO && !c.clave.startsWith('proximo_paso')).map((c) => ({ campo: `datos.${c.clave}`, nombre: c.nombre }))]
export const nombreCampo = (campo: string, campos: readonly Campo[]): string | null =>
  FIJOS.find((f) => f.campo === campo)?.nombre ?? campos.find((c) => `datos.${c.clave}` === campo)?.nombre ?? null
/** Las opciones que se pueden elegir hoy: las que se quitaron solo sirven para leer las fichas que ya las tenían. */
export const elegibles = (opciones: readonly Opcion[]): Opcion[] => opciones.filter((o) => !o.fuera)

type Ficha = Pick<Prospecto, 'telefono' | 'correo' | 'importe' | 'nif' | 'responsable_id' | 'datos'>
export function sinDato(f: Ficha, campo: string): boolean {
  if (campo === 'contacto') return !f.telefono && !f.correo
  if (campo === 'importe') return !Number(f.importe ?? 0)
  const v = campo.startsWith('datos.') ? f.datos?.[campo.slice(6)] : f[campo as 'nif' | 'responsable_id']
  return v === null || v === undefined || v === '' || (Array.isArray(v) && !v.length)
}

/** Lo que piden los pasos entre uno y otro, cada dato una vez; si uno lo pide y otro solo avisa, manda el que lo pide. */
export function pideAlPasar(pasos: readonly PasoEmbudo[], desde: PasoEmbudo, hasta: PasoEmbudo): Exige[] {
  const m = new Map<string, Exige>()
  const suma = (l: readonly Exige[] | undefined) => { for (const x of l ?? []) if (m.get(x.campo)?.modo !== 'obligatorio') m.set(x.campo, x) }
  const mismo = [desde, hasta].every((x) => pasos.some((p) => p.id === x.id))
  if (mismo && !desde.cierre && hasta.cierre !== 'perdido') {
    for (const p of [...pasos].sort((a, b) => a.orden - b.orden)) if (!p.cierre && p.orden >= desde.orden && p.orden < hasta.orden) suma(p.exige)
  }
  if (hasta.cierre) suma(hasta.exige)
  return [...m.values()]
}

export interface Falta { obligatorios: string[]; avisos: string[] }
export function loQueFalta(f: Ficha, pasos: readonly PasoEmbudo[], desde: PasoEmbudo, hasta: PasoEmbudo, campos: readonly Campo[]): Falta {
  const l = pideAlPasar(pasos, desde, hasta).filter((x) => nombreCampo(x.campo, campos) && sinDato(f, x.campo))
  return { obligatorios: l.filter((x) => x.modo === 'obligatorio').map((x) => x.campo), avisos: l.filter((x) => x.modo === 'avisar').map((x) => x.campo) }
}
/** Al perder se pregunta el motivo siempre que el paso lo pida, aunque la ficha traiga uno de otra vez. */
export const pideMotivo = (hasta: PasoEmbudo): boolean => !!hasta.exige?.some((x) => x.campo === MOTIVO)

/** «falta NIF», «faltan NIF e importe». */
export function fraseFalta(campos_: readonly string[], campos: readonly Campo[]): string {
  const l = campos_.map((c) => nombreCampo(c, campos)).filter((x): x is string => !!x)
  if (!l.length) return ''
  const uno = l.length === 1
  return `${uno ? 'falta' : 'faltan'} ${uno ? l[0] : `${l.slice(0, -1).join(', ')} y ${l[l.length - 1]}`}`
}

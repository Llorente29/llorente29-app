// src/modules/conta/renta/mesa/api.ts
//
// REN3 · Lo que lee y escribe la mesa de rentas: las funciones conta_renta_* de 20261224T0600_e3x0ma_ren3_mesa_de_rentas.sql.
// Todas comprueban en la base que quien llama lleva Renta en esa cuenta. Nada de aquí manda nada a un cliente.
import { leerApuntado } from '@/modules/conta/renta/prerenta/apuntado'
import { leerIngresos } from '@/modules/conta/renta/prerenta/ingresos'
import { rpc, tabla } from '@/modules/conta/services/bd'
import type { PasoEmbudo } from '@/modules/conta/crm/embudos/modelo'
import type { Conocido, Sabe } from './guia'
import type { EnlaceRenta, ResumenEnlace } from './papeles'
import { paraGuardar, type Abiertas, type Candidato, type Modalidad, type PersonaRenta, type RentaMesa } from './modelo'

async function filas<T>(q: PromiseLike<{ data: unknown; error: { message: string } | null }>, que: string): Promise<T[]> {
  const { data, error } = await q
  if (error) throw new Error(`${que}: ${error.message}`)
  return (data ?? []) as T[]
}

export const puedo = (cuenta: string) => rpc<boolean>('conta_renta_puedo', { p_cuenta: cuenta })
export const leerRentas = (cuenta: string, ejercicio: number) => rpc<RentaMesa[] | null>('conta_renta_lista', { p_cuenta: cuenta, p_ejercicio: ejercicio }).then((x) => x ?? [])
export const leerEjercicios = (cuenta: string) => rpc<{ ejercicio: number; n: number }[] | null>('conta_renta_ejercicios', { p_cuenta: cuenta }).then((x) => x ?? [])
export const leerCandidatos = (cuenta: string, ejercicio: number) => rpc<Candidato[] | null>('conta_renta_candidatos', { p_cuenta: cuenta, p_ejercicio: ejercicio }).then((x) => x ?? [])
/** De qué ejercicio es una renta, por su id o por el de su ficha del CRM (los avisos traen la ficha). Null si no se ve. */
export async function dondeEsta(cuenta: string, id: string): Promise<{ id: string; ejercicio: number } | null> {
  const r = await filas<{ id: string; ejercicio: number }>(tabla('conta_renta_declaracion').select('id, ejercicio').eq('account_id', cuenta).or(`id.eq.${id},crm_registro_id.eq.${id}`).limit(1), 'La renta')
  return r[0] ?? null
}

/** ¿La ficha del CRM es de una renta? Se mira en su embudo, que lo ve cualquiera del CRM, no en la declaración, que solo la ve quien lleva Renta. */
export async function esFichaDeRenta(ficha: string): Promise<boolean> {
  const r = await filas<{ embudo_id: string }>(tabla('conta_crm_registro').select('embudo_id').eq('id', ficha).limit(1), 'La ficha')
  if (!r[0]?.embudo_id) return false
  const e = await filas<{ clave: string }>(tabla('conta_crm_embudo').select('clave').eq('id', r[0].embudo_id).limit(1), 'Su embudo')
  return e[0]?.clave === 'renta'
}

/** Los pasos del embudo «Renta» de la cuenta. Vacío hasta que se abre la primera renta (la base lo crea entonces). */
export async function leerPasos(cuenta: string): Promise<PasoEmbudo[]> {
  const e = await filas<{ id: string }>(tabla('conta_crm_embudo').select('id').eq('account_id', cuenta).eq('clave', 'renta').is('archivado_at', null).limit(1), 'El embudo de Renta')
  if (!e[0]) return []
  return filas<PasoEmbudo>(tabla('conta_crm_paso').select('id, clave, nombre, orden, dias_max, cierre').eq('account_id', cuenta).eq('embudo_id', e[0].id).is('archivado_at', null).order('orden'), 'Los pasos de Renta')
}

interface FilaPersona { id: string; papel: PersonaRenta['papel']; nombre: string | null; fecha_nacimiento: string | null; fecha_fallecimiento: string | null; discapacidad: number | null; datos: { comunidad?: string | null; renta?: unknown; ingresos?: unknown } | null }
export async function leerFamilia(cuenta: string, declaracion: string): Promise<PersonaRenta[]> {
  const l = await filas<FilaPersona>(tabla('conta_renta_persona').select('id, papel, nombre, fecha_nacimiento, fecha_fallecimiento, discapacidad, datos')
    .eq('account_id', cuenta).eq('declaracion_id', declaracion).order('orden').order('creado_at'), 'La familia')
  return l.map((p) => ({ id: p.id, papel: p.papel, nombre: p.nombre ?? '', nacimiento: p.fecha_nacimiento ?? '', fallecimiento: p.fecha_fallecimiento ?? '', discapacidad: p.discapacidad, comunidad: p.datos?.comunidad ?? '', ...(p.papel === 'declarante' ? { renta: leerApuntado(p.datos?.renta) } : {}), ...(p.papel === 'declarante' || p.papel === 'conyuge' ? { ingresos: leerIngresos(p.datos?.ingresos) } : {}) }))
}

export const abrir = (cuenta: string, ejercicio: number, clientes: string[]) => rpc<Abiertas>('conta_renta_abrir', { p_cuenta: cuenta, p_ejercicio: ejercicio, p_clientes: clientes })
/** REN6 · Lo que Sumied sabe de cada renta del ejercicio, y si está confirmada (20261224T1000_19mokp_ren6_guia.sql). */
export const leerSabe = (cuenta: string, ejercicio: number) => rpc<Sabe[] | null>('conta_renta_sabe', { p_cuenta: cuenta, p_ejercicio: ejercicio }).then((x) => x ?? [])
/** REN6 · Quién repite: a quién se le facturó una renta en los dos últimos años y de quién está guardada la del año anterior. */
export const leerConocidos = (cuenta: string, ejercicio: number) => rpc<Conocido[] | null>('conta_renta_conocidos', { p_cuenta: cuenta, p_ejercicio: ejercicio }).then((x) => x ?? [])
export const confirmar = (cuenta: string, declaraciones: readonly string[], si: boolean) => rpc<number>('conta_renta_confirmar', { p_cuenta: cuenta, p_declaraciones: declaraciones, p_si: si })
/** REN14 · El enlace del cliente: crearlo (el mismo mientras vale), anularlo, lo que ha mandado y darlo por revisado (20261225T1400_c47bxi). */
export const crearEnlace = (declaracion: string, otro: boolean) => rpc<{ token: string; caduca_at: string }>('conta_renta_enlace_crear', { p_declaracion: declaracion, p_otro: otro })
export const anularEnlace = (declaracion: string) => rpc<number>('conta_renta_enlace_anular', { p_declaracion: declaracion })
export const leerEnlace = (declaracion: string) => rpc<EnlaceRenta>('conta_renta_enlace_ver', { p_declaracion: declaracion })
export const leerEnlaces = (cuenta: string, ejercicio: number) => rpc<ResumenEnlace[] | null>('conta_renta_enlaces', { p_cuenta: cuenta, p_ejercicio: ejercicio }).then((x) => x ?? [])
export const revisarRespuesta = (declaracion: string, enviado: string, si: boolean) => rpc<void>('conta_renta_respuesta_revisar', { p_declaracion: declaracion, p_enviado: enviado, p_si: si })
export const papelVisto = (papel: string) => rpc<void>('conta_renta_papel_visto', { p_papel: papel })
export const quitar = (cuenta: string, declaraciones: string[]) => rpc<number>('conta_renta_quitar', { p_cuenta: cuenta, p_declaraciones: declaraciones })
export async function leerModalidad(declaracion: string): Promise<Modalidad> {
  const r = await filas<{ modalidad: Modalidad }>(tabla('conta_renta_declaracion').select('modalidad').eq('id', declaracion).limit(1), 'La renta')
  return r[0]?.modalidad ?? 'individual'
}
export const guardarFamilia = (declaracion: string, modalidad: Modalidad, personas: readonly PersonaRenta[]) =>
  rpc<void>('conta_renta_familia_guardar', { p_declaracion: declaracion, p_modalidad: modalidad, p_personas: paraGuardar(personas) })
export const ponerResponsable = (declaracion: string, quien: string | null) => rpc<void>('conta_renta_responsable', { p_declaracion: declaracion, p_quien: quien })

export interface Presentacion { dia: string; resultadoCents: number; justificante: string; /** REN20 · Por qué no tiene el visto bueno del cliente. */ sinVisto?: string }
export const mover = (declaracion: string, paso: string, p?: Presentacion) =>
  p?.sinVisto ? presentarSinVisto(declaracion, paso, p, p.sinVisto)
    : rpc<void>('conta_renta_mover', { p_declaracion: declaracion, p_paso: paso, p_dia: p?.dia ?? null, p_resultado_cents: p?.resultadoCents ?? null, p_justificante: p?.justificante || null })
/** REN20 · Con el motivo de no tener el visto bueno del cliente (20261225T2300_c47bxi_ren20). */
const presentarSinVisto = (declaracion: string, paso: string, p: Presentacion, motivo: string) =>
  rpc<void>('conta_renta_presentar', { p_declaracion: declaracion, p_paso: paso, p_dia: p.dia, p_resultado_cents: p.resultadoCents, p_justificante: p.justificante || null, p_sin_visto: motivo })

/** Por qué se dio por presentada sin el visto bueno, para poder volver a dejarla así: al sacarla de «Presentada» se borra. Las de antes de pedirlo no lo tienen apuntado. */
export const motivoSinVisto = async (declaracion: string) => {
  const r = await filas<{ presentada_sin_visto: string | null }>(tabla('conta_renta_declaracion').select('presentada_sin_visto').eq('id', declaracion).limit(1), 'La renta')
  return r[0]?.presentada_sin_visto ?? 'Ya estaba presentada'
}

/** «Deshacer» un cambio de paso: vuelve al de antes con los días que llevaba allí (al mover, la base pone el contador a cero). */
export async function devolver(r: RentaMesa, paso: string, sinVisto?: string): Promise<boolean> {
  const p = r.estado === 'presentada' && r.presentada_at && r.resultado_cents != null
    ? { dia: new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(r.presentada_at)), resultadoCents: r.resultado_cents, justificante: r.justificante ?? '', sinVisto }
    : undefined
  await mover(r.id, paso, p)
  if (!r.registro_id || !r.paso_desde) return false
  const { data, error } = await tabla('conta_crm_registro').update({ paso_desde: r.paso_desde } as never).eq('id', r.registro_id).select('id')
  return !error && !!data?.length
}

// src/modules/conta/laboral/nominas/nominasService.ts
//
// NOM2d · Lee y escribe las nóminas. El cálculo lo hace el servidor (función conta-nomina-calcular): desde aquí no se manda ningún importe calculado.
// null: esta persona no puede ver las nóminas de esta empresa (o la base aún no las tiene).

import { supabase } from '@/lib/supabase'
import type { DelRecibo, EmpresaDelMes, LineaImporte, Mes, VistaConfirmar, VistaMes } from './nominas'

function base() {
  if (!supabase) throw new Error('Sin conexión con la base.')
  return supabase
}
const rpc = async <T>(nombre: string, args: Record<string, unknown>): Promise<{ data: T; error: { code?: string; message: string } | null }> =>
  (await base().rpc(nombre as never, args as never)) as unknown as { data: T; error: { code?: string; message: string } | null }

export async function leerMes(empresa: string, m: Mes): Promise<VistaMes | null> {
  const { data, error } = await rpc<VistaMes>('nom_mes_ver', { p_company: empresa, p_anio: m.anio, p_mes: m.mes })
  if (error) {
    if (error.code === '42501' || error.code === 'PGRST202') return null
    throw new Error(`No se han podido leer las nóminas: ${error.message}`)
  }
  return data
}

/** Las empresas que tienen a alguien: las demás no pueden tener nóminas. */
export async function empresasConGente(): Promise<Set<string>> {
  const s = new Set<string>()
  for (let desde = 0; ; desde += 1000) {
    const { data, error } = await base().from('employees').select('company_id').not('company_id', 'is', null).order('id').range(desde, desde + 999)
    if (error) throw new Error(`No se ha podido leer quién trabaja en cada empresa: ${error.message}`)
    const filas = data as unknown as { company_id: string }[]
    for (const x of filas) s.add(x.company_id)
    if (filas.length < 1000) return s
  }
}

/**
 * ASP6b · La lectura de «Cómo va el mes» y «Resumen del mes»: nom_mes_ver de cada empresa, la misma de «Calcular todas», de cuatro en cuatro.
 * sinPermiso: las que esta persona no puede ver; se dicen, no se callan.
 */
export async function leerNominasDelMes(empresas: readonly { id: string; nombre: string }[], m: Mes): Promise<{ empresas: EmpresaDelMes[]; sinPermiso: number }> {
  const vistas: (VistaMes | null)[] = new Array(empresas.length).fill(null)
  let i = 0
  await Promise.all(Array.from({ length: Math.min(4, empresas.length) }, async () => {
    while (i < empresas.length) { const n = i++; vistas[n] = await leerMes(empresas[n].id, m) }
  }))
  return {
    empresas: empresas.flatMap((e, n) => (vistas[n] ? [{ id: e.id, nombre: e.nombre, vista: vistas[n]! }] : [])),
    sinPermiso: vistas.filter((v) => !v).length,
  }
}

/** Las líneas y la retención de cada recibo calculado. */
export async function leerDelRecibo(ids: readonly string[]): Promise<Map<string, DelRecibo>> {
  const m = new Map<string, DelRecibo>()
  if (!ids.length) return m
  for (let i = 0; i < ids.length; i += 60) {
    const trozo = ids.slice(i, i + 60)
    const [r, l] = await Promise.all([
      base().from('nom_recibo' as never).select('id, detalle, base_irpf, base_comunes, base_accidentes, condiciones:entrada->condiciones, contrato:entrada->contrato, ficha:entrada->ficha').in('id', trozo),
      base().from('nom_linea' as never).select('recibo_id, codigo, nombre, clase, importe').in('recibo_id', trozo).limit(1000),
    ])
    if (r.error || l.error) throw new Error(`No se han podido leer los recibos: ${(r.error ?? l.error)!.message}`)
    type Cond = { grupo_cotizacion?: string; categoria?: string; puesto?: string; cuenta_cotizacion?: string }
    for (const x of r.data as unknown as { id: string; detalle: { retencion?: { tipo: number }[] }; condiciones?: Cond[] | null; contrato?: { clave?: string } | null; base_irpf?: number; base_comunes?: number; base_accidentes?: number; ficha?: { nif?: string; discapacidad?: number | string | null } | null }[]) {
      const t = x.detalle?.retencion?.[0]?.tipo
      const c = x.condiciones?.at(-1)   // vienen por fecha: la última es la que regía
      m.set(x.id, { retencion: t === undefined ? null : t / 100, lineas: [], datos: { grupo: c?.grupo_cotizacion, categoria: c?.categoria, puesto: c?.puesto, cuenta: c?.cuenta_cotizacion, clave: x.contrato?.clave },
        bases: { irpf: Number(x.base_irpf ?? 0), comunes: Number(x.base_comunes ?? 0), accidentes: Number(x.base_accidentes ?? 0) }, nif: x.ficha?.nif ?? undefined, discapacidad: Number(x.ficha?.discapacidad ?? 0) || 0 })
    }
    for (const x of l.data as unknown as (LineaImporte & { recibo_id: string })[]) m.get(x.recibo_id)?.lineas.push({ ...x, importe: Number(x.importe) })
  }
  return m
}

/** ASP6c · Los doce meses de una empresa: nom_mes_ver de cada uno (la misma cifra que en el mes), de cuatro en cuatro. false: no puede verlas. */
export async function leerNominasDelAnio(empresa: string, anio: number): Promise<{ meses: VistaMes[]; del: Map<string, DelRecibo> } | false> {
  const meses: (VistaMes | null)[] = new Array(12).fill(null)
  let i = 0
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (i < 12) { const n = i++; meses[n] = await leerMes(empresa, { anio, mes: n + 1 }) }
  }))
  if (meses.some((v) => !v)) return false
  const todos = meses as VistaMes[]
  return { meses: todos, del: await leerDelRecibo(todos.flatMap((v) => v.filas.filter((f) => f.calculado === true).map((f) => f.recibo_id!))) }
}

/** ASP6c · Lo que se le descuenta de Seguridad Social en cada recibo, cuota a cuota. */
export async function leerCuotasDelTrabajador(ids: readonly string[]): Promise<{ recibo_id: string; contingencia: string; importe: number }[]> {
  const todas: { recibo_id: string; contingencia: string; importe: number }[] = []
  for (let i = 0; i < ids.length; i += 60) {
    const { data, error } = await base().from('nom_cuota' as never).select('recibo_id, contingencia, importe, orden').in('recibo_id', ids.slice(i, i + 60)).eq('paga', 'trabajador').order('orden').limit(1000)
    if (error) throw new Error(`No se han podido leer las cuotas: ${error.message}`)
    for (const x of data as unknown as { recibo_id: string; contingencia: string; importe: number }[]) todas.push({ ...x, importe: Number(x.importe) })
  }
  return todas
}

export interface Recibo {
  id: string
  employee_id: string
  calculado: boolean
  motivos: string[]
  avisos: string[]
  provisional: boolean
  dias: number
  devengado: number
  base_comunes: number
  base_accidentes: number
  base_irpf: number
  ss_trabajador: number
  irpf: number
  especie: number
  descuentos: number
  liquido: number
  ss_empresa: number
  pago_delegado: number
  coste: number
  detalle: { retencion?: { tipo: number; cuenta: string }[] } | null
  entrada: { ficha?: { nombre?: string; nif?: string; naf?: string }; contrato?: { numero?: string; clave?: string; fecha_alta?: string; antiguedad_reconocida?: string | null }; condiciones?: { grupo_cotizacion?: string; categoria?: string; puesto?: string; cuenta_cotizacion?: string; convenio_codigo?: string; jornada?: string; coef_parcial?: string }[] }
  lineas: (LineaImporte & { orden: number; explicacion: string })[]
  cuotas: { orden: number; contingencia: string; paga: 'trabajador' | 'empresa'; base: number; tipo_pct: number | null; importe: number; explicacion: string }[]
}

export async function leerRecibo(id: string): Promise<Recibo> {
  const [r, l, c] = await Promise.all([
    base().from('nom_recibo' as never).select('*').eq('id', id).maybeSingle(),
    base().from('nom_linea' as never).select('orden, codigo, nombre, clase, importe, explicacion').eq('recibo_id', id).order('orden'),
    base().from('nom_cuota' as never).select('orden, contingencia, paga, base, tipo_pct, importe, explicacion').eq('recibo_id', id).order('orden'),
  ])
  const mal = r.error ?? l.error ?? c.error
  if (mal) throw new Error(`No se ha podido leer el recibo: ${mal.message}`)
  if (!r.data) throw new Error('Ese recibo ya no está. Vuelve a las nóminas del mes.')
  return { ...(r.data as unknown as Recibo), lineas: l.data as unknown as Recibo['lineas'], cuotas: c.data as unknown as Recibo['cuotas'] }
}

/** Calcula (todo el mes o unas personas). El mensaje de error es el que da el servidor. */
export async function calcular(empresa: string, m: Mes, personas?: string[]): Promise<{ calculados: number; sin_calcular: number }> {
  const { data, error } = await base().functions.invoke('conta-nomina-calcular', { body: { empresa, anio: m.anio, mes: m.mes, ...(personas ? { personas } : {}) } })
  if (error) {
    const contexto = (error as { context?: Response }).context
    const dicho = contexto ? await contexto.json().then((j: { error?: string }) => j.error, () => undefined) : undefined
    throw new Error(dicho ?? 'No se han podido calcular las nóminas. No se ha dado nada por bueno: vuelve a intentarlo.')
  }
  return data as { calculados: number; sin_calcular: number }
}

export async function pasarEstado(empresa: string, m: Mes, a: string): Promise<{ ok: boolean; impide?: string[] }> {
  const { data, error } = await rpc<{ ok: boolean; impide?: string[] }>('nom_mes_estado', { p_company: empresa, p_anio: m.anio, p_mes: m.mes, p_a: a })
  if (error) throw new Error(error.code === '42501' ? 'No tienes permiso para eso.' : `No se ha podido cambiar: ${error.message}`)
  return data
}

export async function leerPorConfirmar(empresa: string, m: Mes): Promise<VistaConfirmar> {
  const { data, error } = await rpc<VistaConfirmar>('nom_confirmar_ver', { p_company: empresa, p_anio: m.anio, p_mes: m.mes })
  if (error) throw new Error(error.code === '42501' ? 'No tienes permiso para ver los sueldos de esta empresa.' : `No se han podido leer los datos: ${error.message}`)
  return data
}

export async function confirmar(empresa: string, m: Mes, personas: unknown[]): Promise<number> {
  const { data, error } = await rpc<{ ok: boolean; confirmadas?: number; faltan?: { mensaje: string }[] }>('nom_confirmar', { p_company: empresa, p_anio: m.anio, p_mes: m.mes, p_personas: personas })
  if (error) throw new Error(error.code === '42501' ? 'No tienes permiso para confirmarlo.' : `No se ha podido guardar: ${error.message}`)
  if (!data.ok) throw new Error((data.faltan ?? []).map((f) => f.mensaje).join(' ') || 'No se ha podido guardar.')
  return data.confirmadas ?? 0
}

export async function guardarActividad(empresa: string, cuenta: string, version: '2009' | '2025', codigo: string, desde?: string): Promise<void> {
  const { data, error } = await rpc<{ ok: boolean; faltan?: { mensaje: string }[] }>('lab_actividad_guardar', { p_company: empresa, p_cuenta: cuenta, p_version: version, p_codigo: codigo, ...(desde ? { p_desde: desde } : {}) })
  if (error) throw new Error(error.code === '42501' ? 'No tienes permiso para guardarlo.' : `No se ha podido guardar: ${error.message}`)
  if (!data.ok) throw new Error((data.faltan ?? []).map((f) => f.mensaje).join(' '))
}

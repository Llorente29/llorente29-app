// src/modules/conta/laboral/alta/altaService.ts
//
// ALT1b · Lo que la pantalla del alta lee y escribe. Guardar es SIEMPRE lab_alta_guardar (ALT1a): una transacción que no crea usuario,
// ni PIN, ni perfil, ni cursos, ni toca cuotas. Los nombres de funciones y tablas entre comillas se comprobaron contra pg_proc / pg_class.

import { supabase } from '@/lib/supabase'
import { guardarCentroOFallar } from '@/services/supabaseSync'
import type { Location } from '@/types'
import { normalizarNif } from './altaForm'

export interface Opcion { codigo: string; texto: string }
export interface Convenio { codigo: string; nombre: string; horasDia: number | null }
export interface Catalogos {
  ocupaciones: Opcion[]; grupos: Opcion[]; paises: Opcion[]; situaciones: Opcion[]; claves: Opcion[]; colectivos: Opcion[]; convenios: Convenio[]
}

function cliente() {
  if (!supabase) throw new Error('Sin conexión con la base.')
  return supabase
}

export async function leerCatalogos(accountId: string): Promise<Catalogos> {
  const sb = cliente()
  const [cat, conv] = await Promise.all([
    sb.from('lab_catalogo' as never).select('catalogo, codigo, calle, oficial, vigente').in('catalogo', ['ocupacion', 'grupo_cotizacion', 'pais', 'situacion_familiar_irpf', 'contrato', 'colectivo_trabajador']).order('codigo').limit(1000),
    sb.from('lab_convenio' as never).select('codigo, nombre, horas_dia').eq('account_id', accountId).order('nombre'),
  ])
  if (cat.error) throw new Error(`No se han podido leer los catálogos: ${cat.error.message}`)
  if (conv.error) throw new Error(`No se han podido leer los convenios: ${conv.error.message}`)
  const filas = (cat.data ?? []) as unknown as { catalogo: string; codigo: string; calle: string; oficial: string; vigente: boolean }[]
  const de = (c: string, f: (x: { codigo: string; calle: string; oficial: string }) => string = (x) => x.calle): Opcion[] =>
    filas.filter((x) => x.catalogo === c && (c !== 'contrato' || x.vigente)).map((x) => ({ codigo: x.codigo, texto: f(x) }))
  return {
    ocupaciones: de('ocupacion'), grupos: de('grupo_cotizacion'), paises: de('pais'), situaciones: de('situacion_familiar_irpf'),
    claves: de('contrato', (x) => x.oficial),
    colectivos: de('colectivo_trabajador', (x) => x.calle || x.oficial),
    convenios: ((conv.data ?? []) as unknown as { codigo: string; nombre: string; horas_dia: number | string | null }[]).map((c) => ({ codigo: c.codigo, nombre: c.nombre, horasDia: c.horas_dia === null ? null : Number(c.horas_dia) })),
  }
}

/** ¿Ya hay alguien con ese NIF en la empresa? (Solo para avisar al salir del campo: quien decide es la base al guardar.) */
export async function buscarPorNif(empresa: string, nif: string): Promise<{ id: string; nombre: string; activo: boolean } | null> {
  const n = normalizarNif(nif)
  if (!empresa || n.length < 8) return null
  const { data, error } = await cliente().from('employees' as never).select('id, name, active, dni').eq('company_id', empresa).eq('dni', n).limit(1)
  if (error) throw new Error(`No se ha podido comprobar el NIF: ${error.message}`)
  const e = (data as unknown as { id: string; name: string; active: boolean }[] | null)?.[0]
  return e ? { id: e.id, nombre: e.name, activo: Boolean(e.active) } : null
}

/** La dirección fiscal de la empresa, para el centro «Sede» que se crea si no tiene ninguno. */
export async function direccionDeEmpresa(empresa: string): Promise<string> {
  const { data, error } = await cliente().from('company').select('fiscal_street_type, fiscal_street, fiscal_number, fiscal_postal_code, fiscal_city').eq('id', empresa).maybeSingle()
  if (error || !data) return ''
  const calle = [data.fiscal_street_type, data.fiscal_street, data.fiscal_number].filter(Boolean).join(' ')
  return [calle, [data.fiscal_postal_code, data.fiscal_city].filter(Boolean).join(' ')].filter(Boolean).join(', ')
}

export async function crearCentro(accountId: string, empresa: string, nombre: string, direccion: string): Promise<string> {
  const l: Location = { id: `loc-${Date.now()}`, name: nombre.trim(), address: direccion.trim(), phone: '', active: true, hoursBalanceCloseDay: 25, hoursBalanceSyncWithGestoria: true, companyId: empresa }
  const guardado = await guardarCentroOFallar(accountId, l)
  return guardado.id
}

export interface ConceptoDeCategoria { categoria: string; categoriaNombre: string; concepto: string; nombre: string; importe: number | null }
/** Las categorías del convenio y lo que cobra cada una al mes, con la tabla que rige hoy. */
export async function leerTablaConvenio(accountId: string, convenio: string): Promise<ConceptoDeCategoria[]> {
  type Fila = { categoria: string; categoria_nombre: string | null; concepto_codigo: string; concepto_nombre: string | null; importe: number | string | null }
  // De mil en mil: un convenio de Cegid, y más con categorías emparejadas, pasa de las mil filas que devuelve una lectura.
  const todo: Fila[] = []
  for (let desde = 0; ; desde += 1000) {
    const { data, error } = await cliente().from('lab_convenio_vigente' as never).select('categoria, categoria_nombre, concepto_codigo, concepto_nombre, importe')
      .eq('account_id', accountId).eq('convenio_codigo', convenio).order('categoria').order('concepto_codigo').range(desde, desde + 999)
    if (error) throw new Error(`No se han podido leer las categorías del convenio: ${error.message}`)
    const tramo = (data ?? []) as unknown as Fila[]
    todo.push(...tramo)
    if (tramo.length < 1000) break
  }
  return todo.map((x) => ({ categoria: x.categoria, categoriaNombre: x.categoria_nombre ?? x.categoria, concepto: x.concepto_codigo, nombre: x.concepto_nombre ?? x.concepto_codigo, importe: x.importe === null ? null : Number(x.importe) }))
}

export interface Aviso { codigo: string; texto: string }
export type RespuestaAlta =
  | { ok: true; employee_id: string; contrato_id: string; numero: string; reingreso: boolean; avisos: Aviso[]; falta: Record<string, unknown> | null }
  | { ok: false; faltan: { campo: string; mensaje: string }[] }
  | { ok: false; repetido: true; employee_id: string; nombre: string; mensaje: string }
  | { ok: false; reingreso_posible: true; employee_id: string; nombre: string; fecha_baja: string | null; mensaje: string }

export async function guardarAlta(carga: Record<string, unknown>): Promise<RespuestaAlta> {
  const { data, error } = await cliente().rpc('lab_alta_guardar' as never, { p_datos: carga } as never)
  if (error) {
    const texto = (error.message || '').toUpperCase()
    if (texto.includes('EMPRESA_INACTIVA')) throw new Error('Esa empresa no está activa en Sumied.')
    if (texto.includes('NO_AUTORIZADO')) throw new Error('No tienes permiso para dar de alta en esa empresa.')
    if (texto.includes('CÓDIGO DE CEGID')) throw new Error(`No se ha dado de alta: ${error.message.replace('código de Cegid', 'código de trabajador')}`)
    if (texto.includes('CENTRO_AJENO')) throw new Error('Ese centro no es de esa empresa.')
    throw new Error(`No se ha dado de alta: ${error.message}`)
  }
  return data as unknown as RespuestaAlta
}

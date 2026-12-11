// src/modules/conta/facturacion/recibos/situacionDescarga.ts
//
// E9c · «Situación de cobros (PDF)» en «Recibos y cobros»: genera el PDF de la empresa elegida a fecha de hoy y lo
// DESCARGA. No se guarda en ningún sitio ni se envía a nadie. La pantalla lo carga solo al pulsar el botón (con jsPDF):
// la lista no paga lo que pesa el PDF.
//   · Lo devuelto, de conta_impagados (con lo de K14/K14f) leída al pulsar, a fecha de hoy: la misma función que lee la
//     pantalla para «Devuelto: te deben», pasada por el mismo motor (clasificar). Ninguna consulta paralela. Y de ella
//     también las cuotas devueltas de pagadores sin ficha (sin_ficha), que se dicen aparte: sin ficha no hay cliente.
//   · Lo cargado por GoCardless en cada mes, de conta_gc_cobro de la empresa (fecha del cargo), desde el mes anterior.
//   · El logo de la empresa: el de Ajustes (company.logo_path), el mismo de su factura, bajado con logoParaPdf.
// Nombres dentro de cadena (regla 40), comprobados contra el esquema de producción el 11/12: conta_gc_cobro (company_id,
// fecha, importe, estado, gc_id) y company (id, logo_path).

import { jsPDF } from 'jspdf'
import { rpc, tabla } from '@/modules/conta/services/bd'
import { leerTodas } from '@/modules/conta/lib/leerTodas'
import { logoParaPdf } from '@/modules/conta/services/ventasService'
import { clasificar } from '../../../../../supabase/functions/_shared/cobros/impagados.ts'
import type { LogoEmpresa } from '../../../../../supabase/functions/_shared/factura/logo.ts'
import { cuotasDelMotor, diaMadrid, type ImpagadosBd } from './modelo'
import { calcularSituacion, cargadoPorMes, euros, nombreFichero, type Situacion } from './situacion'
import { situacionCobrosPdf } from './situacionPdf'

/** Lo cargado por GoCardless en cada mes desde `desde` (AAAA-MM-DD), por la fecha del cargo (conta_gc_cobro). */
export async function leerCargadoPorMes(empresa: string, desde: string): Promise<Record<string, number>> {
  const filas = await leerTodas<{ fecha: string; importe: number | string; estado: string }>((a, b) => tabla('conta_gc_cobro').select('fecha, importe, estado')
    .eq('company_id', empresa).gte('fecha', desde).order('gc_id').range(a, b), 'lo cargado por GoCardless')
  return cargadoPorMes(filas)
}

/** El logo de la empresa (Ajustes › logo, el de su factura). Sin logo o si no se lee, null: el informe sale con su nombre. */
export async function leerLogoDeLaEmpresa(empresa: string): Promise<LogoEmpresa | null> {
  try {
    const { data, error } = await tabla('company').select('id, logo_path').eq('id', empresa).maybeSingle()
    if (error) return null
    const ruta = (data as { logo_path?: unknown } | null)?.logo_path
    return typeof ruta === 'string' && ruta ? await logoParaPdf(ruta) : null
  } catch { return null }
}

const mesAntes = (hoy: string) => {
  const [a, m] = hoy.slice(0, 7).split('-').map(Number)
  return m === 1 ? `${a - 1}-12-01` : `${a}-${String(m - 1).padStart(2, '0')}-01`
}

export interface Descargado { nombre: string; frase: string; situacion: Situacion }

/**
 * Hace el PDF de la empresa a fecha de hoy (conta_impagados al pulsar, y de la pantalla las horas de GoCardless y del banco) y lo descarga.
 * Devuelve la frase para la pantalla (regla 8): qué se ha descargado y con qué cifra.
 */
export async function descargarSituacion(empresa: string, lectura: { gocardlessLeidoAt: string | null; bancos: readonly { hasta: string | null }[] }): Promise<Descargado> {
  const imp = await rpc<ImpagadosBd & { sin_ficha?: { cuotas?: number; cent?: number } | null }>('conta_impagados', { p_company: empresa, p_hoy: null })
  if (!imp || !Array.isArray(imp.cuotas)) throw new Error('La base no ha devuelto lo devuelto de la empresa.')
  const hoy = imp.hoy
  const [cargado, logo] = await Promise.all([leerCargadoPorMes(empresa, mesAntes(hoy)), leerLogoDeLaEmpresa(empresa)])
  const { cuotas, sinCuota } = cuotasDelMotor({ ...imp, cobros_sin_cuota: imp.cobros_sin_cuota ?? [] })
  const sf = imp.sin_ficha
  const hastas = lectura.bancos.map((b) => b.hasta).filter((x): x is string => !!x).sort()
  const situacion = calcularSituacion({
    hoy, empresa: imp.empresa, cuotas: clasificar(cuotas, sinCuota, hoy), cargado,
    bancoHasta: hastas[0] ?? null, gocardlessLeido: lectura.gocardlessLeidoAt ? diaMadrid(lectura.gocardlessLeidoAt) : null,
    sinFicha: sf && Number(sf.cuotas ?? 0) > 0 ? { cuotas: Number(sf.cuotas), cent: Number(sf.cent ?? 0) } : null,
  })
  const bytes = situacionCobrosPdf(jsPDF, situacion, logo)
  const nombre = nombreFichero(imp.empresa, hoy)
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/pdf' }))
  const a = document.createElement('a')
  a.href = url
  a.download = nombre
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000)
  const t = situacion.teDeben
  return { nombre, situacion, frase: `Descargado «${nombre}»: te deben ${euros(t.cent)} de ${t.clientes} ${t.clientes === 1 ? 'cliente' : 'clientes'}. No se ha enviado a nadie.` }
}

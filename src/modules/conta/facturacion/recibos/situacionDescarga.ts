// src/modules/conta/facturacion/recibos/situacionDescarga.ts
//
// E9c · «Situación de cobros (PDF)» en «Recibos y cobros»: genera el PDF de la empresa elegida a fecha de hoy y lo
// DESCARGA. No se guarda en ningún sitio ni se envía a nadie. La pantalla lo carga solo al pulsar el botón (con jsPDF):
// la lista no paga lo que pesa el PDF.
//   · Lo devuelto, de conta_impagados (con lo de K14/K14f) leída al pulsar, a fecha de hoy: la misma función que lee la
//     pantalla para «Devuelto: te deben», pasada por el mismo motor (clasificar). Ninguna consulta paralela.
//   · Opción A (Julio, 11/12): las cuotas devueltas de pagadores sin ficha cuentan en «Te deben». Su detalle (pagador,
//     fecha, importe, motivo) sale de conta_recibos_cobros de cada mes desde noviembre (sin_ficha), lo mismo que pinta la
//     pantalla; y tiene que cuadrar con el resumen de conta_impagados (sin_ficha: cuotas y céntimos). Si no, no hay PDF.
//   · Lo cargado por GoCardless en cada mes, de conta_gc_cobro de la empresa (fecha del cargo), desde el mes anterior.
//   · El logo de la empresa: el de Ajustes (company.logo_path), el mismo de su factura, bajado con logoParaPdf.
// Nombres dentro de cadena (regla 40), comprobados contra el esquema de producción el 11/12: conta_gc_cobro (company_id,
// fecha, importe, estado, gc_id) y company (id, logo_path).

import { jsPDF } from 'jspdf'
import { rpc, tabla } from '@/modules/conta/services/bd'
import { leerTodas } from '@/modules/conta/lib/leerTodas'
import { logoParaPdf } from '@/modules/conta/services/ventasService'
import { clasificar } from '../../../../../supabase/functions/_shared/cobros/impagados.ts'
import { recargoDevuelto } from '../../../../../supabase/functions/_shared/cobros/recobro.ts'
import type { LogoEmpresa } from '../../../../../supabase/functions/_shared/factura/logo.ts'
import { cuotasDelMotor, diaMadrid, type ImpagadosBd } from './modelo'
import { calcularSituacion, cargadoPorMes, cuotasSinFicha, euros, nombreFichero, type CuotaSinFicha, type Situacion } from './situacion'
import type { SinFichaBd } from './modelo'
import { IMPAGADOS_DESDE } from '../../../../../supabase/functions/_shared/cobros/impagados.ts'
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

/** Los meses desde noviembre de 2026 hasta el de hoy (AAAA-MM). */
function mesesHastaHoy(hoy: string): string[] {
  const out: string[] = []
  let [a, m] = IMPAGADOS_DESDE.slice(0, 7).split('-').map(Number)
  const fin = hoy.slice(0, 7)
  for (let n = 0; n < 60; n++) {
    const mes = `${a}-${String(m).padStart(2, '0')}`
    if (mes > fin) break
    out.push(mes)
    m += 1; if (m === 13) { m = 1; a += 1 }
  }
  return out
}

/** Las cuotas de los pagadores sin ficha de cada mes (conta_recibos_cobros.sin_ficha), las mismas que pinta la pantalla. */
export async function leerSinFicha(empresa: string, hoy: string): Promise<CuotaSinFicha[]> {
  const lista = mesesHastaHoy(hoy)
  const meses = await Promise.all(lista.map((mes) => rpc<{ sin_ficha?: SinFichaBd[] | null }>('conta_recibos_cobros', { p_company: empresa, p_mes: mes })))
  return meses.flatMap((r, i) => (r?.sin_ficha ?? []).flatMap((p) => (p.cuotas ?? []).map((c) => ({
    id: c.id, pagadorId: p.gc_cliente_id, pagador: p.nombre ?? null, mes: lista[i], fecha: c.fecha, cent: Number(c.cent), estadoGc: c.estado_gc, motivo: c.motivo,
  }))))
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
  const [cargado, logo, sinFicha] = await Promise.all([leerCargadoPorMes(empresa, mesAntes(hoy)), leerLogoDeLaEmpresa(empresa), leerSinFicha(empresa, hoy)])
  // Lo de los pagadores sin ficha, contra el resumen de conta_impagados: una sola verdad o no hay PDF.
  const debidas = cuotasSinFicha(sinFicha, hoy)
  const resumen = { cuotas: Number(imp.sin_ficha?.cuotas ?? 0), cent: Number(imp.sin_ficha?.cent ?? 0) }
  const leido = { cuotas: debidas.length, cent: debidas.reduce((t, c) => t + c.cent, 0) }
  if (resumen.cuotas !== leido.cuotas || resumen.cent !== leido.cent) {
    throw new Error(`lo de los pagadores sin ficha no cuadra: el resumen dice ${resumen.cuotas} cuotas (${euros(resumen.cent)}) y los recibos ${leido.cuotas} (${euros(leido.cent)}). Pulsa «Actualizar» y vuelve a probar`)
  }
  const { cuotas, sinCuota } = cuotasDelMotor({ ...imp, cobros_sin_cuota: imp.cobros_sin_cuota ?? [] })
  const hastas = lectura.bancos.map((b) => b.hasta).filter((x): x is string => !!x).sort()
  const situacion = calcularSituacion({
    hoy, empresa: imp.empresa, cuotas: clasificar(cuotas, sinCuota, hoy, recargoDevuelto(imp.ajustes?.recargo_cent).totalCent), cargado,
    bancoHasta: hastas[0] ?? null, gocardlessLeido: lectura.gocardlessLeidoAt ? diaMadrid(lectura.gocardlessLeidoAt) : null,
    sinFicha,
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

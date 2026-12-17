// supabase/functions/_shared/erp10LibroApi.ts
//
// API1 (17/12) · Las facturas emitidas de un AUTÓNOMO (libro de ingresos) a ERP10 POR LA API, en vez del Excel (X39). Esta pieza
// es pura: convierte una factura ya leída para el libro (la misma que arma el Excel: erp10LibroIngresos.ts) en el cuerpo de
// POST /api/facturasestimaciones/add/emitida (erp10Estimacion.ts) y decide el reparto. La escritura y el registro de lo que
// sale (el mismo del Excel: conta_erp10_libro_apuntar) los hace conta-erp10-libro-api.
//
// Medido en la empresa de pruebas 99999 (17/12/2026, workflow erp10-prueba-estimacion.yml):
//   · el alta devuelve la factura con su Numero, y lo que se lee de vuelta es igual (base, cuota, retención, total, fecha);
//   · ERP10 NO pone el Numero (sin él guarda 0): lo manda Sumied, el siguiente de ese ejercicio y esa actividad;
//   · ERP10 NO frena un NumeroFactura repetido: antes de cada alta se busca por él (es la clave de «no sale dos veces»);
//   · NumeroFactura pasa de 20 letras → rechazo; TipoRetencion 1 es el que llevan sus facturas con retención (57 de 57);
//   · el PDF sube con uploademitida (Ejercicio, Empresa, Actividad, Numero, NombreArchivo, Archivo en base64).

import { cuerpoEmitida, porQueNoVa, type EmitidaEstimacion } from './erp10Estimacion.ts'
import type { ClienteErp10 } from './erp10Cliente.ts'
import type { LeidaLibro } from './erp10LibroIngresos.ts'

/** La factura del libro, como la quiere la API de estimación. La actividad y la empresa son las de la salida a ERP10. */
export function emitidaDeLeida(x: LeidaLibro, actividad: number): EmitidaEstimacion {
  return {
    fecha: x.fecha, actividad, numero: x.numero, cliente: { nombre: x.nombre, nif: x.nif }, grupo: x.grupo ?? '', concepto: x.descripcion,
    ivas: x.iva.map((i) => ({ pct: i.pct, base: i.base, cuota: i.cuota })), retencion: x.retencion ? { ...x.retencion } : null, total: x.total,
  }
}

/** El cuerpo del alta de una factura leída, con su Numero y la empresa; o por qué no puede ir. */
export function altaDeLeida(x: LeidaLibro, o: { actividad: number; empresa: number; numero: number }): { cuerpo: Record<string, unknown> } | { porque: string } {
  const e = emitidaDeLeida(x, o.actividad)
  const no = porQueNoVa(e)
  if (no) return { porque: no }
  if (!(o.numero > 0)) return { porque: 'Falta el número de ERP10 de la factura.' }
  return { cuerpo: cuerpoEmitida(e, { empresa: o.empresa, numero: o.numero }) }
}

/** Lo que pone la hoja de ERP10 en céntimos, para comparar lo escrito con lo leído de vuelta. */
const cent = (v: unknown) => Math.round(Number(v ?? 0) * 100)

/** ¿Lo que ERP10 guarda es lo que se mandó? Devuelve lo que no coincide (vacío si todo igual). */
export function diferencias(mandado: Record<string, unknown>, guardado: Record<string, unknown>): string[] {
  const d: string[] = []
  for (const k of ['Base1', 'Cuota1', 'BaseRetencion', 'CuotaRetencion', 'Total'] as const) if (cent(mandado[k]) !== cent(guardado[k])) d.push(k)
  if (Number(mandado.Fecha) !== Number(guardado.Fecha)) d.push('Fecha')
  if (String(mandado.GrupoIngresos ?? '').trim() !== String(guardado.GrupoIngresos ?? '').trim()) d.push('GrupoIngresos')
  return d
}

/** El Numero siguiente: el más alto de ERP10 (0 si no hay ninguna) más uno. */
export const siguienteNumero = (filas: readonly Record<string, unknown>[]): number => Math.max(0, ...filas.map((f) => Number(f.Numero) || 0)) + 1

/**
 * La primera vez de una empresa que NO es de pruebas, la primera factura sale sola (como en las recibidas y emitidas del plan
 * general, X10b): se comprueba en ERP10 y se pulsa otra vez. Devuelve cuántas salen ahora.
 */
export function cuantasSalen(o: { pendientes: number; yaSalioPorApi: boolean; esPruebas: boolean }): number {
  return !o.yaSalioPorApi && !o.esPruebas && o.pendientes > 1 ? 1 : o.pendientes
}

export type Resultado = { numero: string; estado: 'escrita' | 'ya_estaba' | 'no_pudo' | 'no_cuadra'; numeroErp10?: number; pdf?: 'subido' | 'fallo'; motivo?: string }

export const base64 = (b: Uint8Array) => {
  let s = ''
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000))
  return btoa(s)
}

/**
 * Manda UNA factura leída: 1 · busca su número de factura en ERP10 (si ya está, no escribe otra); 2 · el Numero siguiente;
 * 3 · el alta y la lectura de vuelta; 4 · su PDF. Lo usan la función y la prueba de la 99999 (scripts/conta/erp10/prueba-api1-99999.ts).
 * `escrita`: si ha entrado en ERP10 (también las que no cuadran), para que quien llama la apunte.
 */
export async function mandarUna(
  erp10: Pick<ClienteErp10, 'emitidasEstimacion' | 'altaEmitidaEstimacion' | 'subirPdfEmitidaEstimacion'>,
  x: LeidaLibro, o: { actividad: number; empresa: number; pdf: () => Promise<Uint8Array | null> },
): Promise<{ r: Resultado; entro: boolean }> {
  const ejercicio = Number(x.fecha.slice(0, 4))
  try {
    const ya = await erp10.emitidasEstimacion({ ejercicio, actividad: o.actividad, numeroFactura: x.numero, top: 1 })
    if (ya.length) return { r: { numero: x.numero, estado: 'ya_estaba', numeroErp10: Number(ya[0].Numero) || undefined }, entro: true }
    const siguiente = siguienteNumero(await erp10.emitidasEstimacion({ ejercicio, actividad: o.actividad, top: 1 }))
    const alta = altaDeLeida(x, { actividad: o.actividad, empresa: o.empresa, numero: siguiente })
    if ('porque' in alta) return { r: { numero: x.numero, estado: 'no_pudo', motivo: alta.porque }, entro: false }
    await erp10.altaEmitidaEstimacion(alta.cuerpo)
    const vuelta = await erp10.emitidasEstimacion({ ejercicio, actividad: o.actividad, numeroFactura: x.numero, top: 1 })
    const dif = vuelta.length ? diferencias(alta.cuerpo, vuelta[0]) : ['no se lee de vuelta']
    const r: Resultado = { numero: x.numero, estado: dif.length ? 'no_cuadra' : 'escrita', numeroErp10: siguiente, ...(dif.length ? { motivo: `ERP10 guarda distinto: ${dif.join(', ')}` } : {}) }
    const nota = (t: string) => { r.motivo = `${r.motivo ? r.motivo + ' · ' : ''}${t}` }
    if (x.pdf) {
      const bytes = await o.pdf().catch(() => null)
      if (!bytes) { r.pdf = 'fallo'; nota('No se ha podido leer su PDF en Sumied.') }
      else {
        const s = await erp10.subirPdfEmitidaEstimacion({ Ejercicio: ejercicio, Empresa: o.empresa, Actividad: o.actividad, Numero: siguiente, NombreArchivo: `${x.numero.replace(/[\\/:*?"<>|\s]+/g, '_')}.pdf`, Archivo: base64(bytes) })
        r.pdf = s.status === 200 ? 'subido' : 'fallo'
        if (s.status !== 200) nota(`ERP10 no ha admitido el PDF (${s.status}): ${s.motivo ?? ''}`.trim())
      }
    }
    return { r, entro: true }
  } catch (e) {
    return { r: { numero: x.numero, estado: 'no_pudo', motivo: e instanceof Error ? e.message : String(e) }, entro: false }
  }
}

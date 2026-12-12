// src/modules/conta/gestoria/f3/datos.ts
//
// F3 · PR 1 · Lo poco que lee y escribe el paso 1 que no estaba ya en «Facturar el mes». Nada nuevo en la base:
//   · la hora de la última lectura de GoCardless de la empresa (conta_cobro_gocardless.ultima_lectura_at, la que ya lee
//     gestoriaService), para «Leído hoy a las HH:MM»;
//   · «Deshacer» un suplido recibido del banco con su función de siempre (conta_banco_suplido_recibido_deshacer).
// Columnas y firmas comprobadas en producción el 12/12 (regla 40).
import { mensaje, rpc, tabla } from '@/modules/conta/services/bd'

export async function leerUltimaLectura(empresa: string): Promise<{ at: string | null }> {
  const r = await tabla('conta_cobro_gocardless').select('ultima_lectura_at').eq('company_id', empresa).order('ultima_lectura_at', { ascending: false, nullsFirst: false }).limit(1)
  if (r.error) throw new Error(mensaje('No se ha podido leer cuándo se leyó GoCardless', r.error))
  const x = ((r.data ?? []) as Record<string, unknown>[])[0]
  return { at: x?.ultima_lectura_at == null ? null : String(x.ultima_lectura_at) }
}

export async function deshacerSuplidoBanco(empresa: string, clave: string): Promise<string> {
  const r = await rpc<Record<string, unknown> | null>('conta_banco_suplido_recibido_deshacer', { p_company: empresa, p_clave: clave })
  return String(r?.frase ?? 'Deshecho: vuelve a «Falta decidir».')
}

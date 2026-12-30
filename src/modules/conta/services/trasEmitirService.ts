// src/modules/conta/services/trasEmitirService.ts
//
// EMI3 (Julio, 30/12: «No ha llegado a Diez», ¿es un fallo?) · Qué pasa con una factura recién emitida fuera de Sumied, dicho sin asustar:
//   · la empresa manda cada asiento a Diez: se manda, y se dice cómo ha ido (lo de siempre);
//   · Diez está apagado (todas menos una): no se llama ni se nombra. Si sus facturas salen solas a ERP10, se dice que pasa en unos minutos;
//     si algo falla, lo dicen la franja de ERP10 de su ficha y el aviso de lo que no entra (ESP4). Sin salida sola, nada.
//
// Nombres de la base entre comillas (regla 40), comprobados en el esquema el 30/12: conta_erp10_salida_empresa (encendida, desde,
// facturas_al_emitir, rectificativas_solas, libro_sola, account_id, company_id).

import { tabla } from '@/modules/conta/services/bd'
import { enviarADiez } from '@/modules/conta/services/conDiezService'
import { leerEnvioEmpresa } from '@/modules/conta/services/envioDiezService'
import { fraseTrasEmitir, type SalidaSolaEmpresa } from '@/modules/conta/erp10/salidaSola'

async function leerSalidaSola(accountId: string, companyId: string): Promise<SalidaSolaEmpresa | null> {
  const { data, error } = await tabla('conta_erp10_salida_empresa').select('encendida, desde, facturas_al_emitir, rectificativas_solas, libro_sola')
    .eq('account_id', accountId).eq('company_id', companyId).maybeSingle()
  const f = data as Record<string, unknown> | null
  if (error || !f) return null
  return { encendida: f.encendida === true, desde: f.desde == null ? null : String(f.desde), facturasAlEmitir: f.facturas_al_emitir === true,
    rectificativasSolas: f.rectificativas_solas === true, libroSola: f.libro_sola === true }
}

/** Lo que se dice al emitirla, o null si no hay nada que decir. Nunca lanza: la factura ya está emitida. En traspaso mensual, lo dice quien llama. */
export async function trasEmitir(p: { accountId: string; companyId: string; entryId: string; fecha: string; rectificativa: boolean }): Promise<{ ok: boolean; texto: string } | null> {
  try {
    const diez = await leerEnvioEmpresa(p.accountId, p.companyId)
    if (diez.mensual) return null
    if (diez.alMomento) { const d = await enviarADiez(p.entryId); return { ok: d.estado === 'en_diez', texto: d.texto } }
    const texto = fraseTrasEmitir(await leerSalidaSola(p.accountId, p.companyId), p)
    return texto ? { ok: true, texto } : null
  } catch { return null }
}

// src/modules/conta/services/parametrosEmpresaService.ts
//
// E5b · «Parámetros de empresa»: leer y guardar lo que ya existe, sin tablas nuevas.
//   · company_tax_profile: criterio de caja (vat_cash_basis) y SII (sii), que se cambian aquí; el plan y los dígitos,
//     que se enseñan (se cambian en el plan contable).
//   · company.vat_prorrata_pct: el % de prorrata que aplican las recibidas (se enseña; se cambia en «Tu empresa»).
//   · conta_eje_analitico: los niveles de la analítica (guardarEje, el de siempre).
// Con la cuenta delante (regla 9), como el resto de la contabilidad. Lo que deja pasar la base lo deciden sus políticas.

import { mensaje, tabla } from '@/modules/conta/services/bd'
import { guardarEje, leerEjes } from '@/modules/conta/services/esqueletoService'
import { leerProrrataEmpresa } from '@/modules/conta/services/prorrataService'
import { NIVELES, nivelesAGuardar, perfilAGuardar, type Borrador, type DatosParametros } from '@/modules/conta/lib/parametrosEmpresa'

export async function leerParametros(accountId: string, companyId: string): Promise<DatosParametros> {
  const [perfil, ejes, prorrata] = await Promise.all([
    tabla('company_tax_profile').select('vat_cash_basis, sii, chart_kind, account_digits')
      .eq('account_id', accountId).eq('company_id', companyId).maybeSingle(),
    leerEjes(accountId, companyId),
    leerProrrataEmpresa(accountId, companyId).catch(() => undefined),
  ])
  if (perfil.error) throw new Error(mensaje('No se han podido leer los parámetros de la empresa', perfil.error))
  const p = perfil.data as Record<string, unknown> | null
  return {
    conPerfil: !!p,
    criterioCaja: p?.vat_cash_basis === true,
    sii: p?.sii === true,
    planPymes: (p?.chart_kind ?? 'pymes') === 'pymes',
    digitos: typeof p?.account_digits === 'number' ? p.account_digits : 8,
    prorrata,
    niveles: ejes === null ? null : NIVELES.map((n) => {
      const f = ejes.find((x) => x.eje === n.eje)
      return { eje: n.eje, existe: !!f, activo: f?.activo ?? false, nombre: f?.nombre ?? n.deSerie, plural: f?.nombrePlural ?? (f ? '' : n.plural) }
    }),
  }
}

/**
 * Guarda lo cambiado: primero los niveles y después el perfil. Si algo falla, dice qué se ha guardado ya y qué no (la
 * ventana vuelve a leer, así que lo que se ve es lo que hay en la base).
 */
export async function guardarParametros(accountId: string, companyId: string, userId: string | null, d: DatosParametros, b: Borrador): Promise<void> {
  const hechos: string[] = []
  try {
    for (const n of nivelesAGuardar(d, b)) {
      await guardarEje(accountId, companyId, n.eje, { activo: n.activo, nombre: n.nombre, nombrePlural: n.nombrePlural })
      hechos.push(`el nivel ${NIVELES.find((x) => x.eje === n.eje)!.nivel}`)
    }
    const p = perfilAGuardar(d, b)
    if (p) {
      const { error } = await tabla('company_tax_profile')
        .upsert({ company_id: companyId, account_id: accountId, ...p, updated_by: userId }, { onConflict: 'company_id' })
      if (error) throw new Error(mensaje('No se ha guardado el criterio de caja ni el SII', error))
    }
  } catch (e) {
    const motivo = e instanceof Error ? e.message : String(e)
    throw new Error(hechos.length ? `${motivo} (sí se ha guardado ${hechos.join(' y ')}).` : motivo, { cause: e })
  }
}

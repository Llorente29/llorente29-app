// src/modules/conta/services/parametrosEmpresaService.ts
//
// E5b · «Parámetros de empresa»: leer y guardar. E5b2: los heredables se leen por su valor efectivo (conta_parametros_efectivos)
// y los valores del despacho se guardan con conta_parametros_despacho_poner.
//   · company_tax_profile: criterio de caja (vat_cash_basis), SII (sii) y prorrata (vat_prorata y su vat_prorata_pct, E5c:
//     el único dato de la prorrata, el que leen las recibidas y el 303), que se cambian aquí; el plan y los dígitos, que
//     se enseñan (se cambian en el plan contable).
//   · conta_eje_analitico: los niveles de la analítica (guardarEje, el de siempre).
// Con la cuenta delante (regla 9), como el resto de la contabilidad. Lo que deja pasar la base lo deciden sus políticas.

import { mensaje, tabla } from '@/modules/conta/services/bd'
import { guardarValoresDespacho, leerParametrosEfectivos } from '@/modules/conta/services/parametrosEfectivosService'
import { guardarEje, leerEjes } from '@/modules/conta/services/esqueletoService'
import { despachoAGuardar, NIVELES, nivelesAGuardar, perfilAGuardar, type Borrador, type BorradorDespacho, type DatosParametros, type ValoresDespacho } from '@/modules/conta/lib/parametrosEmpresa'

export async function leerParametros(accountId: string, companyId: string): Promise<DatosParametros> {
  const [perfil, ejes, ef] = await Promise.all([
    tabla('company_tax_profile').select('chart_kind, account_digits')
      .eq('account_id', accountId).eq('company_id', companyId).maybeSingle(),
    leerEjes(accountId, companyId),
    // E5b2: el criterio de caja, el SII y la prorrata, con su valor efectivo y de dónde sale (un solo sitio, en la base).
    leerParametrosEfectivos(companyId),
  ])
  if (perfil.error) throw new Error(mensaje('No se han podido leer los parámetros de la empresa', perfil.error))
  const p = perfil.data as Record<string, unknown> | null
  return {
    conPerfil: !!p,
    criterioCaja: ef.criterioCaja,
    sii: ef.sii,
    planPymes: (p?.chart_kind ?? 'pymes') === 'pymes',
    digitos: typeof p?.account_digits === 'number' ? p.account_digits : 8,
    prorrata: ef.prorrata,
    origen: ef.origen,
    despacho: ef.delDespacho,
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
      if (error) throw new Error(mensaje('No se ha guardado el criterio de caja, el SII ni la prorrata', error))
    }
  } catch (e) {
    const motivo = e instanceof Error ? e.message : String(e)
    throw new Error(hechos.length ? `${motivo} (sí se ha guardado ${hechos.join(' y ')}).` : motivo, { cause: e })
  }
}

/** E5b2 · Guarda los valores comunes del despacho; devuelve la frase de la base (cuántas empresas los heredan). */
export async function guardarDespacho(accountId: string, v: ValoresDespacho, b: BorradorDespacho): Promise<string> {
  const datos = despachoAGuardar(v, b)
  if (!datos) return 'No había nada que guardar.'
  const r = await guardarValoresDespacho(accountId, {
    ...(datos.vat_cash_basis != null ? { vat_cash_basis: datos.vat_cash_basis } : {}),
    ...(datos.sii != null ? { sii: datos.sii } : {}),
    ...(datos.vat_prorata != null ? { vat_prorata: datos.vat_prorata, vat_prorata_pct: datos.vat_prorata_pct ?? null } : {}),
  })
  return r.texto
}

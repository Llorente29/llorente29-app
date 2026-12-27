// src/modules/conta/inicio/AvisosDeLaEmpresa.tsx
//
// Lo que el Inicio de una empresa avisa arriba, antes de las cifras: el alta a medias, los pasos para traer de Diez (C06),
// «Esta empresa está en ERP10» (X13) y la factura de comisión de plataforma que falta (D07). Lo usan el Inicio de siempre
// (InicioPage) y el de la empresa en el menú nuevo (cinta360/InicioCinta). Cada uno sale solo si hace falta.

import { Link } from 'react-router-dom'
import { rutaAltaEmpresa, rutaLibros, rutaLiquidacionesVentas } from '@/config/navegacion'
import { fraseSemanaSinFactura, semanasSinFactura } from '@/modules/conta/compras/liquidaciones'
import { PasosDiez } from '@/modules/conta/diez/PasosDiez'
import { usePasosDiez } from '@/modules/conta/diez/usePasosDiez'
import type { useEmpresas } from '@/modules/conta/empresa/contexto'
import { verTarjetaDiez } from '@/modules/conta/lib/pasosDiez'
import { useLeer } from '@/modules/conta/libros/contexto'
import { tabla } from '@/modules/conta/services/bd'
import { leerConexionErp10 } from '@/modules/conta/services/erp10ApiService'
import { leerPlataforma } from '@/modules/conta/services/liquidacionesService'

type Empresa = NonNullable<ReturnType<typeof useEmpresas>['activa']>

export function AvisosDeLaEmpresa({ accountId, empresa, hoy, quien }: { accountId: string; empresa: Empresa; hoy: string; quien: string | null }) {
  return (
    <>
      {!empresa.completa && (
        <div className="cx-aviso-alta" role="status" aria-label="Alta a medias">
          <span><b>Alta a medias</b> · {empresa.razonSocial ?? 'empresa sin nombre todavía'}</span>
          <Link to={rutaAltaEmpresa()} className="cx-boton">Seguir</Link>
        </div>
      )}
      <Diez accountId={accountId} companyId={empresa.id} quien={quien} />
      <TraerDeErp10 accountId={accountId} companyId={empresa.id} anio={hoy.slice(0, 4)} />
      <FacturasDePlataforma accountId={accountId} companyId={empresa.id} hoy={hoy} />
    </>
  )
}

// ── Traer de Diez (C06, respuesta 3) ─────────────────────────────────────────

/**
 * Los cuatro pasos antes de traer de Diez, mientras falte alguno, para quien
 * viene de Diez (lo dijo en el alta) o ya tiene su base registrada
 * (verTarjetaDiez, C06 respuesta 4). Hecho todo, no se enseña.
 */
function Diez({ accountId, companyId, quien }: { accountId: string; companyId: string; quien: string | null }) {
  const [e, recargar] = usePasosDiez(accountId, companyId)
  if (e === null || e === 'fallo') return null
  if (!verTarjetaDiez(e.listo, e.programa)) return null
  return <PasosDiez accountId={accountId} companyId={companyId} quien={quien} estado={e} recargar={recargar} />
}

// ── X13 · Una empresa que está en ERP10 y aún no tiene nada aquí ─────────────

/**
 * Con la sociedad conectada con ERP10 (claves, código y conectada) y nada contabilizado del ejercicio (ni un
 * asiento del año, traído o apuntado), una línea con el botón a «Traer de ERP10». Lo demás, nada.
 */
function TraerDeErp10({ accountId, companyId, anio }: { accountId: string; companyId: string; anio: string }) {
  const c = useLeer(async () => {
    const con = await leerConexionErp10(accountId, companyId).catch(() => null)
    if (!con || !con.conClaves || !con.codigo.trim() || con.estado !== 'connected') return false
    const { count, error } = await tabla('journal_entry').select('id', { count: 'exact', head: true })
      .eq('account_id', accountId).eq('company_id', companyId).gte('entry_date', `${anio}-01-01`).lte('entry_date', `${anio}-12-31`)
    if (error) return false
    return (count ?? 0) === 0
  }, `${companyId}:${anio}`)
  if (!c.datos) return null
  return (
    <div className="cx-aviso-alta" role="status" aria-label="Traer de ERP10">
      <span><b>Esta empresa está en ERP10.</b> Tráetela: un botón, y Sumied la lee entera.</span>
      <Link to={rutaLibros('diario', 'traer-erp10')} className="cx-boton">Traer de ERP10</Link>
    </div>
  )
}

// ── D07 · La factura de comisión de la semana que no ha llegado ─────────────

/**
 * D07 (Julio, 23/10, camino B): la factura de comisión de Uber llega cada
 * semana, con su PDF, y se enlaza con sus liquidaciones. Si una semana no
 * llega (7 días después de acabar), se avisa aquí, con su semana y lo que la
 * espera. Es un aviso que interrumpe: sin semanas pendientes, no sale.
 */
function FacturasDePlataforma({ accountId, companyId, hoy }: { accountId: string; companyId: string; hoy: string }) {
  const c = useLeer(() => leerPlataforma(accountId, companyId), `${accountId}|${companyId}|plataforma`)
  if (c.error) return <p className="cx-aviso" role="alert">No se ha podido mirar si faltan facturas de comisión de las plataformas: {c.error}</p>
  if (!c.datos) return null
  const semanas = semanasSinFactura(c.datos, hoy)
  if (!semanas.length) return null
  return (
    <div className="cx-aviso" role="status" aria-label="Facturas de comisión que faltan" data-prueba="falta-factura-plataforma">
      {semanas.slice(0, 3).map((x) => <p key={`${x.canal}|${x.hasta}`}>{fraseSemanaSinFactura(x)}</p>)}
      {semanas.length > 3 && <p>Y {semanas.length - 3} semanas más.</p>}
      <Link to={rutaLiquidacionesVentas()} data-prueba="inicio-a-liquidaciones">Ver las liquidaciones del mes</Link>
    </div>
  )
}

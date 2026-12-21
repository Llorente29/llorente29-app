// src/modules/conta/gestoria/cuotas/pagina.tsx
//
// CUO1 · «Lo que se cobrará en {mes}» con sus datos (datos.ts) y su cálculo (cuotasDelMes.ts). La empresa es la activa de Sumied
// (o la de ?empresa=) y el mes, el de ?mes=AAAA-MM o, si no, el del próximo cobro de GoCardless (PREV3; el de hoy si no hay ninguno).
// Solo la persona administradora cambia cuotas.
import { useSearchParams } from 'react-router-dom'
import { rutaClienteGestoria, rutaClientesCuotas, rutaCobroGestoria, rutaNuevoCliente } from '@/config/navegacion'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { useLeer } from '@/modules/conta/libros/contexto'
import { excelTabla } from '@/modules/conta/libros/exportar'
import { ErrorConReintento, TarjetaCargando } from '@/modules/conta/ui/piezas'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import { CABECERA_EXCEL, cuotasDelMes, filasExcel, mesDelProximoCobro, nombreExcel, type FilaCuota } from './cuotasDelMes'
import { CuotasDelMes } from './CuotasDelMes'
import PorAprobarExtra from '@/modules/conta/crm/clientes/ficha/PorAprobarExtra'
import { aprobarCuotas, igualarCuotas, leerAprobacion, leerAprobadores, leerCambiosDeCuota, leerCobrosGc, leerCuotas, leerEmpresasConGc, ponerAprobador, quitarAprobador } from './datos'

export function CuotasDelMesPage() {
  const { accountId, cargando, esAdmin } = useCuentaConta()
  const { empresas, activa } = useEmpresas()
  const [params, setParams] = useSearchParams()
  const empresa = empresas.find((e) => e.id === params.get('empresa')) ?? activa
  const d = useLeer(!cargando && accountId && empresa ? () => leerCuotas(accountId, empresa.id) : null, `${accountId}:${empresa?.id}:cuo1`)
  const delParam = /^\d{4}-(0[1-9]|1[0-2])$/.test(params.get('mes') ?? '') ? params.get('mes')! : null
  const hoy = hoyEnMadrid()
  const mes = delParam ?? (d.datos ? mesDelProximoCobro(d.datos.susc, hoy) ?? hoy.slice(0, 7) : null)
  const ap = useLeer(!cargando && accountId && empresa && mes ? () => leerAprobacion(empresa.id, mes) : null, `${accountId}:${empresa?.id}:${mes}:cuo2`)
  const gc = useLeer(!cargando && accountId && empresa && mes ? () => leerCobrosGc(accountId, empresa.id, mes) : null, `${accountId}:${empresa?.id}:${mes}:prev3`)
  const conGc = useLeer(!cargando && accountId ? () => leerEmpresasConGc(accountId) : null, `${accountId}:prev1-empresas-gc`)
  const personas = useLeer(!cargando && accountId && empresa ? () => leerAprobadores(empresa.id) : null, `${accountId}:${empresa?.id}:cuo2-personas`)
  if (d.error) return <ErrorConReintento mensaje={`No se han podido leer las cuotas: ${d.error}`} reintentar={d.recargar} />
  if (ap.error) return <ErrorConReintento mensaje={`No se ha podido leer la aprobación de las cuotas: ${ap.error}`} reintentar={ap.recargar} />
  if (gc.error) return <ErrorConReintento mensaje={`No se han podido leer los cargos de GoCardless: ${gc.error}`} reintentar={gc.recargar} />
  if (personas.error) return <ErrorConReintento mensaje={`No se ha podido leer quién aprueba cuotas: ${personas.error}`} reintentar={personas.recargar} />
  // PREV1 · Un botón por empresa de la cuenta que cobra por GoCardless (la activa se ve siempre), no a medida de ninguna.
  const delSelector = empresas.filter((e) => e.id === empresa?.id || (conGc.datos ?? []).includes(e.id))
  if (!d.datos || !ap.datos || !gc.datos || !personas.datos || !empresa || !mes) return <TarjetaCargando />
  const filas = cuotasDelMes(d.datos.pantalla, d.datos.susc, d.datos.gcClientes, empresa.id, mes, gc.datos.sueltos)
  const descargar = (visibles: readonly FilaCuota[]) => {
    const nombre = nombreExcel(empresa.nombre, mes)
    return excelTabla(nombre, 'Cuotas del mes', CABECERA_EXCEL, filasExcel(visibles)) ? `Bajado: ${nombre}, ${visibles.length} cuotas con sus totales.` : 'No había nada que bajar.'
  }
  const igualar = async (cuotas: readonly FilaCuota[]) => {
    const frase = await igualarCuotas(empresa.id, mes, cuotas.map((c) => ({ linea: c.lineaId!, baseCent: c.igualar.baseCent!, gcCent: c.gcCent!, propioAntes: c.propioAntes })))
    d.recargar(); ap.recargar()
    return frase
  }
  const aprobar = async (n: number, totalCent: number) => {
    const frase = await aprobarCuotas(empresa.id, mes, n, totalCent)
    ap.recargar()
    return frase
  }
  const cambiarAprobador = (f: (empresa: string, usuario: string) => Promise<string>) => async (usuario: string) => {
    const frase = await f(empresa.id, usuario)
    personas.recargar(); ap.recargar()
    return frase
  }
  return (
    <>
    <CuotasDelMes filas={filas} mes={mes} empresa={empresa.nombre} puedeCambiar={esAdmin} rutaFicha={(c) => rutaClienteGestoria(c, empresa.id)}
      rutaVolver={rutaClientesCuotas()} rutaRevisar={rutaCobroGestoria(empresa.id, mes)} rutaNuevoCliente={rutaNuevoCliente()}
      empresas={delSelector} empresaId={empresa.id} alCambiarEmpresa={(id) => { const q = new URLSearchParams(params); q.set('empresa', id); setParams(q) }} alDescargar={descargar} alIgualar={igualar}
      aprobacion={ap.datos} alAprobar={aprobar} aprobadores={personas.datos} alPonerAprobador={cambiarAprobador(ponerAprobador)} alQuitarAprobador={cambiarAprobador(quitarAprobador)}
      alVerHistorial={(linea) => leerCambiosDeCuota(accountId!, linea)}
      mesAnterior={{ mes: gc.datos.mesAnterior, ...gc.datos.anterior }}
      alCambiarMes={(m) => { const q = new URLSearchParams(params); q.set('mes', m); setParams(q) }} />
    {/* TE2 · Trabajos extra que esperan visto bueno (la bandeja de quien aprueba cuotas). */}
    {accountId && <PorAprobarExtra cuenta={accountId} empresa={empresa.id} />}
    </>
  )
}

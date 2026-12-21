// src/modules/conta/gestoria/cuotas/pagina.tsx
//
// CUO1 · «Lo que se cobrará en {mes}» con sus datos (datos.ts) y su cálculo (cuotasDelMes.ts). La empresa es la activa de Sumied
// (o la de ?empresa=) y el mes, el de hoy (o el de ?mes=AAAA-MM). Solo la persona administradora cambia cuotas.
import { useSearchParams } from 'react-router-dom'
import { rutaClienteGestoria, rutaClientesCuotas, rutaCobroGestoria, rutaNuevoCliente } from '@/config/navegacion'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { useLeer, useLeerConservando } from '@/modules/conta/libros/contexto'
import { excelTabla } from '@/modules/conta/libros/exportar'
import { ErrorConReintento, TarjetaCargando } from '@/modules/conta/ui/piezas'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import { CABECERA_EXCEL, cuotasDelMes, filasExcel, nombreExcel, type FilaCuota } from './cuotasDelMes'
import { CuotasDelMes } from './CuotasDelMes'
import PorAprobarExtra from '@/modules/conta/crm/clientes/ficha/PorAprobarExtra'
import { aprobarCuotas, dejarFueraDelMes, igualarCuotas, leerAprobacion, leerAprobadores, leerCambiosDeCuota, leerCuotas, leerEmpresasConGc, leerFueraDelMes, ponerAprobador, quitarAprobador, volverAIncluirEnElMes } from './datos'

export function CuotasDelMesPage() {
  const { accountId, cargando, esAdmin } = useCuentaConta()
  const { empresas, activa } = useEmpresas()
  const [params, setParams] = useSearchParams()
  const empresa = empresas.find((e) => e.id === params.get('empresa')) ?? activa
  const mes = /^\d{4}-(0[1-9]|1[0-2])$/.test(params.get('mes') ?? '') ? params.get('mes')! : hoyEnMadrid().slice(0, 7)
  const d = useLeer(!cargando && accountId && empresa ? () => leerCuotas(accountId, empresa.id) : null, `${accountId}:${empresa?.id}:cuo1`)
  const ap = useLeerConservando(!cargando && accountId && empresa ? () => leerAprobacion(empresa.id, mes) : null, `${accountId}:${empresa?.id}:${mes}:cuo2`, `${accountId}:${empresa?.id}:${mes}`)
  const conGc = useLeer(!cargando && accountId ? () => leerEmpresasConGc(accountId) : null, `${accountId}:prev1-empresas-gc`)
  const fu = useLeerConservando(!cargando && accountId && empresa ? () => leerFueraDelMes(accountId, empresa.id, mes) : null, `${accountId}:${empresa?.id}:${mes}:prev2-fuera`, `${accountId}:${empresa?.id}:${mes}`)
  const personas = useLeer(!cargando && accountId && empresa ? () => leerAprobadores(empresa.id) : null, `${accountId}:${empresa?.id}:cuo2-personas`)
  if (d.error) return <ErrorConReintento mensaje={`No se han podido leer las cuotas: ${d.error}`} reintentar={d.recargar} />
  if (ap.error) return <ErrorConReintento mensaje={`No se ha podido leer la aprobación de las cuotas: ${ap.error}`} reintentar={ap.recargar} />
  if (fu.error) return <ErrorConReintento mensaje={`No se ha podido leer quién está fuera este mes: ${fu.error}`} reintentar={fu.recargar} />
  if (personas.error) return <ErrorConReintento mensaje={`No se ha podido leer quién aprueba cuotas: ${personas.error}`} reintentar={personas.recargar} />
  // PREV1 · Un botón por empresa de la cuenta que cobra por GoCardless (la activa se ve siempre), no a medida de ninguna.
  const delSelector = empresas.filter((e) => e.id === empresa?.id || (conGc.datos ?? []).includes(e.id))
  if (!d.datos || !ap.datos || !personas.datos || !fu.datos || !empresa) return <TarjetaCargando />
  const filas = cuotasDelMes(d.datos.pantalla, d.datos.susc, d.datos.gcClientes, empresa.id, mes)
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
  // PREV2 · Dejar fuera / volver a incluir: lo que cambia se relee entero (aprobación incluida: el recibo pasa a «este mes no»).
  const dejarFuera = async (clientes: readonly { partyId: string; nombre: string }[], motivo: string) => {
    try { return await dejarFueraDelMes(empresa.id, mes, clientes, motivo) } finally { fu.recargar(); ap.recargar() }
  }
  const volverAIncluir = async (partyId: string) => {
    const frase = await volverAIncluirEnElMes(empresa.id, mes, partyId)
    fu.recargar(); ap.recargar()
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
      fuera={fu.datos} alDejarFuera={dejarFuera} alVolverAIncluir={volverAIncluir}
      aprobacion={ap.datos} alAprobar={aprobar} aprobadores={personas.datos} alPonerAprobador={cambiarAprobador(ponerAprobador)} alQuitarAprobador={cambiarAprobador(quitarAprobador)}
      alVerHistorial={(linea) => leerCambiosDeCuota(accountId!, linea)}
      alCambiarMes={(m) => { const q = new URLSearchParams(params); q.set('mes', m); setParams(q) }} />
    {/* TE2 · Trabajos extra que esperan visto bueno (la bandeja de quien aprueba cuotas). */}
    {accountId && <PorAprobarExtra cuenta={accountId} empresa={empresa.id} />}
    </>
  )
}

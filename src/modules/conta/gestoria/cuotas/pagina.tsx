// src/modules/conta/gestoria/cuotas/pagina.tsx
//
// CUO1 · «Lo que se cobrará en {mes}» con sus datos (datos.ts) y su cálculo (cuotasDelMes.ts). La empresa es la activa de Sumied
// (o la de ?empresa=) y el mes, el de ?mes=AAAA-MM o, si no, el del próximo cobro de GoCardless (PREV3; el de hoy si no hay ninguno).
// Solo la persona administradora cambia cuotas.
import { useSearchParams } from 'react-router-dom'
import { rutaClienteGestoria, rutaClientesCuotas, rutaCobroGestoria, rutaNuevoCliente } from '@/config/navegacion'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { useLeer, useLeerConservando } from '@/modules/conta/libros/contexto'
import { excelHojas } from '@/modules/conta/libros/exportar'
import { ErrorConReintento, TarjetaCargando } from '@/modules/conta/ui/piezas'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import { cuotasDelMes, mesDelProximoCobro, type FilaCuota } from './cuotasDelMes'
import { hojasExcelPrevisto, informePrevisto, nombreInforme } from './resumenPrevisto'
import { cobraSumied, comoVaElCobro, filasDeSumied } from './trasPausa'
import { pdfPrevisto } from './pdfPrevisto'
import { mesEnPalabras } from '../../../../../supabase/functions/_shared/cobro/recibo'
import { CuotasDelMes } from './CuotasDelMes'
import PorAprobarExtra from '@/modules/conta/crm/clientes/ficha/PorAprobarExtra'
import { aprobarCuotas, contestarPeticion, pedirAprobacion, dejarFueraDelMes, igualarCuotas, leerAprobacion, leerAprobadores, leerCambiosDeCuota, leerCuotas, leerCobrosGc, leerEmpresasConGc, leerFueraDelMes, leerNotasDelMes, ponerAprobador, quitarAprobador, volverAIncluirEnElMes } from './datos'

export function CuotasDelMesPage() {
  const { accountId, cargando, esAdmin } = useCuentaConta()
  const { empresas, activa } = useEmpresas()
  const [params, setParams] = useSearchParams()
  const empresa = empresas.find((e) => e.id === params.get('empresa')) ?? activa
  const d = useLeer(!cargando && accountId && empresa ? () => leerCuotas(accountId, empresa.id) : null, `${accountId}:${empresa?.id}:cuo1`)
  const delParam = /^\d{4}-(0[1-9]|1[0-2])$/.test(params.get('mes') ?? '') ? params.get('mes')! : null
  const hoy = hoyEnMadrid()
  const mes = delParam ?? (d.datos ? mesDelProximoCobro(d.datos.susc, hoy) ?? hoy.slice(0, 7) : null)
  const ap = useLeerConservando(!cargando && accountId && empresa && mes ? () => leerAprobacion(empresa.id, mes) : null, `${accountId}:${empresa?.id}:${mes}:cuo2`, `${accountId}:${empresa?.id}:${mes}`)
  const gc = useLeer(!cargando && accountId && empresa && mes ? () => leerCobrosGc(accountId, empresa.id, mes) : null, `${accountId}:${empresa?.id}:${mes}:prev3`)
  const notas = useLeer(!cargando && accountId && empresa && mes ? () => leerNotasDelMes(accountId, empresa.id, mes) : null, `${accountId}:${empresa?.id}:${mes}:prev5-notas`)
  const conGc = useLeer(!cargando && accountId ? () => leerEmpresasConGc(accountId) : null, `${accountId}:prev1-empresas-gc`)
  const fu = useLeerConservando(!cargando && accountId && empresa && mes ? () => leerFueraDelMes(accountId, empresa.id, mes) : null, `${accountId}:${empresa?.id}:${mes}:prev2-fuera`, `${accountId}:${empresa?.id}:${mes}`)
  const personas = useLeer(!cargando && accountId && empresa ? () => leerAprobadores(empresa.id) : null, `${accountId}:${empresa?.id}:cuo2-personas`)
  if (d.error) return <ErrorConReintento mensaje={`No se han podido leer las cuotas: ${d.error}`} reintentar={d.recargar} />
  if (ap.error) return <ErrorConReintento mensaje={`No se ha podido leer la aprobación de las cuotas: ${ap.error}`} reintentar={ap.recargar} />
  if (fu.error) return <ErrorConReintento mensaje={`No se ha podido leer quién está fuera este mes: ${fu.error}`} reintentar={fu.recargar} />
  if (gc.error) return <ErrorConReintento mensaje={`No se han podido leer los cargos de GoCardless: ${gc.error}`} reintentar={gc.recargar} />
  if (notas.error) return <ErrorConReintento mensaje={`No se han podido leer las notas del mes: ${notas.error}`} reintentar={notas.recargar} />
  if (personas.error) return <ErrorConReintento mensaje={`No se ha podido leer quién aprueba cuotas: ${personas.error}`} reintentar={personas.recargar} />
  // PREV1 · Un botón por empresa de la cuenta que cobra por GoCardless (la activa se ve siempre), no a medida de ninguna.
  const delSelector = empresas.filter((e) => e.id === empresa?.id || (conGc.datos ?? []).includes(e.id))
  if (!d.datos || !ap.datos || !gc.datos || !notas.datos || !personas.datos || !fu.datos || !empresa || !mes) return <TarjetaCargando />
  const comparadas = cuotasDelMes(d.datos.pantalla, d.datos.susc, d.datos.gcClientes, empresa.id, mes, gc.datos.sueltos)
  // PREV5 · Con las suscripciones pausadas y algo ya aprobado, cobra Sumied: la cifra es la que se aprueba, no la de las suscripciones.
  const para = ap.datos.para
  const filas = cobraSumied(para) ? filasDeSumied(comparadas, para, notas.datos, fu.datos) : comparadas
  const va = cobraSumied(para) ? comoVaElCobro(para, notas.datos, gc.datos.sueltos, comparadas) : null
  // PREV4 · El informe, siempre del mes entero (lo que se va a hacer), con las mismas cifras en el Excel y en el PDF.
  const descargar = (formato: 'excel' | 'pdf') => {
    const mesTexto = mesEnPalabras(mes)
    const inf = informePrevisto(filas, fu.datos!, { ...gc.datos!.anterior, mes: mesEnPalabras(gc.datos!.mesAnterior) }, mesTexto, va)
    const nombre = nombreInforme(empresa.nombre, mes, formato === 'excel' ? 'xlsx' : 'pdf')
    const total = inf.casillas.find((c) => c.clave === 'a_cobrar')!
    const hecho = formato === 'excel'
      ? excelHojas(nombre, hojasExcelPrevisto(inf, filas, fu.datos!, empresa.nombre, mesTexto))
      : pdfPrevisto(nombre, inf, empresa.nombre, mesTexto, `Hecho el ${new Date().toLocaleString('es-ES', { timeZone: 'Europe/Madrid' })}`)
    return hecho ? `Bajado: ${nombre}, ${inf.clientes.length} clientes; a cobrar y facturar ${(total.cent / 100).toLocaleString('es-ES', { minimumFractionDigits: 2 })} €.` : 'No había nada que bajar.'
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
  // PAP1 · Pedir la aprobación, devolverla o retirarla.
  const pedir = async (n: number, totalCent: number, nota: string) => { const frase = await pedirAprobacion(empresa.id, mes, n, totalCent, nota); ap.recargar(); return frase }
  const contestar = async (id: string, que: 'devolver' | 'retirar', motivo: string) => { const frase = await contestarPeticion(id, que, motivo); ap.recargar(); return frase }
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
    <CuotasDelMes filas={filas} va={va} mes={mes} empresa={empresa.nombre} puedeCambiar={esAdmin} rutaFicha={(c) => rutaClienteGestoria(c, empresa.id)}
      rutaVolver={rutaClientesCuotas()} rutaRevisar={rutaCobroGestoria(empresa.id, mes)} rutaNuevoCliente={rutaNuevoCliente()}
      empresas={delSelector} empresaId={empresa.id} alCambiarEmpresa={(id) => { const q = new URLSearchParams(params); q.set('empresa', id); setParams(q) }} alDescargar={descargar} alIgualar={igualar}
      fuera={fu.datos} alDejarFuera={dejarFuera} alVolverAIncluir={volverAIncluir}
      aprobacion={ap.datos} alAprobar={aprobar} alPedir={pedir} alContestar={contestar} aprobadores={personas.datos} alPonerAprobador={cambiarAprobador(ponerAprobador)} alQuitarAprobador={cambiarAprobador(quitarAprobador)}
      alVerHistorial={(linea) => leerCambiosDeCuota(accountId!, linea)}
      mesAnterior={{ mes: gc.datos.mesAnterior, ...gc.datos.anterior }}
      alCambiarMes={(m) => { const q = new URLSearchParams(params); q.set('mes', m); setParams(q) }} />
    {/* TE2 · Trabajos extra que esperan visto bueno (la bandeja de quien aprueba cuotas). */}
    {accountId && <PorAprobarExtra cuenta={accountId} empresa={empresa.id} />}
    </>
  )
}

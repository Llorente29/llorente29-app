// src/modules/conta/libros/LibrosPage.tsx
//
// C05 · Libros (maqueta N13cLibros), dentro del esqueleto del S01.
//
// S01 (paso 3): las áreas y sus acciones ya no las pinta esta pantalla. Son
// las pestañas de Contabilidad («Libros y listados», «Cierre y Registro»,
// «Importar») y su cinta, que sale del catálogo de órdenes del esqueleto
// (esqueleto/ordenes.ts, sacado de AREAS_LIBROS). Lo que esta pantalla sabe de
// cada acción —su número escrito, su punto ámbar si pide algo, su dato— lo
// pone en la cinta (useDatosEnCinta), como antes en su segunda fila: ninguna
// se esconde (regla 7), lo que la empresa no usa sale en gris.
//
// El ejercicio va en la cabecera (PeriodoEnBarra). «Libros» a secas lleva a la
// primera de «Libros y listados» (el Libro mayor): la portada por áreas sobra.
//
// M01 (encargo F01, tarea 4; Julio, 16/10): sin el recuadro de antes ni el
// título grande. Ctrl K es del marco y las acciones de Libros salen en su
// buscador, en «Opciones».
//
// S02 · PR 2: cada libro lleva el encabezado del patrón (EncabezadoLibro) con
// su nombre como título visible y «Ver: <libro>. Cambiar» para pasar a otro.

import { useMemo, useState, type ReactNode } from 'react'
import { Navigate, useParams, useSearchParams } from 'react-router-dom'
import { rutaLibros } from '@/config/navegacion'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { useEjercicioElegido } from '@/modules/conta/empresa/ejercicioElegido'
import { useIsMobile } from '@/shell/useIsMobile'
import { useAnalitica, useDatosEnCinta, type DatosCinta } from '@/modules/conta/marco/nuevo/contexto'
import { BotonPeriodo } from '@/modules/conta/marco/BotonPeriodo'
import { PeriodoEnBarra } from '@/modules/conta/ui/marco/PeriodoEnBarra'
import { miles } from '@/modules/conta/ui/tabla/tablaDensa'
import { ErrorConReintento, Hueso, Vacio } from '@/modules/conta/ui/piezas'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import { AREAS_LIBROS, NINGUNO, accionesDe, resolver, type EstadoAccion } from '@/modules/conta/libros/navegacion'
import { LibrosCtx, trimestreDe, useLeer, type ContextoLibros } from '@/modules/conta/libros/contexto'
import { leerEjerciciosLibros, localesYMarcas, resumenLibros, type ResumenLibros } from '@/modules/conta/services/librosService'
import LibroDiarioPage from '@/modules/conta/libro/LibroDiarioPage'
import { DiarioResumido } from '@/modules/conta/libros/DiarioResumido'
import { LibroMayor } from '@/modules/conta/libros/LibroMayor'
import { SumasSaldos, Acumulados } from '@/modules/conta/libros/SumasSaldos'
import { RegistroIva, FormatoAeat } from '@/modules/conta/libros/RegistroIva'
import { BienesInversion, Retenciones, Suplidos } from '@/modules/conta/libros/OtrosLibros'
import { Estados } from '@/modules/conta/libros/Estados'
import { CuentasAnuales, Mapeo, PendienteC05b } from '@/modules/conta/libros/Anuales'
import { CerrarMes, CierreEjercicio, Ejercicios } from '@/modules/conta/libros/Cierre'
import { PendientesDiez } from '@/modules/conta/libros/PendientesDiez'
import { SalidaErp10 } from '@/modules/conta/libros/SalidaErp10'
import { CuadreErp10 } from '@/modules/conta/libros/CuadreErp10'
import { TraerErp10 } from '@/modules/conta/libros/TraerErp10'

/**
 * S02 · PR 2 · Las acciones cuyo contenido pinta su propio encabezado del
 * patrón (EncabezadoLibro: el h1 visible, la frase, los botones y «Ver: …»).
 * Las demás (el libro diario y el cierre) siguen con la fila de serie del marco.
 */
const CON_ENCABEZADO: ReadonlySet<string> = new Set([
  'diario-resumido', 'pendientes-diez', 'libro-mayor', 'sumas-saldos', 'acumulados', 'expedidas', 'recibidas', 'intracomunitarias',
  'bienes-inversion', 'suplidos', 'retenciones', 'formato-aeat', 'balance', 'pyg', 'ecpn', 'balances-pdf', 'balances-excel',
  'cuentas-anuales', 'mapeo', 'memoria', 'legalizacion', 'deposito', 'salida-erp10', 'traer-erp10',
])

/** El contenido de cada acción. */
function contenido(accion: string): ReactNode {
  switch (accion) {
    case 'libro-diario': return <LibroDiarioPage />
    case 'diario-resumido': return <DiarioResumido />
    case 'pendientes-diez': return <PendientesDiez />
    case 'libro-mayor': return <LibroMayor />
    case 'sumas-saldos': return <SumasSaldos />
    case 'acumulados': return <Acumulados />
    case 'expedidas': return <RegistroIva libro="issued" />
    case 'recibidas': return <RegistroIva libro="received" />
    case 'intracomunitarias': return <RegistroIva libro="intracomunitarias" />
    case 'bienes-inversion': return <BienesInversion />
    case 'suplidos': return <Suplidos />
    case 'retenciones': return <Retenciones />
    case 'formato-aeat': return <FormatoAeat />
    case 'balance': return <Estados estado="balance" />
    case 'pyg': return <Estados estado="pyg" />
    case 'ecpn': return <Estados estado="ecpn" />
    case 'balances-pdf': return <Estados estado="balance" salida="pdf" />
    case 'balances-excel': return <Estados estado="balance" salida="excel" />
    case 'cuentas-anuales': return <CuentasAnuales />
    case 'mapeo': return <Mapeo />
    case 'memoria': return <PendienteC05b que="memoria" />
    case 'legalizacion': return <PendienteC05b que="legalizacion" />
    case 'deposito': return <PendienteC05b que="deposito" />
    case 'ejercicios': return <Ejercicios />
    case 'cerrar-mes': return <CerrarMes />
    case 'salida-erp10': return <SalidaErp10 />
    case 'cuadre-erp10': return <CuadreErp10 />
    case 'traer-erp10': return <TraerErp10 />
    case 'cierre-ejercicio': return <CierreEjercicio />
    default: return null
  }
}

/** El dato o estado de cada acción, con lo que se ha leído (gris «ninguno» si no hay). */
function estados(r: ResumenLibros | null, nombreTrimestre: string, ctx: Pick<ContextoLibros, 'ejercicio' | 'ejercicios'>, ejeLocal: string | null = 'local'): Record<string, EstadoAccion> {
  const e: Record<string, EstadoAccion> = {}
  const ej = ctx.ejercicio
  e['libro-diario'] = { texto: `ejercicio ${ej.code}`, tono: 'verde' }
  e['diario-resumido'] = { texto: 'por mes y cuenta', tono: 'gris' }
  e['pendientes-diez'] = r?.pdfPendientesDiez ? { texto: `${r.pdfPendientesDiez} sin su PDF`, tono: 'ambar' } : { texto: 'nada pendiente', tono: 'gris' }
  e['libro-mayor'] = { texto: 'por cuenta', tono: 'gris' }
  e['sumas-saldos'] = { texto: 'niveles y opciones', tono: 'gris' }
  e['acumulados'] = { texto: 'saldo de cada mes', tono: 'gris' }
  if (r) {
    e.expedidas = r.expedidas ? { texto: `${nombreTrimestre.split(' ')[0]} · ${miles(r.expedidas)}`, tono: 'verde' } : NINGUNO
    e.recibidas = r.recibidas ? { texto: `${nombreTrimestre.split(' ')[0]} · ${miles(r.recibidas)}${r.sinNif ? ` · ${r.sinNif} sin NIF` : ''}`, tono: r.sinNif ? 'ambar' : 'verde' } : NINGUNO
    e['bienes-inversion'] = r.bienes ? { texto: `${r.bienes} ${r.bienes === 1 ? 'bien' : 'bienes'}`, tono: 'verde' } : NINGUNO
    e.intracomunitarias = r.intracomunitarias ? { texto: String(r.intracomunitarias), tono: 'verde' } : { texto: 'ninguna', tono: 'gris' }
    e.suplidos = r.suplidos ? { texto: `${r.suplidos} ${r.suplidos === 1 ? 'cuenta' : 'cuentas'}`, tono: 'verde' } : NINGUNO
    e.retenciones = r.retenciones.length ? { texto: r.retenciones.join(' y '), tono: 'verde' } : { texto: 'ninguna', tono: 'gris' }
    e['formato-aeat'] = { texto: 'requerimientos', tono: r.sinNif ? 'ambar' : 'verde' }
  }
  e.balance = { texto: ej.origen === 'migrated' ? 'traído' : `a ${ej.fin.slice(8, 10)}/${ej.fin.slice(5, 7)}`, tono: 'gris' }
  // S01: «por local» solo con el eje encendido (Definiciones › Analítica).
  e.pyg = { texto: ejeLocal ? `oficial · por ${ejeLocal}` : 'oficial', tono: 'gris' }
  e.ecpn = { texto: 'ingresos y gastos · total', tono: 'gris' }
  e['balances-pdf'] = { texto: 'balance y PyG', tono: 'gris' }
  e['balances-excel'] = { texto: 'balance y PyG', tono: 'gris' }
  e['cuentas-anuales'] = ej.modelo ? { texto: `modelo ${ej.modelo.elegido}`, tono: 'verde' } : { texto: 'elegir modelo', tono: 'ambar' }
  e.mapeo = { texto: 'de serie (PGC)', tono: 'gris' }
  e.memoria = { texto: 'aún no se hace aquí', tono: 'gris' }
  e.legalizacion = { texto: 'aún no se hace aquí', tono: 'gris' }
  e.deposito = { texto: 'aún no se hace aquí', tono: 'gris' }
  e.ejercicios = { texto: `${ctx.ejercicios.length} ${ctx.ejercicios.length === 1 ? 'ejercicio' : 'ejercicios'}`, tono: 'gris' }
  e['cerrar-mes'] = { texto: 'mes a mes', tono: 'gris' }
  e['salida-erp10'] = { texto: 'lo que sale del mes', tono: 'gris' }
  e['cuadre-erp10'] = { texto: 'cada noche, con ERP10', tono: 'gris' }
  e['traer-erp10'] = { texto: 'cuentas, fichas y el año', tono: 'gris' }
  e['cierre-ejercicio'] = ej.origen === 'migrated' ? { texto: 'traído', tono: 'gris' }
    : ej.estado === 'closed' ? { texto: 'cerrado', tono: 'verde' } : ej.cierre?.estado === 'preparado' ? { texto: 'preparado', tono: 'ambar' } : { texto: 'abierto', tono: 'gris' }
  return e
}

export default function LibrosPage({ area: areaFija, accion: accionFija }: { area?: string; accion?: string }) {
  const { accountId, cargando, userName } = useCuentaConta()
  const { activa } = useEmpresas()
  const movil = useIsMobile()
  const params = useParams()
  const [query, setQuery] = useSearchParams()
  const [vuelta, setVuelta] = useState(0)
  const { area, accion } = resolver(areaFija ?? params.area, accionFija ?? params.accion)
  // «Libros» a secas: la primera de «Libros y listados» (el Libro mayor).
  const enLaPortada = !params.area && !areaFija

  const base = useLeer(accountId && activa ? async () => {
    const [ejercicios, lm] = await Promise.all([leerEjerciciosLibros(accountId, activa.id), localesYMarcas(accountId, activa.id)])
    return { ejercicios, ...lm }
  } : null, `${accountId}:${activa?.id}:${vuelta}`)

  const hoy = hoyEnMadrid()
  const ejercicios = useMemo(() => base.datos?.ejercicios ?? [], [base.datos])
  const pedido = useEjercicioElegido(activa?.id ?? null)
  const ejercicio = ejercicios.find((e) => e.code === pedido) ?? ejercicios.find((e) => hoy >= e.inicio && hoy <= e.fin) ?? ejercicios[0] ?? null
  const anterior = ejercicio ? ejercicios.find((e) => e.id === ejercicio.anteriorId) ?? null : null
  const trimestre = ejercicio ? trimestreDe(hoy >= ejercicio.inicio && hoy <= ejercicio.fin ? hoy : ejercicio.fin) : null

  const resumen = useLeer(accountId && activa && trimestre ? () => resumenLibros(accountId, activa.id, trimestre.desde, trimestre.hasta) : null,
    `${accountId}:${activa?.id}:${trimestre?.desde}:${vuelta}`)

  const ctx: ContextoLibros | null = useMemo(() => (accountId && activa && ejercicio ? {
    accountId, companyId: activa.id, quien: userName ?? null, movil, ejercicios, ejercicio, anterior,
    locales: base.datos?.locales ?? [], marcas: base.datos?.marcas ?? [], vuelta, recargar: () => setVuelta((v) => v + 1),
  } : null), [accountId, activa, ejercicio, anterior, ejercicios, base.datos, movil, userName, vuelta])

  // Lo que esta pantalla sabe de cada acción, a la cinta (antes, su segunda fila).
  // Julio, 16/10: lo que enseña un número lo lleva escrito, nunca solo al pasar el ratón.
  const { local: ejeLocal } = useAnalitica()
  useDatosEnCinta(ctx && trimestre ? datosDeLaCinta(estados(resumen.datos, trimestre.nombre, ctx, ejeLocal?.nombre.toLowerCase() ?? null), resumen.datos, ctx.ejercicios.length) : null)

  if (enLaPortada) return <Navigate to={`${rutaLibros('mayor', 'libro-mayor')}${pedido ? `?ejercicio=${encodeURIComponent(pedido)}` : ''}`} replace />
  // En el ordenador, el Libro diario tiene su dirección, con su marco: una que no se reconoce acaba allí.
  if (!movil && accion.id === 'libro-diario' && !accionFija) return <Navigate to={rutaLibros('diario', 'libro-diario')} replace />
  if (!accountId && !cargando) return <Vacio titulo="No hay cuenta activa." explicacion="Elige una cuenta para ver sus libros." />
  if (base.error) return <ErrorConReintento mensaje={base.error} reintentar={base.recargar} />
  if (!base.datos) return <div className="cx-tarjeta" aria-busy="true" aria-label="Cargando los libros">{[0, 1, 2].map((i) => <Hueso key={i} alto={40} />)}</div>
  // El cuadre con ERP10 no es de un ejercicio: con estimación (autónomos) no hay ejercicio de plan contable y aun así debe abrir.
  if (accion.id === 'cuadre-erp10' && (!ejercicio || !ctx)) return <div className="cxl-pagina cxl-en-marco"><CuadreErp10 /></div>
  if (!ejercicio || !ctx) return <div className="cx-tarjeta"><Vacio titulo="Aún no hay ningún ejercicio." explicacion="Ábrelo en Ajustes › Ejercicio y los libros empiezan a llenarse." /></div>

  return (
    <LibrosCtx.Provider value={ctx}>
      <div className="cxl-pagina cxl-en-marco">
        {/* S02 · PR 2: cada libro pinta su encabezado (EncabezadoLibro) con su nombre como h1 visible.
            Los que aún no se han mudado (el libro diario y el cierre, de otros encargos) llevan el de antes. */}
        {!CON_ENCABEZADO.has(accion.id) && <h1 className="cx-oculto">Libros</h1>}
        {/* S02 · El periodo, con el mismo control y el mismo formato que en todas las páginas que lo leen. */}
        <PeriodoEnBarra>
          <BotonPeriodo tipo="ejercicio" valor={ejercicio.code} etiqueta="Ejercicio"
            opciones={ejercicios.map((e) => ({ valor: e.code, etiqueta: `Ejercicio ${e.code}${e.origen === 'migrated' ? ' · traído' : e.estado === 'closed' ? ' · cerrado' : ' · abierto'}` }))}
            alCambiar={(v) => { const p = new URLSearchParams(query); p.set('ejercicio', v); setQuery(p, { replace: true }) }} />
        </PeriodoEnBarra>

        {resumen.error && <div className="cx-error" role="alert">No se ha podido leer el estado de los libros: {resumen.error}</div>}
        <div key={`${area.id}:${accion.id}`}>{contenido(accion.id)}</div>
      </div>
    </LibrosCtx.Provider>
  )
}

/** Por id de orden de la cinta (libros.<acción>): su número escrito, su punto ámbar, su dato y si está en gris. */
function datosDeLaCinta(est: Record<string, EstadoAccion>, r: ResumenLibros | null, nEjercicios: number): DatosCinta {
  const numeros: Record<string, number | undefined> = r ? {
    'pendientes-diez': r.pdfPendientesDiez, expedidas: r.expedidas, recibidas: r.recibidas, 'bienes-inversion': r.bienes,
    intracomunitarias: r.intracomunitarias, suplidos: r.suplidos,
  } : {}
  numeros.ejercicios = nEjercicios
  const datos: DatosCinta = {}
  for (const a of AREAS_LIBROS) for (const x of accionesDe(a)) {
    const e = est[x.id] ?? NINGUNO
    const n = numeros[x.id]
    datos[`libros.${x.id}`] = { numero: n && n > 0 ? n : undefined, aviso: e.tono === 'ambar', dato: `${x.nombre}: ${e.texto}`, gris: e.texto === 'ninguno' || e.texto === 'ninguna' }
  }
  return datos
}

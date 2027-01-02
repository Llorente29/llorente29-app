// src/modules/conta/laboral/LaboralPage.tsx
//
// LS1 (28/10/2026) · Laboral dentro de Sumied. Cada página es la misma
// pantalla de Folvy › Personal, con el mismo nombre en la dirección
// (`laboral/control-horario`, como `personal/control-horario`): así los
// enlaces que las pantallas llevan dentro siguen funcionando. Todas van
// envueltas en el contexto de Sumied: «centro» en vez de «local» y nada de
// hostelería. Folvy no cambia: allí no hay contexto y todo es como siempre.
//
// Las pantallas grandes se cargan cuando se abren (lazy): Sumied no carga el
// cuadrante ni la formación hasta que alguien entra.

import { lazy, Suspense, type ComponentType, type LazyExoticComponent } from 'react'
import { Navigate, useParams } from 'react-router-dom'
import { CONTA, rutaConta } from '@/config/navegacion'
import { conProductoLaboral } from '@/modules/personal/laboral/productoLaboral'
import { useSumiedConEmpresa } from './EmpresaLaboral'
import SinEmpresa from './SinEmpresa'
import AvisoSinGente from './AvisoSinGente'
import { Boton, Tarjeta } from '@/modules/conta/diseno'
import '@/modules/personal/laboral/estilo'

type Pantalla = LazyExoticComponent<ComponentType>

/** Las pantallas de Personal que entran tal cual, por el nombre de su dirección. */
const PANTALLAS: Record<string, Pantalla> = {
  '': lazy(() => import('@/pages/StaffPage')),
  // LAB3a · La gente de todos los clientes del despacho (no depende de la empresa abierta).
  empresas: lazy(() => import('./DespachoPersonasPage')),
  // LAB9a · Los vencimientos de contratos de todas las empresas (no depende de la abierta).
  vencimientos: lazy(() => import('./vencimientos/VencimientosPage')),
  // A1 · Lo que va a la Seguridad Social y al SEPE, de todas las empresas (no depende de la abierta).
  envios: lazy(() => import('./envios/EnviosPage')),
  // ASP7 · Los convenios del despacho (valen para todas sus empresas).
  convenios: lazy(() => import('./convenios/ConveniosPagina')),
  'ahora-mismo': lazy(() => import('@/pages/AhoraMismoPage')),
  'para-revisar': lazy(() => import('./ParaRevisarPage')),
  'control-horario': lazy(() => import('@/pages/FichajesGlobalPage')),
  'registro-jornada': lazy(() => import('@/modules/personal/laboral/RegistroJornadaPage')),
  'bolsa-horas': lazy(() => import('@/pages/BolsaHorasPage')),
  'recordatorios-fichaje': lazy(() => import('@/pages/ClockoutReminderReportPage')),
  kiosko: lazy(() => import('@/pages/KioskoFichajePage')),
  calendario: lazy(() => import('@/pages/CalendarioPage')),
  'plantilla-turnos': lazy(() => import('@/pages/PlantillaTurnosPage')),
  disponibilidad: lazy(() => import('@/pages/DisponibilidadPage')),
  'turnos-abiertos': lazy(() => import('@/pages/TurnosAbiertosPage')),
  cambios: lazy(() => import('@/pages/CambiosPendientesPage')),
  plantilla: lazy(() => import('@/pages/PlantillaPage')),
  solicitudes: lazy(() => import('@/pages/SolicitudesPendientesPage')),
  formacion: lazy(() => import('@/pages/CoursesPage')),
  // NOM2d · Las nóminas de la empresa abierta, calculadas por Sumied (de prueba).
  nominas: lazy(() => import('./nominas/NominasPagina')),
  // ASP6b · En qué situación está cada nómina del mes, y sus cifras.
  'nominas-va': lazy(() => import('./nominas/ComoVaPagina')),
  'nominas-resumen': lazy(() => import('./nominas/ResumenPagina')),
  // ASP6c · El año: de una persona y los tres totales.
  'nominas-trabajador': lazy(() => import('./nominas/TrabajadorPagina')),
  'nominas-total': lazy(() => import('./nominas/TotalAnnoPagina')),
  'nominas-total-detalle': lazy(() => import('./nominas/TotalDetallePagina')),
  'nominas-total-medida': lazy(() => import('./nominas/TotalMedidaPagina')),
  'nominas-pdf': lazy(() => import('@/pages/NominasPage')),
  // ALT1b · Dar de alta a un trabajador (formulario entero; guarda con lab_alta_guardar).
  alta: lazy(() => import('./alta/AltaPage')),
  // ASP5 · La ficha de la empresa abierta y sus centros.
  empresa: lazy(() => import('./empresa/EmpresaPagina')),
  centros: lazy(() => import('./CentrosPage')),
  portal: lazy(() => import('./PortalEmpleadoPage')),
  // LAB1 · El importador del historial de Cegid (tanda 1: solo las cabeceras).
  'importar-historial': lazy(() => import('./importar/ImportarHistorialPage')),
}

function Cargando() {
  return <p className="s-apoyo" role="status" style={{ padding: 'var(--s-6)' }}>Cargando…</p>
}

export default function LaboralPage() {
  const { pagina = '' } = useParams<{ pagina?: string }>()
  const Pantalla = PANTALLAS[pagina]
  const { producto, cargando, error, recargar } = useSumiedConEmpresa()
  if (!Pantalla) return <Navigate to={rutaConta(CONTA.rutas.laboral)} replace />
  if (cargando) return <Cargando />
  // Sin saber cuál está abierta no se enseña nada: sin filtro saldría la gente de todas.
  if (error) {
    return (
      <div className="s-laboral">
        <Tarjeta titulo="No se han podido leer tus empresas" tono="falta" accion={<Boton onClick={recargar}>Volver a intentar</Boton>}>
          <p className="s-apoyo" role="alert">{error}</p>
        </Tarjeta>
      </div>
    )
  }
  return conProductoLaboral(producto, (
    <div className="s-laboral" data-laboral-pagina={pagina || 'equipo'}>
      {pagina !== 'empresas' && pagina !== 'vencimientos' && pagina !== 'envios' && pagina !== 'convenios' && <SinEmpresa />}
      <AvisoSinGente pagina={pagina} />
      {/* La clave: al cambiar de empresa la pantalla se vuelve a montar y no queda nada de la anterior. */}
      <Suspense key={producto.empresaId ?? ''} fallback={<Cargando />}>
        <Pantalla />
      </Suspense>
    </div>
  ))
}

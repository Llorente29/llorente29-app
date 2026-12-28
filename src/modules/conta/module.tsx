// src/modules/conta/module.tsx
//
// El módulo de contabilidad (C00, 02/10/2026). Trae su propio marco
// (`chrome: 'propio'`): desde el S02, el patrón único (marco/Marco.tsx), con
// las pantallas de siempre dentro.
// Sale en la barra de Folvy solo con el interruptor `conta`; sus rutas están
// montadas siempre y las protege la RLS. Solo administradores.
//
// No depende de Cocina para nada: se puede vender solo.

import type { ReactNode } from 'react'
import { Navigate } from 'react-router-dom'
import { Calculator } from 'lucide-react'
import type { ModuleDefinition } from '@/shell/types'
import { CONTA, rutaConta } from '@/config/navegacion'
import '@/modules/conta/estilosDePantallas'
import '@/modules/conta/estilo'
import { MarcoSegun } from '@/modules/conta/nucleo/MarcoSegun'
import { EnLaCinta } from '@/modules/conta/cinta360/EnLaCinta'
import { registrarRutasDelNucleo } from '@/modules/conta/nucleo/rutas'
import { EmpresasProveedor } from '@/modules/conta/empresa/EmpresasProveedor'
import EmitidaSegun, { EmitidasPorRevisar, LlevarAlAsiento, NuevaSegun } from '@/modules/conta/nucleo/emitida/EmitidaSegun'
import { EnPielNueva } from '@/modules/conta/piel/EnPielNueva'
import { ComoEnElNucleo } from '@/modules/conta/cinta360/NucleoEnCinta'
import NovedadesPage from '@/shell/version/NovedadesPage'
import { SoloGestoria } from '@/modules/conta/sectores/SoloConSector'
// A22 · «Banco sin justificante».
// Paso 2 de Sumied (20/12) · Hoy del despacho, con la cinta o el menú nuevo.
import { FichasMovil, SegunMovil } from '@/modules/conta/movil/SegunMovil'
// Paso 3 de Sumied (20/12) · La Bandeja única, solo con la cinta o el menú nuevo (sin ellos, lleva a Inicio › Documentos).
// Sumied (21/12) · De una empresa de contabilidad a la ficha del cliente, que es la del CRM.
import { CuandoSeSepaLaPiel, SegunCinta } from '@/modules/conta/cinta360/SegunCinta'
import { Portada } from '@/modules/conta/marco/Portada'
import { MARCA, CON_MARCA } from '@/modules/conta/cuenta/marca'
import { ApuntarParaVolver } from '@/modules/conta/crm/piel/ApuntarParaVolver'
import { PantallaDelAgente, SoloPlanGeneral } from '@/modules/conta/estimacion/SinEstimacion'
import SegunLosLibros from '@/modules/conta/estimacion/SegunLosLibros'
import { baseDeDatos } from '@/services/versionApp'
import { aparte } from '@/modules/conta/marco/aparte'

// TIEMPOS (26/12) · Las pantallas, cada una en su fichero (marco/aparte.tsx). Una nueva se añade igual, no con un import de los de arriba.
const AjustesPage = aparte(() => import('@/modules/conta/pages/AjustesPage'))
const PlanContablePage = aparte(() => import('@/modules/conta/pages/PlanContablePage'))
const AnaliticaPage = aparte(() => import('@/modules/conta/analitica/AnaliticaPage'))
const ParametrosEmpresa = aparte(() => import('@/modules/conta/nucleo/definiciones/ParametrosEmpresa'))
const AnalisisPage = aparte(() => import('@/modules/conta/analisis/AnalisisPage'))
const MayorPage = aparte(() => import('@/modules/conta/pages/MayorPage'))
const AlMayor = aparte(() => import('@/modules/conta/plan/AlMayor'))
const QueVaACadaSitioPage = aparte(() => import('@/modules/conta/pages/QueVaACadaSitioPage'))
const TablasGeneralesPage = aparte(() => import('@/modules/conta/pages/TablasGeneralesPage'))
const AltaPage = aparte(() => import('@/modules/conta/pages/AltaPage'))
const TercerosPage = aparte(() => import('@/modules/conta/terceros/TercerosPage'))
const FichaTerceroPage = aparte(() => import('@/modules/conta/terceros/FichaTerceroPage'))
const LibrosPage = aparte(() => import('@/modules/conta/libros/LibrosPage'))
const ListadoSegun = aparte(() => import('@/modules/conta/nucleo/listado/ListadoSegun'))
const DocumentosPage = aparte(() => import('@/modules/conta/documentos/DocumentosPage'))
const RevisarFacturaPage = aparte(() => import('@/modules/conta/documentos/RevisarFacturaPage'))
const LlevarACompras = aparte(() => import('@/modules/conta/documentos/LlevarACompras'))
const RecibidaAMano = aparte(() => import('@/modules/conta/documentos/RecibidaAMano'))
const RecibidaSegun = aparte(() => import('@/modules/conta/nucleo/recibida/RecibidaSegun'))
const BancosSegun = aparte(() => import('@/modules/conta/nucleo/bancos/BancosSegun'))
const ConciliarSegun = aparte(() => import('@/modules/conta/nucleo/conciliar/ConciliarSegun'))
const FacturasPage = aparte(() => import('@/modules/conta/ventas/FacturasPage'))
const ListaExpedidas = aparte(() => import('@/modules/conta/nucleo/emitida/ListaExpedidas'))
const FacturaVentaPage = aparte(() => import('@/modules/conta/ventas/FacturaVentaPage'))
const LlevarAVentas = aparte(() => import('@/modules/conta/ventas/LlevarAVentas'))
const LoteCatcherPage = aparte(() => import('@/modules/conta/documentos/LoteCatcherPage'))
const LiquidacionesPage = aparte(() => import('@/modules/conta/compras/LiquidacionesPage'))
const AsientoPage = aparte(() => import('@/modules/conta/libro/AsientoPage'))
const NuevoAsientoPage = aparte(() => import('@/modules/conta/libro/NuevoAsientoPage'))
const AsientoSegun = aparte(() => import('@/modules/conta/nucleo/asiento/AsientoSegun').then((m) => ({ default: m.AsientoSegun })))
const LibroDelDiarioSegun = aparte(() => import('@/modules/conta/nucleo/asiento/LibroDelDiarioSegun').then((m) => ({ default: m.LibroDelDiarioSegun })))
const ComprasPage = aparte(() => import('@/modules/conta/compras/ComprasPage'))
const LiquidacionPage = aparte(() => import('@/modules/conta/compras/LiquidacionPage'))
const ComoTeFacturaPage = aparte(() => import('@/modules/conta/compras/ComoTeFacturaPage'))
const VentasPage = aparte(() => import('@/modules/conta/ventas/VentasPage'))
const CierresPage = aparte(() => import('@/modules/conta/ventas/CierresPage'))
const CierrePage = aparte(() => import('@/modules/conta/ventas/CierrePage'))
const DiaTpvPage = aparte(() => import('@/modules/conta/ventas/DiaTpvPage'))
const LiquidacionesVentasPage = aparte(() => import('@/modules/conta/ventas/LiquidacionesVentasPage'))
const PagosPage = aparte(() => import('@/modules/conta/compras/PagosPage'))
const RemesaPagosPage = aparte(() => import('@/modules/conta/compras/RemesaPagosPage'))
const RemesasPagosPage = aparte(() => import('@/modules/conta/compras/RemesasPagosPage'))
const CobrosPage = aparte(() => import('@/modules/conta/ventas/CobrosPage'))
const RemesaCobrosPage = aparte(() => import('@/modules/conta/ventas/RemesaCobrosPage'))
const BandejaGcPage = aparte(() => import('@/modules/conta/gestoria/ind/pagina').then((m) => ({ default: m.BandejaGcPage })))
const ClientesG04Page = aparte(() => import('@/modules/conta/gestoria/g04/paginas').then((m) => ({ default: m.ClientesG04Page })))
const FichaClienteG04Page = aparte(() => import('@/modules/conta/gestoria/g04/paginas').then((m) => ({ default: m.FichaClienteG04Page })))
const TarifaG04Page = aparte(() => import('@/modules/conta/gestoria/g04/paginas').then((m) => ({ default: m.TarifaG04Page })))
const CobroG05Page = aparte(() => import('@/modules/conta/gestoria/g05/pagina').then((m) => ({ default: m.CobroG05Page })))
const CuotasDelMesPage = aparte(() => import('@/modules/conta/gestoria/cuotas/pagina').then((m) => ({ default: m.CuotasDelMesPage })))
const FacturasQ10Page = aparte(() => import('@/modules/conta/gestoria/q10/pagina').then((m) => ({ default: m.FacturasQ10Page })))
const ElMesDeUnVistazo = aparte(() => import('@/modules/conta/gestoria/x35/ElMesDeUnVistazo').then((m) => ({ default: m.ElMesDeUnVistazo })))
const UsuariosPage = aparte(() => import('@/modules/conta/administracion/UsuariosPage'))
const ControlAccesosPage = aparte(() => import('@/modules/conta/administracion/ControlAccesosPage'))
const PermisosModuloPage = aparte(() => import('@/modules/conta/administracion/PermisosModuloPage'))
const InformeAccesosPage = aparte(() => import('@/modules/conta/administracion/InformeAccesosPage'))
const ConfiguracionDespacho = aparte(() => import('@/modules/conta/administracion/ConfiguracionDespacho'))
const EmpresasDespacho = aparte(() => import('@/modules/conta/seleccion/EmpresasDespacho'))
const ConexionCegid = aparte(() => import('@/modules/conta/seleccion/ConexionCegid'))
const FacturarMesPage = aparte(() => import('@/modules/conta/gestoria/r21/pagina').then((m) => ({ default: m.FacturarMesPage })))
const RecibosCobrosPage = aparte(() => import('@/modules/conta/facturacion/recibos/RecibosCobrosPage'))
const ImportacionEmpresa = aparte(() => import('@/modules/conta/administracion/ImportacionEmpresa'))
const EliminarEmpresa = aparte(() => import('@/modules/conta/administracion/EliminarEmpresa'))
const SeriesAsientos = aparte(() => import('@/modules/conta/nucleo/definiciones/SeriesAsientos'))
const DatosClientesPage = aparte(() => import('@/modules/conta/gestoria/r23h/pagina').then((m) => ({ default: m.DatosClientesPage })))
const LiquidacionPlataformaPage = aparte(() => import('@/modules/conta/ventas/LiquidacionPlataformaPage'))
const LiquidacionFichaPage = aparte(() => import('@/modules/conta/ventas/LiquidacionFichaPage'))
const BancosPage = aparte(() => import('@/modules/conta/bancos/BancosPage'))
const BancoSinJustificantePage = aparte(() => import('@/modules/conta/bancos/sinJustificante/BancoSinJustificante'))
const ImpuestosPage = aparte(() => import('@/modules/conta/impuestos/ImpuestosPage'))
const IvaPeriodoPage = aparte(() => import('@/modules/conta/impuestos/IvaPeriodoPage'))
const TrimestrePage = aparte(() => import('@/modules/conta/impuestos/TrimestrePage'))
const AnualPage = aparte(() => import('@/modules/conta/impuestos/AnualPage'))
const Ue349Page = aparte(() => import('@/modules/conta/impuestos/Ue349Page'))
const AceptarAsesoriaPage = aparte(() => import('@/modules/conta/impuestos/AceptarAsesoriaPage'))
const ClienteTrimestre = aparte(() => import('@/modules/conta/impuestos/despacho/ClienteTrimestre').then((m) => ({ default: m.ClienteTrimestre })))
const InicioPage = aparte(() => import('@/modules/conta/inicio/InicioPage'))
const HoyDespacho = aparte(() => import('@/modules/conta/hoy/HoyDespacho'))
const HoyMovil = aparte(() => import('@/modules/conta/hoy/HoyMovil'))
const BandejaPage = aparte(() => import('@/modules/conta/bandeja/BandejaPage'))
const AbrirFichaCliente = aparte(() => import('@/modules/conta/fichaCliente/AbrirFichaCliente'))
const ColorPage = aparte(() => import('@/modules/conta/menu/ColorPage').then((m) => ({ default: m.ColorPage })))
const ResumenDelArea = aparte(() => import('@/modules/conta/inicio/modulos/ResumenDelArea'))
const InicioCinta = aparte(() => import('@/modules/conta/cinta360/InicioCinta').then((m) => ({ default: m.InicioCinta })))
const LaboralPage = aparte(() => import('@/modules/conta/laboral/LaboralPage'))
const LlegaPage = aparte(() => import('@/modules/conta/laboral/LlegaPage'))
const FichaPage = aparte(() => import('@/modules/conta/laboral/ficha/FichaPage'))
const PuertaPage = aparte(() => import('@/modules/conta/puerta/PuertaPage'))
const QueEsperasPage = aparte(() => import('@/modules/conta/puerta/QueEsperasPage'))
const FichaProveedorPage = aparte(() => import('@/modules/conta/proveedor/FichaProveedorPage'))
const ClienteSegun = aparte(() => import('@/modules/conta/nucleo/terceros/TerceroSegun').then((m) => ({ default: m.ClienteSegun })))
const ProveedorSegun = aparte(() => import('@/modules/conta/nucleo/terceros/TerceroSegun').then((m) => ({ default: m.ProveedorSegun })))
const PatronPage = aparte(() => import('@/modules/conta/muestra/PatronPage'))
const AbrirFichaDelCrm = aparte(() => import('@/modules/conta/renta/mesa/AbrirFichaDelCrm'))
const CrmPruebaPage = aparte(() => import('@/modules/conta/crm/CrmPruebaPage'))
const CrmInformesPage = aparte(() => import('@/modules/conta/crm/informes/InformesPage'))
const IndicadoresPage = aparte(() => import('@/modules/conta/crm/indicadores/IndicadoresPage'))
const CrmEmbudosPage = aparte(() => import('@/modules/conta/crm/embudos/EmbudosPage'))
const IrAlEmbudo = aparte(() => import('@/modules/conta/crm/embudos/IrAlEmbudo'))
const CrmCopiaBitrixPage = aparte(() => import('@/modules/conta/crm/copia/CopiaPage'))
const CrmRepartoPage = aparte(() => import('@/modules/conta/crm/reparto/RepartoPage'))
const CrmDocumentosPedidosPage = aparte(() => import('@/modules/conta/crm/documentosPedidos/DocumentosPedidosPage'))
const CrmPlantillasPage = aparte(() => import('@/modules/conta/crm/plantillas/PlantillasPage'))
const AgentesPage = aparte(() => import('@/modules/conta/crm/agentes/AgentesPage'))
const CrmTareasPage = aparte(() => import('@/modules/conta/crm/tareas/TareasPage'))
const CrmClientesPage = aparte(() => import('@/modules/conta/crm/clientes/ClientesPage'))
const CrmFichaClientePage = aparte(() => import('@/modules/conta/crm/clientes/ficha/FichaPage'))
const CrmBandejaDuplicadosPage = aparte(() => import('@/modules/conta/crm/clientes/relaciones/BandejaPage'))
const CrmCamposClientePage = aparte(() => import('@/modules/conta/crm/clientes/campos/CamposPage'))
const CrmImportarClientesPage = aparte(() => import('@/modules/conta/crm/clientes/campos/ImportarPage'))
const CrmEquipoPage = aparte(() => import('@/modules/conta/crm/equipo/EquipoPage'))
const CrmPersonaFichaPage = aparte(() => import('@/modules/conta/crm/equipo/PersonaFichaPage'))
const CrmMontarPage = aparte(() => import('@/modules/conta/crm/equipo/MontarPage'))
const CrmHoyPage = aparte(() => import('@/modules/conta/crm/hoy/HoyPage'))
const CrmChatPage = aparte(() => import('@/modules/conta/crm/chat/ChatPage'))
const RentaPage = aparte(() => import('@/modules/conta/renta/pantalla/RentaPage'))
const RentaMesaPage = aparte(() => import('@/modules/conta/renta/mesa/MesaPage'))
const RentaClientesPage = aparte(() => import('@/modules/conta/renta/clientes/ClientesPage'))
const RentaTarifasPage = aparte(() => import('@/modules/conta/renta/tarifas/TarifasPage'))
const RentaRecordatoriosPage = aparte(() => import('@/modules/conta/renta/recordatorios/RecordatoriosPage'))
const RentaInicioPage = aparte(() => import('@/modules/conta/renta/inicio/InicioPage'))
const CertificadosPage = aparte(() => import('@/modules/conta/certificados/CertificadosPage'))
const NotificacionesPage = aparte(() => import('@/modules/conta/notificaciones/NotificacionesPage'))
const SemaforoPage = aparte(() => import('@/modules/conta/despacho/SemaforoPage'))
const GruposPage = aparte(() => import('@/modules/conta/grupos/GruposPage'))
const InformeGrupoPage = aparte(() => import('@/modules/conta/grupos/InformeGrupoPage'))
const LibroEstimacionPage = aparte(() => import('@/modules/conta/estimacion/LibroEstimacionPage'))
const InmovilizadoPage = aparte(() => import('@/modules/conta/estimacion/InmovilizadoPage'))
const Ajustes130Page = aparte(() => import('@/modules/conta/estimacion/Ajustes130Page'))
const TrabajadoresPage = aparte(() => import('@/modules/conta/estimacion/TrabajadoresPage'))
const LibroBienesPage = aparte(() => import('@/modules/conta/estimacion/LibroBienesPage'))
const ListadoEstimacionPage = aparte(() => import('@/modules/conta/estimacion/ListadoEstimacionPage'))
const RegistroEstimacionPage = aparte(() => import('@/modules/conta/estimacion/RegistroEstimacionPage'))
const FacturasEstimacionPage = aparte(() => import('@/modules/conta/estimacion/FacturasEstimacionPage'))
const OtrosEstimacionPage = aparte(() => import('@/modules/conta/estimacion/OtrosEstimacionPage'))
const GruposEstimacionPage = aparte(() => import('@/modules/conta/estimacion/GruposEstimacionPage'))
const RevisarBancoPage = aparte(() => import('@/modules/conta/estimacion/RevisarBancoPage'))
const Modelo130Page = aparte(() => import('@/modules/conta/estimacion/Modelo130Page'))
const Modelo131Page = aparte(() => import('@/modules/conta/estimacion/Modelo131Page'))
const RentaEstimacionPage = aparte(() => import('@/modules/conta/estimacion/RentaEstimacionPage'))

// C06b (respuesta 6 de Julio, tarea 2): la barra «Pregunta o pide algo» solo
// contesta «Muy pronto», y lo que no funciona no se enseña: ninguna ruta la
// lleva. M01: lo que hacía va al buscador general (grupo «Preguntar»), y solo
// en las rutas que la llevarían (sinPregunta = false). El ejemplo de cada ruta
// se queda escrito para cuando la IA conteste de verdad.
// K02 · El marco lo elige MarcoSegun: el del núcleo con `conta_nucleo` encendido
// en la cuenta y en el ordenador; si no, el de hoy (marco/Marco.tsx), tal cual.
const enMarco = (pagina: ReactNode, _ejemplo: string, sinPregunta = true) => (
  <><ApuntarParaVolver /><EmpresasProveedor><MarcoSegun sinPregunta={sinPregunta}>{pagina}</MarcoSegun></EmpresasProveedor></>
)
// CRM11 (módulo 1 del mapa del CRM, aprobado por Julio el 12/12) · El CRM, a pantalla completa con su propio marco
// (MarcoCrm, con «Volver a Sumied»): fuera de las ventanas de Sumied, que se recuperan tal cual al volver.
// 26/12 · Con el menú nuevo, dentro de él y con su color (cinta360/EnLaCinta).
const enCrm = (pagina: ReactNode) => <EmpresasProveedor><EnLaCinta>{pagina}</EnLaCinta></EmpresasProveedor>
// Paso 2 de Sumied (20/12) · La piel de la cinta (maqueta «ERP 360 del despacho»), con el menú nuevo: el marco lo
// elige MarcoSegun para todas las pantallas de `enMarco`; el Inicio, además, cambia su contenido (SegunCinta).

export const contaModule: ModuleDefinition = {
  id: 'conta',
  name: CON_MARCA ? MARCA.nombre : 'Folvy Conta',
  icon: Calculator,
  topBarOrder: 10,
  requiredRole: 'admin',
  basePath: CONTA.modulo,
  chrome: 'propio',
  featureFlag: CONTA.interruptor,
  routes: [
    // Con Folvy, Ajustes; en el producto vendido solo (C06), su Inicio.
    { path: '', element: <Portada /> },
    // C06 · Inicio («Estilo nuevo · Inicio»): la portada del producto vendido solo.
    // Paso 2 de Sumied (20/12) · Con el menú nuevo, el Inicio con la piel de la
    // cinta (cinta360/); si no, el de siempre, tal cual.
    // Sumied (21/12) · Con la cinta, el Inicio es Hoy del despacho (lo hecho y lo que espera tu sí), no el resumen;
    // el resumen de la cinta, en Inicio › Resumen. Sin la cinta, ese botón no existe y la dirección lleva al Inicio.
    // Sumied (21/12) · En el móvil, con el menú nuevo: Hoy de móvil
    // (hoy/HoyMovil.tsx, movil/SegunMovil.tsx). Sin ella, el Inicio de siempre del móvil, tal cual.
    { path: CONTA.rutas.inicio, element: <SegunMovil movil={enMarco(<FichasMovil><HoyMovil /></FichasMovil>, '¿Cuánto llevo gastado en luz?')}>{enMarco(<SegunCinta hoy={<InicioPage />} cinta={<HoyDespacho />} />, '¿Cuánto llevo gastado en luz?')}</SegunMovil> },
    { path: CONTA.rutas.resumenCinta, element: enMarco(<SegunCinta hoy={<CuandoSeSepaLaPiel><Navigate to={rutaConta(CONTA.rutas.inicio)} replace /></CuandoSeSepaLaPiel>} cinta={<InicioCinta />} />, '¿Cuánto llevo gastado en luz?') },
    { path: CONTA.rutas.resumenArea, element: enMarco(<ResumenDelArea />, '') },
    // V02 · Inicio › Documentos: la puerta por la que entra todo (tablero 19).
    { path: CONTA.rutas.puerta, element: enMarco(<PuertaPage />, '¿Ha llegado la factura de la luz?') },
    // Paso 3 de Sumied (20/12) · La Bandeja única: lo que espera el sí de la persona, de todos los clientes.
    { path: CONTA.rutas.bandeja, element: enMarco(<BandejaPage />, '¿Qué me queda por aprobar?') },
    // V02d · Inicio › Documentos › Qué esperas cada mes (tablero 23).
    { path: CONTA.rutas.queEsperas, element: enMarco(<QueEsperasPage />, '¿Qué te tiene que llegar cada mes?') },
    // C06 · La ficha del proveedor dentro de contabilidad, sin las piezas de
    // Cocina (sin extensiones): la del producto vendido solo.
    { path: CONTA.rutas.fichaProveedor, element: enMarco(<ProveedorSegun hoy={<FichaProveedorPage />} />, '¿Cuánto le debo?') },
    { path: CONTA.rutas.fichaProveedorApartado, element: enMarco(<ProveedorSegun hoy={<FichaProveedorPage />} />, '¿Cuánto le debo?') },
    // Ajustes como índice lateral (C02 §5a): cada entrada en ajustes/:entrada;
    // Plan contable y Tablas generales tienen su propia página dentro del marco.
    { path: CONTA.rutas.empresa, element: enMarco(<AjustesPage />, 'Añade a Pablo como apoderado') },
    { path: CONTA.rutas.empresaApartado, element: enMarco(<AjustesPage />, 'Añade a Pablo como apoderado') },
    { path: CONTA.rutas.tablas, element: enMarco(<TablasGeneralesPage />, '¿Qué IVA lleva el pan?') },
    { path: CONTA.rutas.tabla, element: enMarco(<TablasGeneralesPage />, '¿Qué IVA lleva el pan?') },
    { path: CONTA.rutas.plan, element: enMarco(<SoloPlanGeneral que="Plan contable"><PlanContablePage /></SoloPlanGeneral>, '¿Dónde va el alquiler?') },
    { path: CONTA.rutas.analitica, element: enMarco(<AnaliticaPage />, '¿Puedo llamar «Proyecto» a la marca?') },
    // E5b · Definiciones › Parámetros: «Parámetros de empresa» de ERP10 (maqueta E5, estados 1 a 3).
    { path: CONTA.rutas.parametros, element: enMarco(<ParametrosEmpresa />, 'Parámetros de empresa', true) },
    // E6p · Listados › Analítica › Análisis (maqueta E6, estados 7 y a).
    { path: CONTA.rutas.analisis, element: enMarco(<AnalisisPage />, '¿Qué local gana dinero?', true) },
    { path: CONTA.rutas.planSitio, element: enMarco(<QueVaACadaSitioPage />, '¿Dónde va el alquiler?') },
    { path: CONTA.rutas.planCuenta, element: <AlMayor /> },
    // Una cuenta del plan (respuesta 5): su Mayor, o «Sumas y saldos» si tiene hijas.
    // Q06 · Dentro del núcleo, el mayor de la cuenta en la ventana de listado (F5); fuera, la ficha de hoy (ListadoSegun).
    { path: CONTA.rutas.mayor, element: enMarco(<ListadoSegun que="mayor" hoy={<MayorPage />} />, '¿Cuánto debo a mis proveedores?') },
    { path: CONTA.rutas.terceros, element: enMarco(<TercerosPage />, '¿Quién me debe dinero?') },
    // El de la ficha lo pone ella según el papel (ejemploDeFicha); éste es el de mientras carga.
    { path: CONTA.rutas.comoTeFactura, element: enMarco(<ComoTeFacturaPage />, '¿Cuándo me manda la factura?') },
    { path: CONTA.rutas.tercero, element: enMarco(<ClienteSegun hoy={<FichaTerceroPage />} />, '¿Cuánto me debe?') },
    { path: CONTA.rutas.terceroApartado, element: enMarco(<ClienteSegun hoy={<FichaTerceroPage />} />, '¿Cuánto me debe?') },
    // C04 · Libros › Libro diario (N11), un asiento (N12) y el asiento a mano.
    // C05 · Libros en tres niveles (N13c): el diario del C04 vive dentro, en su ruta de siempre.
    // C06b · respuesta 5, punto 3: sin la barra «Pregunta o pide algo» mientras
    // solo diga «Muy pronto» (tapaba filas de los libros). Como Bancos en el B01.
    { path: CONTA.rutas.libros, element: enMarco(<LibrosPage />, '¿Qué facturas no deducen IVA?', true) },
    { path: CONTA.rutas.libroDiario, element: enMarco(<SoloPlanGeneral que="Libro diario"><ComoEnElNucleo><LibrosPage area="diario" accion="libro-diario" /></ComoEnElNucleo></SoloPlanGeneral>, '¿Cuánto gané en el Local Norte este mes?', true) },
    { path: CONTA.rutas.diarioResumido, element: enMarco(<SoloPlanGeneral que="Diario resumido"><ListadoSegun que="diario" hoy={<LibrosPage area="diario" accion="diario-resumido" />} /></SoloPlanGeneral>, '¿Cuánto gasté en septiembre?', true) },
    { path: CONTA.rutas.pendientesDiez, element: enMarco(<LibrosPage area="diario" accion="pendientes-diez" />, '¿Cuánto gasté en septiembre?', true) },
    // N07 · «Traer de ERP10», con su ruta propia (libros/diario/<algo> es un asiento).
    { path: CONTA.rutas.traerErp10, element: enMarco(<LibrosPage area="diario" accion="traer-erp10" />, '¿Cuánto gasté en septiembre?', true) },
    { path: CONTA.rutas.librosArea, element: enMarco(<LibrosPage />, '¿Por qué clientes sale en negativo?', true) },
    // Q06 · Dentro del núcleo, el mayor, sumas y saldos y los libros de IVA en la ventana de listado; lo demás, como hoy.
    { path: CONTA.rutas.librosAccion, element: enMarco(<ListadoSegun hoy={<LibrosPage />} />, '¿Por qué clientes sale en negativo?', true) },
    // B01 · Bancos en tres niveles (N17): Movimientos, Reglas, Cuentas y extractos, Cierre del mes.
    // Respuesta 4: sin la barra «Pregunta o pide algo» mientras solo diga «Muy pronto».
    // E05 · Bancos a secas: dentro del núcleo, la pantalla nueva; fuera, la de hoy (BancosSegun). Sus pestañas (bancos/…), las de hoy.
    // AGE1 · Las pantallas del agente de conciliación, solo con plan general: con estimación dicen que no aplica.
    { path: CONTA.rutas.bancos, element: enMarco(<SoloPlanGeneral que="Bancos" banco><BancosSegun hoy={<BancosPage />} /></SoloPlanGeneral>, '¿Qué es la transferencia de 1.278,17?', true) },
    // X29 · Conciliar (Gestión de extractos bancarios): dentro del núcleo, la pantalla nueva; fuera, la de hoy.
    { path: CONTA.rutas.conciliar, element: enMarco(<SoloPlanGeneral que="Conciliar" banco><ConciliarSegun hoy={<BancosPage />} /></SoloPlanGeneral>, '¿Qué es la transferencia de 1.278,17?', true) },
    // A22 · «Banco sin justificante»: cada movimiento con su factura o su documento, y la tarea de Bitrix24.
    { path: CONTA.rutas.sinJustificante, element: enMarco(<BancoSinJustificantePage />, '¿Qué pagos no tienen factura?', true) },
    { path: CONTA.rutas.bancosPestana, element: enMarco(<PantallaDelAgente><BancosPage /></PantallaDelAgente>, '¿Qué es la transferencia de 1.278,17?', true) },
    // I01b · Impuestos (tableros 8, 9 y 10): el calendario, sus pestañas y el IVA de un periodo.
    // LS1 · Laboral (28/10): las pantallas de Folvy › Personal, dentro de Sumied.
    { path: CONTA.rutas.laboral, element: enMarco(<LaboralPage />, '¿Quién está trabajando ahora?', true) },
    { path: CONTA.rutas.laboralPagina, element: enMarco(<LaboralPage />, '¿Quién no fichó ayer la salida?', true) },
    { path: CONTA.rutas.laboralLlega, element: enMarco(<LlegaPage />, '¿Cuándo llegan las nóminas?') },
    { path: CONTA.rutas.laboralPersona, element: enMarco(<FichaPage />, '¿Cuánto cobra y qué contrato tiene?') },
    { path: CONTA.rutas.impuestos, element: enMarco(<ImpuestosPage />, '¿Cuánto IVA pago este trimestre?') },
    { path: CONTA.rutas.impuestosPestana, element: enMarco(<ImpuestosPage />, '¿Cuánto IVA pago este trimestre?') },
    { path: CONTA.rutas.impuestoIva, element: enMarco(<IvaPeriodoPage />, '¿Por qué pago más que el trimestre pasado?') },
    // I01c · El trimestre (maqueta_303_v2), también de una empresa por la ruta (vista de despacho).
    { path: CONTA.rutas.impuestoTrimestre, element: enMarco(<TrimestrePage />, '¿Cuánto me queda por compensar?') },
    { path: CONTA.rutas.impuestoTrimestreEmpresa, element: enMarco(<TrimestrePage />, '¿Cuánto me queda por compensar?') },
    { path: CONTA.rutas.impuestoAnual, element: enMarco(<AnualPage />, '¿Cuadra lo retenido en el año con los 111?') },
    // 349a1 · Operaciones con la UE (349) de un periodo, desde la tarjeta del 349 del trimestre y su fila del calendario.
    { path: CONTA.rutas.impuestoUe349, element: enMarco(<Ue349Page />, '¿Cuánto compré a la UE este trimestre?') },
    // P01 · El trimestre de un cliente, abierto desde «Impuestos de tus clientes».
    { path: CONTA.rutas.impuestosCliente, element: enMarco(<ClienteTrimestre />, '¿Qué le falta a este cliente?') },
    // I01b · Aceptar la invitación de una empresa (con sesión; sin ella, la misma página en AuthRouter).
    { path: CONTA.rutas.aceptarAsesoria, element: <AceptarAsesoriaPage /> },
    // Compras (encargo de compras, N18 y N19).
    { path: CONTA.rutas.compras, element: enMarco(<ComprasPage />, '¿Qué facturas me faltan?') },
    { path: CONTA.rutas.ventas, element: enMarco(<VentasPage />, '¿Cuánto vendí ayer?') },
    // D01 R5 · 10: sin la barra «Pregunta o pide algo» mientras solo diga «Muy pronto» (como Bancos).
    { path: CONTA.rutas.documentos, element: enMarco(<SegunLosLibros que="lista"><DocumentosPage /></SegunLosLibros>, '¿Qué facturas me faltan este mes?', true) },
    // K04 · Dentro del núcleo, la ficha nueva; fuera, la de hoy (RecibidaSegun).
    { path: CONTA.rutas.revisarFactura, element: enMarco(<SegunLosLibros que="factura"><RecibidaSegun hoy={<RevisarFacturaPage />} /></SegunLosLibros>, '¿A qué cuenta va esta factura?', true) },
    { path: CONTA.rutas.loteCatcher, element: enMarco(<LoteCatcherPage />, '¿Cuadra la quincena de Catcher?', true) },
    // S02 · PR 3: Compras y gastos › Liquidaciones, todas en una lista. PC01 · E2 (Julio, 26/10): se
    // llama «Repartidores» (la quincena de los riders); la dirección de antes lleva allí, con sus filtros.
    { path: CONTA.rutas.repartidores, element: enMarco(<LiquidacionesPage />, '¿Cuadra la quincena de los repartidores?', true) },
    { path: CONTA.rutas.liquidaciones, element: <LlevarAVentas a={CONTA.rutas.repartidores} /> },
    // PC01 · E2 · Compras y gastos › Pagos (tablero 15), sus remesas y la ficha de una (tablero 16).
    { path: CONTA.rutas.pagos, element: enMarco(<PagosPage />, '¿Qué tengo que pagar esta semana?', true) },
    { path: CONTA.rutas.remesasPagos, element: enMarco(<RemesasPagosPage />, '¿Qué remesas esperan su cargo?', true) },
    { path: CONTA.rutas.remesaPagos, element: enMarco(<RemesaPagosPage />, '¿Por qué esta remesa está parada?', true) },
    { path: CONTA.rutas.cobros, element: enMarco(<CobrosPage />, '¿Quién me debe y cuándo lo cobro?', true) },
    { path: CONTA.rutas.remesaCobros, element: enMarco(<RemesaCobrosPage />, '¿Qué pasa con esta remesa de recibos?', true) },
    // G04 · Clientes (la maqueta del 08/11), la ficha y Tarifa. G03 · Solo en una empresa del sector Gestoría, también entrando por la dirección.
    { path: CONTA.rutas.inicioGestoria, element: enMarco(<SoloGestoria><ElMesDeUnVistazo /></SoloGestoria>, '¿Cómo va el mes y dónde ataco primero?', true) },
    { path: CONTA.rutas.clientesCuotas, element: enMarco(<SoloGestoria><ClientesG04Page /></SoloGestoria>, '¿Quién me paga, cuánto, qué me deben y qué tengo que hacer?', true) },
    { path: `${CONTA.rutas.clienteGestoria}/:cliente`, element: enMarco(<SoloGestoria><FichaClienteG04Page /></SoloGestoria>, '¿Qué le cobro a este cliente y cómo va?', true) },
    { path: CONTA.rutas.tarifasGestoria, element: enMarco(<SoloGestoria><TarifaG04Page /></SoloGestoria>, '¿Cuánto cobro por cada servicio?', true) },
    { path: CONTA.rutas.cuotasDelMes, element: enMarco(<SoloGestoria><CuotasDelMesPage /></SoloGestoria>, '¿Qué cuota cobra GoCardless y cuál cobraría Sumied?', true) },
    { path: CONTA.rutas.cobroGestoria, element: enMarco(<SoloGestoria><CobroG05Page /></SoloGestoria>, '¿Qué se cobra este mes y por qué cambia?', true) },
    { path: CONTA.rutas.bandejaGc, element: enMarco(<SoloGestoria><BandejaGcPage /></SoloGestoria>, '¿Qué cobra GoCardless que Sumied no cobraría, o al revés?', true) },
    // Usuarios y entrada (05/12) · Administración › Usuarios («Mantenimiento de usuarios» de ERP10).
    { path: CONTA.rutas.adminUsuarios, element: enMarco(<UsuariosPage />, 'Mantenimiento de usuarios', true) },
    // Permisos (05/12) · Las tres de «Control de accesos» de la cinta de Administración.
    { path: CONTA.rutas.adminPermisos, element: enMarco(<ControlAccesosPage />, 'Permisos por usuario', true) },
    { path: CONTA.rutas.adminPermisosModulo, element: enMarco(<PermisosModuloPage />, 'Permisos por módulo', true) },
    { path: CONTA.rutas.adminInformeAccesos, element: enMarco(<InformeAccesosPage />, 'Informe de accesos', true) },
    // E6 (07/12) · Administración › Configuración, con el menú a la izquierda: Datos e imagen del despacho (y su dirección).
    { path: CONTA.rutas.adminConfiguracion, element: enMarco(<ConfiguracionDespacho />, 'Configuración', true) },
    // E7a (08/12) · Despacho › Empresas: la lista de las empresas del despacho con su ficha (maqueta E7, estado 3).
    { path: CONTA.rutas.despachoEmpresas, element: enMarco(<EmpresasDespacho />, 'Empresas', true) },
    { path: CONTA.rutas.despachoConexionCegid, element: enMarco(<ConexionCegid />, 'Conexión con Cegid', true) },
    // Sumied (21/12) · Abre la ficha del cliente (la del CRM, crm/clientes/:cliente) de una empresa; sin ella, la de la activa.
    // Fuera de las ventanas del núcleo, como el CRM: es un paso, no una pantalla que se quede abierta.
    { path: CONTA.rutas.fichaCliente, element: enCrm(<AbrirFichaCliente />) },
    { path: `${CONTA.rutas.fichaCliente}/:empresa`, element: enCrm(<AbrirFichaCliente />) },
    { path: CONTA.rutas.facturarMes, element: enMarco(<SoloGestoria><FacturarMesPage /></SoloGestoria>, '¿Qué falta para facturar el mes?', true) },
    // E9b · Facturación › «Recibos y cobros» (maqueta E9): los recibos del mes, lo devuelto y su recobro.
    { path: CONTA.rutas.recibosCobros, element: enMarco(<SoloGestoria><RecibosCobrosPage /></SoloGestoria>, '¿Quién me ha pagado este mes y quién me debe?', true) },
    // A01 · Administración › «Importación empresa», como en ERP10 (los .zip de su «Exportación empresa»).
    { path: CONTA.rutas.importarEmpresa, element: enMarco(<ImportacionEmpresa />, 'Importación empresa', true) },
    // A02 · Administración › «Eliminar empresa»: la que se trajo con «Importación empresa» y nadie ha tocado.
    { path: CONTA.rutas.eliminarEmpresa, element: enMarco(<EliminarEmpresa />, 'Eliminar empresa', true) },
    // E5a · Contabilidad › Definiciones › Series: «Series de asientos» de ERP10, en la piel de Sumied (maqueta E5, estado 4).
    { path: CONTA.rutas.seriesAsiento, element: enMarco(<SeriesAsientos />, 'Series de asientos', true) },
    // A19c (03/12) · «Cobros del mes» (A19) se quitó: Julio la rechazó. Quien entre por su dirección cae en el Inicio de Clientes y cuotas.
    { path: CONTA.rutas.elMesGestoria, element: <LlevarAVentas a={CONTA.rutas.inicioGestoria} /> },
    // R23h · «Datos de los clientes» (sin entrada propia en el menú: se llega desde Clientes).
    { path: CONTA.rutas.datosClientes, element: enMarco(<SoloGestoria><DatosClientesPage /></SoloGestoria>, '¿Están bien los datos de mis clientes para facturar?', true) },
    { path: CONTA.rutas.facturasCuotas, element: enMarco(<SoloGestoria><FacturasQ10Page /></SoloGestoria>, '¿Qué facturas lleva lo que ya cobró GoCardless?', true) },
    { path: CONTA.rutas.liquidacionNueva, element: enMarco(<LiquidacionPage />, '¿Cuánto me paga este mes?') },
    { path: CONTA.rutas.liquidacion, element: enMarco(<LiquidacionPage />, '¿Cuánto me paga este mes?') },
    { path: CONTA.rutas.nuevoAsiento, element: enMarco(<SoloPlanGeneral que="Introducción de asientos"><AsientoSegun nuevo hoy={<NuevoAsientoPage />} /></SoloPlanGeneral>, '¿A qué cuenta va el alquiler?', true) },
    // S01 · La factura recibida desde Contabilidad › Asientos (maqueta 3): el mismo componente que N23.
    // S02 · PR 2: las recibidas son de Compras y gastos; las direcciones de antes llevan allí.
    { path: CONTA.rutas.recibidasEnAsientos, element: <LlevarACompras /> },
    { path: CONTA.rutas.recibidaEnAsientos, element: <LlevarACompras /> },
    { path: CONTA.rutas.recibidaAMano, element: enMarco(<SegunLosLibros que="a-mano"><RecibidaSegun aMano hoy={<RecibidaAMano />} /></SegunLosLibros>, '¿A qué cuenta va esta factura?', true) },
    // S02 · PR 2: Facturación › Facturas emitidas, y una nueva (la hoja del asiento, tipo expedida).
    // V01 · Ventas › Facturas: la lista, una nueva y la ficha. Lo de antes (Facturación › Facturas emitidas) lleva aquí.
    // D2 · En una pestaña del núcleo y con el aspecto nuevo, la lista de expedidas de la piel (la v0); si no, la de hoy, tal cual.
    { path: CONTA.rutas.facturasVenta, element: enMarco(<EnPielNueva hoy={<FacturasPage />} nueva={<ListaExpedidas />} />, '¿Cuánto he facturado este mes?', true) },
    { path: CONTA.rutas.nuevaFacturaVenta, element: enMarco(<NuevaSegun hoy={<FacturaVentaPage />} />, '¿Qué IVA lleva esta factura?', true) },
    // K05 · Dentro del núcleo, la emitida de Facturación con su asiento sale en la ficha nueva («hecha sola»); la borrador y la
    // rectificativa, y fuera del núcleo todas, con la de hoy (EmitidaSegun).
    { path: CONTA.rutas.facturaVenta, element: enMarco(<EmitidaSegun de="factura" hoy={<FacturaVentaPage />} />, '¿Cómo corrijo una factura emitida?', true) },
    // K05 · La emitida contable escrita a mano (fuera del núcleo, la «Nueva factura emitida» de Asientos de hoy), la de un asiento
    // (fuera, su asiento) y Asientos › «Emitidas» (fuera, la lista).
    { path: CONTA.rutas.emitidaAMano, element: enMarco(<EmitidaSegun de="nueva" hoy={<NuevoAsientoPage tipo="expedida" />} />, '¿A qué cuenta de venta va?', true) },
    { path: CONTA.rutas.emitidaAsiento, element: enMarco(<EmitidaSegun de="asiento" hoy={<LlevarAlAsiento />} />, '¿A qué cuenta de venta va?', true) },
    { path: CONTA.rutas.emitidasPorRevisar, element: enMarco(<EmitidasPorRevisar />, '¿A qué cuenta de venta va?', true) },
    // V01 · Entrega 2 · Ventas › Cierres del día (con «Vendo en hostelería») y la ficha de un cierre.
    { path: CONTA.rutas.cierres, element: enMarco(<CierresPage />, '¿Cuánto vendí ayer?', true) },
    { path: CONTA.rutas.cierre, element: enMarco(<CierrePage />, '¿Por qué este cierre no cuadra?', true) },
    // R15 · La ficha de un día del TPV de fuera, con el diseño de la del cierre.
    { path: CONTA.rutas.diaTpv, element: enMarco(<DiaTpvPage />, '¿Qué lleva este día del TPV?', true) },
    // V01 · Entrega 3 · Ventas › Liquidaciones (con «Vendo en hostelería»): plataformas y socios de marca, y la ficha de una fila de plataforma.
    { path: CONTA.rutas.liquidacionesVentas, element: enMarco(<LiquidacionesVentasPage />, '¿Me han pagado lo que vendí?', true) },
    // NV1 · Ayuda › Novedades: lo que cambia en cada versión.
    { path: CONTA.rutas.novedades, element: enMarco(<NovedadesPage />, '¿Qué ha cambiado?', true) },
    { path: CONTA.rutas.liquidacionPlataforma, element: enMarco(<LiquidacionPlataformaPage />, '¿Por qué esta liquidación no cuadra?', true) },
    // S01j·2 · La ficha de una liquidación (maqueta 3): de dónde salió y qué paga.
    { path: CONTA.rutas.liquidacionFicha, element: enMarco(<LiquidacionFichaPage />, '¿Qué me paga esta liquidación?', true) },
    { path: CONTA.rutas.facturasEmitidas, element: <LlevarAVentas a={CONTA.rutas.facturasVenta} /> },
    { path: CONTA.rutas.nuevaEmitida, element: <LlevarAVentas a={CONTA.rutas.nuevaFacturaVenta} /> },
    // N10 · Libros › Diario por su área y su acción: con el núcleo, a su pantalla; sin él, lo de hoy (la ruta del asiento).
    { path: `${CONTA.rutas.libroDiario}/libro-diario`, element: enMarco(<LibroDelDiarioSegun a={CONTA.rutas.libroDiario} hoy={<AsientoSegun hoy={<AsientoPage />} />} />, '¿Por qué la comisión lleva IVA?', true) },
    { path: `${CONTA.rutas.libroDiario}/diario-resumido`, element: enMarco(<LibroDelDiarioSegun a={CONTA.rutas.diarioResumido} hoy={<AsientoSegun hoy={<AsientoPage />} />} />, '¿Por qué la comisión lleva IVA?', true) },
    // AUD1 (23/12) · «Diario detallado» (Listados y la cinta) caía en la ruta del asiento, con su nombre como si fuera un id.
    { path: `${CONTA.rutas.libroDiario}/diario-detallado`, element: enMarco(<SoloPlanGeneral que="Diario detallado"><ListadoSegun que="detallado" hoy={<LibrosPage area="diario" accion="diario-resumido" />} /></SoloPlanGeneral>, '¿Cuánto gasté en septiembre?', true) },
    { path: CONTA.rutas.asiento, element: enMarco(<SoloPlanGeneral que="Asiento"><AsientoSegun hoy={<AsientoPage />} /></SoloPlanGeneral>, '¿Por qué la comisión lleva IVA?', true) },
    // AUT1 · Autónomos en estimación: Ingresos / Gastos, Listados (libros) y Ficheros (grupos), como ERP10.
    { path: CONTA.rutas.estExpedidas, element: enMarco(<FacturasEstimacionPage tipo="ingresos" />, 'Facturas expedidas', true) },
    { path: CONTA.rutas.estRecibidas, element: enMarco(<FacturasEstimacionPage tipo="gastos" />, 'Facturas recibidas', true) },
    { path: CONTA.rutas.estOtrosIngresos, element: enMarco(<OtrosEstimacionPage tipo="ingreso" />, 'Otros ingresos', true) },
    { path: CONTA.rutas.estOtrosGastos, element: enMarco(<OtrosEstimacionPage tipo="gasto" />, 'Otros gastos', true) },
    // BAN1 · «Revisar el banco» del autónomo (Ingresos / Gastos › Banco).
    { path: CONTA.rutas.estBanco, element: enMarco(<RevisarBancoPage />, 'Revisar el banco', true) },
    { path: CONTA.rutas.estModelo130, element: enMarco(<Modelo130Page />, 'Modelo 130', true) },
    { path: CONTA.rutas.estModelo131, element: enMarco(<Modelo131Page />, 'Modelo 131', true) },
    { path: CONTA.rutas.estRenta, element: enMarco(<RentaEstimacionPage />, 'Rendimiento para la Renta', true) },
    { path: CONTA.rutas.estLibroIngresos, element: enMarco(<LibroEstimacionPage tipo="ingresos" />, 'Libro de ingresos', true) },
    { path: CONTA.rutas.estLibroGastos, element: enMarco(<LibroEstimacionPage tipo="gastos" />, 'Libro de gastos', true) },
    { path: CONTA.rutas.estInmovilizado, element: enMarco(<InmovilizadoPage />, 'Introducción de inmovilizado', true) },
    { path: CONTA.rutas.estAjustes130, element: enMarco(<Ajustes130Page />, 'Existencias y ajustes del 130', true) },
    { path: CONTA.rutas.estTrabajadores, element: enMarco(<TrabajadoresPage />, 'Trabajadores', true) },
    { path: CONTA.rutas.estLibroBienes, element: enMarco(<LibroBienesPage />, 'Libro de bienes de inversión', true) },
    { path: CONTA.rutas.estLibroIva, element: enMarco(<ListadoEstimacionPage tipo="iva" />, 'Libro de I.V.A.', true) },
    { path: CONTA.rutas.estCuentaResultados, element: enMarco(<ListadoEstimacionPage tipo="resultados" />, 'Cuenta de resultados', true) },
    { path: CONTA.rutas.estRegistroVentas, element: enMarco(<RegistroEstimacionPage tipo="ventas" />, 'Libro registro de ventas e ingresos', true) },
    { path: CONTA.rutas.estRegistroCompras, element: enMarco(<RegistroEstimacionPage tipo="compras" />, 'Libro registro de compras y gastos', true) },
    { path: CONTA.rutas.estSuplidos, element: enMarco(<ListadoEstimacionPage tipo="suplidos" />, 'Libro de suplidos', true) },
    { path: CONTA.rutas.estGruposIngresos, element: enMarco(<GruposEstimacionPage tipo="ingresos" />, 'Grupos de ingresos', true) },
    { path: CONTA.rutas.estGruposGastos, element: enMarco(<GruposEstimacionPage tipo="gastos" />, 'Grupos de gastos', true) },
    // S02 · La muestra del patrón único: las seis plantillas (datos inventados), solo fuera de
    // producción. Sustituye a las dos de antes (las piezas del M01 y el sistema de diseño del S01).
    ...(baseDeDatos().tipo === 'produccion' ? [] : [
      { path: CONTA.rutas.sistemaDiseno, element: enMarco(<PatronPage />, '') },
      { path: CONTA.rutas.muestraPiezas, element: <Navigate to={rutaConta(CONTA.rutas.sistemaDiseno)} replace /> },
    ]),
    // Sumied (26/12) · Ajustes › Color del programa: solo donde el color se nota (la cinta y el menú nuevo); si no, Ajustes.
    { path: CONTA.rutas.colorPrograma, element: enMarco(<SegunCinta hoy={<CuandoSeSepaLaPiel><Navigate to={rutaConta('ajustes/empresa')} replace /></CuandoSeSepaLaPiel>} cinta={<ColorPage />} />, '') },
    { path: CONTA.rutas.ajustesEntrada, element: enMarco(<AjustesPage />, '¿Dónde cambio el plazo de pago?') },
    // El alta va sin el menú del módulo, como la maqueta N1: es una conversación a pantalla completa.
    { path: CONTA.rutas.alta, element: <EmpresasProveedor><AltaPage /></EmpresasProveedor> },
    // CRM · paso 2 del motor: pantalla mínima para probarlo, sin menú (Julio, 10/12).
    { path: 'crm', element: enCrm(<AbrirFichaDelCrm><CrmPruebaPage /></AbrirFichaDelCrm>) },
    // CRM · informes v1 (encargo 3): pantalla mínima, sin menú, como la de prueba.
    { path: 'crm/hoy', element: enCrm(<CrmHoyPage />) },
    { path: 'crm/informes', element: enCrm(<CrmInformesPage />) },
    // IND0 · Dirección › Indicadores (fase 0 de los indicadores del despacho).
    { path: 'crm/indicadores', element: enCrm(<IndicadoresPage />) },
    // EMB1 · Los embudos juntos, uno por pestaña. Las dos direcciones de antes llevan a la suya, con lo que trajeran.
    { path: 'crm/embudos', element: enCrm(<CrmEmbudosPage />) },
    { path: 'crm/cobros', element: <IrAlEmbudo embudo="cobros" /> },
    { path: 'crm/constituciones', element: <IrAlEmbudo embudo="constituciones" /> },
    { path: 'crm/copia-bitrix', element: enCrm(<CrmCopiaBitrixPage />) },
    { path: 'crm/responsables-bitrix', element: enCrm(<CrmRepartoPage />) },
    { path: 'crm/plantillas', element: enCrm(<CrmPlantillasPage />) },
    // RECL1 · Lo pedido a los clientes y los recordatorios que lo reclaman.
    { path: 'crm/documentos', element: enCrm(<CrmDocumentosPedidosPage />) },
    // IAN4 · Agentes: preguntar lo que sea del despacho y pedir informes.
    { path: 'crm/agentes', element: enCrm(<AgentesPage />) },
    { path: 'crm/tareas', element: enCrm(<CrmTareasPage />) },
    { path: 'crm/clientes', element: enCrm(<CrmClientesPage />) },
    // CRM25 · La bandeja de duplicados y relaciones (módulo 3, PR 4).
    { path: 'crm/clientes/duplicados', element: enCrm(<CrmBandejaDuplicadosPage />) },
    // CRM26 · Campos de la ficha (por sector) e importar clientes (módulo 3, PR 5).
    { path: 'crm/clientes/campos', element: enCrm(<CrmCamposClientePage />) },
    { path: 'crm/clientes/importar', element: enCrm(<CrmImportarClientesPage />) },
    // CRM23 · La ficha 360 de un cliente (módulo 3, PR 3a).
    { path: 'crm/clientes/:cliente', element: enCrm(<CrmFichaClientePage />) },
    { path: 'crm/equipo', element: enCrm(<CrmEquipoPage />) },
    // CRMORG3 · La ficha de una persona del organigrama (se abre desde Equipo › Organigrama).
    { path: 'crm/equipo/persona/:id', element: enCrm(<CrmPersonaFichaPage />) },
    // CRMORG5 · Montar el organigrama en tres pasos (botón en Equipo › Organigrama y en Ctrl K).
    { path: 'crm/equipo/empezar', element: enCrm(<CrmMontarPage />) },
    { path: 'crm/chat', element: enCrm(<CrmChatPage />) },
    // Renta P1 · «Ejemplos inventados»: solo lectura, el motor calcula en el navegador. La ruta abre siempre (la protege la RLS); el interruptor `?renta=encendido` solo decide si sale en el menú.
    { path: 'renta/ejemplos', element: enMarco(<RentaPage />, '') },
    // REN3 · La mesa de rentas: la base dice quién entra (conta_renta_puedo).
    { path: 'renta/declaraciones', element: enMarco(<RentaMesaPage />, '') },
    { path: 'renta/clientes', element: enMarco(<RentaClientesPage />, '') },
    // REN15 · Lo que cuesta cada renta, y cambiarlo.
    { path: 'renta/tarifas', element: enMarco(<RentaTarifasPage />, '') },
    // REN17 · Los recordatorios a los clientes, apagados de fábrica.
    { path: 'renta/recordatorios', element: enMarco(<RentaRecordatoriosPage />, '') },
    // REN6 · Se entra por el inicio; con ?ficha= (avisos y tareas ya enviados) sigue yendo a la mesa.
    { path: 'renta', element: enMarco(<RentaInicioPage />, '') },
    // CRT02 (11/12) · Despacho › Certificados y notificaciones, fase 1 (sin menú todavía, como las del CRM).
    { path: 'despacho/certificados', element: enMarco(<CertificadosPage />, '') },
    // NOT1 (24/12) · El buzón de notificaciones oficiales de todos los clientes.
    { path: 'despacho/notificaciones', element: enMarco(<NotificacionesPage />, '') },
    { path: 'despacho/semaforo-autonomos', element: enMarco(<SemaforoPage />, '') },
    // GRE1 (26/12) · Los grupos de empresas y sus informes juntos: de todos (Clientes) y el de la empresa abierta (Contabilidad).
    { path: CONTA.rutas.grupos, element: enMarco(<GruposPage />, '') },
    { path: CONTA.rutas.gruposInformes, element: enMarco(<InformeGrupoPage key="todos" />, '') },
    { path: CONTA.rutas.informeGrupo, element: enMarco(<InformeGrupoPage key="empresa" deLaEmpresa />, '') },
    { path: '*', element: <Portada /> },
  ],
  sidebar: {
    // El Shell no pinta este menú (marco propio): sirve para decidir si el
    // módulo sale en la barra de Folvy. La barra de verdad sale de
    // esqueleto/productos.ts (marco/Barra.tsx).
    items: [{ id: 'conta_ajustes', label: 'Ajustes', icon: Calculator, path: CONTA.rutas.empresa, requiredRole: 'admin' }],
  },
}

// K03 · Las mismas rutas, para que el marco del núcleo pinte cada pestaña de trabajo con su dirección.
registrarRutasDelNucleo(contaModule.routes)

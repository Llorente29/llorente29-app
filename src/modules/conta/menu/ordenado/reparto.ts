// src/modules/conta/menu/ordenado/reparto.ts
//
// Sumied (Julio, 01/01/2027) · «Ordenar Sumied», paso 1: dónde va cada pantalla en el menú ordenado. Las pantallas son las
// mismas de datosMenu.ts, con su nombre, su icono, su dirección, su condición y su permiso: aquí solo se dice EN QUÉ SITIO
// están, por su `id`. Para mover una, se corta su id y se pega en otro apartado.
//
//   · DESPACHO: lo de todos los clientes y lo del propio despacho.
//   · CLIENTE: lo de uno, su ficha y el trabajo en su empresa. También es el menú de la empresa propia y el de una empresa
//     suelta, que en vez de Ficha llevan Inicio.
//   · PERSONA: lo de quien mira (sus iniciales, arriba a la derecha).
//
// tests/unit/modules/conta/menu/menuOrdenado.test.ts no deja que una pantalla se quede sin sitio ni salga dos veces.

import {
  Bell, BookOpen, ChartPie, Folder, HeartHandshake, House, IdCard, Landmark, ListTodo, MessagesSquare, PiggyBank, ReceiptText,
  Settings, Signpost, Stamp, Sun, Users, UserRound, Wallet, BriefcaseBusiness, type LucideIcon,
} from 'lucide-react'
import { PESTANAS } from '@/modules/conta/crm/clientes/ficha/v4/modeloV4'
import type { Pantalla, TipoTarjeta } from '../datosMenu'

/** Un apartado: su nombre y los `id` de sus pantallas, en orden. */
export interface Apartado { titulo: string; tipo: TipoTarjeta; ids: readonly string[]; conserva?: readonly string[]; deLaPersona?: true; pestanasPropias?: true }
export interface AreaDelReparto {
  id: string
  nombre: string
  icono: LucideIcon
  /** El rótulo que se pone encima, si empieza un grupo. */
  grupo?: string
  apartados: readonly Apartado[]
  /** Sus pantallas ya traen sus propias pestañas: no se repiten arriba. */
  pestanasPropias?: true
  /** Trabaja con la empresa del despacho (la que cobra): al entrar, se abre esa y no la del último cliente. */
  conLaPropia?: true
}

const ap = (titulo: string, tipo: TipoTarjeta, ids: readonly string[], mas?: Pick<Apartado, 'conserva' | 'deLaPersona' | 'pestanasPropias'>): Apartado => ({ titulo, tipo, ids, ...mas })

/** El área de «Nuestra contabilidad»: no lleva pantallas, abre la empresa del despacho. */
export const NUESTRA = { id: 'nuestra', nombre: 'Nuestra contabilidad', icono: BriefcaseBusiness } as const

export const DESPACHO: readonly AreaDelReparto[] = [
  { id: 'hoy', nombre: 'Hoy', icono: Sun, apartados: [ap('Mi día', 'trabajar', ['hoy']), ap('Agentes', 'consultar', ['agentes'])] },
  { id: 'mensajes', nombre: 'Mensajes', icono: MessagesSquare, apartados: [ap('Conversaciones', 'trabajar', ['bandeja', 'whatsapp']), ap('Chat del equipo', 'consultar', ['chatEquipo'])] },
  { id: 'tareas', nombre: 'Tareas', icono: ListTodo, conLaPropia: true, apartados: [
    ap('Tareas', 'trabajar', ['tareas']), ap('Trámites', 'dinero', ['embudos', 'constituciones'], { pestanasPropias: true }), ap('Documentos pedidos', 'consultar', ['papelesPedidos']),
  ] },
  { id: 'clientes', nombre: 'Clientes', icono: Users, grupo: 'De los clientes', apartados: [
    ap('Clientes', 'consultar', ['clientes', 'alta', 'importar', 'importarEmpresa', 'duplicados']), ap('Grupos', 'consultar', ['grupos', 'gruposInformes']),
  ] },
  { id: 'queFalta', nombre: 'Qué falta por llegar', icono: Signpost, apartados: [ap('Qué falta por llegar', 'revisar', ['queFalta'])] },
  { id: 'contabilidadClientes', nombre: 'Contabilidad', icono: BookOpen, apartados: [ap('Por revisar', 'revisar', ['revisar'])] },
  { id: 'impuestosClientes', nombre: 'Impuestos', icono: Stamp, apartados: [ap('Impuestos de todos', 'impuestos', ['impuestosClientes'])] },
  { id: 'renta', nombre: 'Renta', icono: PiggyBank, apartados: [
    ap('Campaña', 'impuestos', ['renta', 'rentaClientes', 'rentaDeclaraciones'], { conserva: ['ano'] }),
    ap('Recordatorios', 'trabajar', ['rentaRecordatorios'], { conserva: ['ano'] }), ap('Ejemplos', 'consultar', ['rentaEjemplos'], { conserva: ['ano'] }),
  ] },
  { id: 'laboralClientes', nombre: 'Laboral', icono: IdCard, apartados: [ap('Contratos que vencen', 'revisar', ['laboralVencimientos']), ap('CNO de la plantilla', 'revisar', ['laboralCno']), ap('Trabajadores', 'consultar', ['laboralTodas'])] },
  { id: 'notificaciones', nombre: 'Notificaciones', icono: Bell, pestanasPropias: true, apartados: [
    ap('Mi trabajo', 'trabajar', ['notificaciones']), ap('Cartas', 'impuestos', ['notificacionesCartas']),
    ap('Prevenir', 'revisar', ['simulacro', 'simulacroCartas', 'simulacroAplazamientos']), ap('Accesos', 'configurar', ['certificados']),
    ap('Servicio', 'consultar', ['servicio', 'servicioRadiografia', 'subvenciones']),
  ] },
  { id: 'cobros', nombre: 'Cobros', icono: Wallet, conLaPropia: true, apartados: [
    ap('Próximo cobro', 'dinero', ['cobrosDespacho', 'cuotasMes', 'cobroMes', 'elMes', 'gocardless', 'datosClientes']), ap('Recibos y deudas', 'revisar', ['recibos', 'cobros']),
    ap('Facturas', 'trabajar', ['facturasMes', 'facturarMes']), ap('Tarifas', 'configurar', ['tarifas', 'cuotas', 'rentaTarifas']),
  ] },
  { id: 'informes', nombre: 'Informes', icono: ChartPie, conLaPropia: true, apartados: [ap('Del despacho', 'consultar', ['resumenDespacho', 'indicadores', 'informes'])] },
  { id: 'ajustesDespacho', nombre: 'Ajustes', icono: Settings, apartados: [
    ap('Equipo', 'configurar', ['equipo', 'organigrama', 'montar', 'repartoBitrix']),
    ap('Usuarios y permisos', 'configurar', ['usuarios', 'permisos', 'permisosModulo', 'resumenUsuarios', 'informeAccesos']),
    ap('Otros programas', 'configurar', ['conexionCegid', 'empresas', 'semaforo', 'copiaBitrix']),
    ap('Automatización', 'configurar', ['configuracionAutomatico']),
    ap('General', 'configurar', ['configuracion', 'plantillas', 'campos', 'eliminarEmpresa']),
  ] },
]
/** «Nuestra contabilidad» va la primera de «Del despacho», delante de esta. */
export const DETRAS_DE_LA_NUESTRA = 'cobros'
export const GRUPO_DEL_DESPACHO = 'Del despacho'

/** Las vistas que ya existen dentro de una pantalla y que el menú enseña por su nombre. Salen si sale la suya (`con`), con su permiso. */
export const VISTAS: readonly { con: string; id: string; nombre: string; ruta: string }[] = [
  { con: 'notificaciones', id: 'notificacionesCartas', nombre: 'Todas las cartas', ruta: 'despacho/notificaciones?ver=pendientes' },
  { con: 'simulacro', id: 'simulacroCartas', nombre: 'Cartas parecidas', ruta: 'despacho/simulacro?ver=cartas' },
  { con: 'simulacro', id: 'simulacroAplazamientos', nombre: 'Aplazamientos', ruta: 'despacho/simulacro?ver=aplazamientos' },
  { con: 'servicio', id: 'servicioRadiografia', nombre: 'Radiografía del cliente', ruta: 'despacho/servicio?ver=radiografia' },
  { con: 'configuracion', id: 'configuracionAutomatico', nombre: 'Automatización', ruta: 'administracion/configuracion?apartado=automatico' },
]

const LABORAL: AreaDelReparto = { id: 'laboral', nombre: 'Laboral', icono: IdCard, apartados: [] }
/** Laboral se reparte solo, por los apartados de menuLaboral.ts: una pantalla nueva suya no hay que apuntarla aquí. */
export const AREA_LABORAL = LABORAL.id

export const INICIO_DE_LA_EMPRESA: AreaDelReparto = { id: 'inicioEmpresa', nombre: 'Inicio', icono: House, apartados: [ap('Inicio', 'consultar', ['inicio'], { deLaPersona: true })] }

export const CLIENTE: readonly AreaDelReparto[] = [
  { id: 'facturas', nombre: 'Facturas', icono: ReceiptText, apartados: [
    ap('Ventas', 'trabajar', ['emitidas', 'nuevaVenta', 'emitidaAMano', 'resumenFacturas', 'liquidaciones', 'ventasDia', 'estExpedidas', 'estOtrosIngresos']),
    ap('Compras', 'trabajar', ['recibidas', 'estRecibidas', 'recibidaAMano', 'mirar', 'recepciones', 'repartidores', 'estOtrosGastos']),
    ap('Cobros y pagos', 'dinero', ['finanzasCobros', 'pagos', 'remesas']), ap('Clientes y proveedores', 'consultar', ['terceros', 'plataformas', 'sociosMarca']),
  ] },
  { id: 'bancos', nombre: 'Bancos', icono: Landmark, apartados: [
    ap('Movimientos', 'trabajar', ['casar', 'estBanco', 'sinJustificante', 'conciliados', 'hecho', 'reglas']), ap('Cuentas', 'dinero', ['cuentas', 'cuentasBanco', 'finanzasImportar']),
    ap('Préstamos', 'dinero', ['prestamos']),
  ] },
  { id: 'contabilidad', nombre: 'Contabilidad', icono: BookOpen, apartados: [
    ap('Diario', 'trabajar', ['diario', 'nuevo', 'estIngresos', 'estGastos', 'asientosPorAprobar', 'hechoSumied', 'resumenContabilidad']),
    ap('Mayor y saldos', 'consultar', ['mayor', 'mayorNuevo', 'sumas', 'acumulados']),
    ap('Balance y resultados', 'consultar', ['balance', 'pyg', 'ecpn', 'resultados', 'estResultados', 'informeGrupo']),
    ap('Libros de IVA', 'impuestos', ['libroIva', 'registroExpedidas', 'registroRecibidas', 'retenciones', 'suplidos', 'bienesInversion', 'intracomunitarias', 'aeat', 'estLibroIva', 'estLibroBienes', 'estSuplidos', 'estRegistroVentas', 'estRegistroCompras']),
    ap('Cierre', 'impuestos', ['cierreMes', 'cierreAnual', 'ejercicios', 'cuentasAnuales', 'mapeoCuentas']),
    ap('ERP10', 'configurar', ['salidaErp10', 'cuadreErp10', 'traerErp10', 'estTraerErp10', 'diez']),
  ] },
  { id: 'impuestos', nombre: 'Impuestos', icono: Stamp, apartados: [
    ap('Trimestre', 'impuestos', ['trimestre', 'm303', 'm111', 'm115', 'm349', 'm130', 'm131', 'ajustes130', 'resumenImpuestos']),
    ap('Año', 'impuestos', ['m200', 'm390', 'm190', 'm180', 'm347', 'estRenta']), ap('Presentados', 'consultar', ['presentados', 'calendario', 'certificadosHacienda']),
  ] },
  LABORAL,
  { id: 'documentos', nombre: 'Documentos', icono: Folder, apartados: [ap('Documentos', 'trabajar', ['documentos', 'esperas'])] },
  { id: 'ajustes', nombre: 'Ajustes', icono: Settings, apartados: [
    ap('Automatización', 'configurar', ['automatizacion', 'apuntarSolo', 'correoFacturas']),
    ap('Empresa', 'configurar', ['empresa', 'socios', 'ejercicio', 'certificadosAccesos', 'ajustesUsuarios']),
    ap('Contabilidad', 'configurar', ['plan', 'sitio', 'series', 'parametros', 'analitica', 'numeracion', 'estInmovilizado', 'estTrabajadores', 'estGruposIngresos', 'estGruposGastos']),
    ap('Impuestos', 'configurar', ['tusImpuestos', 'tablas']), ap('Cobros y facturas', 'configurar', ['ajustesCobros', 'formasPago', 'ventasPorDia', 'verifactu']),
  ] },
]
/** Encima de la primera área de trabajo de un cliente, detrás de su ficha. */
export const GRUPO_DEL_CLIENTE = 'Trabajar en su empresa'

export const PERSONA: readonly AreaDelReparto[] = [
  { id: 'miCuenta', nombre: 'Mi cuenta', icono: UserRound, apartados: [ap('Mi cuenta', 'configurar', ['cuenta', 'avisos', 'color', 'novedades'], { deLaPersona: true })] },
]

/**
 * Una empresa que no es un despacho: el menú del cliente con Inicio, y lo que tenga de lo de todos, al final. El CRM se
 * contrata aparte y sale junto, con su rótulo; lo que es solo de un despacho, no sale.
 */
export const DE_UNA_EMPRESA: readonly AreaDelReparto[] = [
  { id: 'contactos', nombre: 'Contactos', icono: HeartHandshake, grupo: 'CRM', apartados: [ap('Contactos', 'consultar', ['clientes', 'importar', 'duplicados', 'campos'])] },
  { id: 'mensajes', nombre: 'Mensajes', icono: MessagesSquare, apartados: [ap('Conversaciones', 'trabajar', ['bandeja', 'whatsapp']), ap('Chat del equipo', 'consultar', ['chatEquipo']), ap('Plantillas', 'configurar', ['plantillas'])] },
  { id: 'tareas', nombre: 'Tareas', icono: ListTodo, apartados: [
    ap('Tareas', 'trabajar', ['hoy', 'tareas']), ap('Embudos', 'dinero', ['embudos'], { pestanasPropias: true }), ap('Informes', 'consultar', ['indicadores', 'informes']), ap('Equipo', 'configurar', ['equipo', 'organigrama', 'montar']),
  ] },
  { id: 'renta', nombre: 'Renta', icono: PiggyBank, grupo: 'De la cuenta', apartados: [
    ap('Campaña', 'impuestos', ['renta', 'rentaClientes', 'rentaDeclaraciones'], { conserva: ['ano'] }), ap('Recordatorios', 'trabajar', ['rentaRecordatorios'], { conserva: ['ano'] }),
    ap('Tarifas', 'configurar', ['rentaTarifas'], { conserva: ['ano'] }), ap('Ejemplos', 'consultar', ['rentaEjemplos'], { conserva: ['ano'] }),
  ] },
  { id: 'administracion', nombre: 'Administración', icono: Users, grupo: 'De la cuenta', apartados: [
    ap('Por revisar', 'revisar', ['revisar']), ap('Usuarios y permisos', 'configurar', ['usuarios', 'permisos', 'permisosModulo', 'resumenUsuarios', 'informeAccesos']),
    ap('General', 'configurar', ['configuracion', 'empresas', 'conexionCegid']),
  ] },
]
/** Lo que una empresa no ve porque solo es de un despacho (si su cuenta enciende el CRM, el menú de ahora se lo enseña). */
export const SOLO_DE_UN_DESPACHO: ReadonlySet<string> = new Set([
  'alta', 'queFalta', 'importarEmpresa', 'eliminarEmpresa', 'semaforo', 'grupos', 'gruposInformes', 'impuestosClientes', 'notificaciones', 'simulacro', 'certificados', 'servicio', 'subvenciones',
  'configuracionAutomatico', 'agentes', 'papelesPedidos', 'constituciones', 'cobros', 'copiaBitrix', 'repartoBitrix', 'laboralTodas', 'laboralVencimientos', 'laboralCno',
  'resumenDespacho', 'cobrosDespacho', 'elMes', 'cuotasMes', 'cobroMes', 'facturarMes', 'facturasMes', 'cuotas', 'tarifas', 'datosClientes', 'recibos', 'gocardless',
])

/** Las pestañas de la ficha de un cliente, como pantallas del menú. */
export const fichaDe = (party: string): { area: AreaDelReparto; pantallas: Pantalla[] } => {
  const pantallas = PESTANAS.map((p, i): Pantalla => ({ id: `ficha-${p.id}`, nombre: p.titulo, icono: UserRound, ruta: `crm/clientes/${party}${i === 0 ? '' : `?p=${p.id}`}` }))
  return { area: { id: 'ficha', nombre: 'Ficha', icono: UserRound, pestanasPropias: true, apartados: [ap('Su ficha', 'consultar', pantallas.map((p) => p.id))] }, pantallas }
}

/** De qué área es cada zona de direcciones cuando la pantalla abierta no está en el menú (una ficha, un detalle). */
export const ZONAS_DESPACHO: Readonly<Record<string, string>> = {
  crm: 'mensajes', 'crm/clientes': 'clientes', 'crm/equipo': 'ajustesDespacho', alta: 'clientes', despacho: 'clientes', 'despacho/notificaciones': 'notificaciones', administracion: 'ajustesDespacho',
  'ventas/clientes-y-cuotas': 'cobros', renta: 'renta', bandeja: 'contabilidadClientes', 'impuestos/clientes': 'impuestosClientes',
}
export const ZONAS_EMPRESA: Readonly<Record<string, string>> = {
  crm: 'mensajes', 'crm/clientes': 'contactos', administracion: 'administracion', renta: 'renta', bandeja: 'administracion',
}
export const ZONAS_CLIENTE: Readonly<Record<string, string>> = {
  libros: 'contabilidad', 'informe-del-grupo': 'contabilidad', plan: 'contabilidad', estimacion: 'contabilidad', listados: 'contabilidad',
  ventas: 'facturas', compras: 'facturas', facturacion: 'facturas', documentos: 'facturas', 'clientes-y-proveedores': 'facturas',
  bancos: 'bancos', impuestos: 'impuestos', laboral: 'laboral', 'inicio/documentos': 'documentos', ajustes: 'ajustes',
}

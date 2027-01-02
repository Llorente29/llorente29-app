// src/modules/conta/menu/datosMenu.ts
//
// Sumied (Julio, 26/12) · El menú nuevo, ENTERO, en este fichero: qué áreas hay, qué pantallas lleva cada tarjeta, cómo se
// llama cada cosa, su icono, su color y las medidas. Todo lo que se decide mirando la pantalla se cambia aquí y solo aquí;
// MarcoMenu.tsx lo dibuja sin saber nada de cada pantalla. Para cambiar:
//
//   · UN NOMBRE: el `nombre` de la pantalla, el `titulo` de la tarjeta o el `nombre` del área.
//   · UNA PANTALLA DE SITIO: se corta su línea y se pega en otra tarjeta. Su `id` no se cambia (las favoritas lo guardan).
//   · EL ORDEN: el de las líneas.
//   · UN ICONO: cualquiera de lucide.dev; se añade al import de abajo y se pone en `icono` (o `numero`, para los modelos).
//   · UN COLOR: TIPOS_DE_TARJETA (cada tarjeta dice su `tipo`). El de la marca lo elige cada persona en Ajustes › Color.
//   · UN CONTADOR: `cuenta` en la pantalla que lo lleva; quitarlo es quitar ese trozo.
//   · LAS MEDIDAS Y LOS TEXTOS DE ALREDEDOR: MEDIDAS y TEXTOS.
//
// tests/unit/modules/conta/menu/menu.test.ts vigila los descuidos: que ninguna pantalla se quede fuera al moverla, que
// cada dirección exista y que no haya dos ids iguales.

import {
  AlarmClock, Armchair, ArrowDownToLine, ArrowUpFromLine, Award, BadgeCheck, Bell, BellRing, Bike, Blocks, BookMarked,
  BookOpen, Bot, Boxes, Building2, Calendar, CalendarCheck, CalendarClock, CalendarDays, CalendarRange, ChartColumn,
  ChartLine, ChartNetwork, ChartPie, CircleCheck, CircleMinus, CirclePlus, CircleUser, ClipboardCheck, ClipboardList,
  Contact, Copy, CreditCard, DatabaseBackup, Download, EqualApproximately, Eye, FileBadge, FileClock, FileCode,
  FileDown, FilePlus, FileQuestionMark, FileSpreadsheet, FileUp, Files, Filter, Folder, FolderMinus, FolderOpen,
  FolderPlus, Gauge, GitCompare, Globe, Hand, FileText, HandCoins, HandHelping, Handshake, Hash, House, IdCard, Inbox, KeyRound,
  Landmark, Layers, LayoutDashboard, LayoutTemplate, ListChecks, ListTodo, ListTree, Lock, Mail, MailCheck, MessageCircle,
  MessagesSquare, Network, Package, PackageCheck, Palette, Pencil, Percent, PiggyBank, QrCode, Receipt, ReceiptText,
  Repeat, Scale, ScanEye, Scissors, Settings, Settings2, Shield, ShieldCheck, ShoppingBag, Sigma, Signpost,
  SlidersHorizontal, Smartphone, Sparkles, Split, SquarePen, Stamp, Sun, Table2, Tags, TrafficCone, Trash2,
  TrendingDown, TrendingUp, Upload, UserCog, UserPlus, Users, UsersRound, Wallet, WandSparkles, Waypoints,
  Link   as LinkIcono, type LucideIcon,
} from 'lucide-react'
import { MARCA_CRM } from '@/modules/conta/crm/menu'
import { TARJETAS_LABORAL } from './menuLaboral'
import type { Condicion, Interruptor } from '@/modules/conta/mapa/condiciones'

export const MEDIDAS = {
  /** El menú de la izquierda, y en tableta (menos de `tableta` de ancho), con el nombre debajo del icono. */
  menu: 196, menuTableta: 84, tableta: 1100,
  /** El panel que se abre al pulsar un área. */
  panel: 1120, columna: 270,
  /** Cuántas favoritas salen arriba (las demás, en «Todas»). */
  favoritasArriba: 3,
  /** Cuántas pantallas abiertas caben, y en una ventana más estrecha que `desde`; cuántas salen en «Recientes» y cuántas se recuerdan. */
  abiertas: 5, abiertasEstrecha: [{ desde: 1360, caben: 4 }, { desde: 1100, caben: 3 }], recientes: 8, recordadas: 20,
} as const

export const TEXTOS = {
  deTodos: 'Todos los clientes',
  /** Lo mismo, en una cuenta que no es un despacho: no lleva clientes. */
  deLaCuenta: 'Tu cuenta',
  apoyoDeLaCuenta: 'De toda la cuenta',
  deLaEmpresa: 'Esta empresa',
  apoyoDeTodos: 'De todos los clientes',
  trabajas: 'Trabajas en esta empresa',
  elegida: 'Empresa elegida',
  cambiar: 'Cambiar',
  sinEmpresa: 'Elige una empresa',
  buscar: 'Buscar todo',
  cerrar: 'Cerrar',
  abiertas: 'También abiertas',
  recientes: 'Recientes',
  fijar: 'Fijar',
  soltar: 'Dejar de fijar',
  faltan: 'Aún no están en Sumied',
  favoritas: 'Favoritas',
  apoyoFavoritas: 'Las que marcas con la estrella',
  sinFavoritas: 'Pulsa la estrella de cualquier pantalla y sale aquí.',
  anadir: 'Añadir a favoritas',
  quitar: 'Quitar de favoritas',
  todaviaNo: 'Todavía no',
  enGris: 'En gris, lo que aún no está en Sumied.',
  pendientes: 'por mirar',
  nexo: 'Lo que Nexo tiene de esta empresa',
  folvy: 'Volver a Folvy',
  nivel: 'Las palabras del programa',
  ayuda: 'Teclas y colores',
  deLaAyuda: 'Volver',
} as const

/** Lo que cada persona elige de cómo se lo cuenta el programa: cambian las palabras y la ayuda, nunca dónde está cada cosa. */
export const NIVELES_DEL_MENU = [
  { nivel: 'sin_experiencia', nombre: 'Sin experiencia', dice: 'Con palabras de todos los días.' },
  { nivel: 'medio', nombre: 'Medio', dice: 'Con los nombres de la contabilidad, sin códigos.' },
  { nivel: 'experto', nombre: 'Experto', dice: 'Con cuentas, claves y referencias a la norma.' },
] as const

/** Las teclas que valen en cualquier pantalla (menu/useTeclasDelMenu.ts) y las que se repiten en muchas. */
export const TECLAS = [
  { tecla: 'Ctrl K', hace: 'Buscar una pantalla, un cliente o algo que hacer' },
  { tecla: 'Ctrl E', hace: 'Cambiar de empresa' },
  { tecla: 'F4', hace: 'Buscar, como Ctrl K' },
  { tecla: 'F5', hace: 'El mayor de la cuenta en la que estás, en otra pestaña' },
  { tecla: 'F8', hace: 'De recibida a emitida y a asiento' },
  { tecla: 'F2', hace: 'Guardar, validar o emitir lo que estás escribiendo' },
  { tecla: 'Esc', hace: 'Cerrar lo que está abierto encima' },
] as const

/** Qué quiere decir cada color en las pantallas. */
export const COLORES_DE_LAS_PANTALLAS = [
  { tono: 'propuesto', nombre: 'Propuesto', dice: 'lo ha puesto Sumied y espera tu visto bueno' },
  { tono: 'duda', nombre: 'Por revisar', dice: 'te pide una decisión' },
  { tono: 'seguro', nombre: 'Hecho', dice: 'ya está' },
] as const

/** El color de cada tarjeta dice qué se hace en ella: el mismo tipo, siempre del mismo color. */
export const TIPOS_DE_TARJETA = {
  trabajar: { tinta: '#0b5c43', fondo: '#dff1e8' },
  revisar: { tinta: '#8a4b00', fondo: '#fdecd0' },
  consultar: { tinta: '#1c5488', fondo: '#deecf9' },
  impuestos: { tinta: '#a13a2b', fondo: '#fbe3dd' },
  dinero: { tinta: '#62409a', fondo: '#ece4f8' },
  configurar: { tinta: '#4a5560', fondo: '#e6eaee' },
} as const
export type TipoTarjeta = keyof typeof TIPOS_DE_TARJETA

export interface Pantalla {
  /** Único en todo el menú. No se cambia: las favoritas de cada persona lo guardan. */
  id: string
  nombre: string
  icono?: LucideIcon
  /** En vez de icono, un número (los modelos de Hacienda). */
  numero?: string
  /** Relativa a contabilidad, con su consulta si la lleva. */
  ruta: string
  /** Solo en este tipo de empresa. */
  solo?: Condicion
  /** Solo en una cuenta que lleva clientes. */
  soloDespacho?: true
  /** Sale donde el mapa único de pantallas (mapa/) dice que sale en esta empresa: módulos encendidos, hostelería, Diez… */
  segun?: true
  /** Con `segun`: la dirección del menú de antes que la hace salir, si no es la suya (la entrada lleva a una vista de otra pantalla). */
  saleCon?: string
  /** Direcciones de más adentro que no cuelgan de la suya. */
  dentro?: readonly string[]
  /** La misma pantalla vista de otra forma: enlaces pequeños al lado del nombre. */
  formas?: readonly { nombre: string; ruta: string }[]
  /** Lo que espera en ella: sale un número a su lado, y el área suma los de sus pantallas. */
  cuenta?: readonly Cuenta[]
  /** Encima de la pantalla, las salidas de lo que se ve: Pantalla, Imprimir, PDF, XLS y Correo. La que ya tiene su PDF o su Excel no los repite. */
  salidas?: 'todas' | 'sinExcel' | 'sinPdfNiExcel'
  /** Cómo sale en su tarjeta y entre sus vecinas, si ahí sobra parte del nombre («Vacaciones», dentro de «Ausencias»). */
  corto?: string
}
/** Una función que aún no está: sale en gris en su tarjeta y su dirección dice «Todavía no». */
export interface SinHacer { nombre: string; ruta: string }
export interface Tarjeta {
  titulo: string
  tipo: TipoTarjeta
  pantallas: readonly Pantalla[]
  /** Un área con mucho dentro se parte en apartados: el panel los pone en una fila y enseña las tarjetas del elegido. */
  apartado?: string
  /** Lo que aún no está, en gris detrás de sus pantallas. */
  sinHacer?: readonly SinHacer[]
  /** Solo en una cuenta que lleva clientes. */
  soloDespacho?: true
  /** Y también en una empresa que tiene el CRM, aunque no lleve clientes de despacho. */
  tambienConCrm?: true
  /** En Ajustes: lo que queda cuando la cuenta solo tiene el CRM, sin Contabilidad. */
  conSoloCrm?: true
  /** Sus pantallas ya se cambian con las pestañas de la propia pantalla: no salen otra vez arriba. */
  pestanasPropias?: true
  /** Es de quien mira, no de la empresa abierta: también se puede cambiar mirando una empresa inactiva. */
  deLaPersona?: true
  /** Lo que se lleva al pasar de una vecina a otra (la campaña elegida). */
  conserva?: readonly string[]
}
/** Lo que se sabe contar: lo de la empresa (marco/useCuentasMenu) y las conversaciones del CRM sin contestar. */
export type Cuenta = 'libros' | 'recibidas' | 'aclarar' | 'compras' | 'bancos' | 'crm' | 'vencimientos' | 'erp10' | 'hoy' | 'porRevisar'
/** Lo que aún no existe, por tipo de empresa: el panel lo dice al pie. */
export type Faltan = Partial<Record<'siempre' | Condicion, readonly string[]>>
export interface Area {
  id: string
  nombre: string
  /** Cómo se llama en una cuenta que no lleva clientes, si le queda algo dentro. */
  nombreSinDespacho?: string
  icono: LucideIcon
  de: 'todos' | 'empresa'
  tarjetas: readonly Tarjeta[]
  faltan?: Faltan
  /** Solo si se cumple. */
  solo?: Condicion
  /** El producto de la cuenta que la enciende. Sin él, solo queda lo que el mapa único diga (`segun`). */
  interruptor?: Interruptor
}

/** Los botones sueltos del menú: los dos de arriba y el Inicio de la empresa. */
export const HOY: Pantalla = { id: 'hoy', nombre: 'Hoy', icono: Sun, ruta: 'crm/hoy', solo: 'crm' }
export const REVISAR: Pantalla = { id: 'revisar', nombre: 'Revisar', icono: ListChecks, ruta: 'bandeja' }
export const INICIO: Pantalla = { id: 'inicio', nombre: 'Inicio', icono: House, ruta: 'inicio/resumen' }

/** Las de quien todavía no ha marcado ninguna. */
export const FAVORITAS_DE_SERIE: readonly string[] = ['mayor', 'casar', 'trimestre']

export const AREAS: readonly Area[] = [
  { id: 'clientes', nombre: 'Clientes', nombreSinDespacho: 'Renta', icono: Users, de: 'todos', tarjetas: [
    // 31/12 (Julio) · «Clientes» es lo primero y abre la ficha central. Ficha 360 ya no es un camino distinto
    // (su dirección sigue abriendo la ficha, y sus favoritas pasan a «clientes»: ALIAS_DE_PANTALLAS).
    { titulo: 'Clientes', tipo: 'consultar', soloDespacho: true, tambienConCrm: true, pantallas: [
      { id: 'clientes', nombre: 'Clientes', icono: Users, ruta: 'crm/clientes' },
      { id: 'importar', nombre: 'Importar contactos', icono: Upload, ruta: 'crm/clientes/importar' },
      { id: 'duplicados', nombre: 'Duplicados', icono: Copy, ruta: 'crm/clientes/duplicados' },
      { id: 'campos', nombre: 'Campos del contacto', icono: SlidersHorizontal, ruta: 'crm/clientes/campos' },
    ] },
    { titulo: 'Cartera', tipo: 'consultar', soloDespacho: true, pantallas: [
      { id: 'semaforo', nombre: 'Semáforo de autónomos', icono: TrafficCone, ruta: 'despacho/semaforo-autonomos' },
    ] },
    { titulo: 'Documentos', tipo: 'revisar', soloDespacho: true, pantallas: [
      { id: 'queFalta', nombre: 'Qué falta por llegar', icono: Signpost, ruta: 'despacho/que-falta', segun: true },
    ] },
    { titulo: 'Grupos', tipo: 'consultar', soloDespacho: true, pantallas: [
      { id: 'grupos', nombre: 'Grupos de empresas', icono: Network, ruta: 'despacho/grupos', segun: true },
      { id: 'gruposInformes', nombre: 'Informes del grupo', icono: Blocks, ruta: 'despacho/grupos/informes', segun: true },
    ] },
    { titulo: 'Altas y bajas', tipo: 'trabajar', soloDespacho: true, pantallas: [
      { id: 'alta', nombre: 'Alta', icono: UserPlus, ruta: 'alta' },
      { id: 'importarEmpresa', nombre: 'Importar una empresa', icono: Download, ruta: 'administracion/importacion-empresa', segun: true },
      { id: 'eliminarEmpresa', nombre: 'Eliminar una empresa', icono: Trash2, ruta: 'administracion/eliminar-empresa', segun: true },
    ] },
    { titulo: 'Impuestos de todos', tipo: 'impuestos', soloDespacho: true, pantallas: [
      { id: 'impuestosClientes', nombre: 'Impuestos de todos', icono: Stamp, ruta: 'impuestos/clientes', segun: true },
    ] },
    { titulo: 'Notificaciones oficiales', tipo: 'impuestos', soloDespacho: true, pantallas: [
      { id: 'notificaciones', nombre: 'Notificaciones', icono: Bell, ruta: 'despacho/notificaciones' },
      { id: 'simulacro', nombre: 'Simulacro de inspección', icono: ClipboardCheck, ruta: 'despacho/simulacro' },
      { id: 'certificados', nombre: 'Certificados de clientes', icono: BadgeCheck, ruta: 'despacho/certificados' },
      { id: 'servicio', nombre: 'Informes para clientes', icono: FileText, ruta: 'despacho/servicio' },
      { id: 'subvenciones', nombre: 'Subvenciones', icono: HandCoins, ruta: 'despacho/subvenciones' },
    ] },
    { titulo: 'Renta', tipo: 'impuestos', conserva: ['ano'], pantallas: [
      { id: 'renta', nombre: 'Campaña de Renta', icono: PiggyBank, ruta: 'renta', segun: true },
      { id: 'rentaClientes', nombre: 'Quién hace la renta', icono: Users, ruta: 'renta/clientes', segun: true },
      { id: 'rentaDeclaraciones', nombre: 'Declaraciones', icono: FileBadge, ruta: 'renta/declaraciones', segun: true },
      { id: 'rentaTarifas', nombre: 'Tarifas de Renta', icono: Tags, ruta: 'renta/tarifas', segun: true },
      { id: 'rentaRecordatorios', nombre: 'Recordatorios de Renta', icono: AlarmClock, ruta: 'renta/recordatorios', segun: true },
      { id: 'rentaEjemplos', nombre: 'Ejemplos inventados', icono: Sparkles, ruta: 'renta/ejemplos', segun: true },
    ] },
  ], faltan: {
    siempre: ['Portal', 'Invitar', 'Presentar'],
  } },
  { id: 'crm', nombre: MARCA_CRM.nombre, icono: Waypoints, de: 'todos', solo: 'crm', tarjetas: [
    { titulo: 'Trabajo', tipo: 'trabajar', pantallas: [
      { id: 'bandeja', nombre: 'Conversaciones', icono: MessagesSquare, ruta: 'crm', cuenta: ['crm'] },
      // 26/12 (Julio) · Son dos: el WhatsApp de los clientes (la misma pantalla, ya filtrada) y el chat interno del equipo.
      { id: 'whatsapp', nombre: 'WhatsApp', icono: MessageCircle, ruta: 'crm?canal=whatsapp' },
      { id: 'chatEquipo', nombre: 'Chat del equipo', icono: Users, ruta: 'crm/chat' },
      { id: 'tareas', nombre: 'Tareas', icono: ListTodo, ruta: 'crm/tareas' },
      { id: 'papelesPedidos', nombre: 'Documentos pedidos', icono: FileClock, ruta: 'crm/documentos', soloDespacho: true },
      { id: 'plantillas', nombre: 'Plantillas', icono: LayoutTemplate, ruta: 'crm/plantillas' },
      { id: 'agentes', nombre: 'Agentes', icono: Bot, ruta: 'crm/agentes', soloDespacho: true },
    ] },
    { titulo: 'Embudos', tipo: 'dinero', pestanasPropias: true, pantallas: [
      { id: 'embudos', nombre: 'Todos los embudos', icono: Filter, ruta: 'crm/embudos' },
      { id: 'constituciones', nombre: 'Constituciones', icono: Building2, ruta: 'crm/embudos?embudo=constituciones', soloDespacho: true },
      { id: 'cobros', nombre: 'Impagos', icono: HandCoins, ruta: 'crm/embudos?embudo=cobros', soloDespacho: true },
    ] },
    { titulo: 'Análisis', tipo: 'consultar', pantallas: [
      { id: 'indicadores', nombre: 'Indicadores', icono: Gauge, ruta: 'crm/indicadores' },
      { id: 'informes', nombre: 'Informes', icono: ChartPie, ruta: 'crm/informes' },
    ] },
    { titulo: 'Organización', tipo: 'configurar', pantallas: [
      { id: 'equipo', nombre: 'Personas del despacho', icono: UsersRound, ruta: 'crm/equipo' },
      { id: 'organigrama', nombre: 'Organigrama', icono: Network, ruta: 'crm/equipo?pestana=organigrama' },
      { id: 'copiaBitrix', nombre: 'Copia de Bitrix24', icono: DatabaseBackup, ruta: 'crm/copia-bitrix', soloDespacho: true },
      { id: 'repartoBitrix', nombre: 'Reparto y usuarios', icono: Split, ruta: 'crm/responsables-bitrix', soloDespacho: true },
      { id: 'montar', nombre: 'Montar el organigrama', icono: UserCog, ruta: 'crm/equipo/empezar' },
    ] },
  ], faltan: {
    siempre: ['Propuestas'],
  } },
  { id: 'despacho', nombre: 'Despacho', nombreSinDespacho: 'Administración', icono: UserCog, de: 'todos', tarjetas: [
    { titulo: 'El mes', tipo: 'trabajar', soloDespacho: true, pantallas: [
      { id: 'resumenDespacho', nombre: 'Resumen del despacho', corto: 'Resumen', icono: LayoutDashboard, ruta: 'inicio/resumen/despacho' },
      { id: 'cobrosDespacho', nombre: 'Próximo cobro', icono: Wallet, ruta: 'despacho/cobros' },
      { id: 'elMes', nombre: 'El mes de un vistazo', icono: CalendarDays, ruta: 'ventas/clientes-y-cuotas/inicio' },
      { id: 'cuotasMes', nombre: 'Lo previsto del mes', icono: CalendarClock, ruta: 'ventas/clientes-y-cuotas/cuotas-del-mes' },
      { id: 'cobroMes', nombre: 'Revisar el cobro', icono: Wallet, ruta: 'ventas/clientes-y-cuotas/cobro' },
      { id: 'facturarMes', nombre: 'Facturar el mes', icono: ReceiptText, ruta: 'ventas/clientes-y-cuotas/facturar' },
      { id: 'facturasMes', nombre: 'Facturas del mes', icono: Files, ruta: 'ventas/clientes-y-cuotas/facturas' },
    ] },
    { titulo: 'Cuotas y cobros', tipo: 'dinero', soloDespacho: true, pantallas: [
      { id: 'cuotas', nombre: 'Clientes y cuotas', icono: Repeat, ruta: 'ventas/clientes-y-cuotas' },
      { id: 'tarifas', nombre: 'Tarifas', icono: Tags, ruta: 'ventas/clientes-y-cuotas/tarifas' },
      { id: 'datosClientes', nombre: 'Datos para facturar', icono: ClipboardCheck, ruta: 'ventas/clientes-y-cuotas/datos-de-los-clientes' },
      { id: 'recibos', nombre: 'Recibos y cobros', icono: Receipt, ruta: 'ventas/recibos-y-cobros' },
      { id: 'gocardless', nombre: 'Comparar con GoCardless', icono: GitCompare, ruta: 'ventas/clientes-y-cuotas/frente-a-gocardless' },
    ] },
    { titulo: 'Equipo y permisos', tipo: 'configurar', pantallas: [
      { id: 'resumenUsuarios', nombre: 'Resumen de usuarios y conexiones', corto: 'Resumen', icono: LayoutDashboard, ruta: 'inicio/resumen/usuarios' },
      { id: 'usuarios', nombre: 'Usuarios', icono: Users, ruta: 'administracion/usuarios' },
      { id: 'permisos', nombre: 'Permisos', icono: ShieldCheck, ruta: 'administracion/permisos' },
      { id: 'permisosModulo', nombre: 'Permisos por módulo', icono: Shield, ruta: 'administracion/permisos-modulo' },
      { id: 'informeAccesos', nombre: 'Informe de accesos', icono: ScanEye, ruta: 'administracion/informe-accesos' },
    ] },
    { titulo: 'El programa', tipo: 'configurar', pantallas: [
      { id: 'conexionCegid', nombre: 'Conexión con Cegid', icono: KeyRound, ruta: 'despacho/conexion-cegid', segun: true },
      // 31/12 · «Empresas» sale de Clientes (la lista de clientes es «Clientes»); esta pantalla queda aquí por lo que solo ella hace: leer la lista de ERP10 y su conexión. Mismo id: las favoritas siguen.
      { id: 'empresas', nombre: 'Lista de empresas de ERP10', icono: Building2, ruta: 'despacho/empresas' },
      { id: 'configuracion', nombre: 'Configuración', icono: Settings2, ruta: 'administracion/configuracion' },
      { id: 'novedades', nombre: 'Novedades', icono: Sparkles, ruta: 'ayuda/novedades' },
      { id: 'cuenta', nombre: 'Tu cuenta', icono: CircleUser, ruta: 'ajustes/cuenta', segun: true },
    ] },
  ], faltan: {
    siempre: [
      'Horas y rentabilidad', 'Catálogo', 'Activar', 'Fichajes', 'Formación', 'Redes', 'Mapa de módulos', 'Exportar una empresa',
      'Asistencia remota', 'Copia de seguridad', 'Procesar empresa',
    ],
  } },
  { id: 'contabilidad', nombre: 'Contabilidad', icono: BookOpen, de: 'empresa', tarjetas: [
    { titulo: 'Trabajar', tipo: 'trabajar', pantallas: [
      { id: 'resumenContabilidad', nombre: 'Resumen de contabilidad', corto: 'Resumen', icono: LayoutDashboard, ruta: 'inicio/resumen/contabilidad' },
      { id: 'diario', nombre: 'Diario', icono: BookOpen, ruta: 'libros/diario', solo: 'plan_general', cuenta: ['libros'], formas: [{ nombre: 'detallado', ruta: 'libros/diario/diario-detallado' }, { nombre: 'resumido', ruta: 'libros/diario/resumido' }] },
      { id: 'nuevo', nombre: 'Nuevo asiento', icono: SquarePen, ruta: 'libros/diario/nuevo', solo: 'plan_general' },
      { id: 'estIngresos', nombre: 'Ingresos', icono: TrendingUp, ruta: 'estimacion/libro-ingresos', solo: 'estimacion' },
      { id: 'estGastos', nombre: 'Gastos', icono: TrendingDown, ruta: 'estimacion/libro-gastos', solo: 'estimacion' },
    ] },
    { titulo: 'Revisar', tipo: 'revisar', pantallas: [
      { id: 'asientosPorAprobar', nombre: 'Asientos por aprobar', icono: Hand, ruta: 'bandeja?ver=libros&cliente=esta', cuenta: ['libros'] },
      { id: 'hechoSumied', nombre: 'Hecho solo por Sumied', icono: Bot, ruta: 'ajustes/folvy', segun: true },
    ] },
    { titulo: 'Consultar', tipo: 'consultar', pantallas: [
      { id: 'mayor', nombre: 'Mayor', icono: BookMarked, ruta: 'libros/mayor/libro-mayor', solo: 'plan_general' },
      { id: 'mayorNuevo', nombre: 'Mayor nuevo', icono: BookMarked, ruta: 'libros/mayor/mayor-nuevo', solo: 'plan_general' },
      { id: 'sumas', nombre: 'Sumas y saldos', icono: Sigma, ruta: 'libros/mayor/sumas-saldos', solo: 'plan_general', segun: true },
      { id: 'acumulados', nombre: 'Acumulados', icono: Layers, ruta: 'libros/mayor/acumulados', solo: 'plan_general', segun: true },
      { id: 'balance', nombre: 'Balance', icono: Scale, ruta: 'libros/balances/balance', salidas: 'sinPdfNiExcel', solo: 'plan_general', formas: [{ nombre: 'detallado', ruta: 'libros/balances/balance?ver=detallado' }, { nombre: 'listado', ruta: 'libros/balances/balance?ver=listado' }] },
      { id: 'pyg', nombre: 'Pérdidas y ganancias', icono: ChartColumn, ruta: 'libros/balances/pyg', salidas: 'sinPdfNiExcel', solo: 'plan_general', segun: true, formas: [{ nombre: 'detallado', ruta: 'libros/balances/pyg?ver=detallado' }, { nombre: 'listado', ruta: 'libros/balances/pyg?ver=listado' }] },
      { id: 'ecpn', nombre: 'Cambios en el patrimonio neto', icono: Landmark, ruta: 'libros/balances/ecpn', salidas: 'sinPdfNiExcel', solo: 'plan_general', segun: true },
      { id: 'resultados', nombre: 'Análisis del negocio', icono: ChartLine, ruta: 'listados/analitica/analisis', salidas: 'sinPdfNiExcel', solo: 'plan_general' },
      { id: 'estResultados', nombre: 'Pérdidas y ganancias', icono: ChartLine, ruta: 'estimacion/cuenta-resultados', solo: 'estimacion' },
      { id: 'estRegistroVentas', nombre: 'Registro de ventas e ingresos', icono: FileUp, ruta: 'estimacion/registro-ventas', solo: 'estimacion', segun: true },
      { id: 'estRegistroCompras', nombre: 'Registro de compras y gastos', icono: FileDown, ruta: 'estimacion/registro-compras', solo: 'estimacion', segun: true },
      { id: 'informeGrupo', nombre: 'Informes del grupo', icono: Blocks, ruta: 'informe-del-grupo', salidas: 'sinPdfNiExcel', segun: true },
    ] },
    { titulo: 'Libros de IVA', tipo: 'impuestos', pantallas: [
      { id: 'libroIva', nombre: 'Libro de IVA', icono: Percent, ruta: 'libros/registro/libro-iva', solo: 'plan_general', segun: true },
      { id: 'registroExpedidas', nombre: 'Registro de expedidas', icono: FileUp, ruta: 'libros/registro/expedidas', solo: 'plan_general', segun: true },
      { id: 'registroRecibidas', nombre: 'Registro de recibidas', icono: FileDown, ruta: 'libros/registro/recibidas', solo: 'plan_general', segun: true },
      { id: 'retenciones', nombre: 'Libro de retenciones', icono: Scissors, ruta: 'libros/registro/retenciones', solo: 'plan_general', segun: true },
      { id: 'suplidos', nombre: 'Suplidos', icono: HandHelping, ruta: 'libros/registro/suplidos', solo: 'plan_general', segun: true },
      { id: 'bienesInversion', nombre: 'Bienes de inversión', icono: Package, ruta: 'libros/registro/bienes-inversion', salidas: 'sinExcel', solo: 'plan_general' },
      { id: 'intracomunitarias', nombre: 'Intracomunitarias', icono: Globe, ruta: 'libros/registro/intracomunitarias', salidas: 'sinPdfNiExcel', solo: 'plan_general' },
      { id: 'aeat', nombre: 'Formato de Hacienda', icono: FileCode, ruta: 'libros/registro/formato-aeat', salidas: 'sinExcel', solo: 'plan_general', segun: true },
      { id: 'estLibroIva', nombre: 'Libro de IVA', icono: Percent, ruta: 'estimacion/libro-iva', solo: 'estimacion', segun: true },
      { id: 'estLibroBienes', nombre: 'Bienes de inversión', icono: Package, ruta: 'estimacion/libro-bienes', solo: 'estimacion', segun: true },
      { id: 'estSuplidos', nombre: 'Suplidos', icono: HandHelping, ruta: 'estimacion/suplidos', solo: 'estimacion', segun: true },
    ] },
    { titulo: 'Cierre y cuentas anuales', tipo: 'impuestos', pantallas: [
      { id: 'cierreMes', nombre: 'Cierre del mes', icono: CalendarCheck, ruta: 'libros/cierre/cerrar-mes', solo: 'plan_general' },
      { id: 'cierreAnual', nombre: 'Cierre anual', icono: Lock, ruta: 'libros/cierre/cierre-ejercicio', solo: 'plan_general' },
      { id: 'ejercicios', nombre: 'Ejercicios', icono: CalendarRange, ruta: 'libros/cierre/ejercicios', solo: 'plan_general', segun: true },
      { id: 'cuentasAnuales', nombre: 'Cuentas anuales', icono: FileBadge, ruta: 'libros/anuales/cuentas-anuales', solo: 'plan_general', segun: true },
      { id: 'mapeoCuentas', nombre: 'Qué cuentas alimentan cada línea', icono: ListTree, ruta: 'libros/anuales/mapeo', solo: 'plan_general' },
    ] },
    { titulo: 'Configurar', tipo: 'configurar', pantallas: [
      { id: 'plan', nombre: 'Plan contable', icono: ListTree, ruta: 'ajustes/plan', segun: true },
      { id: 'sitio', nombre: 'Qué va a cada sitio', icono: Signpost, ruta: 'ajustes/plan/que-va-a-cada-sitio', solo: 'plan_general', segun: true },
      { id: 'series', nombre: 'Series', icono: Hash, ruta: 'ajustes/series', solo: 'plan_general', segun: true },
      { id: 'parametros', nombre: 'Parámetros', icono: SlidersHorizontal, ruta: 'ajustes/parametros', solo: 'plan_general', segun: true },
      { id: 'estInmovilizado', nombre: 'Inmovilizado', icono: Armchair, ruta: 'estimacion/inmovilizado', solo: 'estimacion' },
      { id: 'estTrabajadores', nombre: 'Trabajadores', icono: IdCard, ruta: 'estimacion/trabajadores', solo: 'estimacion', segun: true },
      { id: 'estGruposIngresos', nombre: 'Grupos de ingresos', icono: FolderPlus, ruta: 'estimacion/grupos-ingresos', solo: 'estimacion', segun: true },
      { id: 'estGruposGastos', nombre: 'Grupos de gastos', icono: FolderMinus, ruta: 'estimacion/grupos-gastos', solo: 'estimacion', segun: true },
      { id: 'analitica', nombre: 'Analítica', icono: ChartNetwork, ruta: 'ajustes/analitica', solo: 'plan_general' },
    ] },
  ], faltan: {
    siempre: ['Bloquear movimientos', 'Bienes usados'],
    plan_general: [
      'Proponer', 'Amortizar', 'Libros', 'Actas', 'Asientos predefinidos', 'Reparto del resultado', 'Asiento del impuesto de sociedades',
      'Borrado de asientos', 'Renumerar', 'Cambio de subcuentas', 'Búsqueda de errores', 'Facturas duplicadas', 'Punteo', 'Traspasos',
      'Consolidación', 'Existencias', 'Inmovilizado', 'Grupos 8 y 9', 'Conceptos', 'Divisas', 'Ingresos y gastos reconocidos', 'Otros planes',
      'Gráficas', 'Análisis financiero',
    ],
    estimacion: ['Estimación de ventas'],
  } },
  { id: 'facturas', nombre: 'Facturas', icono: ReceiptText, de: 'empresa', tarjetas: [
    { titulo: 'Ventas', tipo: 'trabajar', pantallas: [
      { id: 'resumenFacturas', nombre: 'Resumen de facturas', corto: 'Resumen', icono: LayoutDashboard, ruta: 'inicio/resumen/facturas' },
      { id: 'emitidas', nombre: 'Facturas emitidas', icono: FileUp, ruta: 'ventas/facturas', salidas: 'todas' },
      { id: 'nuevaVenta', nombre: 'Hacer una factura', icono: FilePlus, ruta: 'ventas/facturas/nueva' },
      { id: 'emitidaAMano', nombre: 'Apuntar una emitida', icono: Pencil, ruta: 'ventas/facturas/a-mano', segun: true },
      { id: 'estExpedidas', nombre: 'Facturas expedidas del libro', icono: FileUp, ruta: 'estimacion/facturas-expedidas', solo: 'estimacion' },
      { id: 'estOtrosIngresos', nombre: 'Otros ingresos', icono: CirclePlus, ruta: 'estimacion/otros-ingresos', solo: 'estimacion', segun: true },
      { id: 'liquidaciones', nombre: 'Liquidaciones', icono: Handshake, ruta: 'ventas/liquidaciones', segun: true },
      { id: 'ventasDia', nombre: 'Ventas del día', icono: ShoppingBag, ruta: 'ventas/cierres', segun: true },
      { id: 'verifactu', nombre: 'Verifactu', icono: QrCode, ruta: 'ajustes/verifactu', segun: true },
    ] },
    { titulo: 'Compras', tipo: 'trabajar', pantallas: [
      { id: 'recibidas', nombre: 'Facturas recibidas', icono: FileDown, ruta: 'documentos', salidas: 'todas', solo: 'plan_general', cuenta: ['recibidas', 'aclarar'] },
      // AUT2 · Un autónomo de libros tiene UNA pantalla de recibidas, la del libro, con la cuenta de lo que falta por guardar.
      { id: 'estRecibidas', nombre: 'Facturas recibidas', icono: FileDown, ruta: 'estimacion/facturas-recibidas', solo: 'estimacion', cuenta: ['recibidas', 'aclarar'] },
      { id: 'recibidaAMano', nombre: 'Apuntar una recibida', icono: Pencil, ruta: 'documentos/nueva', segun: true },
      { id: 'recepciones', nombre: 'Recepciones del local', icono: PackageCheck, ruta: 'compras', segun: true, cuenta: ['compras'] },
      { id: 'mirar', nombre: 'Recibidas por mirar', icono: Eye, ruta: 'documentos?ver=por-revisar', salidas: 'todas', solo: 'plan_general', segun: true, saleCon: 'compras', cuenta: ['recibidas'] },
      { id: 'estOtrosGastos', nombre: 'Otros gastos', icono: CircleMinus, ruta: 'estimacion/otros-gastos', solo: 'estimacion', segun: true },
      { id: 'repartidores', nombre: 'Repartidores', icono: Bike, ruta: 'compras/repartidores', segun: true },
    ] },
    { titulo: 'Cobros y pagos', tipo: 'dinero', pantallas: [
      { id: 'finanzasCobros', nombre: 'Cobros', icono: ArrowDownToLine, ruta: 'ventas/cobros', segun: true },
      { id: 'pagos', nombre: 'Pagos', icono: ArrowUpFromLine, ruta: 'compras/pagos', segun: true },
      { id: 'remesas', nombre: 'Remesas', icono: PackageCheck, ruta: 'compras/pagos/remesas' },
    ] },
    { titulo: 'Con quién', tipo: 'consultar', pantallas: [
      { id: 'terceros', nombre: 'Clientes y proveedores', icono: Contact, ruta: 'clientes-y-proveedores', formas: [{ nombre: 'clientes', ruta: 'clientes-y-proveedores?ver=clientes' }, { nombre: 'proveedores', ruta: 'clientes-y-proveedores?ver=proveedores' }] },
      { id: 'plataformas', nombre: 'Plataformas', icono: Smartphone, ruta: 'clientes-y-proveedores?ver=plataformas', segun: true },
      { id: 'sociosMarca', nombre: 'Socios de marca', icono: Award, ruta: 'clientes-y-proveedores?ver=socios', segun: true },
    ] },
  ], faltan: {
    siempre: ['Previsión'],
  } },
  { id: 'bancos', nombre: 'Bancos', icono: Landmark, de: 'empresa', tarjetas: [
    { titulo: 'Movimientos', tipo: 'trabajar', pantallas: [
      { id: 'casar', nombre: 'Casar movimientos', icono: LinkIcono, ruta: 'bancos/conciliar', solo: 'plan_general', cuenta: ['bancos'] },
      { id: 'estBanco', nombre: 'Revisar el banco', icono: ListChecks, ruta: 'estimacion/revisar-el-banco', solo: 'estimacion', segun: true },
      { id: 'sinJustificante', nombre: 'Sin justificante', icono: FileQuestionMark, ruta: 'bancos/sin-justificante', segun: true },
      { id: 'conciliados', nombre: 'Ya casados', icono: CircleCheck, ruta: 'bancos/movimientos?ver=casados', segun: true },
    ] },
    { titulo: 'Cuentas', tipo: 'dinero', pantallas: [
      { id: 'cuentas', nombre: 'Resumen del banco', icono: Landmark, ruta: 'bancos' },
      { id: 'cuentasBanco', nombre: 'Cuentas y conexión', icono: CreditCard, ruta: 'bancos/cuentas', segun: true },
      { id: 'finanzasImportar', nombre: 'Subir extracto', icono: FileSpreadsheet, ruta: 'bancos/subir' },
      { id: 'prestamos', nombre: 'Préstamos', icono: HandCoins, ruta: 'bancos/prestamos', segun: true },
    ] },
    { titulo: 'Automático', tipo: 'revisar', pantallas: [
      { id: 'reglas', nombre: 'Reglas del banco', icono: WandSparkles, ruta: 'bancos/reglas', segun: true },
      { id: 'hecho', nombre: 'Hecho solo en el banco', icono: Sparkles, ruta: 'bancos/hecho', segun: true },
    ] },
  ] },
  { id: 'impuestos', nombre: 'Impuestos', icono: Stamp, de: 'empresa', interruptor: 'conta_impuestos', tarjetas: [
    { titulo: 'Trimestre', tipo: 'impuestos', pantallas: [
      { id: 'resumenImpuestos', nombre: 'Resumen de impuestos', corto: 'Resumen', icono: LayoutDashboard, ruta: 'inicio/resumen/impuestos' },
      { id: 'trimestre', nombre: 'Este trimestre', icono: CalendarDays, ruta: 'impuestos/trimestre', segun: true },
      { id: 'm303', nombre: 'IVA', numero: '303', ruta: 'impuestos/trimestre?de=modelos' },
      { id: 'm111', nombre: 'Retenciones', numero: '111', ruta: 'impuestos/trimestre?de=modelos' },
      { id: 'm115', nombre: 'Alquileres', numero: '115', ruta: 'impuestos/trimestre?de=modelos' },
      { id: 'm349', nombre: 'Operaciones con la UE', numero: '349', ruta: 'impuestos/ue349/actual/actual' },
      { id: 'm130', nombre: 'IRPF', numero: '130', ruta: 'estimacion/modelo-130', solo: 'estimacion', segun: true },
      { id: 'm131', nombre: 'IRPF en módulos', numero: '131', ruta: 'estimacion/modelo-131', solo: 'estimacion', segun: true },
      { id: 'ajustes130', nombre: 'Existencias y ajustes del 130', icono: Boxes, ruta: 'estimacion/ajustes-130', solo: 'estimacion', segun: true },
    ] },
    { titulo: 'Año', tipo: 'impuestos', pantallas: [
      { id: 'm390', nombre: 'IVA anual', numero: '390', ruta: 'impuestos/anual/actual/390' },
      { id: 'm190', nombre: 'Resumen de retenciones', numero: '190', ruta: 'impuestos/anual/actual/190' },
      { id: 'm180', nombre: 'Alquileres del año', numero: '180', ruta: 'impuestos/anual/actual/180' },
      { id: 'm347', nombre: 'Terceros', numero: '347', ruta: 'impuestos/anual/actual/347' },
      { id: 'm200', nombre: 'Sociedades', numero: '200', ruta: 'impuestos/sociedades', segun: true },
      { id: 'estRenta', nombre: 'Rendimiento para la Renta', icono: PiggyBank, ruta: 'estimacion/renta', solo: 'estimacion', segun: true },
    ] },
    { titulo: 'Seguimiento', tipo: 'consultar', pantallas: [
      { id: 'calendario', nombre: 'Calendario', icono: Calendar, ruta: 'impuestos' },
      { id: 'presentados', nombre: 'Presentados', icono: MailCheck, ruta: 'impuestos/presentados', segun: true },
      { id: 'certificadosHacienda', nombre: 'Certificados de Hacienda', icono: BadgeCheck, ruta: 'impuestos/certificados', segun: true },
    ] },
  ] },
  // Lo de Laboral, por apartados y con lo que falta en su sitio, está en menuLaboral.ts. Se pinta como las demás áreas.
  { id: 'personal', nombre: 'Laboral', icono: IdCard, de: 'empresa', interruptor: 'conta_laboral', tarjetas: TARJETAS_LABORAL },
  { id: 'documentos', nombre: 'Documentos', icono: Folder, de: 'empresa', tarjetas: [
    { titulo: 'Lo que llega', tipo: 'trabajar', pantallas: [
      { id: 'documentos', nombre: 'Documentos', icono: FolderOpen, ruta: 'inicio/documentos' },
      { id: 'esperas', nombre: 'Qué esperas', icono: Inbox, ruta: 'inicio/documentos/que-esperas' },
    ] },
    { titulo: 'ERP10 y Diez', tipo: 'configurar', pantallas: [
      { id: 'traerErp10', nombre: 'Traer de ERP10', icono: Download, ruta: 'libros/diario/traer-erp10', solo: 'plan_general', segun: true },
      { id: 'estTraerErp10', nombre: 'Traer facturas de ERP10', icono: Download, ruta: 'estimacion/facturas-recibidas?traer=1', solo: 'estimacion', segun: true },
      { id: 'diez', nombre: 'Pendientes de Diez', icono: ClipboardList, ruta: 'libros/diario/pendientes-diez', segun: true },
      { id: 'salidaErp10', nombre: 'Salida a ERP10', icono: Upload, ruta: 'libros/cierre/salida-erp10', segun: true, cuenta: ['erp10'] },
      { id: 'cuadreErp10', nombre: 'Cuadre con ERP10', icono: EqualApproximately, ruta: 'libros/cierre/cuadre-erp10', segun: true },
    ] },
  ], faltan: {
    siempre: ['Firmas'],
  } },
  { id: 'ajustes', nombre: 'Ajustes', icono: Settings, de: 'empresa', tarjetas: [
    { titulo: 'La empresa', tipo: 'configurar', conSoloCrm: true, pantallas: [
      { id: 'empresa', nombre: 'Datos de la empresa', icono: Building2, ruta: 'ajustes/empresa' },
      { id: 'socios', nombre: 'Socios y cargos', icono: Users, ruta: 'ajustes/socios', segun: true },
      { id: 'ejercicio', nombre: 'Ejercicio', icono: Calendar, ruta: 'ajustes/ejercicio', segun: true },
      { id: 'certificadosAccesos', nombre: 'Certificados y accesos', icono: KeyRound, ruta: 'ajustes/certificados', segun: true },
      { id: 'ajustesUsuarios', nombre: 'Usuarios de la empresa', icono: UserCog, ruta: 'ajustes/personas', segun: true },
    ] },
    { titulo: 'Contabilidad e impuestos', tipo: 'configurar', pantallas: [
      { id: 'automatizacion', nombre: 'Automatización', icono: Waypoints, ruta: 'ajustes/automatizacion' },
      { id: 'tusImpuestos', nombre: 'Tus impuestos', icono: Stamp, ruta: 'ajustes/impuestos' },
      { id: 'tablas', nombre: 'Tablas de IVA y retención', icono: Table2, ruta: 'ajustes/tablas', segun: true },
      { id: 'numeracion', nombre: 'Numeración', icono: Hash, ruta: 'ajustes/tablas/numeracion', segun: true },
      { id: 'apuntarSolo', nombre: 'Apuntar solo lo seguro', icono: WandSparkles, ruta: 'ajustes/apuntar-solo', segun: true },
    ] },
    { titulo: 'Cobros y facturas', tipo: 'configurar', pantallas: [
      { id: 'ajustesCobros', nombre: 'Ajustes de cobros', icono: Wallet, ruta: 'ajustes/cobros', segun: true },
      { id: 'formasPago', nombre: 'Formas de pago y TPV', icono: CreditCard, ruta: 'ajustes/pagos', segun: true },
      { id: 'ventasPorDia', nombre: 'Ventas por día', icono: CalendarDays, ruta: 'ajustes/ventas-por-dia', segun: true },
      { id: 'correoFacturas', nombre: 'Correo de facturas', icono: Mail, ruta: 'ajustes/correo-facturas', segun: true },
    ] },
    { titulo: 'Avisos y aspecto', deLaPersona: true, conSoloCrm: true, tipo: 'configurar', pantallas: [
      { id: 'avisos', nombre: 'Avisos', icono: BellRing, ruta: 'ajustes/avisos', segun: true },
      { id: 'color', nombre: 'Color del programa', icono: Palette, ruta: 'ajustes/color' },
    ] },
  ] },
]

/** De qué área es cada zona de direcciones cuando la pantalla abierta no está en el menú (una ficha, un detalle). */
export const ZONAS: Readonly<Record<string, string>> = {
  crm: 'crm', despacho: 'clientes', administracion: 'despacho', 'ventas/clientes-y-cuotas': 'despacho', renta: 'clientes',
  libros: 'contabilidad', 'informe-del-grupo': 'contabilidad', plan: 'contabilidad', estimacion: 'contabilidad', listados: 'contabilidad',
  ventas: 'facturas', compras: 'facturas', facturacion: 'facturas', documentos: 'facturas', 'clientes-y-proveedores': 'facturas',
  bancos: 'bancos', impuestos: 'impuestos', laboral: 'personal', 'inicio/documentos': 'documentos', ajustes: 'ajustes',
}

/** Pantallas que ya no están en el menú y a qué otra pasan las favoritas que las guardaban (31/12, Julio). */
export const ALIAS_DE_PANTALLAS: Readonly<Record<string, string>> = { ficha: 'clientes' }

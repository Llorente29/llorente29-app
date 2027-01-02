// src/modules/conta/menu/menuLaboral.ts
//
// ASP1 (27/12) · Lo que hay en Laboral: apartados y, dentro, grupos, con la agrupación que aprobó Julio. Aquí están TODAS las
// funciones, hechas o no: la que lleva `pantalla` abre su pantalla; la que no, sale en gris y dice «Todavía no»
// (laboral/llega/:que). Se pinta con el menú de todos (MarcoMenu.tsx): cada grupo es una tarjeta del panel, y sus pantallas,
// las vecinas de arriba. Para hacer una función: se le pone su `pantalla`. Los `id` de las pantallas no se cambian.

import {
  AlarmClock, ArrowLeftRight, Banknote, Building2, CalendarClock, CalendarRange, Clock, Copy, DoorOpen, FileClock, GraduationCap, Hand, LayoutDashboard, ListChecks, Sigma, UserRound,
  History, Hourglass, MapPin, NotebookPen, Radio, ScrollText, SearchCheck, Send, Smartphone, Tablet, TreePalm, UserPlus, Users, UsersRound,
} from 'lucide-react'
import { CONTA } from '@/config/navegacion'
import type { Pantalla, Tarjeta, TipoTarjeta } from './datosMenu'

export interface FuncionLaboral {
  nombre: string
  /** La pantalla que ya lo hace. Sin ella, aún no está. */
  pantalla?: Pantalla
  /** La dirección de «Todavía no»: `laboral/llega/<llega>`. Solo sin pantalla. */
  llega?: string
  /** Lo que se dice en «Todavía no», si hay algo más que decir. */
  nota?: string
}
export interface GrupoLaboral { titulo: string; tipo: TipoTarjeta; funciones: readonly FuncionLaboral[] }
export interface ApartadoLaboral { nombre: string; grupos: readonly GrupoLaboral[] }

const slug = (texto: string): string => texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
type SinHacer = string | { nombre: string; llega?: string; nota?: string }
type Entrada = SinHacer | { pantalla: Pantalla; corto?: string }
/** Un grupo: las pantallas, con su nombre (o uno más corto para su tarjeta); lo que falta, por su nombre. */
function grupo(apartado: string, titulo: string, tipo: TipoTarjeta, entradas: readonly Entrada[]): GrupoLaboral {
  return { titulo, tipo, funciones: entradas.map((x): FuncionLaboral => {
    if (typeof x !== 'string' && 'pantalla' in x) return { nombre: x.corto ?? x.pantalla.nombre, pantalla: x.pantalla }
    const f = typeof x === 'string' ? { nombre: x } : x
    return { ...f, llega: f.llega ?? slug(`${apartado} ${titulo} ${f.nombre}`) }
  }) }
}
/** `tipo`: el color de sus tarjetas; un grupo que es de otra cosa dice el suyo. */
function apartado(nombre: string, tipo: TipoTarjeta, grupos: readonly (readonly [string, readonly Entrada[], TipoTarjeta?])[]): ApartadoLaboral {
  return { nombre, grupos: grupos.map(([titulo, xs, suyo]) => grupo(nombre, titulo, suyo ?? tipo, xs)) }
}

export const MENU_LABORAL: readonly ApartadoLaboral[] = [
  apartado('Plantilla', 'consultar', [
    ['Personas', [
      { corto: 'Resumen', pantalla: { id: 'resumenLaboral', nombre: 'Resumen de laboral', icono: LayoutDashboard, ruta: 'inicio/resumen/laboral' } },
      { pantalla: { id: 'laboralEquipo', nombre: 'Trabajadores', icono: Users, ruta: 'laboral' } },
      'Lista a medida',
      // LAB9a · Los vencimientos de contratos de todas las empresas, con su número (pasado o a 7 días).
      { pantalla: { id: 'laboralVencimientos', nombre: 'Contratos que vencen', icono: CalendarClock, ruta: 'laboral/vencimientos', segun: true, cuenta: ['vencimientos'] } },
      // LAB3a · En un despacho: la gente de todos sus clientes (no solo de la empresa abierta).
      { corto: 'De todos los clientes', pantalla: { id: 'laboralTodas', nombre: 'Trabajadores de todos los clientes', icono: UsersRound, ruta: 'laboral/empresas', solo: 'asesoria', segun: true } },
      // ALT1b · Dar de alta a un trabajador (formulario entero).
      { pantalla: { id: 'laboralAlta', nombre: 'Dar de alta', icono: UserPlus, ruta: 'laboral/alta', segun: true } },
    ]],
    ['Empresas', [
      { pantalla: { id: 'laboralEmpresa', nombre: 'Ficha de empresa', icono: Building2, ruta: 'laboral/empresa', segun: true, saleCon: 'laboral/centros' } },
      'Todas las empresas', 'Calendario de empresa',
      { pantalla: { id: 'centros', nombre: 'Centros de trabajo', icono: MapPin, ruta: 'laboral/centros', segun: true } },
    ], 'configurar'],
    ['Convenios y categorías', [
      { pantalla: { id: 'laboralConvenios', nombre: 'Convenios', icono: ScrollText, ruta: 'laboral/convenios', segun: true } },
      { nombre: 'Categorías', llega: 'contrato', nota: 'Las categorías y sueldos de cada convenio se ven dentro de Convenios. La lista suelta de categorías todavía no está.' },
      'Lista de categorías',
    ], 'configurar'],
    ['Profesionales', ['Fichas de profesionales', 'Lista de profesionales']],
    ['Tablas de cálculo', ['Conceptos de nómina', 'Fórmulas', 'Tipos de cotización', 'Mejoras por baja', 'Puestos', 'Calendarios', 'Cláusulas'], 'configurar'],
    ['Consulta', ['Agenda', 'Normativa']],
    ['Portal y formación', [
      { pantalla: { id: 'portal', nombre: 'Portal del empleado', icono: Smartphone, ruta: 'laboral/portal', segun: true } },
      { pantalla: { id: 'formacion', nombre: 'Formación', icono: GraduationCap, ruta: 'laboral/formacion', segun: true } },
    ], 'trabajar'],
  ]),
  apartado('Nóminas', 'trabajar', [
    ['Nómina del mes', [
      { corto: 'Abrir una nómina', pantalla: { id: 'nominas', nombre: 'Nóminas', icono: Banknote, ruta: 'laboral/nominas', segun: true, dentro: ['laboral/nominas-pdf'] } },
      { nombre: 'Calcular todas', llega: 'nominasSumied', nota: 'Sumied ya calcula las nóminas de cada mes, de prueba: están en «Abrir una nómina». Las que se pagan y se presentan las sigue haciendo la gestoría.' },
      'Sacar los recibos',
      { pantalla: { id: 'nominasVa', nombre: 'Cómo va el mes', icono: ListChecks, ruta: 'laboral/nominas-va', segun: true, saleCon: 'laboral/nominas' } },
      { pantalla: { id: 'nominasResumen', nombre: 'Resumen del mes', icono: Sigma, ruta: 'laboral/nominas-resumen', segun: true, saleCon: 'laboral/nominas' } },
      { pantalla: { id: 'nominasTrabajador', nombre: 'De un trabajador', icono: UserRound, ruta: 'laboral/nominas-trabajador', segun: true, saleCon: 'laboral/nominas' } },
    ]],
    ['Pagas extra', ['Abrir una paga', 'Calcular todas', 'Sacar los recibos', 'Cómo van las pagas', 'Resumen de pagas', 'De un trabajador']],
    ['Atrasos', ['Calcularlos solos', 'Ponerlos a mano', 'Sacar los recibos', 'Lista de atrasos', 'De un trabajador']],
    ['Tras un despido', ['Salarios de tramitación'], 'revisar'],
    ['Pagar', ['Remesa del mes', 'Remesa a mano'], 'dinero'],
    ['Totales', [
      { corto: 'Del año', pantalla: { id: 'nominasTotal', nombre: 'Totales del año', icono: Sigma, ruta: 'laboral/nominas-total', segun: true, saleCon: 'laboral/nominas' } },
      { corto: 'Con detalle', pantalla: { id: 'nominasTotalDetalle', nombre: 'Totales con detalle', icono: ListChecks, ruta: 'laboral/nominas-total-detalle', segun: true, saleCon: 'laboral/nominas' } },
      { corto: 'A medida', pantalla: { id: 'nominasTotalMedida', nombre: 'Totales a medida', icono: ListChecks, ruta: 'laboral/nominas-total-medida', segun: true, saleCon: 'laboral/nominas' } },
    ], 'consultar'],
  ]),
  apartado('Variables y ausencias', 'trabajar', [
    ['Variables de nómina', ['De un trabajador', 'De la empresa', 'Por concepto', 'Lista']],
    ['Ausencias', [
      { pantalla: { id: 'ausencias', nombre: 'Vacaciones', icono: TreePalm, ruta: 'laboral/solicitudes', segun: true } },
      'Anotar', 'Resumen',
    ]],
    ['Bajas médicas', ['Bajas y altas', 'Partes', 'Avisos (FIE)', 'Resumen'], 'revisar'],
    ['ERTE y ERE', ['Abrir expediente', 'Modificarlo', 'Exoneraciones', 'Comunicar en XML', 'Lista'], 'configurar'],
    ['Embargos', ['Abrir', 'Organismos', 'Pagos', 'Estado'], 'dinero'],
    ['Huelgas', ['Convocatorias', 'Lista'], 'consultar'],
    ['Anticipos', ['Abrir'], 'dinero'],
  ]),
  apartado('Jornada', 'trabajar', [
    ['Horas', [
      { pantalla: { id: 'ahora', nombre: 'Ahora mismo', icono: Radio, ruta: 'laboral/ahora-mismo', segun: true } },
      { pantalla: { id: 'fichajesPorRevisar', nombre: 'Para revisar', icono: SearchCheck, ruta: 'laboral/para-revisar', segun: true } },
      { pantalla: { id: 'control', nombre: 'Control horario', icono: Clock, ruta: 'laboral/control-horario', segun: true } },
      { pantalla: { id: 'bolsa', nombre: 'Bolsa de horas', icono: Hourglass, ruta: 'laboral/bolsa-horas', segun: true } },
      'De un día', 'De un mes',
    ]],
    ['Turnos', [
      { pantalla: { id: 'cuadrante', nombre: 'Cuadrante', icono: CalendarRange, ruta: 'laboral/calendario', segun: true } },
      { pantalla: { id: 'cambios', nombre: 'Cambios', icono: ArrowLeftRight, ruta: 'laboral/cambios', segun: true } },
      { pantalla: { id: 'turnosTipo', nombre: 'Turnos tipo', icono: Copy, ruta: 'laboral/plantilla-turnos', segun: true } },
      { pantalla: { id: 'disponibilidad', nombre: 'Disponibilidad', icono: Hand, ruta: 'laboral/disponibilidad', segun: true } },
      { pantalla: { id: 'abiertos', nombre: 'Turnos abiertos', icono: DoorOpen, ruta: 'laboral/turnos-abiertos', segun: true } },
      { pantalla: { id: 'horasContrato', nombre: 'Horas y contrato', icono: FileClock, ruta: 'laboral/plantilla', segun: true } },
    ]],
    ['Hojas de firma', [
      { pantalla: { id: 'registro', nombre: 'Registro', icono: NotebookPen, ruta: 'laboral/registro-jornada', segun: true } },
      'Hojas del mes', 'Modelos de hoja', 'Lista de horas',
    ], 'consultar'],
    ['Reloj de fichar', [
      { pantalla: { id: 'kiosko', nombre: 'Fichar en una tablet', icono: Tablet, ruta: 'laboral/kiosko', segun: true } },
      { pantalla: { id: 'recordatorios', nombre: 'Recordatorios de fichaje', icono: AlarmClock, ruta: 'laboral/recordatorios-fichaje', segun: true } },
      'Traer los fichajes', 'Quién ficha', 'Formato del fichero',
    ], 'configurar'],
    ['Ajustes', ['Reglas de jornada'], 'configurar'],
  ]),
  apartado('Seguros sociales', 'dinero', [
    ['Liquidación del mes', [
      { nombre: 'Mandar las bases', llega: 'seguros', nota: 'Los seguros sociales de cada mes, cuadrados con las nóminas, listos para presentar.' },
      'Confirmar', 'Cuenta de cargo', 'Recibo (RLC)', 'Relación (RNT)',
    ]],
    ['Fuera de plazo o aparte', ['Atrasos', 'Salarios de tramitación', 'Otras liquidaciones']],
    ['Personas', ['Altas y bajas en bloque', 'Días de prácticas', 'Planes de pensiones'], 'consultar'],
    ['Ficheros', [
      'Abrir SILTRA',
      // A1 · La bandeja de lo que va a la Seguridad Social y al SEPE, con sus estados.
      { pantalla: { id: 'laboralEnvios', nombre: 'Control de envíos', icono: Send, ruta: 'laboral/envios', segun: true } },
      'Corregir un fichero', 'Corregir un CRA',
    ], 'configurar'],
  ]),
  apartado('Trámites', 'trabajar', [
    ['Contratos', [
      { nombre: 'Comunicar al SEPE', llega: 'sepe', nota: 'Las comunicaciones al SEPE (contratos y altas) desde la ficha de cada persona.' },
      'Formación bonificada',
    ]],
    ['Fijos discontinuos', ['Llamamientos', 'Periodos trabajados']],
    ['Borradores del mes', ['Liquidación (DCL)', 'Relación (RNT)'], 'consultar'],
    ['Borradores de atrasos', ['Liquidación (DCL)', 'Relación (RNT)'], 'consultar'],
    ['Liquidación complementaria', ['Anotar', 'Lista'], 'dinero'],
    ['Prácticas', ['Comunicar los días']],
  ]),
  apartado('IRPF', 'impuestos', [
    ['Retención', ['Calcular el tipo', 'Modelo 145', 'Avisos del traspaso']],
    ['Certificados', ['De trabajadores', 'De profesionales', 'Declaración jurada']],
  ]),
  apartado('Informes', 'consultar', [
    ['Costes y pagos', ['Coste previsto', 'Resumen de pagos', 'Cheques']],
    ['Plantilla', ['Vacaciones', 'Edades', 'Altas y bajas por empresa', 'Altas y bajas por persona']],
    ['Igualdad y estadística', ['Registro retributivo', 'Personal asalariado']],
    ['Cartas y modelos', ['Cartas de preaviso', 'Fundación Laboral (FLC)', 'GEROA', 'VidaCaixa']],
  ]),
  apartado('Herramientas', 'configurar', [
    ['Subidas de sueldo', ['Por convenio', 'Por trabajador']],
    ['Traer datos', [
      // LAB1 · El importador del historial de Cegid (tanda 1: solo las cabeceras).
      { corto: 'Historial', pantalla: { id: 'laboralImportar', nombre: 'Importar historial', icono: History, ruta: 'laboral/importar-historial', segun: true } },
      'Trabajadores', 'Nóminas, totales', 'Nóminas, conceptos', 'Leer ficheros',
    ], 'trabajar'],
    ['Enviar', ['Certificados en bloque', 'Estado en Contrat@', 'Envío de datos'], 'trabajar'],
    ['Revisar y corregir', ['Comprobar los NIF', 'Cambiar códigos', 'Borrar datos', 'Permisos y seguridad'], 'revisar'],
    ['Ajustes', ['Ajustes de Laboral']],
  ]),
]

/** La dirección de una función, relativa a contabilidad. */
export const rutaDeFuncion = (f: FuncionLaboral): string => f.pantalla?.ruta ?? `${CONTA.rutas.laboral}/llega/${f.llega}`

const TODAS = MENU_LABORAL.flatMap((a) => a.grupos.flatMap((g) => g.funciones.map((funcion) => ({ apartado: a, grupo: g, funcion }))))
/** La función sin hacer de `laboral/llega/:que`. */
export const funcionQueLlega = (que: string) => TODAS.find((x) => x.funcion.llega === que)

/** Las tarjetas del área: una por grupo, en su apartado, con las pantallas que ya existen y, en gris, lo que falta. */
export const TARJETAS_LABORAL: readonly Tarjeta[] = MENU_LABORAL.flatMap((a) => a.grupos.map((g) => ({
  titulo: g.titulo, tipo: g.tipo, apartado: a.nombre,
  pantallas: g.funciones.flatMap((f) => (f.pantalla ? [f.nombre === f.pantalla.nombre ? f.pantalla : { ...f.pantalla, corto: f.nombre }] : [])),
  sinHacer: g.funciones.filter((f) => !f.pantalla).map((f) => ({ nombre: f.nombre, ruta: rutaDeFuncion(f) })),
})))

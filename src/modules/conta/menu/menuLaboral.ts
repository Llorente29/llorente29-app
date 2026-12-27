// src/modules/conta/menu/menuLaboral.ts
//
// ASP1 (27/12, maqueta aprobada) · El menú de Laboral, propio de Sumied: apartados en una línea y, debajo, los grupos en
// columnas. Aquí están TODAS las funciones, hechas o no: la que lleva `pantalla` abre su pantalla; la que no, sale en gris
// y dice «Todavía no» (laboral/llega/:que). De aquí salen también las tarjetas del área «Laboral» (panel, favoritas,
// «Buscar todo»). Para hacer una función: se le pone su `pantalla`. Los `id` de las pantallas no se cambian.

import {
  AlarmClock, ArrowLeftRight, Banknote, CalendarClock, CalendarRange, Clock, Copy, DoorOpen, FileClock, GraduationCap, Hand,
  History, Hourglass, MapPin, NotebookPen, Radio, SearchCheck, Smartphone, Tablet, TreePalm, UserPlus, Users, UsersRound,
} from 'lucide-react'
import { CONTA } from '@/config/navegacion'
import type { Pantalla, TipoTarjeta } from './datosMenu'

export interface FuncionLaboral {
  nombre: string
  /** La pantalla que ya lo hace. Sin ella, aún no está. */
  pantalla?: Pantalla
  /** La dirección de «Todavía no»: `laboral/llega/<llega>`. Solo sin pantalla. */
  llega?: string
  /** Lo que se dice en «Todavía no», si hay algo más que decir. */
  nota?: string
}
export interface GrupoLaboral { titulo: string; funciones: readonly FuncionLaboral[] }
export interface ApartadoLaboral { id: string; nombre: string; tipo: TipoTarjeta; grupos: readonly GrupoLaboral[] }

const slug = (texto: string): string => texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
type SinHacer = string | { nombre: string; llega?: string; nota?: string }
type Entrada = SinHacer | { pantalla: Pantalla; corto?: string }
/** Un grupo: las pantallas, con su nombre (o uno más corto para la banda); lo que falta, por su nombre. */
function grupo(apartado: string, titulo: string, entradas: readonly Entrada[]): GrupoLaboral {
  return { titulo, funciones: entradas.map((x): FuncionLaboral => {
    if (typeof x !== 'string' && 'pantalla' in x) return { nombre: x.corto ?? x.pantalla.nombre, pantalla: x.pantalla }
    const f = typeof x === 'string' ? { nombre: x } : x
    return { ...f, llega: f.llega ?? slug(`${apartado} ${titulo} ${f.nombre}`) }
  }) }
}
function apartado(nombre: string, tipo: TipoTarjeta, grupos: readonly (readonly [string, readonly Entrada[]])[]): ApartadoLaboral {
  return { id: slug(nombre), nombre, tipo, grupos: grupos.map(([titulo, xs]) => grupo(nombre, titulo, xs)) }
}

export const MENU_LABORAL: readonly ApartadoLaboral[] = [
  apartado('Plantilla', 'consultar', [
    ['Personas', [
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
      { nombre: 'Ficha de empresa', nota: 'Los datos laborales de la empresa abierta están hoy en «Trabajadores».' },
      'Todas las empresas', 'Calendario de empresa',
      { pantalla: { id: 'centros', nombre: 'Centros de trabajo', icono: MapPin, ruta: 'laboral/centros', segun: true } },
    ]],
    ['Convenios y categorías', [
      { nombre: 'Convenios', llega: 'contrato', nota: 'El convenio de cada empresa y el contrato de cada persona, para que el registro de jornada y las nóminas sepan qué le toca.' },
      'Categorías', 'Lista de categorías',
    ]],
    ['Profesionales', ['Fichas de profesionales', 'Lista de profesionales']],
    ['Tablas de cálculo', ['Conceptos de nómina', 'Fórmulas', 'Tipos de cotización', 'Mejoras por baja', 'Puestos', 'Calendarios', 'Cláusulas']],
    ['Consulta', ['Agenda', 'Normativa']],
    ['Portal y formación', [
      { pantalla: { id: 'portal', nombre: 'Portal del empleado', icono: Smartphone, ruta: 'laboral/portal', segun: true } },
      { pantalla: { id: 'formacion', nombre: 'Formación', icono: GraduationCap, ruta: 'laboral/formacion', segun: true } },
    ]],
  ]),
  apartado('Nóminas', 'trabajar', [
    ['Nómina del mes', [
      { corto: 'Abrir una nómina', pantalla: { id: 'nominas', nombre: 'Nóminas', icono: Banknote, ruta: 'laboral/nominas', segun: true } },
      { nombre: 'Calcular todas', llega: 'nominasSumied', nota: 'Sumied ya calcula las nóminas de cada mes, de prueba: están en «Abrir una nómina». Las que se pagan y se presentan las sigue haciendo la gestoría.' },
      'Sacar los recibos', 'Cómo va el mes', 'Resumen del mes', 'De un trabajador',
    ]],
    ['Pagas extra', ['Abrir una paga', 'Calcular todas', 'Sacar los recibos', 'Cómo van las pagas', 'Resumen de pagas', 'De un trabajador']],
    ['Atrasos', ['Calcularlos solos', 'Ponerlos a mano', 'Sacar los recibos', 'Lista de atrasos', 'De un trabajador']],
    ['Tras un despido', ['Salarios de tramitación']],
    ['Pagar', ['Remesa del mes', 'Remesa a mano']],
    ['Totales', ['Del año', 'Con detalle', 'A medida']],
  ]),
  apartado('Variables y ausencias', 'revisar', [
    ['Variables de nómina', ['De un trabajador', 'De la empresa', 'Por concepto', 'Lista']],
    ['Ausencias', [
      { pantalla: { id: 'ausencias', nombre: 'Vacaciones', icono: TreePalm, ruta: 'laboral/solicitudes', segun: true } },
      'Anotar', 'Resumen',
    ]],
    ['Bajas médicas', ['Bajas y altas', 'Partes', 'Avisos (FIE)', 'Resumen']],
    ['ERTE y ERE', ['Abrir expediente', 'Modificarlo', 'Exoneraciones', 'Comunicar en XML', 'Lista']],
    ['Embargos', ['Abrir', 'Organismos', 'Pagos', 'Estado']],
    ['Huelgas', ['Convocatorias', 'Lista']],
    ['Anticipos', ['Abrir']],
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
    ]],
    ['Reloj de fichar', [
      { pantalla: { id: 'kiosko', nombre: 'Fichar en una tablet', icono: Tablet, ruta: 'laboral/kiosko', segun: true } },
      { pantalla: { id: 'recordatorios', nombre: 'Recordatorios de fichaje', icono: AlarmClock, ruta: 'laboral/recordatorios-fichaje', segun: true } },
      'Traer los fichajes', 'Quién ficha', 'Formato del fichero',
    ]],
    ['Ajustes', ['Reglas de jornada']],
  ]),
  apartado('Seguros sociales', 'dinero', [
    ['Liquidación del mes', [
      { nombre: 'Mandar las bases', llega: 'seguros', nota: 'Los seguros sociales de cada mes, cuadrados con las nóminas, listos para presentar.' },
      'Confirmar', 'Cuenta de cargo', 'Recibo (RLC)', 'Relación (RNT)',
    ]],
    ['Fuera de plazo o aparte', ['Atrasos', 'Salarios de tramitación', 'Otras liquidaciones']],
    ['Personas', ['Altas y bajas en bloque', 'Días de prácticas', 'Planes de pensiones']],
    ['Ficheros', ['Abrir SILTRA', 'Control de envíos', 'Corregir un fichero', 'Corregir un CRA']],
  ]),
  apartado('Trámites', 'configurar', [
    ['Contratos', [
      { nombre: 'Comunicar al SEPE', llega: 'sepe', nota: 'Las comunicaciones al SEPE (contratos y altas) desde la ficha de cada persona.' },
      'Formación bonificada',
    ]],
    ['Fijos discontinuos', ['Llamamientos', 'Periodos trabajados']],
    ['Borradores del mes', ['Liquidación (DCL)', 'Relación (RNT)']],
    ['Borradores de atrasos', ['Liquidación (DCL)', 'Relación (RNT)']],
    ['Liquidación complementaria', ['Anotar', 'Lista']],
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
    ]],
    ['Enviar', ['Certificados en bloque', 'Estado en Contrat@', 'Envío de datos']],
    ['Revisar y corregir', ['Comprobar los NIF', 'Cambiar códigos', 'Borrar datos', 'Permisos y seguridad']],
    ['Ajustes', ['Ajustes de Laboral']],
  ]),
]

/** La dirección de una función, relativa a contabilidad. */
export const rutaDeFuncion = (f: FuncionLaboral): string => f.pantalla?.ruta ?? `${CONTA.rutas.laboral}/llega/${f.llega}`

const TODAS = MENU_LABORAL.flatMap((a) => a.grupos.flatMap((g) => g.funciones.map((funcion) => ({ apartado: a, grupo: g, funcion }))))
/** La función sin hacer de `laboral/llega/:que`. */
export const funcionQueLlega = (que: string) => TODAS.find((x) => x.funcion.llega === que)

/** Las tarjetas del área: un apartado por tarjeta, con las pantallas que ya existen. */
export const TARJETAS_LABORAL = MENU_LABORAL.flatMap((a) => {
  const pantallas = a.grupos.flatMap((g) => g.funciones.flatMap((f) => (f.pantalla ? [f.pantalla] : [])))
  return pantallas.length ? [{ titulo: a.nombre, tipo: a.tipo, pantallas }] : []
})
/** Lo que aún no está, con su grupo para distinguir las que se llaman igual. */
export const FALTAN_LABORAL: readonly string[] = TODAS.filter((x) => !x.funcion.pantalla).map((x) => `${x.apartado.nombre} › ${x.grupo.titulo} › ${x.funcion.nombre}`)

/** En qué apartado cae lo que se mira: la función sin hacer de la dirección, o la pantalla abierta. */
export function apartadoDe(camino: string, pantallaId: string | null | undefined): string | null {
  const llega = camino.startsWith(`${CONTA.rutas.laboral}/llega/`) ? camino.slice(`${CONTA.rutas.laboral}/llega/`.length) : null
  const x = llega !== null ? funcionQueLlega(llega) : TODAS.find((t) => t.funcion.pantalla && t.funcion.pantalla.id === pantallaId)
  return x?.apartado.id ?? null
}

/**
 * La pantalla del menú que de verdad se está mirando. `actual` es la más cercana por dirección: bajo «laboral» cae todo lo
 * que no tiene la suya, así que solo vale si la dirección es la suya o es la ficha de un trabajador.
 */
export function pantallaMirada(camino: string, actual: Pantalla | null): string | null {
  if (camino === `${CONTA.rutas.laboral}/nominas-pdf`) return 'nominas'
  if (!actual) return null
  return camino === actual.ruta.split('?')[0] || camino.startsWith(`${CONTA.rutas.laboral}/persona/`) ? actual.id : null
}

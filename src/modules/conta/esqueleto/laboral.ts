// src/modules/conta/esqueleto/laboral.ts
//
// NAV1 · Las páginas de Laboral (LS1, 28/10/2026), mudadas tal cual desde esqueleto/productos.ts a un fichero hoja:
// las leen productos.ts (la barra de hoy) y el mapa (mapa/leidas.ts). Pasan a ser dueñas del mapa en NAV5, al retirar PRODUCTOS.
//
// LS1 · Laboral: todo lo de Folvy › Personal que vale para cualquier empresa, con «centro» en vez de «local» y sin hostelería;
// y lo que aún no existe, a la vista con «Llega en …» (Julio, 28/10).

import { CONTA } from '@/config/navegacion'
import type { NombreIcono } from '@/modules/conta/diseno/iconos'
import type { Pestana } from './productos'

const R = CONTA.rutas

/** LS1 · Una página de Laboral: su dirección es `laboral/<pagina>`, el mismo nombre que en Folvy › Personal. */
function lab(id: string, etiqueta: string, icono: NombreIcono, pagina: string, bloque?: string): Pestana {
  const ruta = pagina ? `${R.laboral}/${pagina}` : R.laboral
  return { id, etiqueta, icono, ruta, prefijos: pagina ? [ruta] : [R.laboral], ...(bloque ? { bloque } : {}) }
}

/** LS1 · Lo que aún no existe: sale en el menú y lleva a una página que lo dice. LAB3a · Sin meses: los de octubre caducaron. */
function llega(id: string, etiqueta: string, icono: NombreIcono): Pestana {
  const ruta = `${R.laboral}/llega/${id}`
  return { id, etiqueta, icono, ruta, prefijos: [ruta], bloque: 'Llega pronto', llega: 'En preparación' }
}

export const PESTANAS_LABORAL: Pestana[] = [
  // LAB3a · Solo en un despacho: los trabajadores de todos sus clientes. La primera, y por la que se entra desde la cinta.
  { ...lab('empresas', 'Todas las empresas', 'empresa', 'empresas'), solo: 'asesoria' },
  // LAB9a · Lo que vence en los contratos de todas las empresas.
  lab('vencimientos', 'Vencimientos', 'fecha', 'vencimientos'),
  // CNO1 · El código de ocupación de toda la plantilla, de todas las empresas.
  lab('cno', 'CNO de la plantilla', 'certificados', 'cno'),
  lab('equipo', 'Equipo', 'usuarios', ''),
  lab('alta', 'Dar de alta', 'nuevo', 'alta', 'Personas'),
  lab('ahora', 'Ahora mismo', 'vigilancia', 'ahora-mismo'),
  lab('revisar', 'Para revisar', 'revisar', 'para-revisar'),
  lab('control', 'Control horario', 'fecha', 'control-horario', 'Tiempo'),
  lab('registro', 'Registro de jornada', 'listados', 'registro-jornada', 'Tiempo'),
  lab('bolsa', 'Bolsa de horas', 'tesoreria', 'bolsa-horas', 'Tiempo'),
  lab('recordatorios', 'Recordatorios de fichaje', 'avisos', 'recordatorios-fichaje', 'Tiempo'),
  lab('kiosko', 'Fichar en una tablet', 'digitalizar', 'kiosko', 'Tiempo'),
  lab('cuadrante', 'Cuadrante', 'fecha', 'calendario', 'Turnos'),
  lab('turnosTipo', 'Turnos tipo', 'plantillas', 'plantilla-turnos', 'Turnos'),
  lab('disponibilidad', 'Disponibilidad', 'ok', 'disponibilidad', 'Turnos'),
  lab('abiertos', 'Turnos abiertos', 'nuevo', 'turnos-abiertos', 'Turnos'),
  lab('cambios', 'Cambios de turno', 'recurrentes', 'cambios', 'Turnos'),
  lab('plantilla', 'Horas y contrato', 'graficas', 'plantilla', 'Turnos'),
  lab('ausencias', 'Vacaciones y ausencias', 'fecha', 'solicitudes', 'Personas'),
  lab('formacion', 'Formación', 'certificados', 'formacion', 'Personas'),
  lab('nominas', 'Nóminas de la gestoría', 'facturas', 'nominas', 'Personas'),
  lab('centros', 'Centros de trabajo', 'empresa', 'centros', 'Personas'),
  lab('portal', 'Portal del empleado', 'clientes', 'portal', 'Personas'),
  // ASP7 · Los convenios del despacho y los de la biblioteca.
  lab('convenios', 'Convenios', 'documento', 'convenios', 'Personas'),
  lab('importar', 'Importar historial', 'importar', 'importar-historial', 'Personas'),
  llega('contrato', 'Contrato y convenio', 'documento'),
  llega('nominasSumied', 'Nóminas calculadas por Sumied', 'facturas'),
  llega('seguros', 'Seguros sociales', 'certificados'),
  llega('sepe', 'SEPE', 'presentados'),
]

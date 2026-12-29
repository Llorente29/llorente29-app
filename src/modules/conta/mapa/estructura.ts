// src/modules/conta/mapa/estructura.ts
//
// NAV1 · La estructura de la cinta: los módulos, sus pestañas y los títulos de sus grupos, en su orden (lo que era `MODULOS` de
// nucleo/mapa.ts sin los botones), y los grupos de Ajustes. Los botones no se escriben aquí: cada pantalla dice en
// mapa/pantallas.ts a qué módulo, pestaña y grupo pertenece (`en`), y vistas.ts lo junta. Una prueba exige que toda
// colocación apunte a algo de este fichero y que ningún grupo quede vacío. Núcleo puro, sin React.
//
// K02 · Contabilidad, Facturación, Impuestos, Personal, Administración y Despacho, y a la izquierda sus letras (nucleo/mapa.ts › LETRAS).

import { MARCA_CRM } from '@/modules/conta/crm/menu'
import { MARCA_RENTA } from '@/modules/conta/renta/menu'
import { PESTANAS_LABORAL } from '@/modules/conta/esqueleto/laboral'
import type { IconoNucleo } from '@/modules/conta/nucleo/iconos'
import type { Condicion, Interruptor } from './condiciones'
import type { IdModulo } from './tipos'

export interface EstructuraPestana { id: string; etiqueta: string; interruptor?: Interruptor; solo?: Condicion; grupos: string[] }
export interface EstructuraModulo {
  id: IdModulo; etiqueta: string; letra: string; nombreErp10: string; icono: IconoNucleo
  pestanas: EstructuraPestana[]
  interruptor?: Interruptor; oSi?: Condicion; soloAlguna?: Condicion[]
}

/** Laboral: una pestaña por bloque (Equipo, Tiempo, Turnos, Personas, Llega pronto): en una sola, sus 24 páginas no caben. */
export const GRUPO_DE_LABORAL = (bloque?: string): string => bloque ?? 'Equipo'
export const PESTANA_DE_LABORAL = (grupo: string): string => `laboral-${grupo.toLowerCase().replace(/\s+/g, '-')}`
function pestanasDeLaboral(): EstructuraPestana[] {
  const grupos: string[] = []
  for (const t of PESTANAS_LABORAL) { const g = GRUPO_DE_LABORAL(t.bloque); if (!grupos.includes(g)) grupos.push(g) }
  return grupos.map((g) => ({ id: PESTANA_DE_LABORAL(g), etiqueta: g, grupos: [g] }))
}

export const ESTRUCTURA: readonly EstructuraModulo[] = [
  {
    id: 'contabilidad', etiqueta: 'Contabilidad', letra: 'C', nombreErp10: 'Contabilidad', icono: 'contabilidad',
    // K13r · Las pestañas de ERP10, en su orden (maqueta 17d). Tesorería deja de ser pestaña: es un botón de Asientos.
    // AUT1 · Con régimen de estimación (autónomos) salen Ficheros, Ingresos / Gastos y Listados de libros (maqueta aprobada de
    // autónomos, 12/12), sin plan de cuentas ni asientos.
    pestanas: [
      { id: 'ficheros', etiqueta: 'Ficheros', solo: 'estimacion', grupos: ['Empresas', 'Tablas', 'Generales'] },
      { id: 'definiciones', etiqueta: 'Definiciones', solo: 'plan_general', grupos: ['Empresas', 'Tablas y ficheros', 'Plan de cuentas', 'Listados', 'Configuración'] },
      { id: 'asientos', etiqueta: 'Asientos', solo: 'plan_general', grupos: ['Apuntes de diario', 'Cierre y apertura', 'Utilidades'] },
      { id: 'ingresos-gastos', etiqueta: 'Ingresos / Gastos', solo: 'estimacion', grupos: ['Facturas', 'Sin factura', 'Banco', 'Otras'] },
      { id: 'importaciones', etiqueta: 'Importaciones', grupos: ['Documentos', 'Bancos', 'Diez', 'ERP10', 'Repartidores'] },
      // E4 (06/12, captura de Julio cinta_listados.png) · La cinta de Listados de ERP10, con sus nombres y su orden:
      // DIARIO · GENERALES · ESTADOS CONTABLES ABREVIADOS · OTROS PLANES · LIBROS REGISTRO. Lo que Sumied aún no tiene, apagado.
      // E6p (Julio, 08/12) · Y al final, Analítica › «Análisis», que se ve siempre: si a 1366 no cabe todo, a «Más ▾» pasan
      // primero «Formato AEAT» y luego «Facturas recibidas», nunca «Análisis».
      { id: 'listados', etiqueta: 'Listados', solo: 'plan_general', grupos: ['Diario', 'Generales', 'Estados contables abreviados', 'Otros planes', 'Libros registro', 'Analítica'] },
      // E1 (maqueta 18e1) · Los grupos de ERP10, en su orden; lo que Sumied aún no tiene, apagado. Detrás, lo de Sumied que ya
      // estaba aquí (el cierre y los bancos, K13r), para no perderlo.
      { id: 'utilidades', etiqueta: 'Utilidades', solo: 'plan_general', grupos: ['Gráficas', 'Conciliación', 'Procesos entre contabilidades', 'Generales', 'Cierre', 'Bancos'] },
      { id: 'listados-estimacion', etiqueta: 'Listados', solo: 'estimacion', grupos: ['Libros contables', 'Libros registro'] },
      { id: 'financiera', etiqueta: 'Financiera', solo: 'plan_general', grupos: ['Financiera'] },
      { id: 'mercantil', etiqueta: 'R.Mercantil', solo: 'plan_general', grupos: ['Registro Mercantil'] },
      { id: 'sociedades', etiqueta: 'Impuesto Sociedades', solo: 'plan_general', interruptor: 'conta_impuestos', grupos: ['Impuesto de sociedades'] },
      // Los favoritos de la persona: los pone el menú (menu/MarcoMenu, de sus preferencias).
      { id: 'favoritos', etiqueta: 'Favoritos', grupos: ['Favoritos'] },
    ],
  },
  {
    id: 'facturacion', etiqueta: 'Facturación', letra: 'F', nombreErp10: 'Facturación', icono: 'facturacion',
    // E1 · Sin recibidas ni emitidas: lo contable entra por C (Asientos › Recibidas y Expedidas). F se audita aparte.
    pestanas: [
      { id: 'ventas', etiqueta: 'Ventas', grupos: ['Ventas'] },
      { id: 'compras', etiqueta: 'Compras', grupos: ['Compras'] },
    ],
  },
  {
    // M130 · Con estimación, el módulo sale aunque la cuenta no tenga encendidos los impuestos: el 130 es de los libros
    // (pestaña Modelos, como la maqueta aprobada). Las pestañas de Impuestos siguen con su interruptor.
    id: 'impuestos', etiqueta: 'Impuestos', letra: 'O', nombreErp10: 'Obligaciones', icono: 'impuestos', interruptor: 'conta_impuestos', oSi: 'estimacion',
    pestanas: [
      { id: 'modelos', etiqueta: 'Modelos', solo: 'estimacion', grupos: ['Pagos fraccionados', 'Retenciones', 'I.V.A.', 'Operaciones con la UE', 'Renta'] },
      { id: 'impuestos', etiqueta: 'Impuestos', interruptor: 'conta_impuestos', grupos: ['Impuestos'] },
    ],
  },
  {
    id: 'personal', etiqueta: 'Personal', letra: 'L', nombreErp10: 'Laboral', icono: 'personal', interruptor: 'conta_laboral',
    // Las páginas de Laboral (esqueleto/laboral.ts), una pestaña por bloque.
    pestanas: pestanasDeLaboral(),
  },
  {
    // A01 · La cinta de Administración de ERP10 (capturas del 05/12, maqueta 18a1). Funcionan «Importación empresa» (A01) y
    // «Eliminar empresa» (A02), solo de un despacho (asesoría o gestoría), y «Configuración» y «Usuarios» (usuarios y entrada,
    // 05/12 y 06/12, para toda cuenta); lo demás, apagado. Permisos (05/12, #995): encendidos los cuatro de «Control de accesos».
    id: 'administracion', etiqueta: 'Administración', letra: 'A', nombreErp10: 'Administración', icono: 'despacho',
    pestanas: [
      { id: 'administracion', etiqueta: 'Administración', grupos: ['Configuración', 'Control de accesos', 'Utilidades empresas', 'Otras utilidades'] },
    ],
  },
  {
    id: 'despacho', etiqueta: 'Despacho', letra: 'D', nombreErp10: 'Despacho', icono: 'despacho', soloAlguna: ['asesoria', 'gestoria'],
    // E7a · La primera pestaña, «Despacho», con sus Empresas (maqueta E7, estado 3).
    pestanas: [
      { id: 'despacho', etiqueta: 'Despacho', grupos: ['Empresas', 'Certificados'] },
      { id: 'clientes', etiqueta: 'Clientes', grupos: ['Asesoría', 'Gestoría'] },
    ],
  },
  {
    // CRM07 (Julio, 12/12) · El CRM, solo para quien lo tiene encendido en su perfil (crm/menu.ts); su nombre, de MARCA_CRM.
    id: 'crm', etiqueta: MARCA_CRM.nombre, letra: MARCA_CRM.letra, nombreErp10: MARCA_CRM.nombre, icono: 'clientes', soloAlguna: ['crm'],
    pestanas: [{ id: 'crm', etiqueta: MARCA_CRM.nombre, grupos: [MARCA_CRM.nombre] }],
  },
  {
    // Renta P1 · «Renta», solo para quien lo tiene encendido en su perfil (renta/menu.ts).
    id: 'renta', etiqueta: MARCA_RENTA.nombre, letra: MARCA_RENTA.letra, nombreErp10: MARCA_RENTA.nombre, icono: 'impuestos', soloAlguna: ['renta'],
    pestanas: [{ id: 'renta', etiqueta: MARCA_RENTA.nombre, grupos: [MARCA_RENTA.nombre] }],
  },
]

/** Los grupos de Ajustes, en su orden (el índice lateral de C02 §5a). */
export const GRUPOS_AJUSTES: readonly string[] = ['Empresa', 'Contabilidad', 'Compras', 'Facturación', 'Pagos y TPV', 'Ventas', 'Acceso y avisos']

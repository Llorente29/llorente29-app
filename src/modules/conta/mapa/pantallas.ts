// src/modules/conta/mapa/pantallas.ts
//
// NAV1 · EL MAPA ÚNICO DE PANTALLAS (plan NAV, aprobado por Julio el 18/12/2026). Toda pantalla de Sumied se declara AQUÍ,
// una vez, como dato. De este fichero se calculan (mapa/vistas.ts) la cinta, el menú de la persona y el índice de Ajustes;
// no se escriben a mano en ningún otro sitio. Núcleo puro, sin React.
//
// Cómo dar de alta una pantalla (cinco líneas):
//   1. Añade una entrada a PANTALLAS, en la sección de su módulo: `{ id, tipo: 'pantalla', nombre, icono, ruta, prefijos, … }`.
//      El `id` es único en todo el mapa y no se cambia nunca (las ventanas guardadas y `data-boton` lo usan).
//   2. En `en`, dónde tiene botón: `{ menu: 'cinta', modulo, pestana, grupo, orden }` (ver mapa/estructura.ts), y/o `persona`, `ajustes`.
//   3. El `orden` es el del grupo (de diez en diez), no la posición en el fichero. Dos colocaciones del mismo sitio no repiten `orden`.
//   4. Su ruta, en module.tsx (hasta NAV2); su «## Dónde vive», en la descripción del PR (scripts/pr/dondeVive.mjs).
//   5. Lo de ERP10 que Sumied aún no tiene es `tipo: 'apagado'` (`ruta: null`, id `erp10.<nombre>`).
//
// Una pantalla puede tener varias colocaciones (un botón en dos sitios, con su nombre o su icono propios: `etiqueta`, `icono`,
// `id`). Lo que el mapa aún LEE sin poseer (el CRM, Renta y Laboral) está en mapa/leidas.ts.
// Los comentarios de historia (K13r, E4, E6p…) viajan con la pantalla que los llevaba.

import { CONTA } from '@/config/navegacion'
import { MARCA } from '@/marca/marca'
import type { Pantalla } from './tipos'

const R = CONTA.rutas
const lib = (area: string, accion: string) => `${R.libros}/${area}/${accion}`

export const PANTALLAS: readonly Pantalla[] = [

  // ── Contabilidad ──────────────────────────────────────────────────────────

  { id: 'est.empresa', tipo: 'pantalla', nombre: 'Empresa', icono: 'empresa', ruta: 'ajustes/empresa', prefijos: [], pestanaTrabajo: 'Tu empresa',
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'ficheros', grupo: 'Empresas', orden: 10 },
    ] },
  { id: 'erp10.estParametros', tipo: 'apagado', nombre: 'Parámetros', icono: 'parametros', ruta: null, prefijos: [],
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'ficheros', grupo: 'Tablas', orden: 10 },
    ] },
  { id: 'erp10.estIva', tipo: 'apagado', nombre: 'I.V.A. / retención', icono: 'iva', ruta: null, prefijos: [],
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'ficheros', grupo: 'Tablas', orden: 20 },
    ] },
  { id: 'est.gruposIngresos', tipo: 'pantalla', nombre: 'Ingresos', icono: 'tablas', ruta: R.estGruposIngresos, prefijos: [R.estGruposIngresos], pestanaTrabajo: 'Grupos de ingresos',
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'ficheros', grupo: 'Tablas', orden: 30 },
    ] },
  { id: 'est.gruposGastos', tipo: 'pantalla', nombre: 'Gastos', icono: 'tablas', ruta: R.estGruposGastos, prefijos: [R.estGruposGastos], pestanaTrabajo: 'Grupos de gastos',
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'ficheros', grupo: 'Tablas', orden: 40 },
    ] },
  { id: 'est.clientes', tipo: 'pantalla', nombre: 'Clientes', icono: 'clientes', ruta: `${R.terceros}?ver=clientes`, prefijos: [], pestanaTrabajo: 'Clientes',
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'ficheros', grupo: 'Generales', orden: 10 },
    ] },
  { id: 'est.proveedores', tipo: 'pantalla', nombre: 'Proveedores', icono: 'proveedores', ruta: `${R.terceros}?ver=proveedores`, prefijos: [], pestanaTrabajo: 'Proveedores',
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'ficheros', grupo: 'Generales', orden: 20 },
    ] },
  // BIE1 · Ficheros › Generales › «Inmovilizado» y Listados › Libros contables › «Bienes inversión» (maqueta aprobada de autónomos,
  // #inmovilizado y #libro-bienes). El libro, además, se puede fijar en Favoritos (como en la maqueta).
  { id: 'est.inmovilizado', tipo: 'pantalla', nombre: 'Inmovilizado', icono: 'amortizacion', ruta: R.estInmovilizado, prefijos: [R.estInmovilizado], pestanaTrabajo: 'Introducción de inmovilizado',
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'ficheros', grupo: 'Generales', orden: 30 },
    ] },
  { id: 'erp10.estBienes', tipo: 'apagado', nombre: 'Bienes usados', icono: 'documentos', ruta: null, prefijos: [],
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'ficheros', grupo: 'Generales', orden: 40 },
    ] },
  // ENT1 (19/12) · «Existencias» deja de ser un botón apagado: abre las existencias iniciales y finales de cada actividad (EXI1) y el
  // resto de ajustes del 130, que vivían al fondo de Ajustes › Tu empresa. El mismo botón, como «Ajustes del 130», en Modelos.
  { id: 'est.ajustes130', tipo: 'pantalla', nombre: 'Existencias', icono: 'existencias', ruta: R.estAjustes130, prefijos: [R.estAjustes130], pestanaTrabajo: 'Existencias y ajustes del 130',
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'ficheros', grupo: 'Generales', orden: 50 },
      { menu: 'cinta', modulo: 'impuestos', pestana: 'modelos', grupo: 'Pagos fraccionados', orden: 30, etiqueta: 'Ajustes del 130' },
    ] },
  // ENT1 · Los modelos de retenciones y el 349 del autónomo, en su cinta (antes solo se llegaba por el Calendario).
  { id: 'est.modelo111', tipo: 'pantalla', nombre: 'Modelo 111', icono: 'impuestos', ruta: `${R.impuestos}/trimestre?de=modelos`, prefijos: [], pestanaTrabajo: 'Modelo 111',
    en: [
      { menu: 'cinta', modulo: 'impuestos', pestana: 'modelos', grupo: 'Retenciones', orden: 10 },
    ] },
  { id: 'est.modelo115', tipo: 'pantalla', nombre: 'Modelo 115', icono: 'impuestos', ruta: `${R.impuestos}/trimestre?de=modelos`, prefijos: [], pestanaTrabajo: 'Modelo 115',
    en: [
      { menu: 'cinta', modulo: 'impuestos', pestana: 'modelos', grupo: 'Retenciones', orden: 20 },
    ] },
  { id: 'est.modelo190', tipo: 'pantalla', nombre: 'Modelo 190', icono: 'impuestos', ruta: `${R.impuestos}/anual/actual/190`, prefijos: [], pestanaTrabajo: 'Modelo 190',
    en: [
      { menu: 'cinta', modulo: 'impuestos', pestana: 'modelos', grupo: 'Retenciones', orden: 30 },
    ] },
  { id: 'est.modelo180', tipo: 'pantalla', nombre: 'Modelo 180', icono: 'impuestos', ruta: `${R.impuestos}/anual/actual/180`, prefijos: [], pestanaTrabajo: 'Modelo 180',
    en: [
      { menu: 'cinta', modulo: 'impuestos', pestana: 'modelos', grupo: 'Retenciones', orden: 40 },
    ] },
  { id: 'est.modelo349', tipo: 'pantalla', nombre: 'Modelo 349', icono: 'impuestos', ruta: `${R.impuestos}/ue349/actual/actual`, prefijos: [], pestanaTrabajo: 'Modelo 349',
    en: [
      { menu: 'cinta', modulo: 'impuestos', pestana: 'modelos', grupo: 'Operaciones con la UE', orden: 10 },
    ] },
  { id: 'empresa', tipo: 'pantalla', nombre: 'Tu empresa', icono: 'empresa', ruta: 'ajustes/empresa', prefijos: [R.empresa, 'ajustes/empresa'], pestanaTrabajo: 'Tu empresa',
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'definiciones', grupo: 'Empresas', orden: 10 },
      { menu: 'ajustes', grupo: 'Empresa', orden: 10 },
      { menu: 'persona', orden: 10, id: 'ajustes.empresa' },
    ] },
  // E5b · «Parámetros» abre la ventana «Parámetros de empresa» de ERP10 (antes abría Analítica). La página «Analítica» es
  // suya: sus niveles se encienden y se nombran en Parámetros › Parametrización; al entrar por su dirección, se marca aquí.
  { id: 'parametros', tipo: 'pantalla', nombre: 'Parámetros', icono: 'parametros', ruta: R.parametros, prefijos: [R.parametros, R.analitica], pestanaTrabajo: 'Parámetros de empresa',
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'definiciones', grupo: 'Empresas', orden: 20 },
    ] },
  { id: 'ejercicio', tipo: 'pantalla', nombre: 'Ejercicio', icono: 'ejercicio', ruta: 'ajustes/ejercicio', prefijos: ['ajustes/ejercicio'], pestanaTrabajo: 'Ejercicio',
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'definiciones', grupo: 'Tablas y ficheros', orden: 10, etiqueta: 'Periodos contables' },
      { menu: 'ajustes', grupo: 'Empresa', orden: 40 },
      { menu: 'persona', orden: 40, id: 'ajustes.ejercicio' },
    ] },
  { id: 'tablas', tipo: 'pantalla', nombre: 'Tablas generales', icono: 'tablas', ruta: R.tablas, prefijos: [R.tablas], pestanaTrabajo: 'Tablas generales',
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'definiciones', grupo: 'Tablas y ficheros', orden: 20, etiqueta: 'I.V.A. / retención' },
      { menu: 'ajustes', grupo: 'Contabilidad', orden: 60 },
    ] },
  // E5a · Definiciones › Series: la ventana «Series de asientos» de ERP10 (antes, apagado).
  { id: 'series', tipo: 'pantalla', nombre: 'Series', icono: 'asientoIs', ruta: R.seriesAsiento, prefijos: [R.seriesAsiento], pestanaTrabajo: 'Series de asientos',
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'definiciones', grupo: 'Tablas y ficheros', orden: 30 },
    ] },
  { id: 'erp10.conceptos', tipo: 'apagado', nombre: 'Conceptos', icono: 'conceptos', ruta: null, prefijos: [],
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'definiciones', grupo: 'Tablas y ficheros', orden: 40 },
    ] },
  { id: 'plan', tipo: 'pantalla', nombre: 'Plan contable', icono: 'plan', ruta: R.plan, prefijos: [R.plan], pestanaTrabajo: 'Plan contable',
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'definiciones', grupo: 'Plan de cuentas', orden: 10, etiqueta: 'Subcuentas' },
      { menu: 'ajustes', grupo: 'Contabilidad', orden: 50 },
    ] },
  { id: 'sitio', tipo: 'pantalla', nombre: 'Qué va a cada sitio', icono: 'plan', ruta: R.planSitio, prefijos: [R.planSitio], pestanaTrabajo: 'Qué va a cada sitio',
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'definiciones', grupo: 'Plan de cuentas', orden: 20 },
    ] },
  { id: 'cuentasBanco', tipo: 'pantalla', nombre: 'Cuentas y extractos', icono: 'bancos', ruta: `${R.bancos}/cuentas`, prefijos: [`${R.bancos}/cuentas`], pestanaTrabajo: 'Cuentas y extractos',
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'definiciones', grupo: 'Plan de cuentas', orden: 30, id: 'tesoreriaDef', etiqueta: 'Tesorería', atajo: true },
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'utilidades', grupo: 'Bancos', orden: 50 },
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'utilidades', grupo: 'Bancos', orden: 80, id: 'conexion', etiqueta: 'Conexión del banco', atajo: true },
    ] },
  { id: 'erp10.existenciasDef', tipo: 'apagado', nombre: 'Existencias', icono: 'existencias', ruta: null, prefijos: [],
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'definiciones', grupo: 'Plan de cuentas', orden: 40 },
    ] },
  { id: 'erp10.inmovilizadoDef', tipo: 'apagado', nombre: 'Inmovilizado', icono: 'amortizacion', ruta: null, prefijos: [],
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'definiciones', grupo: 'Plan de cuentas', orden: 50 },
    ] },
  { id: 'erp10.bienesDef', tipo: 'apagado', nombre: 'Bienes usados', icono: 'documentos', ruta: null, prefijos: [],
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'definiciones', grupo: 'Plan de cuentas', orden: 60 },
    ] },
  { id: 'terceros', tipo: 'pantalla', nombre: 'Clientes y proveedores', icono: 'terceros', ruta: R.terceros, prefijos: [R.terceros], pestanaTrabajo: 'Clientes y proveedores', contador: 'contactos.todos',
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'definiciones', grupo: 'Listados', orden: 10, etiqueta: 'Clientes proveedores' },
    ] },
  { id: 'clientes', tipo: 'pantalla', nombre: 'Clientes', icono: 'clientes', ruta: `${R.terceros}?ver=clientes`, prefijos: [R.terceros], ver: 'clientes', pestanaTrabajo: 'Clientes',
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'definiciones', grupo: 'Listados', orden: 20 },
    ] },
  { id: 'proveedores', tipo: 'pantalla', nombre: 'Proveedores', icono: 'proveedores', ruta: `${R.terceros}?ver=proveedores`, prefijos: [R.terceros], ver: 'proveedores', pestanaTrabajo: 'Proveedores',
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'definiciones', grupo: 'Listados', orden: 30 },
    ] },
  { id: 'plataformas', tipo: 'pantalla', nombre: 'Plataformas', icono: 'plataformas', ruta: `${R.terceros}?ver=plataformas`, prefijos: [R.terceros], ver: 'plataformas', pestanaTrabajo: 'Plataformas', ve: { solo: 'hosteleria' },
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'definiciones', grupo: 'Listados', orden: 40 },
    ] },
  { id: 'socios', tipo: 'pantalla', nombre: 'Socios de marca', icono: 'clientes', ruta: `${R.terceros}?ver=socios`, prefijos: [R.terceros], ver: 'socios', pestanaTrabajo: 'Socios de marca', ve: { solo: 'hosteleria' },
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'definiciones', grupo: 'Listados', orden: 50 },
    ] },
  { id: 'erp10.gruposDef', tipo: 'apagado', nombre: 'Grupos 8 y 9', icono: 'grupos', ruta: null, prefijos: [],
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'definiciones', grupo: 'Configuración', orden: 10 },
    ] },
  { id: 'erp10.predefinidosDef', tipo: 'apagado', nombre: 'Predefinidos', icono: 'predefinidos', ruta: null, prefijos: [],
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'definiciones', grupo: 'Configuración', orden: 20 },
    ] },
  { id: 'erp10.divisas', tipo: 'apagado', nombre: 'Divisas', icono: 'divisas', ruta: null, prefijos: [],
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'definiciones', grupo: 'Configuración', orden: 30 },
    ] },
  // N08: «Asientos», como en ERP10, abre la introducción de asientos (la ficha del asiento); se marca también en el diario y en cada asiento.
  { id: 'asientos', tipo: 'pantalla', nombre: 'Asientos', icono: 'asientos', ruta: R.nuevoAsiento, prefijos: [R.nuevoAsiento, R.libroDiario], pestanaTrabajo: 'Asiento', contador: 'contabilidad.asientos',
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'asientos', grupo: 'Apuntes de diario', orden: 10 },
    ] },
  // K05 · En la cinta de Asientos, «Emitidas» es la ficha (ERP10, «Introducción de facturas expedidas»): la primera por revisar o una a mano.
  // E1 · La lista de emitidas sale de C y de F (maqueta 18e1).
  // E3 (maqueta 18e3) · Como «Recibidas» en el E1: «Expedidas» abre «Introducción de facturas expedidas» con una nueva (ERP10); se
  // marca también en la de cada asiento. Las por revisar siguen en su ruta (emitidasPorRevisar).
  { id: 'emitidas', tipo: 'pantalla', nombre: 'Emitidas', icono: 'emitidas', ruta: R.emitidaAMano, prefijos: [R.facturasVenta], pestanaTrabajo: 'Introducción de facturas expedidas',
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'asientos', grupo: 'Apuntes de diario', orden: 20, etiqueta: 'Expedidas' },
    ] },
  // E1 (maqueta 18e1) · «Recibidas», como en ERP10, abre «Introducción de facturas recibidas» con una nueva (no la lista); se
  // marca también en la ficha de cada recibida. La lista de recibidas sale de C (y de F).
  { id: 'recibidas', tipo: 'pantalla', nombre: 'Recibidas', icono: 'recibidas', ruta: R.recibidaAMano, prefijos: [R.recibidaAMano, 'documentos/recibidas'], pestanaTrabajo: 'Introducción de facturas recibidas', contador: 'compras.recibidas',
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'asientos', grupo: 'Apuntes de diario', orden: 30 },
    ] },
  // X29 · Julio (23/11): «Conciliar» (la Gestión de extractos bancarios de ERP10), la primera; la Introducción de asientos
  // por tesorería del X28 se llama «Asiento manual».
  { id: 'conciliar', tipo: 'pantalla', nombre: 'Conciliar', icono: 'bancos', ruta: R.conciliar, prefijos: [R.conciliar], pestanaTrabajo: 'Conciliar', contador: 'bancos.movimientos',
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'asientos', grupo: 'Apuntes de diario', orden: 40, etiqueta: 'Tesorería', icono: 'tesoreria' },
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'utilidades', grupo: 'Conciliación', orden: 10, id: 'conciliacion', etiqueta: 'Conciliación', atajo: true },
    ] },
  { id: 'erp10.predefinidos', tipo: 'apagado', nombre: 'Predefinidos', icono: 'predefinidos', ruta: null, prefijos: [],
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'asientos', grupo: 'Apuntes de diario', orden: 50 },
    ] },
  { id: 'erp10.reparto', tipo: 'apagado', nombre: 'Reparto resultado', icono: 'reparto', ruta: null, prefijos: [],
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'asientos', grupo: 'Apuntes de diario', orden: 60 },
    ] },
  // «Ventas» a secas (lo de antes) lleva aquí, como en la barra de hoy.
  // R05 (decisión 9): con hostelería o con «ventas por día» encendido, como Cierres del día en la barra de hoy.
  { id: 'ventasDia', tipo: 'pantalla', nombre: 'Ventas del día', icono: 'ventasDia', ruta: R.cierres, prefijos: [R.cierres, R.ventas], pestanaTrabajo: 'Ventas del día', ve: { solo: 'ventas_por_dia' },
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'asientos', grupo: 'Apuntes de diario', orden: 70 },
      { menu: 'cinta', modulo: 'facturacion', pestana: 'ventas', grupo: 'Ventas', orden: 40, atajo: true },
    ] },
  // Decisión 8: sin número hasta que haya una marca de verdad de lo hecho solo.
  { id: 'hecho', tipo: 'pantalla', nombre: 'Hecho por Sumied', icono: 'hecho', ruta: `${R.bancos}/hecho`, prefijos: [`${R.bancos}/hecho`], pestanaTrabajo: 'Hecho por Sumied',
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'asientos', grupo: 'Apuntes de diario', orden: 80 },
    ] },
  { id: 'erp10.grupos', tipo: 'apagado', nombre: 'Grupos 8 y 9', icono: 'grupos', ruta: null, prefijos: [],
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'asientos', grupo: 'Cierre y apertura', orden: 10 },
    ] },
  { id: 'erp10.existencias', tipo: 'apagado', nombre: 'Existencias', icono: 'existencias', ruta: null, prefijos: [],
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'asientos', grupo: 'Cierre y apertura', orden: 20 },
    ] },
  { id: 'erp10.amortizacion', tipo: 'apagado', nombre: 'Amortización', icono: 'amortizacion', ruta: null, prefijos: [],
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'asientos', grupo: 'Cierre y apertura', orden: 30 },
    ] },
  { id: 'erp10.asientoIs', tipo: 'apagado', nombre: 'Asiento IS', icono: 'asientoIs', ruta: null, prefijos: [],
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'asientos', grupo: 'Cierre y apertura', orden: 40 },
    ] },
  { id: 'erp10.pyg', tipo: 'apagado', nombre: 'P. y G.', icono: 'pyg', ruta: null, prefijos: [],
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'asientos', grupo: 'Cierre y apertura', orden: 50 },
    ] },
  { id: 'cierre', tipo: 'pantalla', nombre: 'Cierre', icono: 'cierre', ruta: lib('cierre', 'cierre-ejercicio'), prefijos: [lib('cierre', 'cierre-ejercicio')], pestanaTrabajo: 'Cierre y apertura',
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'asientos', grupo: 'Cierre y apertura', orden: 60 },
    ] },
  // Decisión 7: «Apertura» lleva a donde está hoy (Regularización, cierre y apertura).
  { id: 'apertura', tipo: 'pantalla', nombre: 'Apertura', icono: 'apertura', ruta: lib('cierre', 'cierre-ejercicio'), prefijos: [], pestanaTrabajo: 'Cierre y apertura',
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'asientos', grupo: 'Cierre y apertura', orden: 70 },
    ] },
  { id: 'erp10.borrado', tipo: 'apagado', nombre: 'Borrado', icono: 'borrado', ruta: null, prefijos: [],
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'asientos', grupo: 'Utilidades', orden: 10 },
    ] },
  { id: 'buscar', tipo: 'accion', nombre: 'Búsqueda', icono: 'buscar', ruta: null, hace: 'buscar', prefijos: [],
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'asientos', grupo: 'Utilidades', orden: 20 },
    ] },
  { id: 'documentos', tipo: 'pantalla', nombre: 'Documentos', icono: 'documentos', ruta: R.puerta, prefijos: [R.puerta], pestanaTrabajo: 'Documentos',
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'asientos', grupo: 'Utilidades', orden: 30, id: 'digitalizacion', etiqueta: 'Digitalización', icono: 'digitalizacion', atajo: true },
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'importaciones', grupo: 'Documentos', orden: 10 },
    ] },
  { id: 'est.expedidas', tipo: 'pantalla', nombre: 'Facturas expedidas', icono: 'emitidas', ruta: R.estExpedidas, prefijos: [R.estExpedidas], pestanaTrabajo: 'Introducción de facturas expedidas',
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'ingresos-gastos', grupo: 'Facturas', orden: 10 },
    ] },
  { id: 'est.recibidas', tipo: 'pantalla', nombre: 'Facturas recibidas', icono: 'recibidas', ruta: R.estRecibidas, prefijos: [R.estRecibidas], pestanaTrabajo: 'Introducción de facturas recibidas',
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'ingresos-gastos', grupo: 'Facturas', orden: 20 },
    ] },
  { id: 'est.otrosIngresos', tipo: 'pantalla', nombre: 'Otros ingresos', icono: 'cobros', ruta: R.estOtrosIngresos, prefijos: [R.estOtrosIngresos], pestanaTrabajo: 'Introducción de otros ingresos',
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'ingresos-gastos', grupo: 'Sin factura', orden: 10 },
    ] },
  { id: 'est.otrosGastos', tipo: 'pantalla', nombre: 'Otros gastos', icono: 'pagos', ruta: R.estOtrosGastos, prefijos: [R.estOtrosGastos], pestanaTrabajo: 'Introducción de otros gastos',
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'ingresos-gastos', grupo: 'Sin factura', orden: 20 },
    ] },
  // BAN1 · «Revisar el banco» (maqueta aprobada de autónomos, #banco): su grupo propio, Banco, en Ingresos / Gastos.
  { id: 'est.banco', tipo: 'pantalla', nombre: 'Revisar el banco', icono: 'bancos', ruta: R.estBanco, prefijos: [R.estBanco], pestanaTrabajo: 'Revisar el banco',
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'ingresos-gastos', grupo: 'Banco', orden: 10 },
    ] },
  { id: 'erp10.estEstimacionVentas', tipo: 'apagado', nombre: 'Estimación de ventas', icono: 'calendario', ruta: null, prefijos: [],
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'ingresos-gastos', grupo: 'Otras', orden: 10 },
    ] },
  { id: 'est.trabajadores', tipo: 'pantalla', nombre: 'Trabajadores', icono: 'personas', ruta: R.estTrabajadores, prefijos: [R.estTrabajadores], pestanaTrabajo: 'Trabajadores',
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'ingresos-gastos', grupo: 'Otras', orden: 20 },
    ] },
  { id: 'erp10.estBloqueo', tipo: 'apagado', nombre: 'Bloqueo de movimientos', icono: 'cierre', ruta: null, prefijos: [],
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'ingresos-gastos', grupo: 'Otras', orden: 30 },
    ] },
  { id: 'esperas', tipo: 'pantalla', nombre: 'Qué esperas cada mes', icono: 'esperas', ruta: R.queEsperas, prefijos: [R.queEsperas], pestanaTrabajo: 'Qué esperas cada mes',
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'importaciones', grupo: 'Documentos', orden: 20 },
    ] },
  { id: 'extracto', tipo: 'pantalla', nombre: 'Traer el extracto', icono: 'extracto', ruta: `${R.bancos}/subir`, prefijos: [`${R.bancos}/subir`], pestanaTrabajo: 'Traer el extracto',
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'importaciones', grupo: 'Bancos', orden: 10 },
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'utilidades', grupo: 'Bancos', orden: 30, atajo: true },
    ] },
  { id: 'diez', tipo: 'pantalla', nombre: 'Pendientes de Diez', icono: 'diez', ruta: R.pendientesDiez, prefijos: [R.pendientesDiez], pestanaTrabajo: 'Pendientes de Diez', ve: { solo: 'diez' },
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'importaciones', grupo: 'Diez', orden: 10 },
    ] },
  // N09a · ERP10, como su «Importación desde fichero»: traer de ERP10 (N07) y la salida a ERP10 (X04). Las
  // dos direcciones son de estos botones, no del Diario ni del Cierre: al entrar por la dirección se marca
  // su botón. La salida, solo con la salida encendida en la empresa (la misma condición que en Libros).
  { id: 'traerErp10', tipo: 'pantalla', nombre: 'Traer de ERP10', icono: 'traerErp10', ruta: R.traerErp10, prefijos: [R.traerErp10], pestanaTrabajo: 'Traer de ERP10', ve: { solo: 'plan_general' },
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'importaciones', grupo: 'ERP10', orden: 10 },
    ] },
  // Autónomos (estimación): «Traer de ERP10» trae las recibidas y otros gastos; abre Facturas recibidas con la ventana ya puesta.
  { id: 'est.traerErp10', tipo: 'pantalla', nombre: 'Traer de ERP10', icono: 'traerErp10', ruta: `${R.estRecibidas}?traer=1`, prefijos: [], pestanaTrabajo: 'Traer de ERP10', ve: { solo: 'estimacion' },
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'importaciones', grupo: 'ERP10', orden: 5 },
    ] },
  { id: 'salidaErp10', tipo: 'pantalla', nombre: 'Salida a ERP10', icono: 'salidaErp10', ruta: lib('cierre', 'salida-erp10'), prefijos: [lib('cierre', 'salida-erp10')], pestanaTrabajo: 'Salida a ERP10', ve: { solo: 'erp10' },
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'importaciones', grupo: 'ERP10', orden: 20 },
    ] },
  // CN4 · El cuadre nocturno con ERP10: junto a la salida, con la misma condición (la salida encendida en la empresa).
  { id: 'cuadreErp10', tipo: 'pantalla', nombre: 'Cuadre con ERP10', icono: 'cuadreErp10', ruta: lib('cierre', 'cuadre-erp10'), prefijos: [lib('cierre', 'cuadre-erp10')], pestanaTrabajo: 'Cuadre con ERP10', ve: { solo: 'erp10' },
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'importaciones', grupo: 'ERP10', orden: 30 },
    ] },
  // E4 (06/12) · El «Detallado» de ERP10: el diario asiento por asiento, con todos sus apuntes (listado del núcleo).
  { id: 'detallado', tipo: 'pantalla', nombre: 'Detallado', icono: 'diario', ruta: lib('diario', 'diario-detallado'), prefijos: [lib('diario', 'diario-detallado')], pestanaTrabajo: 'Diario detallado',
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'listados', grupo: 'Diario', orden: 10 },
    ] },
  // Q06 · Los nombres de la cinta de Listados, los de la maqueta nucleo_7 y ERP10: Diario, Mayor, Sumas y saldos,
  // Libro de emitidas, Libro de recibidas, Retenciones, Balance y Pérdidas y ganancias. El diario, en su pestaña de
  // trabajo, sigue llamándose «Diario resumido» (Julio, 20/11: el botón dice «Diario» y la pestaña lo que es).
  // E4 · Con el «Detallado» de ERP10 al lado (apagado), el botón se llama como en ERP10: «Resumido», en el grupo Diario.
  { id: 'resumido', tipo: 'pantalla', nombre: 'Resumido', icono: 'diario', ruta: R.diarioResumido, prefijos: [R.diarioResumido, lib('diario', 'diario-resumido')], pestanaTrabajo: 'Diario resumido',
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'listados', grupo: 'Diario', orden: 20 },
    ] },
  // E4 (06/12) · Generales › I.V.A., como ERP10 («Libro de I.V.A.»): el libro registro con «Tipo de facturas» (Expedidas o
  // Recibidas) en sus datos del informe.
  { id: 'ivaListado', tipo: 'pantalla', nombre: 'I.V.A.', icono: 'iva', ruta: lib('registro', 'libro-iva'), prefijos: [lib('registro', 'libro-iva')], pestanaTrabajo: 'Libro de I.V.A.',
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'listados', grupo: 'Generales', orden: 10 },
    ] },
  // El índice de Libros (libros a secas) y la cuenta del plan (plan/:codigo) son del Mayor.
  { id: 'mayor', tipo: 'pantalla', nombre: 'Mayor', icono: 'mayor', ruta: lib('mayor', 'libro-mayor'), prefijos: [R.libros, `${R.libros}/mayor`, lib('mayor', 'libro-mayor'), 'plan'], pestanaTrabajo: 'Mayor',
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'listados', grupo: 'Generales', orden: 20 },
    ] },
  // MAY1 · El mayor nuevo, al lado del de siempre.
  { id: 'mayorNuevo', tipo: 'pantalla', nombre: 'Mayor nuevo', icono: 'mayor', ruta: lib('mayor', 'mayor-nuevo'), prefijos: [lib('mayor', 'mayor-nuevo')], pestanaTrabajo: 'Mayor nuevo',
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'listados', grupo: 'Generales', orden: 25 },
    ] },
  { id: 'sumas', tipo: 'pantalla', nombre: 'Sumas y saldos', icono: 'sumas', ruta: lib('mayor', 'sumas-saldos'), prefijos: [lib('mayor', 'sumas-saldos')], pestanaTrabajo: 'Sumas y saldos',
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'listados', grupo: 'Generales', orden: 30 },
    ] },
  { id: 'acumulados', tipo: 'pantalla', nombre: 'Acumulados', icono: 'acumulados', ruta: lib('mayor', 'acumulados'), prefijos: [lib('mayor', 'acumulados')], pestanaTrabajo: 'Acumulados',
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'listados', grupo: 'Generales', orden: 40 },
    ] },
  // E4 · Las listas de facturas (la de emitidas, sin botón desde el E1; la de recibidas, «Leídas por revisar» en
  // Importaciones) son el listado de «Facturación» de ERP10: una entrada cada una, en Listados › Generales. La de emitidas
  // es solo la lista (exacto): la ficha de cada una sigue siendo de Asientos › Expedidas.
  // E4 (06/12) · Con el nombre de ERP10: «Facturación» (la lista de facturas emitidas).
  { id: 'facturasEmitidas', tipo: 'pantalla', nombre: 'Facturación', icono: 'emitidas', ruta: R.facturasVenta, prefijos: [R.facturasVenta], exacto: true, pestanaTrabajo: 'Facturación',
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'listados', grupo: 'Generales', orden: 50 },
    ] },
  { id: 'retenciones', tipo: 'pantalla', nombre: 'Retenciones', icono: 'retenciones', ruta: lib('registro', 'retenciones'), prefijos: [lib('registro', 'retenciones')], pestanaTrabajo: 'Retenciones',
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'listados', grupo: 'Generales', orden: 60 },
    ] },
  // E4 (06/12) · Generales › Balance y P. y G.: los listados del núcleo con comparativas (?ver=listado), lo que Julio pidió
  // («en P y G comparativa mensual y/o anual, que nadie se quede sin opciones de configuración»).
  { id: 'balanceListado', tipo: 'pantalla', nombre: 'Balance', icono: 'estados', ruta: `${lib('balances', 'balance')}?ver=listado`, prefijos: [lib('balances', 'balance')], ver: 'listado', pestanaTrabajo: 'Balance',
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'listados', grupo: 'Generales', orden: 70 },
    ] },
  { id: 'pygListado', tipo: 'pantalla', nombre: 'P. y G.', icono: 'pyg', ruta: `${lib('balances', 'pyg')}?ver=listado`, prefijos: [lib('balances', 'pyg')], ver: 'listado', pestanaTrabajo: 'P. y G.',
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'listados', grupo: 'Generales', orden: 80 },
    ] },
  // E4 (06/12) · Estados contables abreviados, como ERP10: el balance y la PyG del modelo oficial, cada uno en su vista
  // (Oficial o Detallado: ?ver=detallado) y el ECPN (el estado de cambios en el patrimonio neto). Mismos ids que antes
  // para el balance y la PyG oficiales: las ventanas guardadas siguen siendo las suyas.
  { id: 'balance', tipo: 'pantalla', nombre: 'Balance oficial', icono: 'estados', ruta: lib('balances', 'balance'), prefijos: [`${R.libros}/balances`, lib('balances', 'balance')], pestanaTrabajo: 'Balance oficial',
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'listados', grupo: 'Estados contables abreviados', orden: 10 },
    ] },
  { id: 'balanceDetallado', tipo: 'pantalla', nombre: 'Balance detallado', icono: 'estados', ruta: `${lib('balances', 'balance')}?ver=detallado`, prefijos: [lib('balances', 'balance')], ver: 'detallado', pestanaTrabajo: 'Balance detallado',
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'listados', grupo: 'Estados contables abreviados', orden: 20 },
    ] },
  { id: 'pyg', tipo: 'pantalla', nombre: 'P. y G. oficial', icono: 'pyg', ruta: lib('balances', 'pyg'), prefijos: [lib('balances', 'pyg')], pestanaTrabajo: 'P. y G. oficial',
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'listados', grupo: 'Estados contables abreviados', orden: 30 },
    ] },
  { id: 'pygDetallado', tipo: 'pantalla', nombre: 'P. y G. detallado', icono: 'pyg', ruta: `${lib('balances', 'pyg')}?ver=detallado`, prefijos: [lib('balances', 'pyg')], ver: 'detallado', pestanaTrabajo: 'P. y G. detallado',
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'listados', grupo: 'Estados contables abreviados', orden: 40 },
    ] },
  { id: 'erp10.igrpn', tipo: 'apagado', nombre: 'IGRPN', icono: 'estados', ruta: null, prefijos: [],
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'listados', grupo: 'Estados contables abreviados', orden: 50 },
    ] },
  { id: 'ecpn', tipo: 'pantalla', nombre: 'ECPN', icono: 'estados', ruta: lib('balances', 'ecpn'), prefijos: [lib('balances', 'ecpn')], pestanaTrabajo: 'Estado de cambios en el patrimonio neto',
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'listados', grupo: 'Estados contables abreviados', orden: 60 },
    ] },
  { id: 'erp10.otrosConfiguracion', tipo: 'apagado', nombre: 'Configuración', icono: 'parametros', ruta: null, prefijos: [],
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'listados', grupo: 'Otros planes', orden: 10 },
    ] },
  { id: 'erp10.otrosImpresion', tipo: 'apagado', nombre: 'Impresión', icono: 'estados', ruta: null, prefijos: [],
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'listados', grupo: 'Otros planes', orden: 20 },
    ] },
  { id: 'erp10.otrosDetallado', tipo: 'apagado', nombre: 'Detallado', icono: 'diario', ruta: null, prefijos: [],
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'listados', grupo: 'Otros planes', orden: 30 },
    ] },
  // Q06 · El libro de IVA en dos botones, como la maqueta (y ERP10: E-Facturas expedidas, R-Facturas recibidas).
  // Lo demás del registro (intracomunitarias, bienes de inversión, suplidos), del de emitidas, como antes del de IVA.
  // E4 (06/12) · Con los nombres de ERP10: «E-Facturas expedidas» y «R-Facturas recibidas».
  { id: 'iva', tipo: 'pantalla', nombre: 'E-Facturas expedidas', icono: 'emitidas', ruta: lib('registro', 'expedidas'), prefijos: [`${R.libros}/registro`], pestanaTrabajo: 'E-Facturas expedidas',
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'listados', grupo: 'Libros registro', orden: 10 },
    ] },
  { id: 'ivaRecibidas', tipo: 'pantalla', nombre: 'R-Facturas recibidas', icono: 'recibidas', ruta: lib('registro', 'recibidas'), prefijos: [lib('registro', 'recibidas')], pestanaTrabajo: 'R-Facturas recibidas',
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'listados', grupo: 'Libros registro', orden: 20 },
    ] },
  // E4 · Suplidos ya estaba en Sumied (Libros › Suplidos: el mayor de cada cuenta de suplidos) pero sin botón: entraba por la
  // dirección del libro de emitidas. Su botón, en Libros registro, como ERP10.
  { id: 'suplidos', tipo: 'pantalla', nombre: 'Suplidos', icono: 'documentos', ruta: lib('registro', 'suplidos'), prefijos: [lib('registro', 'suplidos')], pestanaTrabajo: 'Suplidos',
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'listados', grupo: 'Libros registro', orden: 30 },
    ] },
  // E1 · La lista de las recibidas leídas por revisar sale de C › Asientos (allí, «Recibidas» abre la ficha nueva, como ERP10):
  // queda en Importaciones, con lo que llega (regla 7: toda pantalla tiene su sitio). Por decidir con la K13r-b.
  // E4 · Es la lista «Facturas recibidas» (DocumentosPage), con su «por revisar»: pasa a Listados › Generales, junto a la de
  // emitidas (el listado de Facturación de ERP10). Mismo id: las ventanas guardadas siguen siendo la suya.
  { id: 'porRevisar', tipo: 'pantalla', nombre: 'Facturas recibidas', icono: 'recibidas', ruta: R.documentos, prefijos: [R.documentos], pestanaTrabajo: 'Facturas recibidas',
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'listados', grupo: 'Libros registro', orden: 40 },
    ] },
  { id: 'aeat', tipo: 'pantalla', nombre: 'Formato AEAT', icono: 'aeat', ruta: lib('registro', 'formato-aeat'), prefijos: [lib('registro', 'formato-aeat')], pestanaTrabajo: 'Formato AEAT',
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'listados', grupo: 'Libros registro', orden: 50 },
    ] },
  // E6p (maqueta E6, estado 7, aprobada el 07/12) · Listados › Analítica › «Análisis»: Resumen y Cuenta de resultados de la
  // empresa, con lo que se le dará al cliente. Lo de Sumied que no está en ERP10, detrás de lo de ERP10.
  // Julio (08/12): «Análisis» es lo que vende Sumied y nunca acaba escondido en «Más ▾»; si a 1366 algo no cabe, pasa lo de
  // menos uso (Formato AEAT y, si hace falta, Facturas recibidas: ver Libros registro).
  { id: 'analisis', tipo: 'pantalla', nombre: 'Análisis', icono: 'analitica', ruta: R.analisis, prefijos: [R.analisis], pestanaTrabajo: 'Análisis',
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'listados', grupo: 'Analítica', orden: 10 },
    ] },
  { id: 'erp10.graficas', tipo: 'apagado', nombre: 'Gráficas', icono: 'estados', ruta: null, prefijos: [],
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'utilidades', grupo: 'Gráficas', orden: 10 },
    ] },
  { id: 'erp10.punteo', tipo: 'apagado', nombre: 'Punteo', icono: 'hecho', ruta: null, prefijos: [],
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'utilidades', grupo: 'Conciliación', orden: 20 },
    ] },
  { id: 'erp10.traspasos', tipo: 'apagado', nombre: 'Traspasos', icono: 'documentos', ruta: null, prefijos: [],
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'utilidades', grupo: 'Procesos entre contabilidades', orden: 10 },
    ] },
  { id: 'erp10.consolidacion', tipo: 'apagado', nombre: 'Consolidación', icono: 'documentos', ruta: null, prefijos: [],
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'utilidades', grupo: 'Procesos entre contabilidades', orden: 20 },
    ] },
  { id: 'erp10.renumerar', tipo: 'apagado', nombre: 'Renumerar', icono: 'asientos', ruta: null, prefijos: [],
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'utilidades', grupo: 'Generales', orden: 10 },
    ] },
  { id: 'erp10.errores', tipo: 'apagado', nombre: 'Búsqueda de errores', icono: 'buscar', ruta: null, prefijos: [],
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'utilidades', grupo: 'Generales', orden: 20 },
    ] },
  { id: 'erp10.duplicadas', tipo: 'apagado', nombre: 'Facturas duplicadas', icono: 'recibidas', ruta: null, prefijos: [],
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'utilidades', grupo: 'Generales', orden: 30 },
    ] },
  { id: 'erp10.cambioSubcuentas', tipo: 'apagado', nombre: 'Cambio de subcuentas', icono: 'asientos', ruta: null, prefijos: [],
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'utilidades', grupo: 'Generales', orden: 40 },
    ] },
  { id: 'erp10.bloquear', tipo: 'apagado', nombre: 'Bloquear movimientos', icono: 'cierre', ruta: null, prefijos: [],
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'utilidades', grupo: 'Generales', orden: 50 },
    ] },
  { id: 'ejercicios', tipo: 'pantalla', nombre: 'Ejercicios', icono: 'ejercicio', ruta: lib('cierre', 'ejercicios'), prefijos: [`${R.libros}/cierre`], pestanaTrabajo: 'Ejercicios',
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'utilidades', grupo: 'Cierre', orden: 10 },
    ] },
  // El cierre del mes del banco (bancos/cierre) lleva al de la contabilidad, como hoy.
  { id: 'cerrarMes', tipo: 'pantalla', nombre: 'Cerrar el mes', icono: 'cierre', ruta: lib('cierre', 'cerrar-mes'), prefijos: [lib('cierre', 'cerrar-mes'), `${R.bancos}/cierre`], pestanaTrabajo: 'Cerrar el mes',
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'utilidades', grupo: 'Cierre', orden: 20 },
    ] },
  // A22 · «Banco sin justificante»: cada movimiento con su factura o su documento, y la tarea de Bitrix24.
  { id: 'sinJustificante', tipo: 'pantalla', nombre: 'Sin justificante', icono: 'recibidas', ruta: R.sinJustificante, prefijos: [R.sinJustificante], pestanaTrabajo: 'Banco sin justificante',
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'utilidades', grupo: 'Bancos', orden: 10 },
    ] },
  { id: 'bancos', tipo: 'pantalla', nombre: 'Asiento manual', icono: 'asientos', ruta: R.bancos, prefijos: [R.bancos], pestanaTrabajo: 'Asiento manual',
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'utilidades', grupo: 'Bancos', orden: 20 },
    ] },
  // E05 · La pestaña Tesorería de la maqueta nueva (respuesta E05 · 1): lo que hoy tiene Bancos y no
  // cabe en la pantalla nueva abre la pantalla de hoy, cada uno en su pestaña. «Conciliados» es la
  // lista de movimientos de hoy en «Ya casados» (bancos/movimientos: Bancos a secas es la nueva);
  // «Conexión del banco» está hoy en Cuentas y extractos.
  { id: 'conciliados', tipo: 'pantalla', nombre: 'Conciliados', icono: 'hecho', ruta: `${R.bancos}/movimientos?ver=casados`, prefijos: [`${R.bancos}/movimientos`], pestanaTrabajo: 'Conciliados',
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'utilidades', grupo: 'Bancos', orden: 40 },
    ] },
  { id: 'prestamos', tipo: 'pantalla', nombre: 'Préstamos', icono: 'bancos', ruta: `${R.bancos}/prestamos`, prefijos: [`${R.bancos}/prestamos`], pestanaTrabajo: 'Préstamos y aplazamientos',
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'utilidades', grupo: 'Bancos', orden: 60 },
    ] },
  { id: 'reglas', tipo: 'pantalla', nombre: 'Reglas del banco', icono: 'utilidades', ruta: `${R.bancos}/reglas`, prefijos: [`${R.bancos}/reglas`], pestanaTrabajo: 'Reglas del banco',
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'utilidades', grupo: 'Bancos', orden: 70 },
    ] },
  { id: 'est.estLibroIva', tipo: 'pantalla', nombre: 'I.V.A.', icono: 'iva', ruta: R.estLibroIva, prefijos: [R.estLibroIva], pestanaTrabajo: 'Libro de I.V.A.',
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'listados-estimacion', grupo: 'Libros contables', orden: 10 },
    ] },
  { id: 'est.libroIngresos', tipo: 'pantalla', nombre: 'Ingresos', icono: 'emitidas', ruta: R.estLibroIngresos, prefijos: [R.estLibroIngresos], pestanaTrabajo: 'Libro de ingresos',
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'listados-estimacion', grupo: 'Libros contables', orden: 20 },
    ] },
  { id: 'est.libroGastos', tipo: 'pantalla', nombre: 'Gastos', icono: 'recibidas', ruta: R.estLibroGastos, prefijos: [R.estLibroGastos], pestanaTrabajo: 'Libro de gastos',
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'listados-estimacion', grupo: 'Libros contables', orden: 30 },
    ] },
  { id: 'est.libroBienes', tipo: 'pantalla', nombre: 'Bienes inversión', icono: 'amortizacion', ruta: R.estLibroBienes, prefijos: [R.estLibroBienes], pestanaTrabajo: 'Libro de bienes de inversión',
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'listados-estimacion', grupo: 'Libros contables', orden: 40 },
    ] },
  { id: 'est.estCuentaResultados', tipo: 'pantalla', nombre: 'Cuenta resultados', icono: 'pyg', ruta: R.estCuentaResultados, prefijos: [R.estCuentaResultados], pestanaTrabajo: 'Cuenta de resultados',
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'listados-estimacion', grupo: 'Libros contables', orden: 50 },
    ] },
  { id: 'est.estRegistroVentas', tipo: 'pantalla', nombre: 'Ventas e ingresos', icono: 'emitidas', ruta: R.estRegistroVentas, prefijos: [R.estRegistroVentas], pestanaTrabajo: 'Libro registro de ventas e ingresos',
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'listados-estimacion', grupo: 'Libros registro', orden: 10 },
    ] },
  { id: 'est.estRegistroCompras', tipo: 'pantalla', nombre: 'Compras y gastos', icono: 'recibidas', ruta: R.estRegistroCompras, prefijos: [R.estRegistroCompras], pestanaTrabajo: 'Libro registro de compras y gastos',
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'listados-estimacion', grupo: 'Libros registro', orden: 20 },
    ] },
  { id: 'est.estSuplidos', tipo: 'pantalla', nombre: 'Suplidos', icono: 'documentos', ruta: R.estSuplidos, prefijos: [R.estSuplidos], pestanaTrabajo: 'Libro de suplidos',
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'listados-estimacion', grupo: 'Libros registro', orden: 30 },
    ] },
  { id: 'erp10.financiera', tipo: 'apagado', nombre: 'Análisis financiero', icono: 'estados', ruta: null, prefijos: [],
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'financiera', grupo: 'Financiera', orden: 10 },
    ] },
  { id: 'anuales', tipo: 'pantalla', nombre: 'Cuentas anuales', icono: 'anuales', ruta: lib('anuales', 'cuentas-anuales'), prefijos: [`${R.libros}/anuales`], pestanaTrabajo: 'Cuentas anuales',
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'mercantil', grupo: 'Registro Mercantil', orden: 10 },
    ] },
  { id: 'erp10.sinFavoritos', tipo: 'apagado', nombre: 'Sin favoritos', icono: 'buscar', ruta: null, prefijos: [],
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'favoritos', grupo: 'Favoritos', orden: 10 },
    ] },

  // ── Facturación ───────────────────────────────────────────────────────────

  { id: 'repartidores', tipo: 'pantalla', nombre: 'Repartidores', icono: 'liquidaciones', ruta: R.repartidores, prefijos: [R.repartidores, 'documentos/catcher'], pestanaTrabajo: 'Repartidores', ve: { solo: 'hosteleria' },
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'importaciones', grupo: 'Repartidores', orden: 10, atajo: true },
      { menu: 'cinta', modulo: 'facturacion', pestana: 'compras', grupo: 'Compras', orden: 30 },
    ] },
  // E9b (maqueta E9, aprobada el 10/12) · Facturación › «Recibos y cobros»: el recibo del mes de cada cliente y su cobro.
  { id: 'recibosCobros', tipo: 'pantalla', nombre: 'Recibos y cobros', icono: 'cobros', ruta: R.recibosCobros, prefijos: [R.recibosCobros], pestanaTrabajo: 'Recibos y cobros', ve: { solo: 'gestoria' },
    en: [
      { menu: 'cinta', modulo: 'facturacion', pestana: 'ventas', grupo: 'Ventas', orden: 10 },
    ] },
  { id: 'cobros', tipo: 'pantalla', nombre: 'Cobros', icono: 'cobros', ruta: R.cobros, prefijos: [R.cobros], pestanaTrabajo: 'Cobros',
    en: [
      { menu: 'cinta', modulo: 'facturacion', pestana: 'ventas', grupo: 'Ventas', orden: 20 },
    ] },
  { id: 'liquidaciones', tipo: 'pantalla', nombre: 'Liquidaciones', icono: 'liquidaciones', ruta: R.liquidacionesVentas, prefijos: [R.liquidacionesVentas, 'compras/liquidacion'], pestanaTrabajo: 'Liquidaciones',
    en: [
      { menu: 'cinta', modulo: 'facturacion', pestana: 'ventas', grupo: 'Ventas', orden: 30 },
    ] },
  { id: 'mirar', tipo: 'pantalla', nombre: 'Qué tienes que mirar', icono: 'mirar', ruta: R.compras, prefijos: [R.compras], pestanaTrabajo: 'Compras',
    en: [
      { menu: 'cinta', modulo: 'facturacion', pestana: 'compras', grupo: 'Compras', orden: 10 },
    ] },
  { id: 'pagos', tipo: 'pantalla', nombre: 'Pagos', icono: 'pagos', ruta: R.pagos, prefijos: [R.pagos], pestanaTrabajo: 'Pagos',
    en: [
      { menu: 'cinta', modulo: 'facturacion', pestana: 'compras', grupo: 'Compras', orden: 20 },
    ] },

  // ── Impuestos (Obligaciones) ──────────────────────────────────────────────

  { id: 'sociedades', tipo: 'pantalla', nombre: 'Impuesto de sociedades', icono: 'empresa', ruta: `${R.impuestos}/sociedades`, prefijos: [`${R.impuestos}/sociedades`], pestanaTrabajo: 'Impuesto de sociedades',
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'sociedades', grupo: 'Impuesto de sociedades', orden: 10, atajo: true },
      { menu: 'cinta', modulo: 'impuestos', pestana: 'impuestos', grupo: 'Impuestos', orden: 40 },
    ] },
  // M130 · Obligaciones › Modelos › Pagos fraccionados (maqueta aprobada de autónomos, #130): el 130 y el 131 (M131c).
  { id: 'est.modelo130', tipo: 'pantalla', nombre: 'Modelo 130', icono: 'impuestos', ruta: R.estModelo130, prefijos: [R.estModelo130], pestanaTrabajo: 'Modelo 130',
    en: [
      { menu: 'cinta', modulo: 'impuestos', pestana: 'modelos', grupo: 'Pagos fraccionados', orden: 10 },
    ] },
  // M131c (19/12) · El 131 del autónomo en módulos (estimación objetiva): datos-base tecleados por actividad, rendimiento por fases y las 15 casillas.
  { id: 'est.modelo131', tipo: 'pantalla', nombre: 'Modelo 131', icono: 'impuestos', ruta: R.estModelo131, prefijos: [R.estModelo131], pestanaTrabajo: 'Modelo 131',
    en: [
      { menu: 'cinta', modulo: 'impuestos', pestana: 'modelos', grupo: 'Pagos fraccionados', orden: 20 },
    ] },
  // REN1 (19/12) · El rendimiento de cada actividad para la Renta, desde los mismos libros que el 130 del 4T.
  { id: 'est.renta', tipo: 'pantalla', nombre: 'Rendimiento para la Renta', icono: 'impuestos', ruta: R.estRenta, prefijos: [R.estRenta], pestanaTrabajo: 'Renta',
    en: [
      { menu: 'cinta', modulo: 'impuestos', pestana: 'modelos', grupo: 'Renta', orden: 10 },
    ] },
  // IVA1 (17/12) · Obligaciones › Modelos › I.V.A. › «Modelo 303»: el MISMO 303 de sociedades (el trimestre y su IVA del periodo),
  // que en un autónomo lee también sus libros de estimación (conta_impuesto_303_apuntes). Nada aparte (Julio, 17/12).
  // Abre el Trimestre (la misma pantalla que Impuestos › Trimestre, que se queda como «su sitio»).
  { id: 'est.modelo303', tipo: 'pantalla', nombre: 'Modelo 303', icono: 'impuestos', ruta: `${R.impuestos}/trimestre?de=modelos`, prefijos: [], pestanaTrabajo: 'Modelo 303',
    en: [
      { menu: 'cinta', modulo: 'impuestos', pestana: 'modelos', grupo: 'I.V.A.', orden: 10 },
    ] },
  { id: 'erp10.estModelo390', tipo: 'apagado', nombre: 'Modelo 390', icono: 'impuestos', ruta: null, prefijos: [],
    en: [
      { menu: 'cinta', modulo: 'impuestos', pestana: 'modelos', grupo: 'I.V.A.', orden: 20 },
    ] },
  { id: 'calendario', tipo: 'pantalla', nombre: 'Calendario', icono: 'calendario', ruta: R.impuestos, prefijos: [R.impuestos], pestanaTrabajo: 'Impuestos', contador: 'impuestos.calendario',
    en: [
      { menu: 'cinta', modulo: 'impuestos', pestana: 'impuestos', grupo: 'Impuestos', orden: 10 },
    ] },
  { id: 'trimestre', tipo: 'pantalla', nombre: 'Trimestre', icono: 'trimestre', ruta: `${R.impuestos}/trimestre`, prefijos: [`${R.impuestos}/trimestre`, `${R.impuestos}/empresa`, `${R.impuestos}/iva`], pestanaTrabajo: 'Trimestre',
    en: [
      { menu: 'cinta', modulo: 'impuestos', pestana: 'impuestos', grupo: 'Impuestos', orden: 20 },
    ] },
  { id: 'presentados', tipo: 'pantalla', nombre: 'Presentados', icono: 'presentados', ruta: `${R.impuestos}/presentados`, prefijos: [`${R.impuestos}/presentados`, `${R.impuestos}/anual`], pestanaTrabajo: 'Presentados', contador: 'impuestos.presentados',
    en: [
      { menu: 'cinta', modulo: 'impuestos', pestana: 'impuestos', grupo: 'Impuestos', orden: 30 },
    ] },
  { id: 'certificados', tipo: 'pantalla', nombre: 'Certificados', icono: 'certificados', ruta: `${R.impuestos}/certificados`, prefijos: [`${R.impuestos}/certificados`], pestanaTrabajo: 'Certificados', contador: 'impuestos.certificados',
    en: [
      { menu: 'cinta', modulo: 'impuestos', pestana: 'impuestos', grupo: 'Impuestos', orden: 50 },
    ] },

  // ── Administración ────────────────────────────────────────────────────────

  // Usuarios y entrada (06/12) · Administración › Configuración: la dirección del despacho (sale de «Mantenimiento de usuarios»).
  // E6 (07/12): la ventana «Configuración», con el menú a la izquierda (maqueta aprobada); antes, el calco de ERP10.
  { id: 'configuracion', tipo: 'pantalla', nombre: 'Configuración', icono: 'parametros', ruta: R.adminConfiguracion, prefijos: [R.adminConfiguracion], pestanaTrabajo: 'Configuración',
    en: [
      { menu: 'cinta', modulo: 'administracion', pestana: 'administracion', grupo: 'Configuración', orden: 10 },
    ] },
  // Usuarios y entrada (05/12) · Administración › Usuarios, como «Mantenimiento de usuarios» de ERP10.
  { id: 'usuarios', tipo: 'pantalla', nombre: 'Usuarios', icono: 'personas', ruta: R.adminUsuarios, prefijos: [R.adminUsuarios], pestanaTrabajo: 'Mantenimiento de usuarios',
    en: [
      { menu: 'cinta', modulo: 'administracion', pestana: 'administracion', grupo: 'Control de accesos', orden: 10 },
    ] },
  // Permisos (05/12) · «Control de accesos del usuario» (una sola ventana), la misma tabla vista desde el módulo y el informe.
  { id: 'informeAccesos', tipo: 'pantalla', nombre: 'Informe accesos', icono: 'mirar', ruta: R.adminInformeAccesos, prefijos: [R.adminInformeAccesos], pestanaTrabajo: 'Informe de accesos',
    en: [
      { menu: 'cinta', modulo: 'administracion', pestana: 'administracion', grupo: 'Control de accesos', orden: 20 },
    ] },
  { id: 'permisosUsuario', tipo: 'pantalla', nombre: 'Permisos por usuario', icono: 'personas', ruta: R.adminPermisos, prefijos: [R.adminPermisos], pestanaTrabajo: 'Permisos por usuario',
    en: [
      { menu: 'cinta', modulo: 'administracion', pestana: 'administracion', grupo: 'Control de accesos', orden: 30 },
    ] },
  { id: 'permisosModulo', tipo: 'pantalla', nombre: 'Permisos por módulo', icono: 'conceptos', ruta: R.adminPermisosModulo, prefijos: [R.adminPermisosModulo], pestanaTrabajo: 'Permisos por módulo',
    en: [
      { menu: 'cinta', modulo: 'administracion', pestana: 'administracion', grupo: 'Control de accesos', orden: 40 },
    ] },
  { id: 'erp10.exportacionEmpresa', tipo: 'apagado', nombre: 'Exportación empresa', icono: 'extracto', ruta: null, prefijos: [],
    en: [
      { menu: 'cinta', modulo: 'administracion', pestana: 'administracion', grupo: 'Utilidades empresas', orden: 10 },
    ] },
  // A01 · Administración › «Importación empresa» (Julio, 05/12: de ERP10 a Sumied los ~200 clientes de QBO, inactivos).
  { id: 'importacionEmpresa', tipo: 'pantalla', nombre: 'Importación empresa', icono: 'documentos', ruta: R.importarEmpresa, prefijos: [R.importarEmpresa], pestanaTrabajo: 'Importación empresa', ve: { soloAlguna: ['asesoria', 'gestoria'] },
    en: [
      { menu: 'cinta', modulo: 'administracion', pestana: 'administracion', grupo: 'Utilidades empresas', orden: 20 },
    ] },
  // A02 · «Eliminar empresa» (Julio, 05/12 21:52): no está en ERP10; va junto a «Importación empresa», en Utilidades empresas.
  // Como ella, solo de un despacho (asesoría o gestoría): el módulo A sale para toda cuenta, por «Usuarios».
  { id: 'eliminarEmpresa', tipo: 'pantalla', nombre: 'Eliminar empresa', icono: 'borrado', ruta: R.eliminarEmpresa, prefijos: [R.eliminarEmpresa], pestanaTrabajo: 'Eliminar empresa', ve: { soloAlguna: ['asesoria', 'gestoria'] },
    en: [
      { menu: 'cinta', modulo: 'administracion', pestana: 'administracion', grupo: 'Utilidades empresas', orden: 30 },
    ] },
  { id: 'erp10.certificadosDigitales', tipo: 'apagado', nombre: 'Certificados digitales', icono: 'certificados', ruta: null, prefijos: [],
    en: [
      { menu: 'cinta', modulo: 'administracion', pestana: 'administracion', grupo: 'Utilidades empresas', orden: 40 },
    ] },
  { id: 'erp10.asistenciaRemota', tipo: 'apagado', nombre: 'Asistencia remota', icono: 'utilidades', ruta: null, prefijos: [],
    en: [
      { menu: 'cinta', modulo: 'administracion', pestana: 'administracion', grupo: 'Otras utilidades', orden: 10 },
    ] },
  { id: 'erp10.copiaSeguridad', tipo: 'apagado', nombre: 'Copia de seguridad', icono: 'documentos', ruta: null, prefijos: [],
    en: [
      { menu: 'cinta', modulo: 'administracion', pestana: 'administracion', grupo: 'Otras utilidades', orden: 20 },
    ] },
  { id: 'erp10.procesarEmpresa', tipo: 'apagado', nombre: 'Procesar empresa', icono: 'parametros', ruta: null, prefijos: [],
    en: [
      { menu: 'cinta', modulo: 'administracion', pestana: 'administracion', grupo: 'Otras utilidades', orden: 30 },
    ] },

  // ── Despacho ──────────────────────────────────────────────────────────────

  // E7a · Despacho › Empresas (maqueta E7, estado 3): la lista de las empresas del despacho con su ficha.
  { id: 'empresasDespacho', tipo: 'pantalla', nombre: 'Empresas', icono: 'empresa', ruta: R.despachoEmpresas, prefijos: [R.despachoEmpresas], pestanaTrabajo: 'Empresas',
    en: [
      { menu: 'cinta', modulo: 'despacho', pestana: 'despacho', grupo: 'Empresas', orden: 10 },
    ] },
  // NAV1 (navegabilidad, 18/12) · CRT02 · Despacho › Certificados y notificaciones: hasta hoy sin menú (solo escribiendo la dirección).
  // LCN1b (27/12) · Las conexiones con Cegid (contabilidad y laboral), con botón propio.
  { id: 'conexionCegid', tipo: 'pantalla', nombre: 'Conexión con Cegid', icono: 'empresa', ruta: R.despachoConexionCegid, prefijos: [R.despachoConexionCegid], pestanaTrabajo: 'Conexión con Cegid', ve: { soloAlguna: ['asesoria', 'gestoria'] },
    en: [
      { menu: 'cinta', modulo: 'despacho', pestana: 'despacho', grupo: 'Empresas', orden: 50 },
    ] },
  // REC1 (02/01) · Los documentos que se han quedado a mitad de camino, de cualquier entrada.
  { id: 'queFalta', tipo: 'pantalla', nombre: 'Qué falta por llegar', icono: 'empresa', ruta: R.despachoQueFalta, prefijos: [R.despachoQueFalta], pestanaTrabajo: 'Qué falta por llegar', ve: { soloAlguna: ['asesoria', 'gestoria'] },
    en: [
      { menu: 'cinta', modulo: 'despacho', pestana: 'despacho', grupo: 'Empresas', orden: 15 },
    ] },
  // SEM1b (19/12) · Despacho › Empresas › Semáforo de autónomos: qué usa cada autónomo de ERP10 que Sumied aún no hace.
  { id: 'semaforoAutonomos', tipo: 'pantalla', nombre: 'Semáforo de autónomos', icono: 'empresa', ruta: 'despacho/semaforo-autonomos', prefijos: ['despacho/semaforo-autonomos'], pestanaTrabajo: 'Semáforo de autónomos',
    en: [
      { menu: 'cinta', modulo: 'despacho', pestana: 'despacho', grupo: 'Empresas', orden: 20 },
    ] },
  // GRE1 (26/12) · Los grupos de empresas del despacho y sus informes juntos.
  { id: 'gruposEmpresas', tipo: 'pantalla', nombre: 'Grupos de empresas', icono: 'empresa', ruta: R.grupos, prefijos: [R.grupos], pestanaTrabajo: 'Grupos de empresas',
    en: [
      { menu: 'cinta', modulo: 'despacho', pestana: 'despacho', grupo: 'Empresas', orden: 30 },
    ] },
  { id: 'gruposInformes', tipo: 'pantalla', nombre: 'Informes del grupo', icono: 'acumulados', ruta: R.gruposInformes, prefijos: [R.gruposInformes], pestanaTrabajo: 'Informes del grupo',
    en: [
      { menu: 'cinta', modulo: 'despacho', pestana: 'despacho', grupo: 'Empresas', orden: 40 },
    ] },
  // GRE1 · El del grupo de la empresa abierta: sociedades y autónomos (del autónomo, su IVA), en una cuenta que lleva clientes.
  { id: 'informeGrupo', tipo: 'pantalla', nombre: 'Informes del grupo', icono: 'acumulados', ruta: R.informeGrupo, prefijos: [R.informeGrupo], pestanaTrabajo: 'Informes del grupo', ve: { soloAlguna: ['asesoria', 'gestoria'] },
    en: [
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'listados', grupo: 'Generales', orden: 900 },
      { menu: 'cinta', modulo: 'contabilidad', pestana: 'listados-estimacion', grupo: 'Libros contables', orden: 900 },
    ] },
  // NOT1 (24/12) · El buzón de notificaciones oficiales de todos los clientes.
  { id: 'notificacionesDespacho', tipo: 'pantalla', nombre: 'Notificaciones', icono: 'certificados', ruta: 'despacho/notificaciones', prefijos: ['despacho/notificaciones'], pestanaTrabajo: 'Notificaciones',
    en: [
      { menu: 'cinta', modulo: 'despacho', pestana: 'despacho', grupo: 'Certificados', orden: 5 },
    ] },
  // SIM2 y SUB2 (31/12) · El simulacro de inspección con las cartas parecidas, y las subvenciones que encajan a cada cliente.
  { id: 'simulacroInspeccion', tipo: 'pantalla', nombre: 'Simulacro de inspección', icono: 'certificados', ruta: 'despacho/simulacro', prefijos: ['despacho/simulacro'], pestanaTrabajo: 'Simulacro de inspección',
    en: [
      { menu: 'cinta', modulo: 'despacho', pestana: 'despacho', grupo: 'Certificados', orden: 6 },
    ] },
  // NOT5 (31/12) · El informe del año de cada cliente y la radiografía para la primera reunión.
  { id: 'servicioNotificaciones', tipo: 'pantalla', nombre: 'Informes para clientes', icono: 'certificados', ruta: 'despacho/servicio', prefijos: ['despacho/servicio'], pestanaTrabajo: 'Informes para clientes',
    en: [
      { menu: 'cinta', modulo: 'despacho', pestana: 'despacho', grupo: 'Certificados', orden: 6.5 },
    ] },
  { id: 'subvencionesDespacho', tipo: 'pantalla', nombre: 'Subvenciones', icono: 'certificados', ruta: 'despacho/subvenciones', prefijos: ['despacho/subvenciones'], pestanaTrabajo: 'Subvenciones',
    en: [
      { menu: 'cinta', modulo: 'despacho', pestana: 'despacho', grupo: 'Certificados', orden: 7 },
    ] },
  { id: 'certificadosDespacho', tipo: 'pantalla', nombre: 'Certificados y notificaciones', icono: 'certificados', ruta: 'despacho/certificados', prefijos: ['despacho/certificados'], pestanaTrabajo: 'Certificados y notificaciones',
    en: [
      { menu: 'cinta', modulo: 'despacho', pestana: 'despacho', grupo: 'Certificados', orden: 10 },
    ] },
  { id: 'despacho', tipo: 'pantalla', nombre: 'Clientes del despacho', icono: 'despacho', ruta: `${R.impuestos}/clientes`, prefijos: [`${R.impuestos}/clientes`], pestanaTrabajo: 'Clientes del despacho', ve: { solo: 'asesoria' },
    en: [
      { menu: 'cinta', modulo: 'despacho', pestana: 'clientes', grupo: 'Asesoría', orden: 10 },
    ] },
  // X35 · El Inicio de «Clientes y cuotas»: el mes de un vistazo.
  { id: 'inicioGestoria', tipo: 'pantalla', nombre: 'El mes de un vistazo', icono: 'clientes', ruta: R.inicioGestoria, prefijos: [R.inicioGestoria], pestanaTrabajo: 'Inicio', ve: { solo: 'gestoria' },
    en: [
      { menu: 'cinta', modulo: 'despacho', pestana: 'clientes', grupo: 'Gestoría', orden: 10 },
    ] },
  { id: 'cuotas', tipo: 'pantalla', nombre: 'Clientes y cuotas', icono: 'clientes', ruta: R.clientesCuotas, prefijos: [R.clientesCuotas], pestanaTrabajo: 'Clientes y cuotas', ve: { solo: 'gestoria' },
    en: [
      { menu: 'cinta', modulo: 'despacho', pestana: 'clientes', grupo: 'Gestoría', orden: 20 },
    ] },
  // R21 (27/11) · «Facturar el mes»: el asistente de cinco pasos.
  { id: 'facturarMes', tipo: 'pantalla', nombre: 'Facturar el mes', icono: 'facturacion', ruta: R.facturarMes, prefijos: [R.facturarMes], pestanaTrabajo: 'Facturar el mes', ve: { solo: 'gestoria' },
    en: [
      { menu: 'cinta', modulo: 'despacho', pestana: 'clientes', grupo: 'Gestoría', orden: 30 },
    ] },
  // Q10 (25/11) · «Facturas del mes»: lo cobrado por GoCardless frente a la facturación de Cegid (antes, sin enlace aquí).
  { id: 'facturasMes', tipo: 'pantalla', nombre: 'Facturas del mes', icono: 'facturacion', ruta: R.facturasCuotas, prefijos: [R.facturasCuotas], pestanaTrabajo: 'Facturas del mes', ve: { solo: 'gestoria' },
    en: [
      { menu: 'cinta', modulo: 'despacho', pestana: 'clientes', grupo: 'Gestoría', orden: 40 },
    ] },
  // PCO1 (31/12) · «Próximo cobro»: qué se va a cobrar, a quién y por qué cambia. Solo lee.
  { id: 'cobrosDespacho', tipo: 'pantalla', nombre: 'Próximo cobro', icono: 'cobros', ruta: R.cobrosDespacho, prefijos: [R.cobrosDespacho], pestanaTrabajo: 'Próximo cobro', ve: { solo: 'gestoria' },
    en: [
      { menu: 'cinta', modulo: 'despacho', pestana: 'clientes', grupo: 'Gestoría', orden: 5 },
    ] },
  // CUO1 (19/12) · «Cuotas del mes»: cada cuota frente a GoCardless, con Excel e «Igualar a GoCardless».
  { id: 'cuotasMes', tipo: 'pantalla', nombre: 'Lo previsto del mes', icono: 'facturacion', ruta: R.cuotasDelMes, prefijos: [R.cuotasDelMes], pestanaTrabajo: 'Lo previsto del mes', ve: { solo: 'gestoria' },
    en: [
      { menu: 'cinta', modulo: 'despacho', pestana: 'clientes', grupo: 'Gestoría', orden: 42 },
    ] },
  // IND-C2 · «Frente a GoCardless»: Sumied frente a GoCardless, cuota a cuota (la bandeja de diferencias).
  { id: 'frenteGocardless', tipo: 'pantalla', nombre: 'Frente a GoCardless', icono: 'cobros', ruta: R.bandejaGc, prefijos: [R.bandejaGc], pestanaTrabajo: 'Frente a GoCardless', ve: { solo: 'gestoria' },
    en: [
      { menu: 'cinta', modulo: 'despacho', pestana: 'clientes', grupo: 'Gestoría', orden: 45 },
    ] },
  { id: 'tarifas', tipo: 'pantalla', nombre: 'Tarifa y paquetes', icono: 'liquidaciones', ruta: R.tarifasGestoria, prefijos: [R.tarifasGestoria], pestanaTrabajo: 'Tarifa y paquetes', ve: { solo: 'gestoria' },
    en: [
      { menu: 'cinta', modulo: 'despacho', pestana: 'clientes', grupo: 'Gestoría', orden: 50 },
    ] },

  // ── Ajustes y menú de la persona (sin botón en la cinta) ──────────────────

  { id: 'ajustes.impuestos', tipo: 'pantalla', nombre: 'Tus impuestos', ruta: 'ajustes/impuestos', prefijos: ['ajustes/impuestos'],
    en: [
      { menu: 'ajustes', grupo: 'Empresa', orden: 20, id: 'impuestos' },
      { menu: 'persona', orden: 20 },
    ] },
  { id: 'ajustes.socios', tipo: 'pantalla', nombre: 'Socios y cargos', ruta: 'ajustes/socios', prefijos: ['ajustes/socios'],
    en: [
      { menu: 'ajustes', grupo: 'Empresa', orden: 30, id: 'socios' },
      { menu: 'persona', orden: 30 },
    ] },
  { id: 'ajustes.numeracion', tipo: 'pantalla', nombre: 'Numeración', ruta: 'ajustes/tablas/numeracion', prefijos: ['ajustes/tablas/numeracion'],
    en: [
      { menu: 'ajustes', grupo: 'Contabilidad', orden: 70, id: 'numeracion' },
    ] },
  // AUT1 · Por dónde entran los papeles de la empresa, qué contabiliza Sumied solo y qué queda para una persona.
  { id: 'ajustes.automatizacion', tipo: 'pantalla', nombre: 'Automatización', ruta: 'ajustes/automatizacion', prefijos: ['ajustes/automatizacion'], sinonimos: ['cómo entran las facturas', 'Drive', 'apuntar solo', 'contabilizar solo', 'remitentes'],
    en: [
      { menu: 'ajustes', grupo: 'Contabilidad', orden: 65, id: 'automatizacion' },
      { menu: 'persona', orden: 45 },
    ] },
  { id: 'ajustes.apuntar-solo', tipo: 'pantalla', nombre: 'Apuntar solo lo seguro', ruta: 'ajustes/apuntar-solo', prefijos: ['ajustes/apuntar-solo'],
    en: [
      { menu: 'ajustes', grupo: 'Contabilidad', orden: 80, id: 'apuntar-solo' },
      { menu: 'persona', orden: 50 },
    ] },
  { id: 'ajustes.certificados', tipo: 'pantalla', nombre: 'Certificados y accesos', ruta: 'ajustes/certificados', prefijos: ['ajustes/certificados'], aunNo: 'El certificado digital y los accesos a la sede de Hacienda llegan con la presentación de impuestos.',
    en: [
      { menu: 'ajustes', grupo: 'Contabilidad', orden: 90, id: 'certificados' },
      { menu: 'persona', orden: 60 },
    ] },
  { id: 'ajustes.correo-facturas', tipo: 'pantalla', nombre: 'Correo de facturas', ruta: 'ajustes/correo-facturas', prefijos: ['ajustes/correo-facturas'],
    en: [
      { menu: 'ajustes', grupo: 'Compras', orden: 100, id: 'correo-facturas' },
      { menu: 'persona', orden: 70 },
    ] },
  { id: 'ajustes.verifactu', tipo: 'pantalla', nombre: 'Verifactu', ruta: 'ajustes/verifactu', prefijos: ['ajustes/verifactu'],
    en: [
      { menu: 'ajustes', grupo: 'Facturación', orden: 110, id: 'verifactu' },
      { menu: 'persona', orden: 80 },
    ] },
  { id: 'ajustes.cobros', tipo: 'pantalla', nombre: 'Cobros', ruta: 'ajustes/cobros', prefijos: ['ajustes/cobros'],
    en: [
      { menu: 'ajustes', grupo: 'Facturación', orden: 120, id: 'cobros' },
      { menu: 'persona', orden: 90 },
    ] },
  { id: 'ajustes.pagos', tipo: 'pantalla', nombre: 'Formas de pago y TPV', ruta: 'ajustes/pagos', prefijos: ['ajustes/pagos'], sinonimos: ['Redsys', 'Bizum', 'Stripe', 'pasarela', 'tarjeta', 'domiciliación', 'GoCardless', 'transferencia', 'enlace de pago'],
    en: [
      { menu: 'ajustes', grupo: 'Pagos y TPV', orden: 130, id: 'pagos' },
      { menu: 'persona', orden: 100 },
    ] },
  { id: 'ajustes.ventas-por-dia', tipo: 'pantalla', nombre: 'Ventas por día', ruta: 'ajustes/ventas-por-dia', prefijos: ['ajustes/ventas-por-dia'], ve: { solo: 'tpv' },
    en: [
      { menu: 'ajustes', grupo: 'Ventas', orden: 140, id: 'ventas-por-dia' },
      { menu: 'persona', orden: 110 },
    ] },
  { id: 'ajustes.personas', tipo: 'pantalla', nombre: 'Usuarios', ruta: 'ajustes/personas', prefijos: ['ajustes/personas'],
    en: [
      { menu: 'ajustes', grupo: 'Acceso y avisos', orden: 150, id: 'personas' },
      { menu: 'persona', orden: 120 },
    ] },
  { id: 'ajustes.cuenta', tipo: 'pantalla', nombre: 'Tu cuenta', ruta: 'ajustes/cuenta', prefijos: ['ajustes/cuenta'], ve: { solo: 'demo' },
    en: [
      { menu: 'ajustes', grupo: 'Acceso y avisos', orden: 160, id: 'cuenta' },
      { menu: 'persona', orden: 130 },
    ] },
  { id: 'ajustes.avisos', tipo: 'pantalla', nombre: 'Avisos', ruta: 'ajustes/avisos', prefijos: ['ajustes/avisos'], aunNo: `Qué te avisa ${MARCA.nombre} y por dónde llega en un encargo propio.`,
    en: [
      { menu: 'ajustes', grupo: 'Acceso y avisos', orden: 170, id: 'avisos' },
      { menu: 'persona', orden: 140 },
    ] },
  { id: 'ajustes.folvy', tipo: 'pantalla', nombre: `Lo que ha hecho ${MARCA.nombre}`, ruta: 'ajustes/folvy', prefijos: ['ajustes/folvy'],
    en: [
      { menu: 'ajustes', grupo: 'Acceso y avisos', orden: 180, id: 'folvy' },
      { menu: 'persona', orden: 150 },
    ] },
  { id: 'novedades', tipo: 'pantalla', nombre: 'Novedades', ruta: R.novedades, prefijos: [R.novedades],
    en: [
      { menu: 'persona', orden: 160 },
    ] },
]

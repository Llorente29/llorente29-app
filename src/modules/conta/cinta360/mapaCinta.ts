// src/modules/conta/cinta360/mapaCinta.ts
//
// Paso 2 de Sumied (20/12) · LO QUE ENSEÑA LA CINTA, como datos y nada más. La maqueta no es definitiva (Julio, 20/12):
// cambiar un módulo, un grupo, un botón, su nombre, su icono o adónde lleva es cambiar una línea de aquí, sin tocar ningún
// componente. Los colores y tamaños están en cinta360.css (sus variables, arriba del todo); el dibujo, en MarcoCinta.tsx.
//
// Cada botón lleva a una pantalla que YA existe (`ruta`, relativa al módulo, la misma de module.tsx) o a ninguna (null):
// entonces se ve apagado, con «Aún no está en Sumied», como en la cinta del núcleo (19s). No se esconde nada (regla 7).
// La prueba (tests/unit/modules/conta/cinta360/mapaCinta.test.ts) comprueba que cada `ruta` es un `path:` de module.tsx.
//
// Sin React a propósito: los iconos van por nombre (iconos.ts los resuelve), para que esto se lea y se pruebe solo.

import { CONTA } from '@/config/navegacion'

/** El nombre de un icono de iconos.ts. */
export type NombreIcono =
  | 'casa' | 'gente' | 'embudo' | 'libro' | 'banco' | 'sello' | 'nomina' | 'carpeta' | 'regalo' | 'euro' | 'reloj' | 'mapa'
  | 'campana' | 'buzon' | 'check' | 'mas' | 'grafica' | 'enviar' | 'nube' | 'firma' | 'llave' | 'portal' | 'chat' | 'cierre'
  | 'cursos' | 'empresa'

export interface BotonCinta {
  id: string
  nombre: string
  /** El icono grande. Si el botón es un modelo (111, 303…), `numero` en su lugar. */
  icono?: NombreIcono
  numero?: string
  /** Relativa al módulo (`CONTA.rutas.*` o un `path:` literal de module.tsx). null: aún no hay pantalla. */
  ruta: string | null
}

export interface GrupoCinta { titulo: string; botones: readonly BotonCinta[] }

export interface ModuloCinta {
  id: string
  nombre: string
  icono: NombreIcono
  grupos: readonly GrupoCinta[]
}

const R = CONTA.rutas
const b = (id: string, nombre: string, icono: NombreIcono, ruta: string | null): BotonCinta => ({ id, nombre, icono, ruta })
/** Una pantalla de Libros (`libros/:area/:accion`). */
const libro = (area: string, accion: string): string => R.librosAccion.replace(':area', area).replace(':accion', accion)
const modelo = (numero: string, nombre: string, ruta: string | null): BotonCinta => ({ id: `m${numero}`, nombre, numero, ruta })

/** Los módulos, en el orden de las pestañas (maqueta «Cinta de módulos de Sumied», 20/12). */
export const MODULOS_CINTA: readonly ModuloCinta[] = [
  { id: 'inicio', nombre: 'Inicio', icono: 'casa', grupos: [
    // Julio, 21/12: la cinta es la plantilla para vender, con la forma de trabajar de la barra clara dentro: Hoy (lo hecho
    // y lo que espera tu sí) es el Inicio, y la Bandeja (aprobar en bloque, una a una, Corregir) tiene su botón.
    { titulo: 'Hoy', botones: [b('hoy', 'Hoy', 'casa', R.inicio), b('resumen', 'Resumen', 'grafica', R.resumenCinta), b('vence', 'Vencimientos', 'reloj', R.impuestos)] },
    { titulo: 'Avisos', botones: [b('notif', 'Notificaciones', 'campana', null), b('bandeja', 'Bandeja', 'buzon', R.bandeja)] },
    { titulo: 'Sumied', botones: [b('mapa', 'Mapa de módulos', 'mapa', null)] },
  ] },
  { id: 'clientes', nombre: 'Clientes', icono: 'gente', grupos: [
    { titulo: 'Cartera', botones: [b('empresas', 'Empresas', 'empresa', R.despachoEmpresas), b('ficha', 'Ficha 360', 'carpeta', R.fichaCliente), b('alta', 'Alta', 'mas', R.alta)] },
    { titulo: 'Seguimiento', botones: [b('semaforo', 'Semáforo', 'check', 'despacho/semaforo-autonomos')] },
    { titulo: 'Portal del cliente', botones: [b('portal', 'Portal', 'portal', null), b('invitar', 'Invitar', 'enviar', null)] },
  ] },
  { id: 'crm', nombre: 'CRM', icono: 'embudo', grupos: [
    // Julio, 20/12: «el CRM está como dividido por sitios». Todo lo del CRM, aquí y solo aquí.
    { titulo: 'Hoy', botones: [b('hoy', 'Hoy', 'casa', 'crm/hoy'), b('tareas', 'Tareas', 'check', 'crm/tareas')] },
    { titulo: 'Clientes', botones: [b('clientes', 'Clientes', 'gente', 'crm/clientes'), b('importar', 'Importar', 'nube', 'crm/clientes/importar'), b('duplicados', 'Duplicados', 'carpeta', 'crm/clientes/duplicados')] },
    { titulo: 'Comunicación', botones: [b('whatsapp', 'WhatsApp', 'chat', 'crm/chat'), b('plantillas', 'Plantillas', 'enviar', 'crm/plantillas')] },
    { titulo: 'Ventas', botones: [b('embudo', 'Embudo', 'embudo', null), b('propuestas', 'Propuestas', 'nomina', null), b('cobros', 'Cobros', 'euro', 'crm/cobros')] },
    { titulo: 'Análisis', botones: [b('indicadores', 'Indicadores', 'grafica', 'crm/indicadores'), b('informes', 'Informes', 'grafica', 'crm/informes')] },
    { titulo: 'Equipo', botones: [b('equipo', 'Equipo', 'gente', 'crm/equipo')] },
  ] },
  { id: 'contabilidad', nombre: 'Contabilidad', icono: 'libro', grupos: [
    { titulo: 'Asientos', botones: [b('diario', 'Diario', 'libro', R.libroDiario), b('nuevo', 'Nuevo', 'mas', R.nuevoAsiento), b('proponer', 'Proponer', 'check', null)] },
    { titulo: 'Libros', botones: [b('mayor', 'Mayor', 'libro', libro('mayor', 'libro-mayor')), b('balance', 'Balance', 'grafica', libro('balances', 'balance')), b('resultados', 'Resultados', 'grafica', R.analisis)] },
    { titulo: 'Cierre', botones: [b('cierreMes', 'Cierre mes', 'cierre', libro('cierre', 'cerrar-mes')), b('cierreAnual', 'Cierre anual', 'cierre', libro('cierre', 'cierre-ejercicio'))] },
    { titulo: 'Activos', botones: [b('amortizar', 'Amortizar', 'reloj', null)] },
  ] },
  { id: 'finanzas', nombre: 'Finanzas', icono: 'banco', grupos: [
    { titulo: 'Bancos', botones: [b('cuentas', 'Cuentas', 'banco', R.bancos), b('casar', 'Casar', 'check', R.conciliar), b('importar', 'Importar', 'nube', R.bancosPestana.replace(':pestana', 'subir'))] },
    { titulo: 'Tesorería', botones: [b('prevision', 'Previsión', 'grafica', null), b('remesas', 'Remesas', 'euro', R.remesasPagos)] },
    { titulo: 'Facturación', botones: [b('emitidas', 'Emitidas', 'nomina', R.facturasVenta), b('recibidas', 'Recibidas', 'buzon', R.documentos), b('verifactu', 'Verifactu', 'sello', null)] },
  ] },
  { id: 'fiscal', nombre: 'Fiscal', icono: 'sello', grupos: [
    { titulo: 'Periódicas', botones: [modelo('111', 'Retenciones', R.impuestos), modelo('115', 'Alquileres', R.impuestos), modelo('130', 'IRPF', R.impuestos), modelo('303', 'IVA', R.impuestos)] },
    { titulo: 'Informativas', botones: [modelo('190', 'Resumen ret.', R.impuestos), modelo('347', 'Terceros', R.impuestos), modelo('390', 'IVA anual', R.impuestos)] },
    { titulo: 'Campañas', botones: [b('campana', 'Campaña', 'reloj', null), b('renta', 'Renta', 'gente', 'renta')] },
    { titulo: 'Envío', botones: [b('presentar', 'Presentar', 'nube', null), b('notificaciones', 'Notificaciones', 'campana', null)] },
  ] },
  { id: 'laboral', nombre: 'Laboral', icono: 'nomina', grupos: [
    { titulo: 'Nóminas', botones: [b('nominas', 'Nóminas', 'nomina', R.laboral), b('calcular', 'Calcular', 'check', null), b('incidencias', 'Incidencias', 'campana', null)] },
    { titulo: 'Seguridad Social', botones: [b('liquidacion', 'Liquidación', 'sello', null), b('afiliacion', 'Afiliación', 'gente', null)] },
    { titulo: 'Contratos', botones: [b('contratos', 'Contratos', 'firma', null), b('convenios', 'Convenios', 'libro', null)] },
  ] },
  { id: 'mercantil', nombre: 'Mercantil', icono: 'carpeta', grupos: [
    { titulo: 'Sociedades', botones: [b('libros', 'Libros', 'libro', null), b('cuentasAnuales', 'Cuentas anuales', 'grafica', null), b('actas', 'Actas', 'firma', null)] },
    { titulo: 'Documentos', botones: [b('documentos', 'Documentos', 'carpeta', R.documentos), b('firmas', 'Firmas', 'firma', null), b('certificados', 'Certificados', 'llave', 'despacho/certificados')] },
  ] },
  { id: 'extras', nombre: 'Extras', icono: 'regalo', grupos: [
    { titulo: 'Catálogo', botones: [b('catalogo', 'Catálogo', 'regalo', null), b('activar', 'Activar', 'mas', null)] },
    { titulo: 'En tus clientes', botones: [b('fichajes', 'Fichajes', 'reloj', null), b('formacion', 'Formación', 'cursos', null), b('redes', 'Redes', 'chat', null)] },
  ] },
  { id: 'despacho', nombre: 'Despacho', icono: 'euro', grupos: [
    { titulo: 'Cobros', botones: [b('cuotas', 'Cuotas', 'euro', R.clientesCuotas), b('recibos', 'Recibos', 'banco', R.recibosCobros), b('tarifas', 'Tarifas', 'nomina', R.tarifasGestoria)] },
    { titulo: 'Rentabilidad', botones: [b('horas', 'Horas', 'reloj', null)] },
    { titulo: 'Equipo', botones: [b('permisos', 'Permisos', 'llave', R.adminPermisos)] },
  ] },
]

/** El módulo por su id; si no existe, el primero (Inicio). */
export function moduloCinta(id: string): ModuloCinta {
  return MODULOS_CINTA.find((m) => m.id === id) ?? MODULOS_CINTA[0]
}

/** Todos los botones, con su módulo y grupo: para el buscador y para la prueba. */
export function todosLosBotones(): { modulo: ModuloCinta; grupo: GrupoCinta; boton: BotonCinta }[] {
  return MODULOS_CINTA.flatMap((modulo) => modulo.grupos.flatMap((grupo) => grupo.botones.map((boton) => ({ modulo, grupo, boton }))))
}

/** De qué módulo es cada zona de pantallas sin botón propio. Gana la dirección más larga. */
const RAICES: Readonly<Record<string, string>> = {
  crm: 'crm', libros: 'contabilidad', bancos: 'finanzas', laboral: 'laboral', administracion: 'despacho', impuestos: 'fiscal',
  compras: 'finanzas', ventas: 'finanzas', 'ventas/clientes-y-cuotas': 'despacho', facturacion: 'finanzas', 'clientes-y-proveedores': 'finanzas',
  plan: 'contabilidad', 'ajustes/plan': 'contabilidad', 'ajustes/series': 'contabilidad', 'ajustes/parametros': 'contabilidad', 'ajustes/analitica': 'contabilidad',
  // Los libros del autónomo son su contabilidad; sus modelos y el rendimiento para la Renta, fiscal.
  estimacion: 'contabilidad', 'estimacion/revisar-el-banco': 'finanzas', 'estimacion/modelo-130': 'fiscal', 'estimacion/modelo-131': 'fiscal',
  'estimacion/ajustes-130': 'fiscal', 'estimacion/renta': 'fiscal',
}

/**
 * El módulo al que pertenece la pantalla abierta: el del botón que lleva a ella o, si se ha entrado más adentro (la ficha
 * de un cliente), el del botón de más cerca o el de su zona (RAICES), tenga botón o no. Si ninguno, Inicio.
 */
export function moduloDeLaRuta(pathname: string, completa: (relativa: string) => string): string {
  const inicio = MODULOS_CINTA[0].id
  const conRuta = todosLosBotones().flatMap(({ modulo, boton }) => (boton.ruta === null ? [] : [{ id: modulo.id, ruta: completa(boton.ruta) }]))
  const exacto = conRuta.find((x) => x.ruta === pathname)
  if (exacto) return exacto.id
  const raiz = Object.keys(RAICES).sort((x, y) => y.length - x.length).find((r) => `${pathname}/`.startsWith(`${completa(r)}/`))
  if (raiz) return RAICES[raiz]
  const cerca = conRuta.filter((x) => pathname.startsWith(`${x.ruta}/`)).sort((x, y) => y.ruta.length - x.ruta.length)[0]
  return cerca?.id ?? inicio
}

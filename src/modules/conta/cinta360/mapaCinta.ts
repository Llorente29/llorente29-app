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
import { MARCA_CRM } from '@/modules/conta/crm/menu'
import type { Condicion } from '@/modules/conta/mapa/condiciones'

/** El nombre de un icono de iconos.ts. */
export type NombreIcono =
  | 'casa' | 'gente' | 'embudo' | 'nexo' | 'libro' | 'banco' | 'sello' | 'nomina' | 'carpeta' | 'regalo' | 'euro' | 'reloj' | 'mapa'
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
  /** Sale solo donde salía en el menú de antes (la empresa, la cuenta o la persona): lo dice el mapa, no esto (queSale.ts). */
  segun?: true
}

export interface GrupoCinta {
  titulo: string
  /** Lo de uso diario, a la vista. */
  botones: readonly BotonCinta[]
  /** Lo demás del grupo, en su «Más» (Julio, 22/12): nada del menú de antes se queda sin entrada. */
  mas?: readonly BotonCinta[]
  /** El grupo entero, solo en una empresa con plan de cuentas o solo en un autónomo en estimación. */
  solo?: Extract<Condicion, 'plan_general' | 'estimacion'>
}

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
const anual = (numero: string): string => R.impuestoAnual.replace(':ejercicio', 'actual').replace(':modelo', numero)
/** Las páginas de Laboral cuelgan todas de la suya. */
const lab = (pagina: string): string => `${R.laboral}/${pagina}`
/** El mismo botón, pero solo donde salía en el menú de antes. */
const s = (boton: BotonCinta): BotonCinta => ({ ...boton, segun: true })
/** Una línea de un «Más»: sin icono, y solo donde salía en el menú de antes. */
const p = (id: string, nombre: string, ruta: string): BotonCinta => ({ id, nombre, ruta, segun: true })
/** Una línea de un «Más» que sale siempre. */
const f = (id: string, nombre: string, ruta: string | null): BotonCinta => ({ id, nombre, ruta })
const TRIMESTRE = `${R.impuestos}/trimestre?de=modelos`

/** Los módulos, en el orden de las pestañas (maqueta «Cinta de módulos de Sumied», 20/12). */
export const MODULOS_CINTA: readonly ModuloCinta[] = [
  { id: 'inicio', nombre: 'Inicio', icono: 'casa', grupos: [
    // Julio, 21/12: la cinta es la plantilla para vender, con esta forma de trabajar dentro: Hoy (lo hecho
    // y lo que espera tu sí) es el Inicio, y la Bandeja (aprobar en bloque, una a una, Corregir) tiene su botón.
    { titulo: 'Hoy', botones: [b('hoy', 'Hoy', 'casa', R.inicio), b('resumen', 'Resumen', 'grafica', R.resumenCinta), b('vence', 'Vencimientos', 'reloj', R.impuestos)] },
    { titulo: 'Avisos', botones: [b('bandeja', 'Bandeja', 'buzon', R.bandeja), s(b('hecho', 'Hecho por Sumied', 'check', R.bancosPestana.replace(':pestana', 'hecho'))), b('notif', 'Notificaciones', 'campana', 'despacho/notificaciones')] },
    { titulo: 'Documentos', botones: [b('documentos', 'Documentos', 'carpeta', R.puerta), b('esperas', 'Qué esperas', 'reloj', R.queEsperas)] },
    { titulo: 'Sumied', botones: [b('novedades', 'Novedades', 'campana', R.novedades), b('mapa', 'Mapa de módulos', 'mapa', null)] },
  ] },
  { id: 'clientes', nombre: 'Clientes', icono: 'gente', grupos: [
    { titulo: 'Cartera', botones: [b('empresas', 'Empresas', 'empresa', R.despachoEmpresas), b('ficha', 'Ficha 360', 'carpeta', R.fichaCliente), b('alta', 'Alta', 'mas', R.alta)],
      mas: [p('importarEmpresa', 'Importar una empresa', R.importarEmpresa), p('eliminarEmpresa', 'Eliminar una empresa', R.eliminarEmpresa),
        p('gruposEmpresas', 'Grupos de empresas', R.grupos), p('gruposInformes', 'Informes del grupo', R.gruposInformes)] },
    { titulo: 'Seguimiento', botones: [b('semaforo', 'Semáforo', 'check', 'despacho/semaforo-autonomos'), s(b('impuestosClientes', 'Sus impuestos', 'sello', `${R.impuestos}/clientes`))] },
    { titulo: 'Portal del cliente', botones: [b('portal', 'Portal', 'portal', null), b('invitar', 'Invitar', 'enviar', null)] },
  ] },
  { id: 'crm', nombre: MARCA_CRM.nombre, icono: 'nexo', grupos: [
    // Julio, 20/12: «el CRM está como dividido por sitios». Todo lo del CRM, aquí y solo aquí.
    { titulo: 'Hoy', botones: [b('hoy', 'Hoy', 'casa', 'crm/hoy'), b('bandeja', 'Bandeja', 'buzon', 'crm'), b('tareas', 'Tareas', 'check', 'crm/tareas'), b('agentes', 'Agentes', 'chat', 'crm/agentes')] },
    { titulo: 'Clientes', botones: [b('clientes', 'Clientes', 'gente', 'crm/clientes'), b('constituciones', 'Constituciones', 'empresa', 'crm/embudos?embudo=constituciones')], mas: [f('importar', 'Importar clientes', 'crm/clientes/importar'), f('duplicados', 'Duplicados', 'crm/clientes/duplicados')] },
    { titulo: 'Comunicación', botones: [b('whatsapp', 'WhatsApp', 'chat', 'crm/chat'), b('plantillas', 'Plantillas', 'enviar', 'crm/plantillas')] },
    { titulo: 'Ventas', botones: [b('cobros', 'Cobros', 'euro', 'crm/embudos?embudo=cobros'), b('embudos', 'Embudos', 'embudo', 'crm/embudos'), b('propuestas', 'Propuestas', 'nomina', null)] },
    { titulo: 'Análisis', botones: [b('indicadores', 'Indicadores', 'grafica', 'crm/indicadores'), b('informes', 'Informes', 'grafica', 'crm/informes')] },
    { titulo: 'Equipo', botones: [b('equipo', 'Equipo', 'gente', 'crm/equipo')], mas: [f('copiaBitrix', 'Copia de Bitrix24', 'crm/copia-bitrix'), f('repartoBitrix', 'Reparto y usuarios', 'crm/responsables-bitrix')] },
  ] },
  { id: 'contabilidad', nombre: 'Contabilidad', icono: 'libro', grupos: [
    // La empresa con plan de cuentas.
    { titulo: 'Asientos', solo: 'plan_general', botones: [b('diario', 'Diario', 'libro', R.libroDiario), b('nuevo', 'Nuevo', 'mas', R.nuevoAsiento)],
      mas: [p('detallado', 'Diario detallado', libro('diario', 'diario-detallado')), p('resumido', 'Diario resumido', libro('diario', 'resumido')), f('proponer', 'Proponer', null)] },
    { titulo: 'Libros', solo: 'plan_general',
      botones: [b('mayor', 'Mayor', 'libro', libro('mayor', 'libro-mayor')), s(b('sumas', 'Sumas y saldos', 'check', libro('mayor', 'sumas-saldos'))), b('balance', 'Balance', 'grafica', libro('balances', 'balance')),
        s(b('pyg', 'P. y G.', 'grafica', libro('balances', 'pyg'))), b('resultados', 'Resultados', 'grafica', R.analisis)],
      mas: [p('acumulados', 'Acumulados', libro('mayor', 'acumulados')), p('balanceDetallado', 'Balance detallado', `${libro('balances', 'balance')}?ver=detallado`),
        p('balanceListado', 'Balance en listado', `${libro('balances', 'balance')}?ver=listado`), p('pygDetallado', 'P. y G. detallado', `${libro('balances', 'pyg')}?ver=detallado`),
        p('pygListado', 'P. y G. en listado', `${libro('balances', 'pyg')}?ver=listado`), p('ecpn', 'Cambios en el patrimonio neto', libro('balances', 'ecpn')), p('informeGrupo', 'Informes del grupo', R.informeGrupo)] },
    { titulo: 'Registro de IVA', solo: 'plan_general', botones: [s(b('libroIva', 'Libro de IVA', 'sello', libro('registro', 'libro-iva')))],
      mas: [p('registroExpedidas', 'Facturas expedidas', libro('registro', 'expedidas')), p('registroRecibidas', 'Facturas recibidas', libro('registro', 'recibidas')),
        p('retenciones', 'Retenciones', libro('registro', 'retenciones')), p('suplidos', 'Suplidos', libro('registro', 'suplidos')), p('aeat', 'Formato de Hacienda', libro('registro', 'formato-aeat'))] },
    { titulo: 'Cierre', solo: 'plan_general', botones: [b('cierreMes', 'Cierre mes', 'cierre', libro('cierre', 'cerrar-mes')), b('cierreAnual', 'Cierre anual', 'cierre', libro('cierre', 'cierre-ejercicio'))],
      mas: [p('ejercicios', 'Ejercicios', libro('cierre', 'ejercicios')), f('amortizar', 'Amortizar', null)] },
    { titulo: 'Plan', solo: 'plan_general', botones: [s(b('plan', 'Plan contable', 'carpeta', R.plan))],
      mas: [p('sitio', 'Qué va a cada sitio', R.planSitio), p('series', 'Series', R.seriesAsiento), p('parametros', 'Parámetros', R.parametros)] },
    // El autónomo en estimación: sus ingresos y gastos, no asientos (como en el menú de antes).
    { titulo: 'Facturas', solo: 'estimacion', botones: [b('estExpedidas', 'Expedidas', 'nomina', R.estExpedidas), b('estRecibidas', 'Recibidas', 'buzon', R.estRecibidas)],
      mas: [p('estOtrosIngresos', 'Otros ingresos', R.estOtrosIngresos), p('estOtrosGastos', 'Otros gastos', R.estOtrosGastos), p('estTrabajadores', 'Trabajadores', R.estTrabajadores)] },
    { titulo: 'Libros', solo: 'estimacion',
      botones: [b('estIngresos', 'Ingresos', 'libro', R.estLibroIngresos), b('estGastos', 'Gastos', 'libro', R.estLibroGastos), b('estResultados', 'Resultados', 'grafica', R.estCuentaResultados)],
      mas: [p('estLibroIva', 'Libro de IVA', R.estLibroIva), p('estLibroBienes', 'Bienes de inversión', R.estLibroBienes), p('estRegistroVentas', 'Registro de ventas e ingresos', R.estRegistroVentas),
        p('estRegistroCompras', 'Registro de compras y gastos', R.estRegistroCompras), p('estSuplidos', 'Suplidos', R.estSuplidos), p('estInformeGrupo', 'Informes del grupo', R.informeGrupo)] },
    { titulo: 'Fichas', solo: 'estimacion', botones: [b('estInmovilizado', 'Inmovilizado', 'empresa', R.estInmovilizado)],
      mas: [p('estGruposIngresos', 'Grupos de ingresos', R.estGruposIngresos), p('estGruposGastos', 'Grupos de gastos', R.estGruposGastos)] },
    { titulo: 'Traer datos', botones: [b('documentos', 'Documentos', 'nube', R.puerta)],
      mas: [p('traerErp10', 'Traer de ERP10', R.traerErp10), p('estTraerErp10', 'Traer facturas de ERP10', `${R.estRecibidas}?traer=1`), p('diez', 'Pendientes de Diez', R.pendientesDiez),
        p('salidaErp10', 'Salida a ERP10', libro('cierre', 'salida-erp10')), p('cuadreErp10', 'Cuadre con ERP10', libro('cierre', 'cuadre-erp10'))] },
  ] },
  { id: 'finanzas', nombre: 'Finanzas', icono: 'banco', grupos: [
    { titulo: 'Bancos', botones: [b('cuentas', 'Cuentas', 'banco', R.bancos), b('casar', 'Casar', 'check', R.conciliar), s(b('estBanco', 'Revisar el banco', 'check', R.estBanco)), b('importar', 'Importar', 'nube', R.bancosPestana.replace(':pestana', 'subir'))],
      mas: [p('sinJustificante', 'Sin justificante', R.bancosPestana.replace(':pestana', 'sin-justificante')), p('conciliados', 'Movimientos ya casados', `${R.bancos}/movimientos?ver=casados`),
        p('cuentasBanco', 'Cuentas, extractos y conexión', R.bancosPestana.replace(':pestana', 'cuentas')), p('prestamos', 'Préstamos', R.bancosPestana.replace(':pestana', 'prestamos')),
        p('reglas', 'Reglas del banco', R.bancosPestana.replace(':pestana', 'reglas'))] },
    { titulo: 'Tesorería', botones: [s(b('cobros', 'Cobros', 'euro', R.cobros)), s(b('pagos', 'Pagos', 'enviar', R.pagos)), b('remesas', 'Remesas', 'euro', R.remesasPagos), b('prevision', 'Previsión', 'grafica', null)] },
    { titulo: 'Facturación', botones: [b('emitidas', 'Emitidas', 'nomina', R.facturasVenta), b('recibidas', 'Recibidas', 'buzon', R.documentos), s(b('mirar', 'Por mirar', 'campana', R.compras))],
      mas: [p('emitidaAMano', 'Emitida a mano', R.emitidaAMano), p('recibidaAMano', 'Recibida a mano', 'documentos/nueva'), p('liquidaciones', 'Liquidaciones', R.liquidacionesVentas),
        p('ventasDia', 'Ventas del día', R.cierres), p('repartidores', 'Repartidores', R.repartidores), p('verifactu', 'Verifactu', 'ajustes/verifactu')] },
    { titulo: 'Con quién', botones: [s(b('terceros', 'Clientes y proveedores', 'gente', R.terceros))],
      mas: [p('soloClientes', 'Solo clientes', `${R.terceros}?ver=clientes`), p('soloProveedores', 'Solo proveedores', `${R.terceros}?ver=proveedores`),
        p('plataformas', 'Plataformas', `${R.terceros}?ver=plataformas`), p('sociosMarca', 'Socios de marca', `${R.terceros}?ver=socios`)] },
  ] },
  { id: 'fiscal', nombre: 'Fiscal', icono: 'sello', grupos: [
    { titulo: 'Impuestos', botones: [b('calendario', 'Calendario', 'reloj', R.impuestos), s(b('trimestre', 'Trimestre', 'grafica', `${R.impuestos}/trimestre`)), s(b('presentados', 'Presentados', 'check', `${R.impuestos}/presentados`))] },
    { titulo: 'Periódicas', botones: [modelo('111', 'Retenciones', TRIMESTRE), modelo('115', 'Alquileres', TRIMESTRE), s(modelo('130', 'IRPF', R.estModelo130)), modelo('303', 'IVA', TRIMESTRE)],
      mas: [p('m131', '131 · IRPF en módulos', R.estModelo131), p('ajustes130', 'Existencias y ajustes del 130', R.estAjustes130), f('m349', '349 · Operaciones con la UE', R.impuestoUe349.replace(':ejercicio', 'actual').replace(':periodo', 'actual'))] },
    { titulo: 'Informativas', botones: [modelo('190', 'Resumen ret.', anual('190')), modelo('347', 'Terceros', anual('347')), modelo('390', 'IVA anual', anual('390'))], mas: [f('m180', '180 · Alquileres del año', anual('180'))] },
    { titulo: 'Campañas', botones: [b('renta', 'Renta', 'gente', 'renta'), s(modelo('200', 'Sociedades', `${R.impuestos}/sociedades`))], mas: [p('rentaClientes', 'Clientes de Renta', 'renta/clientes'), p('rentaDeclaraciones', 'Declaraciones de Renta', 'renta/declaraciones'), p('rentaTarifas', 'Tarifas de Renta', 'renta/tarifas'), p('rentaRecordatorios', 'Recordatorios de Renta', 'renta/recordatorios'), p('rentaEjemplos', 'Ejemplos inventados de Renta', 'renta/ejemplos'), p('estRenta', 'Rendimiento para la Renta', R.estRenta), f('campana', 'Campaña', null)] },
    { titulo: 'Hacienda', botones: [s(b('certificadosHacienda', 'Certificados', 'llave', `${R.impuestos}/certificados`)), b('presentar', 'Presentar', 'nube', null), b('notificaciones', 'Notificaciones', 'campana', 'despacho/notificaciones')] },
  ] },
  { id: 'laboral', nombre: 'Laboral', icono: 'nomina', grupos: [
    { titulo: 'Equipo', botones: [b('equipo', 'Equipo', 'gente', R.laboral), s(b('ahora', 'Ahora mismo', 'reloj', lab('ahora-mismo'))), s(b('revisar', 'Para revisar', 'campana', lab('para-revisar')))] },
    { titulo: 'Tiempo', botones: [s(b('control', 'Control horario', 'reloj', lab('control-horario'))), s(b('registro', 'Registro', 'libro', lab('registro-jornada')))],
      mas: [p('bolsa', 'Bolsa de horas', lab('bolsa-horas')), p('recordatorios', 'Recordatorios de fichaje', lab('recordatorios-fichaje')), p('kiosko', 'Fichar en una tablet', lab('kiosko'))] },
    { titulo: 'Turnos', botones: [s(b('cuadrante', 'Cuadrante', 'mapa', lab('calendario'))), s(b('cambios', 'Cambios', 'check', lab('cambios')))],
      mas: [p('turnosTipo', 'Turnos tipo', lab('plantilla-turnos')), p('disponibilidad', 'Disponibilidad', lab('disponibilidad')), p('abiertos', 'Turnos abiertos', lab('turnos-abiertos')), p('horasContrato', 'Horas y contrato', lab('plantilla'))] },
    { titulo: 'Personas', botones: [s(b('ausencias', 'Vacaciones', 'casa', lab('solicitudes'))), s(b('nominas', 'Nóminas', 'nomina', lab('nominas'))), s(b('formacion', 'Formación', 'cursos', lab('formacion')))],
      mas: [p('centros', 'Centros de trabajo', lab('centros')), p('portal', 'Portal del empleado', lab('portal')), p('importar', 'Importar historial', lab('importar-historial'))] },
    // Las pantallas de «Llega pronto» ya dicen qué harán; lo que no tiene ni eso, apagado.
    { titulo: 'Gestoría', botones: [b('incidencias', 'Incidencias', 'campana', null), b('afiliacion', 'Afiliación', 'gente', null)],
      mas: [p('contrato', 'Contrato y convenio (llega pronto)', lab('llega/contrato')), p('calcular', 'Nóminas calculadas (llega pronto)', lab('llega/nominasSumied')),
        p('liquidacion', 'Seguros sociales (llega pronto)', lab('llega/seguros')), p('sepe', 'SEPE (llega pronto)', lab('llega/sepe'))] },
  ] },
  { id: 'mercantil', nombre: 'Mercantil', icono: 'carpeta', grupos: [
    { titulo: 'Sociedades', botones: [s(b('cuentasAnuales', 'Cuentas anuales', 'grafica', libro('anuales', 'cuentas-anuales'))), s(b('socios', 'Socios y cargos', 'gente', 'ajustes/socios')), b('libros', 'Libros', 'libro', null), b('actas', 'Actas', 'firma', null)] },
    { titulo: 'Documentos', botones: [b('documentos', 'Documentos', 'carpeta', R.documentos), b('certificados', 'Certificados', 'llave', 'despacho/certificados'), b('firmas', 'Firmas', 'firma', null)] },
  ] },
  { id: 'extras', nombre: 'Extras', icono: 'regalo', grupos: [
    { titulo: 'Catálogo', botones: [b('catalogo', 'Catálogo', 'regalo', null), b('activar', 'Activar', 'mas', null)] },
    { titulo: 'En tus clientes', botones: [b('fichajes', 'Fichajes', 'reloj', null), b('formacion', 'Formación', 'cursos', null), b('redes', 'Redes', 'chat', null)] },
  ] },
  { id: 'despacho', nombre: 'Despacho', icono: 'euro', grupos: [
    { titulo: 'Cobros', botones: [b('elMes', 'El mes', 'grafica', R.inicioGestoria), b('cuotas', 'Cuotas', 'euro', R.clientesCuotas), b('facturarMes', 'Facturar el mes', 'enviar', R.facturarMes), b('recibos', 'Recibos', 'banco', R.recibosCobros), b('tarifas', 'Tarifas', 'nomina', R.tarifasGestoria)],
      mas: [f('facturasMes', 'Facturas del mes', R.facturasCuotas), f('cuotasMes', 'Lo previsto del mes', R.cuotasDelMes), f('gocardless', 'Frente a GoCardless', R.bandejaGc)] },
    { titulo: 'Equipo', botones: [b('usuarios', 'Usuarios', 'gente', R.adminUsuarios), b('permisos', 'Permisos', 'llave', R.adminPermisos)],
      mas: [f('permisosModulo', 'Permisos por módulo', R.adminPermisosModulo), f('informeAccesos', 'Informe de accesos', R.adminInformeAccesos), f('configuracion', 'Configuración', R.adminConfiguracion), f('horas', 'Horas y rentabilidad', null)] },
    // El índice de Ajustes de siempre, el de la empresa abierta.
    { titulo: 'Ajustes', botones: [b('empresa', 'Tu empresa', 'empresa', 'ajustes/empresa'), b('tusImpuestos', 'Tus impuestos', 'sello', 'ajustes/impuestos')],
      mas: [p('ejercicio', 'Ejercicio', 'ajustes/ejercicio'), p('ajustesPlan', 'Plan contable', R.plan), p('tablas', 'Tablas de IVA y retención', R.tablas), p('numeracion', 'Numeración', `${R.tablas}/numeracion`), p('apuntarSolo', 'Apuntar solo lo seguro', 'ajustes/apuntar-solo'),
        p('correoFacturas', 'Correo de facturas', 'ajustes/correo-facturas'), p('ajustesCobros', 'Cobros', 'ajustes/cobros'), p('formasPago', 'Formas de pago y TPV', 'ajustes/pagos'), p('ventasPorDia', 'Ventas por día', 'ajustes/ventas-por-dia'),
        p('certificadosAccesos', 'Certificados y accesos', 'ajustes/certificados'), p('ajustesUsuarios', 'Usuarios de la empresa', 'ajustes/personas'), p('avisos', 'Avisos', 'ajustes/avisos'), p('hechoSumied', 'Lo que ha hecho Sumied', 'ajustes/folvy'),
        p('cuenta', 'Tu cuenta', 'ajustes/cuenta')] },
  ] },
]

/** El módulo por su id; si no existe, el primero (Inicio). */
export function moduloCinta(id: string): ModuloCinta {
  return MODULOS_CINTA.find((m) => m.id === id) ?? MODULOS_CINTA[0]
}

/** Todos los botones, también los de los «Más», con su módulo y grupo: para el buscador y para la prueba. */
export function todosLosBotones(): { modulo: ModuloCinta; grupo: GrupoCinta; boton: BotonCinta }[] {
  return MODULOS_CINTA.flatMap((modulo) => modulo.grupos.flatMap((grupo) => [...grupo.botones, ...(grupo.mas ?? [])].map((boton) => ({ modulo, grupo, boton }))))
}

/** De qué módulo es cada zona de pantallas sin botón propio. Gana la dirección más larga. */
const RAICES: Readonly<Record<string, string>> = {
  crm: 'crm', libros: 'contabilidad', bancos: 'finanzas', laboral: 'laboral', administracion: 'despacho', impuestos: 'fiscal',
  compras: 'finanzas', ventas: 'finanzas', 'ventas/clientes-y-cuotas': 'despacho', facturacion: 'finanzas', 'clientes-y-proveedores': 'finanzas',
  plan: 'contabilidad', 'ajustes/plan': 'contabilidad', 'ajustes/series': 'contabilidad', 'ajustes/parametros': 'contabilidad', 'ajustes/analitica': 'contabilidad',
  // Los libros del autónomo son su contabilidad; sus modelos y el rendimiento para la Renta, fiscal.
  estimacion: 'contabilidad', ajustes: 'despacho', 'estimacion/revisar-el-banco': 'finanzas', 'estimacion/modelo-130': 'fiscal', 'estimacion/modelo-131': 'fiscal',
  'estimacion/ajustes-130': 'fiscal', 'estimacion/renta': 'fiscal',
}

/** La dirección sin su consulta (`…?ver=clientes`). */
export const sinConsulta = (ruta: string): string => ruta.split('?')[0]

/**
 * El módulo al que pertenece la pantalla abierta: el del botón que lleva a ella o, si se ha entrado más adentro (la ficha
 * de un cliente), el del botón de más cerca o el de su zona (RAICES), tenga botón o no. Si ninguno, Inicio.
 * Una pantalla con botón en varios módulos (el calendario de impuestos, en Inicio y en Fiscal) se queda en el `abierto`:
 * pulsar un botón no cambia de pestaña (22/12). Sin él, gana el de su zona.
 */
export function moduloDeLaRuta(pathname: string, completa: (relativa: string) => string, abierto?: string): string {
  const inicio = MODULOS_CINTA[0].id
  const conRuta = todosLosBotones().flatMap(({ modulo, boton }) => (boton.ruta === null ? [] : [{ id: modulo.id, ruta: completa(sinConsulta(boton.ruta)) }]))
  const exactos = conRuta.filter((x) => x.ruta === pathname).map((x) => x.id)
  if (abierto && exactos.includes(abierto)) return abierto
  const raiz = Object.keys(RAICES).sort((x, y) => y.length - x.length).find((r) => `${pathname}/`.startsWith(`${completa(r)}/`))
  if (exactos.length > 0) return raiz && exactos.includes(RAICES[raiz]) ? RAICES[raiz] : exactos[0]
  if (raiz) return RAICES[raiz]
  const cerca = conRuta.filter((x) => pathname.startsWith(`${x.ruta}/`)).sort((x, y) => y.ruta.length - x.ruta.length)[0]
  return cerca?.id ?? inicio
}

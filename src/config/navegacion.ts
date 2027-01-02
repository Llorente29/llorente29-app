// src/config/navegacion.ts
//
// EL ÚNICO SITIO de la navegación de lo que toca el C01: la entrada de menú
// de Proveedores, la dirección de la lista y de la ficha, y las migas.
//
// Por qué existe (respuesta 1 de Julio al C01, 01/10/2026): toda la
// navegación de Folvy se va a reorganizar pronto. Cuando pase, se cambia
// AQUÍ y no en cada pantalla:
//   · las pantallas no escriben rutas a mano: piden `rutaFichaProveedor(id)`;
//   · las migas salen de `migasProveedores`, no de cada página;
//   · si una dirección cambia, la vieja se apunta en `REDIRECCIONES` y sigue
//     funcionando: los enlaces guardados no se rompen.
//
// Nace solo con lo de este encargo, a propósito. Lo demás de Folvy se irá
// trayendo cuando se reorganice; no se mueve hoy lo que nadie ha pedido.

import { MARCA } from '../marca/marca'

/** Una miga: la etiqueta y, si lleva a algún sitio, su dirección. */
export interface Miga {
  etiqueta: string
  ruta?: string
}

/**
 * Dónde vive cada pantalla. `modulo` es el basePath del módulo del Shell que
 * la monta; las rutas son relativas a él (es como las declara el Shell).
 *
 * HOY: dentro de Cocina, porque es donde está la entrada de menú. La pantalla
 * no depende de Cocina para nada: si mañana se monta en otro módulo, se
 * cambia `modulo` y se apunta la redirección.
 */
export const PROVEEDORES = {
  modulo: 'kitchen',
  etiquetaMenu: 'Proveedores',
  /** Lista de proveedores. */
  lista: 'proveedores',
  /** Ficha de un proveedor (pestaña Resumen). */
  ficha: 'proveedores/:supplierId',
  /** Un apartado de la ficha: pestaña en ordenador, pantalla en el móvil. */
  apartado: 'proveedores/:supplierId/:apartado',
} as const

/** Lo que va delante de «Proveedores» en las migas. Hoy: «Cocina». */
const MIGA_SECCION: Miga = { etiqueta: 'Cocina', ruta: `/${PROVEEDORES.modulo}` }

/**
 * C06 · En el producto vendido solo (marca de solo contabilidad) no hay Cocina:
 * la ficha del proveedor se abre dentro de contabilidad, bajo «Clientes y
 * proveedores», y la lista es la de terceros filtrada a proveedores. Con
 * Folvy, todo como siempre (Cocina › Proveedores).
 */
const PROVEEDOR_EN_CONTA = MARCA.soloContabilidad

function absoluta(relativa: string): string {
  return `/${PROVEEDORES.modulo}/${relativa}`.replace(/\/+$/, '')
}

export function rutaListaProveedores(): string {
  if (PROVEEDOR_EN_CONTA) return `/conta/clientes-y-proveedores?ver=proveedores`
  return absoluta(PROVEEDORES.lista)
}

export function rutaFichaProveedor(supplierId: string, apartado?: string): string {
  const base = PROVEEDOR_EN_CONTA
    ? `/conta/clientes-y-proveedores/proveedor/${encodeURIComponent(supplierId)}`
    : absoluta(PROVEEDORES.ficha.replace(':supplierId', encodeURIComponent(supplierId)))
  return apartado ? `${base}/${encodeURIComponent(apartado)}` : base
}

/**
 * «Subir factura» / «Foto factura» de la ficha: la pantalla de facturas de
 * proveedor, abriendo directamente el escaneo con este proveedor por defecto.
 * `camara` = desde el móvil, con la cámara.
 */
export function rutaSubirFacturaProveedor(supplierId: string, camara = false): string {
  // C06: sin Cocina, la factura se sube en Compras de contabilidad (SubirFactura).
  if (PROVEEDOR_EN_CONTA) return `/conta/compras?${new URLSearchParams({ subir: supplierId }).toString()}`
  const q = new URLSearchParams({ escanear: camara ? 'camara' : '1', proveedor: supplierId })
  return `/supply/facturas?${q.toString()}`
}

/** Migas de la lista: Cocina › Proveedores (C06: sin Cocina, Clientes y proveedores › Proveedores). */
export function migasProveedores(): Miga[] {
  if (PROVEEDOR_EN_CONTA) return [{ etiqueta: 'Clientes y proveedores', ruta: '/conta/clientes-y-proveedores' }, { etiqueta: PROVEEDORES.etiquetaMenu }]
  return [MIGA_SECCION, { etiqueta: PROVEEDORES.etiquetaMenu }]
}

/** Migas de la ficha: Cocina › Proveedores › nombre. */
export function migasFichaProveedor(nombre: string): Miga[] {
  return [
    ...(PROVEEDOR_EN_CONTA ? [{ etiqueta: 'Clientes y proveedores', ruta: '/conta/clientes-y-proveedores' }] : [MIGA_SECCION]),
    { etiqueta: PROVEEDORES.etiquetaMenu, ruta: rutaListaProveedores() },
    { etiqueta: nombre },
  ]
}

// ── Redirecciones ──────────────────────────────────────────────────────────
// Cuando una dirección cambie, la vieja se apunta aquí con la nueva. Las dos
// son ABSOLUTAS y pueden llevar parámetros (`:supplierId`), que pasan de una a
// otra con el mismo nombre. El módulo que tenga el basePath de `desde` la
// monta como ruta que redirige.
//
// Hoy está vacía: la ficha estrena dirección y no hay ninguna vieja que
// conservar (la de antes se abría encima de la lista, sin dirección propia).
export interface Redireccion {
  desde: string
  hasta: string
}

export const REDIRECCIONES: Redireccion[] = []

/** Las redirecciones que le tocan montar a un módulo, con `desde` relativo a él. */
export function redireccionesDelModulo(
  basePath: string,
  lista: Redireccion[] = REDIRECCIONES,
): { path: string; hasta: string }[] {
  const prefijo = `/${basePath}/`
  return lista
    .filter(r => r.desde.startsWith(prefijo))
    .map(r => ({ path: r.desde.slice(prefijo.length), hasta: r.hasta }))
}

/** Rellena los parámetros de `hasta` con los de la ruta vieja. */
export function resolverRedireccion(hasta: string, params: Record<string, string | undefined>): string {
  return hasta.replace(/:([A-Za-z_][A-Za-z0-9_]*)/g, (_, nombre: string) =>
    encodeURIComponent(params[nombre] ?? ''),
  )
}

// ════════════════════════════════════════════════════════════════════════════
// Módulo de contabilidad (C00, 02/10/2026)
//
// El módulo tiene su menú propio, el de las maquetas del C00
// (docs/conta/maquetas/c00/). Todas sus entradas están declaradas AQUÍ, también
// las de pantallas que aún no existen: esas llevan `ruta: null` y NO se pintan
// (encargo C00 §7, «las entradas de pantallas que aún no existen no se
// muestran»). Cuando una pantalla llegue, se le pone su ruta y aparece sola.
//
// No depende de Cocina para nada: el módulo podrá venderse solo.
// ════════════════════════════════════════════════════════════════════════════

/** Nombre de los iconos de línea fina de la maqueta (src/modules/conta/ui/Icono.tsx). */
export type IconoConta =
  | 'inicio' | 'porHacer' | 'documentos' | 'bancos' | 'personas' | 'pagos'
  | 'facturas' | 'impuestos' | 'negocio' | 'libros' | 'ajustes' | 'folvy' | 'mas'

export const CONTA = {
  /** basePath del módulo en el Shell. */
  modulo: 'conta',
  nombre: 'Contabilidad',
  /** Interruptor de `feature_flags` que enseña el módulo en la barra de Folvy. */
  interruptor: 'conta',
  rutas: {
    /** Inicio (C06, «Estilo nuevo · Inicio»): la portada del módulo vendido solo. */
    inicio: 'inicio',
    /** V02 · Inicio › Documentos (tablero 19): la puerta por la que entra todo. */
    puerta: 'inicio/documentos',
    /** Paso 3 de Sumied (20/12) · La Bandeja única: lo que espera el sí de la persona, de todos los clientes (solo con la cinta o el menú nuevo). */
    bandeja: 'bandeja',
    /** Sumied (21/12) · El resumen de la cinta (cinta360/InicioCinta): con la cinta, el Inicio es Hoy y este queda a un botón. */
    resumenCinta: 'inicio/resumen',
    /** 28/12 · La portada de cada área del menú (inicio/modulos/ResumenDelArea): la de contabilidad, facturas, impuestos… */
    resumenArea: 'inicio/resumen/:area',
    /** V02d · Inicio › Documentos › Qué esperas cada mes (tablero 23): una página, no un cuadro. */
    queEsperas: 'inicio/documentos/que-esperas',
    /** Tu empresa (Ajustes). Es la portada del módulo con Folvy (sin Inicio). */
    empresa: 'ajustes',
    /** Un apartado de Tu empresa (en el móvil, una pantalla por apartado). */
    empresaApartado: 'ajustes/empresa/:apartado',
    /** Tablas generales: la primera tabla. */
    tablas: 'ajustes/tablas',
    /** Una tabla general concreta. */
    tabla: 'ajustes/tablas/:tabla',
    /** Alta conversada de una empresa. */
    alta: 'alta',
    /** Una entrada del índice de Ajustes (C02 §5a): ajustes/impuestos, ajustes/socios… */
    ajustesEntrada: 'ajustes/:entrada',
    /** Sumied (26/12) · Ajustes › Color del programa (menu/ColorPage). */
    colorPrograma: 'ajustes/color',
    /** Ajustes › Plan contable (C02, maqueta N5Plan dentro del marco de N6). */
    plan: 'ajustes/plan',
    /** Ajustes › Plan contable › Qué va a cada sitio. */
    planSitio: 'ajustes/plan/que-va-a-cada-sitio',
    /** La dirección vieja de una cuenta del plan: redirige a su Mayor (respuesta 5). */
    planCuenta: 'ajustes/plan/cuenta/:codigo',
    /**
     * Una cuenta del plan (respuesta 5): el Mayor si es de apunte o subcuenta
     * (40000002), «Sumas y saldos» de ese nivel si tiene hijas (400, 4).
     */
    mayor: 'plan/:codigo',
    /** Clientes y proveedores (C03): la lista única, con filtros por papel. */
    terceros: 'clientes-y-proveedores',
    /** La ficha de un tercero con papel de cliente, plataforma o socio (N9 / N10). */
    tercero: 'clientes-y-proveedores/:partyId',
    /** Un apartado de esa ficha: pestaña en ordenador, pantalla en el móvil. */
    terceroApartado: 'clientes-y-proveedores/:partyId/:apartado',
    /** «Cómo te factura» de un proveedor, en su pantalla (maqueta N20; respuesta 1 del repaso de compras). */
    comoTeFactura: 'clientes-y-proveedores/proveedor/:supplierId/como-te-factura',
    /** C06 · La ficha del proveedor dentro de contabilidad (sin Cocina, producto vendido solo). */
    fichaProveedor: 'clientes-y-proveedores/proveedor/:supplierId',
    fichaProveedorApartado: 'clientes-y-proveedores/proveedor/:supplierId/:apartado',
    /** Libros › Libro diario (C04, maqueta N11Diario). */
    libroDiario: 'libros/diario',
    /** Un asiento a mano, nuevo (C04). */
    nuevoAsiento: 'libros/diario/nuevo',
    /** Un asiento del libro (C04, maqueta N12Asiento). */
    asiento: 'libros/diario/:entryId',
    /** Libros en tres niveles (C05, maqueta N13cLibros): el índice. */
    libros: 'libros',
    /** El diario resumido (C05): ruta propia, para no chocar con un asiento. */
    diarioResumido: 'libros/diario/resumido',
    /** C06b R7 · Pendientes de adjuntar en Diez: ruta propia, como el resumido, para no chocar con un asiento. */
    pendientesDiez: 'libros/diario/pendientes-diez',
    /** N07 · «Traer de ERP10»: ruta propia, como Pendientes de Diez, para no chocar con un asiento. */
    traerErp10: 'libros/diario/traer-erp10',
    /** Usuarios y entrada (05/12) · Administración › Usuarios («Mantenimiento de usuarios» de ERP10). */
    adminUsuarios: 'administracion/usuarios',
    /** Permisos (05/12) · «Control de accesos del usuario», «Permisos por módulo» e «Informe de accesos». */
    adminPermisos: 'administracion/permisos',
    adminPermisosModulo: 'administracion/permisos-modulo',
    adminInformeAccesos: 'administracion/informe-accesos',
    /** Usuarios y entrada (06/12) · Administración › Configuración: la dirección del despacho (<dirección>.sumied.com). */
    adminConfiguracion: 'administracion/configuracion',
    /** E7a · Despacho › Empresas: las empresas del despacho, con su ficha (maqueta E7, estado 3). */
    despachoEmpresas: 'despacho/empresas',
    /** LCN1b · Despacho › Conexión con Cegid: contabilidad y laboral. */
    despachoConexionCegid: 'despacho/conexion-cegid',
    /** REC1 · Clientes › «Qué falta por llegar»: los documentos que se han quedado a mitad de camino. */
    despachoQueFalta: 'despacho/que-falta',
    /** GRE1 · Los grupos de empresas del despacho y sus informes juntos; el segundo, de la empresa abierta. */
    grupos: 'despacho/grupos',
    gruposInformes: 'despacho/grupos/informes',
    informeGrupo: 'informe-del-grupo',
    /** Sumied (21/12) · Abre la ficha del cliente (la del CRM) de una empresa: `/:empresa`; sin más, la de la empresa activa. */
    fichaCliente: 'despacho/cliente',
    /** Un área de Libros y su primera acción (C05). */
    librosArea: 'libros/:area',
    /** Una acción de un área de Libros (C05): balance, sumas y saldos, libro registro… */
    librosAccion: 'libros/:area/:accion',
    /** Compras (encargo de compras, N18): lo que hay que mirar, lo que espera factura, las liquidaciones. */
    compras: 'compras',
    /** Ventas (en el menú como la maqueta; su pantalla, con el detalle de las plataformas). */
    ventas: 'ventas',
    /** S02 · PR 3 · Compras y gastos › Liquidaciones: todas, las mensuales y las quincenas de Catcher.
     *  PC01 · E2 (Julio, 26/10): pasa a llamarse «Repartidores» (la quincena de los riders); esta es la
     *  dirección de antes, que redirige (module.tsx). «Liquidaciones» queda solo para Ventas. */
    liquidaciones: 'compras/liquidaciones',
    /** PC01 · E2 · Compras y gastos › Repartidores (antes «Liquidaciones»): las quincenas de Catcher. */
    repartidores: 'compras/repartidores',
    /** PC01 · E2 · Compras y gastos › Pagos (tablero 15): lo que debes a tus proveedores, sus remesas y la ficha de una (tablero 16). */
    pagos: 'compras/pagos',
    remesasPagos: 'compras/pagos/remesas',
    remesaPagos: 'compras/pagos/remesas/:remesaId',
    /** Subir los documentos de una liquidación mensual (N19). */
    liquidacionNueva: 'compras/liquidacion/nueva',
    /** Una liquidación mensual y su contraste (N19). */
    liquidacion: 'compras/liquidacion/:liqId',
    /** D01 · Documentos › Facturas recibidas (N22). */
    documentos: 'documentos',
    /** D01 · Revisar una factura recibida (N23). */
    revisarFactura: 'documentos/recibidas/:invoiceId',
    /** S01 · La misma factura recibida vista desde Contabilidad › Asientos (maqueta 3): la primera para revisar… */
    recibidasEnAsientos: 'libros/diario/recibidas',
    /** …y una en concreto. S02 · PR 2: las dos se quedan solo para llevar a Compras (module.tsx). */
    recibidaEnAsientos: 'libros/diario/recibidas/:invoiceId',
    /** S02 · PR 2 · Una factura recibida escrita a mano, sin papel (antes, libros/diario/recibidas?nueva=a-mano). */
    recibidaAMano: 'documentos/nueva',
    /** S02 · PR 2 · Facturación › Facturas emitidas, y una nueva. V01: solo para llevar a Ventas › Facturas (module.tsx). */
    facturasEmitidas: 'facturacion/emitidas',
    nuevaEmitida: 'facturacion/emitidas/nueva',
    /** V01 · Ventas › Facturas: la lista, una nueva a mano y la ficha de una. */
    facturasVenta: 'ventas/facturas',
    nuevaFacturaVenta: 'ventas/facturas/nueva',
    facturaVenta: 'ventas/facturas/:facturaId',
    /** K05 · La emitida del núcleo desde su asiento (una de expedida por revisar, o ya validada). Fuera del núcleo lleva al asiento. */
    emitidaAsiento: 'ventas/facturas/asiento/:entryId',
    /** K05 · La emitida escrita a mano, contable (no la emite: eso es Facturación). Fuera del núcleo, la «Nueva factura emitida» de Asientos. */
    emitidaAMano: 'ventas/facturas/a-mano',
    /** K05 · Asientos › «Emitidas» en el núcleo: la primera por revisar o, si no hay, una a mano. Fuera, la lista. */
    emitidasPorRevisar: 'ventas/facturas/revisar',
    /** V01 · Entrega 2 · Ventas › Cierres del día (solo con «Vendo en hostelería»): la lista y la ficha de uno. */
    cierres: 'ventas/cierres',
    cierre: 'ventas/cierres/:cierreId',
    /** R15 · La ficha de un día del TPV de fuera (Revo…): sus facturas, su IVA, sus cobros, sus dos asientos y su PDF. */
    diaTpv: 'ventas/cierres/tpv/:diaId',
    /**
     * V01 · Entrega 3 · Ventas › Liquidaciones (solo con «Vendo en hostelería»):
     * las de plataforma, por periodo, plataforma y local (y la ficha de una
     * fila: canal:local:desde:hasta), y las de los socios de marca (su ficha
     * sigue en compras/liquidacion/:liqId, que la barra marca en Ventas).
     */
    liquidacionesVentas: 'ventas/liquidaciones',
    /** NV1 · Ayuda › Novedades: lo que cambia en cada versión. */
    novedades: 'ayuda/novedades',
    /** PC01 · E3 · Ventas › Cobros (tablero cobros-1): lo que te deben tus clientes, las remesas de recibos y la ficha de una (cobros-2). */
    cobros: 'ventas/cobros',
    remesaCobros: 'ventas/cobros/remesas/:remesaId',
    /** G01 · Ventas › Clientes y cuotas (solo asesoría): los clientes de la gestoría, sus tarifas y lo que cobra GoCardless. */
    clientesCuotas: 'ventas/clientes-y-cuotas',
    /** X35 · El Inicio de «Clientes y cuotas»: el mes de un vistazo (la entrada del gestor). */
    inicioGestoria: 'ventas/clientes-y-cuotas/inicio',
    tarifasGestoria: 'ventas/clientes-y-cuotas/tarifas',
    /** G04 · La ficha completa de un cliente de la gestoría (con la empresa que le factura). */
    clienteGestoria: 'ventas/clientes-y-cuotas/cliente',
    /** G05 · «Revisar el cobro» del mes de una empresa de la gestoría: revisar, enviar a GoCardless y ver cómo va. */
    cobroGestoria: 'ventas/clientes-y-cuotas/cobro',
    /** IND-C2 · «Sumied frente a GoCardless»: las diferencias entre las cuotas de Sumied y las suscripciones de GoCardless, con su arreglo por cliente. */
    bandejaGc: 'ventas/clientes-y-cuotas/frente-a-gocardless',
    /** Q10 · Las facturas de las cuotas ya cobradas por GoCardless en un mes, en borrador hasta emitirlas. */
    facturasCuotas: 'ventas/clientes-y-cuotas/facturas',
    /** CUO1 · «Lo que se cobrará en el mes»: una fila por cuota frente a GoCardless, con Excel e «Igualar a GoCardless». */
    cuotasDelMes: 'ventas/clientes-y-cuotas/cuotas-del-mes',
    /** PCO1 · «Próximo cobro» del despacho: qué se va a cobrar en el mes, a quién y por qué cambia. Solo lee. */
    cobrosDespacho: 'despacho/cobros',
    /** R21 · «Facturar el mes»: el asistente de cinco pasos, de lo cobrado a las facturas emitidas en Cegid. */
    facturarMes: 'ventas/clientes-y-cuotas/facturar',
    /** E9b · Facturación › «Recibos y cobros» (maqueta E9): lo que cada cliente tiene que pagar en el mes y cómo va su cobro. */
    recibosCobros: 'ventas/recibos-y-cobros',
    /** AUT1 · Autónomos en estimación (Contabilidad con régimen de estimación, como ERP10): Ingresos / Gastos, Listados y Ficheros. */
    estExpedidas: 'estimacion/facturas-expedidas',
    estRecibidas: 'estimacion/facturas-recibidas',
    estOtrosIngresos: 'estimacion/otros-ingresos',
    estOtrosGastos: 'estimacion/otros-gastos',
    /** BAN1 · «Revisar el banco» del autónomo: si falta algún gasto o ingreso por meter (Ingresos / Gastos › Banco). */
    estBanco: 'estimacion/revisar-el-banco',
    estLibroIngresos: 'estimacion/libro-ingresos',
    estLibroGastos: 'estimacion/libro-gastos',
    estGruposIngresos: 'estimacion/grupos-ingresos',
    estGruposGastos: 'estimacion/grupos-gastos',
    /** M130 · Obligaciones › Modelos › «Modelo 130» del autónomo en estimación directa (?anio=&t=). */
    estModelo130: 'estimacion/modelo-130',
    /** M131c · Obligaciones › Modelos › Pagos fraccionados › «Modelo 131» del autónomo en módulos (estimación objetiva) (?anio=&t=). */
    estModelo131: 'estimacion/modelo-131',
    /** REN1 · Obligaciones › Modelos › Renta › «Rendimiento para la Renta» del autónomo en estimación directa (por actividad, desde los libros). */
    estRenta: 'estimacion/renta',
    /** BIE1 · Ficheros › Generales › «Inmovilizado» (las fichas de los bienes de inversión) y Listados › «Bienes inversión» (el libro). */
    estInmovilizado: 'estimacion/inmovilizado',
    /** ENT1 · Ficheros › Generales › «Existencias» y Obligaciones › Modelos › Pagos fraccionados › «Ajustes del 130»: amortización, existencias, rendimiento de 2025 y Renta de referencia (antes, al fondo de Ajustes › Tu empresa). */
    estAjustes130: 'estimacion/ajustes-130',
    estLibroBienes: 'estimacion/libro-bienes',
    /** TRA1a · Ingresos y gastos › Otras › «Trabajadores» (el personal de cada mes, como la 018 de ERP10). */
    estTrabajadores: 'estimacion/trabajadores',
    /** LIB1 · Listados › «I.V.A.», «Cuenta resultados» (Libros contables) y «Suplidos» (Libros registro) del autónomo en estimación. */
    estLibroIva: 'estimacion/libro-iva',
    estCuentaResultados: 'estimacion/cuenta-resultados',
    estSuplidos: 'estimacion/suplidos',
    /** LIB2 · Listados › Libros registro › «Ventas e ingresos» y «Compras y gastos» del autónomo en estimación (Formato AEAT). */
    estRegistroVentas: 'estimacion/registro-ventas',
    estRegistroCompras: 'estimacion/registro-compras',
    /** A01 · Administración › «Importación empresa», como en ERP10: los .zip de su «Exportación empresa», en bloque e inactivas. */
    importarEmpresa: 'administracion/importacion-empresa',
    /** A02 · Administración › «Eliminar empresa»: una traída con «Importación empresa» que nadie ha tocado (?empresa=<id>). */
    eliminarEmpresa: 'administracion/eliminar-empresa',
    /** A19 · «Cobros del mes», quitada en A19c (03/12): la dirección de antes lleva al Inicio de Clientes y cuotas (module.tsx). */
    elMesGestoria: 'ventas/clientes-y-cuotas/el-mes',
    // R23h · «Datos de los clientes»: la ficha de cada cliente, comparando Bitrix24, Cegid y GoCardless (desde Clientes).
    datosClientes: 'ventas/clientes-y-cuotas/datos-de-los-clientes',
    liquidacionPlataforma: 'ventas/liquidaciones/plataforma/:clave',
    /** S01j·2 · La ficha de UNA liquidación de plataforma: sus cifras, su factura de comisión y el correo del que salió. */
    liquidacionFicha: 'ventas/liquidaciones/liquidacion/:id',
    /** E05 · Una quincena de Catcher subida: sus facturas, lo por aclarar, el pago y el saldo prepago. */
    loteCatcher: 'documentos/catcher/:loteId',
    /** Bancos (B01, maqueta N17Bancos): Movimientos, Reglas, Cuentas y extractos y Cierre del mes. */
    bancos: 'bancos',
    /** X29 · Conciliar: la Gestión de extractos bancarios de ERP10 (maqueta nucleo_23). */
    conciliar: 'bancos/conciliar',
    /** A22 · «Banco sin justificante»: cada movimiento con su factura o su documento, y la tarea de Bitrix24. */
    sinJustificante: 'bancos/sin-justificante',
    /** Una pestaña de Bancos, o una de sus acciones (subir, hecho-por-folvy). */
    bancosPestana: 'bancos/:pestana',
    /** M01 · La muestra de las tres piezas comunes, con datos inventados. Solo fuera de producción (module.tsx). */
    muestraPiezas: 'ajustes/muestra-piezas',
    /** S01 · El sistema de diseño: tokens y componentes, con datos inventados. Solo fuera de producción (module.tsx). */
    sistemaDiseno: 'ajustes/sistema-diseno',
    /** S01 · Contabilidad › Definiciones › Analítica: los ejes de la empresa (conta_eje_analitico). */
    analitica: 'ajustes/analitica',
    /** E5b · Contabilidad › Definiciones › Parámetros: «Parámetros de empresa» de ERP10, con sus tres pestañas. */
    parametros: 'ajustes/parametros',
    /** E6p · Contabilidad › Listados › Analítica › Análisis (maqueta E6, estados 7 y a): Resumen y Cuenta de resultados. */
    analisis: 'listados/analitica/analisis',
    /** E5a · Contabilidad › Definiciones › Series: «Series de asientos» de ERP10 (conta_serie_asiento). */
    seriesAsiento: 'ajustes/series',
    /** I01b · Impuestos › Calendario (tablero 8). */
    impuestos: 'impuestos',
    /** I01b · Una pestaña de Impuestos: presentados, sociedades, certificados. */
    impuestosPestana: 'impuestos/:pestana',
    /** LS1 · Laboral (28/10): Equipo, y cada página por su nombre, el mismo que en Folvy › Personal. */
    laboral: 'laboral',
    laboralPagina: 'laboral/:pagina',
    /** LS1 · Lo que llega más adelante (contrato y convenio, nóminas, seguros sociales, SEPE). */
    laboralLlega: 'laboral/llega/:que',
    /** N1 · PR 2 (02/11) · La ficha nueva de una persona (Resumen, Contrato y salario, IRPF). */
    laboralPersona: 'laboral/persona/:id',
    /** I01b · El IVA de un periodo (tablero 9): impuestos/iva/2026/3T. */
    impuestoIva: 'impuestos/iva/:ejercicio/:periodo',
    /** I01c · El trimestre (maqueta_303_v2): impuestos/trimestre/2026/3T. */
    impuestoTrimestre: 'impuestos/trimestre/:ejercicio/:trimestre',
    impuestoAnual: 'impuestos/anual/:ejercicio/:modelo',
    /** 349a1 · Operaciones con la UE (349) de un periodo: impuestos/ue349/2026/3T. */
    impuestoUe349: 'impuestos/ue349/:ejercicio/:periodo',
    /** I01c · El trimestre de una empresa por la ruta (la vista de despacho de P abre el de un cliente). */
    impuestoTrimestreEmpresa: 'impuestos/empresa/:empresa/trimestre/:ejercicio/:trimestre',
    /** P01 · El trimestre de un cliente de la asesoría: impuestos/clientes/<empresa>. */
    impuestosCliente: 'impuestos/clientes/:empresa',
    /** I01b · Aceptar la invitación de una empresa a su asesoría (también sin sesión: AuthRouter). */
    aceptarAsesoria: 'asesoria',
  },
} as const

// S02 · Aquí estaba el menú del C00 (MENU_CONTA, BARRA_CONTA y PESTANAS_AJUSTES,
// con entradasVisibles y entradaActiva). No lo pintaba nada desde el S01: la
// barra de contabilidad sale de src/modules/conta/esqueleto/productos.ts.

// NAV1 · El índice de Ajustes (INDICE_AJUSTES, EntradaAjustes, entradaAjustes, indiceAjustes) ya no se escribe aquí: sale del mapa
// único (src/modules/conta/mapa/pantallas.ts) y se calcula en src/modules/conta/mapa/vistas.ts.

/** El apartado viejo del móvil (ajustes/empresa/:apartado) → su entrada del índice. */
export const ENTRADA_DE_APARTADO: Record<string, string> = {
  'quien-eres': 'empresa', actividad: 'empresa', impuestos: 'impuestos', presentar: 'impuestos', detalle: 'impuestos',
  ejercicio: 'ejercicio', socios: 'socios', registro: 'folvy',
}

/** N1 · La ficha nueva de una persona en Sumied › Laboral. */
export const rutaFichaPersona = (id: string): string => rutaConta(CONTA.rutas.laboralPersona, { id })

/** Dirección absoluta de una ruta del módulo, con sus parámetros rellenos. */
export function rutaConta(relativa: string, params: Record<string, string> = {}): string {
  const rellena = relativa.replace(/:([A-Za-z_][A-Za-z0-9_]*)/g, (_, n: string) => encodeURIComponent(params[n] ?? ''))
  return `/${CONTA.modulo}/${rellena}`.replace(/\/+$/, '')
}

/** NV1 · Las novedades: en Sumied, Ayuda › Novedades; en Folvy, Configuración › Novedades. */
export const rutaNovedades = (producto: 'sumied' | 'folvy'): string => (producto === 'sumied' ? rutaConta(CONTA.rutas.novedades) : '/configuracion/novedades')

export const rutaTuEmpresa = (): string => rutaConta(CONTA.rutas.empresa)
export const rutaApartadoEmpresa = (apartado: string): string => rutaConta(CONTA.rutas.empresaApartado, { apartado })
export const rutaTablasGenerales = (tabla?: string): string =>
  tabla ? rutaConta(CONTA.rutas.tabla, { tabla }) : rutaConta(CONTA.rutas.tablas)
export const rutaAltaEmpresa = (): string => rutaConta(CONTA.rutas.alta)
export const rutaAjustes = (entrada?: string): string => (entrada ? rutaConta(CONTA.rutas.ajustesEntrada, { entrada }) : rutaConta(CONTA.rutas.empresa))
export const rutaPlan = (): string => rutaConta(CONTA.rutas.plan)
/** E5b · «Parámetros de empresa», en su pestaña Parametrización (o la que se pida). */
export const rutaParametros = (pestana?: 'parametrizacion' | 'predefinidas' | 'asignacion'): string =>
  `${rutaConta(CONTA.rutas.parametros)}${pestana ? `?pestana=${pestana}` : ''}`
export const rutaPlanSitio = (): string => rutaConta(CONTA.rutas.planSitio)
export const rutaMayor = (codigo: string): string => rutaConta(CONTA.rutas.mayor, { codigo })
export const rutaTerceros = (filtro?: string): string => `${rutaConta(CONTA.rutas.terceros)}${filtro ? `?ver=${encodeURIComponent(filtro)}` : ''}`
export const rutaLibroDiario = (filtro?: string): string => `${rutaConta(CONTA.rutas.libroDiario)}${filtro ? `?ver=${encodeURIComponent(filtro)}` : ''}`
export const rutaAsiento = (entryId: string): string => rutaConta(CONTA.rutas.asiento, { entryId })
export const rutaNuevoAsiento = (): string => rutaConta(CONTA.rutas.nuevoAsiento)
/**
 * Libros (C05). El libro diario conserva su ruta del C04 y el diario resumido
 * tiene la suya (libros/diario/<algo> es un asiento).
 */
export const rutaLibros = (area?: string, accion?: string): string => {
  if (!area) return rutaConta(CONTA.rutas.libros)
  if (area === 'diario' && accion === 'diario-resumido') return rutaConta(CONTA.rutas.diarioResumido)
  if (area === 'diario' && accion === 'pendientes-diez') return rutaConta(CONTA.rutas.pendientesDiez)
  if (area === 'diario' && accion === 'traer-erp10') return rutaConta(CONTA.rutas.traerErp10)
  if (area === 'diario' && (!accion || accion === 'libro-diario')) return rutaConta(CONTA.rutas.libroDiario)
  return accion ? rutaConta(CONTA.rutas.librosAccion, { area, accion }) : rutaConta(CONTA.rutas.librosArea, { area })
}
export const rutaCompras = (): string => rutaConta(CONTA.rutas.compras)
/** V02 · La puerta (Inicio › Documentos), en una de sus pestañas: lo último, «necesita que lo mires» o colocado. */
/** V02d · Qué esperas cada mes (tablero 23). */
export const rutaQueEsperas = (): string => rutaConta(CONTA.rutas.queEsperas)
/** Sumied (21/12) · La ficha del cliente (la del CRM) de una empresa de contabilidad; sin empresa, la de la activa. */
export const rutaFichaCliente = (empresa?: string): string =>
  `${rutaConta(CONTA.rutas.fichaCliente)}${empresa ? `/${encodeURIComponent(empresa)}` : ''}`

/** Paso 3 de Sumied (20/12) · La Bandeja única; con `ver`, un tipo una a una (bandeja/bandeja.ts, TipoBandeja). */
export const rutaBandeja = (ver?: string): string => `${rutaConta(CONTA.rutas.bandeja)}${ver ? `?ver=${encodeURIComponent(ver)}` : ''}`
export const rutaPuerta = (ver?: 'mirar' | 'colocado'): string => `${rutaConta(CONTA.rutas.puerta)}${ver ? `?ver=${ver}` : ''}`
/** D01 · N22, con su filtro (para-mirar, por-aclarar, apuntadas, todas) y su mes ('YYYY-MM'). */
export const rutaDocumentos = (ver?: string, mes?: string): string => {
  const q = new URLSearchParams()
  if (ver) q.set('ver', ver)
  if (mes) q.set('mes', mes)
  const t = q.toString()
  return `${rutaConta(CONTA.rutas.documentos)}${t ? `?${t}` : ''}`
}
/** D01 · N23. */
export const rutaRevisarFactura = (invoiceId: string): string => rutaConta(CONTA.rutas.revisarFactura, { invoiceId })
/**
 * S02 · PR 2 · Las recibidas son de Compras y gastos (regla 1 del patrón: cada
 * cosa en un sitio). Sin id, la lista en «Por revisar»; con id, su ficha.
 */
export const rutaRecibidaEnAsientos = (invoiceId?: string): string =>
  invoiceId ? rutaRevisarFactura(invoiceId) : `${rutaConta(CONTA.rutas.documentos)}?ver=por-revisar`
/** S01d · La consulta de antes para «Nueva recibida a mano» (libros/diario/recibidas?nueva=a-mano): module.tsx la lleva a Compras. */
export const CONSULTA_RECIBIDA_A_MANO = 'nueva=a-mano'
/** S02 · PR 2 · «Escribir una a mano», en Compras y gastos › Facturas recibidas. */
export const rutaRecibidaAMano = (): string => rutaConta(CONTA.rutas.recibidaAMano)
/** V01 · Ventas › Facturas (la de antes, Facturación › Facturas emitidas, lleva aquí), una nueva y una. */
export const rutaFacturasVenta = (): string => rutaConta(CONTA.rutas.facturasVenta)
export const rutaNuevaFacturaVenta = (): string => rutaConta(CONTA.rutas.nuevaFacturaVenta)
export const rutaFacturaVenta = (facturaId: string): string => rutaConta(CONTA.rutas.facturaVenta, { facturaId })
export const rutaEmitidaAsiento = (entryId: string): string => rutaConta(CONTA.rutas.emitidaAsiento, { entryId })
export const rutaEmitidaAMano = (): string => rutaConta(CONTA.rutas.emitidaAMano)
/** V01 · Entrega 2 · Ventas › Cierres del día y un cierre. */
export const rutaCierres = (): string => rutaConta(CONTA.rutas.cierres)
export const rutaCierre = (cierreId: string): string => rutaConta(CONTA.rutas.cierre, { cierreId })
export const rutaDiaTpv = (diaId: string): string => rutaConta(CONTA.rutas.diaTpv, { diaId })
/** V01 · Entrega 3 · Ventas › Liquidaciones (ver: plataformas · socios) y la ficha de una fila de plataforma. */
export const rutaLiquidacionesVentas = (ver?: 'plataformas' | 'socios'): string => `${rutaConta(CONTA.rutas.liquidacionesVentas)}${ver ? `?ver=${ver}` : ''}`
export const rutaLiquidacionPlataforma = (clave: string): string => rutaConta(CONTA.rutas.liquidacionPlataforma, { clave })
export const rutaLiquidacionFicha = (id: string): string => rutaConta(CONTA.rutas.liquidacionFicha, { id })
/** Lo de antes: llevan a Ventas › Facturas. */
export const rutaFacturasEmitidas = rutaFacturasVenta
export const rutaNuevaEmitida = rutaNuevaFacturaVenta
/** E05 · Una quincena de Catcher. */
export const rutaLoteCatcher = (loteId: string): string => rutaConta(CONTA.rutas.loteCatcher, { loteId })
/** Bancos (B01): sin pestaña, Movimientos. */
/** El conciliador de Sumied (Bancos › Conciliar, X29); con `banco`, ese banco (treasury_account). */
export const rutaConciliar = (banco?: string): string => `${rutaConta(CONTA.rutas.conciliar)}${banco ? `?banco=${encodeURIComponent(banco)}` : ''}`
export const rutaBancos = (pestana?: string): string => (pestana ? rutaConta(CONTA.rutas.bancosPestana, { pestana }) : rutaConta(CONTA.rutas.bancos))
/** S02 · PR 3 · Compras y gastos › Liquidaciones (con ?subir=catcher, abierta la de subir la quincena). */
export const rutaLiquidaciones = (subir?: 'catcher'): string => `${rutaConta(CONTA.rutas.repartidores)}${subir ? `?subir=${subir}` : ''}`
/** PC01 · E2 · Compras › Pagos, con su pestaña si se dice. */
export const rutaPagos = (pestana?: string): string => `${rutaConta(CONTA.rutas.pagos)}${pestana ? `?pestana=${pestana}` : ''}`
export const rutaRemesasPagos = (): string => rutaConta(CONTA.rutas.remesasPagos)
export const rutaRemesaPagos = (remesaId: string): string => rutaConta(CONTA.rutas.remesaPagos, { remesaId })
/** PC01 · E3 · Ventas › Cobros, con su pestaña si se dice; y la ficha de una remesa de recibos. */
export const rutaCobros = (pestana?: string): string => `${rutaConta(CONTA.rutas.cobros)}${pestana ? `?pestana=${pestana}` : ''}`
export const rutaRemesaCobros = (remesaId: string): string => rutaConta(CONTA.rutas.remesaCobros, { remesaId })
export const rutaClientesCuotas = (): string => rutaConta(CONTA.rutas.clientesCuotas)
/** PREV1 · El alta de un cliente nuevo (Clientes y proveedores, con el diálogo «Nuevo cliente» abierto). No admite datos prerrellenados. */
export const rutaNuevoCliente = (): string => `${rutaTerceros('clientes')}&nuevo=cliente`
/** X35 · El Inicio de «Clientes y cuotas»: el mes de un vistazo. */
export const rutaInicioGestoria = (): string => rutaConta(CONTA.rutas.inicioGestoria)
export const rutaTarifasGestoria = (): string => rutaConta(CONTA.rutas.tarifasGestoria)
export const rutaCobroGestoria = (empresa?: string | null, mes?: string | null): string => {
  const q = new URLSearchParams()
  if (empresa) q.set('empresa', empresa)
  if (mes) q.set('mes', mes)
  const t = q.toString()
  return `${rutaConta(CONTA.rutas.cobroGestoria)}${t ? `?${t}` : ''}`
}
export const rutaCuotasDelMes = (empresa?: string | null, mes?: string | null): string => {
  const q = new URLSearchParams()
  if (empresa) q.set('empresa', empresa)
  if (mes) q.set('mes', mes)
  const t = q.toString()
  return `${rutaConta(CONTA.rutas.cuotasDelMes)}${t ? `?${t}` : ''}`
}
export const rutaFacturasCuotas = (empresa?: string | null, mes?: string | null): string => {
  const q = new URLSearchParams()
  if (empresa) q.set('empresa', empresa)
  if (mes) q.set('mes', mes)
  const t = q.toString()
  return `${rutaConta(CONTA.rutas.facturasCuotas)}${t ? `?${t}` : ''}`
}
/** E9b · «Recibos y cobros». */
export const rutaRecibosCobros = (): string => rutaConta(CONTA.rutas.recibosCobros)
export const rutaFacturarMes = (empresa?: string | null, mes?: string | null): string => {
  const q = new URLSearchParams()
  if (empresa) q.set('empresa', empresa)
  if (mes) q.set('mes', mes)
  const t = q.toString()
  return `${rutaConta(CONTA.rutas.facturarMes)}${t ? `?${t}` : ''}`
}
/** R23h · «Datos de los clientes» de una empresa. */
export const rutaDatosClientes = (empresa?: string | null): string =>
  `${rutaConta(CONTA.rutas.datosClientes)}${empresa ? `?${new URLSearchParams({ empresa })}` : ''}`
export const rutaClienteGestoria = (cliente: string, empresa: string | null): string =>
  `${rutaConta(CONTA.rutas.clienteGestoria)}/${cliente}${empresa ? `?${new URLSearchParams({ empresa })}` : ''}`
export const rutaLiquidacion = (liqId: string): string => rutaConta(CONTA.rutas.liquidacion, { liqId })
/** I01b · Impuestos: el calendario, o una de sus pestañas (presentados, sociedades, certificados). */
export const rutaImpuestos = (pestana?: string): string => (pestana ? rutaConta(CONTA.rutas.impuestosPestana, { pestana }) : rutaConta(CONTA.rutas.impuestos))
/** I01b · El IVA de un periodo: el 303 del 3T de 2026 → /conta/impuestos/iva/2026/3T. */
/** P01 · La ruta vieja de «abrir un cliente»: redirige a su Trimestre (rutaTrimestre con la empresa). */
export const rutaClienteImpuestos = (empresa: string): string => rutaConta(CONTA.rutas.impuestosCliente, { empresa })
export const rutaIvaPeriodo = (ejercicio: number, periodo: string): string => rutaConta(CONTA.rutas.impuestoIva, { ejercicio: String(ejercicio), periodo })
/**
 * I01c · El trimestre: el 3T de 2026 → /conta/impuestos/trimestre/2026/3T. Con
 * la empresa, el de esa empresa (la vista de despacho): /conta/impuestos/empresa/<id>/trimestre/2026/3T.
 */
export const rutaTrimestre = (ejercicio: number, trimestre: string, empresa?: string): string => (empresa
  ? rutaConta(CONTA.rutas.impuestoTrimestreEmpresa, { empresa, ejercicio: String(ejercicio), trimestre })
  : rutaConta(CONTA.rutas.impuestoTrimestre, { ejercicio: String(ejercicio), trimestre }))
/** S02 · Los modelos del año: el 190 de 2026 → /conta/impuestos/anual/2026/190. */
export const rutaAnual = (ejercicio: number, modelo: string): string => rutaConta(CONTA.rutas.impuestoAnual, { ejercicio: String(ejercicio), modelo })
/** 349a1 · Operaciones con la UE de un periodo: el 349 del 3T de 2026 → /conta/impuestos/ue349/2026/3T. */
export const rutaUe349 = (ejercicio: number, periodo: string): string => rutaConta(CONTA.rutas.impuestoUe349, { ejercicio: String(ejercicio), periodo })
/** Subir los documentos de la liquidación de un proveedor, en un local y un mes ('YYYY-MM-01'). */
export const rutaLiquidacionNueva = (proveedor: string, local: string | null, mes: string): string => {
  const q = new URLSearchParams({ proveedor, mes })
  if (local) q.set('local', local)
  return `${rutaConta(CONTA.rutas.liquidacionNueva)}?${q.toString()}`
}
export const rutaComoTeFactura = (supplierId: string): string => rutaConta(CONTA.rutas.comoTeFactura, { supplierId })
export const rutaFichaTercero = (partyId: string, apartado?: string): string =>
  apartado ? rutaConta(CONTA.rutas.terceroApartado, { partyId, apartado }) : rutaConta(CONTA.rutas.tercero, { partyId })

/**
 * Migas de la ficha de un tercero: Clientes y proveedores › <su lista> › nombre.
 * La lista intermedia, la de su papel principal (Plataformas, Socios de marca, Clientes).
 */
export function migasFichaTercero(nombre: string, lista: { etiqueta: string; filtro: string }): Miga[] {
  return [
    { etiqueta: 'Clientes y proveedores', ruta: rutaTerceros() },
    { etiqueta: lista.etiqueta, ruta: rutaTerceros(lista.filtro) },
    { etiqueta: nombre },
  ]
}


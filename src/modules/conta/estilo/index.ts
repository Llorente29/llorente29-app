// src/modules/conta/estilo/index.ts
//
// Carga el estilo del módulo: letras, colores y piezas. Se importa una vez,
// desde el módulo (src/modules/conta/module.tsx).
//
// Las letras van DENTRO de la app (Fontsource, licencia OFL 1.1), no desde
// Google Fonts. Vite deja las reglas @font-face en el CSS común, pero el
// navegador solo descarga una letra cuando algo en pantalla la usa, y
// 'Geist Variable' solo se usa dentro de `.cx`: el resto de Folvy no descarga
// nada (comprobación previa 7 del C00).

import '@fontsource-variable/geist'
import '@fontsource-variable/geist-mono'
// G04 · Los títulos y las cifras de Clientes, la ficha y «Tarifa y paquetes» (la maqueta del 08/11).
import '@fontsource-variable/space-grotesk'
// S02 · Inter es la letra del patrón, para todas las marcas (diseno/tokens.css): la trae tema.css.
import '../../../marca/tema.css'
import './tokens.css'
import '../diseno/tokens.css' // S01 · el sistema de diseño (--s-*)
import './componentes.css'
import './proveedor.css'
import './traer.css'
import './tercero.css'
import './diario.css'
import './gestoria.css'
import './clientesG04.css' // G04 · Clientes, ficha y «Tarifa y paquetes» (la maqueta del 08/11)
import './cobroG05.css' // G05 · «Revisar el cobro» (la maqueta aprobada del 09/11)
import './bandejaGc.css' // IND-C2 · «Sumied frente a GoCardless»
import './facturasQ10.css' // Q10 · «Las facturas de noviembre» (con el estilo de Clientes y cuotas)
import './facturarMes.css' // R21 · «Facturar el mes», fiel a la maqueta aprobada
import '../administracion/enLaCinta.css' // Administración dentro de la cinta (21/12): las ventanas de ERP10, como tarjetas
import './administracion.css' // A01 · Administración › Importación empresa, calcada de ERP10 (maqueta 18a1)
import './revisarFacturas.css' // R22a · «Revisar las N facturas» del paso 4; R22c · con la factura de QBO de la maqueta aprobada
import './enviarFacturas.css' // R23i · «Enviar las facturas» a los clientes, después de emitir
import './libros.css'
import './compras.css'
import './documentos.css'
import './bancos.css'
import './justificantes.css' // A22 · «Banco sin justificante»
import './impuestos.css'
import './despacho.css'
import './inicio.css'
import './ventas.css'
import './tpv.css' // R06 · «Subir las ventas del TPV» y «A qué cuenta va cada forma de pago» (maquetas 2 y 3)
import './ficha.css'
import './verifactu.css'
import './marco.css'
import './piezas.css'
import './libroMarco.css'
import './erp10.css' // X04 · «Salida a ERP10» (la maqueta aprobada del 17/11)
import './traer-erp10.css' // N07 · «Traer de ERP10» (las maquetas aprobadas del 17/11)
import '../diseno/diseno.css'
import '../marco/marco.css' // S02 · el marco del patrón único (barra, cabecera, encabezado)
import '../diseno/plantillas/plantillas.css' // S02 · las seis plantillas
import './puerta.css' // V02 · Inicio › Documentos, la puerta
import './automatizacion.css' // AUT1 · Ajustes › Automatización, en la empresa y en el despacho
import './liquidaciones.css' // V02 · Ventas › Liquidaciones (tableros 28 y 29)
import './pagos.css' // PC01 · E2 · Compras › Pagos y la ficha de una remesa (tableros 15 y 16)
import './formasPago.css' // FP2 · Ajustes › Pagos y TPV › Formas de pago y TPV

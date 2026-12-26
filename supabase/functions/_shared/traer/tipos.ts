// supabase/functions/_shared/traer/tipos.ts
//
// ESP6 (22/12) · Las formas de lo leído de ERP10 (N04, N06a, N09, X12), mudadas tal cual desde src/modules/conta/lib/traer (leer.ts,
// aprender.ts y comprobar.ts, que las reexportan): las usan la pantalla y la traída que va sola (conta-erp10-traer-sola). Los importes,
// en CÉNTIMOS enteros; las cuentas, como texto; las fechas, AAAA-MM-DD.

export interface Subcuenta { codigo: string; nombre: string }

export interface PlanLeido { subcuentas: Subcuenta[]; avisos: string[] }

export interface Tercero {
  codigo: string; nombreFiscal: string; nombreComercial: string; nif: string | null; poblacion: string
  /** X12 · Lo que da la conexión con ERP10 de la ficha (los listados de hoy no lo traen). */
  direccion?: string | null; codigoPostal?: string | null; provincia?: string | null; pais?: string | null
}

export interface TercerosLeidos { terceros: Tercero[]; avisos: string[] }

export interface Elemento {
  codigo: string; subcuenta: string; descripcion: string; compra: string | null; baja: string | null
  precio: number; amortizado: number; valorContable: number; amortizacionFiscal: number
}

export interface InmovilizadoLeido {
  /** «En alta a fecha: dd/mm/aaaa», si lo trae. */
  aFecha: string | null
  elementos: Elemento[]
  /** La fila de totales (sin código): no es un elemento, se guarda para comprobar. */
  totales: { precio: number; amortizado: number; valorContable: number; amortizacionFiscal: number } | null
  avisos: string[]
}

export interface Apunte { subcuenta: string; nombre: string; concepto: string; debe: number; haber: number }

export interface Asiento {
  /** «2.18»: la serie y el documento, como los escribe ERP10. */
  clave: string
  serie: string
  documento: string
  fecha: string
  apuntes: Apunte[]
  debe: number
  haber: number
}

export interface DiarioLeido {
  ejercicio: string | null
  asientos: Asiento[]
  apuntes: number
  debe: number
  haber: number
  /** «Serie» llegó como número en alguna fila: «2.1» y «2.10» ya no se distinguen. */
  serieComoNumero: boolean
  avisos: string[]
}

export interface FilaSumas { subcuenta: string; nombre: string; debe: number; haber: number; deudor: number; acreedor: number }

export interface SumasLeidas {
  filas: FilaSumas[]
  /** La fila «TOTALES:»: no es una cuenta, sus cuatro cifras se guardan para comprobar. */
  totales: { debe: number; haber: number; deudor: number; acreedor: number } | null
  avisos: string[]
}

export interface TramoIva { base: number; tipo: number | null; cuota: number }

export interface Factura {
  /** «A-10» (recibidas: la serie-número del que la expide; expedidas: serie y número juntos, «F-1»). */
  numero: string
  /** N06a · Expedidas: la serie («F») y el número («1») por separado, como los trae el libro. Recibidas: nulos. */
  serie: string | null
  numeroSolo: string | null
  expedicion: string
  operacion: string | null
  /** El trimestre que dice el libro («1T») y su ejercicio. */
  periodo: string | null
  ejercicio: string | null
  nif: string | null
  nombre: string
  tipoFactura: string | null
  /** SOC4 · El `TipoFactura` de ERP10 (1, corriente; 3, 5 y 8, de la U.E.; 7 y 11, inversión del sujeto pasivo). Solo por la conexión. */
  tipoErp?: number | null
  tramos: TramoIva[]
  base: number
  cuota: number
  /** La suma del «Total Factura» de sus filas (viene repartido por fila). */
  total: number
  retencion: { tipo: number | null; importe: number } | null
  /** SOC4 · El total ya viene sin la retención: es lo que se paga. Así lo da ERP10 por la conexión; en el libro en Excel, el total va entero. */
  totalSinRetencion?: boolean
}

export interface LibroLeido { facturas: Factura[]; filas: number; avisos: string[] }

export interface Pendiente {
  codigo: string
  nombre: string
  clase: 'proveedor' | 'cliente'
  /** Lo que se le debe (proveedor) o nos debe (cliente) según el diario; 0 si está a cero. */
  saldo: number
  /** Sus facturas pendientes, de la más nueva a la más antigua, con lo que queda de cada una. */
  facturas: { numero: string; fecha: string; pendiente: number }[]
  /** El saldo cae justo en el borde de sus facturas (o no hay saldo). */
  cuadraExacto: boolean
  frase: string
  /** N09 · Las facturas cuyos pagos no se han podido casar (con el casado; sin él, no se sabe). */
  facturasSinCasar?: string[]
  /** N09 · Lo pendiente de sus facturas da igual que su saldo. */
  cuadraConSaldo?: boolean
}

export interface FacturaCasada { libro: 'recibidas' | 'expedidas'; factura: Factura; asiento: Asiento }

export interface FacturaSinCasar { libro: 'recibidas' | 'expedidas'; factura: Factura; porque: string }

export interface Casado { casadas: FacturaCasada[]; sinCasar: FacturaSinCasar[]; asientosConIvaSinFactura: Asiento[] }

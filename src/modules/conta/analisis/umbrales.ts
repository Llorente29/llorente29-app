// src/modules/conta/analisis/umbrales.ts
//
// E6pdf · Los umbrales con los que el «Informe para el cliente» decide qué decir: cuándo una partida «crece más que los
// ingresos», cuándo las plataformas «pesan», cuándo la caja «es justa»… Están TODOS aquí, en un solo sitio, para que
// cada frase del informe se pueda explicar con una cifra y un umbral.
//
// POR DEFECTO: ninguno sale de una fuente; son criterios razonables de asesoría para hostelería que Julio tiene que
// confirmar (preguntas abiertas en el PR del E6pdf). Cuando el despacho pueda fijar los suyos (Configuración › Valores
// para las empresas, pendiente como las referencias del Resumen), saldrán de ahí. Las referencias de los porcentajes
// sobre ingresos (materia prima, personal, alquiler, resultado) y de los ratios (liquidez, días de pago…) NO están aquí:
// son las de la pantalla Análisis (REFERENCIAS_POR_DEFECTO en lib/analisis.ts y REFERENCIAS_RATIOS en
// lib/balanceRatios.ts), para que pantalla e informe digan lo mismo.

export const UMBRALES = {
  /**
   * Una partida de gasto «crece más que los ingresos» si su variación del año (frente al año pasado a la misma fecha)
   * supera la de los ingresos en más de estos puntos. Por debajo es ruido. (Por defecto.)
   */
  puntosPorEncimaDeIngresos: 5,
  /** Una partida «baja» si cae más de este % frente al año pasado. (Por defecto.) */
  bajaMinima: 3,
  /**
   * Las plataformas (comisión + promociones) «se llevan mucho» por encima de este % de lo que venden las marcas: se
   * recomienda revisar promociones y precios en plataforma. 30 % es la comisión habitual de una plataforma sin
   * promociones. (Por defecto.)
   */
  plataformasSobreVentas: 30,
  /**
   * Las promociones «pesan» si son más de este % de la comisión de su plataforma: se recomienda medir si traen pedidos
   * que compensen. (Por defecto.)
   */
  promocionesSobreComision: 50,
  /**
   * La caja: cuántos meses de gastos (la media de los 12 meses de la serie) hay en el banco. Por debajo de `vigilar`,
   * ámbar; por debajo de `corregir`, rojo. (Por defecto.)
   */
  cajaMeses: { vigilar: 1, corregir: 0.5 },
  /** Lo que debe sobre lo que tiene (pasivo / activo): ámbar desde `vigilar` %, rojo desde `corregir` %. (Por defecto.) */
  deudaSobreActivo: { vigilar: 70, corregir: 100 },
  /**
   * Fondos propios por debajo de la mitad del capital: es causa de disolución (Ley de Sociedades de Capital, art.
   * 363.1.e). No es un criterio: es la ley. Aquí solo la fracción.
   */
  mitadDelCapital: 0.5,
  /** Lo «común» sin repartir entre locales se menciona si pasa de este % de los gastos del mes. (Por defecto.) */
  comunSinRepartir: 10,
} as const

/** Para el PR y el glosario: qué umbrales son «por defecto» (todos menos el legal). */
export const POR_DEFECTO: readonly (keyof typeof UMBRALES)[] = [
  'puntosPorEncimaDeIngresos', 'bajaMinima', 'plataformasSobreVentas', 'promocionesSobreComision', 'cajaMeses', 'deudaSobreActivo', 'comunSinRepartir',
]

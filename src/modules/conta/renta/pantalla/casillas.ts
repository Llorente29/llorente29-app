// src/modules/conta/renta/pantalla/casillas.ts
//
// Renta · P1 · Qué es cada casilla, para la ficha (D3 de Julio). Solo las casillas que CALCULA el motor y solo con una
// descripción que se pueda citar: el texto es el que el propio motor escribe en la traza de esa casilla
// (`motor/calcular.ts`, validado al céntimo contra Renta WEB), con el artículo que la traza cita. Nada de memoria.
//
// La casilla que no está aquí sale SIN descripción y en ámbar en la ficha («no es lo mismo que cero»). Cuando haya
// descripciones oficiales (la tabla `conta_renta_casilla` cargada desde los ficheros de la AEAT, decisión 3b del diseño)
// este fichero se jubila. Una prueba (tests/unit/modules/conta/renta/casillas.test.ts) comprueba que cada texto de aquí
// es el principio de la traza que el motor da para esa casilla.

export interface DescripcionCasilla {
  /** Lo que dice el motor en la traza de la casilla (su principio, antes de los números). */
  texto: string
  /** El artículo que la propia traza cita, si cita alguno (por ejemplo «art. 20»). */
  articulo?: string
}

/** De dónde sale cada descripción (se enseña en la ficha). */
export const FUENTE_DESCRIPCIONES = 'Traza del motor de Renta (motor/calcular.ts), validado al céntimo contra Renta WEB'

const d = (texto: string, articulo?: string): DescripcionCasilla => ({ texto, ...(articulo ? { articulo } : {}) })

export const DESCRIPCIONES: Readonly<Record<string, DescripcionCasilla>> = {
  '0012': d('Ingresos íntegros'),
  '0018': d('Suma de rendimientos netos previos'),
  '0019': d('Otros gastos', 'art. 19.2.f'),
  '0023': d('Reducción por rendimientos del trabajo', 'art. 20'),
  '0155': d('Imputación de rentas inmobiliarias', 'art. 85'),
  '0156': d('Suma de los rendimientos netos reducidos del capital inmobiliario'),
  '0222': d('Difícil justificación', 'art. 30.2.4.ª'),
  '0231': d('Suma de rendimientos netos reducidos'),
  '0233': d('Reducción por rentas bajas de actividades', 'art. 32.2.3.º'),
  '0234': d('Inicio de actividad', 'art. 32.3'),
  '0414': d('Deducción por rendimientos del trabajo (perceptores del SMI)'),
  '0422': d('Suma de ganancias por transmisiones'),
  '0423': d('Suma de pérdidas por transmisiones'),
  '0424': d('Saldo positivo de ganancias y pérdidas del ahorro', 'art. 49.1.b'),
  '0425': d('Saldo negativo de ganancias y pérdidas del ahorro', 'art. 49.1.b'),
  '0460': d('Base imponible del ahorro'),
  '0461': d('Reducción por tributación conjunta', 'art. 84.2'),
  '0491': d('Reducción por tributación conjunta que cabe en la base general'),
  '0500': d('Base liquidable general'),
  '0501': d('Bases liquidables negativas de años anteriores que se compensan'),
  '0510': d('Base liquidable del ahorro'),
  '0511': d('Mínimo del contribuyente, estatal', 'arts. 57 y 84'),
  '0512': d('Mínimo del contribuyente, autonómico', 'DLeg 1/2010 de la Comunidad de Madrid, arts. 1, 2 y 8'),
  '0513': d('Mínimo por descendientes, estatal', 'art. 58'),
  '0514': d('Mínimo por descendientes, autonómico', 'DLeg 1/2010 de la Comunidad de Madrid, arts. 1, 2 y 8'),
  '0519': d('Mínimo personal y familiar, estatal'),
  '0520': d('Mínimo personal y familiar, autonómico'),
  '0521': d('Parte del mínimo que va a la base general'),
  '0522': d('Resto del mínimo, a la base del ahorro'),
  '0523': d('Parte del mínimo autonómico a la base general'),
  '0524': d('Resto del mínimo autonómico, al ahorro'),
  '0545': d('Cuota íntegra estatal'),
  '0546': d('Cuota íntegra autonómica'),
  '0564': d('Suma de deducciones autonómicas'),
  '0570': d('Cuota líquida estatal'),
  '0571': d('Cuota líquida autonómica'),
  '0585': d('Cuota líquida estatal incrementada'),
  '0586': d('Cuota líquida autonómica incrementada'),
  '0587': d('Cuota líquida incrementada total'),
  '0595': d('Cuota resultante de la autoliquidación'),
  '0609': d('Pagos a cuenta'),
  '0610': d('Cuota diferencial'),
  '0611': d('Deducción por maternidad', 'art. 81'),
  '0613': d('Incremento por guardería', 'art. 81.2'),
  '0623': d('Descendientes con discapacidad a cargo', 'art. 81 bis'),
  '0636': d('Ascendientes con discapacidad a cargo', 'art. 81 bis'),
  '0660': d('Familia numerosa', 'art. 81 bis'),
  '0670': d('Resultado de la declaración'),
  '0675': d('IRPF que corresponde a la comunidad'),
}

/** La descripción de una casilla, o null si no se puede citar (en la ficha sale en ámbar). */
export function descripcionDe(casilla: string): DescripcionCasilla | null {
  return DESCRIPCIONES[casilla] ?? null
}

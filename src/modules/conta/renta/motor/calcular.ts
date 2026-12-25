// Motor del IRPF (modelo 100), fase 1a.
//
// Función pura: recibe las casillas de entrada (en céntimos) y los
// parámetros del ejercicio, y devuelve las casillas calculadas con su
// traza. Habla en casillas porque son el modelo de datos de la propia AEAT:
// el XML de presentación es una lista de casillas.
//
// Lo que esta fase aún no calcula (inmuebles, ganancias, mínimos por
// descendientes, deducciones familiares…) entra como casilla de entrada y se
// dice en la traza: «dato».

import type { Parametros, Tramo } from './parametros2025'
import { Libro, type Pendiente, type ResultadoArrastres } from './arrastres'
import { calcularAgraria, type ActividadAgraria } from './agrarias'
import { calcularComunidad, type DeduccionesComunidad } from './deduccionesComunidad'
import { calcularMadrid, CASILLAS_MADRID, LIMITES_MADRID, soloPorEdad, type DeduccionesMadrid } from './deduccionesMadrid'
import { tablaRenta } from './modulos2026'
import { rendimientoModulos, type DatosModulos } from '../../../../../supabase/functions/_shared/estimacion/modulos.ts'

export type Casillas = Record<string, number>

export interface ConDiscapacidad {
  /** Grado reconocido, en %. Por debajo de 33 no cuenta. */
  grado?: number
  /** Necesita ayuda de terceras personas o tiene movilidad reducida (con el 65 % o más se da por hecho). */
  ayuda?: boolean
}
export interface ACargo {
  /** `conyuge`: con discapacidad, rentas de hasta 8.000 € y sin dar derecho a otro por descendiente o ascendiente. `monoparental`: con dos hijos y sin anualidades. */
  tipo: 'numerosa' | 'monoparental' | 'descendiente' | 'ascendiente' | 'conyuge'
  meses: number
  parte?: number
  /** Familia numerosa de categoría especial. */
  especial?: boolean
  /** Hijos por encima de los que pide la categoría de la familia. */
  hijosDeMas?: number
  /** Cotizado a la Seguridad Social o mutualidad en el año: tope de la deducción sin sus incrementos. Sin tope para quien cobra pensión o paro. */
  cotizado?: number
}

/** Una actividad en módulos (Anexo II de la Orden). Lo que no se pone, no hay. */
export type ActividadModulos = Pick<DatosModulos, 'epigrafe' | 'unidades'> & Partial<Omit<DatosModulos, 'ejercicio' | 'epigrafe' | 'unidades'>> & {
  reintegroSubvenciones?: number
  irregulares?: number
  titular?: number
}

/** Lo pagado en el año (menos lo subvencionado) por cada deducción estatal de la cuota. */
export interface DeduccionesEstatales {
  /** Alquiler de la vivienda habitual (art. 68.6, desde 2026). */
  alquilerVivienda?: number
  /** Acciones de empresas de nueva o reciente creación. */
  nuevasEmpresas?: number
  /** Obras de eficiencia energética: las que bajan la demanda de calefacción y refrigeración, las que bajan el consumo, y las del edificio (con lo que quedó por deducir de años anteriores). */
  eficienciaDemanda?: number
  eficienciaConsumo?: number
  eficienciaEdificio?: number
  eficienciaEdificioPendiente?: number
  /** Precio del coche eléctrico, y la instalación del punto de recarga. */
  vehiculoElectrico?: number
  puntoRecarga?: number
  /** Placas solares y otro autoconsumo (solo 2026). */
  autoconsumoPropio?: number
  autoconsumoEdificio?: number
}

/** Rentas netas obtenidas en Ceuta, Melilla o La Palma (art. 68.4 y DA 57.ª), las de cada base. */
export interface RentasDeCeuta {
  zona: 'ceuta_melilla' | 'la_palma'
  general?: number
  ahorro?: number
  /** Las de fuera que también valen: tres años de residencia y un tercio del patrimonio allí. El motor las deja en lo obtenido dentro. */
  fueraGeneral?: number
  fueraAhorro?: number
}

export interface Datos {
  /** Lo del trabajo es solo pensión o paro: no lleva la deducción de los sueldos bajos (DA 61.ª). */
  sinSueldo?: boolean
  /** Edad del declarante el 31/12. */
  edad: number
  /** Edad del cónyuge el 31/12 (solo cuenta en conjunta). */
  edadConyuge?: number
  /** Comunidad de residencia, en mayúsculas («MADRID»). */
  ccaa: string
  /** Tributación conjunta, y de qué tipo. */
  conjunta?: 'matrimonio' | 'monoparental'
  /** Aplica la reducción por inicio de actividad (art. 32.3). */
  inicioActividad?: boolean
  /**
   * Actividades además de la primera (que va en las casillas de la
   * declaración): sus casillas 0171–0236, si empezó en el año (art. 32.3) y
   * de qué miembro es en una conjunta (0 o 1), por el tope de la difícil
   * justificación, que es por contribuyente. `modalidad`: la de su titular
   * (art. 28.1 RIRPF: todas las de un contribuyente en la misma); si falta, la de `datos.modalidad`.
   */
  /** Actividades en módulos, y agrícolas, ganaderas o forestales en módulos. */
  modulos?: ActividadModulos[]
  agrarias?: ActividadAgraria[]
  /** Sus actividades en estimación directa se hacen en Ceuta (otra difícil justificación en 2026). */
  actividadEnCeuta?: boolean
  deduccionesEstatales?: DeduccionesEstatales
  ceutaMelilla?: RentasDeCeuta
  /** Las deducciones de la Comunidad de Madrid, menos el alquiler (1129) y los ascendientes. */
  deduccionesMadrid?: DeduccionesMadrid
  /** Las de las demás comunidades que se calculan (2026). */
  deduccionesComunidad?: DeduccionesComunidad
  actividades?: { casillas: Casillas; inicio?: boolean; titular?: number; modalidad?: 'normal' | 'simplificada' }[]
  /**
   * Rendimientos del trabajo irregulares del art. 18.2 (incluidos ya en
   * (0003)): generados en más de 2 años o notoriamente irregulares, sin haber
   * aplicado la reducción en los 5 años anteriores; `extincion` si vienen del
   * despido o cese.
   */
  irregulares?: { importe: number; extincion?: boolean }[]
  /** En una conjunta, de qué miembro es la actividad de las casillas de la declaración. */
  titularActividad?: number
  /** Modalidad de estimación directa de la actividad de las casillas (y por defecto de las demás). */
  modalidad?: 'normal' | 'simplificada'
  /**
   * Descendientes que dan derecho al mínimo (menores de 25 o con discapacidad,
   * que conviven y no tienen rentas de más de 8.000 €). `edad` = 2025 − año de
   * nacimiento (de 0 a 2 da el aumento por menor de 3 años). `parte` = la que
   * corresponde a este declarante (0,5 si se reparte con el otro progenitor).
   */
  descendientes?: ({ edad: number; parte?: number; /** AAAA-MM-DD: hay deducciones autonómicas que van por meses. */ nacimiento?: string } & ConDiscapacidad)[]
  /** Ascendientes de 65 o más (o con discapacidad, a cualquier edad) que conviven al menos la mitad del año; `parte` si se reparte. */
  ascendientes?: ({ edad: number; parte?: number } & ConDiscapacidad)[]
  /** Discapacidad del declarante y, en una conjunta de matrimonio, la del cónyuge (art. 60.1). */
  discapacidad?: ConDiscapacidad
  discapacidadConyuge?: ConDiscapacidad
  /**
   * Deducciones del art. 81 bis (familia numerosa y personas con discapacidad a cargo): una por
   * cada derecho. `meses` en que se cumplen a la vez el derecho y estar de alta (o cobrar pensión
   * o paro); `parte` si el derecho se reparte (0,5) o entero si se lo han cedido.
   */
  aCargo?: ACargo[]
  /**
   * Ganancias que no vienen de vender nada (art. 33.1), a la base general: lo ganado y lo perdido en el
   * juego (lo perdido solo resta hasta lo ganado, art. 33.5.d) y las demás (ayudas, subvenciones, premios…), ya sin las exentas.
   * `perdidas`: las demás pérdidas que no vienen de una venta (0419); restan de las ganancias y, después, hasta el 25 % de los rendimientos (art. 48).
   */
  otrasGanancias?: { juego?: { ganado: number; perdido: number }; demas?: number; perdidas?: number }
  /**
   * Inmuebles a disposición del titular (art. 85): valor catastral que le
   * corresponde, porcentaje (2, o 1,1 si el valor se revisó y entró en vigor
   * desde 1994 o no tiene valor y se usa el 50 % del de adquisición) y días.
   */
  /**
   * Deducción por maternidad (art. 81), por hijo menor de 3: meses con derecho
   * en el año, si toca el aumento de 150 € por alta tras el nacimiento, y los
   * gastos de guardería ya netos de ayudas. Los abonos anticipados son (0612).
   */
  /**
   * Aportaciones a planes de pensiones y similares del año (arts. 51–52):
   * las propias a planes individuales, las contribuciones de la empresa, las
   * propias del trabajador al plan de empleo, las del autónomo a planes de
   * empleo de autónomos, y su sueldo bruto (para el coeficiente). En
   * conjunta, una por partícipe: los límites son de cada uno (art. 84.2.2.º),
   * con sus propios rendimientos en `rendimientos`.
   */
  previsionSocial?: Prevision | Prevision[]
  /**
   * Vivienda habitual adquirida antes del 1/1/2013 con derecho al régimen
   * transitorio (DT 18.ª): lo pagado en el año por cada titular (principal,
   * intereses y gastos, menos lo subvencionado), ya por su porcentaje.
   */
  viviendaHabitual?: { pagado: number }[]
  maternidad?: { meses: number; alta?: boolean; guarderia?: { gastos: number; meses: number } }[]
  inmueblesImputados?: { valorCatastral: number; porcentaje: 1.1 | 2; dias: number }[]
  /**
   * Inmuebles alquilados como vivienda o local (arts. 22–23), la parte del
   * titular. `gastos` sin la amortización del inmueble, que sale del 3 % de
   * `baseAmortizacion`. `reduccion` en % (art. 23.2): 60 si el contrato es de
   * antes del 26/05/2023, 50 general, 70 o 90 en los casos de la Ley 12/2023;
   * 0 si no es vivienda. Los contratos desde el 1/12/2026 van con la escala
   * nueva (RDL 29/2026; DT 38.ª): del 15 al 100 según la renta y el inquilino,
   * y 80 en la prórroga tácita.
   */
  /**
   * Transmisiones del ahorro (arts. 33–35 y 49): fondos, acciones, otros
   * elementos (criptomonedas incluidas) e inmuebles, la parte del titular.
   * `transmision` y `adquisicion` son los valores ya netos de gastos (y, en
   * inmuebles, la adquisición menos amortizaciones). `noComputable`: pérdida
   * que no se integra (recompra en 2 meses, art. 33.5).
   */
  transmisiones?: { tipo: 'fondo' | 'accion' | 'otro' | 'inmueble'; transmision: number; adquisicion: number; noComputable?: boolean }[]
  inmueblesAlquilados?: { ingresos: number; gastos: number; baseAmortizacion?: number; reduccion: ReduccionAlquiler; referencia?: string; financiacionReparacion?: number }[]
  /**
   * Importes pendientes de años anteriores al empezar el ejercicio (paso 7).
   * Mejor dicho: lo que se pudo arrastrar. Sin esta lista el motor calcula
   * como siempre; con ella aplica por antigüedad y devuelve lo que queda en
   * `Resultado.arrastres`.
   */
  arrastres?: Pendiente[]
}

export type ReduccionAlquiler = 0 | 15 | 20 | 25 | 30 | 40 | 50 | 60 | 70 | 80 | 85 | 90 | 95 | 100

export interface Prevision {
  propias: number
  empresa?: number
  trabajadorEmpleo?: number
  autonomo?: number
  sueldoBruto?: number
  /** Rendimientos netos del trabajo y actividades del partícipe (para el 30 %); si falta, los de la declaración. */
  rendimientos?: number
  /** En conjunta, de qué miembro es (0 o 1): con él se emparejan sus excesos pendientes. */
  titular?: number
  /** Reservado: pedir arrastrar lo que no cabe este año (art. 51). Aún no se anota nada nuevo (diseño §3.5, pendiente de confirmar). */
  solicitarArrastre?: boolean
}

export interface Paso {
  casilla: string
  importe: number
  como: string
}

export interface Resultado {
  casillas: Casillas
  traza: Paso[]
  /** Casillas calculadas de las actividades además de la primera. */
  actividades?: Casillas[]
  /** Casillas de cada actividad en módulos (1465–1481) y de cada agraria (1536–1555). */
  modulos?: Casillas[]
  agrarias?: Casillas[]
  /** Rendimiento neto de todas las actividades antes de sus reducciones: el del 30 % de la previsión social. */
  rendimientoActividades?: number
  /** Arrastres del año: lo aplicado, lo que queda para el siguiente y lo que caduca (§2). */
  arrastres?: ResultadoArrastres
}

/** Dos deducciones de 2026 que aún no tienen casilla: la AEAT publica el modelo hacia marzo de 2027. Aquí llevan el artículo que las crea. */
export const ALQUILER_2026 = 'art. 68.6'
export const AUTOCONSUMO_2026 = 'DA 62.ª'

/** Redondeo al céntimo, mitad hacia arriba (sobre el valor absoluto). */
export function redondear(x: number): number {
  return Math.sign(x) * Math.round(Math.abs(x) + 1e-9)
}

/**
 * Lo que baja una reducción por lo que pasa de un umbral. Se hace en euros y sin corregir el medio céntimo, como Renta WEB: con siete rentas
 * de 2025 que caen justo en él, es la única forma que da lo presentado en las siete.
 */
// eslint-disable-next-line no-restricted-syntax -- cálculo local: siempre es un número
const deLoQuePasa = (pendiente: number, base: number, umbral: number) => Math.round(Number((pendiente * (base / 100 - umbral / 100)).toFixed(2)) * 100)

/** Cuota de una escala por tramos sobre una base en céntimos. */
export function aplicarEscala(base: number, escala: Tramo[]): number {
  if (base <= 0) return 0
  let cuota = 0
  let desde = 0
  for (const t of escala) {
    const hasta = t.hasta ?? Infinity
    if (base <= desde) break
    const tramo = Math.min(base, hasta) - desde
    cuota += redondear((tramo * t.tipo) / 100)
    desde = hasta
  }
  return cuota
}

/** Tipo medio en tanto por cien con dos decimales, truncado (como Renta WEB). */
function tipoMedio(cuota: number, base: number): number {
  if (base <= 0) return 0
  return Math.floor((cuota * 10000) / base) // en centésimas de punto, como «céntimos» de %
}

export function calcular(entrada: Casillas, datos: Datos, p: Parametros): Resultado {
  const c: Casillas = { ...entrada }
  const traza: Paso[] = []
  const v = (k: string) => c[k] ?? 0
  const pon = (k: string, importe: number, como: string) => {
    c[k] = importe
    traza.push({ casilla: k, importe, como })
  }
  const suma = (...ks: string[]) => ks.reduce((a, k) => a + v(k), 0)
  const rango = (desde: number, hasta: number) => {
    let s = 0
    for (let i = desde; i <= hasta; i++) s += v(String(i).padStart(4, '0'))
    return s
  }
  const auto = p.autonomicos[datos.ccaa]
  const libro = new Libro(datos.arrastres, p.ejercicio, p)
  // La misma partida no puede entrar dos veces: como casilla (dato) y en la lista.
  if (datos.arrastres?.some((x) => x.tipo === 'perdida_ahorro') && v('0439') !== 0) throw new Error('Pérdidas del ahorro: llegan como casilla (0439) y en `arrastres`; usa una sola')
  if (datos.arrastres?.some((x) => x.tipo === 'perdida_general') && suma('0431', '0434') !== 0) throw new Error('Pérdidas de la base general: llegan como casillas (0431 y 0434) y en `arrastres`; usa una sola')
  if (datos.arrastres?.some((x) => x.tipo === 'base_general_negativa') && suma('1380', '1382', '1385', '1388') !== 0) throw new Error('Bases liquidables negativas: llegan como casillas (1380–1388) y en `arrastres`; usa una sola')

  // ── Actividades económicas en estimación directa (arts. 28–32) ──
  // La primera actividad va en las casillas de la declaración; las demás, en
  // `datos.actividades`, cada una con sus casillas (las mismas, 0171–0236).
  // (0231) suma las de todas; las reducciones del art. 32.2.3.º van sobre el total.
  const extra = datos.actividades ?? []
  const bloques: { cc: Casillas; inicio: boolean; titular: number; principal: boolean; modalidad: 'normal' | 'simplificada' }[] = []
  const tieneActividad = (cc: Casillas) => {
    let x = 0
    for (let i = 171; i <= 217; i++) x += Math.abs(cc[String(i).padStart(4, '0')] ?? 0)
    // REN1 (19/12) · La amortización del inmovilizado inmaterial va en (0227), fuera del tramo 0171–0217.
    x += Math.abs(cc['0227'] ?? 0)
    return x !== 0
  }
  const modDe = (m?: 'normal' | 'simplificada'): 'normal' | 'simplificada' => (m ?? datos.modalidad) === 'normal' ? 'normal' : 'simplificada'
  if (tieneActividad(c)) bloques.push({ cc: c, inicio: !!datos.inicioActividad, titular: datos.titularActividad ?? 0, principal: true, modalidad: modDe() })
  extra.forEach((a) => bloques.push({ cc: { ...a.casillas }, inicio: !!a.inicio, titular: a.titular ?? 0, principal: false, modalidad: modDe(a.modalidad) }))
  // Art. 28.1 RIRPF: la modalidad es por contribuyente; todas sus actividades en la misma.
  for (const b of bloques) {
    if (bloques.some((x) => x.titular === b.titular && x.modalidad !== b.modalidad)) {
      throw new Error('Art. 28.1 RIRPF: todas las actividades de un mismo contribuyente deben estar en la misma modalidad (normal o simplificada)')
    }
  }
  const hayActividad = bloques.length > 0
  const actividades: Casillas[] = []
  if (hayActividad) {
    const dj = { ...p.dificilJustificacion, porcentaje: datos.actividadEnCeuta ? p.dificilJustificacion.porcentajeCeuta ?? p.dificilJustificacion.porcentaje : p.dificilJustificacion.porcentaje }
    // Primera pasada: ingresos, gastos y (0221) de cada actividad.
    for (const [n, b] of bloques.entries()) {
      const g = (k: string) => b.cc[k] ?? 0
      const put = (k: string, x: number, como: string) => {
        b.cc[k] = x
        traza.push({ casilla: k, importe: x, como: bloques.length > 1 ? `Actividad ${n + 1}: ${como}` : como })
      }
      const r = (d: number, h: number) => { let t = 0; for (let i = d; i <= h; i++) t += g(String(i).padStart(4, '0')); return t }
      put('0180', r(171, 179), 'Ingresos: suma de (0171) a (0179)')
      // REN1 (19/12) · (0218) suma también (0227), la amortización del inmovilizado inmaterial (está fuera del tramo en el modelo).
      put('0218', r(181, 217) - 2 * g('0197') + g('0227'), 'Gastos: suma de (0181) a (0217) y (0227), con la regularización del RETA a devolver (0197) restando')
      if (b.modalidad === 'normal') {
        put('0220', g('0218') + g('0219'), '(0218) + (0219)')
        put('0224', g('0180') - g('0220'), '(0180) − (0220)')
      } else {
        put('0221', g('0180') - g('0218'), '(0180) − (0218)')
      }
    }
    // Difícil justificación (art. 30.2.4.ª RIRPF; DJ1: porcentaje y tope del ejercicio): % de cada (0221) positiva,
    // con el tope por contribuyente repartido entre sus actividades en proporción.
    {
      const titulares = [...new Set(bloques.filter((b) => b.modalidad !== 'normal').map((b) => b.titular))]
      for (const t of titulares) {
        const suyos = bloques.filter((b) => b.titular === t && b.modalidad !== 'normal')
        const brutos = suyos.map((b) => ((b.cc['0221'] ?? 0) > 0 ? redondear(((b.cc['0221'] ?? 0) * dj.porcentaje) / 100) : 0))
        const totalBruto = brutos.reduce((a, x) => a + x, 0)
        let resto = Math.min(totalBruto, dj.tope)
        suyos.forEach((b, k) => {
          const parte = totalBruto <= dj.tope ? brutos[k]
            : k === suyos.length - 1 ? resto : redondear((dj.tope * brutos[k]) / totalBruto)
          resto -= parte
          b.cc['0222'] = parte
        })
      }
    }
    for (const [n, b] of bloques.entries()) {
      const g = (k: string) => b.cc[k] ?? 0
      const put = (k: string, x: number, como: string) => {
        b.cc[k] = x
        traza.push({ casilla: k, importe: x, como: bloques.length > 1 ? `Actividad ${n + 1}: ${como}` : como })
      }
      if (b.modalidad !== 'normal') {
        put('0222', g('0222'), `Difícil justificación: ${dj.porcentaje} % de (0221), máximo ${dj.tope / 100} € por contribuyente${bloques.filter((x) => x.titular === b.titular).length > 1 ? ', repartido entre sus actividades' : ''} (art. 30.2.4.ª)`)
        put('0223', g('0218') + g('0222'), '(0218) + (0222)')
        put('0224', g('0180') - g('0223'), '(0180) − (0223)')
      }
      put('0226', g('0224') - g('0225') - g('0236'), '(0224) − (0225) − (0236)')
      const ini = b.inicio && g('0226') > 0 ? redondear((g('0226') * p.inicioActividad) / 100) : 0
      put('0234', ini, `Inicio de actividad: ${p.inicioActividad} % (art. 32.3)`)
      if (!b.principal) actividades.push(b.cc)
    }
    const sumaAct = (k: string) => bloques.reduce((a, b) => a + (b.cc[k] ?? 0), 0)
    pon('0231', sumaAct('0226'), bloques.length > 1 ? 'Suma de los rendimientos netos de todas las actividades' : 'Suma de rendimientos netos reducidos')
    if (bloques.length > 1 || !bloques[0].principal) pon('0234', sumaAct('0234'), 'Inicio de actividad: suma de todas las actividades')
  }
  // ── Actividades en estimación objetiva: módulos (Anexo II de la Orden) y agrarias (Anexo I) ──
  const enModulos: Casillas[] = (datos.modulos ?? []).map((a, k) => {
    const x = rendimientoModulos({
      asalariadosAnterior: null, amortizacion: 0, transporte: null, pequena: null, temporadaDias: null, inicio: null, gastosExtraordinarios: 0, otrasPercepciones: 0,
      ...a, ejercicio: p.ejercicio,
    }, null, undefined, tablaRenta(p.ejercicio, a.epigrafe))
    if (!x.ok) throw new Error(`Módulos, epígrafe ${a.epigrafe}: ${x.falta}`)
    const cc: Casillas = {
      '1465': x.previo, '1466': x.empleo.importe, '1467': x.amortizacion, '1468': x.minorado, '1474': x.modulos, '1475': x.reduccion.importe,
      '0238': a.reintegroSubvenciones ?? 0, '1477': x.gastosExtraordinarios, '1478': x.otrasPercepciones,
    }
    cc['1479'] = x.neto - cc['0238']
    cc['1480'] = a.irregulares ?? 0
    cc['1481'] = cc['1479'] - cc['1480']
    const que = `Módulos ${k + 1} (${a.epigrafe})`
    for (const l of x.lineas) if (l.unidades) traza.push({ casilla: '1465', importe: l.cuantia, como: `${que}: ${l.texto}, ${l.unidades} × ${l.importe / 100} €` })
    for (const i of x.indices) traza.push({ casilla: '1474', importe: i.despues, como: `${que}: índice ${i.indice}, ${i.factor}` })
    traza.push({ casilla: '1479', importe: cc['1479'], como: `${que}: ${x.modulos / 100} € − ${x.reduccion.pct} % de reducción general ${x.reduccion.importe / 100} € (${x.reduccion.norma})` })
    return cc
  })
  if (enModulos.length) pon('1482', enModulos.reduce((a, x) => a + x['1481'], 0), 'Módulos: suma de los rendimientos netos reducidos de las actividades')
  if (datos.agrarias?.length && p.ejercicio !== 2026) throw new Error(`Faltan los índices de agricultura y ganadería en módulos de ${p.ejercicio}`)
  const enAgrarias: Casillas[] = (datos.agrarias ?? []).map((a, k) => {
    const x = calcularAgraria(a)
    for (const como of x.pasos) traza.push({ casilla: '1553', importe: x.casillas['1553'], como: `Agraria ${k + 1}: ${como}` })
    return x.casillas
  })
  if (enAgrarias.length) pon('1558', enAgrarias.reduce((a, x) => a + x['1555'], 0), 'Agrarias en módulos: suma de los rendimientos netos reducidos')
  const objetivas = suma('1482', '1558')
  const hayObjetiva = enModulos.length + enAgrarias.length > 0
  // Rendimiento neto de todas las actividades antes de reducciones, y (0224) total (para la previsión social).
  const netoActividades = (hayActividad ? v('0231') : 0) + objetivas
  const neto224 = bloques.reduce((a, b) => a + (b.cc['0224'] ?? 0), 0) + enModulos.reduce((a, x) => a + x['1479'], 0) + enAgrarias.reduce((a, x) => a + x['1553'], 0)

  // ── Rendimientos del trabajo (arts. 17–20) ──
  const hayTrabajo = suma('0003', '0004', '0008', '0009', '0010', '0024') !== 0
  if (hayTrabajo) {
    if (c['0004'] !== undefined) pon('0007', v('0004') + v('0005') - v('0006'), 'Especie: (0004) + (0005) − (0006)')
    if (datos.irregulares?.length) {
      // Art. 18.2: 30 % de los rendimientos con periodo de generación de más de
      // 2 años o notoriamente irregulares, sobre 300.000 € como mucho; si vienen
      // de la extinción de la relación laboral y pasan de 700.000 €, el tope
      // baja euro a euro hasta 0 en 1.000.000 €.
      const ir = p.irregulares
      const total = datos.irregulares.reduce((a, x) => a + x.importe, 0)
      const extincion = datos.irregulares.filter((x) => x.extincion).reduce((a, x) => a + x.importe, 0)
      const tope = extincion > ir.extincionDesde ? Math.max(0, ir.baseMaxima - (extincion - ir.extincionDesde)) : ir.baseMaxima
      const red = redondear((Math.min(total, tope) * ir.porcentaje) / 100)
      pon('0011', v('0011') + red, `Reducción por rendimientos irregulares: ${ir.porcentaje} % de ${Math.min(total, tope) / 100} € (art. 18.2)${v('0011') ? `, más ${v('0011') / 100} € de otras reducciones del certificado (dato)` : ''}`)
    }
    pon('0012', suma('0003', '0007', '0008', '0024', '0009', '0010') - v('0011') - v('0058'), 'Ingresos íntegros: (03)+(07)+(08)+(24)+(09)+(10)−(11)−(58)')
    pon('0017', v('0012') - suma('0013', '0014', '0015', '0016'), '(0012) − (0013) − (0014) − (0015) − (0016)')
    pon('0018', v('0017'), 'Suma de rendimientos netos previos')
    pon('0019', Math.max(0, Math.min(p.otrosGastosTrabajo, v('0018'))), `Otros gastos: ${p.otrosGastosTrabajo / 100} € sin pasar del rendimiento (art. 19.2.f)`)
    pon('0022', v('0018') - suma('0019', '0020', '0021'), '(0018) − (0019) − (0020) − (0021)')
  }

  // Rentas distintas del trabajo, antes de reducciones: las usan los límites
  // de la reducción del trabajo (art. 20) y la deducción del SMI.
  // ── Imputación de rentas inmobiliarias (art. 85) ──
  if (datos.inmueblesImputados?.length) {
    const diasAnio = 365
    pon('0155', datos.inmueblesImputados.reduce(
      (a, i) => a + redondear((i.valorCatastral * i.porcentaje * i.dias) / (100 * diasAnio)), 0),
      'Imputación de rentas inmobiliarias: valor catastral × 2 % o 1,1 % × días / 365 (art. 85)')
  }
  // ── Rendimientos del capital inmobiliario (arts. 22–23) ──
  // El neto antes de la reducción por vivienda (0149): es el que cuenta como «otras rentas».
  let netoAlquileres = 0
  if (datos.inmueblesAlquilados?.length) {
    let total = 0
    datos.inmueblesAlquilados.forEach((i, k) => {
      const amort = redondear(((i.baseAmortizacion ?? 0) * 3) / 100)
      // Intereses y reparación (art. 23.1.a).1.º): con lo pendiente de este inmueble, hasta los ingresos íntegros.
      // A CONFIRMAR (diseño §3.4): el orden «pendiente primero, luego lo del año». No cambia el total deducido, solo a qué año se asigna lo que caduca.
      const fr = i.financiacionReparacion ?? 0
      const clave = i.referencia ?? ''
      // Sin `referencia` no se puede decir de qué inmueble es un pendiente (en una conjunta se juntan los de los dos).
      if (!i.referencia && (libro.hayDe('gasto_inmueble') || fr > i.ingresos)) throw new Error('Gastos de inmuebles pendientes o por arrastrar: cada inmueble alquilado necesita su `referencia` (art. 23.1.a).1.º)')
      const pend = libro.aplicar('gasto_inmueble', i.ingresos, { clave })
      const frDeducible = Math.min(fr, Math.max(0, i.ingresos - pend))
      libro.nuevo('gasto_inmueble', fr - frDeducible, { clave })
      if (pend > 0 || fr > frDeducible) traza.push({ casilla: '0154', importe: pend, como: `Inmueble ${k + 1}: intereses y reparación pendientes aplicados ${pend / 100} €; del año ${frDeducible / 100} € de ${fr / 100} €${fr > frDeducible ? `, ${(fr - frDeducible) / 100} € a arrastrar 4 años (art. 23.1.a).1.º)` : ''}` })
      const gastos = i.gastos + frDeducible + pend
      const neto = i.ingresos - gastos - amort
      const red = neto > 0 ? redondear((neto * i.reduccion) / 100) : 0
      traza.push({ casilla: '0154', importe: neto - red, como: `Inmueble ${k + 1}: ${i.ingresos / 100} − gastos ${gastos / 100} − amortización 3 % ${amort / 100} = ${neto / 100}; reducción ${i.reduccion} % ${red / 100} (art. 23.2)` })
      total += neto - red
      netoAlquileres += neto
    })
    pon('0156', total, 'Suma de los rendimientos netos reducidos del capital inmobiliario')
  }
  // ── Ganancias y pérdidas por transmisiones, base del ahorro (arts. 33–35 y 49) ──
  // 9422 / 9423: otras ganancias y pérdidas por transmisión sin detalle en el motor (dato).
  if (datos.transmisiones?.length || v('9422') || v('9423')) {
    const grupos = { fondo: ['0324', '0325'], accion: ['0339', '0340'], otro: ['1814', '1813'], inmueble: ['1845', '1844'] } as const
    const sumas: Record<string, number> = {}
    ;(datos.transmisiones ?? []).forEach((t, k) => {
      const dif = t.transmision - t.adquisicion
      const [g, pe] = grupos[t.tipo]
      if (dif >= 0) sumas[g] = (sumas[g] ?? 0) + dif
      else if (!t.noComputable) sumas[pe] = (sumas[pe] ?? 0) - dif
      traza.push({ casilla: dif >= 0 ? g : pe, importe: Math.abs(dif), como: `Transmisión ${k + 1} (${t.tipo}): ${t.transmision / 100} − ${t.adquisicion / 100}${dif < 0 && t.noComputable ? ', pérdida no computable (art. 33.5)' : ''}` })
    })
    for (const [g, pe] of Object.values(grupos)) {
      if (sumas[g] !== undefined) pon(g, sumas[g], 'Suma de ganancias del grupo')
      if (sumas[pe] !== undefined) pon(pe, sumas[pe], 'Suma de pérdidas del grupo')
    }
    pon('0422', suma('0324', '0339', '1814', '1845', '9422'), 'Suma de ganancias por transmisiones')
    pon('0423', suma('0325', '0340', '1813', '1844', '9423'), 'Suma de pérdidas por transmisiones')
    pon('0424', Math.max(0, v('0422') - v('0423')), 'Saldo positivo de ganancias y pérdidas del ahorro (art. 49.1.b)')
    pon('0425', Math.max(0, v('0423') - v('0422')), 'Saldo negativo de ganancias y pérdidas del ahorro (art. 49.1.b)')
  }
  if (datos.otrasGanancias) {
    const { juego, demas = 0, perdidas = 0 } = datos.otrasGanancias
    if (juego) pon('0290', Math.max(0, juego.ganado - juego.perdido), 'Juego: lo ganado menos lo perdido, sin bajar de cero (art. 33.5.d)')
    if (demas) pon('0306', demas, 'Otras ganancias que no vienen de una venta')
    pon('0418', suma('0290', '0306'), 'Ganancias de la base general')
    if (perdidas) pon('0419', perdidas, 'Pérdidas de la base general')
    pon('0420', Math.max(0, v('0418') - v('0419')), 'Saldo positivo de ganancias y pérdidas de la base general')
    if (v('0419') > v('0418')) pon('0421', v('0419') - v('0418'), 'Saldo negativo de ganancias y pérdidas de la base general')
  }
  // ── Capital mobiliario (arts. 21–26): antes de mirar las demás rentas, que lo cuentan ──
  if (rango(27, 35) !== 0) {
    pon('0036', rango(27, 35), 'Suma de (0027) a (0035)')
    pon('0038', v('0036') - v('0037'), '(0036) − (0037)')
    pon('0040', v('0038') - v('0039'), '(0038) − (0039)')
    pon('0041', v('0040'), 'Suma de rendimientos a la base del ahorro')
  }

  const otrasRentas = [netoActividades, v('0038'), datos.inmueblesAlquilados?.length ? netoAlquileres : v('0149') || v('0156'), v('0155'), v('0420'), v('0424'), v('1605')]
    .filter((x) => x > 0)
    .reduce((a, x) => a + x, 0)

  if (hayTrabajo) {
    const r = p.reduccionTrabajo
    const base = v('0018')
    let red = 0
    if (otrasRentas <= r.otrasRentasMax) {
      if (base <= r.umbral1) red = r.maxima
      else if (base <= r.umbral2) red = r.maxima - deLoQuePasa(r.pendiente1, base, r.umbral1)
      else if (base <= r.umbral3) red = r.base2 - deLoQuePasa(r.pendiente2, base, r.umbral2)
    }
    red = Math.max(0, Math.min(red, v('0022')))
    pon('0023', red, 'Reducción por rendimientos del trabajo (art. 20)')
    pon('0025', v('0022') - v('0023'), '(0022) − (0023)')
  }

  // Reducción del art. 32.2.3.º, que mira todas las rentas no exentas.
  if (hayActividad || hayObjetiva) {
    const ra = p.reduccionActividad
    const rentas = netoActividades + Math.max(0, v('0022')) + otrasRentas - Math.max(0, netoActividades)
    let red = 0
    if (netoActividades > 0 && rentas < ra.tope) red = rentas <= ra.umbral ? ra.maxima : ra.maxima - deLoQuePasa(ra.pendiente, rentas, ra.umbral)
    // Con la del trabajo (art. 20) no puede pasar de 3.700 € entre las dos.
    red = Math.max(0, Math.min(red, netoActividades - v('0234'), ra.conLaDelTrabajo - v('0023')))
    // Es una sola: se reparte en proporción a lo que gana en directa, en módulos y en las agrarias, como hace Renta WEB; lo negativo no lleva.
    const netos = [hayActividad ? v('0231') - v('0234') : 0, v('1482'), v('1558')].map((x) => Math.max(0, x)), positivo = netos.reduce((a, x) => a + x, 0)
    const ultima = netos.reduce((a, x, k) => (x > 0 ? k : a), 0)
    let resto = red
    const partes = netos.map((x, k) => { const y = !positivo ? 0 : k === ultima ? resto : redondear((red * x) / positivo); resto -= y; return y })
    if (hayActividad) {
      pon('0233', partes[0], 'Reducción por rentas bajas de actividades (art. 32.2.3.º)')
      pon('0235', v('0231') - v('0233') - v('0234'), '(0231) − (0233) − (0234)')
    }
    if (enModulos.length) {
      pon('1483', partes[1], 'Reducción por rentas bajas de actividades, en módulos (art. 32.2.3.º)')
      pon('1484', v('1482') - v('1483'), '(1482) − (1483)')
    }
    if (enAgrarias.length) {
      pon('1559', partes[2], 'Reducción por rentas bajas de actividades, en las agrarias (art. 32.2.3.º)')
      pon('1560', v('1558') - v('1559'), '(1558) − (1559)')
    }
  }

  // ── Integración y compensación (arts. 45–49) ──
  pon('0432', suma('0025', '0156', '0155', '0235', '1484', '1560', '1605'), 'Trabajo + inmuebles + imputaciones + actividades + atribuciones')
  // Compensación en la base general (art. 48.b): lo pendiente de años anteriores, primero contra las ganancias del año; y contra los
  // rendimientos, primero lo negativo del año y luego lo que quede pendiente, sin pasar entre los dos del 25 % de (0432).
  {
    const previas = libro.aplicar('perdida_general', Math.max(0, v('0420')))
    if (previas > 0) pon('0431', previas, 'Pérdidas de la base general de años anteriores contra las ganancias del año (art. 48)')
    const tope = redondear((Math.max(0, v('0432')) * p.compensacionGeneral) / 100)
    if (v('0421') > 0) {
      pon('0433', Math.min(v('0421'), tope), `Pérdidas del año de la base general, hasta el ${p.compensacionGeneral} % de (0432) (art. 48)`)
      libro.nuevo('perdida_general', v('0421') - v('0433'))
    }
    const resto = libro.aplicar('perdida_general', Math.max(0, tope - v('0433')))
    if (resto > 0) pon('0434', resto, `Pérdidas de la base general de años anteriores contra los rendimientos, dentro del mismo ${p.compensacionGeneral} % (art. 48)`)
  }
  pon('0435', v('0420') - v('0431') + v('0432') - v('0433') - v('0434'), '(0420) − (0431) + (0432) − (0433) − (0434)')

  const rcm = v('0041')
  if (rcm > 0) pon('0429', rcm, 'Saldo neto positivo del capital mobiliario')
  // Compensación en la base del ahorro (art. 49), ejercicio 2025. Fuente: Manual práctico Renta 2025, Parte 1, cap. 12, «Caso práctico»
  // (sede.agenciatributaria.gob.es/Sede/ayuda/manuales-videos-folletos/manuales-practicos/irpf-2025/c12-integracion-compensacion-rentas/caso-practico.html)
  // y manual de presentación 8.1.4. Otros ejercicios pueden variar. Orden y límites:
  //  · primero lo negativo del propio ejercicio contra el positivo del otro componente, hasta el 25 % de ese saldo positivo BRUTO (antes de compensaciones);
  //  · luego lo pendiente de cada componente contra el suyo, sin límite;
  //  · por último lo pendiente contra el otro componente con el saldo que reste, y el 25 % es CONJUNTO con lo del propio ejercicio.
  const gBruto = Math.max(0, v('0424'))
  const rBruto = Math.max(0, rcm)
  const limG = redondear((gBruto * p.compensacionAhorro) / 100)
  const limR = redondear((rBruto * p.compensacionAhorro) / 100)
  // (0439) se interpreta como lo YA APLICADO de años anteriores (estilo Renta WEB) y se resta aquí, antes que el negativo del año; el manual pide
  // lo contrario si alguien mete ahí todo lo pendiente. Pendiente de Julio; no cambia el cálculo.
  let gRem = Math.max(0, gBruto - v('0439'))
  let rRem = rBruto
  let compensa = 0 // pérdida del año contra el capital mobiliario (0446)
  if (rBruto > 0 && v('0425') > 0) {
    compensa = Math.min(v('0425'), limR, rRem)
    pon('0446', compensa, `Pérdidas del ahorro contra rendimientos, hasta el ${p.compensacionAhorro} % del saldo positivo de capital mobiliario (art. 49)`)
    rRem -= compensa
  }
  let compensaRcm = 0 // capital mobiliario negativo del año contra las ganancias
  if (rcm < 0 && gBruto > 0) {
    compensaRcm = Math.min(-rcm, limG, gRem)
    traza.push({ casilla: '0460', importe: compensaRcm, como: `Capital mobiliario negativo del año contra las ganancias, hasta el ${p.compensacionAhorro} % del saldo positivo (art. 49.1.a)` })
    gRem -= compensaRcm
  }
  const perdidasPrevias = libro.aplicar('perdida_ahorro', gRem)
  if (perdidasPrevias > 0) traza.push({ casilla: '0460', importe: perdidasPrevias, como: 'Pérdidas del ahorro de años anteriores contra las ganancias del año, sin límite (art. 49.1.b)' })
  gRem -= perdidasPrevias
  const rcmPrevio = libro.aplicar('rcm_negativo', rRem)
  if (rcmPrevio > 0) traza.push({ casilla: '0460', importe: rcmPrevio, como: 'Capital mobiliario negativo de años anteriores contra el capital mobiliario del año, sin límite (art. 49.1.a)' })
  rRem -= rcmPrevio
  const rcmCruzado = libro.aplicar('rcm_negativo', Math.max(0, Math.min(limG - compensaRcm, gRem)))
  if (rcmCruzado > 0) traza.push({ casilla: '0460', importe: rcmCruzado, como: `Capital mobiliario negativo de años anteriores contra las ganancias, dentro del límite conjunto del ${p.compensacionAhorro} % (art. 49.1.a)` })
  gRem -= rcmCruzado
  const perdidasCruzadas = libro.aplicar('perdida_ahorro', Math.max(0, Math.min(limR - compensa, rRem)))
  if (perdidasCruzadas > 0) traza.push({ casilla: '0460', importe: perdidasCruzadas, como: `Pérdidas del ahorro de años anteriores contra el capital mobiliario, dentro del límite conjunto del ${p.compensacionAhorro} % (art. 49.1.b)` })
  rRem -= perdidasCruzadas
  // Lo que queda negativo del año se arrastra 4 años.
  libro.nuevo('perdida_ahorro', v('0425') - compensa)
  if (rcm < 0) libro.nuevo('rcm_negativo', -rcm - compensaRcm)
  pon('0460', rRem + gRem, 'Base imponible del ahorro')

  // ── Reducciones de la base (arts. 50–55, 84) ──
  if (datos.conjunta) {
    const red = p.conjunta[datos.conjunta]
    pon('0461', red, 'Reducción por tributación conjunta (art. 84.2)')
    pon('0491', Math.min(red, Math.max(0, v('0435'))), 'Reducción por tributación conjunta que cabe en la base general')
  }
  // ── Reducción por aportaciones a sistemas de previsión social (arts. 51–52) ──
  if (datos.previsionSocial) {
    const ps = p.previsionSocial
    const co = ps.coeficientes
    const lista = Array.isArray(datos.previsionSocial) ? datos.previsionSocial : [datos.previsionSocial]
    let propias = 0, empresa = 0, total = 0, reducible = 0, sumPrevio = 0, sumAnio = 0
    lista.forEach((a, k) => {
      const ce = a.empresa ?? 0
      const maxTrabajador = (a.sueldoBruto ?? 0) >= co.rntUmbral
        ? Math.min(ce * co.altos.factor, co.altos.maximo)
        : (() => {
            const t = co.tramos.find((x) => x.hastaCe === null || ce <= x.hastaCe)!
            return Math.min(redondear(t.base + (ce - t.desdeCe) * t.factor), t.maximo)
          })()
      const trabajador = Math.min(a.trabajadorEmpleo ?? 0, maxTrabajador)
      const autonomo = Math.min(a.autonomo ?? 0, ps.autonomos)
      const incremento = Math.min(ps.incremento, ce + trabajador + autonomo)
      const rendimientos = a.rendimientos ?? Math.max(0, v('0022')) + Math.max(0, neto224)
      const limite = Math.min(redondear((rendimientos * ps.porcentajeRendimientos) / 100), ps.general + incremento)
      const suyo = a.propias + ce + trabajador + autonomo
      // Excesos de años anteriores (solo los pedidos), antes que lo del año y dentro del límite del partícipe (art. 51).
      const titular = datos.conjunta ? (a.titular ?? k) : undefined
      const previo = libro.aplicar('exceso_prevision', limite, { titular })
      const delAnio = Math.min(suyo, Math.max(0, limite - previo))
      const sobra = suyo - delAnio
      sumPrevio += previo
      sumAnio += delAnio
      if (previo > 0) traza.push({ casilla: '0468', importe: previo, como: `${lista.length > 1 ? `Partícipe ${k + 1}: ` : ''}excesos de años anteriores aplicados antes que lo del año (art. 51)` })
      if (sobra > 0) traza.push({ casilla: '0468', importe: sobra, como: `${lista.length > 1 ? `Partícipe ${k + 1}: ` : ''}no cabe en el límite: queda sin reducir. Arrastrarlo 5 años está pendiente de confirmar (diseño §3.5), no se anota` })
      propias += a.propias + trabajador + autonomo
      empresa += ce
      total += suyo
      reducible += previo + delAnio
      traza.push({ casilla: '0468', importe: previo + delAnio, como: `${lista.length > 1 ? `Partícipe ${k + 1}: ` : ''}el menor de lo aportado (${suyo / 100} €), ${ps.porcentajeRendimientos} % de los rendimientos del trabajo y actividades (${rendimientos / 100} €) o ${ps.general / 100} € + incremento ${incremento / 100} € (art. 52)` })
    })
    pon('0465', propias, 'Aportaciones propias con derecho a reducción')
    if (empresa > 0) pon('0466', empresa, 'Contribuciones de la empresa')
    pon('0467', total, 'Total de aportaciones y contribuciones del año')
    pon('0468', reducible, 'Con derecho a reducción: suma de lo que cabe en el límite de cada partícipe (art. 52)')
    // No puede dejar la base general en negativo.
    pon('0492', Math.min(v('0468'), Math.max(0, v('0435') - v('0491'))), 'Reducción aplicada en la base general (art. 51)')
    // Lo que la base no admite: primero se queda sin reducir lo del año (arrastrarlo está pendiente de confirmar, §3.5); si aún falta,
    // los excesos de años anteriores que se habían aplicado vuelven a pendientes (no se pierden en silencio).
    const falta = v('0468') - v('0492')
    if (falta > 0) {
      traza.push({ casilla: '0492', importe: falta, como: 'No cabe en la base general: queda sin reducir. Arrastrarlo 5 años está pendiente de confirmar (diseño §3.5), no se anota' })
      const devuelto = libro.restituir('exceso_prevision', Math.min(sumPrevio, Math.max(0, falta - sumAnio)))
      if (devuelto > 0) traza.push({ casilla: '0492', importe: devuelto, como: 'Excesos de años anteriores que la base no admite: vuelven a pendientes' })
    }
  }
  const big = v('0435')
  let sinAplicar = 0
  if (big > 0) {
    const reducciones = v('0461') + suma('0492', '0493', '0494', '0495', '0496', '0497')
    pon('0500', Math.max(0, big - reducciones), 'Base liquidable general: (0435) menos reducciones')
    sinAplicar = Math.max(0, reducciones - big)
  } else {
    pon('0500', big, 'Base liquidable general negativa: no admite reducciones')
  }
  // Bases liquidables negativas de años anteriores (art. 50.3): primero las de la lista, por antigüedad; luego las que entran como casilla.
  const delLibro = libro.aplicar('base_general_negativa', Math.max(0, v('0500')))
  const pendientes = suma('1380', '1382', '1385', '1388')
  pon('0501', delLibro + Math.max(0, Math.min(pendientes, v('0500') - delLibro)), 'Bases liquidables negativas de años anteriores que se compensan, la más antigua primero')
  pon('0505', v('0500') - v('0501'), '(0500) − (0501)')
  if (v('0500') < 0) {
    pon('1391', -v('0500'), 'Base liquidable general negativa a compensar en 4 años')
    libro.nuevo('base_general_negativa', -v('0500'))
  }
  pon('0510', Math.max(0, v('0460') - v('0506') - Math.min(sinAplicar, v('0460'))), 'Base liquidable del ahorro')

  // ── Mínimo personal y familiar (arts. 56–61) ──
  const edades = [datos.edad, ...(datos.conjunta === 'matrimonio' && datos.edadConyuge !== undefined ? [datos.edadConyuge] : [])]
  const incr = (m65: number, m75: number) =>
    edades.reduce((a, e) => a + (e >= 65 ? m65 : 0) + (e >= 75 ? m75 : 0), 0)
  pon('0511', p.minimoContribuyente + incr(p.incrementoMayor65, p.incrementoMayor75), 'Mínimo del contribuyente, estatal (arts. 57 y 84)')
  const minDesc = (m: { importes: number[]; menor3: number }) =>
    [...(datos.descendientes ?? [])]
      .sort((a, b) => b.edad - a.edad)
      .reduce((a, d, i) => {
        const parte = d.parte ?? 1
        const base = m.importes[Math.min(i, m.importes.length - 1)]
        // Cada importe se prorratea y se redondea por separado, como Renta WEB.
        return a + redondear(base * parte) + (d.edad < 3 ? redondear(m.menor3 * parte) : 0)
      }, 0)
  const minAsc = (m: { importe: number; mayor75: number }) =>
    (datos.ascendientes ?? []).reduce((a, d) => {
      const parte = d.parte ?? 1
      return a + redondear(m.importe * parte) + (d.edad >= 75 ? redondear(m.mayor75 * parte) : 0)
    }, 0)
  if (datos.descendientes?.length) pon('0513', minDesc(p.descendientes), 'Mínimo por descendientes, estatal (art. 58)')
  if (datos.ascendientes?.length) pon('0515', minAsc(p.ascendientes), 'Mínimo por ascendientes, estatal (art. 59)')
  const conDisc = (datos.discapacidad?.grado ?? 0) >= 33 || (datos.conjunta === 'matrimonio' && (datos.discapacidadConyuge?.grado ?? 0) >= 33)
    || [...(datos.descendientes ?? []), ...(datos.ascendientes ?? [])].some((d) => (d.grado ?? 0) >= 33)
  type Disc = { desde33: number; desde65: number; ayuda: number }
  const minDisc = (suyo: Disc, hijos: Disc = suyo) => {
    const de = (d: ConDiscapacidad | undefined, parte = 1, m = suyo) => {
      const g = d?.grado ?? 0
      if (g < 33) return 0
      // Como en los demás mínimos, cada importe se prorratea y se redondea aparte.
      return redondear((g >= 65 ? m.desde65 : m.desde33) * parte) + (g >= 65 || d?.ayuda ? redondear(m.ayuda * parte) : 0)
    }
    return de(datos.discapacidad) + (datos.conjunta === 'matrimonio' ? de(datos.discapacidadConyuge) : 0)
      + (datos.descendientes ?? []).reduce((a, d) => a + de(d, d.parte ?? 1, hijos), 0) + (datos.ascendientes ?? []).reduce((a, d) => a + de(d, d.parte ?? 1), 0)
  }
  if (conDisc) pon('0517', minDisc(p.discapacidad), 'Mínimo por discapacidad, estatal (art. 60)')
  pon('0519', suma('0511', '0513', '0515', '0517'), 'Mínimo personal y familiar, estatal')
  const bLG = Math.max(0, v('0505'))
  pon('0521', Math.min(v('0519'), bLG), 'Parte del mínimo que va a la base general')
  pon('0522', Math.min(v('0519') - v('0521'), v('0510')), 'Resto del mínimo, a la base del ahorro')

  // ── Gravamen estatal (arts. 63 y 66) ──
  pon('0528', aplicarEscala(bLG, p.escalaGeneralEstatal), 'Escala estatal sobre (0505)')
  pon('0530', aplicarEscala(v('0521'), p.escalaGeneralEstatal), 'Escala estatal sobre (0521)')
  pon('0532', Math.max(0, v('0528') - v('0530')), '(0528) − (0530)')
  pon('0534', tipoMedio(v('0532'), bLG), 'Tipo medio estatal (centésimas)')
  pon('0536', aplicarEscala(v('0510'), p.escalaAhorroEstatal), 'Escala del ahorro estatal sobre (0510)')
  pon('0538', aplicarEscala(v('0522'), p.escalaAhorroEstatal), 'Escala del ahorro estatal sobre (0522)')
  pon('0540', Math.max(0, v('0536') - v('0538')), '(0536) − (0538)')
  pon('0542', tipoMedio(v('0540'), v('0510')), 'Tipo medio del ahorro estatal (centésimas)')
  pon('0545', suma('0532', '0540'), 'Cuota íntegra estatal')

  // ── Gravamen autonómico (arts. 74–76 y ley de la comunidad) ──
  if (auto) {
    pon('0512', (datos.edad >= 65 ? auto.minimoMayor65 ?? auto.minimoContribuyente : auto.minimoContribuyente) + incr(auto.incrementoMayor65, auto.incrementoMayor75), `Mínimo del contribuyente, autonómico (${auto.cita})`)
    if (datos.descendientes?.length) pon('0514', minDesc(auto.descendientes), `Mínimo por descendientes, autonómico (${auto.cita})`)
    if (datos.ascendientes?.length) pon('0516', minAsc(auto.ascendientes), `Mínimo por ascendientes, autonómico (${auto.cita})`)
    if (conDisc) pon('0518', minDisc(auto.discapacidad, auto.discapacidadDescendientes), `Mínimo por discapacidad, autonómico (${auto.cita})`)
    pon('0520', suma('0512', '0514', '0516', '0518'), 'Mínimo personal y familiar, autonómico')
    pon('0523', Math.min(v('0520'), bLG), 'Parte del mínimo autonómico a la base general')
    pon('0524', Math.min(v('0520') - v('0523'), v('0510')), 'Resto del mínimo autonómico, al ahorro')
    pon('0529', aplicarEscala(bLG, auto.escalaGeneral), 'Escala autonómica sobre (0505)')
    pon('0531', aplicarEscala(v('0523'), auto.escalaGeneral), 'Escala autonómica sobre (0523)')
    pon('0533', Math.max(0, v('0529') - v('0531')), '(0529) − (0531)')
    pon('0535', tipoMedio(v('0533'), bLG), 'Tipo medio autonómico (centésimas)')
    pon('0537', aplicarEscala(v('0510'), auto.escalaAhorro), 'Escala del ahorro autonómica sobre (0510)')
    pon('0539', aplicarEscala(v('0524'), auto.escalaAhorro), 'Escala del ahorro autonómica sobre (0524)')
    pon('0541', Math.max(0, v('0537') - v('0539')), '(0537) − (0539)')
    pon('0543', tipoMedio(v('0541'), v('0510')), 'Tipo medio del ahorro autonómico (centésimas)')
    pon('0546', suma('0533', '0541'), 'Cuota íntegra autonómica')

    if (auto.alquiler && v('1129') > 0) {
      const a = auto.alquiler
      const base = Math.max(0, v('0435')) + v('0460'), l = LIMITES_MADRID.acogidosYAlquiler[datos.conjunta ? 'conjunta' : 'individual'], u = datos.deduccionesMadrid?.unidad
      // Arts. 8 y 18.1: la edad en una conjunta la mira quien la prepara, porque puede ser la del otro.
      const no = !datos.conjunta && datos.edad >= 40 ? 'es para menores de 40 años' : base > l ? `su base imponible pasa de ${l / 100} €`
        : u && base + u.otrasBases > LIMITES_MADRID.unidad ? `las bases de la unidad familiar pasan de ${LIMITES_MADRID.unidad / 100} €` : v('1129') * 5 <= base ? 'lo pagado no pasa del 20 % de su base imponible' : null
      pon('1130', no ? 0 : Math.min(redondear((v('1129') * a.porcentaje) / 100), a.tope), no ? `Alquiler de vivienda: no le corresponde, ${no}` : `Alquiler de vivienda: ${a.porcentaje} %, máximo ${a.tope / 100} €`)
    }
    if (auto.cuidadoAscendientes && datos.ascendientes?.length) {
      const imp = auto.cuidadoAscendientes
      pon('1115', datos.ascendientes.reduce((a, d) => a + redondear(imp * (d.parte ?? 1)), 0), `Cuidado de ascendientes: ${imp / 100} € por cada uno, a partes iguales si son varios (${auto.cita})`)
    }
  }

  // ── Deducciones y cuota líquida (arts. 67–70, 77–78) ──
  // Donativos (art. 68.3): la deducción (0723) va por mitades a cada cuota.
  if (v('0723') > 0) {
    const mitad = redondear(v('0723') / 2)
    pon('0552', mitad, 'Donativos: mitad de (0723) a la cuota estatal')
    pon('0553', mitad, 'Donativos: mitad de (0723) a la cuota autonómica')
  }
  if (datos.viviendaHabitual?.length) {
    const vh = p.viviendaHabitual
    const bases = datos.viviendaHabitual.map((t) => Math.min(vh.baseMaxima, Math.max(0, t.pagado)))
    pon('0698', bases.reduce((a, b) => a + redondear((b * vh.estatal) / 100), 0), `Vivienda habitual, tramo estatal: ${vh.estatal} % de lo pagado, base máxima ${vh.baseMaxima / 100} € por titular (DT 18.ª)`)
    if (auto) pon('0699', bases.reduce((a, b) => a + redondear((b * auto.viviendaHabitual) / 100), 0), `Vivienda habitual, tramo autonómico: ${auto.viviendaHabitual} % (${auto.cita})`)
  }
  if (v('0698') > 0) pon('0547', v('0698'), 'Vivienda habitual, parte estatal')
  if (v('0699') > 0) pon('0548', v('0699'), 'Vivienda habitual, parte autonómica')
  if (datos.deduccionesEstatales) {
    const d = datos.deduccionesEstatales
    /** Un porcentaje de lo pagado, hasta la base máxima. */
    const de = (k: string, pagado: number | undefined, t: { porcentaje: number; baseMaxima: number }, que: string) => {
      if (pagado) pon(k, redondear((Math.min(pagado, t.baseMaxima) * t.porcentaje) / 100), `${que}: ${t.porcentaje} % de lo pagado, base máxima ${t.baseMaxima / 100} €`)
    }
    de('0549', d.nuevasEmpresas, p.nuevasEmpresas, 'Empresas de nueva o reciente creación (art. 68.1)')
    de('1662', d.eficienciaDemanda, p.eficiencia.demanda, 'Obras que bajan la demanda de calefacción y refrigeración (DA 50.ª)')
    de('1670', d.eficienciaConsumo, p.eficiencia.consumo, 'Obras que bajan el consumo de energía (DA 50.ª)')
    const edificio = (d.eficienciaEdificioPendiente ?? 0) + (d.eficienciaEdificio ?? 0)
    de('1679', edificio, p.eficiencia.edificio, 'Rehabilitación energética del edificio (DA 50.ª)')
    if (edificio > p.eficiencia.edificio.baseMaxima) traza.push({ casilla: '1680', importe: edificio - p.eficiencia.edificio.baseMaxima, como: 'Rehabilitación del edificio que no cabe en la base de este año: se puede deducir en los 4 siguientes, sin pasar de 15.000 € entre todos' })
    if (suma('1662', '1670', '1679')) pon('0567', suma('1662', '1670', '1679'), 'Obras de eficiencia energética: (1662) + (1670) + (1679)')
    de('0607', d.vehiculoElectrico, p.electrico.vehiculo, 'Vehículo eléctrico (DA 58.ª)')
    de('0608', d.puntoRecarga, p.electrico.recarga, 'Punto de recarga (DA 58.ª)')
    const alq = p.alquilerVivienda
    if (d.alquilerVivienda) {
      if (!alq) throw new Error(`La deducción estatal por alquiler no existe en ${p.ejercicio}: empieza en 2026 (la de contratos anteriores a 2015 va en las casillas 0562 y 0563)`)
      const base = Math.max(0, v('0435')) + v('0460')
      const maxima = base >= alq.hasta ? 0 : alq.baseMaxima - (base > alq.desde ? redondear(alq.pendiente * (base - alq.desde)) : 0)
      pon(ALQUILER_2026, redondear((Math.min(d.alquilerVivienda, maxima) * alq.porcentaje) / 100), `Alquiler de la vivienda habitual (art. 68.6): ${alq.porcentaje} % de lo pagado, base máxima ${maxima / 100} € con una base imponible de ${base / 100} €`)
    }
    const auc = p.autoconsumo
    if (d.autoconsumoPropio || d.autoconsumoEdificio) {
      if (!auc) throw new Error(`La deducción por autoconsumo no existe en ${p.ejercicio}: es solo de 2026`)
      const comun = Math.min(d.autoconsumoEdificio ?? 0, auc.baseMaxima), propio = Math.min(d.autoconsumoPropio ?? 0, auc.baseMaxima - comun)
      pon(AUTOCONSUMO_2026, redondear((comun * auc.edificio) / 100) + redondear((propio * auc.propio) / 100), `Autoconsumo renovable (DA 62.ª): ${auc.edificio} % en el edificio y ${auc.propio} % en un inmueble propio, base máxima ${auc.baseMaxima / 100} € entre las dos`)
    }
  }
  if (datos.ceutaMelilla) {
    // Cada base con sus cuotas (manual de Renta 2025, capítulo 16, ejemplo de Ceuta): 60 % × cuotas ÷ base × rentas de allí, truncado al céntimo como en el ejemplo.
    const z = datos.ceutaMelilla
    const dentro = [Math.max(0, z.general ?? 0), Math.max(0, z.ahorro ?? 0)]
    let fuera = dentro[0] + dentro[1]
    const con = (de: number, x: number | undefined) => { const y = Math.min(fuera, Math.max(0, x ?? 0)); fuera -= y; return de + y }
    const parte = (cuotas: number, base: number, rentas: number) => (base > 0 ? Math.floor((cuotas * Math.min(base, rentas) * p.ceutaMelilla) / (base * 100) + 1e-6) : 0)
    const total = parte(suma('0532', '0533'), bLG, con(dentro[0], z.fueraGeneral)) + parte(suma('0540', '0541'), v('0510'), con(dentro[1], z.fueraAhorro))
    const [e, a] = z.zona === 'la_palma' ? ['0544', '0584'] : ['0560', '0561']
    const como = z.zona === 'la_palma' ? 'Residencia en La Palma (DA 57.ª)' : 'Rentas obtenidas en Ceuta o Melilla (art. 68.4)'
    pon(e, total - Math.floor(total / 2), `${como}: ${p.ceutaMelilla} % de las cuotas que corresponden a esas rentas, mitad estatal`)
    pon(a, Math.floor(total / 2), `${como}: mitad autonómica`)
  }
  if (datos.deduccionesMadrid && datos.ccaa !== 'MADRID') throw new Error('Las deducciones de Madrid son solo para quien vive en Madrid')
  if (auto) {
    if (datos.deduccionesMadrid) {
      const suyas = calcularMadrid(datos.conjunta ? datos.deduccionesMadrid : soloPorEdad(datos.deduccionesMadrid, datos.edad), {
        ejercicio: p.ejercicio, conjunta: !!datos.conjunta, descendientes: datos.descendientes?.length ?? 0, baseImponible: Math.max(0, v('0435')) + v('0460'), baseLiquidable: bLG + v('0510'),
        cuotaIntegra: v('0546'), otrasDeducciones: suma('0548', '0551', '0553', '0555', '0557', '0503', '0559', '0509', '0561', '0584', '0563', '0566', '1130', '1115', '9564'),
      })
      for (const x of suyas) pon(x.casilla, x.importe, x.como)
    }
    const propias = datos.deduccionesComunidad ? calcularComunidad(datos.ccaa, datos.deduccionesComunidad, {
      ejercicio: p.ejercicio, conjunta: !!datos.conjunta,
      edades: [datos.edad, ...(datos.conjunta === 'matrimonio' && datos.edadConyuge != null ? [datos.edadConyuge] : [])],
      grados: [datos.discapacidad?.grado ?? 0, ...(datos.conjunta === 'matrimonio' ? [datos.discapacidadConyuge?.grado ?? 0] : [])],
      hijos: datos.descendientes ?? [], mayores: datos.ascendientes ?? [], baseImponible: Math.max(0, v('0435')) + v('0460'), baseLiquidable: bLG + v('0510'),
      minimo: v('0520'), minimoHijos: v('0514'), minimoPropio: v('0512'), minimoEstatal: v('0519'), baseAhorro: v('0460'), baseLiquidableAhorro: v('0510'), estatalCoche: v('0607'), cuotaIntegra: v('0546'), cuotaEstatal: v('0545'), tipoMedio: v('0534') + v('0535'), tipoMedioAutonomico: v('0535'),
      otrasDeducciones: suma('0548', '0551', '0553', '0555', '0557', '0503', '0559', '0509', '0561', '0584', '0563', '0566', '1115', '9564'),
    }) : []
    for (const x of propias) pon(x.casilla, x.importe, x.como)
    // Las que no se calculan son dato: su importe total (9564).
    pon('0564', suma('1130', '1115', '9564', ...CASILLAS_MADRID, ...propias.map((x) => x.casilla)), 'Suma de deducciones autonómicas')
  }
  pon('0570', Math.max(0, v('0545') - suma('0547', '0549', '0550', '0552', '0554', '0556', '0502', '0558', '0508', '0560', '0544', '0562', ALQUILER_2026, '0567', '0607', '0608', AUTOCONSUMO_2026, '0565')), 'Cuota líquida estatal')
  pon('0585', suma('0570', '0568', '0582', '0572', '0573', '0574', '0576'), 'Cuota líquida estatal incrementada')
  if (auto) {
    pon('0571', Math.max(0, v('0546') - suma('0548', '0551', '0553', '0555', '0557', '0503', '0559', '0509', '0561', '0584', '0563', '0564', '0566')), 'Cuota líquida autonómica')
    pon('0586', suma('0571', '0569', '0583', '0577', '0578', '0579', '0581', '0504'), 'Cuota líquida autonómica incrementada')
    pon('0671', v('0586'), 'Cuota líquida autonómica incrementada')
    pon('0675', v('0586'), 'IRPF que corresponde a la comunidad')
  }
  pon('0587', suma('0585', '0586'), 'Cuota líquida incrementada total')

  // Deducción para perceptores del SMI (DA 61.ª, Ley 5/2025).
  const s = p.smi
  const ingresosTrabajo = v('0012')
  let smi = 0
  if (hayTrabajo && !datos.sinSueldo && ingresosTrabajo < s.hasta && otrasRentas <= s.otrasRentasMax) {
    smi = ingresosTrabajo <= s.desde ? s.importe : s.importe - redondear(s.pendiente * (ingresosTrabajo - s.desde))
    // El tope: lo que toca al trabajo de la cuota íntegra de la base general (0532 y 0533). Comprobado con rentas de 2025 presentadas.
    const parte = v('0435') > 0 ? Math.min(1, Math.max(0, v('0022')) / v('0435')) : 0
    smi = Math.max(0, Math.min(smi, redondear((v('0532') + v('0533')) * parte)))
  }
  if (smi > 0) pon('0414', smi, 'Deducción por rendimientos del trabajo (perceptores del SMI)')
  pon('0595', Math.max(0, v('0587') - suma('0588', '0414', '0589', '0590', '0591')), 'Cuota resultante de la autoliquidación')
  pon('0609', suma('0592', '0593', '0594') + rango(596, 606), 'Pagos a cuenta: (0592) + (0593) + (0594) + (0596) a (0606)')
  pon('0610', v('0595') - v('0609'), 'Cuota diferencial')
  if (datos.maternidad?.length) {
    const m = p.maternidad
    const mat = datos.maternidad.reduce((a, h) => a + Math.min(m.anual, m.mes * h.meses) + (h.alta ? m.alta : 0), 0)
    if (mat > 0) pon('0611', mat, 'Deducción por maternidad: 100 € al mes por hijo menor de 3, máximo 1.200 € al año, más 150 € por alta (art. 81)')
    const g = datos.maternidad.reduce((a, h) => a + (h.guarderia ? Math.min(h.guarderia.gastos, redondear((m.guarderia * h.guarderia.meses) / 12)) : 0), 0)
    if (g > 0) pon('0613', g, 'Incremento por guardería: lo pagado, con un máximo de 1.000 € al año por hijo prorrateado por meses (art. 81.2)')
  }
  if (datos.aCargo?.length) {
    const q = p.aCargo
    const una = (x: ACargo) => {
      const parte = x.parte ?? 1
      const base = redondear(Math.min(q.mes * x.meses * parte, x.cotizado ?? Infinity))
      // Los incrementos (categoría especial e hijos de más) no cuentan para el tope de lo cotizado (art. 81 bis.2).
      const mas = x.tipo === 'numerosa' ? redondear(((x.especial ? q.mes : 0) + q.mesHijoDeMas * (x.hijosDeMas ?? 0)) * x.meses * parte) : 0
      return base + mas
    }
    const de = (...tipos: ACargo['tipo'][]) => datos.aCargo!.filter((x) => tipos.includes(x.tipo)).reduce((a, x) => a + una(x), 0)
    const cita = '(art. 81 bis)'
    if (de('descendiente')) pon('0623', de('descendiente'), `Deducción por descendientes con discapacidad a cargo ${cita}`)
    if (de('ascendiente')) pon('0636', de('ascendiente'), `Deducción por ascendientes con discapacidad a cargo ${cita}`)
    if (de('conyuge')) pon('0248', de('conyuge'), `Deducción por cónyuge con discapacidad a cargo ${cita}`)
    if (de('numerosa')) pon('0660', de('numerosa'), `Deducción por familia numerosa ${cita}`)
    if (de('monoparental')) pon('0662', de('monoparental'), `Deducción por ascendiente con dos hijos sin anualidades por alimentos ${cita}`)
  }
  // Cada deducción y, sumando, lo ya cobrado por adelantado de ella.
  pon('0670', v('0610') - v('0611') + v('0612') - v('0613') - v('0623') + v('0624') - v('0636') + v('0637') - v('0248') + v('0249') - v('0660') + v('0661') - v('0662') + v('0663') + suma('0664', '0666', '0669'), 'Resultado de la declaración')

  const arrastres = libro.hayAlgo() ? libro.cerrar() : undefined
  for (const a of libro.avisos) traza.push({ casilla: '', importe: 0, como: a })
  return { casillas: c, traza, ...(actividades.length ? { actividades } : {}), ...(enModulos.length ? { modulos: enModulos } : {}), ...(enAgrarias.length ? { agrarias: enAgrarias } : {}),
    ...(hayActividad || hayObjetiva ? { rendimientoActividades: neto224 } : {}), ...(arrastres ? { arrastres } : {}) }
}

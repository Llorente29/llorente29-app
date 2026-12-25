// tests/unit/modules/conta/renta/presentarCasos.ts
//
// REN19 · Rentas inventadas para el fichero oficial. Las usan sus pruebas y scripts/renta/comprobar-hacienda.ts, que las pasa por el comprobador de
// Hacienda: el 25/12 coincidieron todos los importes, y solo rechazó los NIF, porque esas personas no existen.
import { calcular, type Casillas, type Datos } from '@/modules/conta/renta/motor/calcular'
import { armarConjunta } from '@/modules/conta/renta/motor/tributacion'
import { PARAMETROS_2025 } from '@/modules/conta/renta/motor/parametros2025'
import { armarDeclaracion, COMUNIDADES, type EntradaDeclaracion } from '@/modules/conta/renta/presentar/declaracion'

const CONYUGE = { nif: '87654321X', nombre: 'Prueba Inventada Dos', nacimiento: '1987-02-02', sexo: 'M' as 'H' | 'M' }

export interface Caso extends Partial<Pick<EntradaDeclaracion, 'hijos' | 'mayores' | 'epigrafes' | 'casas' | 'ventas' | 'alquileres' | 'hipoteca' | 'donativos' | 'maternidad' | 'numerosa' | 'todoElAnio'>> { entrada: Casillas; datos?: Partial<Datos>; grado?: number; casado?: true; madre?: true; /** En conjunta, lo del cónyuge. */ conyuge?: { entrada: Casillas; datos?: Partial<Datos>; epigrafes?: string[] } }
const IBAN='ES9121000418450200051332'
const RC='9872023VH5797S0001WX'
const S={'0003':3000000,'0013':190500,'0596':450000}
const O={nombre:'Otra Inventada',nif:'22222222J',sexo:'M' as const}
const TODOS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]
export const CASOS: Record<string, Caso> = {
  acciones: { entrada:S, datos:{transmisiones:[{tipo:'accion',transmision:900000,adquisicion:600000},{tipo:'accion',transmision:100000,adquisicion:250000}]}, ventas:[{nombre:'Inventada Uno SA'},{nombre:'Inventada Dos SA'}] },
  recompra: { entrada:S, datos:{transmisiones:[{tipo:'accion',transmision:100000,adquisicion:250000,noComputable:true}]}, ventas:[{nombre:'Inventada Dos SA'}] },
  fondos: { entrada:{...S,'0597':0}, datos:{transmisiones:[{tipo:'fondo',transmision:500000,adquisicion:450000}]}, ventas:[{nif:'V00000000'}] },
  plan: { entrada:S, datos:{previsionSocial:{propias:120000,sueldoBruto:3000000}} },
  planAuto: { entrada:{'0171':4000000,'0186':360000,'0599':150000}, datos:{modalidad:'simplificada',previsionSocial:{propias:150000,autonomo:200000}}, epigrafes:['1 653.2'] },
  mayor: { entrada:S, datos:{ascendientes:[{edad:80,parte:1}]}, mayores:[{nif:'87654321X',nombre:'Mayor Inventada',nacimiento:'1945-05-05'}] },
  hijosDos: { entrada:S, datos:{descendientes:[{edad:1,parte:.5,nacimiento:'2024-03-01'},{edad:10,parte:.5,nacimiento:'2015-03-01'}]}, hijos:[{nombre:'Hijo Inventado A',nacimiento:'2024-03-01',otro:O},{nif:'11111111H',nombre:'Hijo Inventado B',nacimiento:'2015-03-01',otro:O}] },
  artista: { entrada:{'0171':1500000,'0186':200000,'0217':30000,'0599':225000}, datos:{modalidad:'normal'}, epigrafes:['3 11'] },
  perdidas: { entrada:{'0171':500000,'0186':360000,'0181':400000}, datos:{modalidad:'simplificada'}, epigrafes:['1 673.2'] },
  discapacidad: { entrada:S, datos:{discapacidad:{grado:33}}, grado:33 },
  sueldo: { entrada:{'0003':3000000,'0013':190500,'0596':450000}, datos:{} },
  sueldoDevuelve: { entrada:{'0003':1800000,'0013':114300,'0596':250000}, datos:{} },
  bancos: { entrada:{'0003':3000000,'0013':190500,'0596':450000,'0027':50000,'0029':120000,'0037':2000,'0597':32300}, datos:{} },
  autonomo: { entrada:{'0171':4000000,'0186':360000,'0192':600000,'0194':90000,'0199':50000,'0599':150000,'0604':200000}, datos:{modalidad:'simplificada'}, epigrafes:['2 841'] },
  casa: { entrada:{'0003':3000000,'0013':190500,'0596':450000}, datos:{inmueblesImputados:[{valorCatastral:8000000,porcentaje:1.1,dias:365}]}, casas:[{referencia:RC,direccion:'CALLE INVENTADA 1',propiedad:100,catastral:8000000}] },
  hijoSolo: { entrada:{'0003':3000000,'0013':190500,'0596':450000}, datos:{descendientes:[{edad:10,parte:1,nacimiento:'2015-03-01'}]}, hijos:[{nombre:'Prueba Inventada Hijo',nacimiento:'2015-03-01',deLosDos:false}] },
}
CASOS.casado = { entrada: S, casado: true, datos: { descendientes: [{ edad: 10, parte: 0.5, nacimiento: '2015-03-01' }] }, hijos: [{ nombre: 'Hijo Inventado', nacimiento: '2015-03-01' }] }
CASOS.conjunta = { entrada: S, casado: true, conyuge: { entrada: {} } }
CASOS.conjuntaLosDos = { entrada: S, casado: true, conyuge: { entrada: { '0171': 900_000, '0186': 200_000, '0599': 50_000 }, datos: { modalidad: 'simplificada' }, epigrafes: ['2 841'] }, datos: { descendientes: [{ edad: 10, parte: 0.5, nacimiento: '2015-03-01' }] }, hijos: [{ nombre: 'Hijo Inventado', nacimiento: '2015-03-01' }] }
CASOS.conjuntaSueldos = { entrada: S, casado: true, conyuge: { entrada: { '0003': 1_200_000, '0013': 76_200, '0027': 10_000, '0597': 1_900 } } }
const ALQUILADA = { referencia: RC, direccion: 'CALLE INVENTADA 2', propiedad: 100, catastral: 10_000_000, inquilinos: ['22222222J'], compra: '2010-05-05', dias: 365, coste: 15_000_000, gastosDeCompra: 1_000_000, construccion: 6_000_000 }
// Se amortiza el 3 % de lo que costó la construcción: (150.000 + 10.000) × 60 %.
const alquiler = (reduccion: 0 | 50 | 60 | 70 | 90, contrato: string): Caso => ({ entrada: S, datos: { inmueblesAlquilados: [{ ingresos: 1_200_000, gastos: 130_000, financiacionReparacion: 90_000, baseAmortizacion: 9_600_000, reduccion }] }, alquileres: [{ ...ALQUILADA, contrato, gastos: { intereses: 60_000, reparaciones: 30_000, tributos: 40_000, comunidad: 60_000, seguros: 20_000, suministros: 5_000, otros: 5_000 } }] })
CASOS.alquilerAntiguo = alquiler(60, '2020-01-01')
CASOS.alquilerNuevo = alquiler(50, '2024-01-01')
CASOS.alquilerJoven = alquiler(70, '2024-01-01')
CASOS.local = alquiler(0, '2020-01-01')
CASOS.localRetenido = { ...CASOS.local, entrada: { ...S, '0598': 228_000 } }
// Medio año, a medias con otra persona y con pérdida.
CASOS.alquilerMedioAnio = { entrada: S, datos: { inmueblesAlquilados: [{ ingresos: 100_000, gastos: 20_000, financiacionReparacion: 90_000, baseAmortizacion: Math.round((4_800_000 * 180) / 365), reduccion: 50 }] }, alquileres: [{ ...ALQUILADA, contrato: '2025-07-05', dias: 180, propiedad: 50, coste: 7_500_000, gastosDeCompra: 500_000, construccion: 3_000_000, gastos: { intereses: 90_000, tributos: 20_000 } }] }
CASOS.hipoteca = { entrada: S, datos: { viviendaHabitual: [{ pagado: 700_000 }] }, hipoteca: { compra: '2009-04-04', prestamo: 'ES00INVENTADO0001' } }
CASOS.donativos = { entrada: { ...S, '0723': 32_000 }, donativos: { ley49: 55_000 } }
CASOS.maternidad = { entrada: S, madre: true, casado: true, datos: { descendientes: [{ edad: 1, parte: 0.5, nacimiento: '2024-03-01' }], maternidad: [{ meses: 12, guarderia: { gastos: 90_000, meses: 12 } }] }, hijos: [{ nombre: 'Hijo Inventado', nacimiento: '2024-03-01' }], maternidad: [{ meses: TODOS, guarderia: { gastos: 90_000, meses: TODOS } }], todoElAnio: 'cotizando' }
const TRES = [2012, 2014, 2016]
CASOS.numerosa = { entrada: S, casado: true, datos: { descendientes: TRES.map((a) => ({ edad: 2025 - a, parte: 0.5, nacimiento: `${a}-03-01` })), aCargo: [{ tipo: 'numerosa', meses: 12, parte: 0.5 }] }, hijos: TRES.map((a) => ({ nombre: `Hijo Inventado ${a % 10}`, nacimiento: `${a}-03-01` })), numerosa: { titulo: '28/0000/2016', ascendientes: 2 }, todoElAnio: 'cotizando' }
CASOS.monoparental = { entrada: S, datos: { descendientes: [2015, 2018].map((a) => ({ edad: 2025 - a, parte: 1, nacimiento: `${a}-03-01` })), aCargo: [{ tipo: 'monoparental', meses: 12 }] }, hijos: [2015, 2018].map((a) => ({ nombre: `Hijo Inventado ${a % 10}`, nacimiento: `${a}-03-01`, deLosDos: false })), todoElAnio: 'cotizando' }
CASOS.numerosaEspecial = { ...CASOS.numerosa, datos: { ...CASOS.numerosa.datos, aCargo: [{ tipo: 'numerosa', meses: 12, parte: 0.5, especial: true, hijosDeMas: 1 }] }, numerosa: { titulo: '28/0000/2016', ascendientes: 2, especial: true, hijosDeMas: 1 } }
CASOS.hipotecaYAlquilerConjunta = { ...CASOS.alquilerAntiguo, casado: true, conyuge: { entrada: {} }, datos: { ...CASOS.alquilerAntiguo.datos, viviendaHabitual: [{ pagado: 700_000 }] }, hipoteca: CASOS.hipoteca.hipoteca }
CASOS.dosActividades = { entrada: { '0171': 3_000_000, '0186': 360_000, '0192': 400_000, '0599': 150_000 }, datos: { modalidad: 'simplificada', actividades: [{ casillas: { '0171': 1_500_000, '0181': 700_000 } }] }, epigrafes: ['2 841', '1 653.2'] }
// Con pérdida en una, y la otra recién empezada.
CASOS.dosActividadesPerdida = { entrada: { '0171': 500_000, '0186': 360_000, '0181': 400_000 }, datos: { modalidad: 'simplificada', actividades: [{ casillas: { '0171': 2_500_000, '0181': 700_000 }, inicio: true }] }, epigrafes: ['1 673.2', '1 653.2'] }
CASOS.dosActividadesTope = { entrada: { '0171': 5_000_000, '0186': 360_000 }, datos: { modalidad: 'simplificada', actividades: [{ casillas: { '0171': 4_000_000, '0181': 700_000 } }] }, epigrafes: ['2 841', '1 653.2'] }
CASOS.dosActividadesNormal = { entrada: { '0171': 5_000_000, '0186': 360_000 }, datos: { modalidad: 'normal', actividades: [{ casillas: { '0171': 4_000_000, '0181': 700_000 } }] }, epigrafes: ['2 841', '1 653.2'] }
CASOS.ventaCasa = { entrada: S, datos: { transmisiones: [{ tipo: 'inmueble', transmision: 20_000_000, adquisicion: 15_000_000 }] }, ventas: [{ referencia: RC, vendida: '2025-06-10', comprada: '2005-03-04' }] }
CASOS.ventaCasaPerdida = { entrada: S, datos: { transmisiones: [{ tipo: 'inmueble', transmision: 12_000_000, adquisicion: 15_000_000 }] }, ventas: CASOS.ventaCasa.ventas }
CASOS.ventaMonedas = { entrada: S, datos: { transmisiones: [{ tipo: 'otro', transmision: 700_000, adquisicion: 200_000 }, { tipo: 'otro', transmision: 100_000, adquisicion: 250_000 }] }, ventas: [{ nombre: 'Bitcoin' }, { nombre: 'Ethereum' }] }
CASOS.ayudas = { entrada: S, datos: { otrasGanancias: { demas: 120_000 } } }
CASOS.juego = { entrada: { ...S, '0603': 10_000 }, datos: { otrasGanancias: { juego: { ganado: 300_000, perdido: 100_000 } } } }
CASOS.fondoRetenido = { ...CASOS.fondos, entrada: { ...S, '0603': 9_500 } }
CASOS.pendientesVentas = { entrada: S, datos: { transmisiones: [{ tipo: 'accion', transmision: 900_000, adquisicion: 600_000 }], arrastres: [{ tipo: 'perdida_ahorro', ejercicioOrigen: 2021, importe: 100_000 }, { tipo: 'perdida_ahorro', ejercicioOrigen: 2023, importe: 500_000 }] }, ventas: [{ nombre: 'Inventada Uno SA' }] }
CASOS.pendientesCruzados = { entrada: { ...S, '0027': 400_000, '0597': 76_000 }, datos: { arrastres: [{ tipo: 'perdida_ahorro', ejercicioOrigen: 2022, importe: 60_000 }, { tipo: 'perdida_ahorro', ejercicioOrigen: 2024, importe: 200_000 }] } }
CASOS.pendientesBancos = { entrada: { ...S, '0027': 50_000, '0597': 9_500 }, datos: { arrastres: [{ tipo: 'rcm_negativo', ejercicioOrigen: 2022, importe: 70_000 }] } }
CASOS.pendientesGeneral = { entrada: S, datos: { otrasGanancias: { demas: 120_000 }, arrastres: [{ tipo: 'perdida_general', ejercicioOrigen: 2021, importe: 50_000 }, { tipo: 'perdida_general', ejercicioOrigen: 2024, importe: 1_000_000 }] } }
CASOS.pendientesBase = { entrada: S, datos: { arrastres: [{ tipo: 'base_general_negativa', ejercicioOrigen: 2021, importe: 200_000 }, { tipo: 'base_general_negativa', ejercicioOrigen: 2023, importe: 4_000_000 }] } }
CASOS.madridNacimiento = { entrada: { '0003': 2_400_000, '0013': 152_400, '0596': 300_000 }, datos: { deduccionesMadrid: { nacimientos: [{}], unidad: { miembros: 2, otrasBases: 0 } }, descendientes: [{ edad: 0, parte: 1, nacimiento: '2025-03-01' }] }, hijos: [{ nombre: 'Hijo Inventado', nacimiento: '2025-03-01', deLosDos: false }] }
CASOS.madridNacimientoDeDos = { entrada: CASOS.madridNacimiento.entrada, casado: true, datos: { deduccionesMadrid: { nacimientos: [{ parte: 0.5 }], unidad: { miembros: 3, otrasBases: 0 } }, descendientes: [{ edad: 1, parte: 0.5, nacimiento: '2024-03-01' }] }, hijos: [{ nombre: 'Hijo Inventado', nacimiento: '2024-03-01' }] }
CASOS.madridRecienNacidoDeDos = { ...CASOS.madridNacimientoDeDos, datos: { deduccionesMadrid: CASOS.madridNacimientoDeDos.datos!.deduccionesMadrid, descendientes: [{ edad: 0, parte: 0.5, nacimiento: '2025-03-01' }] }, hijos: [{ nombre: 'Hijo Inventado', nacimiento: '2025-03-01' }] }
CASOS.madridDonativo = { entrada: S, datos: { deduccionesMadrid: { donativos: 50_000 } } }
CASOS.madridEstudios = { entrada: S, datos: { deduccionesMadrid: { unidad: { miembros: 2, otrasBases: 0 }, estudios: [{ escolaridad: 200_000, idiomas: 50_000, uniforme: 30_000 }] }, descendientes: [{ edad: 10, parte: 1, nacimiento: '2015-03-01' }] }, hijos: [{ nombre: 'Hijo Inventado', nacimiento: '2015-03-01', deLosDos: false }] }
CASOS.madridEstudiosDeDos = { entrada: S, casado: true, datos: { deduccionesMadrid: { unidad: { miembros: 3, otrasBases: 2_000_000 }, estudios: [{ escolaridad: 200_000, parte: 0.5 }] }, descendientes: [{ edad: 10, parte: 0.5, nacimiento: '2015-03-01' }] }, hijos: [{ nombre: 'Hijo Inventado', nacimiento: '2015-03-01' }] }
CASOS.madridEstudiosDeDosAlMaximo = { entrada: S, casado: true, datos: { deduccionesMadrid: { unidad: { miembros: 3, otrasBases: 2_000_000 }, estudios: [{ escolaridad: 800_000, parte: 0.5 }] }, descendientes: [{ edad: 10, parte: 0.5, nacimiento: '2015-03-01' }] }, hijos: [{ nombre: 'Hijo Inventado', nacimiento: '2015-03-01' }] }
for (const c of Object.keys(COMUNIDADES)) CASOS[`en ${c}`] = { entrada: S, datos: { ccaa: c } }

export function declarar(caso: Caso, mas: Partial<EntradaDeclaracion> = {}) {
  const p = PARAMETROS_2025, datos: Datos = { edad: 40, ccaa: 'MADRID', ...caso.datos }
  const suyo: Datos = { edad: 38, ccaa: datos.ccaa, ...caso.conyuge?.datos }
  let conjunta: Casillas | undefined
  if (caso.conyuge) {
    const { descendientes, ...mio } = datos
    const u = armarConjunta({ miembros: [{ entrada: caso.entrada, datos: mio }, { entrada: caso.conyuge.entrada, datos: suyo }], descendientes: descendientes?.map((x) => ({ edad: x.edad, nacimiento: x.nacimiento, de: 'ambos' as const })) }, p)
    if ('sinConjunta' in u) throw new Error(u.sinConjunta)
    conjunta = calcular(u.entrada, u.datos, p).casillas
  }
  return armarDeclaracion({
    ejercicio: 2025, comunidad: datos.ccaa, hijos: caso.hijos ?? [], mayores: caso.mayores, ventas: caso.ventas, casas: caso.casas, epigrafes: caso.epigrafes ?? [], alquileres: caso.alquileres, hipoteca: caso.hipoteca, donativos: caso.donativos, maternidad: caso.maternidad, numerosa: caso.numerosa, todoElAnio: caso.todoElAnio, iban: IBAN,
    declarante: { nif: '12345678Z', nombre: 'Prueba Inventada Uno', nacimiento: '1985-01-01', sexo: caso.madre ? 'M' : 'H', estadoCivil: caso.casado ? 'casado' : 'soltero', discapacidad: caso.grado ?? null },
    conyuge: caso.casado ? { ...CONYUGE, sexo: caso.madre ? 'H' as const : 'M' as const, ...(caso.conyuge ? { rentas: { entrada: caso.conyuge.entrada, datos: suyo, resultado: calcular(caso.conyuge.entrada, suyo, p).casillas, epigrafes: caso.conyuge.epigrafes ?? [] } } : {}) } : null,
    entrada: caso.entrada, datos, resultado: calcular(caso.entrada, datos, p).casillas, conjunta, ...mas,
  })
}

// tests/unit/modules/conta/renta/presentarCasos.ts
//
// REN19 · Rentas inventadas para el fichero oficial. Las usan sus pruebas y scripts/renta/comprobar-hacienda.ts, que las pasa por el comprobador de
// Hacienda: el 25/12 coincidieron todos los importes, y solo rechazó los NIF, porque esas personas no existen.
import { calcular, type Casillas, type Datos } from '@/modules/conta/renta/motor/calcular'
import { armarConjunta } from '@/modules/conta/renta/motor/tributacion'
import { PARAMETROS_2025 } from '@/modules/conta/renta/motor/parametros2025'
import { armarDeclaracion, COMUNIDADES, type EntradaDeclaracion } from '@/modules/conta/renta/presentar/declaracion'

const CONYUGE = { nif: '87654321X', nombre: 'Prueba Inventada Dos', nacimiento: '1987-02-02', sexo: 'M' as const }

export interface Caso extends Partial<Pick<EntradaDeclaracion, 'hijos' | 'mayores' | 'epigrafes' | 'casas' | 'ventas'>> { entrada: Casillas; datos?: Partial<Datos>; grado?: number; casado?: true; /** En conjunta, lo del cónyuge. */ conyuge?: { entrada: Casillas; datos?: Partial<Datos>; epigrafes?: string[] } }
const IBAN='ES9121000418450200051332'
const RC='9872023VH5797S0001WX'
const S={'0003':3000000,'0013':190500,'0596':450000}
const O={nombre:'Otra Inventada',nif:'22222222J',sexo:'M' as const}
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
    ejercicio: 2025, comunidad: datos.ccaa, hijos: caso.hijos ?? [], mayores: caso.mayores, ventas: caso.ventas, casas: caso.casas, epigrafes: caso.epigrafes ?? [], iban: IBAN,
    declarante: { nif: '12345678Z', nombre: 'Prueba Inventada Uno', nacimiento: '1985-01-01', sexo: 'H', estadoCivil: caso.casado ? 'casado' : 'soltero', discapacidad: caso.grado ?? null },
    conyuge: caso.casado ? { ...CONYUGE, ...(caso.conyuge ? { rentas: { entrada: caso.conyuge.entrada, datos: suyo, resultado: calcular(caso.conyuge.entrada, suyo, p).casillas, epigrafes: caso.conyuge.epigrafes ?? [] } } : {}) } : null,
    entrada: caso.entrada, datos, resultado: calcular(caso.entrada, datos, p).casillas, conjunta, ...mas,
  })
}

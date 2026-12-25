// scripts/renta/comprobar-hacienda.ts
//
// REN19 · Pasa las rentas inventadas de tests/unit/modules/conta/renta/presentarCasos.ts por el comprobador de Hacienda, en su entorno de pruebas. No
// pide certificado, no presenta ni guarda nada. Se lanza a mano, al cambiar el motor o el fichero:
//   npx tsx --tsconfig tsconfig.app.json scripts/renta/comprobar-hacienda.ts
// Hacienda vuelve a calcular la renta y dice cada importe que no cuadra. Que no conozca a las personas (100R85x) es lo esperado: son inventadas.
// Solo con datos inventados: el fichero sale de aquí hacia Hacienda.
import { CASOS, declarar } from '../../tests/unit/modules/conta/renta/presentarCasos'

const DIRECCION = 'https://prewww2.aeat.es/wlpl/PFTW-PICW/ServValiDos'
// Con una palabra detrás, solo las rentas que la llevan en el nombre.
const solo = process.argv[2]
let mal = 0
for (const [nombre, caso] of Object.entries(CASOS)) {
  if (solo && !nombre.includes(solo)) continue
  // Fuera de campaña no deja domiciliar: se comprueba sin la forma de pago.
  const xml = declarar(caso).xml?.replace(/<DatosIngresoDevolucion>.*<\/DatosIngresoDevolucion>/, '')
  const r = await fetch(DIRECCION, { method: 'POST', headers: { 'Content-Type': 'application/json;charset=UTF-8' }, body: JSON.stringify({ MODELO: '100', EJERCICIO: '2025', PERIODO: '0A', IDI: 'ES', F01: xml }) })
  const j = await r.json() as { respuesta?: { errores?: string[] } }
  const errores = (j.respuesta?.errores ?? []).filter((e) => !/^100R85\d /.test(e))
  if (errores.length) mal++
  console.log(`${errores.length ? '✗' : '✓'} ${nombre}${errores.map((e) => `\n    ${e.slice(0, 300)}`).join('')}`)
}
process.exitCode = mal ? 1 : 0

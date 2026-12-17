// scripts/conta/erp10/prueba-api1var-99999.ts
//
// API1 (17/12) · La salida de las emitidas por la API, con el MISMO código que usa la función (ClienteErp10 + mandarUna), contra la
// EMPRESA DE PRUEBAS del despacho (99999, fijada aquí, no en el secreto). Dos facturas inventadas (que no son de nadie): la primera
// se manda dos veces (la segunda debe salir «ya estaba», sin repetirse) y la segunda lleva PDF. Sin «escribir: si» Y «confirmar: 99999»
// no escribe nada. La salida son solo recuentos (scripts/conta/salida-segura.mjs).
//   ERP10_PRUEBAS='{…}' ESCRIBIR=si CONFIRMAR=99999 npx tsx scripts/conta/erp10/prueba-api1-99999.ts

import { ClienteErp10 } from '../../../supabase/functions/_shared/erp10Cliente.ts'
import { mandarUna, reintentarPdf } from '../../../supabase/functions/_shared/erp10LibroApi.ts'
import type { LeidaLibro } from '../../../supabase/functions/_shared/erp10LibroIngresos.ts'

const EMPRESA = '99999'
const ESCRIBE = process.env.ESCRIBIR === 'si' && process.env.CONFIRMAR === EMPRESA
const k = JSON.parse(process.env.ERP10_PRUEBAS || '{}') as Record<string, string>
for (const c of ['client_id', 'client_secret', 'username', 'password', 'nombre_bd']) if (!k[c]) { console.log(`@@ secreto.falta.${c} 1`); process.exit(1) }
const sal = (clave: string, valor: number | boolean) => console.log(`@@ ${clave} ${typeof valor === 'boolean' ? (valor ? 1 : 0) : Math.trunc(valor)}`)

const erp10 = new ClienteErp10({
  base: 'https://apicon.diezsoftware.com', nombreBd: k.nombre_bd,
  claves: { client_id: k.client_id, client_secret: k.client_secret, username: k.username, password: k.password },
  lista: [{ companyId: 'prueba', codEmpresa: EMPRESA, nif: 'B00000000', pruebas: true }], codEmpresa: EMPRESA,
  almacen: { leer: async () => null, guardar: async () => {}, caida: async () => {} }, escribir: ESCRIBE, pausaMs: 100,
})

const hoy = new Date().toISOString().slice(0, 10)
const sello = hoy.replaceAll('-', '').slice(2) + String(Date.now()).slice(-4)
// API1e · ¿Por qué ERP10 dio 500 a una factura de la real (la 634) y no a otra (la 633)? Se prueba en la 99999, con datos inventados,
// cada rasgo de la 634 por separado: el nombre con coma, la descripción larga con «·» y tres líneas, y los importes (110 con el 15 %).
const base = (n: number, o: Partial<LeidaLibro>): LeidaLibro => ({
  id: `var-${n}`, entryId: null, serie: '1', numero: `API1E-${sello}-${n}`, fecha: hoy, nif: '00000000T', nombre: 'CLIENTE DE PRUEBA SUMIED', grupo: '01',
  iva: [{ pct: 21, base: 5000, cuota: 1050 }], retencion: { base: 5000, pct: 15, cuota: 750 }, base: 5000, cuotas: 1050, total: 5300,
  descripcion: 'Prueba de Sumied (API1e)', pdf: null, ...o,
})
const largo = 'Asesoría Emprendimiento · noviembre 2026 · Gestión laboral · noviembre 2026 · Uno · Gestión laboral · noviembre 2026 · Dos'
const grandes = { iva: [{ pct: 21, base: 11000, cuota: 2310 }], retencion: { base: 11000, pct: 15, cuota: 1650 }, base: 11000, cuotas: 2310, total: 11660 }
const casos: [string, LeidaLibro][] = [
  ['a_control', base(1, {})],
  ['b_nombre_con_coma', base(2, { nombre: 'APELLIDO UNO, NOMBRE DOS' })],
  ['c_descripcion_larga', base(3, { descripcion: largo })],
  ['d_importes_110', base(4, grandes)],
  ['e_todo_junto', base(5, { nombre: 'APELLIDO UNO, NOMBRE DOS', descripcion: largo, ...grandes })],
]
console.log(`@@ # erp10.api1var.${EMPRESA}`)
try {
  sal('entrar', !!(await erp10.asegurarToken()))
  if (!ESCRIBE) { sal('solo_lectura', 1); process.exit(0) }
  const o = { actividad: 1, empresa: Number(EMPRESA), pdf: async () => null }
  let mal = 0
  for (const [nombre, x] of casos) {
    const r = await mandarUna(erp10, x, o)
    const h = r.r.motivo ? /\((\d{3})\)|contesta (\d{3})/.exec(r.r.motivo) : null
    sal(`${nombre}.escrita`, r.r.estado === 'escrita')
    if (r.r.estado !== 'escrita') { mal++; sal(`${nombre}.http`, h ? Number(h[1] ?? h[2]) : 0); if (r.r.motivo) sal(`${nombre}.motivo_largo`, r.r.motivo.length) }
  }
  process.exit(mal ? 1 : 0)
} catch (err) {
  sal('fallo', 1); sal(err instanceof Error && err.name === 'FrenoErp10' ? 'fallo.freno' : 'fallo.otro', 1)
  process.exit(1)
}

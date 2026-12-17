// scripts/conta/erp10/prueba-syn1-99999.ts
//
// SYN1 (17/12) · «Rellenar sin_numero» con el MISMO código que usa la función (buscarNumeros), contra la EMPRESA DE PRUEBAS (99999,
// fijada aquí). SOLO LEE (GET): no escribe nada en ERP10 ni necesita «escribir». Coge hasta 5 emitidas que ya hay en la 99999, las
// pasa por Sumied como si fueran facturas leídas para el libro y comprueba que (a) se encuentra su Numero, (b) la huella de lo leído
// de ERP10 y la de la factura de Sumied coinciden, y (c) una que no existe sale «no está». La salida son solo recuentos.
//   ERP10_PRUEBAS='{…}' npx tsx scripts/conta/erp10/prueba-syn1-99999.ts

import { ClienteErp10 } from '../../../supabase/functions/_shared/erp10Cliente.ts'
import { buscarNumeros } from '../../../supabase/functions/_shared/erp10VinculoNumeros.ts'
import { contenidoDeErp10 } from '../../../supabase/functions/_shared/erp10Huella.ts'
import type { LeidaLibro } from '../../../supabase/functions/_shared/erp10LibroIngresos.ts'

const EMPRESA = '99999'
const k = JSON.parse(process.env.ERP10_PRUEBAS || '{}') as Record<string, string>
for (const c of ['client_id', 'client_secret', 'username', 'password', 'nombre_bd']) if (!k[c]) { console.log(`@@ secreto.falta.${c} 1`); process.exit(1) }
const sal = (clave: string, valor: number | boolean) => console.log(`@@ ${clave} ${typeof valor === 'boolean' ? (valor ? 1 : 0) : Math.trunc(valor)}`)

const erp10 = new ClienteErp10({
  base: 'https://apicon.diezsoftware.com', nombreBd: k.nombre_bd,
  claves: { client_id: k.client_id, client_secret: k.client_secret, username: k.username, password: k.password },
  lista: [{ companyId: 'prueba', codEmpresa: EMPRESA, nif: 'B00000000', pruebas: true }], codEmpresa: EMPRESA,
  almacen: { leer: async () => null, guardar: async () => {}, caida: async () => {} }, escribir: false, pausaMs: 100,
})

console.log(`@@ # erp10.syn1.${EMPRESA}`)
try {
  sal('entrar', !!(await erp10.asegurarToken()))
  const e = await erp10.empresaAbierta(); sal('pruebas', e.pruebas)
  let filas: Record<string, unknown>[] = []; let ejercicio = 0; const actividad = 1
  for (const año of [new Date().getFullYear(), 2022, 2018]) { filas = (await erp10.emitidasEstimacion({ ejercicio: año, actividad, top: 5 })).filter((f) => String(f.NumeroFactura ?? '').trim()); if (filas.length) { ejercicio = año; break } }
  sal('emitidas_leidas', filas.length); sal('ejercicio', ejercicio)
  const cents = (v: unknown) => Math.round(Number(v ?? 0) * 100)
  const lista: LeidaLibro[] = filas.map((f, i) => {
    const c = contenidoDeErp10(f)
    return { id: `p${i}`, entryId: null, serie: '1', numero: c.numero, fecha: c.fecha, nif: c.nif, nombre: c.nombre, grupo: c.grupos[0]?.grupo ?? null,
      iva: c.ivas, retencion: c.retencion, base: c.ivas.reduce((s, x) => s + x.base, 0), cuotas: c.ivas.reduce((s, x) => s + x.cuota, 0), total: cents(f.Total), descripcion: '', pdf: null }
  })
  const falsa: LeidaLibro = { ...(lista[0] ?? { id: 'x', entryId: null, serie: '1', fecha: `${ejercicio}-01-01`, nif: '', nombre: '', grupo: null, iva: [], retencion: null, base: 0, cuotas: 0, total: 0, descripcion: '', pdf: null }), id: 'falsa', numero: 'SYN1-NO-EXISTE' }
  const rs = await buscarNumeros(erp10, [...lista, falsa], { actividad })
  const buenas = rs.slice(0, lista.length)
  sal('encontradas', buenas.filter((r) => r.estado === 'encontrada').length)
  sal('numero_igual', buenas.filter((r, i) => r.vinculo?.numero === Number(filas[i].Numero)).length)
  sal('huellas_iguales', buenas.filter((r) => r.vinculo?.huellaSumied && r.vinculo.huellaSumied === r.vinculo.huellaErp10).length)
  sal('falsa.no_esta', rs[rs.length - 1].estado === 'no_esta')
  sal('fallos', rs.filter((r) => r.estado === 'fallo').length)
} catch (err) {
  console.log(`@@ error 1`); console.log(err instanceof Error ? err.message.replace(/\d{6,}/g, '#') : 'error')
  process.exit(1)
}

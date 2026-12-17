// scripts/conta/erp10/prueba-api1-99999.ts
//
// API1 (17/12) · La salida de las emitidas por la API, con el MISMO código que usa la función (ClienteErp10 + mandarUna), contra la
// EMPRESA DE PRUEBAS del despacho (99999, fijada aquí, no en el secreto). Dos facturas inventadas (que no son de nadie): la primera
// se manda dos veces (la segunda debe salir «ya estaba», sin repetirse) y la segunda lleva PDF. Sin «escribir: si» Y «confirmar: 99999»
// no escribe nada. La salida son solo recuentos (scripts/conta/salida-segura.mjs).
//   ERP10_PRUEBAS='{…}' ESCRIBIR=si CONFIRMAR=99999 npx tsx scripts/conta/erp10/prueba-api1-99999.ts

import { ClienteErp10 } from '../../../supabase/functions/_shared/erp10Cliente.ts'
import { mandarUna, base64 } from '../../../supabase/functions/_shared/erp10LibroApi.ts'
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
const factura = (n: number, pdf: string | null): LeidaLibro => ({
  id: `prueba-${n}`, entryId: null, serie: '1', numero: `API1-${sello}-${n}`, fecha: hoy, nif: '00000000T', nombre: 'CLIENTE DE PRUEBA SUMIED', grupo: '01',
  iva: [{ pct: 21, base: 10000, cuota: 2100 }], retencion: { base: 10000, pct: 15, cuota: 1500 }, base: 10000, cuotas: 2100, total: 10600,
  descripcion: 'Prueba de Sumied (API1)', pdf,
})
const pdf = new TextEncoder().encode('%PDF-1.1\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF')

console.log(`@@ # erp10.api1.${EMPRESA}`)
try {
  sal('entrar', !!(await erp10.asegurarToken()))
  const e = await erp10.empresaAbierta(); sal('pruebas', e.pruebas)
  if (!ESCRIBE) { sal('solo_lectura', 1); process.exit(0) }
  const o = { actividad: 1, empresa: Number(EMPRESA) }
  const a = factura(1, null), b = factura(2, 'x.pdf')
  const r1 = await mandarUna(erp10, a, { ...o, pdf: async () => null })
  sal('f1.escrita', r1.r.estado === 'escrita'); sal('f1.entro', r1.entro); sal('f1.numero', r1.r.numeroErp10 ?? 0)
  const r2 = await mandarUna(erp10, a, { ...o, pdf: async () => null })
  sal('f1bis.ya_estaba', r2.r.estado === 'ya_estaba'); sal('f1bis.numero_igual', r2.r.numeroErp10 === r1.r.numeroErp10)
  const r3 = await mandarUna(erp10, b, { ...o, pdf: async () => pdf })
  sal('f2.escrita', r3.r.estado === 'escrita'); sal('f2.numero', r3.r.numeroErp10 ?? 0); sal('f2.numero_es_siguiente', (r3.r.numeroErp10 ?? 0) === (r1.r.numeroErp10 ?? 0) + 1)
  sal('f2.pdf_subido', r3.r.pdf === 'subido')
  // ¿Cómo contesta getfile con y sin PDF? (para saber qué facturas no tienen el suyo)
  const g1 = await erp10.pdfEmitidaEstimacion(Number(hoy.slice(0, 4)), o.actividad, r1.r.numeroErp10 ?? 0)
  const g2 = await erp10.pdfEmitidaEstimacion(Number(hoy.slice(0, 4)), o.actividad, r3.r.numeroErp10 ?? 0)
  sal('getfile.sin_pdf.http', g1.status); sal('getfile.sin_pdf.bytes', g1.bytes); if (g1.motivo) sal('getfile.sin_pdf.motivo', g1.motivo.length)
  sal('getfile.con_pdf.http', g2.status); sal('getfile.con_pdf.bytes', g2.bytes)
  // ¿Hasta qué tamaño admite ERP10 el PDF? (el real de Anny pesa unos 3,9 MB). Se sube a la factura f2 con relleno inventado.
  const relleno = (mb: number) => { const b = new Uint8Array(Math.floor(mb * 1024 * 1024)); b.set(pdf); for (let i = pdf.length; i < b.length; i++) b[i] = 32 + (i * 7919 % 90); return b }
  for (const mb of [0.5, 1, 2, 4]) {
    const k = `peso.${Math.round(mb * 1024)}kb`
    const t = Date.now()
    const s = await erp10.subirPdfEmitidaEstimacion({ Ejercicio: Number(hoy.slice(0, 4)), Empresa: o.empresa, Actividad: o.actividad, Numero: r3.r.numeroErp10 ?? 0, NombreArchivo: `PESO-${mb}.pdf`, Archivo: base64(relleno(mb)) })
    sal(`${k}.http`, s.status); sal(`${k}.segundos`, Math.round((Date.now() - t) / 1000)); if (s.motivo) sal(`${k}.motivo_largo`, s.motivo.length)
    const g = await erp10.pdfEmitidaEstimacion(Number(hoy.slice(0, 4)), o.actividad, r3.r.numeroErp10 ?? 0); sal(`${k}.getfile_http`, g.status); sal(`${k}.getfile_bytes`, g.bytes)
  }
  for (const [n, r] of [['f1', r1.r], ['f2', r3.r]] as const) if (r.motivo) sal(`${n}.con_motivo`, r.motivo.length)
  process.exit(r1.r.estado === 'escrita' && r2.r.estado === 'ya_estaba' && r3.r.estado === 'escrita' ? 0 : 1)
} catch (err) {
  sal('fallo', 1); sal(err instanceof Error && err.name === 'FrenoErp10' ? 'fallo.freno' : 'fallo.otro', 1)
  process.exit(1)
}

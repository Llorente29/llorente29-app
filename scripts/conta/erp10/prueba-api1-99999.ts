// scripts/conta/erp10/prueba-api1-99999.ts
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
  if (r1.r.motivo) { const h = /\((\d{3})\)|contesta (\d{3})/.exec(r1.r.motivo); if (h) sal('f1.http', Number(h[1] ?? h[2])) }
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
  // El caso real (17/12): un PDF de unos 4 MB con la imagen en bruto, sin comprimir. Armado a mano (sin jsPDF): 4 MB de píxeles.
  const enBruto = (mb: number) => {
    const px = new Uint8Array(Math.floor(mb * 1024 * 1024)); for (let i = 0; i < px.length; i += 3) { px[i] = 14; px[i + 1] = 34 + ((i / 3000) % 5); px[i + 2] = 64 }
    const t = (x: string) => new TextEncoder().encode(x)
    const partes: Uint8Array[] = [t('%PDF-1.3\n%\xba\xdf\xac\xe0\n')]; const pos: number[] = []; let n = partes[0].length
    const obj = (num: number, ...cuerpo: Uint8Array[]) => { pos[num] = n; const p = [t(`${num} 0 obj\n`), ...cuerpo, t('\nendobj\n')]; for (const x of p) { partes.push(x); n += x.length } }
    obj(1, t('<</Type /Catalog /Pages 2 0 R>>')); obj(2, t('<</Type /Pages /Kids [3 0 R] /Count 1>>'))
    obj(3, t('<</Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Contents 4 0 R /Resources <</XObject <</I 5 0 R>>>>>>'))
    const c = 'q 100 0 0 100 10 10 cm /I Do Q'; obj(4, t(`<<\n/Length ${c.length}\n>>\nstream\n${c}\nendstream`))
    obj(5, t(`<<\n/Type /XObject\n/Subtype /Image\n/Width 1000\n/Height ${Math.floor(px.length / 3000)}\n/ColorSpace /DeviceRGB\n/BitsPerComponent 8\n/Length ${px.length}\n>>\nstream\n`), px, t('\nendstream'))
    const xr = n; let x = `xref\n0 6\n0000000000 65535 f \n`; for (let k = 1; k <= 5; k++) x += `${String(pos[k]).padStart(10, '0')} 00000 n \n`
    partes.push(t(`${x}trailer\n<<\n/Size 6\n/Root 1 0 R\n>>\nstartxref\n${xr}\n%%EOF\n`))
    const r = new Uint8Array(partes.reduce((a, p) => a + p.length, 0)); let o2 = 0; for (const p of partes) { r.set(p, o2); o2 += p.length } return r
  }
  const grande = enBruto(4); sal('grande.mb', Math.round(grande.length / 1048576))
  const c = factura(3, 'g.pdf')
  const r4 = await mandarUna(erp10, c, { ...o, pdf: async () => grande })
  sal('f3.escrita', r4.r.estado === 'escrita'); sal('f3.pdf_subido', r4.r.pdf === 'subido'); if (r4.r.motivo) sal('f3.con_motivo', r4.r.motivo.length)
  const g3 = await erp10.pdfEmitidaEstimacion(Number(hoy.slice(0, 4)), o.actividad, r4.r.numeroErp10 ?? 0); sal('f3.getfile_http', g3.status)
  // «Reintentar PDFs»: f1 no tiene PDF → lo sube; la segunda vez ya lo tiene; f3 ya lo tenía.
  const p1 = await reintentarPdf(erp10, { numero: a.numero, fecha: a.fecha }, { ...o, pdf: async () => pdf })
  sal('reint.f1.subido', p1.pdf === 'subido')
  const p1b = await reintentarPdf(erp10, { numero: a.numero, fecha: a.fecha }, { ...o, pdf: async () => pdf })
  sal('reint.f1bis.ya_estaba', p1b.pdf === 'ya_estaba')
  const p3 = await reintentarPdf(erp10, { numero: c.numero, fecha: c.fecha }, { ...o, pdf: async () => grande })
  sal('reint.f3.ya_estaba', p3.pdf === 'ya_estaba')
  for (const [n, r] of [['f1', r1.r], ['f2', r3.r]] as const) if (r.motivo) sal(`${n}.con_motivo`, r.motivo.length)
  process.exit(r1.r.estado === 'escrita' && r2.r.estado === 'ya_estaba' && r3.r.estado === 'escrita' && r4.r.pdf === 'subido' && p1.pdf === 'subido' && p1b.pdf === 'ya_estaba' && p3.pdf === 'ya_estaba' ? 0 : 1)
} catch (err) {
  sal('fallo', 1); { const st = (err as { status?: number })?.status; if (typeof st === 'number') sal('fallo.http', st) } sal(err instanceof Error && err.name === 'FrenoErp10' ? 'fallo.freno' : 'fallo.otro', 1)
  process.exit(1)
}

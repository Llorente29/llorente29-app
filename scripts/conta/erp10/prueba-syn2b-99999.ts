// scripts/conta/erp10/prueba-syn2b-99999.ts
//
// SYN2b y SYN3 (18/12) · Recibidas de estimación a ERP10 por la API, y el cambio (PUT) de lo que ya está allí. Tres partes:
//   0 · El Swagger de apiCON (GET público): qué rutas de estimación hay y con qué método, y los campos de FacturaRecibida.
//   1 · SOLO LECTURA de una empresa (LEER_EMPRESA): cómo guarda ERP10 sus recibidas según su TipoFactura (1 normal, 5
//       intracomunitaria, 7 inversión del sujeto pasivo, y una sin I.V.A.), el Numero más alto por actividad, y dos emitidas por
//       su Numero (LEER_EMITIDAS, p. ej. «668,669»). Nada se escribe en esa empresa: su cliente no tiene «escribir».
//   2 · EN LA EMPRESA DE PRUEBAS (99999, fijada aquí), solo con «escribir: si» Y «confirmar: 99999»: recibidas inventadas (alta,
//       lectura de vuelta, PDF, un Numero ya usado) y el PUT de una recibida y de una emitida (con PDF antes y después).
// La salida son solo recuentos, importes en céntimos y nombres de campo (scripts/conta/salida-segura.mjs).
//   ERP10_PRUEBAS='{…}' LEER_EMPRESA=… LEER_EMITIDAS=668,669 ESCRIBIR=si CONFIRMAR=99999 npx tsx scripts/conta/erp10/prueba-syn2b-99999.ts

import { ClienteErp10 } from '../../../supabase/functions/_shared/erp10Cliente.ts'

const EMPRESA = '99999'
const ESCRIBE = process.env.ESCRIBIR === 'si' && process.env.CONFIRMAR === EMPRESA
const LEER = String(process.env.LEER_EMPRESA ?? '').trim()
const NIF = String(process.env.LEER_NIF ?? '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12)
const RECIBIDAS = (() => { const m = /^(\d+)-(\d+)$/.exec(String(process.env.LEER_RECIBIDAS ?? '').trim()); if (!m) return [] as number[]; const a = Number(m[1]); const b = Math.min(Number(m[2]), a + 19); return Array.from({ length: Math.max(0, b - a + 1) }, (_, i) => a + i) })()
const EMITIDAS = String(process.env.LEER_EMITIDAS ?? '').split(',').map((x) => Number(x.trim())).filter((n) => Number.isInteger(n) && n > 0).slice(0, 4)
const EJ = Number(process.env.EJERCICIO || new Date().getUTCFullYear())
const k = JSON.parse(process.env.ERP10_PRUEBAS || '{}') as Record<string, string>
for (const c of ['client_id', 'client_secret', 'username', 'password', 'nombre_bd']) if (!k[c]) { console.log(`@@ secreto.falta.${c} 1`); process.exit(1) }
const sal = (clave: string, valor: number | boolean) => console.log(`@@ ${clave.slice(0, 48)} ${typeof valor === 'boolean' ? (valor ? 1 : 0) : Math.round(valor)}`)
const claves = { client_id: k.client_id, client_secret: k.client_secret, username: k.username, password: k.password }
const almacen = { leer: async () => null, guardar: async () => {}, caida: async () => {} }
const cliente = (cod: string, escribir: boolean) => new ClienteErp10({
  // `pruebas: true` solo para que el NIF distinto no pare la lectura: el cliente de la lectura NO escribe (escribir: false).
  base: 'https://apicon.diezsoftware.com', nombreBd: k.nombre_bd, claves, lista: [{ companyId: 'x', codEmpresa: cod, nif: 'B00000000', pruebas: true }],
  codEmpresa: cod, almacen, escribir, pausaMs: 100,
})
const fallo = (err: unknown, pre: string) => {
  sal(`${pre}.fallo`, 1); const st = (err as { status?: number })?.status; if (typeof st === 'number') sal(`${pre}.fallo.http`, st)
  sal(err instanceof Error && err.name === 'FrenoErp10' ? `${pre}.fallo.freno` : `${pre}.fallo.otro`, 1)
}
const campo = (s: string) => s.toLowerCase().replace(/[^a-z0-9_]/g, '_').slice(0, 30)
/** Cada campo con valor de una fila: número → en céntimos (×100), sí/no → 1/0, texto → 1 (solo que lo tiene; el texto no sale). */
function volcar(pre: string, f: Record<string, unknown>) {
  for (const [c, v] of Object.entries(f).sort()) {
    if (v === null || v === undefined || v === '' || v === 0 || v === false) continue
    if (typeof v === 'boolean') sal(`${pre}.${campo(c)}`, 1)
    else if (typeof v === 'number') sal(`${pre}.${campo(c)}`, v * 100)
    else if (typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v.trim()) && v.trim().length < 12) sal(`${pre}.${campo(c)}.num`, Number(v) * 100)
    else sal(`${pre}.${campo(c)}.txt`, 1)
  }
}

let bien = true
/** El país que ERP10 guarda en sus intracomunitarias de Francia (leído en la parte 1), para la de prueba de la 99999. */
let paisFr: string | null = null

// ── 0 · El Swagger ────────────────────────────────────────────────────────────────────────────────────────────────
console.log('@@ # syn2b.swagger')
try {
  const r = await fetch('https://apicon.diezsoftware.com/swagger/docs/v1', { signal: AbortSignal.timeout(30_000) })
  sal('sw.http', r.status)
  const d = await r.json() as { paths?: Record<string, Record<string, unknown>>; definitions?: Record<string, { properties?: Record<string, unknown>; required?: string[] }> }
  const bit: Record<string, number> = { get: 1, post: 2, put: 4, delete: 8 }
  for (const [p, v] of Object.entries(d.paths ?? {})) {
    if (!/estimacion|\/api\/otros/i.test(p)) continue
    const k2 = p.replace(/^\/api\//, '').replace(/facturasestimaciones/i, 'fe').replace(/[{}]/g, '').replace(/\//g, '.').toLowerCase().replace(/[^a-z0-9_.]/g, '_')
    sal(`sw.${k2}`.slice(0, 48), Object.keys(v).reduce((s, m) => s + (bit[m] ?? 0), 0))
  }
  // Los parámetros de los cambios y de los getfile: nombre, dónde van y el esquema del cuerpo.
  const cortos: Record<string, string> = { 'update/emitida': 'upd_emi', 'update/recibida': 'upd_rec', 'recibida/getfile': 'gf_rec', 'emitida/getfile': 'gf_emi' }
  for (const [p, v] of Object.entries(d.paths ?? {})) {
    const corto = Object.entries(cortos).find(([k3]) => p.toLowerCase().includes(`facturasestimaciones/${k3}`))?.[1]
    if (!corto) continue
    for (const [m, op] of Object.entries(v)) {
      const pars = (op as { parameters?: { name?: string; in?: string; schema?: { $ref?: string } }[] }).parameters ?? []
      pars.forEach((x, i) => {
        sal(`sw.par.${corto}.${m}.${i}.${campo(String(x.name ?? 'x'))}.${campo(String(x.in ?? 'x'))}`, 1)
        if (x.schema?.$ref) sal(`sw.par.${corto}.${m}.${i}.ref.${campo(x.schema.$ref.split('/').pop() ?? '')}`, 1)
      })
      if (corto === 'gf_rec') sal(`sw.par.gf_rec.ruta.${p.split('/').filter((y) => y.startsWith('{')).map((y) => y.slice(1, 3).toLowerCase()).join('_')}`, 1)
    }
  }
  // 18/12 · Los modelos de subir un PDF (llevan NombreArchivo): el largo máximo de cada campo.
  for (const [def, x] of Object.entries(d.definitions ?? {})) {
    if (!x.properties || !('NombreArchivo' in x.properties)) continue
    for (const [p, v] of Object.entries(x.properties)) { const m = (v as { maxLength?: number }).maxLength; sal(`sw.up.${campo(def).slice(0, 18)}.${campo(p).slice(0, 16)}`, typeof m === 'number' ? m : 0) }
  }
  for (const def of ['FacturaRecibida', 'FacturaEmitida']) {
    const x = d.definitions?.[def]
    const pre = def === 'FacturaRecibida' ? 'sw.rec' : 'sw.emi'
    sal(`${pre}.n`, Object.keys(x?.properties ?? {}).length)
    if (def === 'FacturaRecibida') for (const p of Object.keys(x?.properties ?? {})) sal(`${pre}.${campo(p)}`, 1)
    for (const p of x?.required ?? []) sal(`${pre}.req.${campo(p)}`, 1)
    for (const [p, v] of Object.entries(x?.properties ?? {})) { const m = (v as { maxLength?: number }).maxLength; if (typeof m === 'number') sal(`${pre}.max.${campo(p)}`, m) }
  }
} catch (err) { fallo(err, 'swagger') }

// ── 1 · Cómo guarda ERP10 sus recibidas (solo lectura) ────────────────────────────────────────────────────────────
if (LEER && /^\d{1,6}$/.test(LEER)) {
  console.log('@@ # syn2b.lectura')
  try {
    const l = cliente(LEER, false)
    sal('entrar', !!(await l.asegurarToken()))
    const filas = await l.todas<Record<string, unknown>>(`/api/facturasestimaciones/recibidas?$filter=${encodeURIComponent(`Ejercicio eq ${EJ}`)}`)
    sal('r.n', filas.length)
    const porAct = new Map<number, number>()
    for (const f of filas) porAct.set(Number(f.Actividad), Math.max(porAct.get(Number(f.Actividad)) ?? 0, Number(f.Numero) || 0))
    for (const [a, n] of porAct) { sal(`r.a${a}.max_numero`, n); sal(`r.a${a}.n`, filas.filter((f) => Number(f.Actividad) === a).length) }
    // Un ejemplo de cada clase (el de Numero más alto), con todos sus campos con valor.
    const clases: [string, (f: Record<string, unknown>) => boolean][] = [
      ['tf1', (f) => Number(f.TipoFactura) === 1 && Number(f.Cuota1 ?? 0) !== 0],
      ['tf5', (f) => Number(f.TipoFactura) === 5],
      ['tf7', (f) => Number(f.TipoFactura) === 7],
      ['sin_iva', (f) => Number(f.Cuota1 ?? 0) === 0 && Number(f.Base1 ?? 0) !== 0 && Number(f.TipoFactura) !== 5 && Number(f.TipoFactura) !== 7],
    ]
    for (const [nombre, es] of clases) {
      const xs = filas.filter(es).sort((a, b) => Number(b.Numero) - Number(a.Numero))
      sal(`r.${nombre}.n`, xs.length)
      if (xs[0]) volcar(`r.${nombre}`, xs[0])
    }
    // El país que guarda ERP10, por el prefijo del N.I.F. del proveedor (dos letras; «nn» si empieza por cifra): cuántas de cada.
    const pais = new Map<string, number>()
    for (const f of filas) {
      const cif = String(f.CifProveedor ?? '').trim().toUpperCase(); const pre = /^[A-Z]{2}/.test(cif) && !/^[A-Z]\d/.test(cif) ? cif.slice(0, 2).toLowerCase() : 'nn'
      const p = String(f.Pais ?? '').trim().toLowerCase().replace(/[^a-z0-9]/g, '_').slice(0, 12) || 'vacio'
      const kk = `r.pais.tf${Number(f.TipoFactura) || 0}.${pre}.${p}`; pais.set(kk, (pais.get(kk) ?? 0) + 1)
    }
    for (const [kk, n] of pais) sal(kk, n)
    paisFr = String(filas.find((f) => /^FR/i.test(String(f.CifProveedor ?? '')) && String(f.Pais ?? '').trim())?.Pais ?? '').trim() || null
    sal('r.pais_fr_leido', !!paisFr)
    // 18/12 · Números de factura largos (Glovo, 26 letras): cuántas recibidas tiene ERP10 de cada largo de NumeroFactura, en
    // este ejercicio y los dos anteriores, y las del N.I.F. de LEER_NIF (largo y si son solo cifras).
    if (NIF) for (const ej of [EJ, EJ - 1, EJ - 2]) {
      const fs = ej === EJ ? filas : await l.todas<Record<string, unknown>>(`/api/facturasestimaciones/recibidas?$filter=${encodeURIComponent(`Ejercicio eq ${ej}`)}`)
      const h = new Map<number, number>()
      for (const f of fs) { const n = String(f.NumeroFactura ?? '').trim().length; h.set(n, (h.get(n) ?? 0) + 1) }
      for (const [n, c] of h) sal(`largo.${ej}.l${n}`, c)
      if (NIF) for (const f of fs.filter((x) => String(x.CifProveedor ?? '').toUpperCase().includes(NIF))) {
        const nf = String(f.NumeroFactura ?? '').trim()
        sal(`nif.${ej}.n${Number(f.Numero)}.largo`, nf.length); sal(`nif.${ej}.n${Number(f.Numero)}.cifras`, /^\d+$/.test(nf))
        sal(`nif.${ej}.n${Number(f.Numero)}.fecha`, Number(String(f.Fecha ?? '').slice(0, 10).replaceAll('-', '')))
      }
    }
    // Lo que tienen TODAS las recibidas en los campos de marca: cuántas con cada valor.
    for (const c of ['TipoFactura', 'Clave340', 'IncluirEn347', 'No303', 'FacturaPagada', 'TipoRetencion']) {
      const h = new Map<string, number>()
      for (const f of filas) { const v = f[c]; const x = typeof v === 'boolean' ? (v ? '1' : '0') : v == null || v === '' ? 'vacio' : String(Number(v)); h.set(x, (h.get(x) ?? 0) + 1) }
      for (const [x, n] of h) sal(`r.todas.${campo(c)}.${x.replace('-', 'm').replace('.', '_')}`, n)
    }
    // 18/12 · Las recibidas pedidas (LEER_RECIBIDAS «76-82»), de la actividad 2: sus importes, su tipo y su PDF; y las sumas del
    // 4T de todas las recibidas de la actividad 2 por TipoFactura (bases y cuotas), para cuadrarlas con los libros de Sumied.
    for (const n of RECIBIDAS) {
      const f = filas.find((x) => Number(x.Actividad) === 2 && Number(x.Numero) === n)
      sal(`rc${n}.esta`, !!f)
      if (!f) continue
      for (const c of ['Base1', 'Cuota1', 'Base2', 'Cuota2', 'TotalBases', 'TotalCuota', 'Total', 'CuotaRetencion', 'TipoFactura', 'Clave340', 'Iva1', 'CodigoProveedor']) if (Number(f[c] ?? 0)) sal(`rc${n}.${campo(c)}`, Number(f[c]) * 100)
      sal(`rc${n}.fecha`, Number(String(f.Fecha ?? '').replace(/\D/g, '').slice(0, 8)))
      sal(`rc${n}.nf_largo`, String(f.NumeroFactura ?? '').trim().length)
      try { const g = await l.pdfRecibidaEstimacion(EJ, 2, n, Number(LEER)); sal(`rc${n}.pdf.http`, g.status); sal(`rc${n}.pdf.grande`, g.bytes > 1000) } catch (err) { fallo(err, `rc${n}.pdf`) }
    }
    if (RECIBIDAS.length) {
      const t4 = filas.filter((x) => Number(x.Actividad) === 2 && String(x.Fecha ?? '').replace(/\D/g, '').slice(4, 6) >= '10')
      sal('t4.n', t4.length)
      const sum = new Map<string, number>()
      for (const f of t4) { const t = Number(f.TipoFactura) || 0; for (const c of ['TotalBases', 'TotalCuota', 'Total', 'CuotaRetencion']) sum.set(`t4.tf${t}.${campo(c)}`, (sum.get(`t4.tf${t}.${campo(c)}`) ?? 0) + Math.round(Number(f[c] ?? 0) * 100)); sum.set(`t4.tf${t}.n`, (sum.get(`t4.tf${t}.n`) ?? 0) + 1) }
      for (const [kk, v] of sum) sal(kk, v)
    }
    // Las emitidas pedidas, por su Numero (todas sus actividades).
    for (const n of EMITIDAS) {
      const es = await l.todas<Record<string, unknown>>(`/api/facturasestimaciones/emitidas?$filter=${encodeURIComponent(`Ejercicio eq ${EJ} and Numero eq ${n}`)}`)
      sal(`e${n}.n`, es.length)
      if (es[0]) {
        volcar(`e${n}`, es[0])
        const g = await l.pdfEmitidaEstimacion(EJ, Number(es[0].Actividad), n); sal(`e${n}.pdf.http`, g.status)
      }
    }
    const og = await l.todas<Record<string, unknown>>(`/api/otros/gastos?$filter=${encodeURIComponent(`Ejercicio eq ${EJ}`)}`)
    sal('og.n', og.length)
    if (og.length) volcar('og.ej', og.sort((a, b) => Number(b.Numero) - Number(a.Numero))[0])
  } catch (err) { fallo(err, 'lectura'); bien = false }
}

// ── 2 · En la 99999 ─────────────────────────────────────────────────────────────────────────────────────────────────
console.log(`@@ # syn2b.escritura.${EMPRESA}`)
try {
  const erp10 = cliente(EMPRESA, ESCRIBE)
  sal('entrar', !!(await erp10.asegurarToken()))
  const e = await erp10.empresaAbierta(); sal('pruebas', e.pruebas)
  if (!ESCRIBE) { sal('solo_lectura', 1); process.exit(bien ? 0 : 1) }
  const { escritura } = await import('./prueba-syn2b-escritura.ts')
  bien = (await escritura(erp10, { empresa: Number(EMPRESA), sal, volcar, paisFr })) && bien
  process.exit(bien ? 0 : 1)
} catch (err) {
  fallo(err, 'escritura')
  process.exit(1)
}

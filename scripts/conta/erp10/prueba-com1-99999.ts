// scripts/conta/erp10/prueba-com1-99999.ts
//
// COM1 (24/12) · Las compras de ERP10 cuyos grupos de gasto no suman la base. SOLO LECTURA (GET), sin importes, NIF ni textos: el
// repositorio es público. De cada código de LEER_EMPRESA (varios, con coma) y ejercicio:
//   · cuántas recibidas suman la base, y de las que no: en qué grupos van (códigos), a qué es igual cada grupo (la base, la cuota, el
//     recargo, un trozo) y a qué la suma (base + I.V.A., + recargo, el total…), con su TipoFactura y sus marcas;
//   · si vende con I.V.A. (emitidas con cuota) y el catálogo de grupos de gasto de ERP10: cuáles no computan (LEER_EMITIDAS=catalogo, solo eso).
// VEN1 (26/12) · LEER_EMITIDAS=ventas: lo mismo de las EMITIDAS (en qué grupos van las que no suman la base) y el catálogo de grupos de ingresos:
// los que no computan y el 06 «I.V.A. devengado».
//   ERP10_PRUEBAS='{…}' LEER_EMPRESA=1522,1370 [LEER_EMITIDAS=catalogo] [EJERCICIOS=2025,2026] npx tsx scripts/conta/erp10/prueba-com1-99999.ts

import { ClienteErp10 } from '../../../supabase/functions/_shared/erp10Cliente.ts'

const CODIGOS = String(process.env.LEER_EMPRESA ?? '').split(',').map((x) => x.trim()).filter((x) => /^\d{1,6}$/.test(x))
const EJS = String(process.env.EJERCICIOS || '2025,2026').split(',').map(Number).filter((x) => x >= 2000 && x <= 2100)
/** LEER_EMITIDAS=catalogo: solo los grupos de gasto de cada empresa. */
const SOLO_CATALOGO = process.env.LEER_EMITIDAS === 'catalogo'
const VENTAS = process.env.LEER_EMITIDAS === 'ventas'
/** La puerta (salida-segura.mjs) solo deja pasar claves y enteros. */
const sal = (clave: string, valor: number) => console.log(`@@ ${clave.toLowerCase().replace(/[^a-z0-9_.]/g, '_')} ${Math.trunc(valor)}`)

type Fila = Record<string, unknown>
const num = (v: unknown) => (typeof v === 'boolean' ? (v ? 1 : 0) : typeof v === 'number' ? v : Number(String(v ?? '').replace(',', '.')) || 0)
const c = (v: unknown) => Math.round(num(v) * 100)
const suma = (f: Fila, campo: string, n: number) => Array.from({ length: n }, (_, i) => c(f[`${campo}${i + 1}`])).reduce((a, b) => a + b, 0)

if (!CODIGOS.length) { console.log('@@ falta.leer_empresa 1'); process.exit(1) }
const k = JSON.parse(process.env.ERP10_PRUEBAS || '{}') as Record<string, string>
for (const x of ['client_id', 'client_secret', 'username', 'password', 'nombre_bd']) if (!k[x]) { console.log(`@@ secreto.falta.${x} 1`); process.exit(1) }

for (const cod of CODIGOS) {
  const l = new ClienteErp10({
    base: 'https://apicon.diezsoftware.com', nombreBd: k.nombre_bd,
    claves: { client_id: k.client_id, client_secret: k.client_secret, username: k.username, password: k.password },
    lista: [], codEmpresa: cod, alta: true, almacen: { leer: async () => null, guardar: async () => {}, caida: async () => {} }, escribir: false, pausaMs: 100,
  })
  const leer = async (ruta: string): Promise<Fila[]> => {
    for (let i = 1; ; i++) try { return await l.todas<Fila>(ruta) } catch (e) { if (i >= 3) throw e; await new Promise((r) => setTimeout(r, 4000 * i)) }
  }
  const cuenta = new Map<string, number>()
  const uno = (x: string, n = 1) => cuenta.set(x, (cuenta.get(x) ?? 0) + n)
  const fallo = (donde: string, e: unknown) => sal(`c${cod}.${donde}.fallo_http`, Number((e as { status?: number })?.status ?? 0))
  try { await l.asegurarToken() } catch (e) { fallo('abrir', e); continue }
  if (VENTAS) {
    try {
      for (const g of await leer('/api/grupoingresos?$orderby=Clave')) {
        const n = num(String(g.Clave ?? '').trim())
        if (num(g.NoDeducible) || n === 6) for (const [x, v] of Object.entries(g)) if (typeof v === 'boolean' || typeof v === 'number') sal(`c${cod}.ing.g${n}.${x}`.slice(0, 48), num(v))
        if (n === 6) sal(`c${cod}.ing.g6.habla_de_iva`, /iva|i\.v\.a/i.test(String(g.Descripcion ?? '')) ? 1 : 0)
      }
    } catch (e) { fallo('ingresos', e) }
    for (const ej of EJS) try {
      for (const f of await leer(`/api/facturasestimaciones/emitidas?$filter=${encodeURIComponent(`Ejercicio eq ${ej}`)}&$orderby=Numero`)) {
        const base = suma(f, 'Base', 4), iva = suma(f, 'Cuota', 4), rec = suma(f, 'CuotaRecargo', 4)
        const gs = [1, 2, 3, 4, 5].map((i) => ({ g: Math.trunc(num(f[i === 1 ? 'GrupoIngresos' : `GrupoIngresos${i}`])), imp: c(f[`ImporteIngreso${i}`]) })).filter((x) => x.g && x.imp)
        const s = gs.reduce((a, x) => a + x.imp, 0)
        const que = (x: number) => (x === base ? 'b' : x === iva + rec ? 'i' : x === base + iva + rec ? 't' : 'x')
        const m = `c${cod}.y${ej}.v`
        uno(`${m}.${iva + rec !== 0 ? 'con_iva' : 'sin_iva'}.${s === base ? 'suma_base' : s === base + iva + rec ? 'suma_biva' : s === 0 ? 'sin_grupos' : 'otra'}`)
        if (s !== base || gs.some((x) => x.g === 6)) uno(`${m}.n${Math.trunc(num(f.Numero))}.${gs.map((x) => `${x.g}${que(x.imp)}`).join('_')}.tf${Math.trunc(num(f.TipoFactura))}`)
      }
    } catch (e) { fallo(`y${ej}`, e) }
    for (const [x, n] of [...cuenta].sort()) sal(x, n)
    continue
  }
  // El catálogo de grupos de gasto: los campos que no son texto (si computa, casilla…), por código.
  try {
    const gs = await leer('/api/grupogastos')
    uno(`c${cod}.cat.n`, gs.length)
    // Los que ERP10 marca «No deducible», y el 19 (I.V.A. soportado) aunque no lo esté: 1 = no deducible, 0 = sí va al gasto.
    for (const g of gs) {
      const clave = String(g.Clave ?? '').trim()
      if (num(g.NoDeducible) || clave === '019' || clave === '19') sal(`c${cod}.cat.g${num(clave)}.tipo${num(g.TipoOficial)}.no_deducible`, num(g.NoDeducible))
    }
  } catch (e) { fallo('grupos', e) }
  // Sus actividades (régimen de I.V.A., recargo…): lo que no es texto, y los textos solo por su largo.
  try {
    for (const a of await leer('/api/actividades?$orderby=Codigo')) for (const [x, v] of Object.entries(a)) {
      if (/^(codigo|epigrafe|nombre|descrip|direcc|calle|telef|poblac|cp|cod.*post|provin|refer|obser)/i.test(x) || v == null || v === '' || v === 0 || v === false) continue
      if (typeof v === 'boolean' || (typeof v === 'number' && Number.isInteger(v)) || /^\s*\d{1,3}\s*$/.test(String(v)) || /fecha/i.test(x)) sal(`c${cod}.act${num(a.Codigo)}.${x}`.slice(0, 48), num(v))
    }
  } catch (e) { fallo('actividades', e) }
  if (SOLO_CATALOGO) { for (const [x, n] of [...cuenta].sort()) sal(x, n); continue }
  for (const ej of EJS) {
    const filtro = `$filter=${encodeURIComponent(`Ejercicio eq ${ej}`)}&$orderby=Numero`
    const p = `c${cod}.y${ej}`
    try {
      for (const f of await leer(`/api/facturasestimaciones/emitidas?${filtro}`)) uno(`${p}.vende.${suma(f, 'Cuota', 4) !== 0 ? 'con_iva' : 'sin_iva'}`)
      for (const f of await leer(`/api/facturasestimaciones/recibidas?${filtro}`)) {
        const base = suma(f, 'Base', 4), iva = suma(f, 'Cuota', 4), rec = suma(f, 'CuotaRecargo', 4), tot = c(f.Total)
        const gs = [1, 2, 3, 4, 5].map((i) => ({ g: Math.trunc(num(f[i === 1 ? 'GrupoGastos' : `GrupoGastos${i}`])), imp: c(f[`ImporteGasto${i}`]) })).filter((x) => x.g && x.imp)
        const s = gs.reduce((a, x) => a + x.imp, 0)
        // Las marcas enteras de la factura, por trimestre y actividad, según lleve o no el I.V.A. al gasto (grupo 19).
        const al = gs.some((x) => x.g === 19) ? 'g19' : 'no19'
        const q = Math.floor((Math.floor(num(f.Fecha) / 100) % 100 - 1) / 3) + 1
        uno(`${p}.marca.${al}.t${q}.act${num(f.Actividad)}`)
        for (const [x, v] of Object.entries(f)) if ((typeof v === 'boolean' && v) || (typeof v === 'number' && Number.isInteger(v) && v !== 0 && Math.abs(v) < 100 && !/base|cuota|import|total|numero|porcent|grupo|^iva\d|recargo\d|ejercicio|actividad|codigo/i.test(x))) uno(`c${cod}.y${ej % 100}.m.${al}.${x}_${num(v)}`.slice(0, 48))
        if (s === base) { uno(`${p}.suma_base.${gs.length}g`); continue }
        const que = (x: number) => (x === base ? 'b' : x === iva + rec && rec ? 'ir' : x === iva ? 'i' : x === rec ? 'r' : x === base + iva + rec ? 't' : 'x')
        const de = s === base + iva + rec ? (rec ? 'biva_rec' : 'biva') : s === base + iva ? 'biva_sin_rec' : s === tot ? 'total' : Math.abs(s - base - iva - rec) <= 3 ? 'biva_por_centimos' : s === 0 ? 'sin_grupos' : 'otra'
        const m = `${num(f.RecargoEquivalencia) ? 'req' : 'noreq'}.tf${Math.trunc(num(f.TipoFactura))}`
        uno(`${p}.no.${gs.length}g.${de}.${gs.map((x) => `${x.g}${que(x.imp)}`).join('_')}`)
        uno(`${p}.no.marca.${m}`)
        if (tot !== base + iva + rec - c(f.CuotaRetencion)) uno(`${p}.no.total_no_cuadra`)
        if (base < 0) uno(`${p}.no.abono`)
      }
    } catch (e) { fallo(`y${ej}`, e) }
  }
  for (const [x, n] of [...cuenta].sort()) sal(x, n)
}
process.exit(0)

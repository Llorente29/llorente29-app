// scripts/conta/erp10/prueba-pro1-99999.ts
//
// PRO1 (22/12) · ¿Cómo lleva ERP10 la prorrata de I.V.A. de un autónomo? SOLO LECTURA (GET), sin importes, NIF ni textos: el
// repositorio es público. De cada código de LEER_EMPRESA («1359,22»):
//   · en qué campos de parámetros, actividades y documentos aparece la prorrata, y qué valores enteros llevan;
//   · recibidas y otros gastos con ProrrataIva: por ejercicio y trimestre, su TipoFactura, sus tipos de I.V.A. y qué suma el gasto
//     frente a la base (si el gasto es base + parte de la cuota, el % deducible que sale de ahí); y lo mismo, sin la marca;
//   · emitidas: tramos con cuota, al 0 % y TipoFactura, y qué % de la base lleva I.V.A. (la prorrata que saldría), entero.
//   ERP10_PRUEBAS='{…}' LEER_EMPRESA=1359 [EJERCICIOS=2025,2026] npx tsx scripts/conta/erp10/prueba-pro1-99999.ts

import { ClienteErp10 } from '../../../supabase/functions/_shared/erp10Cliente.ts'

const CODIGOS = String(process.env.LEER_EMPRESA ?? '').split(',').map((x) => x.trim()).filter((x) => /^\d{1,6}$/.test(x))
const EJS = String(process.env.EJERCICIOS || '2025,2026').split(',').map(Number).filter((x) => x >= 2000 && x <= 2100)
/** La puerta (salida-segura.mjs) solo deja pasar claves y enteros. */
const sal = (clave: string, valor: number) => console.log(`@@ ${clave.toLowerCase().replace(/[^a-z0-9_.]/g, '_')} ${Math.trunc(valor)}`)

type Fila = Record<string, unknown>
const num = (v: unknown) => (typeof v === 'boolean' ? (v ? 1 : 0) : typeof v === 'number' ? v : Number(String(v ?? '').replace(',', '.')) || 0)
const cent = (v: unknown) => Math.round(num(v) * 100)
const deProrrata = (f: Fila) => Object.keys(f).filter((c) => /prorr|dedu/i.test(c))

if (!CODIGOS.length) { console.log('@@ falta.leer_empresa 1'); process.exit(1) }
const k = JSON.parse(process.env.ERP10_PRUEBAS || '{}') as Record<string, string>
for (const c of ['client_id', 'client_secret', 'username', 'password', 'nombre_bd']) if (!k[c]) { console.log(`@@ secreto.falta.${c} 1`); process.exit(1) }

// Los campos del Swagger (público) que hablan de prorrata.
try {
  const d = await (await fetch('https://apicon.diezsoftware.com/swagger/docs/v1')).json() as { definitions?: Record<string, { properties?: Fila }>; paths?: Fila }
  for (const [n, x] of Object.entries(d.definitions ?? {})) for (const c of Object.keys(x.properties ?? {})) if (/prorr/i.test(c)) sal(`sw.${n.split('.').pop()!.slice(-22)}.${c}`.slice(0, 48), 1)
  for (const r of Object.keys(d.paths ?? {})) if (/prorr/i.test(r)) sal(`sw.ruta.${r}`.slice(0, 48), 1)
} catch { sal('sw.fallo', 1) }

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
  const uno = (c: string, n = 1) => cuenta.set(c, (cuenta.get(c) ?? 0) + n)
  const fallo = (donde: string, e: unknown) => sal(`c${cod}.${donde}.fallo_http`, Number((e as { status?: number })?.status ?? 0))
  try { await l.asegurarToken() } catch (e) { fallo('abrir', e); continue }
  for (const [n, ruta] of [['parametros', '/api/parametros'], ['actividades', '/api/actividades?$orderby=Codigo']] as const) {
    try {
      const x = await leer(ruta)
      sal(`c${cod}.${n}.n`, x.length)
      for (const f of x) for (const c of deProrrata(f)) sal(`c${cod}.${n}.campo_${c}`, num(f[c]))
    } catch (e) { fallo(n, e) }
  }
  for (const ej of EJS) {
    const filtro = `$filter=${encodeURIComponent(`Ejercicio eq ${ej}`)}&$orderby=Numero`
    for (const [lib, ruta] of [['r', '/api/facturasestimaciones/recibidas'], ['o', '/api/otros/gastos'], ['b', '/api/facturasestimaciones/inmovilizados']] as const) {
      const p = `c${cod}.y${ej}.${lib}`
      try {
        const filas = await leer(lib === 'b' ? `${ruta}/${cod}` : `${ruta}?${filtro}`)
        uno(`${p}.docs`, filas.length)
        if (filas[0]) for (const c of deProrrata(filas[0])) uno(`${p}.campo_${c}`)
        for (const f of filas) {
          const i4 = [1, 2, 3, 4]
          const b = i4.reduce((s, i) => s + cent(f[`Base${i}`]), 0), c = i4.reduce((s, i) => s + cent(f[`Cuota${i}`]), 0)
          const g = [1, 2, 3, 4, 5].reduce((s, i) => s + cent(f[`ImporteGasto${i}`]), 0)
          const marca = num(f.ProrrataIva) !== 0 ? `con${num(f.ProrrataIva)}` : 'sin'
          const q = Math.floor((Number(String(f.Fecha ?? '').replace(/[^0-9]/g, '').slice(4, 6)) - 1) / 3) + 1
          const gasto = c === 0 ? 'sin_cuota' : g === b ? 'g_base' : g === b + c ? 'g_base_iva' : g > b && g < b + c ? `g_ded${Math.round((100 * (b + c - g)) / c)}` : g === 0 ? 'g_cero' : 'g_otro'
          const resto = cent(f.Total) - b - c + cent(f.CuotaRetencion)
          uno(`${p}.${marca}.t${q}`)
          uno(`${p}.${marca}.tf${Math.trunc(num(f.TipoFactura))}_${gasto}_${resto === 0 ? 'tcon' : resto === -c ? 'tsin' : 'totro'}`)
          for (const i of i4) if (cent(f[`Base${i}`]) !== 0) uno(`${p}.${marca}.iva${Math.round(num(f[`PorcentajeIva${i}`] ?? f[`PorcentajeIVA${i}`] ?? f[`Iva${i}`]))}`)
          for (const c2 of deProrrata(f)) if (c2 !== 'ProrrataIva' && num(f[c2]) !== 0) uno(`${p}.${marca}.${c2}_${Math.trunc(num(f[c2]))}`)
        }
      } catch (e) { fallo(`y${ej}.${lib}`, e) }
    }
    try {
      const p = `c${cod}.y${ej}.e`
      const filas = await leer(`/api/facturasestimaciones/emitidas?${filtro}`)
      uno(`${p}.docs`, filas.length)
      const porTrim = new Map<number, [number, number]>()
      for (const f of filas) {
        const q = Math.floor((Number(String(f.Fecha ?? '').replace(/[^0-9]/g, '').slice(4, 6)) - 1) / 3) + 1
        const t = porTrim.get(q) ?? [0, 0]
        for (const i of [1, 2, 3, 4]) {
          const b = cent(f[`Base${i}`]); if (b === 0) continue
          const con = cent(f[`Cuota${i}`]) !== 0
          t[0] += con ? b : 0; t[1] += b
          uno(`${p}.tf${Math.trunc(num(f.TipoFactura))}_${con ? 'con_iva' : 'al_cero'}.t${q}`)
        }
        porTrim.set(q, t)
      }
      let con = 0, todo = 0
      for (const [q, [c, t]] of [...porTrim].sort()) { con += c; todo += t; if (t) uno(`${p}.t${q}.pct_con_iva`, Math.ceil((100 * c) / t)) }
      if (todo) uno(`${p}.ano.pct_con_iva`, Math.ceil((100 * con) / todo))
    } catch (e) { fallo(`y${ej}.e`, e) }
  }
  for (const [c, n] of [...cuenta].sort()) sal(c, n)
}
process.exit(0)

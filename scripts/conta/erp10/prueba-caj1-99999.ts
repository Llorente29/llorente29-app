// scripts/conta/erp10/prueba-caj1-99999.ts
//
// CAJ1 (22/12) · ¿Quién usa de verdad el criterio de caja del I.V.A.? SOLO LECTURA (GET), sin importes, NIF ni textos: el
// repositorio es público. De cada código de LEER_EMPRESA (varios, con coma):
//   · qué campos de parámetros y actividades hablan del criterio de caja, y su valor entero;
//   · por ejercicio y libro (e emitidas, r recibidas, i otros ingresos, o otros gastos, b inmovilizados): cuántos documentos hay
//     y cuántos llevan CriterioCaja, por trimestre y TipoFactura. Si son emitidas, el autónomo está acogido; si son
//     recibidas, el acogido es su proveedor y lo que se retrasa es la deducción;
//   · de los marcados: cuántos proveedores (o clientes) son, cuántas facturas de esos mismos van sin marca, y qué campos de
//     cobro, pago o vencimiento traen relleno y si caen en el mismo trimestre, en otro posterior o en otro año.
//   ERP10_PRUEBAS='{…}' LEER_EMPRESA=1336 [EJERCICIOS=2025,2026] npx tsx scripts/conta/erp10/prueba-caj1-99999.ts

import { ClienteErp10 } from '../../../supabase/functions/_shared/erp10Cliente.ts'

const CODIGOS = String(process.env.LEER_EMPRESA ?? '').split(',').map((x) => x.trim()).filter((x) => /^\d{1,6}$/.test(x))
const EJS = String(process.env.EJERCICIOS || '2025,2026').split(',').map(Number).filter((x) => x >= 2000 && x <= 2100)
/** La puerta (salida-segura.mjs) solo deja pasar claves y enteros. */
const sal = (clave: string, valor: number) => console.log(`@@ ${clave.toLowerCase().replace(/[^a-z0-9_.]/g, '_')} ${Math.trunc(valor)}`)

type Fila = Record<string, unknown>
const num = (v: unknown) => (typeof v === 'boolean' ? (v ? 1 : 0) : typeof v === 'number' ? v : Number(String(v ?? '').replace(',', '.')) || 0)
const deCaja = (f: Fila) => Object.keys(f).filter((c) => /criterio|caja/i.test(c))
const dePago = (f: Fila) => Object.keys(f).filter((c) => /cobr|pag|venc/i.test(c))
const marcada = (f: Fila) => num(f.CriterioCaja) !== 0
/** AAAAMMDD de una fecha de ERP10, o 0. */
const dia = (v: unknown) => { const t = String(v ?? '').replace(/[^0-9]/g, '').slice(0, 8); return /^(19|20)\d{6}$/.test(t) ? Number(t) : 0 }
const trim = (d: number) => Math.floor(d / 10000) * 4 + Math.floor((Math.floor(d / 100) % 100 - 1) / 3)
const quien = (f: Fila) => String(f.CifProveedor ?? f.CifCliente ?? f.Cif ?? '').trim().toUpperCase()

if (!CODIGOS.length) { console.log('@@ falta.leer_empresa 1'); process.exit(1) }
const k = JSON.parse(process.env.ERP10_PRUEBAS || '{}') as Record<string, string>
for (const c of ['client_id', 'client_secret', 'username', 'password', 'nombre_bd']) if (!k[c]) { console.log(`@@ secreto.falta.${c} 1`); process.exit(1) }

// Los campos y rutas del Swagger (público) que hablan de criterio de caja, cobros o pagos.
try {
  const d = await (await fetch('https://apicon.diezsoftware.com/swagger/docs/v1')).json() as { definitions?: Record<string, { properties?: Fila }>; paths?: Fila }
  for (const [n, x] of Object.entries(d.definitions ?? {})) for (const c of Object.keys(x.properties ?? {})) if (/criterio|caja/i.test(c)) sal(`sw.${n.split('.').pop()!.slice(-24)}.${c}`.slice(0, 56), 1)
  for (const r of Object.keys(d.paths ?? {})) if (/cobr|pago|caja/i.test(r)) sal(`sw.ruta.${r}`.slice(0, 56), 1)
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
      for (const f of x) for (const c of deCaja(f)) sal(`c${cod}.${n}.campo_${c}`, num(f[c]))
    } catch (e) { fallo(n, e) }
  }
  for (const ej of EJS) {
    const filtro = `$filter=${encodeURIComponent(`Ejercicio eq ${ej}`)}&$orderby=Numero`
    for (const [lib, ruta] of [['e', '/api/facturasestimaciones/emitidas'], ['r', '/api/facturasestimaciones/recibidas'], ['i', '/api/otros/ingresos'], ['o', '/api/otros/gastos'], ['b', '/api/facturasestimaciones/inmovilizados']] as const) {
      const p = `c${cod}.y${ej}.${lib}`
      try {
        const filas = await leer(lib === 'b' ? `${ruta}/${cod}` : `${ruta}?${filtro}`)
        uno(`${p}.docs`, filas.length)
        const suyas = filas.filter(marcada)
        uno(`${p}.con_caja`, suyas.length)
        if (!suyas.length) continue
        const ellos = new Set(suyas.map(quien))
        uno(`${p}.caja.terceros`, ellos.size)
        uno(`${p}.caja.mismos_sin_marca`, filas.filter((f) => !marcada(f) && ellos.has(quien(f))).length)
        for (const f of suyas) {
          const d = dia(f.Fecha)
          uno(`${p}.caja.t${(trim(d) % 4) + 1}`)
          uno(`${p}.caja.tf${Math.trunc(num(f.TipoFactura))}`)
          uno(`${p}.caja.${[1, 2, 3, 4].some((i) => num(f[`Cuota${i}`]) !== 0) ? 'con_cuota' : 'sin_cuota'}`)
          for (const c of [...deCaja(f), ...dePago(f)]) {
            const v = f[c]
            if (v == null || v === '' || v === 0 || v === false) continue
            const pd = /fecha/i.test(c) ? dia(v) : 0
            uno(`${p}.caja.campo_${c}${pd ? (trim(pd) === trim(d) ? '.mismo_trim' : trim(pd) > trim(d) ? (Math.floor(pd / 10000) > Math.floor(d / 10000) ? '.otro_ano' : '.trim_posterior') : '.antes') : ''}`)
          }
        }
      } catch (e) { fallo(`y${ej}.${lib}`, e) }
    }
  }
  for (const [c, n] of [...cuenta].sort()) sal(c, n)
}
process.exit(0)

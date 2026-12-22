// scripts/conta/erp10/prueba-soc1-99999.ts
//
// CN5a (22/12) · Cómo guarda ERP10 las facturas emitidas de una SOCIEDAD (/api/facturas), para el cuadre de cada noche. SOLO LECTURA (GET),
// sin importes, NIF, números ni textos: el repositorio es público. De LEER_EMPRESA («1000»), mes a mes (MESES=«2026-10,2026-11»):
//   · cuánto tarda cada mes y cuántas filas da; cuántas son de cliente (43/44), de proveedor (40/41) o ni una cosa ni otra;
//   · de las de cliente: series, TipoAsiento y TipoFactura, las que no traen número o NIF, los números repetidos, y las que su total no
//     es bases + cuotas − retención;
//   · la huella del mes entero (sha256 de sus filas ordenadas) por grupos de campos: la misma cuenta, hecha en la base, dice qué meses
//     son iguales y en qué campo no, sin sacar ningún dato.
//   ERP10_PRUEBAS='{…}' LEER_EMPRESA=1000 [MESES=2026-11] npx tsx scripts/conta/erp10/prueba-soc1-99999.ts

import { createHash } from 'node:crypto'
import { ClienteErp10 } from '../../../supabase/functions/_shared/erp10Cliente.ts'
import { facturaT } from '../../../supabase/functions/_shared/erp10Traer.ts'

const cod = String(process.env.LEER_EMPRESA ?? '').trim()
const MESES = String(process.env.MESES || '').split(',').map((x) => x.trim()).filter((x) => /^20\d\d-(0[1-9]|1[0-2])$/.test(x))
if (!MESES.length) for (let m = 1; m <= 12; m++) MESES.push(`2026-${String(m).padStart(2, '0')}`)
const sal = (clave: string, valor: number) => console.log(`@@ ${clave} ${Math.trunc(valor)}`)
const huella = (xs: string[]) => createHash('sha256').update([...xs].sort().join('\n')).digest('hex').slice(0, 16)
const clave = (x: unknown) => String(x ?? '').toLowerCase().replace(/[^a-z0-9]/g, '') || 'vacio'

if (!/^\d{1,6}$/.test(cod)) { console.log('@@ falta.leer_empresa 1'); process.exit(1) }
const k = JSON.parse(process.env.ERP10_PRUEBAS || '{}') as Record<string, string>
for (const c of ['client_id', 'client_secret', 'username', 'password', 'nombre_bd']) if (!k[c]) { console.log(`@@ secreto.falta.${c} 1`); process.exit(1) }

const cliente = () => new ClienteErp10({
  base: 'https://apicon.diezsoftware.com', nombreBd: k.nombre_bd,
  claves: { client_id: k.client_id, client_secret: k.client_secret, username: k.username, password: k.password },
  lista: [], codEmpresa: cod, alta: true, almacen: { leer: async () => null, guardar: async () => {}, caida: async () => {} }, escribir: false, pausaMs: 100,
})
let l: ClienteErp10 | null = null
for (let i = 1; i <= 4 && !l; i++) {
  const c = cliente()
  try { await c.asegurarToken(); l = c; sal('abre_al_intento', i) } catch { await new Promise((r) => setTimeout(r, 4000 * i)) }
}
if (!l) { sal('no_abre', 1); process.exit(1) }

for (const mes of MESES) {
  const p = `m${mes.replace('-', '')}`
  const t0 = Date.now()
  try {
    // ORDEN=si · Sin orden, las páginas de ERP10 se pisan: unas filas salen dos veces y otras ninguna, y el total cuadra igual.
    const [a, m] = mes.split('-').map(Number)
    const filtro = `Fecha ge ${a}${String(m).padStart(2, '0')}01 and Fecha le ${a}${String(m).padStart(2, '0')}31`
    const crudas = process.env.ORDEN === 'no' ? await l.facturasDelMes(mes)
      : await l.todas<Record<string, unknown>>(`/api/facturas?$filter=${encodeURIComponent(filtro)}&$orderby=${encodeURIComponent('Serie,Documento')}`, undefined, true)
    sal(`${p}.ms`, Date.now() - t0); sal(`${p}.filas`, crudas.length)
    const n = new Map<string, number>()
    const uno = (c: string) => n.set(c, (n.get(c) ?? 0) + 1)
    const h: Record<string, string[]> = { clave: [], numero: [], total: [], bases: [], fechas: [], nif: [] }
    const nums = new Map<string, number>(), claves = new Map<string, number>()
    for (const f of crudas) {
      const x = facturaT(f), dos = x.cuenta.slice(0, 2)
      const lib = dos === '43' || dos === '44' ? 'cli' : dos === '40' || dos === '41' ? 'prov' : 'otra'
      uno(lib); uno(`${lib}.s_${clave(x.serie)}.ta_${clave(f.TipoAsiento)}.tf_${clave(f.TipoFactura)}`)
      if (lib !== 'cli') continue
      const b = x.tramos.reduce((s, t) => s + t.base, 0), c = x.tramos.reduce((s, t) => s + t.cuota, 0), r = x.retencion?.importe ?? 0
      const kk = `${x.serie}|${x.documento}`
      claves.set(kk, (claves.get(kk) ?? 0) + 1); nums.set(x.numero, (nums.get(x.numero) ?? 0) + 1)
      if (!x.numero) uno('sin_numero'); if (!x.nif) uno('sin_nif'); if (r) uno('con_retencion')
      if (/\s/.test(String(f.NumeroFactura ?? '').trim())) uno('numero_con_espacios')
      if (x.total !== b + c - r) uno(x.total === b + c ? 'total_sin_restar_ret' : 'total_con_otra_cosa')
      if (x.total < 0) uno('negativas'); uno(`tramos_${x.tramos.length}`)
      if (x.fechaFactura !== x.fecha) uno('fecha_factura_otra')
      h.clave.push(kk); h.numero.push(`${kk}|${x.numero}`); h.total.push(`${kk}|${x.total}`); h.bases.push(`${kk}|${b}|${c}`)
      h.fechas.push(`${kk}|${x.fecha}|${x.fechaFactura ?? ''}`); h.nif.push(`${kk}|${x.nif.replace(/[^0-9A-Za-z]/g, '').toUpperCase()}`)
    }
    sal(`${p}.numeros_repetidos`, [...nums.values()].filter((v) => v > 1).length); sal(`${p}.claves_repetidas`, [...claves.values()].filter((v) => v > 1).length)
    for (const [c, v] of [...n].sort()) sal(`${p}.${c}`, v)
    if ((n.get('cli') ?? 0) >= 20) for (const [c, xs] of Object.entries(h)) console.log(`@@ ${p}.huella_${c} ${huella(xs)}`)
    if (mes === MESES[0] && crudas[0]) for (const c of Object.keys(crudas[0])) if (/suplid|nosujet|exent|tipoasiento|anulad|rectif/i.test(c)) sal(`campo.${clave(c).slice(0, 40)}`, 1)
  } catch (e) { console.log(`@@ ${p}.fallo_${/sin ResultadosTotales/.test(String(e)) ? 'sin_total' : /ya le/.test(String(e)) ? 'pagina_repetida' : /se han le/.test(String(e)) ? 'faltan' : 'otro'} 1`); sal(`${p}.fallo_http`, Number((e as { status?: number })?.status ?? 0)); sal(`${p}.ms`, Date.now() - t0) }
}
process.exit(0)

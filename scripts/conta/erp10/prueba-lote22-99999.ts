// scripts/conta/erp10/prueba-lote22-99999.ts
//
// Lote del 22/12 · Por qué no cuadran los autónomos recién dados de alta. SOLO LECTURA (GET), sin importes, NIF ni textos: el repositorio es
// público. De cada código de LEER_EMPRESA («160,680») cuenta:
//   · abrir: cómo contesta ERP10 al entrar (estado de /token y de /api/parametros, y si dice «invalid…» o «failed on Open»);
//   · emitidas y recibidas de 2025 y 2026: qué suman sus grupos frente a la base (g_b) y qué le sobra al total (resto = total − bases −
//     cuotas − recargo + retención). En céntimos solo si es menos de 1 €; si no, «grande»;
//   · las de TipoFactura 6 y las que no casan: sus grupos y a qué suma cada una (base, base + resto, otra cosa).
//   · los grupos de gastos desde el 28 (de qué hablan); con LEER_EMITIDAS=0, solo eso.
//   · DIF10 (23/12): los grupos de ingresos desde el 10 (los que Sumied no tiene) y las emitidas sin grupo.
//   ERP10_PRUEBAS='{…}' LEER_EMPRESA=160,680 [EJERCICIOS=2025,2026] npx tsx scripts/conta/erp10/prueba-lote22-99999.ts

import { createHash } from 'node:crypto'
import { ClienteErp10 } from '../../../supabase/functions/_shared/erp10Cliente.ts'

const CODIGOS = String(process.env.LEER_EMPRESA ?? '').split(',').map((x) => x.trim()).filter((x) => /^\d{1,6}$/.test(x))
const EJS = String(process.env.EJERCICIOS || '2025,2026').split(',').map(Number).filter((x) => x >= 2000 && x <= 2100)
/** La puerta (salida-segura.mjs) solo deja pasar claves y enteros: una clase en palabras va al final de la clave. */
const sal = (clave: string, valor: number | string) => console.log(typeof valor === 'number' ? `@@ ${clave} ${Math.trunc(valor)}` : `@@ ${`${clave}.${valor}`.toLowerCase()} 1`)

const huella = (x: string) => createHash('sha256').update(x.trim().toUpperCase()).digest('hex').slice(0, 16)

type Fila = Record<string, unknown>
const num = (v: unknown) => (typeof v === 'number' ? v : Number(v ?? 0) || 0)
const cent = (v: unknown) => Math.round(num(v) * 100)

if (!CODIGOS.length) { console.log('@@ falta.leer_empresa 1'); process.exit(1) }
const k = JSON.parse(process.env.ERP10_PRUEBAS || '{}') as Record<string, string>
for (const c of ['client_id', 'client_secret', 'username', 'password', 'nombre_bd']) if (!k[c]) { console.log(`@@ secreto.falta.${c} 1`); process.exit(1) }

/** El motivo que da ERP10 al no abrir, reducido a una clase (nunca su texto). */
const claseDe = (txt: string) => /failed on open/i.test(txt) ? 'base_no_abre' : /invalid_client/i.test(txt) ? 'invalid_client' : /invalid_grant/i.test(txt) ? 'invalid_grant'
  : /empresa/i.test(txt) ? 'habla_de_empresa' : /timeout|tiempo/i.test(txt) ? 'tiempo' : 'otro'

for (const cod of CODIGOS) {
  const estados = new Map<string, number>()
  const mas = (c: string) => estados.set(c, (estados.get(c) ?? 0) + 1)
  const conEstado: typeof fetch = async (u, o) => {
    const r = await fetch(u, o)
    const ruta = new URL(String(u)).pathname
    if (ruta === '/token' || ruta === '/api/parametros') {
      const que = ruta === '/token' ? 'token' : 'param'
      if (r.status === 200) mas(`${que}.200`); else mas(`${que}.${r.status}.${claseDe(await r.clone().text())}`)
    }
    return r
  }
  const cliente = () => new ClienteErp10({
    base: 'https://apicon.diezsoftware.com', nombreBd: k.nombre_bd,
    claves: { client_id: k.client_id, client_secret: k.client_secret, username: k.username, password: k.password },
    lista: [], codEmpresa: cod, alta: true, almacen: { leer: async () => null, guardar: async () => {}, caida: async () => {} }, escribir: false, pausaMs: 100, fetch: conEstado,
  })
  let l: ClienteErp10 | null = null
  for (let i = 1; i <= 4 && !l; i++) {
    const c = cliente()
    try { await c.asegurarToken(); l = c; sal(`c${cod}.abre_al_intento`, i) } catch { await new Promise((r) => setTimeout(r, 4000 * i)) }
  }
  for (const [c, n] of [...estados].sort()) sal(`c${cod}.${c}`, n)
  if (!l) { sal(`c${cod}.no_abre`, 1); continue }
  // Los grupos de gastos que Sumied no tiene (30…): de qué hablan, sin su texto.
  try {
    for (const g of await l.todas<Fila>('/api/grupogastos?$orderby=Clave')) {
      const clave = String(g.Clave ?? '').replace(/[^0-9]/g, ''), d = String(g.Descripcion ?? '')
      if (Number(clave) < 28) continue
      sal(`c${cod}.grupo${clave}`, /inver/i.test(d) ? 'inversion' : /amort/i.test(d) ? 'amortizacion' : /dedu/i.test(d) ? 'no_deducible' : /iva|i\.v\.a/i.test(d) ? 'iva' : 'otro')
      sal(`c${cod}.grupo${clave}.letras`, d.length)
      console.log(`@@ c${cod}.grupo${clave}.huella ${huella(d)}`)
      for (const [c, v] of Object.entries(g)) if (typeof v === 'boolean' || typeof v === 'number') sal(`c${cod}.grupo${clave}.${c.toLowerCase().slice(0, 20)}`, Number(v))
    }
  } catch (e) { sal(`c${cod}.grupos_fallo`, Number((e as { status?: number })?.status ?? 0)) }
  // DIF10 (23/12) · Los grupos de ingresos que no están en el catálogo de Sumied (01…09): de qué hablan y sus marcas, sin su texto.
  try {
    for (const g of await l.todas<Fila>('/api/grupoingresos?$orderby=Clave')) {
      const clave = String(g.Clave ?? '').replace(/[^0-9]/g, ''), d = String(g.Descripcion ?? '')
      if (Number(clave) < 10) continue
      sal(`c${cod}.ingreso${clave}`, /supl/i.test(d) ? 'suplido' : /exent/i.test(d) ? 'exento' : /iva|i\.v\.a/i.test(d) ? 'iva' : /rebu|margen/i.test(d) ? 'rebu' : 'otro')
      sal(`c${cod}.ingreso${clave}.letras`, d.length)
      for (const [c, v] of Object.entries(g)) if (typeof v === 'boolean' || typeof v === 'number') sal(`c${cod}.ingreso${clave}.${c.toLowerCase().slice(0, 20)}`, Number(v))
    }
  } catch (e) { sal(`c${cod}.ingresos_fallo`, Number((e as { status?: number })?.status ?? 0)) }
  if (String(process.env.LEER_EMITIDAS ?? '').trim() === '0') continue
  for (const ej of EJS) for (const [lib, ruta, gr, im] of [
    ['e', '/api/facturasestimaciones/emitidas', 'GrupoIngresos', 'ImporteIngreso'], ['r', '/api/facturasestimaciones/recibidas', 'GrupoGastos', 'ImporteGasto']] as const) {
    const p = `c${cod}.y${ej}.${lib}`
    try {
      const filas = await l.todas<Fila>(`${ruta}?$filter=${encodeURIComponent(`Ejercicio eq ${ej}`)}&$orderby=Numero`)
      const cuenta = new Map<string, number>()
      const uno = (c: string, n = 1) => cuenta.set(c, (cuenta.get(c) ?? 0) + n)
      let detalles = 0
      for (const f of filas) {
        const i4 = [1, 2, 3, 4], i5 = [1, 2, 3, 4, 5]
        const b = i4.reduce((s, i) => s + cent(f[`Base${i}`]), 0), c = i4.reduce((s, i) => s + cent(f[`Cuota${i}`]), 0), r = i4.reduce((s, i) => s + cent(f[`CuotaRecargo${i}`]), 0)
        const g = i5.reduce((s, i) => s + cent(f[`${im}${i}`]), 0)
        const resto = cent(f.Total) - b - c - r + cent(f.CuotaRetencion)
        const dif = (x: number) => (x === 0 ? '0' : Math.abs(x) < 100 ? `${x < 0 ? 'm' : 'p'}${Math.abs(x)}` : 'grande')
        const clase = g === 0 ? 'g_cero' : g === b ? 'g_base' : g === b + resto ? 'g_base_resto' : g === b + c ? 'g_base_iva' : g === b + c + r ? 'g_base_iva_rec' : 'g_otro'
        const q = Math.floor((Number(String(f.Fecha ?? '').replace(/[^0-9]/g, '').slice(4, 6)) - 1) / 3) + 1
        uno(`docs`)
        uno(`${clase}.resto_${dif(resto)}`)
        if (Math.abs(g - b) < 100 && g !== 0) uno(`t${q}.cent_g_menos_b`, g - b)
        if (Math.abs(resto) < 100) uno(`t${q}.cent_resto`, resto)
        const pct = cent(f.PorcentajeRetencion); if (pct !== 0) uno(`ret${pct}`)
        const tf = Math.trunc(num(f.TipoFactura)); if (lib === 'r') uno(`tf${tf}`)
        const sinGrupo = lib === 'e' && String(f[gr] ?? '').trim() === ''
        if ((sinGrupo || Math.abs(resto) >= 100 || (lib === 'r' && tf === 6) || clase === 'g_otro') && detalles < 12) {
          detalles++
          const n = Math.trunc(num(f.Numero))
          for (const i of i5) {
            const cod2 = String(f[i === 1 ? gr : `${gr}${i}`] ?? '').replace(/[^0-9A-Za-z]/g, '').slice(0, 3), x = cent(f[`${im}${i}`])
            if (cod2 || x) sal(`${p}.n${n}.g${i}`, `${cod2 || 'vacio'}_${x === 0 ? 'cero' : x === b ? 'base' : x === resto ? 'resto' : x === b + resto ? 'base_resto' : x === b + c ? 'base_iva' : x === cent(f.Total) ? 'total' : 'otro'}`)
          }
          if (sinGrupo) sal(`${p}.n${n}.sin_grupo`, cent(f.Total) === 0 && b === 0 && c === 0 ? 'todo_cero' : 'con_importe')
          sal(`${p}.n${n}.tf`, tf); sal(`${p}.n${n}.clase`, clase)
          for (const campo of Object.keys(f)) if (/suplid/i.test(campo)) sal(`${p}.n${n}.campo_${campo.toLowerCase()}`, cent(f[campo]) === 0 ? 'cero' : cent(f[campo]) === resto ? 'resto' : 'otro')
        }
      }
      for (const [c, n] of [...cuenta].sort()) sal(`${p}.${c}`, n)
      if (filas[0]) for (const campo of Object.keys(filas[0])) if (/suplid|noincluid|nodeduc|deducible|comput/i.test(campo)) sal(`${p}.campo.${campo.toLowerCase()}`, 1)
    } catch (e) { sal(`${p}.fallo_http`, Number((e as { status?: number })?.status ?? 0)) }
  }
}
process.exit(0)

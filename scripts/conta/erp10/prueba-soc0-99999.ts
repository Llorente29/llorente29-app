// scripts/conta/erp10/prueba-soc0-99999.ts
//
// SOC0 (23/12) · Medir cómo se lee una SOCIEDAD de ERP10 con el lector del servidor (_shared/erp10LeerSociedad.ts). SOLO LECTURA (GET); a la salida
// solo van recuentos: el repositorio es público.
//   LEER_EMPRESA «1000,1025»: los códigos, uno detrás de otro.
//   MODO=tamano · de cada una, solo /api/parametros y el resumen: tipo, dígitos y líneas por ejercicio (unos segundos cada una).
//   MODO=entera · la lee entera (2025 y 2026) y la comprueba; y además mira lo que no se sabía: el orden de los asientos, el IBAN de sus bancos
//                 y qué rutas del Swagger podrían dar el plan, el IVA o los bancos.
//   MODO=descuadres · solo sus asientos: cuántos no cuadran, por cuánto (céntimos sueltos o más) y si es del redondeo a dos decimales.
//   MODO=huellas · los asientos de 2026, uno a uno: «día·líneas·huella·total», las dos últimas con módulo 9973 (ni cuentas ni importes), para comparar
//                  con una copia qué falta, qué sobra y si algo ha cambiado de número (25/12, tras borrar asientos a mano en ERP10).
//   ERP10_PRUEBAS='{…}' MODO=tamano LEER_EMPRESA=1025 npx tsx scripts/conta/erp10/prueba-soc0-99999.ts

import { limitesMes } from '../../../supabase/functions/_shared/diezCliente.ts'
import { ClienteErp10 } from '../../../supabase/functions/_shared/erp10Cliente.ts'
import { comprobarSociedad, fichaDeParametros, leerResumen, leerSociedad, PaginasEnMemoria, partesDe, type LectorSociedad } from '../../../supabase/functions/_shared/erp10LeerSociedad.ts'
import type { SubcuentaT } from '../../../supabase/functions/_shared/erp10Traer.ts'

const BASE = 'https://apicon.diezsoftware.com', EJERCICIOS = ['2025', '2026']
const entera = process.env.MODO === 'entera', descuadres = process.env.MODO === 'descuadres', huellas = process.env.MODO === 'huellas'
const codigos = String(process.env.LEER_EMPRESA ?? '').split(',').map((x) => x.trim()).filter((x) => /^\d{1,6}$/.test(x))
const sal = (clave: string, valor: number | boolean) => console.log(`@@ ${clave} ${Math.trunc(Number(valor))}`)
const clave = (x: unknown) => String(x ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 34) || 'vacio'
if (!codigos.length) { console.log('@@ falta.leer_empresa 1'); process.exit(1) }
const k = JSON.parse(process.env.ERP10_PRUEBAS || '{}') as Record<string, string>
for (const c of ['client_id', 'client_secret', 'username', 'password', 'nombre_bd']) if (!k[c]) { console.log(`@@ secreto.falta.${c} 1`); process.exit(1) }

async function abrir(cod: string): Promise<ClienteErp10 | null> {
  for (let i = 1; i <= 3; i++) {
    const c = new ClienteErp10({
      base: BASE, nombreBd: k.nombre_bd, claves: { client_id: k.client_id, client_secret: k.client_secret, username: k.username, password: k.password },
      lista: [], codEmpresa: cod, alta: true, almacen: { leer: async () => null, guardar: async () => {}, caida: async () => {} }, pausaMs: 100,
    })
    try { await c.asegurarToken(); return c } catch { await new Promise((r) => setTimeout(r, 4000 * i)) }
  }
  return null
}

/** Las rutas del Swagger público que suenan a lo que falta por saber. */
async function rutas(): Promise<void> {
  try {
    const s = await (await fetch(`${BASE}/swagger/docs/v1`)).json() as { paths?: Record<string, Record<string, unknown>> }
    console.log('@@ # swagger')
    for (const [r, m] of Object.entries(s.paths ?? {})) if ('get' in m && /param|ejerc|config|plan|banc|iban|inmov|activ|balanc|saldo|empresa/i.test(r)) sal(`ruta.${clave(r.replace('/api/', ''))}`, 1)
  } catch { sal('swagger.no_contesta', 1) }
}

/** Lo que §3 dejó «sin comprobar»: ¿ERP10 ordena los asientos? ¿Da el IBAN de una cuenta 572 en su ficha? */
async function loQueNoSeSabia(erp: LectorSociedad, p: string, cuentas: SubcuentaT[], parametros: unknown): Promise<void> {
  const o = await erp.get('/api/apuntes?$filter=Fecha%20ge%2020260101%20and%20Fecha%20le%2020261231&$orderby=Serie%2CDocumento&$top=5&$skip=0')
  sal(`${p}.apuntes_con_orden_http`, o.status)
  const bancos = cuentas.filter((c) => /^572/.test(c.codigo)).slice(0, 5)
  let conIban = 0, http = 0
  for (const b of bancos) {
    const r = await erp.get<Record<string, unknown> | Record<string, unknown>[]>(`/api/subcuentas/subcuenta/${b.codigo}`)
    http = r.status
    const f = (Array.isArray(r.json) ? r.json[0] : r.json) ?? {}
    if (Object.entries(f).some(([c, v]) => /iban/i.test(c) && String(v ?? '').trim())) conIban++
  }
  sal(`${p}.bancos`, bancos.length); sal(`${p}.bancos_http`, http); sal(`${p}.bancos_con_iban`, conIban)
  const f = (Array.isArray(parametros) ? parametros[0] : parametros) as Record<string, unknown> | null
  for (const [c, v] of Object.entries(f ?? {})) sal(`${p}.param.${clave(c)}`, v !== null && v !== '' && v !== 0 && v !== false)
}

/** Los asientos que no cuadran, con los importes como los da ERP10 (sin redondear), solo contados. */
async function mirarDescuadres(erp: ClienteErp10, p: string, meses: string[]): Promise<void> {
  const n = new Map<string, number>(), uno = (c: string) => n.set(c, (n.get(c) ?? 0) + 1)
  for (const mes of meses) {
    const [a, b] = limitesMes(mes.replace('-', ''))
    const ruta = `/api/apuntes?$filter=${encodeURIComponent(`Fecha ge ${a} and Fecha le ${b}`)}&$orderby=Serie%2CDocumento`
    let filas: Record<string, unknown>[] | null = null
    // ERP10 a ratos no contesta en 90 s y al momento sí: el mes se vuelve a pedir, y si no, se dice que falta.
    for (let i = 1; i <= 3 && !filas; i++) {
      try { filas = await erp.todas<Record<string, unknown>>(ruta, undefined, true) } catch { uno('reintentos'); await new Promise((r) => setTimeout(r, 8000 * i)) }
    }
    if (!filas) { uno('meses_sin_leer'); continue }
    for (const x of filas) {
      uno('asientos')
      const l = (Array.isArray(x.Detalles) ? x.Detalles : []) as Record<string, unknown>[]
      const v = (k: string) => l.reduce((s, y) => s + (Number(y[k]) || 0), 0), c = (k: string) => l.reduce((s, y) => s + Math.round((Number(y[k]) || 0) * 100), 0)
      if (l.some((y) => ['Debe', 'Haber'].some((k) => { const z = (Number(y[k]) || 0) * 100; return Math.abs(z - Math.round(z)) > 1e-4 }))) uno('con_mas_de_dos_decimales')
      const d = Math.abs(c('Debe') - c('Haber'))
      if (!d) continue
      uno('mal'); uno(d <= 2 ? 'mal.hasta_2_centimos' : d <= 100 ? 'mal.hasta_1_euro' : 'mal.mas_de_1_euro')
      if (Math.abs(v('Debe') - v('Haber')) < 0.0005) uno('mal.sin_redondear_cuadra')
      uno(`mal.tipo_${clave(x.TipoAsiento)}`); uno(`mal.lineas_${Math.min(l.length, 9)}`); uno(`mal.mes_${mes.replace('-', '')}`)
      if (l.some((y) => /^4[37]/.test(String(y.Cuenta ?? '')))) uno('mal.con_cliente_o_iva')
      if (l.some((y) => !String(y.Cuenta ?? '').trim())) uno('mal.con_linea_sin_cuenta')
    }
  }
  for (const [c, v] of [...n].sort()) sal(`${p}.${c}`, v)
}

/** Cada asiento de 2026 en un número de 14 cifras: MMDD + líneas (2) + huella de sus cuentas e importes (4) + huella de su total (4). */
async function mirarHuellas(erp: ClienteErp10, p: string): Promise<void> {
  const cent = (v: unknown) => Math.round((Number(v) || 0) * 100), m4 = (n: number) => String(n % 9973).padStart(4, '0')
  for (let mes = 1; mes <= 12; mes++) {
    const [a, b] = limitesMes(`2026${String(mes).padStart(2, '0')}`)
    const ruta = `/api/apuntes?$filter=${encodeURIComponent(`Fecha ge ${a} and Fecha le ${b}`)}&$orderby=Serie%2CDocumento`
    let filas: Record<string, unknown>[] | null = null
    for (let i = 1; i <= 4 && !filas; i++) {
      try { filas = await erp.todas<Record<string, unknown>>(ruta, undefined, true) } catch { await new Promise((r) => setTimeout(r, 8000 * i)) }
    }
    sal(`${p}.mes_${mes}`, filas ? filas.length : -1)
    for (const x of filas ?? []) {
      const l = (Array.isArray(x.Detalles) ? x.Detalles : []) as Record<string, unknown>[]
      const texto = l.map((y) => `${String(y.Cuenta ?? '').trim()}|${cent(y.Debe)}|${cent(y.Haber)}`).sort().join(';')
      let h = 0
      for (const c of texto) h = (h * 31 + c.charCodeAt(0)) % 1_000_003
      const total = l.reduce((s, y) => s + Math.abs(cent(y.Debe)), 0)
      console.log(`@@ h.t${Number(x.TipoAsiento ?? 0)}.s${clave(x.Serie)}.d${Number(x.Documento)} ${String(x.Fecha).slice(4)}${String(Math.min(l.length, 99)).padStart(2, '0')}${m4(h)}${m4(total)}`)
    }
  }
}

for (const cod of codigos) {
  const p = `e${cod}`, t0 = Date.now()
  console.log(`@@ # ${p}`)
  try {
    const erp = await abrir(cod)
    if (!erp) { sal(`${p}.no_abre`, 1); continue }
    sal(`${p}.abrir_ms`, Date.now() - t0)
    const par = await erp.get<unknown>('/api/parametros')
    const f = fichaDeParametros(par.json)
    sal(`${p}.tipo`, f.tipoContabilidad ?? -1); sal(`${p}.digitos`, f.digitosPlan ?? -1)
    const resumen = await leerResumen(erp, EJERCICIOS)
    sal(`${p}.resumen_ms`, resumen.ms)
    for (const e of EJERCICIOS) sal(`${p}.lineas_${e}`, resumen.filas.filter((r) => String(r.ejercicio) === e).reduce((s, r) => s + r.lineas, 0))
    sal(`${p}.partido`, resumen.filas.some((r) => r.lineas > 0 && !EJERCICIOS.includes(String(r.ejercicio))))
    if (huellas) { await mirarHuellas(erp, p); continue }
    if (descuadres) await mirarDescuadres(erp, p, partesDe(EJERCICIOS, resumen.filas).filter((x) => x.que === 'apuntes').map((x) => x.mes!))
    if (!entera) continue

    const paginas = new PaginasEnMemoria(), t1 = Date.now()
    await leerSociedad({ erp, ejercicios: EJERCICIOS, resumen: resumen.filas, desde: null, hayTiempo: () => true, guardar: (x) => { paginas.poner(x); return Promise.resolve() } })
    sal(`${p}.leer_ms`, Date.now() - t1)
    for (const que of ['subcuentas', 'apuntes', 'facturas'] as const) {
      const t = paginas.tiempos.filter((x) => x.que === que)
      sal(`${p}.${que}.paginas`, t.length); sal(`${p}.${que}.filas`, t.reduce((s, x) => s + x.filas, 0))
      sal(`${p}.${que}.ms_media`, t.length ? t.reduce((s, x) => s + x.ms, 0) / t.length : 0); sal(`${p}.${que}.ms_max`, Math.max(0, ...t.map((x) => x.ms)))
    }
    const c = comprobarSociedad(paginas, EJERCICIOS, resumen.filas)
    sal(`${p}.entera`, c.entera); sal(`${p}.cuentas`, c.cuentas); sal(`${p}.cuentas_repetidas`, c.cuentasRepetidas)
    for (const [l, n] of Object.entries(c.largos)) sal(`${p}.cuentas_de_${l}`, n)
    for (const e of c.ejercicios) {
      for (const [n, v] of Object.entries(e)) if (typeof v === 'number' || typeof v === 'boolean') sal(`${p}.a${e.ejercicio}.${n.toLowerCase()}`, v)
      sal(`${p}.a${e.ejercicio}.meses_mal`, e.mesesMal.length); sal(`${p}.a${e.ejercicio}.iva_liquidaciones`, e.iva.meses)
      sal(`${p}.a${e.ejercicio}.iva_${e.iva.periodo ?? 'no_se_sabe'}`, 1)
    }
    await loQueNoSeSabia(erp, p, paginas.de<SubcuentaT>('subcuentas'), par.json)
  } catch (e) {
    // Qué ha fallado, sin su texto: puede llevar datos.
    sal(`${p}.fallo_http`, Number((e as { status?: number })?.status ?? 0)); sal(`${p}.fallo_${clave(e instanceof Error ? e.name : 'otro')}`, 1); sal(`${p}.ms`, Date.now() - t0)
  }
}
if (entera) await rutas()
process.exit(0)

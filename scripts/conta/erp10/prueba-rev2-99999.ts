// scripts/conta/erp10/prueba-rev2-99999.ts
//
// REV2 (24/12) · ¿Acepta la API de ERP10 una recibida con su I.V.A. al gasto (el ticket sin el N.I.F. del cliente)? Como la teclea el
// despacho (COM1): la base en su grupo y el I.V.A. en el 19 (GrupoGastos2 / ImporteGasto2). Julio dijo que sí a la prueba el 24/12.
//   1 · SOLO LECTURA de una empresa (LEER_EMPRESA): qué campos llevan sus recibidas con el grupo 19. Solo nombres de campo, códigos y recuentos.
//   2 · EN LA EMPRESA DE PRUEBAS (99999, fijada aquí), solo con «escribir: si» Y «confirmar: 99999»: DOS compras inventadas, una al 21 % y otra con dos
//       tipos. Se leen de vuelta y se comparan campo a campo; la primera se vuelve a mandar por mandarRecibida: no debe entrar otra.
// La salida son solo recuentos, códigos y nombres de campo (scripts/conta/salida-segura.mjs).
//   ERP10_PRUEBAS='{…}' LEER_EMPRESA=1522 ESCRIBIR=si CONFIRMAR=99999 npx tsx scripts/conta/erp10/prueba-rev2-99999.ts

import { ClienteErp10 } from '../../../supabase/functions/_shared/erp10Cliente.ts'
import { cuerpoRecibida, diferenciasDoc, mandarRecibida, type RecibidaLibro } from '../../../supabase/functions/_shared/erp10RecibidaApi.ts'

const EMPRESA = '99999'
const ACT = 1
const ESCRIBE = process.env.ESCRIBIR === 'si' && process.env.CONFIRMAR === EMPRESA
const LEER = String(process.env.LEER_EMPRESA ?? '').trim()
const k = JSON.parse(process.env.ERP10_PRUEBAS || '{}') as Record<string, string>
for (const c of ['client_id', 'client_secret', 'username', 'password', 'nombre_bd']) if (!k[c]) { console.log(`@@ secreto.falta.${c} 1`); process.exit(1) }

type Fila = Record<string, unknown>
const sal = (clave: string, valor: number | boolean) => console.log(`@@ ${clave.toLowerCase().replace(/[^a-z0-9_.]/g, '_').slice(0, 48)} ${Math.round(Number(valor))}`)
const num = (v: unknown) => (typeof v === 'number' ? v : Number(String(v ?? '').replace(',', '.')) || 0)
const cts = (v: unknown) => Math.round(num(v) * 100)
const vacio = (v: unknown) => v === null || v === undefined || v === '' || v === 0 || v === false || (typeof v === 'string' && (!v.trim() || v.trim() === '0'))
const cliente = (cod: string, escribir: boolean) => new ClienteErp10({
  // `pruebas: true` solo para que el NIF distinto no pare la lectura: el cliente que lee la otra empresa NO escribe.
  base: 'https://apicon.diezsoftware.com', nombreBd: k.nombre_bd, claves: { client_id: k.client_id, client_secret: k.client_secret, username: k.username, password: k.password },
  lista: [{ companyId: 'x', codEmpresa: cod, nif: 'B00000000', pruebas: true }], codEmpresa: cod,
  almacen: { leer: async () => null, guardar: async () => {}, caida: async () => {} }, escribir, pausaMs: 150,
})
const fallo = (err: unknown, pre: string) => { sal(`${pre}.fallo`, 1); const st = (err as { status?: number })?.status; if (typeof st === 'number') sal(`${pre}.fallo.http`, st) }
const grupos = (f: Fila) => [1, 2, 3, 4, 5].map((i) => ({ g: num(f[i === 1 ? 'GrupoGastos' : `GrupoGastos${i}`]), imp: cts(f[`ImporteGasto${i}`]) }))
const hoy = new Date().toISOString().slice(0, 10)
const ej = Number(hoy.slice(0, 4))
let bien = true

// ── 1 · Cómo las guarda el despacho ─────────────────────────────────────────────────────────────────────────────────
if (/^\d{1,6}$/.test(LEER) && LEER !== EMPRESA) {
  try {
    const l = cliente(LEER, false); await l.asegurarToken()
    const filas = (await l.todas<Fila>(`/api/facturasestimaciones/recibidas?$filter=${encodeURIComponent(`Ejercicio eq ${ej}`)}&$orderby=Numero`)).filter((f) => grupos(f).some((x) => x.g === 19 && x.imp))
    sal('real.con_19', filas.length)
    const cuenta = new Map<string, number>()
    for (const f of filas) for (const [c, v] of Object.entries(f)) if (!vacio(v)) {
      const codigo = /^(tipofactura|clave340|tiporetencion)$/i.test(c) || (typeof v === 'boolean') ? `_${num(v === true ? 1 : v)}` : ''
      const clave = `real.${c}${codigo}`; cuenta.set(clave, (cuenta.get(clave) ?? 0) + 1)
    }
    for (const [c, n] of [...cuenta].sort()) sal(c, n)
    for (const i of [2, 3, 4, 5]) sal(`real.en_grupo${i}`, filas.filter((f) => grupos(f)[i - 1].g === 19).length)
    sal('real.largo_del_grupo', String(filas[0]?.GrupoGastos2 ?? '').length)
  } catch (err) { fallo(err, 'real') }
}

// ── 2 · Dos compras inventadas en la 99999 ──────────────────────────────────────────────────────────────────────────
sal('escribe', ESCRIBE)
if (ESCRIBE) {
  try {
    const erp10 = cliente(EMPRESA, true); await erp10.asegurarToken()
    const sello = hoy.replaceAll('-', '').slice(2)
    const max = await erp10.recibidasEstimacion({ ejercicio: ej, actividad: ACT, top: 1 })
    let siguiente = Math.max(0, ...max.map((f) => Number(f.Numero) || 0)) + 1
    const rec = (n: string, tramos: RecibidaLibro['tramos']): RecibidaLibro => ({
      id: `prueba-${n}`, numeroLibro: siguiente++, fecha: hoy, proveedor: { nombre: 'PROVEEDOR DE PRUEBA SUMIED', nif: '00000000T' }, numeroFactura: `REV2-${sello}-${n}`,
      grupo: '01', concepto: 'Prueba de Sumied (REV2)', tramos, retencion: null, tipo: 1,
    })
    for (const [nombre, tramos] of [['uno', [{ pct: 21, base: 1000, cuota: 210 }]], ['dos', [{ pct: 21, base: 1000, cuota: 210 }, { pct: 10, base: 2000, cuota: 200 }]]] as const) {
      const r = rec(nombre.toUpperCase(), [...tramos])
      const iva = r.tramos.reduce((s, x) => s + x.cuota, 0)
      const base = r.tramos.reduce((s, x) => s + x.base, 0)
      const ya = await erp10.recibidasEstimacion({ ejercicio: ej, actividad: ACT, numeroFactura: r.numeroFactura, nif: r.proveedor.nif, top: 2 })
      sal(`${nombre}.ya_estaba`, ya.length)
      const cuerpo = { ...cuerpoRecibida(r, { empresa: Number(EMPRESA), actividad: ACT, numero: r.numeroLibro }), GrupoGastos2: '19', ImporteGasto2: iva / 100 }
      if (!ya.length) {
        try { await erp10.altaRecibidaEstimacion(cuerpo); sal(`${nombre}.aceptada`, 1) } catch (err) { bien = false; fallo(err, nombre); continue }
      }
      const v = (await erp10.recibidasEstimacion({ ejercicio: ej, actividad: ACT, numeroFactura: r.numeroFactura, nif: r.proveedor.nif, top: 2 }))
      sal(`${nombre}.filas`, v.length)
      if (!v[0]) { bien = false; continue }
      if (!ya.length) { const dif = diferenciasDoc(cuerpo, v[0]); sal(`${nombre}.diferencias`, dif.length); for (const d of dif) sal(`${nombre}.difiere.${d}`, 1); if (dif.length) bien = false }
      const g = grupos(v[0])
      sal(`${nombre}.grupo1`, g[0].g); sal(`${nombre}.grupo1_es_la_base`, g[0].imp === base)
      sal(`${nombre}.grupo2`, g[1].g); sal(`${nombre}.grupo2_es_el_iva`, g[1].imp === iva)
      sal(`${nombre}.total_bien`, cts(v[0].Total) === base + iva); sal(`${nombre}.cuotas_bien`, cts(v[0].TotalCuota) === iva)
      if (g[0].imp !== base || g[1].g !== 19 || g[1].imp !== iva || cts(v[0].Total) !== base + iva) bien = false
      for (const [c, x] of Object.entries(v[0])) if (!vacio(x)) sal(`${nombre}.campo.${c}`, 1)
      const otra = await mandarRecibida(erp10, { ...r, numeroLibro: siguiente }, { actividad: ACT, empresa: Number(EMPRESA), pdf: async () => null })
      sal(`${nombre}.otra_vez_no_entra`, otra.r.estado === 'ya_estaba'); if (otra.r.estado !== 'ya_estaba') bien = false
    }
  } catch (err) { bien = false; fallo(err, 'escribir') }
}
sal('todo_bien', bien)
process.exit(bien ? 0 : 1)

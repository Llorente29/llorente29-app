// scripts/conta/erp10/prueba-uev-99999.ts
//
// UEV (21/12) · ¿Cómo guarda ERP10 las EMITIDAS a un cliente de otro país de la UE? SOLO LECTURA, sin importes, NIF ni textos (el
// repositorio es público). LEER_EMPRESA admite varios códigos separados por comas. Por empresa, ejercicio y clase de emitida
// («u» = cliente con NIF-IVA de otro país UE o TipoOperacionIntracomunitaria ≠ 0; «n» = las demás, para contrastar) cuenta:
//   · el valor de cada campo corto de clasificación (TipoFactura, Clave340, No303, TipoOperacionIntracomunitaria, exención…);
//   · cómo son sus tramos: % de I.V.A. y si llevan cuota;
//   · el prefijo de país del NIF del cliente (dos letras, nunca el número).
// Y una HUELLA (sha-256, 16 hex) de «trimestre|% IVA|base|cuota» en céntimos de las «u», para casarla con Sumied después.
//   ERP10_PRUEBAS='{…}' LEER_EMPRESA=1,2 [EJERCICIOS=2025,2026] npx tsx scripts/conta/erp10/prueba-uev-99999.ts

import { createHash } from 'node:crypto'
import { ClienteErp10 } from '../../../supabase/functions/_shared/erp10Cliente.ts'
import { nifConPrefijoUe } from '../../../supabase/functions/_shared/erp10Semaforo.ts'

const BASE = 'https://apicon.diezsoftware.com'
const CODIGOS = String(process.env.LEER_EMPRESA ?? '').split(',').map((x) => x.trim()).filter((x) => /^\d{1,6}$/.test(x))
const EJS = String(process.env.EJERCICIOS || '2025,2026').split(',').map((x) => Number(x.trim())).filter((x) => x >= 2000 && x <= 2100)
const sal = (clave: string, valor: number | string) => console.log(`@@ ${clave.slice(0, 48)} ${typeof valor === 'string' ? valor : Math.trunc(valor)}`)

type Fila = Record<string, unknown>
const num = (v: unknown) => (typeof v === 'number' ? v : Number(String(v ?? 0).replace(',', '.')) || 0)
const cent = (v: unknown) => Math.round(num(v) * 100)
const limpia = (k: string) => k.toLowerCase().replace(/[^a-z0-9_]/g, '_')
const huella = (lineas: string[]) => createHash('sha256').update([...lineas].sort().join('\n')).digest('hex').slice(0, 16)
const valorCorto = (v: unknown): string =>
  typeof v === 'boolean' ? String(v)
    : typeof v === 'number' && Math.abs(v) <= 100 && Number.isInteger(v) ? (v < 0 ? `m${-v}` : `v${v}`)
    : typeof v === 'string' && /^[A-Za-z0-9]{0,3}$/.test(v) ? `t${v.toLowerCase() || '_'}`
    : v == null ? 'nulo' : 'x'
const CAMPOS = /tipofactura|clave|no303|no349|intra|exen|sujet|oper|regimen|pais|tipoiden|isp|inversion|criterio|caja|rectif|recargo/i

if (!CODIGOS.length) { console.log('@@ falta.leer_empresa 1'); process.exit(1) }
const k = JSON.parse(process.env.ERP10_PRUEBAS || '{}') as Record<string, string>
for (const c of ['client_id', 'client_secret', 'username', 'password', 'nombre_bd']) if (!k[c]) { console.log(`@@ secreto.falta.${c} 1`); process.exit(1) }
const almacen = { leer: async () => null, guardar: async () => {}, caida: async () => {} }

let bien = true
for (const cod of CODIGOS) {
  const l = new ClienteErp10({
    base: BASE, nombreBd: k.nombre_bd,
    claves: { client_id: k.client_id, client_secret: k.client_secret, username: k.username, password: k.password },
    // `pruebas: true` solo para que el NIF distinto no pare la lectura: este cliente NO escribe.
    lista: [{ companyId: 'x', codEmpresa: cod, nif: 'B00000000', pruebas: true }], codEmpresa: cod, almacen, escribir: false, pausaMs: 100,
  })
  const leer = async (ruta: string): Promise<Fila[]> => {
    for (let intento = 1; ; intento++) {
      try { return await l.todas<Fila>(ruta) } catch (err) {
        if (intento >= 3) throw err
        await new Promise((r) => setTimeout(r, 5000 * intento))
      }
    }
  }
  const e = `e${cod}`
  try {
    sal(`${e}.entrar`, (await l.asegurarToken()) ? 1 : 0)
    for (const ej of EJS) {
      const p = `${e}.y${ej}`
      try {
        const filas = await leer(`/api/facturasestimaciones/emitidas?$filter=${encodeURIComponent(`Ejercicio eq ${ej}`)}`)
        sal(`${p}.n`, filas.length)
        const claves = new Set<string>(); for (const f of filas) for (const c of Object.keys(f)) claves.add(c)
        const campos = [...claves].filter((c) => CAMPOS.test(c)).sort()
        const cuenta = new Map<string, number>()
        const lineas: string[] = []
        for (const f of filas) {
          const ue = nifConPrefijoUe(f.CifCliente) || (num(f.TipoOperacionIntracomunitaria) !== 0)
          const q = `${p}.${ue ? 'u' : 'n'}`
          const mas = (c: string) => { const kk = `${q}.${c}`.slice(0, 48); cuenta.set(kk, (cuenta.get(kk) ?? 0) + 1) }
          mas('docs')
          for (const c of campos) mas(`c.${limpia(c)}.${valorCorto(f[c])}`)
          if (!ue) continue
          const pre = String(f.CifCliente ?? '').toUpperCase().replace(/[\s.\-]/g, '').slice(0, 2)
          mas(`pais.${/^[A-Z]{2}$/.test(pre) ? pre.toLowerCase() : 'x'}`)
          const fe = String(f.Fecha ?? '').replace(/[^0-9]/g, '').slice(0, 8)
          const tri = Math.floor((Number(fe.slice(4, 6)) - 1) / 3) + 1
          mas(`t${tri}`)
          const tr = [1, 2, 3, 4].map((i) => ({ b: cent(f[`Base${i}`]), pct: cent(f[`Iva${i}`]), c: cent(f[`Cuota${i}`]) })).filter((t) => t.b !== 0 || t.c !== 0)
          if (!tr.length) mas('sin_tramos')
          for (const t of tr) {
            mas(`tramo.iva${t.pct / 100}.${t.c !== 0 ? 'con' : 'sin'}_cuota${t.b < 0 ? '.neg' : ''}`)
            lineas.push(`${tri}|${t.pct}|${t.b}|${t.c}`)
          }
          if (cent(f.CuotaRetencion) !== 0) mas('con_retencion')
          if (cent(f.Total) === tr.reduce((s, t) => s + t.b + t.c, 0) - cent(f.CuotaRetencion)) mas('total_cuadra')
        }
        for (const [c, n] of [...cuenta.entries()].sort()) sal(c, n)
        if (lineas.length) sal(`${p}.u.huella`, huella(lineas))
      } catch (err) {
        sal(`${p}.fallo`, 1); const st = (err as { status?: number })?.status; if (typeof st === 'number') sal(`${p}.fallo.http`, st)
        bien = false
      }
    }
  } catch (err) {
    sal(`${e}.fallo`, 1); const st = (err as { status?: number })?.status; if (typeof st === 'number') sal(`${e}.fallo.http`, st)
    bien = false
  }
}
process.exit(bien ? 0 : 1)

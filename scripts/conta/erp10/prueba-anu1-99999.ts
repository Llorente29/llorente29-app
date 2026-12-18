// scripts/conta/erp10/prueba-anu1-99999.ts
//
// ANU1 (18/12) · Medir cómo decide ERP10 qué va al 347 de un autónomo en estimación. SOLO LECTURA, sin importes ni textos.
//   La API de ERP10 no tiene rutas de modelos (CN0): el 347 de ERP10 sale de sus libros y de dos marcas por documento,
//   IncluirEn347 y No347. Aquí se cuenta, por ejercicio y libro (emitidas, recibidas; otros gastos con N.I.F.):
//     · cuántos documentos llevan cada combinación de marcas, y cruzadas con retención, sin N.I.F., país de fuera,
//       TipoFactura y cobro en metálico;
//     · cuántos terceros pasan de 3.005,06 € (base + I.V.A. + recargo) con las marcas y sin ellas;
//     · una HUELLA (sha-256, 16 hex) de la lista «clave|NIF|céntimos» ordenada, para casarla con la que calcule Sumied
//       sin que ningún importe ni N.I.F. salga al registro (el repositorio es público).
//   ERP10_PRUEBAS='{…}' LEER_EMPRESA=… [EJERCICIOS=2025,2026] npx tsx scripts/conta/erp10/prueba-anu1-99999.ts

import { createHash } from 'node:crypto'
import { ClienteErp10 } from '../../../supabase/functions/_shared/erp10Cliente.ts'

const BASE = 'https://apicon.diezsoftware.com'
const LEER = String(process.env.LEER_EMPRESA ?? '').trim()
const EJS = String(process.env.EJERCICIOS || '2025,2026').split(',').map((x) => Number(x.trim())).filter((x) => x >= 2000 && x <= 2100)
const sal = (clave: string, valor: number | boolean | string) =>
  console.log(`@@ ${clave} ${typeof valor === 'string' ? valor : typeof valor === 'boolean' ? (valor ? 1 : 0) : Math.trunc(valor)}`)
const UMBRAL = 300506 // 3.005,06 € en céntimos

type Fila = Record<string, unknown>
const num = (v: unknown) => (typeof v === 'number' ? v : Number(v ?? 0) || 0)
const si = (v: unknown) => v === true || v === 1 || v === '1' || v === 'true' || v === 'S'
const cent = (v: number) => Math.round(v * 100)
const nifDe = (f: Fila, lib: 'e' | 'r' | 'og') => String((lib === 'e' ? f.CifCliente : lib === 'r' ? f.CifProveedor : f.NifProveedor) ?? '').trim().toUpperCase()
/** Base + I.V.A. + recargo del documento (el «importe total» del art. 34.2.a del RD 1065/2007), en céntimos. */
const importe = (f: Fila, lib: 'e' | 'r' | 'og') => {
  if (lib === 'og') return cent(num(f.Importe))
  let s = 0
  for (const i of [1, 2, 3, 4]) s += num(f[`Base${i}`]) + num(f[`Cuota${i}`]) + num(f[`CuotaRecargo${i}`])
  return cent(s)
}
const huella = (lineas: string[]) => createHash('sha256').update([...lineas].sort().join('\n')).digest('hex').slice(0, 16)

if (!LEER || !/^\d{1,6}$/.test(LEER)) { console.log('@@ falta.leer_empresa 1'); process.exit(1) }
const k = JSON.parse(process.env.ERP10_PRUEBAS || '{}') as Record<string, string>
for (const c of ['client_id', 'client_secret', 'username', 'password', 'nombre_bd']) if (!k[c]) { console.log(`@@ secreto.falta.${c} 1`); process.exit(1) }
const almacen = { leer: async () => null, guardar: async () => {}, caida: async () => {} }
const l = new ClienteErp10({
  base: BASE, nombreBd: k.nombre_bd,
  claves: { client_id: k.client_id, client_secret: k.client_secret, username: k.username, password: k.password },
  // `pruebas: true` solo para que el NIF distinto no pare la lectura: este cliente NO escribe.
  lista: [{ companyId: 'x', codEmpresa: LEER, nif: 'B00000000', pruebas: true }], codEmpresa: LEER, almacen, escribir: false, pausaMs: 100,
})

let bien = true
try {
  sal('entrar', !!(await l.asegurarToken()))
  for (const ej of EJS) {
    for (const [lib, ruta] of [['e', '/api/facturasestimaciones/emitidas'], ['r', '/api/facturasestimaciones/recibidas'], ['og', '/api/otros/gastos']] as const) {
      const p = `y${ej}.${lib}`
      console.log(`@@ # anu1.${p}`)
      try {
        // ERP10 da 400 a ratos con la misma petición (18/12): hasta tres intentos.
        let filas: Fila[] = []
        for (let intento = 1; ; intento++) {
          try { filas = await l.todas<Fila>(`${ruta}?$filter=${encodeURIComponent(`Ejercicio eq ${ej}`)}`); break } catch (err) {
            if (intento >= 3) throw err
            sal(`${p}.reintento`, intento); await new Promise((r) => setTimeout(r, 5000 * intento))
          }
        }
        sal(`${p}.n`, filas.length)
        const cuenta = new Map<string, number>()
        const mas = (c: string) => cuenta.set(c, (cuenta.get(c) ?? 0) + 1)
        // 18/12, primera lectura: las 82 recibidas de 2026 llevan IncluirEn347 Y No347 a falso; se mira con las dos marcas por separado.
        const porNif = { sin_no347: new Map<string, number>(), con_incluir: new Map<string, number>(), todas: new Map<string, number>() }
        for (const f of filas) {
          const nif = nifDe(f, lib)
          const imp = importe(f, lib)
          const ret = num(f.CuotaRetencion) !== 0
          const pais = String(f.Pais ?? '').trim().toUpperCase()
          const fuera = (pais !== '' && pais !== 'ES' && pais !== '724') || /^[A-Z]{2}/.test(nif)
          if (lib === 'og') { if (nif) mas('con_nif'); porNif.todas.set(nif, (porNif.todas.get(nif) ?? 0) + imp); continue }
          const inc = si(f.IncluirEn347); const no = si(f.No347)
          const m = `${inc ? 'inc' : 'noinc'}_${no ? 'no347' : 'si347'}`
          mas(`m.${m}`)
          mas(`m.${m}.${ret ? 'ret' : 'sinret'}`)
          if (!nif) mas(`m.${m}.sin_nif`)
          if (fuera) mas(`m.${m}.fuera`)
          if (si(f.CobroEnMetalico)) mas(`m.${m}.metalico`)
          if (si(f.TransmisionInmuebles)) mas(`m.${m}.inmuebles`)
          mas(`m.${m}.tipo${Math.trunc(num(f.TipoFactura))}`)
          if (lib === 'r') mas(`m.${m}.claveop${String(f.ClaveOperaciones ?? '').replace(/[^0-9a-z]/gi, '').toLowerCase().slice(0, 4) || 'vacia'}`)
          if (nif) {
            porNif.todas.set(nif, (porNif.todas.get(nif) ?? 0) + imp)
            if (!no) porNif.sin_no347.set(nif, (porNif.sin_no347.get(nif) ?? 0) + imp)
            if (inc) porNif.con_incluir.set(nif, (porNif.con_incluir.get(nif) ?? 0) + imp)
          }
        }
        // 18/12, con el 390 de 2025 presentado en la mano: ¿los libros de hoy son los de entonces? Por trimestre (y TipoFactura
        // en recibidas), una huella de «trimestre|tipo|base|cuota» en céntimos, y cuántos documentos se metieron en ERP10 después
        // de una fecha (DESPUES_DE, aaaammdd). Sin importes en el registro.
        if (lib !== 'og') {
          const tri = new Map<string, [number, number]>()
          const despues = Number(process.env.DESPUES_DE || 0)
          for (const f of filas) {
            const fe = String(f.Fecha ?? '').replace(/[^0-9]/g, '').slice(0, 8)
            const q = Math.floor((Number(fe.slice(4, 6)) - 1) / 3) + 1
            const clave = `${q}|${lib === 'r' ? Math.trunc(num(f.TipoFactura)) : 0}`
            let b = 0; let c = 0
            for (const i of [1, 2, 3, 4]) { b += num(f[`Base${i}`]); c += num(f[`Cuota${i}`]) }
            const t = tri.get(clave) ?? [0, 0]; tri.set(clave, [t[0] + cent(b), t[1] + cent(c)])
            if (lib === 'r') { const k2 = `${q}|x`; const t2 = tri.get(k2) ?? [0, 0]; tri.set(k2, [t2[0] + cent(b), t2[1] + cent(c)]) }
            const intro = Number(String(f.FechaIntroduccionFactura ?? '').replace(/[^0-9]/g, '').slice(0, 8))
            if (despues && intro > despues) mas(`intro_despues.t${q}`)
          }
          for (const [clave, [b, c]] of [...tri.entries()].sort()) sal(`${p}.huella_t.${clave.replace('|', '_tipo')}`, huella([`${clave}|${b}|${c}`]))
          sal(`${p}.huella_anio`, huella([...tri.entries()].filter(([k]) => !k.endsWith('|x')).map(([k, [b, c]]) => `${k}|${b}|${c}`)))
        }
        // 18/12: los documentos que ERP10 deja fuera del 303 (No303) y los repetidos (mismo NIF y n.º de factura), por su Numero
        // de ERP10 (un entero, sin importes ni nombres), para casarlos con Sumied.
        if (lib !== 'og') {
          for (const f of filas) if (si(f.No303)) sal(`${p}.no303.numero_${Math.trunc(num(f.Numero))}`, 1)
          // ¿Se metió en ERP10 después de presentar el 303 de su trimestre? (plazo general: 20 del mes siguiente; 4T, 30 de enero)
          for (const f of filas) {
            const fe = String(f.Fecha ?? '').replace(/[^0-9]/g, '').slice(0, 8)
            const y = Number(fe.slice(0, 4)); const q = Math.floor((Number(fe.slice(4, 6)) - 1) / 3) + 1
            const plazo = q === 4 ? (y + 1) * 10000 + 130 : y * 10000 + (q * 3 + 1) * 100 + 20
            const intro = Number(String(f.FechaIntroduccionFactura ?? '').replace(/[^0-9]/g, '').slice(0, 8))
            if (intro > plazo) sal(`${p}.tarde.numero_${Math.trunc(num(f.Numero))}`, intro)
          }
          // ANU1a: el TipoFactura (5 intracomunitaria, 7 inversión del sujeto pasivo) de cada recibida, por su Numero y su actividad
          // (un entero, sin importes ni nombres), para la tabla conta_estimacion_erp10_tipo del ejercicio.
          if (lib === 'r') for (const f of filas) { const t = Math.trunc(num(f.TipoFactura)); if (t === 5 || t === 7) sal(`${p}.tipofactura.act${Math.trunc(num(f.Actividad))}.numero_${Math.trunc(num(f.Numero))}`, t) }
          const vistos = new Map<string, number>()
          for (const f of filas) {
            const k = `${nifDe(f, lib)}|${String(f.NumeroFactura ?? '').trim().toUpperCase()}`
            const antes = vistos.get(k)
            if (antes !== undefined) sal(`${p}.repetida.numero_${Math.trunc(num(f.Numero))}`, antes)
            else vistos.set(k, Math.trunc(num(f.Numero)))
          }
        }
        for (const [c, n] of [...cuenta.entries()].sort()) sal(`${p}.${c}`, n)
        for (const [nombre, mapa] of Object.entries(porNif)) {
          const sobre = [...mapa.entries()].filter(([nif, c]) => nif && Math.abs(c) > UMBRAL)
          sal(`${p}.terceros.${nombre}`, mapa.size)
          sal(`${p}.sobre_umbral.${nombre}`, sobre.length)
          if (sobre.length) sal(`${p}.huella.${nombre}`, huella(sobre.map(([nif, c]) => `${lib === 'e' ? 'B' : 'A'}|${nif}|${c}`)))
        }
      } catch (err) {
        sal(`${p}.fallo`, 1); const st = (err as { status?: number })?.status; if (typeof st === 'number') sal(`${p}.fallo.http`, st)
        bien = false
      }
    }
  }
} catch (err) {
  sal('fallo', 1); const st = (err as { status?: number })?.status; if (typeof st === 'number') sal('fallo.http', st)
  bien = false
}
process.exit(bien ? 0 : 1)

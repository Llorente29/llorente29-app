// scripts/conta/erp10/prueba-alta-99999.ts
//
// ALT0 (18/12) · ¿Qué dice ERP10 (apiCON) de una empresa de estimación para darla de alta en Sumied solo con su código?
// SOLO LECTURA. El repositorio es público: NUNCA sale un nombre, un NIF, una dirección ni un importe. Sale:
//   · /api/parametros: los NOMBRES de sus campos (con «lleno» 1/0) y, de los de clasificación (tipos, régimen, modalidad,
//     dígitos, territorio), su valor si es un número o un sí/no.
//   · /api/actividades: cuántas, y de cada una su Codigo, el epígrafe en cifras, los años de alta y baja y los campos de
//     clasificación (TipoActividad y los que suenen a régimen/modalidad/IVA), en número.
//   · Emitidas y recibidas del ejercicio: por actividad, recuentos de TipoRetencion y PorcentajeRetencion.
//   ERP10_PRUEBAS='{…}' LEER_EMPRESA=22,51,78 [EJERCICIO=2026] npx tsx scripts/conta/erp10/prueba-alta-99999.ts

import { ClienteErp10 } from '../../../supabase/functions/_shared/erp10Cliente.ts'

const BASE = 'https://apicon.diezsoftware.com'
const EJ = Number(process.env.EJERCICIO || new Date().getUTCFullYear())
const k = JSON.parse(process.env.ERP10_PRUEBAS || '{}') as Record<string, string>
const clave = (s: string) => s.toLowerCase().replace(/[^a-z0-9_.]/g, '').slice(0, 48)
const sal = (c: string, v: number | boolean) => console.log(`@@ ${clave(c)} ${typeof v === 'boolean' ? (v ? 1 : 0) : Math.trunc(v)}`)
for (const c of ['client_id', 'client_secret', 'username', 'password', 'nombre_bd']) if (!k[c]) { sal(`secreto.falta.${c}`, 1); process.exit(1) }
const claves = { client_id: k.client_id, client_secret: k.client_secret, username: k.username, password: k.password }
const codigos = String(process.env.LEER_EMPRESA || '').split(/[,-]/).map((x) => x.trim()).filter((x) => /^\d{1,6}$/.test(x)).slice(0, 6)
if (!codigos.length) { sal('codigos.vacios', 1); process.exit(1) }

// Solo lectura: escribir false; «pruebas» para no parar por el NIF (aquí aún no se sabe: es lo que se quiere leer).
const mk = (cod: string) => new ClienteErp10({
  base: BASE, nombreBd: k.nombre_bd, claves,
  lista: [{ companyId: 'x', codEmpresa: cod, nif: 'B00000000', pruebas: true }], codEmpresa: cod,
  almacen: { leer: async () => null, guardar: async () => {}, caida: async () => {} }, escribir: false, pausaMs: 50,
})
const CLASIF = /tipo|regim|modal|estimac|simplif|normal|digito|territ|recargo|prorrat|criterio|caja|iva|retenc|grupo|sii|mensual|periodo|ejercicio|actividad/i
const PERSONAL = /nombre|nif|cif|domic|direc|calle|via|postal|pobla|provin|telef|movil|mail|correo|contacto|represent|iban|cuenta|web|fax|piso|puerta|numero/i
const num = (v: unknown): number | null => typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'boolean' ? (v ? 1 : 0) : typeof v === 'string' && /^-?\d{1,6}$/.test(v.trim()) ? Number(v.trim()) : null
const lleno = (v: unknown) => !(v === null || v === undefined || v === '' || v === 0 || v === false)
const anio = (v: unknown) => { const m = /^(\d{4})/.exec(String(v ?? '')); return m ? Number(m[1]) : 0 }
const lista = (j: unknown): Record<string, unknown>[] => Array.isArray(j) ? j as Record<string, unknown>[] : Array.isArray((j as { Items?: unknown })?.Items) ? (j as { Items: Record<string, unknown>[] }).Items : j && typeof j === 'object' ? [j as Record<string, unknown>] : []

let bien = true
for (const cod of codigos) {
  console.log(`@@ # c${cod}`)
  const l = mk(cod)
  try {
    await l.asegurarToken()
    // 1 · Parámetros: nombres de campos y valores de clasificación.
    const par = await l.get<unknown>('/api/parametros')
    sal(`c${cod}.par.http`, par.status)
    const p = lista(par.json)[0] ?? {}
    for (const [c, v] of Object.entries(p).sort(([a], [b]) => a.localeCompare(b))) {
      if (v && typeof v === 'object') { sal(`c${cod}.par.${c}.objeto`, 1); continue }
      const n = num(v)
      if (CLASIF.test(c) && !PERSONAL.test(c) && n !== null) sal(`c${cod}.par.${c}`, n)
      else sal(`c${cod}.par.${c}.lleno`, lleno(v))
    }
    // 2 · Actividades.
    const acts = await l.todas<Record<string, unknown>>('/api/actividades')
    sal(`c${cod}.act.n`, acts.length)
    const camposAct = [...new Set(acts.flatMap((a) => Object.keys(a)))].sort()
    for (const c of camposAct) sal(`c${cod}.act.campo.${c}`, 1)
    for (const a of acts) {
      const n = num(a.Codigo) ?? -1
      const epi = String(a.Epigrafe ?? '').replace(/\D/g, '')
      sal(`c${cod}.a${n}.epigrafe`, epi ? Number(epi) : 0)
      sal(`c${cod}.a${n}.epigrafe_punto`, /\./.test(String(a.Epigrafe ?? '')))
      sal(`c${cod}.a${n}.alta`, anio(a.FechaInicio))
      sal(`c${cod}.a${n}.baja`, anio(a.FechaFin))
      for (const [c, v] of Object.entries(a)) {
        if (/^(codigo|epigrafe|fechainicio|fechafin)$/i.test(c) || PERSONAL.test(c)) continue
        const x = num(v)
        if (x !== null && CLASIF.test(c)) sal(`c${cod}.a${n}.${c}`, x)
      }
    }
    // 3 · Retenciones por actividad en emitidas y recibidas del ejercicio.
    for (const [lib, ruta] of [['e', '/api/facturasestimaciones/emitidas'], ['r', '/api/facturasestimaciones/recibidas']] as const) {
      const filas = await l.todas<Record<string, unknown>>(`${ruta}?$filter=${encodeURIComponent(`Ejercicio eq ${EJ}`)}`)
      sal(`c${cod}.${lib}.n`, filas.length)
      const cuenta = new Map<string, number>()
      for (const f of filas) {
        const k2 = `c${cod}.${lib}.act${num(f.Actividad) ?? 'x'}.ret${num(f.TipoRetencion) ?? 0}.pct${Math.round(Number(f.PorcentajeRetencion ?? 0))}`
        cuenta.set(k2, (cuenta.get(k2) ?? 0) + 1)
      }
      for (const [c, v] of [...cuenta.entries()].sort()) sal(c, v)
    }
  } catch (err) {
    sal(`c${cod}.fallo`, 1); const st = (err as { status?: number })?.status; if (typeof st === 'number') sal(`c${cod}.fallo.http`, st); bien = false
  }
}
process.exit(bien ? 0 : 1)

// scripts/conta/erp10/prueba-api3-99999.ts
//
// API3 (19/12) · OTROS INGRESOS, OTROS GASTOS y BIENES DE INVERSIÓN por la API de ERP10. Paso 1: SOLO LEE el Swagger de apiCON
// (público): las rutas de otros e inmovilizados (método y parámetros) y los campos de sus modelos (tipo, largo, obligatorios).
// Si LEER_EMPRESA viene informada: cuántos otros ingresos y gastos tiene (recuentos, nunca valores) y los campos que traen.
//   ERP10_PRUEBAS='{…}' [LEER_EMPRESA=…] npx tsx scripts/conta/erp10/prueba-api3-99999.ts

import { ClienteErp10 } from '../../../supabase/functions/_shared/erp10Cliente.ts'

const BASE = 'https://apicon.diezsoftware.com'
const LEER = String(process.env.LEER_EMPRESA ?? '').trim()
const sal = (clave: string, valor: number | boolean) => console.log(`@@ ${clave} ${typeof valor === 'boolean' ? (valor ? 1 : 0) : Math.trunc(valor)}`)
const quitar = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')
type Prop = { type?: string; maxLength?: number; $ref?: string; items?: { $ref?: string; type?: string } }
type Def = { properties?: Record<string, Prop>; required?: string[] }
type Op = { parameters?: { name: string; in: string; required?: boolean; type?: string; schema?: { $ref?: string } }[]; responses?: Record<string, { schema?: { $ref?: string; items?: { $ref?: string } } }> }

try {
  const r = await fetch(`${BASE}/swagger/docs/v1`)
  sal('swagger.http', r.status)
  const sw = (await r.json()) as { paths?: Record<string, Record<string, Op>>; definitions?: Record<string, Def> }
  const rutas = Object.keys(sw.paths ?? {}).filter((x) => /\/otros|inmoviliz/i.test(x))
  const nombre = (ref?: string) => ref?.split('/').pop()
  const modelos = new Set<string>()
  for (const ruta of rutas) for (const [m, op] of Object.entries(sw.paths![ruta])) {
    const k = `ruta.${m}.${quitar(ruta).slice(0, 44)}`
    sal(k, 1)
    for (const p of op.parameters ?? []) {
      sal(`${k}.p.${p.in}.${quitar(p.name).slice(0, 18)}${p.required ? '.r' : ''}`, 1)
      const d = nombre(p.schema?.$ref); if (d) modelos.add(d)
    }
    const sch = op.responses?.['200']?.schema
    const d = nombre(sch?.items?.$ref ?? sch?.$ref); if (d) { modelos.add(d); sal(`${k}.resp.${quitar(d).slice(0, 24)}`, 1) }
  }
  const vistas = new Set<string>()
  const volcar = (def: string, nivel: number) => {
    if (vistas.has(def) || nivel > 3) return
    vistas.add(def)
    const d = sw.definitions?.[def]
    const req = new Set(d?.required ?? [])
    for (const [campo, v] of Object.entries(d?.properties ?? {})) {
      const sub = nombre(v.$ref ?? v.items?.$ref)
      sal(`sw.${quitar(def).slice(0, 22)}.${quitar(campo).slice(0, 28)}.${req.has(campo) ? 'r' : 'o'}${(sub ? `ref${quitar(sub).slice(0, 14)}` : (v.type ?? '?')).slice(0, 22)}`, v.maxLength ?? 0)
      if (sub) volcar(sub, nivel + 1)
    }
  }
  for (const m of modelos) volcar(m, 0)
} catch (err) {
  sal('swagger.fallo', 1); void err
}

if (LEER) {
  const k = JSON.parse(process.env.ERP10_PRUEBAS || '{}') as Record<string, string>
  for (const c of ['client_id', 'client_secret', 'username', 'password', 'nombre_bd']) if (!k[c]) { console.log(`@@ secreto.falta.${c} 1`); process.exit(1) }
  if (!/^\d{1,6}$/.test(LEER)) { console.log('@@ falta.leer_empresa 1'); process.exit(1) }
  const almacen = { leer: async () => null, guardar: async () => {}, caida: async () => {} }
  const l = new ClienteErp10({
    base: BASE, nombreBd: k.nombre_bd,
    claves: { client_id: k.client_id, client_secret: k.client_secret, username: k.username, password: k.password },
    lista: [{ companyId: 'x', codEmpresa: LEER, nif: 'B00000000', pruebas: true }], codEmpresa: LEER, almacen, escribir: false, pausaMs: 100,
  })
  try {
    sal('entrar', !!(await l.asegurarToken()))
    for (const tipo of ['ingresos', 'gastos']) {
      for (const ruta of [`/api/otros/${tipo}`, `/api/otros/${tipo}/${LEER}`]) {
        const r = await l.get<unknown>(ruta + (ruta.endsWith(LEER) ? '' : ''))
        sal(`get.${tipo}.${quitar(ruta).slice(0, 24)}.http`, r.status)
        const j = r.json as { Datos?: unknown[] } | unknown[] | null
        const filas = (Array.isArray(j) ? j : Array.isArray((j as { Datos?: unknown[] })?.Datos) ? (j as { Datos: unknown[] }).Datos : []) as Record<string, unknown>[]
        if (r.status === 200) {
          sal(`get.${tipo}.n`, filas.length)
          for (const c of [...new Set(filas.flatMap((f) => Object.keys(f ?? {})))].sort()) sal(`get.${tipo}.campo.${quitar(c).slice(0, 30)}`, filas.filter((f) => f[c] !== null && f[c] !== undefined && f[c] !== '').length)
          break
        }
      }
    }
  } catch (err) {
    console.log(`@@ lectura.fallo 1`); void err
  }
}

// ── Escribir en la 99999 (solo con ESCRIBIR=si y CONFIRMAR=99999): UN otro ingreso, UN otro gasto y UN bien, inventados, con el mismo
// código que usa la función (erp10OtrosBienesApi.ts). Se mandan dos veces: la segunda debe dar «ya_estaba».
if (process.env.ESCRIBIR === 'si' && process.env.CONFIRMAR === '99999') {
  const { mandarBien, mandarOtro } = await import('../../../supabase/functions/_shared/erp10OtrosBienesApi.ts')
  const k = JSON.parse(process.env.ERP10_PRUEBAS || '{}') as Record<string, string>
  const almacen = { leer: async () => null, guardar: async () => {}, caida: async () => {} }
  const l = new ClienteErp10({
    base: BASE, nombreBd: k.nombre_bd,
    claves: { client_id: k.client_id, client_secret: k.client_secret, username: k.username, password: k.password },
    lista: [{ companyId: 'x', codEmpresa: '99999', nif: 'B00000000', pruebas: true }], codEmpresa: '99999', almacen, escribir: true, pausaMs: 100,
  })
  const ACT = Number(process.env.ACTIVIDAD ?? 1)
  const hoy = new Date().toISOString().slice(0, 10)
  const EJ = Number(hoy.slice(0, 4))
  try {
    sal('w.entrar', !!(await l.asegurarToken()))
    for (const tipo of ['ingreso', 'gasto'] as const) {
      const max = Number((await l.otrosEstimacion(tipo, { ejercicio: EJ, actividad: ACT, top: 1 }))[0]?.Numero ?? 0)
      sal(`w.${tipo}.max_antes`, max)
      const o = { id: 'x', tipo, numeroLibro: max + 1, fecha: hoy, grupo: tipo === 'ingreso' ? '01' : '03', concepto: 'Prueba de Sumied (API3)', importe: 123, tercero: tipo === 'gasto' ? { nombre: 'PROVEEDOR DE PRUEBA', nif: '00000000T' } : null }
      for (const v of [1, 2]) {
        const { r, entro } = await mandarOtro(l, o, { actividad: ACT, empresa: 99999 })
        sal(`w.${tipo}.v${v}.${r.estado}`, entro)
        if (r.motivo) { sal(`w.${tipo}.v${v}.http`, Number(/\((\d{3})\)/.exec(r.motivo)?.[1] ?? 0)); for (const w of ['grupo', 'actividad', 'ejercicio', 'existe', 'obligatorio', 'tipoingreso', 'importe', 'fecha', 'distinto', 'devolver']) if (r.motivo.toLowerCase().includes(w)) sal(`w.${tipo}.v${v}.dice.${w}`, 1) }
      }
    }
    // Variantes del alta de un otro ingreso (da 500 con el cuerpo de AUT1): cuál admite ERP10.
    {
      const { cuerpoOtroApi } = await import('../../../supabase/functions/_shared/erp10OtrosBienesApi.ts')
      const base = cuerpoOtroApi({ id: 'x', tipo: 'ingreso', numeroLibro: 900, fecha: hoy, grupo: '01', concepto: 'Prueba de Sumied (API3)', importe: 123, tercero: null }, { empresa: 99999, actividad: ACT })
      const variantes: [string, Record<string, unknown>][] = [
        ['a_pagada_false', { ...base, Numero: 901, FacturaPagada: false }],
        ['b_cobro_ceros', { ...base, Numero: 902, FacturaPagada: false, ImporteCobrado: 0, FechaPago: 0, BancoPago: 0 }],
        ['c_grupo02', { ...base, Numero: 903, TipoIngreso: '02' }],
        ['d_sin_empresa', (({ Empresa: _e, ...r }) => ({ ...r, Numero: 904 }))(base as Record<string, unknown> & { Empresa: unknown })],
        ['e_concepto_corto', { ...base, Numero: 905, Concepto: 'Prueba' }],
      ]
      for (const [n, cuerpo] of variantes) {
        try { await l.altaOtroEstimacion('ingreso', cuerpo); sal(`w.var.${n}.ok`, 1) } catch (err) { sal(`w.var.${n}.http`, Number((err as { status?: number })?.status ?? 0)) }
      }
    }
    const lista = await l.inmovilizadosEstimacion(99999)
    const codigo = Math.max(900000, ...lista.map((f) => Number(f.Codigo) || 0)) + 1
    sal('w.bien.n_antes', lista.length)
    const bien = { id: 'x', codigo, descripcion: 'Bien de prueba de Sumied (API3)', proveedorErp10: null, fechaFuncionamiento: hoy, fechaCompra: hoy, facturaCompra: 'PRUEBA-1', precio: 100000, valorResidual: 0, porcentaje: 10, inmaterial: false, fechaBaja: null, motivoBaja: null as null, importeVenta: null }
    for (const v of [1, 2]) {
      const { r, entro } = await mandarBien(l, bien, { actividad: ACT, empresa: 99999 })
      sal(`w.bien.v${v}.${r.estado}`, entro)
      if (r.motivo) sal(`w.bien.v${v}.motivo.${quitar(r.motivo.replace(/[0-9]+/g, '')).slice(0, 70)}`, 1)
    }
  } catch (err) {
    const m = err instanceof Error ? err.message : String(err); sal(`w.fallo.${quitar(m.replace(/[0-9]+/g, '')).slice(0, 70)}`, Number((err as { status?: number })?.status ?? 0))
  }
}

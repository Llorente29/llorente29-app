// tests/conta/imp4/empresaExistente.test.ts
//
// IMP4 · «Importación empresa» en una empresa que YA está en el despacho, y que entre todo lo de ERP10. Con una base DE
// MENTIRA y un .SDB hecho a mano (T11: todo inventado). Lo que se mira:
//   · si el alta contesta «pregunta», la importación se para ahí, avisa con la empresa de Sumied y no escribe nada más;
//   · con la respuesta «sí» (existente), los libros van a esa empresa sin régimen, ejercicios, subcuentas ni bancos; la frase
//     dice que se trajo a la que ya estaba y el resultado lo marca;
//   · si algo falla después de crear el registro, el registro queda «fallida» (no «importando» diez minutos);
//   · el suplido (SUPLI) de una emitida viaja a la base, fuera de los grupos;
//   · la pantalla: la fila de la pregunta, su texto en lenguaje de oficina y la barra de todo;
//   · la comprobación enseña lo que cambió en ERP10 después de traerlo (no se pisa).

import { describe, expect, it } from 'vitest'
import { importador, type Abierto, type Base, type ConsultaSdb, type Llamada, type Paso } from '../../../supabase/functions/_shared/erp10ImportarEmpresa'
import { comprobar, librosDeFilas, tercerosDelFichero } from '../../../supabase/functions/_shared/erp10Libros'
import { aplicarPaso, filaEnCola, resumen, textoFila, textoPregunta, type YaEnElDespacho } from '@/modules/conta/administracion/progreso'

const PRE = 'E00009'
const TABLAS: Record<string, Record<string, unknown>[]> = {
  [`${PRE}006`]: [{ NOM: 'TITULAR DE PRUEBA', NIF: '00000000T' }],
  [`${PRE}002`]: [{ COD: 1, NOM: 'ACTIVIDAD DE EJEMPLO', EPI: '849.5', TIP: 1, GRUING: '01', GRUGAS: '01' }],
  [`${PRE}111`]: [{ COD: 1, NOM: 'CLIENTE DE EJEMPLO SA', NIF: 'A00000003' }],
  // Una emitida con suplido, como la del encargo con números inventados: base 100, I.V.A. 21, grupo 01 por 100, grupo 07 por 30
  // (el suplido), SUPLI 30 y total 151.
  [`${PRE}009`]: [{ ANO: 2026, EMP: 1, ACT: 1, NUM: 7, FEC: 20260717, CLI: 1, NUMFAC: '2026/1/7', BAS1: 100, IVA1: 21, CUO1: 21, TOT: 151, ING: '01', IMPI1: 100, ING2: '07', IMPI2: 30, SUPLI: 30 }],
}

function abrir(): Promise<Abierto> {
  const c: ConsultaSdb = {
    tablas: () => Object.keys(TABLAS),
    filas: (t, cols) => (TABLAS[t] ?? []).map((r) => (cols ? Object.fromEntries(cols.filter((k) => k in r).map((k) => [k, r[k]])) : { ...r })),
    columnas: (t) => [...new Set((TABLAS[t] ?? []).flatMap((r) => Object.keys(r)))],
    cuantas: (t) => (TABLAS[t] ?? []).length,
    trozo: (t, desde, filas) => (TABLAS[t] ?? []).slice(desde, desde + filas),
  }
  return Promise.resolve({ cab: { version: '27010', fecha: '20261214', codigo: 9, nombre: 'TITULAR DE PRUEBA', aplicacion: 'estimacion', textoAplicacion: 'SDMEST' }, c, pre: PRE, t: (n, cols) => c.filas(`${PRE}${n}`, cols), cerrar: () => {} })
}

const EMPRESA = '00000000-0000-4000-8000-0000000000e9'
const REGISTRO = '00000000-0000-4000-8000-0000000000f9'
const YA: YaEnElDespacho = { company_id: EMPRESA, nombre: 'TITULAR DE PRUEBA', nif: '00000000T', por: 'nif', importada_el: null }

function baseDeMentira(opc: { falla?: string } = {}) {
  const llamadas: { fn: string; a: Record<string, unknown> }[] = []
  const emitidas: Record<string, unknown>[] = []
  const base: Base = {
    servicio: async (fn, a) => {
      llamadas.push({ fn, a })
      if (fn === 'conta_importar_empresa_erp10_alta') {
        const datos = a.p_datos as Record<string, unknown>
        if (!datos.empresa_existente) return { pregunta: YA }
        return { company_id: EMPRESA, run_id: '00000000-0000-4000-8000-0000000000d9', registro_id: REGISTRO, existente: true }
      }
      if (fn === 'conta_importar_empresa_erp10_terceros') {
        if (opc.falla) throw new Error(opc.falla)
        return { bancos: 0, bancosSinIban: 0, terceros: 1 }
      }
      return null
    },
    usuario: async (fn, a) => {
      llamadas.push({ fn, a })
      if (fn === 'conta_importar_empresa_erp10_actividades') return { nuevas: 0, atadas: 1, ya: 0, avisos: [], actividades: [{ numero: 1, actividad_id: 'a1' }] }
      if (fn === 'conta_modelo_traer_erp10') return { texto: 'Sin modelos 130 en el fichero.' }
      if (fn === 'conta_estimacion_traer_erp10_ingresos') {
        emitidas.push(...(a.p_emitidas as Record<string, unknown>[]))
        return { emitidas: { nuevas: 1, casadas: 0, ya: 0, no_entran: 0 }, otros: { nuevos: 0, casados: 0, ya: 0, no_entran: 0 }, documentos_sin_atar: 0, avisos: [] }
      }
      return null
    },
    registroEs: async (r, e) => r === REGISTRO && e === EMPRESA,
    ponerRegimen: async () => { llamadas.push({ fn: 'ponerRegimen', a: {} }) },
    documentosEnSumied: async () => emitidas.map((x) => ({ tipo: 'emitida' as const, ejercicio: Number(x.ejercicio), actividad: Number(x.actividad), numero: Number(x.numero), fecha: String(x.fecha), total: Number(x.total) })),
    clavesAsientos: async () => new Set(),
    avance: async () => {},
    aMedias: async () => null,
  }
  return { base, llamadas, emitidas }
}

async function encadenar(imp: ReturnType<typeof importador>, primera: Llamada) {
  const pasos: Paso[] = []
  let p: Llamada | null = primera
  for (let i = 0; p && i < 20; i++) {
    let sig: Llamada | null = null
    await imp.importarUno('ESTE00009.zip', new Uint8Array(), p, (x) => { pasos.push(x); if (x.fase === 'siguiente') sig = { fase: x.siguiente, desde: x.desde ?? 0, trozo: x.trozo ?? 0, estado: x.estado } })
    p = sig
  }
  return pasos
}

const ctx = { cuenta: '00000000-0000-4000-8000-0000000000c9', usuarioId: '00000000-0000-4000-8000-0000000000b9', quien: 'Prueba', abrir }

describe('IMP4 · la empresa ya está en el despacho', () => {
  it('sin respuesta: pregunta, y no escribe nada más que la consulta del alta', async () => {
    const { base, llamadas } = baseDeMentira()
    const pasos = await encadenar(importador(base, ctx), { fase: 'alta', desde: 0, trozo: 0, estado: null })
    const q = pasos.find((p) => p.fase === 'pregunta') as Extract<Paso, { fase: 'pregunta' }>
    expect(q.existe).toEqual(YA)
    expect(pasos.some((p) => p.fase === 'siguiente' || p.fase === 'fin')).toBe(false)
    expect(llamadas.map((l) => l.fn)).toEqual(['conta_importar_empresa_erp10_alta'])
  })

  it('con «sí»: los libros a esa empresa, sin régimen, ejercicios, subcuentas ni bancos; la frase lo dice', async () => {
    const { base, llamadas, emitidas } = baseDeMentira()
    const pasos = await encadenar(importador(base, ctx), { fase: 'alta', desde: 0, trozo: 0, estado: null, existente: EMPRESA })
    const fns = llamadas.map((l) => l.fn)
    expect(fns).not.toContain('ponerRegimen')
    expect(fns).not.toContain('conta_diez_ejercicio')
    expect(fns).not.toContain('conta_diez_subcuentas')
    expect((llamadas.find((l) => l.fn === 'conta_importar_empresa_erp10_alta')!.a.p_datos as Record<string, unknown>).empresa_existente).toBe(EMPRESA)
    expect(llamadas.find((l) => l.fn === 'conta_importar_empresa_erp10_terceros')!.a.p_bancos).toEqual([])
    const fin = pasos.find((p) => p.fase === 'fin') as Extract<Paso, { fase: 'fin' }>
    expect(fin.resultado.ok).toBe(true)
    expect(fin.resultado.existente).toBe(true)
    expect(fin.resultado.texto).toMatch(/^Traída a la empresa que ya estaba en el despacho \(sin cambiar su ficha\) · 2026\./)
    // El suplido viaja aparte de los grupos: la base decide que el 07 por 30 es el suplido.
    expect(emitidas[0]).toMatchObject({ factura: '2026/1/7', suplido: 30, total: 151, grupos: [{ grupo: '01', importe: 100 }, { grupo: '07', importe: 30 }] })
  })

  it('si algo falla después de crear el registro, queda «fallida» con su porqué', async () => {
    const { base, llamadas } = baseDeMentira({ falla: 'se cortó la conexión' })
    const pasos = await encadenar(importador(base, ctx), { fase: 'alta', desde: 0, trozo: 0, estado: null, existente: EMPRESA })
    const fin = llamadas.find((l) => l.fn === 'conta_importar_empresa_erp10_fin')!
    expect(fin.a).toMatchObject({ p_registro: REGISTRO, p_ok: false, p_texto: 'se cortó la conexión' })
    expect((pasos.find((p) => p.fase === 'fin') as Extract<Paso, { fase: 'fin' }>).resultado.ok).toBe(false)
  })
})

describe('IMP4 · el suplido en los libros del fichero', () => {
  it('SUPLI va en «suplido»; sin SUPLI, 0', () => {
    const ter = tercerosDelFichero((n) => TABLAS[`${PRE}${n}`] ?? [])
    const con = librosDeFilas('emitida', TABLAS[`${PRE}009`], ter).emitidas[0]
    expect(con.suplido).toBe(30)
    const sin = librosDeFilas('emitida', [{ ...TABLAS[`${PRE}009`][0], SUPLI: null, ING2: '', IMPI2: 0, TOT: 121 }], ter).emitidas[0]
    expect(sin.suplido).toBe(0)
  })
})

describe('IMP4 · la pantalla', () => {
  it('la fila de la pregunta: su texto, sin barra, y la barra de todo lo cuenta', () => {
    const f = aplicarPaso(filaEnCola('ESTE00009.zip'), { fichero: 'ESTE00009.zip', fase: 'pregunta', empresa: 'TITULAR DE PRUEBA', nif: '00000000T', tipo: 'Estimación', existe: YA })
    expect(f.estado).toBe('pregunta')
    expect(f.existe).toEqual(YA)
    expect(textoFila(f)).toBe('«TITULAR DE PRUEBA» ya está en el despacho con el N.I.F. 00000000T. ¿Traer sus libros de ERP10 a la empresa que ya existe?')
    expect(resumen([f], false).frase).toBe('1 fichero · 0 dadas de alta · 0 con error · 1 ya estaba en el despacho: contesta la pregunta')
  })
  it('por código: «ya se importó el …»', () => {
    expect(textoPregunta({ ...YA, por: 'codigo', importada_el: '14/12/2026' })).toBe('«TITULAR DE PRUEBA» ya se importó el 14/12/2026. ¿Traer sus libros de ERP10 a la empresa que ya existe?')
  })
  it('al acabar en una que ya estaba, la fila lo sabe (no se ofrece «Eliminar»)', () => {
    const f = aplicarPaso(filaEnCola('x.zip'), { fichero: 'x.zip', fase: 'fin', resultado: { fichero: 'x.zip', ok: true, texto: 'Traída…', existente: true } })
    expect(f.existente).toBe(true)
    expect(f.existe).toBeUndefined()
    // La barra de todo no la cuenta como «dada de alta».
    expect(resumen([f], false).frase).toBe('1 fichero · 0 dadas de alta · 1 traída a la empresa que ya estaba · 0 con error')
  })
})

describe('IMP4 · lo que cambió en ERP10 después de traerlo se enseña, no se pisa', () => {
  it('mismo documento con otro total: «distintos», y no cuadra', () => {
    const c = comprobar([{ libro: 'emitida', ejercicio: 2026, actividad: 1, numero: 7, fecha: '2026-07-17', total: 160 }],
      [{ tipo: 'emitida', ejercicio: 2026, actividad: 1, numero: 7, fecha: '2026-07-17', total: 151 }], [], [])
    expect(c.cuadra).toBe(false)
    expect(c.lineas[0].distintos).toEqual([{ numero: 'n.º 7 del 2026, actividad 1', fichero: 160, sumied: 151 }])
  })
})

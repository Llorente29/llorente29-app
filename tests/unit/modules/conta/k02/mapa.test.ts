// tests/unit/modules/conta/k02/mapa.test.ts
//
// K02 · El mapa del núcleo (src/modules/conta/nucleo/mapa.ts). Regla 7: TODA
// pantalla de Sumied tiene sitio en el marco nuevo. Las pantallas salen del
// CÓDIGO (regla 31), no de una lista escrita aquí: cada ruta de module.tsx que
// va con marco (`enMarco`). Si alguien añade una pantalla y no la pone en el
// mapa, esta prueba sale en rojo y dice cuál.

import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { CONTA } from '@/config/navegacion'
import { INDICE_AJUSTES } from '@/modules/conta/mapa/vistas'
import { AREAS_LIBROS } from '@/modules/conta/libros/navegacion'
import { cintaVisible, LETRAS, MENU_PERSONA, menuPersonaVisible, MODULOS, modulosVisibles, nombreDePestana, sitioDe, TODOS_LOS_BOTONES } from '@/modules/conta/nucleo/mapa'
import { PRODUCTOS, pestanasVisibles } from '@/modules/conta/esqueleto/productos'
import type { Contexto } from '@/modules/conta/esqueleto/productos'

const R = CONTA.rutas as Record<string, string>
const MODULE = readFileSync('src/modules/conta/module.tsx', 'utf8')

/** Las claves de CONTA.rutas que module.tsx monta con marco (`enMarco(`), sacadas del fichero. */
function rutasConMarco(): string[] {
  const claves = new Set<string>()
  for (const linea of MODULE.split('\n')) {
    if (!linea.includes('enMarco(')) continue
    const m = /path:\s*(?:`\$\{)?CONTA\.rutas\.(\w+)/.exec(linea)
    if (m) claves.add(m[1])
  }
  return [...claves]
}

/** Direcciones de verdad para una ruta con parámetros: una por cada valor que existe. */
function direcciones(clave: string): string[] {
  const r = R[clave]
  if (clave === 'librosArea') return AREAS_LIBROS.map((a) => `libros/${a.id}`)
  if (clave === 'librosAccion') return AREAS_LIBROS.flatMap((a) => a.grupos.flatMap((g) => g.acciones.map((x) => `libros/${a.id}/${x.id}`)))
  if (clave === 'ajustesEntrada') return INDICE_AJUSTES.flatMap((g) => g.entradas.map((e) => e.ruta))
  if (clave === 'bancosPestana') return ['subir', 'hecho', 'reglas', 'cuentas', 'prestamos', 'cierre'].map((p) => `bancos/${p}`)
  if (clave === 'impuestosPestana') return ['trimestre', 'presentados', 'sociedades', 'certificados'].map((p) => `impuestos/${p}`)
  if (clave === 'laboralPagina') return (MODULOS.find((m) => m.id === 'personal')?.pestanas ?? []).flatMap((p) => p.grupos.flatMap((g) => g.botones.map((x) => x.ruta ?? '')))
  if (clave === 'clienteGestoria') return [`${r}/x`]
  return [r.replace(/:[A-Za-z_]+/g, 'x')]
}

const TODO: Contexto = {
  hosteleria: true, gestoria: true, diez: true, asesoria: true, demo: true, solo: false,
  interruptores: new Set(['conta_facturacion', 'conta_laboral', 'conta_impuestos']),
}
const NADA: Contexto = { hosteleria: false, diez: false, interruptores: new Set() }

describe('K02 · el mapa del núcleo', () => {
  const claves = rutasConMarco()

  it('lee las pantallas de module.tsx (si no encuentra casi ninguna, la lectura está mal)', () => {
    expect(claves.length).toBeGreaterThan(50)
    expect(claves).toContain('revisarFactura')
    expect(claves).toContain('laboralPersona')
  })

  it('toda pantalla con marco tiene sitio en el mapa (regla 7)', () => {
    const sinSitio = claves.flatMap((c) => direcciones(c).filter((d) => sitioDe(d) === null).map((d) => `${c} (${d})`))
    expect(sinSitio, `Estas pantallas no tienen sitio en nucleo/mapa.ts: ${sinSitio.join(', ')}`).toEqual([])
  })

  it('Inicio es Inicio, y la puerta no (es Importaciones › Documentos)', () => {
    expect(sitioDe('inicio')).toEqual({ tipo: 'inicio' })
    expect(sitioDe('')).toEqual({ tipo: 'inicio' })
    const puerta = sitioDe(R.puerta)
    expect(puerta?.tipo === 'cinta' && [puerta.modulo.id, puerta.pestana.id, puerta.boton.id]).toEqual(['contabilidad', 'importaciones', 'documentos'])
  })

  it('una factura recibida es de Contabilidad › Asientos › Recibidas (donde la pone la maqueta)', () => {
    const s = sitioDe('documentos/recibidas/abc')
    expect(s?.tipo === 'cinta' && [s.modulo.id, s.pestana.id, s.boton.id]).toEqual(['contabilidad', 'asientos', 'recibidas'])
    // E1 · Como la ventana de ERP10.
    expect(nombreDePestana(s)).toBe('Introducción de facturas recibidas')
  })

  it('un atajo solo se marca si la persona está en su módulo', () => {
    // E1 · Las recibidas ya no están en F: el ejemplo, «Ventas del día» (atajo en F, botón en C).
    const desde = sitioDe(R.cierres, '', 'facturacion')
    expect(desde?.tipo === 'cinta' && desde.modulo.id).toBe('facturacion')
    const sin = sitioDe(R.cierres, '', 'personal')
    expect(sin?.tipo === 'cinta' && sin.modulo.id).toBe('contabilidad')
  })

  it('las vistas de Contactos van por su ?ver=', () => {
    const p = sitioDe(R.terceros, '?ver=proveedores')
    expect(p?.tipo === 'cinta' && p.boton.id).toBe('proveedores')
    const t = sitioDe(R.terceros)
    expect(t?.tipo === 'cinta' && t.boton.id).toBe('terceros')
  })

  it('Ajustes y Novedades van al menú de la persona; «Tu empresa» y «Ejercicio», a Definiciones › Empresa', () => {
    expect(sitioDe('ajustes/impuestos')?.tipo).toBe('persona')
    expect(sitioDe(R.novedades)?.tipo).toBe('persona')
    for (const d of ['ajustes', 'ajustes/empresa', 'ajustes/ejercicio']) {
      const s = sitioDe(d)
      expect(s?.tipo === 'cinta' && [s.pestana.id, s.boton.id.length > 0], d).toEqual(['definiciones', true])
    }
    // K03 · arreglo 2: Tu empresa y Ejercicio, ADEMÁS en el menú de la persona.
    expect(MENU_PERSONA.some((e) => e.id === 'ajustes.empresa')).toBe(true)
    expect(MENU_PERSONA.some((e) => e.id === 'ajustes.ejercicio')).toBe(true)
  })

  it('las palabras de la maqueta: la cinta de Contabilidad, en su orden', () => {
    const c = MODULOS.find((m) => m.id === 'contabilidad')
    // K13r · Las pestañas de ERP10, en su orden (maqueta 17d, Julio, 05/12): Tesorería deja de ser pestaña, es un botón de Asientos.
    // AUT1 · Con plan general (sociedades), las de siempre; con estimación (autónomos), las de ERP10 para estimación.
    expect(c?.pestanas.filter((p) => p.solo !== 'estimacion').map((p) => p.etiqueta)).toEqual(['Definiciones', 'Asientos', 'Importaciones', 'Listados', 'Utilidades', 'Financiera', 'R.Mercantil', 'Impuesto Sociedades', 'Favoritos'])
    expect(c?.pestanas.filter((p) => p.solo !== 'plan_general').map((p) => p.etiqueta)).toEqual(['Ficheros', 'Ingresos / Gastos', 'Importaciones', 'Listados', 'Favoritos'])
    const asientos = c?.pestanas.find((p) => p.id === 'asientos')
    expect(asientos?.grupos.map((g) => g.titulo)).toEqual(['Apuntes de diario', 'Cierre y apertura', 'Utilidades'])
    expect(asientos?.grupos[0].botones.filter((x) => !x.chico).map((x) => x.etiqueta)).toEqual(['Asientos', 'Expedidas', 'Recibidas', 'Tesorería'])
    expect(MODULOS.map((m) => m.etiqueta)).toEqual(['Contabilidad', 'Facturación', 'Impuestos', 'Personal', 'Administración', 'Despacho', 'Nexo', 'Renta'])
    // Y la barra de la izquierda de ERP10: su letra y su nombre; S, sin módulo en Sumied (sale apagada). A, Administración: A01
    // (Importación empresa, de un despacho) y usuarios y entrada (05/12, Usuarios, para toda cuenta).
    // CRM07 · Y, detrás, el CRM (no es de ERP10): solo a quien lo tiene encendido, nunca apagado.
    expect(LETRAS.map((x) => `${x.letra} ${x.nombre}`)).toEqual(['A Administración', 'D Despacho', 'L Laboral', 'C Contabilidad', 'F Facturación', 'O Obligaciones', 'S Servicios', 'R Nexo', 'R Renta'])
    expect(LETRAS.filter((x) => x.soloSiSale).map((x) => x.modulo)).toEqual(['crm', 'renta'])
    expect(LETRAS.filter((x) => !x.modulo).map((x) => x.letra)).toEqual(['S'])
  })

  it('lo que ERP10 tiene y Sumied aún no sale apagado en su sitio (Julio, 05/12; antes, decisión 7: no salía)', () => {
    const apagados = TODOS_LOS_BOTONES.filter((x) => x.apagado)
    for (const si of ['Amortización', 'Borrado', 'Reparto resultado']) expect(apagados.map((x) => x.etiqueta)).toContain(si)
    expect(apagados.every((x) => x.ruta === null && x.prefijos.length === 0)).toBe(true)
    expect(TODOS_LOS_BOTONES.map((x) => x.etiqueta)).toContain('Apertura')
    // Y todo botón que no está apagado lleva a algún sitio: una dirección o una acción.
    expect(TODOS_LOS_BOTONES.filter((x) => !x.apagado && !x.ruta && !x.accion).map((x) => x.id)).toEqual([])
  })

  it('cada botón con dirección lleva a una dirección que es suya o de su sitio (no a otra pantalla)', () => {
    const mal = TODOS_LOS_BOTONES.filter((x) => x.ruta && x.prefijos.length > 0).filter((x) => {
      const s = sitioDe(x.ruta!.split('?')[0], x.ruta!.includes('?') ? `?${x.ruta!.split('?')[1]}` : '')
      return !(s?.tipo === 'cinta' && s.boton.id === x.id)
    }).map((x) => x.id)
    expect(mal).toEqual([])
  })

  it('lo que pide algo de la empresa sale solo si lo tiene', () => {
    expect(modulosVisibles(TODO).map((m) => m.id)).toEqual(['contabilidad', 'facturacion', 'impuestos', 'personal', 'administracion', 'despacho'])
    expect(modulosVisibles(NADA).map((m) => m.id)).toEqual(['contabilidad', 'facturacion', 'administracion'])
    // Administración: «Configuración», «Usuarios» y los tres de permisos (#995) para toda cuenta; «Importación empresa» y «Eliminar empresa»,
    // solo de un despacho (asesoría o gestoría).
    const vivos = (ctx: typeof TODO) => cintaVisible(MODULOS.find((m) => m.id === 'administracion')!, ctx).flatMap((p) => p.grupos.flatMap((g) => g.botones)).filter((x) => !x.apagado).map((x) => x.id)
    expect(vivos(TODO)).toEqual(['configuracion', 'usuarios', 'informeAccesos', 'permisosUsuario', 'permisosModulo', 'importacionEmpresa', 'eliminarEmpresa'])
    expect(vivos(NADA)).toEqual(['configuracion', 'usuarios', 'informeAccesos', 'permisosUsuario', 'permisosModulo'])
    const conta = MODULOS[0]
    const sin = cintaVisible(conta, NADA, { produccion: true })
    expect(sin.map((p) => p.id)).toEqual(['definiciones', 'asientos', 'importaciones', 'listados', 'utilidades', 'financiera', 'mercantil', 'favoritos'])
    const botones = sin.flatMap((p) => p.grupos.flatMap((g) => g.botones.map((x) => x.id)))
    expect(botones).not.toContain('ventasDia')
    expect(botones).not.toContain('diez')
    // E1 · «Muestra del diseño» sale de Utilidades (la auditoría: no es de producción), tampoco en pruebas.
    expect(cintaVisible(conta, TODO).flatMap((p) => p.grupos.flatMap((g) => g.botones.map((x) => x.id)))).not.toContain('diseno')
  })
})

describe('K02 · Ventas del día sigue a la barra de hoy (R05, decisión 9)', () => {
  it('sale con hostelería o con «ventas por día» encendido', () => {
    const conta = MODULOS[0]
    const botones = (ctx: Contexto) => cintaVisible(conta, ctx).flatMap((p) => p.grupos.flatMap((g) => g.botones.map((x) => x.id)))
    const base: Contexto = { hosteleria: false, diez: false, interruptores: new Set() }
    expect(botones(base)).not.toContain('ventasDia')
    expect(botones({ ...base, ventasPorDia: true })).toContain('ventasDia')
    expect(botones({ ...base, hosteleria: true })).toContain('ventasDia')
  })
})

describe('K03 · el menú de la persona trae todo Ajustes de hoy (respuesta K02 · 2, arreglo 2)', () => {
  const ajustes = PRODUCTOS.find((p) => p.id === 'ajustes')!
  const casos: [string, Contexto][] = [
    ['con Folvy', { hosteleria: false, diez: false, interruptores: new Set(), solo: false }],
    ['vendido solo (Sumied)', { hosteleria: false, diez: false, interruptores: new Set(), solo: true }],
    ['cuenta de demostración', { hosteleria: false, diez: false, interruptores: new Set(), solo: true, demo: true }],
    // R06: «Ventas por día» sale solo con su interruptor; en el menú también.
    ['con «ventas por día» encendido', { hosteleria: false, diez: false, interruptores: new Set(), solo: true, ventasPorDia: true }],
  ]
  for (const [nombre, ctx] of casos) {
    it(`${nombre}: las mismas entradas, en el mismo orden, que el apartado Ajustes de hoy`, () => {
      const hoy = pestanasVisibles(ajustes, ctx).map((t) => t.ruta)
      const menu = menuPersonaVisible(ctx).filter((e) => e.id !== 'novedades').map((e) => e.ruta)
      expect(menu).toEqual(hoy)
    })
  }
  it('Tu empresa y Ejercicio están en el menú y también en Definiciones (decisión 5; K13r, como ERP10: Empresas y Periodos contables)', () => {
    const def = MODULOS[0].pestanas.find((p) => p.id === 'definiciones')!.grupos
    expect(def.find((g) => g.titulo === 'Empresas')!.botones.map((b) => b.id)).toEqual(['empresa', 'parametros'])
    expect(def.find((g) => g.titulo === 'Tablas y ficheros')!.botones.map((b) => b.id)).toContain('ejercicio')
    const menu = menuPersonaVisible({ hosteleria: false, diez: false, interruptores: new Set(), solo: true }).map((e) => e.etiqueta)
    expect(menu).toContain('Tu empresa')
    expect(menu).toContain('Ejercicio')
  })
  it('Certificados y accesos: con Folvy sale; vendido solo, no (es un hueco, como hoy en la barra)', () => {
    const con = menuPersonaVisible({ hosteleria: false, diez: false, interruptores: new Set(), solo: false }).map((e) => e.etiqueta)
    const sin = menuPersonaVisible({ hosteleria: false, diez: false, interruptores: new Set(), solo: true }).map((e) => e.etiqueta)
    expect(con).toContain('Certificados y accesos')
    expect(sin).not.toContain('Certificados y accesos')
  })
})

describe('N09a · ERP10 en Importaciones (regla 7: existían y no tenían botón)', () => {
  const conta = MODULOS[0]
  const deImportaciones = (ctx: Contexto) => cintaVisible(conta, ctx).find((p) => p.id === 'importaciones')?.grupos.find((g) => g.titulo === 'ERP10')?.botones.map((x) => x.etiqueta)
  const base: Contexto = { hosteleria: false, diez: false, interruptores: new Set() }

  it('«Traer de ERP10» sale siempre; «Salida a ERP10», solo con la salida encendida en la empresa', () => {
    expect(deImportaciones(base)).toEqual(['Traer de ERP10'])
    expect(deImportaciones({ ...base, erp10: true })).toEqual(['Traer de ERP10', 'Salida a ERP10', 'Cuadre con ERP10'])
  })

  it('sus direcciones son de estos botones, con su pestaña (no del Diario ni del Cierre)', () => {
    for (const [dir, id, pestana] of [[R.traerErp10, 'traerErp10', 'Traer de ERP10'], ['libros/cierre/salida-erp10', 'salidaErp10', 'Salida a ERP10'], ['libros/cierre/cuadre-erp10', 'cuadreErp10', 'Cuadre con ERP10']]) {
      const s = sitioDe(dir)
      expect(s?.tipo === 'cinta' && [s.modulo.id, s.pestana.id, s.boton.id]).toEqual(['contabilidad', 'importaciones', id])
      expect(nombreDePestana(s)).toBe(pestana)
    }
  })

  it('E1 · F sin recibidas ni emitidas; Utilidades con los grupos de ERP10', () => {
    const f = MODULOS.find((m) => m.id === 'facturacion')!
    const ids = f.pestanas.flatMap((p) => p.grupos.flatMap((g) => g.botones.map((x) => x.id)))
    expect(ids).not.toContain('recibidas')
    expect(ids).not.toContain('emitidas')
    const util = MODULOS.find((m) => m.id === 'contabilidad')!.pestanas.find((p) => p.id === 'utilidades')!
    expect(util.grupos.slice(0, 4).map((g) => g.titulo)).toEqual(['Gráficas', 'Conciliación', 'Procesos entre contabilidades', 'Generales'])
  })
})

describe('AUT1 · la cinta de Contabilidad según el régimen', () => {
  const C = MODULOS.find((m) => m.id === 'contabilidad')!
  const conInterruptores: Contexto = { ...TODO }
  it('con plan general (o sin saberlo), la de siempre: sin Ficheros ni Ingresos / Gastos', () => {
    expect(cintaVisible(C, conInterruptores).map((p) => p.id)).toEqual(['definiciones', 'asientos', 'importaciones', 'listados', 'utilidades', 'financiera', 'mercantil', 'sociedades', 'favoritos'])
    expect(cintaVisible(C, { ...conInterruptores, estimacion: false }).map((p) => p.id)).not.toContain('ficheros')
  })
  it('con estimación, la de ERP10 para autónomos: sin plan de cuentas ni asientos', () => {
    const cinta = cintaVisible(C, { ...conInterruptores, estimacion: true })
    expect(cinta.map((p) => p.etiqueta)).toEqual(['Ficheros', 'Ingresos / Gastos', 'Importaciones', 'Listados', 'Favoritos'])
    const botones = cinta.flatMap((p) => p.grupos.flatMap((g) => g.botones)).filter((x) => !x.apagado).map((x) => x.etiqueta)
    for (const si of ['Empresa', 'Facturas expedidas', 'Facturas recibidas', 'Otros ingresos', 'Otros gastos', 'Ingresos', 'Gastos']) expect(botones).toContain(si)
    for (const no of ['Asientos', 'Subcuentas', 'Mayor', 'Sumas y saldos']) expect(botones).not.toContain(no)
  })
  it('las pantallas de estimación son de sus botones', () => {
    expect(nombreDePestana(sitioDe(R.estLibroIngresos))).toBe('Libro de ingresos')
    expect(nombreDePestana(sitioDe(R.estExpedidas))).toBe('Introducción de facturas expedidas')
    const s = sitioDe(R.estOtrosGastos)
    expect(s?.tipo === 'cinta' && s.pestana.id).toBe('ingresos-gastos')
    // Tu empresa sigue siendo de Definiciones (el botón «Empresa» de Ficheros no le quita el sitio).
    const e = sitioDe('ajustes/empresa')
    expect(e?.tipo === 'cinta' && e.boton.id).toBe('empresa')
  })
})


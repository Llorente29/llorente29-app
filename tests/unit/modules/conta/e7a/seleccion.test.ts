// tests/unit/modules/conta/e7a/seleccion.test.ts
//
// E7a · «Selección de empresa» (maqueta E7): lo que se ve, sin React ni base (seleccion/modelo.ts). Empresas inventadas,
// con NIF de ceros: buscar por código, nombre o NIF (sin acentos), los filtros, las fijadas, las últimas y todas, el
// contador, las flechas, lo resaltado, Ctrl E, y la lista tal como llega de la base.

import { describe, expect, it } from 'vitest'
import {
  FILTROS_DE_FABRICA, contador, cuando, deLaBase, encaja, enFila, enOrden, fecha, grupos, iniciales, marcadaAlEmpezar, mover,
  porQueNoSeAbre, resaltar, rotulo, siglas, type EmpresaLista,
} from '@/modules/conta/seleccion/modelo'
import { esCtrlE } from '@/modules/conta/seleccion/contexto'

const e = (o: Partial<EmpresaLista> & { nombre: string }): EmpresaLista => ({
  registro: null, codigo: null, origen: 'sumied', empresa: `emp-${o.nombre}`, cuenta: 'cta-1', cuentaNombre: 'Despacho de Prueba',
  comercial: null, nif: null, poblacion: 'MADRID', provincia: 'MADRID', activa: true, puedeAbrir: true, contabilidadDesde: null,
  ejercicioAbierto: null, responsable: null, responsableNombre: null, fijada: false, abiertaEn: null, ultimaEn: null, ultimaQuien: null, erp10: null, faltaEnErp10: null, ...o,
})

const LISTA: EmpresaLista[] = [
  e({ codigo: '1504', nombre: 'PANADERÍA DE PRUEBA SL', nif: 'B00000000', fijada: true }),
  e({ codigo: '1512', nombre: 'ASADOR DE PRUEBA SL', nif: 'B00000001', fijada: true, abiertaEn: '2026-12-08T08:00:00Z' }),
  e({ codigo: '1522', nombre: 'EVENTOS DE PRUEBA SL', nif: 'B00000002', abiertaEn: '2026-12-08T09:12:00Z', responsable: 'u1', responsableNombre: 'Marta de Prueba' }),
  e({ codigo: '1530', nombre: 'ACADEMIA DE PRUEBA SL', nif: 'B00000003', abiertaEn: '2026-12-07T10:00:00Z' }),
  e({ codigo: '1501', nombre: 'GARCÍA DE PRUEBA, LUCÍA', nif: '00000000T' }),
  e({ codigo: '1510', nombre: 'DISTRIBUCIONES LÓPEZ GARRIDO DE PRUEBA SL', nif: 'B00000004' }),
  e({ codigo: '1599', nombre: 'BAJA DE PRUEBA SL', nif: 'B00000005', activa: false }),
  e({ codigo: '99', nombre: 'EMPRESA DE PRUEBAS' }),
  e({ nombre: 'SIN CÓDIGO DE PRUEBA SL', cuenta: 'cta-2', cuentaNombre: 'Cuenta propia de Prueba' }),
]

describe('E7a · buscar', () => {
  it('por código, nombre (sin acentos ni mayúsculas) o NIF (sin espacios ni guiones)', () => {
    expect(encaja(LISTA[0], '1504')).toBe(true)
    expect(encaja(LISTA[0], 'panaderia')).toBe(true)
    expect(encaja(LISTA[0], 'b-0000 0000')).toBe(true)
    expect(encaja(LISTA[0], 'asador')).toBe(false)
    expect(encaja(LISTA[0], '   ')).toBe(true)
  })
  it('buscando, sin grupos y solo las que encajan (estado 1b: «gar»)', () => {
    const gs = grupos(LISTA, 'gar', FILTROS_DE_FABRICA, true)
    expect(gs).toHaveLength(1)
    expect(gs[0].id).toBe('encontradas')
    expect(gs[0].filas.map((x) => x.codigo)).toEqual(['1501', '1510'])
    expect(contador(LISTA, gs, 'gar', FILTROS_DE_FABRICA)).toEqual({ n: 2, texto: 'de 8 empresas' })
  })
  it('lo buscado se resalta, también con acentos en el texto', () => {
    expect(resaltar('GARCÍA DE PRUEBA', 'garcia')).toEqual(['', 'GARCÍA', ' DE PRUEBA'])
    expect(resaltar('DISTRIBUCIONES LÓPEZ GARRIDO', 'gar')).toEqual(['DISTRIBUCIONES LÓPEZ ', 'GAR', 'RIDO'])
    expect(resaltar('ASADOR', 'gar')).toBeNull()
    expect(resaltar('ASADOR', '')).toBeNull()
  })
})

describe('E7a · los grupos (estado 1)', () => {
  const gs = grupos(LISTA, '', FILTROS_DE_FABRICA, true)
  it('Fijadas, Últimas que has abierto (sin las fijadas, la más reciente primero) y Todas del despacho', () => {
    expect(gs.map((g) => g.id)).toEqual(['fijadas', 'ultimas', 'todas'])
    expect(gs[0].filas.map((x) => x.codigo)).toEqual(['1504', '1512'])
    expect(gs[1].filas.map((x) => x.codigo)).toEqual(['1522', '1530'])
    expect(gs[2].titulo).toBe('Todas las empresas del despacho')
    expect(gs[2].nota).toBe('· 8 activas')
  })
  it('Todas, por código (como números) y las sin código al final; sin las no activas', () => {
    expect(gs[2].filas.map((x) => x.codigo ?? '—')).toEqual(['99', '1501', '1504', '1510', '1512', '1522', '1530', '—'])
    expect([...LISTA].sort(enOrden)[0].codigo).toBe('99')
  })
  it('al abrir, marcada la primera de las últimas; sin últimas, la primera', () => {
    expect(marcadaAlEmpezar(gs)).toBe(2)
    expect(enFila(gs)[2].fila.codigo).toBe('1522')
    expect(marcadaAlEmpezar(grupos(LISTA.map((x) => ({ ...x, abiertaEn: null })), '', FILTROS_DE_FABRICA, true))).toBe(0)
    expect(marcadaAlEmpezar([])).toBe(-1)
  })
  it('el contador: «8 empresas activas»; con las no activas, «9 empresas»', () => {
    expect(contador(LISTA, gs, '', FILTROS_DE_FABRICA)).toEqual({ n: 8, texto: 'empresas activas' })
    const todas = { ...FILTROS_DE_FABRICA, noActivas: true }
    expect(contador(LISTA, grupos(LISTA, '', todas, true), '', todas)).toEqual({ n: 9, texto: 'empresas' })
    expect(grupos(LISTA, '', todas, true).at(-1)!.nota).toBe('· 9 en total, 8 activas')
  })
  it('sin despacho: «Todas tus empresas»', () => {
    expect(grupos(LISTA, '', FILTROS_DE_FABRICA, false).at(-1)!.titulo).toBe('Todas tus empresas')
  })
  it('el filtro de responsable: una persona, o las que no tienen', () => {
    expect(grupos(LISTA, '', { ...FILTROS_DE_FABRICA, responsable: 'u1' }, true).at(-1)!.filas.map((x) => x.codigo)).toEqual(['1522'])
    expect(grupos(LISTA, '', { ...FILTROS_DE_FABRICA, responsable: 'sin' }, true).at(-1)!.filas).toHaveLength(7)
  })
})

describe('E7a · el teclado', () => {
  it('flechas y páginas, sin salirse', () => {
    expect(mover(0, 5, 'ArrowDown')).toBe(1)
    expect(mover(4, 5, 'ArrowDown')).toBe(4)
    expect(mover(0, 5, 'ArrowUp')).toBe(0)
    expect(mover(1, 30, 'PageDown')).toBe(11)
    expect(mover(3, 30, 'PageUp')).toBe(0)
    expect(mover(-1, 5, 'ArrowDown')).toBe(1)
    expect(mover(2, 0, 'ArrowDown')).toBe(-1)
  })
  it('Ctrl E (y ⌘E), sin Alt ni Mayúsculas', () => {
    const t = (o: Partial<{ ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey: boolean; key: string }>) =>
      esCtrlE({ ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, key: 'e', ...o })
    expect(t({ ctrlKey: true })).toBe(true)
    expect(t({ metaKey: true, key: 'E' })).toBe(true)
    expect(t({})).toBe(false)
    expect(t({ ctrlKey: true, altKey: true })).toBe(false)
    expect(t({ ctrlKey: true, shiftKey: true })).toBe(false)
    expect(t({ ctrlKey: true, key: 'k' })).toBe(false)
  })
})

describe('E7a · lo que dice cada fila', () => {
  it('el rótulo con código, y sin él solo el nombre', () => {
    expect(rotulo(LISTA[2])).toBe('[1522] EVENTOS DE PRUEBA SL')
    expect(rotulo(LISTA[8])).toBe('SIN CÓDIGO DE PRUEBA SL')
  })
  it('por qué no se abre: aún no está en Sumied, o no eres de su cuenta', () => {
    expect(porQueNoSeAbre(LISTA[0])).toBeNull()
    expect(porQueNoSeAbre({ ...LISTA[0], empresa: null })).toMatch(/aún no lleva su contabilidad en Sumied/)
    expect(porQueNoSeAbre({ ...LISTA[8], puedeAbrir: false })).toBe('No tienes entrada en la cuenta de Cuenta propia de Prueba. Pide que te den acceso.')
  })
  it('iniciales, fecha, cuándo y las siglas del despacho', () => {
    expect(iniciales('Marta de Prueba')).toBe('MD')
    expect(iniciales(null)).toBe('')
    expect(fecha('2026-01-01')).toBe('01/01/2026')
    expect(fecha(null)).toBe('')
    const ahora = new Date('2026-12-08T12:00:00Z')
    expect(cuando('2026-12-08T08:12:00Z', ahora)).toBe('hoy, 09:12')
    expect(cuando('2026-12-07T17:40:00Z', ahora)).toBe('ayer, 18:40')
    expect(cuando('2026-12-03T09:05:00Z', ahora)).toBe('03/12/2026, 10:05')
    expect(siglas('Asesoría QBO')).toBe('QBO')
    expect(siglas('Gestoría Demo')).toBe('Demo')
  })
})

describe('E7a · la lista, tal como llega de la base', () => {
  it('con despacho: sus datos y cada empresa en camelCase; lo que falta, nulo', () => {
    const l = deLaBase({
      despacho: { id: 'd1', nombre: 'Despacho de Prueba', logo: null, empresas_de: 'erp10', administrador: true },
      empresas: [{ registro: 'r1', codigo: '1000', origen: 'erp10', empresa: 'c1', cuenta: 'd1', cuenta_nombre: 'Despacho de Prueba', nombre: 'EMPRESA DE PRUEBA SL',
        nif: 'B00000000', activa: true, puede_abrir: true, ejercicio_abierto: 2026, fijada: true, abierta_en: '2026-12-08T09:00:00Z' }],
    })
    expect(l.despacho).toEqual({ id: 'd1', nombre: 'Despacho de Prueba', logo: null, empresasDe: 'erp10', administrador: true, erp10Conexion: false, erp10Lectura: null })
    expect(l.empresas[0]).toMatchObject({ registro: 'r1', codigo: '1000', origen: 'erp10', empresa: 'c1', puedeAbrir: true, ejercicioAbierto: '2026', fijada: true, poblacion: null })
  })
  it('sin despacho y con basura: lista vacía, nunca un error', () => {
    expect(deLaBase(null)).toEqual({ despacho: null, empresas: [], despachos: [], cuentasEnDespacho: [] })
    expect(deLaBase({ despacho: null, empresas: [{}] }).empresas[0]).toMatchObject({ nombre: 'Sin nombre', activa: true, puedeAbrir: false, origen: 'sumied' })
  })
})

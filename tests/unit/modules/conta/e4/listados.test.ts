// tests/unit/modules/conta/e4/listados.test.ts
//
// E4 · La cinta de Listados (auditoría ERP10 vs Sumied del 05/12): los grupos y el orden de ERP10, cada botón abre lo que
// dice, lo que falta apagado en su sitio, y las listas de facturas en Listados (una entrada cada una).

import { describe, expect, it } from 'vitest'
import { MODULOS, TODOS_LOS_BOTONES, sitioDe, nombreDePestana } from '@/modules/conta/nucleo/mapa'
import { queDeLaAccion } from '@/modules/conta/nucleo/listado/rutas'

const listados = MODULOS.find((m) => m.id === 'contabilidad')!.pestanas.find((p) => p.id === 'listados')!
const grupo = (t: string) => listados.grupos.find((g) => g.titulo === t)!
const boton = (sitio: ReturnType<typeof sitioDe>) => (sitio?.tipo === 'cinta' ? sitio.boton.id : null)

describe('E4 · Listados con los grupos y el orden de ERP10', () => {
  it('Diario · Generales · Estados contables PYMES · Libros registro', () => {
    expect(listados.grupos.map((g) => g.titulo)).toEqual(['Diario', 'Generales', 'Estados contables PYMES', 'Libros registro'])
  })
  it('cada grupo con los botones de ERP10, en su orden', () => {
    expect(grupo('Diario').botones.map((x) => x.etiqueta)).toEqual(['Detallado', 'Resumido'])
    expect(grupo('Generales').botones.map((x) => x.etiqueta)).toEqual(['IVA', 'Mayor', 'Sumas y saldos', 'Acumulados', 'Facturas emitidas', 'Facturas recibidas', 'Retenciones', 'Balance', 'P. y G.'])
    expect(grupo('Libros registro').botones.map((x) => x.etiqueta)).toEqual(['Libro de emitidas', 'Libro de recibidas', 'Suplidos', 'Formato AEAT'])
  })
  it('lo que Sumied aún no tiene, apagado y sin llevar a ninguna parte', () => {
    const apagados = listados.grupos.flatMap((g) => g.botones).filter((x) => x.apagado)
    expect(apagados.map((x) => x.etiqueta)).toEqual(['Detallado', 'IVA', 'Estados PYMES'])
    expect(apagados.every((x) => x.ruta === null && x.prefijos.length === 0)).toBe(true)
  })
})

describe('E4 · cada botón abre lo que dice', () => {
  const encendidos = listados.grupos.flatMap((g) => g.botones).filter((x) => !x.apagado)
  it('la dirección de cada botón es suya (su ventana lleva su nombre)', () => {
    for (const x of encendidos) {
      const [camino, consulta] = x.ruta!.split('?')
      const s = sitioDe(camino, consulta ? `?${consulta}` : '')
      expect(boton(s), x.etiqueta).toBe(x.id)
    }
  })
  it('el Mayor abre el mayor (no sumas y saldos), y cada listado del núcleo el suyo', () => {
    const mayor = encendidos.find((x) => x.etiqueta === 'Mayor')!
    expect(queDeLaAccion(mayor.ruta!.split('/').pop())).toBe('mayor')
    expect(queDeLaAccion(encendidos.find((x) => x.etiqueta === 'Sumas y saldos')!.ruta!.split('/').pop())).toBe('sumas')
    expect(queDeLaAccion(encendidos.find((x) => x.etiqueta === 'Libro de emitidas')!.ruta!.split('/').pop())).toBe('emitidas')
    expect(queDeLaAccion(encendidos.find((x) => x.etiqueta === 'Libro de recibidas')!.ruta!.split('/').pop())).toBe('recibidas')
    expect(nombreDePestana(sitioDe('libros/mayor/libro-mayor'))).toBe('Mayor')
  })
  it('Suplidos tiene su botón (antes entraba por el libro de emitidas)', () => {
    expect(boton(sitioDe('libros/registro/suplidos'))).toBe('suplidos')
    expect(boton(sitioDe('libros/registro/intracomunitarias'))).toBe('iva')
  })
})

describe('E4 · las listas de facturas, en Listados y una sola vez', () => {
  it('la lista de emitidas es de «Facturas emitidas»; la ficha de cada una sigue en Asientos › Expedidas', () => {
    expect(boton(sitioDe('ventas/facturas'))).toBe('facturasEmitidas')
    expect(boton(sitioDe('ventas/facturas/1234'))).toBe('emitidas')
    expect(boton(sitioDe('ventas/facturas/a-mano'))).toBe('emitidas')
  })
  it('la lista de recibidas es «Facturas recibidas», ya no en Importaciones', () => {
    expect(boton(sitioDe('documentos'))).toBe('porRevisar')
    expect(nombreDePestana(sitioDe('documentos'))).toBe('Facturas recibidas')
    const importaciones = MODULOS.find((m) => m.id === 'contabilidad')!.pestanas.find((p) => p.id === 'importaciones')!
    expect(importaciones.grupos.flatMap((g) => g.botones).some((x) => x.id === 'porRevisar')).toBe(false)
    expect(TODOS_LOS_BOTONES.filter((x) => x.id === 'porRevisar' || x.id === 'facturasEmitidas')).toHaveLength(2)
  })
})

// tests/unit/modules/conta/e4/listados.test.ts
//
// E4 · La cinta de Listados (auditoría ERP10 vs Sumied del 05/12): los grupos y el orden de ERP10, cada botón abre lo que
// dice, lo que falta apagado en su sitio, y las listas de facturas en Listados (una entrada cada una).

import { describe, expect, it } from 'vitest'
import { MODULOS, TODOS_LOS_BOTONES, sitioDe, nombreDePestana } from '@/modules/conta/nucleo/mapa'
import { queDeLaAccion, queDelListado } from '@/modules/conta/nucleo/listado/rutas'

const listados = MODULOS.find((m) => m.id === 'contabilidad')!.pestanas.find((p) => p.id === 'listados')!
const grupo = (t: string) => listados.grupos.find((g) => g.titulo === t)!
const boton = (sitio: ReturnType<typeof sitioDe>) => (sitio?.tipo === 'cinta' ? sitio.boton.id : null)

describe('E4 · Listados con los grupos y el orden de ERP10', () => {
  it('Diario · Generales · Estados contables abreviados · Otros planes · Libros registro (captura de ERP10 del 06/12)', () => {
    expect(listados.grupos.map((g) => g.titulo)).toEqual(['Diario', 'Generales', 'Estados contables abreviados', 'Otros planes', 'Libros registro', 'Analítica'])
  })
  it('cada grupo con los botones de ERP10, con sus nombres y en su orden; lo de Sumied, detrás', () => {
    expect(grupo('Diario').botones.map((x) => x.etiqueta)).toEqual(['Detallado', 'Resumido'])
    expect(grupo('Generales').botones.map((x) => x.etiqueta)).toEqual(['I.V.A.', 'Mayor', 'Sumas y saldos', 'Acumulados', 'Facturación', 'Retenciones', 'Balance', 'P. y G.', 'Informes del grupo'])
    expect(grupo('Generales').botones.every((x) => x.chico)).toBe(true)
    expect(grupo('Estados contables abreviados').botones.map((x) => x.etiqueta)).toEqual(['Balance oficial', 'Balance detallado', 'P. y G. oficial', 'P. y G. detallado', 'IGRPN', 'ECPN'])
    expect(grupo('Otros planes').botones.map((x) => x.etiqueta)).toEqual(['Configuración', 'Impresión', 'Detallado'])
    expect(grupo('Libros registro').botones.map((x) => x.etiqueta)).toEqual(['E-Facturas expedidas', 'R-Facturas recibidas', 'Suplidos', 'Facturas recibidas', 'Formato AEAT'])
  })
  it('lo que Sumied aún no tiene, apagado y sin llevar a ninguna parte', () => {
    const apagados = listados.grupos.flatMap((g) => g.botones).filter((x) => x.apagado)
    expect(apagados.map((x) => x.etiqueta)).toEqual(['IGRPN', 'Configuración', 'Impresión', 'Detallado'])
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
    expect(queDeLaAccion(encendidos.find((x) => x.etiqueta === 'E-Facturas expedidas')!.ruta!.split('/').pop())).toBe('emitidas')
    expect(queDeLaAccion(encendidos.find((x) => x.etiqueta === 'R-Facturas recibidas')!.ruta!.split('/').pop())).toBe('recibidas')
    expect(queDeLaAccion(encendidos.find((x) => x.etiqueta === 'Detallado')!.ruta!.split('/').pop())).toBe('detallado')
    expect(queDeLaAccion(encendidos.find((x) => x.etiqueta === 'I.V.A.')!.ruta!.split('/').pop())).toBe('iva')
    expect(nombreDePestana(sitioDe('libros/mayor/libro-mayor'))).toBe('Mayor')
  })
  it('Balance y P. y G. de Generales son los listados con comparativas; los de Estados contables, los oficiales', () => {
    expect(boton(sitioDe('libros/balances/balance', '?ver=listado'))).toBe('balanceListado')
    expect(boton(sitioDe('libros/balances/pyg', '?ver=listado'))).toBe('pygListado')
    expect(boton(sitioDe('libros/balances/balance'))).toBe('balance')
    expect(boton(sitioDe('libros/balances/balance', '?ver=detallado'))).toBe('balanceDetallado')
    expect(boton(sitioDe('libros/balances/pyg'))).toBe('pyg')
    expect(boton(sitioDe('libros/balances/pyg', '?ver=detallado'))).toBe('pygDetallado')
    expect(queDelListado('balance', 'listado')).toBe('balance')
    expect(queDelListado('pyg', 'listado')).toBe('pyg')
    expect(queDelListado('balance', null)).toBe(null)
    expect(queDelListado('balance', 'detallado')).toBe(null)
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

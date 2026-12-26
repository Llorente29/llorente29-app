// Renta · P1 · «Renta» en el menú: solo para quien lo tiene encendido en su perfil, en los dos marcos; la ruta abre siempre.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { MARCA_RENTA, PAGINAS_RENTA, RENTA_DE_FABRICA, rentaDeLaDireccion, rentaQueVale } from '@/modules/conta/renta/menu'
import { dondeEsta, pestanasVisibles, productosVisibles, type Contexto } from '@/modules/conta/esqueleto/productos'
import { cintaVisible, MODULOS, modulosVisibles, sitioDe } from '@/modules/conta/nucleo/mapa'

const NADA: Contexto = { hosteleria: false, diez: false, interruptores: new Set() }
const TODO: Contexto = {
  hosteleria: true, gestoria: true, diez: true, asesoria: true, demo: true, solo: false,
  interruptores: new Set(['conta_facturacion', 'conta_laboral', 'conta_impuestos']),
}

describe('Renta P1 · el interruptor de la persona', () => {
  it('encendido de fábrica; la dirección manda, luego el perfil, luego el navegador', () => {
    expect(RENTA_DE_FABRICA).toBe('encendido')
    expect(rentaQueVale({ direccion: null, perfil: null, navegador: null })).toBe('encendido')
    expect(rentaQueVale({ direccion: null, perfil: 'encendido', navegador: 'apagado' })).toBe('encendido')
    expect(rentaQueVale({ direccion: 'apagado', perfil: 'encendido', navegador: null })).toBe('apagado')
    expect(rentaQueVale({ direccion: 'si', perfil: true, navegador: 1 })).toBe('encendido')
  })
  it('la dirección: ?renta=encendido / ?renta=apagado; lo demás no dice nada', () => {
    expect(rentaDeLaDireccion('?renta=encendido')).toBe('encendido')
    expect(rentaDeLaDireccion('?otra=1&renta=apagado')).toBe('apagado')
    expect(rentaDeLaDireccion('?renta=si')).toBeNull()
    expect(rentaDeLaDireccion('')).toBeNull()
  })
  it('el perfil es user_metadata.sumied_renta', () => {
    const src = readFileSync('src/modules/conta/renta/menu.ts', 'utf8')
    expect(src).toContain("'sumied_renta'")
  })
})

describe('Renta P1 · en el menú, solo si está encendido', () => {
  it('sin el interruptor no hay «Renta» en ningún menú (ni en la barra de hoy ni en la cinta de ERP10)', () => {
    for (const base of [NADA, TODO]) {
      expect(productosVisibles(base).map((p) => p.id)).not.toContain('renta')
      expect(modulosVisibles(base).map((m) => m.id)).not.toContain('renta')
    }
  })
  it('con el interruptor sale en los dos marcos, con sus seis pantallas', () => {
    for (const base of [NADA, TODO]) {
      const ctx = { ...base, renta: true }
      const producto = productosVisibles(ctx).find((p) => p.id === 'renta')
      expect(producto?.etiqueta).toBe(MARCA_RENTA.nombre)
      expect(pestanasVisibles(producto!, ctx).map((t) => t.etiqueta)).toEqual(PAGINAS_RENTA.map((x) => x.etiqueta))
      const modulo = modulosVisibles(ctx).find((m) => m.id === 'renta')
      expect(modulo?.etiqueta).toBe(MARCA_RENTA.nombre)
      expect(cintaVisible(modulo!, ctx).flatMap((p) => p.grupos.flatMap((g) => g.botones.map((x) => x.etiqueta)))).toEqual(['Inicio de Renta', 'Clientes de Renta', 'Declaraciones', 'Tarifas de Renta', 'Recordatorios de Renta', 'Ejemplos inventados'])
    }
  })
  it('el interruptor de Renta no enciende el CRM ni al revés', () => {
    expect(productosVisibles({ ...NADA, renta: true }).map((p) => p.id)).not.toContain('crm')
    expect(productosVisibles({ ...NADA, crm: true }).map((p) => p.id)).not.toContain('renta')
  })
})

describe('Renta P1 · la ruta existe y abre sin el interruptor', () => {
  it('«renta» está montada en module.tsx, sin condición', () => {
    const modulo = readFileSync('src/modules/conta/module.tsx', 'utf8')
    expect(modulo).toMatch(/path: 'renta', element: enMarco\(<RentaInicioPage \/>/)
    for (const x of PAGINAS_RENTA) expect(modulo, x.ruta).toContain(`path: '${x.ruta.split('?')[0]}'`)
  })
  it('al entrar por la dirección se marca su pestaña, en los dos marcos', () => {
    for (const x of PAGINAS_RENTA) {
      expect(dondeEsta(`/conta/${x.ruta}`)?.pestana?.id).toBe(`renta.${x.id}`)
      const s = sitioDe(x.ruta)
      expect(s?.tipo === 'cinta' && [s.modulo.id, s.boton.id]).toEqual(['renta', `renta.${x.id}`])
    }
    expect(MODULOS.filter((m) => m.id === 'renta')).toHaveLength(1)
  })
  it('el interruptor no importa nada del CRM', () => {
    for (const f of ['menu.ts', 'useRentaEnElMenu.ts']) expect(readFileSync(`src/modules/conta/renta/${f}`, 'utf8')).not.toMatch(/from '[^']*\/crm\//)
  })
})

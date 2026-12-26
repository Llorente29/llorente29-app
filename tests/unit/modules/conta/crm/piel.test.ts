// tests/unit/modules/conta/crm/piel.test.ts
//
// CRM09 · La identidad «Definitiva ronda 2» en la app: el menú propio del CRM y sus colores.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { PAGINAS_CRM, PAGINAS_CRM_EN_MENU } from '@/modules/conta/crm/menu'
import { ASPECTO_PAGINA, entradasDelMenu, estaAbierta } from '@/modules/conta/crm/piel/navegacion'

const CSS = readFileSync('src/modules/conta/crm/piel/piel.css', 'utf8')
const color = (n: string) => { const m = CSS.match(new RegExp(`${n}:\\s*(#[0-9A-Fa-f]{6})`)); if (!m) throw new Error(n); return m[1] }
const lum = (h: string) => {
  const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4))
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
}
// CRM11 · El tema oscuro: los mismos nombres, dentro de su bloque.
const OSCURO = CSS.slice(CSS.indexOf("[data-tema='oscuro'] {"))
const colorOscuro = (n: string) => { const m = OSCURO.match(new RegExp(`${n}:\\s*(#[0-9A-Fa-f]{6})`)); return m ? m[1] : color(n) }
const contraste = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05) }

describe('el menú propio del CRM', () => {
  it('cada pantalla de PAGINAS_CRM tiene su color y su icono, y sale en el menú con su nombre y su dirección', () => {
    for (const p of PAGINAS_CRM) expect(ASPECTO_PAGINA[p.id], p.id).toBeDefined()
    const e = entradasDelMenu()
    expect(e.map((x) => x.id)).toEqual(PAGINAS_CRM_EN_MENU.map((p) => p.id))
    expect(e.find((x) => x.id === 'equipo')!.href).toBe('/conta/crm/equipo')
    expect(e.find((x) => x.id === 'motor')).toBeUndefined()
    expect(e.find((x) => x.id === 'embudos')).toMatchObject({ etiqueta: 'Embudos', href: '/conta/crm/embudos' })
    expect(e.find((x) => x.id === 'responsablesBitrix')).toMatchObject({ etiqueta: 'Reparto y usuarios', href: '/conta/crm/responsables-bitrix' })
    expect(e.every((x) => x.etiqueta.length > 0)).toBe(true)
  })
  it('no repite color entre las pantallas del menú (se reconocen por él)', () => {
    // Diez colores (los ocho de antes + índigo y ladrillo, para Cobros y Reparto) y diez pantallas en el menú: «Fichas y reglas» (motor), que no sale, comparte el violeta con Chat.
    const colores = PAGINAS_CRM_EN_MENU.map((p) => ASPECTO_PAGINA[p.id].color)
    expect(new Set(colores).size).toBe(colores.length)
    expect(colores).toHaveLength(14) // EMB1 · Constituciones y Cobros, juntas en Embudos; RECL1 · Documentos pedidos
  })
  it('lo del día a día arriba y lo del despacho debajo', () => {
    const e = entradasDelMenu()
    expect(e.filter((x) => x.grupo === 'trabajo').map((x) => x.id)).toEqual(['hoy', 'clientes', 'bandeja', 'tareas', 'documentosPedidos', 'embudos', 'chat', 'agentes'])
    expect(e.filter((x) => x.grupo === 'despacho').map((x) => x.id)).toEqual(['informes', 'equipo', 'copiaBitrix', 'responsablesBitrix', 'plantillas'])
  })
  it('marca abierta solo la pantalla que lo dice (Bandeja y Fichas y reglas comparten dirección)', () => {
    expect(estaAbierta({ id: 'motor' }, 'motor')).toBe(true)
    expect(estaAbierta({ id: 'bandeja' }, 'motor')).toBe(false)
  })
})

describe('la paleta de la ronda 2: contraste (regla 9 del patrón, «Accesible»)', () => {
  it('tinta y apoyo sobre el fondo y sobre el lado: ≥ 4,5:1', () => {
    for (const f of ['--crm-fondo', '--crm-lado', '--crm-suave']) for (const t of ['--crm-tinta', '--crm-tinta-2', '--crm-apoyo', '--crm-accion'])
      expect(contraste(color(t), color(f)), `${t} sobre ${f}`).toBeGreaterThanOrEqual(4.5)
  })
  it('CRM12 · las cifras de Hoy y lo urgente, sobre el fondo: ≥ 4,5:1 (claro y oscuro)', () => {
    for (const t of ['ambar', 'azul', 'verde', 'violeta']) {
      expect(contraste(color(`--crm-t-${t}-tx`), color('--crm-fondo')), `claro ${t}`).toBeGreaterThanOrEqual(4.5)
      expect(contraste(colorOscuro(`--crm-t-${t}-tx`), colorOscuro('--crm-fondo')), `oscuro ${t}`).toBeGreaterThanOrEqual(4.5)
    }
    expect(contraste(color('--crm-mal-tinta'), color('--crm-fondo'))).toBeGreaterThanOrEqual(4.5)
    expect(contraste(colorOscuro('--crm-mal-tinta'), colorOscuro('--crm-fondo'))).toBeGreaterThanOrEqual(4.5)
    expect(contraste(colorOscuro('--crm-mal-tinta'), colorOscuro('--crm-accion-suave'))).toBeGreaterThanOrEqual(4.5)
  })
  it('el borde de los campos: ≥ 3:1 sobre el fondo', () => {
    expect(contraste(color('--crm-control'), color('--crm-fondo'))).toBeGreaterThanOrEqual(3)
  })
  it('los iconos y las cifras del menú van en blanco sobre su color: ≥ 4,5:1', () => {
    for (const c of ['azul', 'verde', 'violeta', 'ambar', 'rosa', 'turquesa', 'gris', 'oliva', 'indigo', 'ladrillo', 'marron']) expect(contraste('#FFFFFF', color(`--crm-c-${c}`)), c).toBeGreaterThanOrEqual(4.5)
  })
  it('cada chip: su texto sobre su fondo ≥ 4,5:1', () => {
    for (const t of ['cielo', 'violeta', 'ambar', 'turquesa', 'rosa', 'verde', 'gris', 'azul', 'rojo'])
      expect(contraste(color(`--crm-t-${t}-tx`), color(`--crm-t-${t}`)), t).toBeGreaterThanOrEqual(4.5)
  })
  it('avisos y fallos: su texto sobre su fondo ≥ 4,5:1', () => {
    expect(contraste(color('--crm-aviso-tinta'), color('--crm-aviso'))).toBeGreaterThanOrEqual(4.5)
    expect(contraste(color('--crm-mal-tinta'), color('--crm-mal'))).toBeGreaterThanOrEqual(4.5)
    expect(contraste(color('--crm-bien'), color('--crm-bien-fondo'))).toBeGreaterThanOrEqual(4.5)
  })
})

describe('CRM11 · el tema oscuro: el mismo contraste que el claro', () => {
  it('tinta, apoyo y acción sobre el fondo, el lado y lo suave: ≥ 4,5:1', () => {
    for (const f of ['--crm-fondo', '--crm-lado', '--crm-suave']) for (const t of ['--crm-tinta', '--crm-tinta-2', '--crm-apoyo', '--crm-accion'])
      expect(contraste(colorOscuro(t), colorOscuro(f)), `${t} sobre ${f}`).toBeGreaterThanOrEqual(4.5)
  })
  it('cada chip, avisos y fallos: ≥ 4,5:1', () => {
    for (const t of ['cielo', 'violeta', 'ambar', 'turquesa', 'rosa', 'verde', 'gris', 'azul', 'rojo'])
      expect(contraste(colorOscuro(`--crm-t-${t}-tx`), colorOscuro(`--crm-t-${t}`)), t).toBeGreaterThanOrEqual(4.5)
    expect(contraste(colorOscuro('--crm-aviso-tinta'), colorOscuro('--crm-aviso'))).toBeGreaterThanOrEqual(4.5)
    expect(contraste(colorOscuro('--crm-mal-tinta'), colorOscuro('--crm-mal'))).toBeGreaterThanOrEqual(4.5)
    expect(contraste(colorOscuro('--crm-bien'), colorOscuro('--crm-bien-fondo'))).toBeGreaterThanOrEqual(4.5)
  })
  it('CRM12 · las cifras de Hoy y lo urgente, sobre el fondo: ≥ 4,5:1 (claro y oscuro)', () => {
    for (const t of ['ambar', 'azul', 'verde', 'violeta']) {
      expect(contraste(color(`--crm-t-${t}-tx`), color('--crm-fondo')), `claro ${t}`).toBeGreaterThanOrEqual(4.5)
      expect(contraste(colorOscuro(`--crm-t-${t}-tx`), colorOscuro('--crm-fondo')), `oscuro ${t}`).toBeGreaterThanOrEqual(4.5)
    }
    expect(contraste(color('--crm-mal-tinta'), color('--crm-fondo'))).toBeGreaterThanOrEqual(4.5)
    expect(contraste(colorOscuro('--crm-mal-tinta'), colorOscuro('--crm-fondo'))).toBeGreaterThanOrEqual(4.5)
    expect(contraste(colorOscuro('--crm-mal-tinta'), colorOscuro('--crm-accion-suave'))).toBeGreaterThanOrEqual(4.5)
  })
  it('el borde de los campos: ≥ 3:1 sobre el fondo', () => {
    expect(contraste(colorOscuro('--crm-control'), colorOscuro('--crm-fondo'))).toBeGreaterThanOrEqual(3)
  })
})

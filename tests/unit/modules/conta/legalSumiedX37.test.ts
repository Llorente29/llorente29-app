// tests/unit/modules/conta/legalSumiedX37.test.ts
//
// X37 · La política de privacidad y las condiciones de Sumied, públicas en su
// dominio (lo que pide Google para publicar el permiso gmail.send):
//   · vercel.json sirve /privacidad y /condiciones en app.sumied.com con las
//     páginas estáticas, ANTES de la regla que manda todo a la aplicación (que
//     pide entrar); en Folvy no cambia nada;
//   · las páginas no cargan la aplicación (ni un <script>): se ven sin sesión;
//   · la marca Sumied apunta a ellas (el pie «Aviso legal · Privacidad», la
//     bienvenida y los correos), y Folvy sigue sin enlaces;
//   · el titular sale de un solo sitio (la marca), y la sección de Google lleva
//     la frase de «Limited Use» literal, con su enlace.
// Contra los ficheros de verdad: vercel.json, vite.config.ts y legal/sumied/*.

import { describe, it, expect } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import { MARCAS } from '../../../../supabase/functions/_shared/marcas'
import { PAGINAS_LEGALES, POLITICA_GOOGLE, fraseUsoLimitado, htmlPaginaLegal, paginaLegal, rutaLegal } from '../../../../src/marca/legal'
import { entradasLegales, ficheroLegal, leerFicheroLegal, marcasConLegal } from '../../../../build/paginasLegales'

type Regla = { source: string; destination: string; has?: Array<{ type: string; value: string }>; missing?: unknown }
const REGLAS = (JSON.parse(readFileSync('vercel.json', 'utf8')) as { rewrites: Regla[] }).rewrites
const S = MARCAS.sumied
const HOJA = '<link rel="stylesheet" href="/src/marca/legal.css" />'

/** La primera regla de vercel.json que casa con esta ruta y este host (como Vercel: en orden). */
function reglaPara(ruta: string, host: string): Regla | undefined {
  return REGLAS.find((r) => {
    const fuente = new RegExp('^' + r.source.replace(/:\w+/g, '[^/]+') + '$')
    if (!fuente.test(ruta)) return false
    for (const h of r.has ?? []) {
      if (h.type === 'host' && !new RegExp(`^${h.value}$`).test(host)) return false
      if (h.type === 'query') return false
    }
    for (const m of (r.missing as Array<{ type: string; value: string }> | undefined) ?? []) {
      if (m.type === 'host' && new RegExp(`^${m.value}$`).test(host)) return false
    }
    return true
  })
}

describe('X37 · las rutas legales de Sumied son públicas', () => {
  for (const pg of PAGINAS_LEGALES) {
    it(`app.sumied.com${rutaLegal(pg)} sirve la página estática, no la aplicación`, () => {
      const r = reglaPara(rutaLegal(pg), 'app.sumied.com')
      expect(r?.destination).toBe(`/${ficheroLegal('sumied', pg)}`)
      // Va antes de la regla que manda todo app.sumied.com a la aplicación.
      const app = REGLAS.findIndex((x) => x.destination === '/marcas/sumied/index.html' && JSON.stringify(x.has) === JSON.stringify([{ type: 'host', value: 'app.sumied.com' }]))
      expect(app).toBeGreaterThan(-1)
      expect(REGLAS.indexOf(r!)).toBeLessThan(app)
    })

    it(`Folvy no cambia: ${rutaLegal(pg)} en app.folvy.app sigue yendo a la aplicación`, () => {
      expect(reglaPara(rutaLegal(pg), 'app.folvy.app')?.destination).toBe('/index.html')
    })

    it(`la entrada del build legal/sumied/${pg}.html existe, está en vite.config.ts y no carga la aplicación`, () => {
      const f = ficheroLegal('sumied', pg)
      expect(existsSync(f)).toBe(true)
      expect(readFileSync(f, 'utf8')).not.toMatch(/<script/i)
      expect(Object.values(entradasLegales(process.cwd())).some((x) => x.replace(/\\/g, '/').endsWith(f))).toBe(true)
      expect(readFileSync('vite.config.ts', 'utf8')).toContain('...entradasLegales(__dirname)')
      expect(leerFicheroLegal(`/algo/${f}`)).toEqual({ marca: 'sumied', pagina: pg })
    })

    it(`la página «${pg}» que escribe el build no lleva ni un <script> ni pide entrar`, () => {
      const h = htmlPaginaLegal(S, pg, HOJA)
      expect(h).not.toMatch(/<script/i)
      expect(h).toContain(`<link rel="canonical" href="https://app.sumied.com${rutaLegal(pg)}" />`)
      expect(h).toContain('Última actualización:')
      expect(h).not.toMatch(/folvy/i)
    })
  }

  it('solo Sumied tiene páginas legales (las marcas con titular)', () => {
    expect(marcasConLegal()).toEqual(['sumied'])
  })
})

describe('X37 · la marca Sumied apunta a sus páginas, y el titular está en un solo sitio', () => {
  it('Aviso legal y Privacidad de Sumied: las dos URL públicas, absolutas (también van en los correos)', () => {
    expect(S.avisoLegal).toBe('https://app.sumied.com/condiciones')
    expect(S.privacidad).toBe('https://app.sumied.com/privacidad')
    for (const u of [S.avisoLegal!, S.privacidad!]) {
      const url = new URL(u)
      expect(S.dominios).toContain(url.host)
      expect(reglaPara(url.pathname, url.host)?.destination).toMatch(/^\/legal\/sumied\//)
    }
  })

  it('Folvy y la marca de pruebas siguen sin textos legales ni titular', () => {
    for (const m of [MARCAS.folvy, MARCAS.contabilidad]) {
      expect(m.avisoLegal).toBeNull()
      expect(m.privacidad).toBeNull()
      expect(m.titular).toBeNull()
    }
  })

  it('el titular sale de la marca: cambiarlo allí cambia las dos páginas', () => {
    const otro = { ...S, titular: { razonSocial: 'Empresa Inventada, S.L.', nif: 'B00000000', domicilio: 'Calle Inventada 1, 28000 Madrid', correo: 'contacto@example.com' } }
    for (const pg of PAGINAS_LEGALES) {
      const h = htmlPaginaLegal(otro, pg, HOJA)
      expect(h).toContain('Empresa Inventada, S.L.')
      expect(h).toContain('B00000000')
      expect(h).toContain('Calle Inventada 1, 28000 Madrid')
      expect(h).toContain('mailto:contacto@example.com')
      expect(h).not.toContain(S.titular!.nif)
      expect(h).not.toContain(S.titular!.correo)
    }
    // Y el texto no lleva ningún dato del titular escrito a mano.
    const texto = readFileSync('src/marca/legal.ts', 'utf8')
    for (const v of Object.values(S.titular!)) expect(texto).not.toContain(v)
  })

  it('una marca sin titular no tiene páginas (no se inventa un responsable)', () => {
    expect(() => paginaLegal(MARCAS.folvy, 'privacidad')).toThrow(/no tiene titular/)
  })
})

describe('X37 · lo que pide Google en la política de privacidad', () => {
  const h = htmlPaginaLegal(S, 'privacidad', HOJA)
  const google = paginaLegal(S, 'privacidad').secciones.find((s) => s.id === 'google')!

  it('la frase de «Limited Use», literal, entre comillas y con el enlace a la política de Google', () => {
    const frase = "Sumied's use and transfer of information received from Google APIs will adhere to the Google API Services User Data Policy, including the Limited Use requirements."
    expect(fraseUsoLimitado('Sumied')).toBe(frase)
    expect(h).toContain(`<blockquote lang="en">“${frase}”</blockquote>`)
    expect(google.html).toContain(`href="${POLITICA_GOOGLE}"`)
    expect(POLITICA_GOOGLE).toBe('https://developers.google.com/terms/api-services-user-data-policy')
  })

  it('dos usos de Gmail con su permiso cada uno: facturas (solo gmail.send) y bandeja del CRM (gmail.readonly, qué guarda); cifrado; se desconecta', () => {
    expect(google.html).toContain('gmail.send')
    expect(google.html).toMatch(/las facturas que la propia empresa emite/)
    expect(google.html).toMatch(/Con este permiso Sumied no lee tu bandeja de entrada/)
    expect(google.html).toContain('gmail.readonly')
    expect(google.html).toMatch(/primeros 2\.000 caracteres/)
    expect(google.html).toMatch(/adjuntos se piden a Gmail al abrir el correo en la bandeja y no se guardan/)
    expect(google.html).toMatch(/entrenar modelos de inteligencia artificial/)
    expect(google.html).toMatch(/cifrado/)
    expect(google.html).toMatch(/Desconectar/)
  })

  it('WhatsApp (Meta): para qué, qué guarda, cifrado, cómo desconectar; y cómo borrar los datos (lo pide Meta)', () => {
    const secciones = paginaLegal(S, 'privacidad').secciones
    const wa = secciones.find((s) => s.id === 'whatsapp')!.html
    expect(wa).toMatch(/WhatsApp del despacho/)
    expect(wa).toMatch(/historial de los últimos seis meses/)
    expect(wa).toMatch(/cifrado/)
    expect(wa).toMatch(/Desconectar/)
    const borrar = secciones.find((s) => s.id === 'borrar-datos')!.html
    expect(borrar).toMatch(/Borrar mis datos/)
    expect(borrar).toMatch(/30 días/)
    expect(borrar).toContain(`mailto:${S.titular!.correo}`)
  })

  it('las secciones del RGPD: responsable, encargado, bases, conservación, destinatarios, transferencias, derechos y AEPD', () => {
    const ids = paginaLegal(S, 'privacidad').secciones.map((s) => s.id)
    for (const id of ['responsable', 'que-datos', 'para-que', 'encargado', 'google', 'whatsapp', 'borrar-datos', 'conservacion', 'destinatarios', 'internacionales', 'derechos']) expect(ids).toContain(id)
    expect(h).toContain('Agencia Española de Protección de Datos')
    expect(h).toContain(`mailto:${S.titular!.correo}`)
    // El índice enlaza cada sección.
    for (const id of ids) {
      expect(h).toContain(`href="#${id}"`)
      expect(h).toContain(`<section id="${id}"`)
    }
  })

  it('las condiciones: titular, objeto, cuentas, uso, responsabilidades, disponibilidad, propiedad, baja, ley (España) y Madrid', () => {
    const c = paginaLegal(S, 'condiciones')
    const ids = c.secciones.map((s) => s.id)
    for (const id of ['titular', 'objeto', 'cuentas', 'uso', 'tus-datos', 'disponibilidad', 'propiedad', 'baja', 'ley', 'contacto']) expect(ids).toContain(id)
    const ley = c.secciones.find((s) => s.id === 'ley')!.html
    expect(ley).toMatch(/ley española/)
    expect(ley).toMatch(/Madrid/)
  })
})

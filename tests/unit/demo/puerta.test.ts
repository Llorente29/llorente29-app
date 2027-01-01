// tests/unit/demo/puerta.test.ts
//
// DM1 · PR 2a (31/10/2026) · La máquina que vigila la puerta (respuesta 1 al
// DM1: «una prueba que lo compruebe sola, que liste lo que sale fuera y falle
// si alguno no pasa por la función, nombrándolo»).
//
// Cada función del servidor que habla con fuera (tests/unit/demo/salidas.ts lo
// lee del código) tiene que estar en UNA de estas tres listas:
//   · CON_PUERTA: importa _shared/puerta.ts (pregunta cuenta_puede_salir antes
//     de salir). Se comprueba que de verdad la importa.
//   · NO_SALEN_POR_UNA_CUENTA: hablan con fuera, pero no mandan nada en
//     nombre de una cuenta. Cada una con su porqué.
//   · AUN_SIN_PUERTA: las que aún hay que cerrar (PR 2a, en marcha). Se
//     comprueba que de verdad no la importan: la que se cierra sale de aquí.
// Una función nueva que salga fuera y no esté en ninguna, en rojo, con su
// nombre. Y mientras AUN_SIN_PUERTA no esté vacía, NADA del repositorio puede
// marcar una cuenta como demo (is_demo = true): una demo con una sola salida
// abierta mandaría cosas de verdad.

import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { RAIZ, salidas, llamadasDesdeLaBase } from './salidas'

/** Hablan con fuera, pero no en nombre de una cuenta. */
const NO_SALEN_POR_UNA_CUENTA: Record<string, string> = {
  // DRV1 · Lee la carpeta de Drive de una empresa (solo lectura, con la cuenta de servicio): no manda nada a nadie.
  'conta-drive-gastos': 'lee la carpeta de Google Drive de una empresa (solo lectura); no envía nada a nadie',
  // PED1 · Recoge del correo del despacho las facturas que contesta el cliente (Gmail, solo lectura) y las hace leer: no manda nada a nadie.
  'conta-banco-respuestas': 'RECOGE del correo del despacho las facturas que contesta el cliente y las hace leer; no envía nada a nadie',
  // MSJ1 · Lee en Gmail el correo recibido y pregunta a la IA a qué grupo va: no manda nada a nadie.
  'conta-crm-mensaje-grupo': 'lee del correo del despacho lo que llega y la IA dice si espera respuesta; no envía nada a nadie',
  // SUB1 · Lee las convocatorias públicas de subvenciones (BDNS): no lleva ningún dato de una cuenta ni de un cliente.
  'conta-bdns': 'lee la web pública de convocatorias de subvenciones; no envía nada a nadie ni lleva datos de ninguna cuenta',
  // La IA: leen o proponen; no mandan nada a nadie.
  'enrich-ingredient': 'la IA propone datos de un ingrediente; no envía nada a nadie',
  'extract-recipe': 'la IA lee una receta; no envía nada a nadie',
  'folvy-ai': 'la IA contesta en la pantalla; no envía nada a nadie',
  'map-products': 'la IA empareja productos; no envía nada a nadie',
  'ocr-albaran': 'la IA lee un albarán o una factura; no envía nada a nadie',
  'ocr-compliance-doc': 'la IA lee un documento; no envía nada a nadie',
  'payroll-extract': 'la IA lee una nómina; no envía nada a nadie',
  'propose-count-reasons': 'la IA propone motivos de un recuento; no envía nada a nadie',
  'propose-modifier-impacts': 'la IA propone impactos de un extra; no envía nada a nadie',
  'suggest-course-hook': 'la IA propone un texto de formación; no envía nada a nadie',
  'suggest-item': 'la IA propone un artículo; no envía nada a nadie',
  'social-dress': 'la IA prepara una imagen; publicarla es social-publish, que sí lleva puerta',
  // Consultas a datos públicos: leen, no mandan nada en nombre de la cuenta.
  'conta-vies-check': 'consulta pública del NIF europeo (VIES); no envía nada en nombre de la cuenta',
  'sports-events': 'consulta pública de partidos; no envía nada',
  'weather-events': 'consulta pública del tiempo; no envía nada',
  'conta-importar-empresa': 'lee los .zip de ERP10 que sube el despacho; solo baja de jsDelivr el lector de SQLite (sql.js), no envía nada en nombre de la cuenta',
  'conta-justificante-csv': 'lee el justificante público de Hacienda por su CSV; no presenta nada',
  'conta-redsys': 'guarda los datos del TPV de la empresa y firma con su clave; no habla con el banco (cobrar es conta-pago, que lleva puerta)',
  'conta-redsys-aviso': 'RECIBE el aviso del banco cuando un cliente paga; no manda nada',
  'conta-stripe-webhook': 'RECIBE los avisos de Stripe y solo lee el estado de un alta que ya existe (una demo no puede darse de alta: conta-stripe lleva puerta)',
  'payroll-inbound': 'RECOGE las nóminas que llegan por correo (lee lo recibido en Resend); no manda nada',
  'dosier-track': 'cuenta las visitas al dosier comercial de Folvy y avisa al equipo de Folvy: es de la plataforma, no de una cuenta',
  'social-agent': 'prepara el contenido de redes (la dirección de la tienda va escrita en el texto, no se llama); publicarlo es social-publish, que lleva puerta',
  'system-alert': 'el cartero de los avisos al equipo de Folvy: recibe el aviso ya escrito, sin cuenta. Que una demo no cuente en los avisos va donde se encolan (1713, encolar_alerta, y 1912, los vigías)',
  'conta-facturas-entrada': 'recoge los correos con facturas que LLEGAN a la cuenta (lee lo recibido en Resend); no manda nada',
  // GD · Al revés que las demás: SOLO funciona en una demo, y solo escribe en los sistemas de pruebas.
  'conta-gd-volver-a-empezar': 'vuelve a sembrar el Bitrix24 de pruebas (b24-s3mr2y) y el sandbox de GoCardless, solo en una cuenta de demo y con sus dos guardas; nunca los de verdad',
  // GB · Igual que la de arriba: solo escribe en el Bitrix24 de pruebas (la base solo da conexiones de pruebas y avisos.ts comprueba el portal).
  'conta-bitrix-pestana-avisos': 'pone y cierra tareas en el Bitrix24 de pruebas (b24-s3mr2y) por lo que pasa en Sumied; la base solo le da conexiones de pruebas y comprueba el portal antes de salir; nunca el Bitrix24 de verdad. El sandbox de GoCardless que ve la máquina llega con guardaPortal (_shared/gd/siembra.ts), que importa pero no lo llama',
  // GBd · El plan B, en pruebas: el correo de la red de la «Cuota mensual» (Resend) va a quien la cambió y a la persona
  // responsable en el Bitrix24 de pruebas, que son del equipo, nunca a un cliente. La red solo actúa con la conexión en entorno
  // «pruebas» (conta_bitrix_red_leer) y en el portal de pruebas (red.ts); lo demás que sale (Bitrix24) va al portal de la ficha.
  'conta-bitrix-pestana': 'el correo de la red (plan B) va a personas del equipo en el Bitrix24 de pruebas (b24-s3mr2y), nunca a un cliente; solo con la conexión en entorno «pruebas» y en el portal de pruebas. El resto de lo que sale es el Bitrix24 de la ficha abierta, con el token de quien mira',
  // De la plataforma, no de una cuenta.
  'create-platform-admin': 'da de alta a un superadministrador: es de la plataforma, no de una cuenta',
  // El acceso de la propia persona: también en una demo hace falta entrar.
  'invitar-persona': 'el correo para entrar a la persona invitada: en una demo también se invita (la asesoría a Casa Lola)',
  'conta-contrasena': 'el correo de la contraseña a la propia persona: en una demo también se entra',
  'conta-entrar': '«¿No sabes tu despacho?»: la dirección de su despacho a la propia persona, que la pide sin sesión; en una demo también se entra',
  'create-account': 'el alta de una cuenta nueva, a quien la crea: una cuenta nueva no es de demo',
  'conta-crear-cuenta': 'el alta de una cuenta nueva de Sumied, a quien la crea: una cuenta nueva no es de demo',
  'shop-customer-auth': 'el código de entrada de un cliente a la tienda, a la propia persona',
  // El cartero: no sabe de qué cuenta es el correo. La puerta va en quien lo llama.
  'send-email': 'el cartero: lo llaman las demás, y la puerta va en cada una de ellas (las que dicen «correo (send-email)»)',
}

/** Las que aún hay que cerrar. Se vacía en el PR 2a; mientras tanto, ninguna cuenta puede ser de demo. */
const AUN_SIN_PUERTA: string[] = []

/**
 * Lo que aún falta en la BASE, no en las funciones del servidor. Mientras no
 * esté vacía, tampoco se puede marcar ninguna cuenta de demo.
 */
const FALTA_EN_LA_BASE: string[] = []
// Cerrado en el PR 2a: los avisos con cuenta (1713, encolar_alerta) y los seis
// vigías que recorren todas las cuentas (1912). system_alert_queue_drain no
// se toca: su único aviso es del canal de alertas, sin cuenta (de la
// plataforma); y tampoco el aviso del candado de
// modifier_incomplete_impact_watchdog, que es de la tabla.

const lista = salidas()
const porNombre = new Map(lista.map((s) => [s.funcion, s]))

describe('la puerta de las demos: cada función que sale fuera, en su lista', () => {
  it('ninguna función que sale fuera se queda sin lista (con su nombre y por dónde sale)', () => {
    const sinLista = lista
      .filter((s) => !s.puerta && !(s.funcion in NO_SALEN_POR_UNA_CUENTA) && !AUN_SIN_PUERTA.includes(s.funcion))
      .map((s) => `${s.funcion} (sale a ${s.por.join(', ')})`)
    expect(sinLista, `Estas funciones hablan con fuera y no pasan por la puerta. Qué hacer: que llamen a cuentaPuedeSalir (_shared/puerta.ts) antes de salir; o, si no mandan nada en nombre de una cuenta, ponlas en NO_SALEN_POR_UNA_CUENTA con su porqué`).toEqual([])
  })

  it('las que dicen tener la puerta la tienen; las de AUN_SIN_PUERTA de verdad no (la que se cierra, sale de la lista)', () => {
    const yaCerradas = AUN_SIN_PUERTA.filter((n) => porNombre.get(n)?.puerta)
    expect(yaCerradas, 'Ya pasan por la puerta: quítalas de AUN_SIN_PUERTA').toEqual([])
    const noExisten = AUN_SIN_PUERTA.filter((n) => !porNombre.has(n))
    expect(noExisten, 'Ya no salen fuera (o no existen): quítalas de AUN_SIN_PUERTA').toEqual([])
  })

  it('las de NO_SALEN_POR_UNA_CUENTA siguen existiendo y no pasan también por la puerta', () => {
    const sobran = Object.keys(NO_SALEN_POR_UNA_CUENTA).filter((n) => !porNombre.has(n) || porNombre.get(n)!.puerta)
    expect(sobran, 'Ya no salen fuera, o ya tienen la puerta: quítalas de NO_SALEN_POR_UNA_CUENTA').toEqual([])
  })

  it('cada función del servidor a la que llama la base, si sale fuera, tiene su lista', () => {
    const sinLista = llamadasDesdeLaBase().filter((n) => porNombre.has(n) && !porNombre.get(n)!.puerta
      && !(n in NO_SALEN_POR_UNA_CUENTA) && !AUN_SIN_PUERTA.includes(n))
    expect(sinLista).toEqual([])
  })

  it('mientras quede alguna sin puerta, nada del repositorio marca una cuenta como demo', () => {
    if (AUN_SIN_PUERTA.length === 0 && FALTA_EN_LA_BASE.length === 0) return
    const dirs = ['supabase/migrations', 'supabase/seeds', 'scripts/conta/produccion/cuentas']
    const marcan: string[] = []
    const mirar = (d: string): void => {
      for (const n of readdirSync(join(RAIZ, d))) {
        const p = join(d, n)
        if (statSync(join(RAIZ, p)).isDirectory()) { mirar(p); continue }
        if (!n.endsWith('.sql')) continue
        if (/is_demo\s*=\s*true|is_demo\s*\)\s*values[^;]*true/i.test(readFileSync(join(RAIZ, p), 'utf8'))) marcan.push(p)
      }
    }
    dirs.forEach(mirar)
    expect(marcan, `Quedan ${AUN_SIN_PUERTA.length} funciones sin puerta (AUN_SIN_PUERTA) y ${FALTA_EN_LA_BASE.length} cosas de la base (FALTA_EN_LA_BASE): una demo mandaría o avisaría de verdad por ellas. Qué hacer: ciérralas antes de marcar ninguna cuenta`).toEqual([])
  })
})

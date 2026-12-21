#!/usr/bin/env node
// scripts/vercel/saltar-build.mjs
//
// W08b (Julio, 28/10). El «ignoreCommand» de vercel.json: decide si Vercel se
// salta el build de un commit. Vercel lo corre antes de construir: salir con 0
// = SALTAR, salir con 1 = construir.
//
// Se saltan DOS commits del bot. El primero, el que deja en main las capturas de un PR fusionado
// (capturas-al-cerrar.yml). Ese commit solo cambia PNG de las carpetas de
// capturas, y construirlo sería un despliegue de producción con el mismo código
// que el de la fusión de un minuto antes. Para saltarlo tienen que darse LAS
// TRES cosas:
//   · el mensaje empieza por la marca del bot (MARCA);
//   · todos los ficheros que cambia son de las carpetas de capturas;
//   · cambia al menos uno.
// El segundo (08/12), el que deja en main los tiempos que ha medido la e2e de la
// noche (scripts/e2e/tiempos-a-main.sh): empieza por MARCA_TIEMPOS y solo cambia
// ficheros de tiempo de una prueba (tests/e2e/tiempos/<ruta>.spec.ts.json; nunca
// el techo ni otra cosa). No cambia nada de la app.
// Ante cualquier duda (sin el commit de antes, git falla, un fichero que no es
// captura) se construye: saltarse un despliegue de verdad es peor que hacer uno
// de más.
//
// Y las VISTAS PREVIAS de las ramas (Julio, 20/11, para ahorrar en Vercel): se
// saltan, salvo que la rama tenga en Vercel su base de staging-conta
// (VITE_SUPABASE_URL de vista previa con REF_STAGING). Medido el 20/11: 66 de
// cada 100 despliegues eran vistas previas que la guarda (build/guardaVistaPrevia.ts)
// tiraba DESPUÉS de instalar y pasar `tsc -b` (~1,5 min de 4 núcleos cada una),
// y las de ramas fuera de conta/ salían verdes contra la base de PRODUCCIÓN.
// Nadie las usa: las pruebas van a staging. Producción (main) no cambia.
//
// CI · reducir minutos (Julio, 09/12): además, vercel.json (git.deploymentEnabled)
// ya no deja ni EMPEZAR un despliegue de una rama que no sea main: sin máquina,
// sin clonar y sin este guion. Para la vista previa de una rama con su PR listo,
// esa rama añade en SU vercel.json `"conta/<su-rama>": true` (Vercel lee el
// vercel.json del commit que se despliega). Esta guarda sigue detrás.

import { execFileSync } from 'node:child_process'
import { CARPETAS } from '../conta/capturas.mjs'

export const MARCA = 'Capturas en producción ·'
export const MARCA_TIEMPOS = 'Tiempos medidos ·'

/** Un fichero de tiempo de una prueba e2e (no el techo, no el LEEME). */
export const esTiempoDePrueba = (f) => /^tests\/e2e\/tiempos\/.+\.spec\.ts\.json$/.test(String(f))

// El mismo ref que REF_STAGING_CONTA de build/guardaVistaPrevia.ts (lo vigila una prueba).
export const REF_STAGING = 'oseymswjlzplqoxrfjzi'

/** true = saltar el build de una vista previa: solo se construye si su base es staging-conta. */
export function saltarVistaPrevia({ entorno, urlBase }) {
  if (entorno !== 'preview') return false
  return !String(urlBase ?? '').includes(REF_STAGING)
}

// Separar Sumied de Folvy (20/12, plan N5 paso 4). El proyecto `sumied-app`
// construye con VITE_MARCA_FIJA=sumied (src/marca/marcaFija.ts). Se salta el
// build de un commit que SOLO toca módulos de hostelería que la contabilidad no
// importa, ni directa ni indirectamente (lo vigila
// tests/unit/scripts/saltarPorMarca.test.ts recorriendo los imports). El
// module.tsx de cada módulo cuenta como común: lo lee el registro del shell.
// `folvy-app` (sin la variable) construye siempre: también sirve Folvy Conta.
export const MODULOS_SOLO_FOLVY = [
  'agentes', 'configuracion', 'folvy-ai', 'kds', 'mapping', 'orders', 'pase', 'pendientes', 'pos', 'printing',
  'repartidor', 'reparto', 'seguimiento', 'shop', 'social', 'tablet', 'ventas',
]

/** ¿Es un fichero de un módulo solo de Folvy (y no su module.tsx)? */
export function esSoloFolvy(f) {
  const m = /^src\/modules\/([^/]+)\/(.+)$/.exec(String(f))
  return !!m && MODULOS_SOLO_FOLVY.includes(m[1]) && m[2] !== 'module.tsx'
}

/** true = saltar el build del paquete de una marca: el commit no toca nada suyo. */
export function saltarPorMarca({ marcaFija, ficheros }) {
  if (String(marcaFija ?? '').trim() !== 'sumied') return false
  if (!Array.isArray(ficheros) || ficheros.length === 0) return false
  return ficheros.every(esSoloFolvy)
}

/** true = saltar el build. */
export function saltarBuild({ mensaje, ficheros }) {
  if (!Array.isArray(ficheros) || ficheros.length === 0) return false
  const m = String(mensaje ?? '')
  if (m.startsWith(MARCA)) return ficheros.every((f) => CARPETAS.some((c) => f.startsWith(`${c}/`)))
  if (m.startsWith(MARCA_TIEMPOS)) return ficheros.every(esTiempoDePrueba)
  return false
}

if (import.meta.url === `file://${process.argv[1]}`) {
  let decision = false
  let porque = ''
  try {
    if (saltarVistaPrevia({ entorno: process.env.VERCEL_ENV, urlBase: process.env.VITE_SUPABASE_URL })) {
      console.log(`saltar-build: SE SALTA · vista previa de «${process.env.VERCEL_GIT_COMMIT_REF ?? '?'}» sin base de staging-conta (las pruebas van a staging)`)
      process.exit(0)
    }
    const mensaje = process.env.VERCEL_GIT_COMMIT_MESSAGE ?? execFileSync('git', ['log', '-1', '--format=%B'], { encoding: 'utf8' })
    const ficheros = execFileSync('git', ['diff', '--name-only', 'HEAD^', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).split('\n').filter(Boolean)
    if (saltarPorMarca({ marcaFija: process.env.VITE_MARCA_FIJA, ficheros })) {
      console.log(`saltar-build: SE SALTA · paquete de Sumied y el commit solo toca módulos de Folvy (${ficheros.length})`)
      process.exit(0)
    }
    decision = saltarBuild({ mensaje, ficheros })
    porque = decision ? `solo capturas o tiempos de las e2e (${ficheros.length}) del bot` : 'no es solo un commit de capturas o de tiempos del bot'
  } catch (e) {
    porque = `no se pudo comprobar (${e instanceof Error ? e.message.split('\n')[0] : e}): se construye`
  }
  console.log(`saltar-build: ${decision ? 'SE SALTA' : 'se construye'} · ${porque}`)
  process.exit(decision ? 0 : 1)
}

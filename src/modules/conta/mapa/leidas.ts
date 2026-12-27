// src/modules/conta/mapa/leidas.ts
//
// NAV1 · Lo que el mapa LEE y aún no posee. El mapa es la única lista que se consulta, pero estas tres siguen escritas en
// su sitio hasta su PR: no se tocan aquí, se convierten en entradas del mapa cada vez que se cargan.
//
//   · El CRM (crm/menu.ts › PAGINAS_CRM_EN_MENU): pasa al mapa en NAV3, con aviso por Julio a la coordinadora del CRM.
//     «Fichas y reglas» (`enMenu: false`) no entra: no es una ruta propia y la cinta tampoco la lleva hoy.
//   · Renta (renta/menu.ts › PAGINAS_RENTA): es de la otra cuenta; pasa cuando Julio lo autorice.
//   · Laboral (esqueleto/laboral.ts): pasa al mapa en NAV5, al retirar PRODUCTOS.

import { CONTA } from '@/config/navegacion'
import { MARCA_CRM, PAGINAS_CRM_EN_MENU } from '@/modules/conta/crm/menu'
import { MARCA_RENTA, PAGINAS_RENTA } from '@/modules/conta/renta/menu'
import { PESTANAS_LABORAL } from '@/modules/conta/esqueleto/laboral'
import type { IconoNucleo } from '@/modules/conta/nucleo/iconos'
import { GRUPO_DE_LABORAL, PESTANA_DE_LABORAL } from './estructura'
import type { Pantalla } from './tipos'

const R = CONTA.rutas

const crm = (): Pantalla[] => PAGINAS_CRM_EN_MENU.map((x, i): Pantalla => ({
  id: `crm.${x.id}`, tipo: 'pantalla', nombre: x.etiqueta, icono: 'clientes', ruta: x.ruta, prefijos: x.prefijos,
  ...(x.exacto ? { exacto: true as const } : {}), pestanaTrabajo: `${MARCA_CRM.nombre} · ${x.etiqueta}`,
  en: [{ menu: 'cinta', modulo: 'crm', pestana: 'crm', grupo: MARCA_CRM.nombre, orden: (i + 1) * 10 }],
  origen: 'crm/menu.ts',
}))

const renta = (): Pantalla[] => PAGINAS_RENTA.map((x, i): Pantalla => ({
  id: `renta.${x.id}`, tipo: 'pantalla', nombre: x.etiqueta, icono: 'impuestos', ruta: x.ruta, prefijos: x.prefijos,
  ...(x.exacto ? { exacto: true as const } : {}), pestanaTrabajo: `${MARCA_RENTA.nombre} · ${x.etiqueta}`,
  en: [{ menu: 'cinta', modulo: 'renta', pestana: 'renta', grupo: MARCA_RENTA.nombre, orden: (i + 1) * 10 }],
  origen: 'renta/menu.ts',
}))

const ICONO_BLOQUE: Record<string, IconoNucleo> = { Equipo: 'personas', Tiempo: 'tiempo', Turnos: 'calendario', Personas: 'personas', 'Llega pronto': 'calendario' }

const laboral = (): Pantalla[] => {
  const contador = new Map<string, number>()
  return PESTANAS_LABORAL.map((t): Pantalla => {
    const grupo = GRUPO_DE_LABORAL(t.bloque)
    const n = (contador.get(grupo) ?? 0) + 1
    contador.set(grupo, n)
    return {
      id: `laboral.${t.id}`, tipo: 'pantalla', nombre: t.etiqueta, icono: ICONO_BLOQUE[grupo] ?? 'personas', ruta: t.ruta,
      // Equipo (laboral a secas) es también la ficha de una persona (laboral/persona/:id).
      prefijos: t.ruta === R.laboral ? [R.laboral] : t.prefijos, pestanaTrabajo: t.etiqueta,
      ...(t.llega ? { aunNo: t.llega } : {}),
      ...(t.solo ? { ve: { solo: t.solo } } : {}),
      en: [{ menu: 'cinta', modulo: 'personal', pestana: PESTANA_DE_LABORAL(grupo), grupo, orden: n * 10 }],
      origen: 'esqueleto/laboral.ts',
    }
  })
}

/** Las entradas generadas de las listas que el mapa lee sin poseer. */
export const PANTALLAS_LEIDAS: readonly Pantalla[] = [...laboral(), ...crm(), ...renta()]

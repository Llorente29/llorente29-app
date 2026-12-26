// src/modules/conta/nucleo/MarcoSegun.tsx
//
// K02 · El que elige el marco de cada pantalla (module.tsx, `enMarco`): con el
// interruptor `conta_nucleo` de la cuenta encendido y en el ordenador, el del
// núcleo; si no, el de hoy, tal cual (decisión 2 de Julio, 17/11). Es el mismo
// componente en todas las rutas, así que React lo conserva al cambiar de
// pantalla (como conserva hoy el Marco): el marco no se monta de nuevo.
//
// K03 · Dentro de una pestaña de trabajo del núcleo (que vuelve a pintar la
// ruta entera, con su `enMarco`), ya hay marco: solo la pantalla.
//
// Paso 2 de Sumied (20/12) · Con `sumied_cinta` encendido en la cuenta y en el ordenador, el de la cinta (cinta360/MarcoCinta),
// por delante del núcleo; con `?piel=siempre`, el de siempre con el botón para volver (comparar).
//
// Paso 2 de Sumied (20/12) · Con `sumied_barra` encendido en la cuenta y en el ordenador, el de la barra clara
// (barra/MarcoBarra, el sistema «El despacho que se hace solo»), por delante de la cinta y del núcleo; con `?piel=siempre`,
// el de siempre con el botón para volver. Apagado (de fábrica), esto no cambia nada.
//
// E7a · Los dos marcos van dentro de «Selección de empresa» (seleccion/SeleccionEmpresa.tsx): la ventana, su Ctrl E y la
// lista que comparte con Despacho › Empresas.

import type { ReactNode } from 'react'
import { useIsMobile } from '@/shell/useIsMobile'
import { Marco } from '@/modules/conta/marco/Marco'
import { usePestana } from '@/modules/conta/diseno/plantillas/pestana'
import { cualMarco, useNucleoEncendido } from './interruptor'
import { MarcoNucleo } from './MarcoNucleo'
import { ConPiel } from '@/modules/conta/piel/Piel'
import { FueraDeLaPiel } from '@/modules/conta/piel/useAspecto'
import { SeleccionEmpresaProveedor } from '@/modules/conta/seleccion/SeleccionEmpresa'
import { MarcoCinta } from '@/modules/conta/cinta360/MarcoCinta'
import { VolverALaCinta } from '@/modules/conta/cinta360/VolverALaCinta'
import { usePiel } from '@/modules/conta/cinta360/interruptor'
import { MarcoBarra } from '@/modules/conta/barra/MarcoBarra'
import { VolverALaBarra } from '@/modules/conta/barra/VolverALaBarra'
import { usePielBarra } from '@/modules/conta/barra/interruptor'
import { MarcoMenu } from '@/modules/conta/menu/MarcoMenu'
import { useMenuNuevo } from '@/modules/conta/menu/preferencias'

export function MarcoSegun({ children, sinPregunta = false }: { children: ReactNode; sinPregunta?: boolean }) {
  const enPestana = usePestana() !== null
  const movil = useIsMobile()
  const encendido = useNucleoEncendido()
  const piel = usePiel()
  const barra = usePielBarra()
  const menuNuevo = useMenuNuevo()
  if (enPestana) return <>{children}</>
  // 26/12 · El menú nuevo, por persona (menu/): en el ordenador, la tableta y el móvil, por delante de todos.
  if (menuNuevo) return <MarcoMenu>{children}</MarcoMenu>
  if (barra === 'barra') return <MarcoBarra>{children}</MarcoBarra>
  if (piel === 'cinta') return <MarcoCinta>{children}</MarcoCinta>
  const nucleo = cualMarco({ encendido, movil }) === 'nucleo'
  // D1 · Con el núcleo, la piel nueva si esta persona la lleva (interruptor «aspecto nuevo», por persona); si no, nada cambia.
  // D6 · Sin el núcleo (o en el móvil), el marco de siempre y, dentro, el aspecto de siempre (FueraDeLaPiel).
  // E7a · Los dos marcos, con «Selección de empresa» (Ctrl E y el botón de las dos flechas); un despacho la ve al entrar en el del núcleo.
  return (
    <SeleccionEmpresaProveedor alEntrar={nucleo}>
      {nucleo
        ? <ConPiel><MarcoNucleo sinPregunta={sinPregunta}>{children}</MarcoNucleo></ConPiel>
        // D6 · En el marco de siempre no hay piel: sus pantallas, con el aspecto de siempre (aunque la persona lleve el nuevo).
        : <FueraDeLaPiel.Provider value={true}><Marco sinPregunta={sinPregunta}>{children}</Marco></FueraDeLaPiel.Provider>}
      {barra === 'comparando' ? <VolverALaBarra /> : piel === 'comparando' && <VolverALaCinta />}
    </SeleccionEmpresaProveedor>
  )
}

// src/modules/conta/nucleo/Modulos.tsx
//
// K02 · Los módulos, a la izquierda (maqueta nucleo_1): Contabilidad,
// Facturación, Impuestos, Personal y Despacho.
//
// K13r (maqueta 17d, aprobada por Julio el 05/12): la barra de ERP10, con los colores de Sumied. Cada módulo, un círculo
// con su letra y su nombre de ERP10 debajo: A Administración, D Despacho, L Laboral, C Contabilidad, F Facturación,
// O Obligaciones y S Servicios. El elegido, relleno de azul; los de Sumied, en claro con el borde azul. Los que no tienen
// módulo en Sumied (A y S) o que esta empresa no tiene, como en ERP10 pero apagados (opción A de Julio). Sin «Plegar»:
// ERP10 no lo tiene. El botón dice también el nombre de Sumied (Contabilidad, Facturación, Impuestos, Personal…).

import { LETRAS, type IdModulo, type Modulo } from './mapa'

export function Modulos({ modulos, elegido, elegir }: {
  modulos: Modulo[]
  elegido: IdModulo
  elegir: (m: Modulo) => void
}) {
  return (
    <nav className="k-modulos" aria-label="Módulos">
      <ul className="k-modulos-lista">
        {LETRAS.map((x) => {
          const m = x.modulo ? modulos.find((y) => y.id === x.modulo) ?? null : null
          // CRM07 · Lo que no es de ERP10 (el CRM) no sale apagado: o lo tiene, o no está.
          if (x.soloSiSale && !m) return null
          const nombre = m && m.etiqueta !== x.nombre ? `${x.nombre} · ${m.etiqueta}` : x.nombre
          return (
            <li key={x.letra}>
              <button type="button" className="k-modulo" aria-current={m && m.id === elegido ? 'true' : undefined} disabled={!m}
                aria-label={m ? m.etiqueta : `${x.nombre}: aún no está en Sumied`} title={m ? nombre : `${x.nombre}: aún no está en Sumied`} data-letra={x.letra}
                onClick={() => m && elegir(m)}>
                <span className="k-modulo-icono" aria-hidden="true">{x.letra}</span>
                <span className="k-modulo-nombre" aria-hidden="true">{x.nombre}</span>
              </button>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}

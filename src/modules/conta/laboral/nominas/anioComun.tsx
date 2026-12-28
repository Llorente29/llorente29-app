// src/modules/conta/laboral/nominas/anioComun.tsx
//
// ASP6c · Lo que comparten las pantallas del año: la lectura, la tabla ancha (todas las columnas a la vista; si no caben, se desplaza y la primera
// se queda) y la cuenta de arriba. La tabla es la del informe de Sumied.

import type { ReactNode } from 'react'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { useLeer } from '@/modules/conta/libros/contexto'
import { Boton, Tarjeta } from '@/modules/conta/diseno'
import { FiltroSelector } from '@/modules/conta/diseno/plantillas'
import { Cuenta, DePrueba, Pagina } from './comun'
import { leerNominasDelAnio } from './nominasService'
import type { DelRecibo, Mes, Totales, VistaMes } from './nominas'
import { aniosQueHay } from './anio'
import type { FilaAncha } from './anioVista'
import './nominas.css'

export interface Anio { empresa: { id: string; nombre: string }; anio: number; hoy: Mes; meses: VistaMes[]; del: Map<string, DelRecibo> }

/** Lee el año de la empresa abierta y pinta lo que toque mientras no está. */
export function DelAnio({ titulo, prueba, anio, hoy, children }: { titulo: string; prueba: string; anio: number; hoy: Mes; children: (a: Anio) => ReactNode }) {
  const { activa } = useEmpresas()
  const lectura = useLeer(activa ? () => leerNominasDelAnio(activa.id, anio) : null, `${activa?.id}:${anio}:nom-anio`)
  const marco = (apoyo: string, dentro?: ReactNode) => <Pagina titulo={titulo} frase={apoyo} prueba={prueba}>{dentro}</Pagina>
  if (!activa) return marco('Elige una empresa para ver sus nóminas.')
  if (lectura.error) return marco('No se han podido leer.', <Tarjeta><p role="alert">{lectura.error}</p><div><Boton onClick={lectura.recargar}>Volver a intentar</Boton></div></Tarjeta>)
  if (lectura.datos === null) return marco('Cargando…', <Tarjeta><p role="status">Leyendo las nóminas de cada mes…</p></Tarjeta>)
  if (lectura.datos === false) return marco('Las nóminas son para quien administra la cuenta o lleva Laboral en esta empresa.')
  return <>{children({ empresa: activa, anio, hoy, ...lectura.datos })}</>
}

export function SelectorAnio({ anio, hoy, pon }: { anio: number; hoy: Mes; pon: (c: Record<string, string>) => void }) {
  return <FiltroSelector etiqueta="Año" valor={String(anio)} alCambiar={(v) => pon({ anio: v })} opciones={aniosQueHay(hoy).map((a) => ({ valor: String(a), texto: String(a) }))} />
}

/** Solo si algún mes calculado no es el oficial. */
export function PruebaDelAnio({ meses }: { meses: readonly VistaMes[] }) {
  return <DePrueba oficial={meses.filter((v) => v.calculados > 0).every((v) => v.oficial)} />
}

/** Devengado − Seguridad Social − IRPF (− otros) = líquido. */
export function CuentaDeArriba({ t, liquido }: { t: Totales; liquido: string }) {
  return (
    <Tarjeta>
      <div data-prueba="nom-anio-cuenta">
        <Cuenta etiqueta="Del devengado al líquido" filas={[
          { texto: 'Devengado', importe: t.devengado },
          { texto: 'Seguridad Social', importe: t.ss_trabajador, resta: true },
          { texto: 'IRPF', importe: t.irpf, resta: true },
          ...(t.otros ? [{ texto: 'Otros descuentos', importe: t.otros, resta: true }] : []),
          { texto: liquido, importe: t.liquido, total: true },
        ]} />
      </div>
    </Tarjeta>
  )
}

export function TablaAncha({ etiqueta, concepto, columnas, filas }: { etiqueta: string; concepto: string; columnas: readonly string[]; filas: readonly FilaAncha[] }) {
  return (
    <div className="s-informe-caja lab-nom-ancha" tabIndex={0} role="region" aria-label={etiqueta}>
      <table className="s-informe">
        <thead><tr><th scope="col">{concepto}</th>{columnas.map((c, i) => <th key={i} scope="col" className="lab-nom-cifras">{c}</th>)}</tr></thead>
        <tbody>
          {filas.map((f) => (f.clase === 'grupo'
            ? <tr key={f.clave} data-grupo><th scope="rowgroup" colSpan={columnas.length + 1}>{f.texto}</th></tr>
            : (
              <tr key={f.clave} data-fila={f.clave} data-total={f.clase === 'suma' || undefined}>
                <th scope="row">{f.texto}</th>
                {f.celdas.map((c, i) => <td key={i} className="lab-nom-cifras">{c}</td>)}
              </tr>
            )))}
        </tbody>
      </table>
    </div>
  )
}

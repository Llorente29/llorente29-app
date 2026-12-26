// src/modules/conta/libros/CuadreErp10.tsx
//
// CN4 · «Cuadre con ERP10» (Libros › Cierre, junto a «Salida a ERP10»). Lo que el cuadre de cada noche
// (conta-erp10-cuadre) ha encontrado entre Sumied y ERP10, REGLA 1: sin tolerancia y sin botón de aceptar o de ocultar.
//   · Vista del despacho: todas las empresas con la salida a ERP10 encendida, con su última noche y sus diferencias.
//   · Detalle de la empresa elegida: la última pasada, «Cuadrar ahora», las diferencias abiertas por gravedad
//     (la regla 7: ordenan, no esconden) y las resueltas de los últimos 30 días.
//   · CN5b · De una sociedad, además: las cuentas cuyo saldo no es igual, con los asientos de los que viene, y lo que espera a pasar a
//     ERP10 con su porqué. Ninguno de los dos se cuenta como diferencia: los saldos son la consecuencia de las de arriba.
//   · «Cuadrar ahora» confirma con lo que ha comprobado (regla 8).

import { Fragment, useMemo, useState } from 'react'
import { Migas } from '@/modules/conta/proveedor/piezas'
import { Chip, ErrorConReintento, Guardado, Hueso, Vacio } from '@/modules/conta/ui/piezas'
import { useLeer } from '@/modules/conta/libros/contexto'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { cuadrarAhora, leerCuadre, leerDetalleSociedad, leerEmpresasDelCuadre, type EmpresaDelCuadre } from '@/modules/conta/services/cuadreErp10Service'
import {
  agruparEsperas, agruparPorGravedad, dondeSeCorrige, estadoDelCuadre, fraseDeLaEmpresa, GRAVEDAD, nombreDeCampo, nombreDeLibro, periodoEnPalabras, tonoDelEstado, TEXTO_ESTADO, valorEnPalabras, euros,
  type CuadreEmpresa, type DiferenciaVista, type EstadoCuadre, type FilaDetalleSociedad,
} from '@/modules/conta/erp10/cuadreVista'
import { diaYHora } from '@/lib/fechas'

const ddmm = (f: string) => `${f.slice(8, 10)}/${f.slice(5, 7)}/${f.slice(0, 4)}`

function ChipEstado({ estado }: { estado: EstadoCuadre | null }) {
  const t = tonoDelEstado(estado)
  if (t === 'nada') return <Chip>Sin cuadrar aún</Chip>
  const clase = t === 'ok' ? 'cx-chip cx-chip-ia' : t === 'mal' ? 'cx-chip cx-chip-rojo' : 'cx-chip cx-chip-ambar'
  return <span className={clase}>{TEXTO_ESTADO[estado as EstadoCuadre]}</span>
}

function FilaDespacho({ e, elegida, alElegir }: { e: EmpresaDelCuadre; elegida: boolean; alElegir: () => void }) {
  const { datos, error } = useLeer(() => leerCuadre(e.companyId), `cuadre-${e.companyId}`)
  const p = datos?.ultima ?? null
  return (
    <tr aria-current={elegida ? 'true' : undefined} style={elegida ? { background: 'var(--cx-verde-suave)' } : undefined}>
      <td data-titulo="Empresa"><button type="button" className="cx-enlace" onClick={alElegir}>{e.nombre}</button></td>
      <td data-titulo="Estado">{error ? <span className="cxl-apoyo">No se ha podido leer</span> : !datos ? <Hueso ancho={90} /> : <ChipEstado estado={estadoDelCuadre(datos)} />}</td>
      <td className="cxl-der" data-titulo="Diferencias">{datos ? datos.abiertas.length : '…'}</td>
      <td data-titulo="Última noche">{p ? <>{ddmm(p.noche)}<span className="cxl-apoyo"> · {p.origen === 'ahora' ? 'a mano' : 'de noche'}</span></> : <span className="cxl-apoyo">—</span>}</td>
    </tr>
  )
}

function TablaDiferencias({ filas }: { filas: DiferenciaVista[] }) {
  return (
    <table className="cxl-tabla cxl-apilada" aria-label="Diferencias">
      <thead><tr><th>Dónde</th><th>Qué</th><th className="cxl-der">Sumied</th><th className="cxl-der">ERP10</th><th className="cxl-der">Diferencia</th><th>Se corrige</th></tr></thead>
      <tbody>
        {filas.map((d) => (
          <tr key={d.clave}>
            <td data-titulo="Dónde">{nombreDeLibro(d.libro)} · {periodoEnPalabras(d)}{d.factura ? <> · <strong>{d.factura}</strong></> : d.numero ? ` · n.º ${d.numero}` : ''}{d.presentado ? <> <Chip tono="ambar">presentado</Chip></> : null}</td>
            <td data-titulo="Qué">{nombreDeCampo(d.campo, d.libro)}{d.detalle ? <span className="cxl-apoyo"> · {d.detalle}</span> : null}<span className="cxl-apoyo"> · desde {ddmm(d.vista_desde)}</span></td>
            <td className="cxl-der" data-titulo="Sumied">{valorEnPalabras(d.valor_sumied, d.campo, d.nivel)}</td>
            <td className="cxl-der" data-titulo="ERP10">{valorEnPalabras(d.valor_erp10, d.campo, d.nivel)}</td>
            <td className="cxl-der" data-titulo="Diferencia">{d.diferencia == null ? '—' : euros(d.diferencia)}</td>
            <td data-titulo="Se corrige">{dondeSeCorrige(d)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function SaldosDistintos({ filas }: { filas: FilaDetalleSociedad[] }) {
  const cuentas = new Set(filas.map((f) => f.cuenta)).size
  return (
    <>
      <div><strong>Saldos que no son iguales</strong> <span className="cxl-apoyo">· {cuentas === 1 ? '1 cuenta' : `${cuentas} cuentas`} · No son diferencias aparte: vienen de los documentos que no cuadran. Al arreglarlos, el saldo se iguala solo.</span></div>
      <table className="cxl-tabla cxl-apilada" aria-label="Saldos que no son iguales">
        <thead><tr><th>Cuenta</th><th className="cxl-der">Sumied</th><th className="cxl-der">ERP10</th><th className="cxl-der">Diferencia</th><th>De qué asientos viene</th></tr></thead>
        <tbody>
          {filas.map((f) => (
            <tr key={`${f.ejercicio}-${f.orden}`}>
              <td data-titulo="Cuenta"><strong>{f.cuenta || 'sin cuenta'}</strong>{f.que ? ` ${f.que}` : ''}<span className="cxl-apoyo"> · {f.ejercicio}</span></td>
              <td className="cxl-der" data-titulo="Sumied">{euros(f.sumied ?? 0)}</td>
              <td className="cxl-der" data-titulo="ERP10">{euros(f.erp10 ?? 0)}</td>
              <td className="cxl-der" data-titulo="Diferencia">{euros((f.sumied ?? 0) - (f.erp10 ?? 0))}</td>
              <td data-titulo="De qué asientos viene">{f.motivo}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  )
}

function Esperan({ filas }: { filas: FilaDetalleSociedad[] }) {
  return (
    <>
      <div><strong>Esperan a pasar a ERP10</strong> <span className="cxl-apoyo">· {filas.length} · No son diferencias: están en Sumied y se sabe por qué no han pasado todavía.</span></div>
      {agruparEsperas(filas).map((g) => (
        <details key={g.motivo}>
          <summary>{g.motivo} <span className="cxl-apoyo">· {g.filas.length} · {euros(g.total)}</span></summary>
          <table className="cxl-tabla cxl-apilada" aria-label={g.motivo}>
            <thead><tr><th>Fecha</th><th>Qué</th><th className="cxl-der">Importe</th></tr></thead>
            <tbody>
              {g.filas.map((f) => (
                <tr key={`${f.ejercicio}-${f.orden}`}>
                  <td data-titulo="Fecha">{f.fecha ? ddmm(f.fecha) : '—'}</td><td data-titulo="Qué">{f.que}</td><td className="cxl-der" data-titulo="Importe">{euros(f.sumied ?? 0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      ))}
    </>
  )
}

/** CN5b · De una sociedad, los saldos y lo que espera, de su última pasada. */
function SaldosYEsperas({ companyId, pasada }: { companyId: string; pasada: string }) {
  const { datos, error, recargar } = useLeer(() => leerDetalleSociedad(companyId), `cuadre-detalle-sociedad-${companyId}-${pasada}`)
  if (error) return <ErrorConReintento mensaje={error} reintentar={recargar} />
  if (!datos) return <Hueso alto={60} />
  const saldos = datos.filter((f) => f.tipo === 'saldo'), esperan = datos.filter((f) => f.tipo === 'espera')
  return <>{saldos.length ? <SaldosDistintos filas={saldos} /> : null}{esperan.length ? <Esperan filas={esperan} /> : null}</>
}

function Detalle({ e, datos, recargar }: { e: EmpresaDelCuadre; datos: CuadreEmpresa; recargar: () => void }) {
  const [ocupado, setOcupado] = useState(false)
  const [hecho, setHecho] = useState<string | null>(null)
  const [fallo, setFallo] = useState<string | null>(null)
  const [va, setVa] = useState<string | null>(null)
  const grupos = useMemo(() => agruparPorGravedad(datos.abiertas), [datos.abiertas])
  const p = datos.ultima

  async function ahora() {
    setOcupado(true); setHecho(null); setFallo(null)
    try { setHecho(await cuadrarAhora(e, (hechos, total) => setVa(`Leyendo ERP10: ${hechos} de ${total} partes`))); recargar() } catch (x) { setFallo(x instanceof Error ? x.message : String(x)) } finally { setOcupado(false); setVa(null) }
  }

  return (
    <div className="cx-tarjeta" style={{ padding: 16, display: 'grid', gap: 12 }} aria-label={`Cuadre de ${e.nombre}`}>
      <div className="cxl-seccion">
        <div>
          <h3 style={{ margin: 0 }}>{e.nombre}</h3>
          <p className="cxl-apoyo" style={{ margin: 0 }}>
            {fraseDeLaEmpresa(datos)}{p?.terminado_en ? <> Última pasada: {diaYHora(p.terminado_en)}.</> : null}
          </p>
        </div>
        <div className="cxl-herramientas">
          <ChipEstado estado={estadoDelCuadre(datos)} />
          <button type="button" className="cx-boton" disabled={ocupado} onClick={() => { void ahora() }}>{ocupado ? 'Cuadrando…' : 'Cuadrar ahora'}</button>
        </div>
      </div>
      {va ? <p className="cxl-apoyo" role="status" style={{ margin: 0 }}>{va}. {e.sociedad ? 'Tarda desde un minuto, si tiene pocos asientos, hasta un cuarto de hora o más' : 'Tarda unos minutos'}: no cierres esta pantalla.</p> : null}
      <Guardado texto={hecho} />
      {fallo ? <div role="alert" className="cx-error">{fallo}</div> : null}

      {datos.abiertas.length === 0 ? (
        <Vacio titulo={p?.estado === 'no_se_pudo' ? 'No se ha podido comparar' : p ? 'Sin diferencias abiertas' : 'Todavía no hay nada que enseñar'}
          explicacion={p?.estado === 'no_se_pudo' ? 'La última pasada no terminó, así que no se sabe si es igual a ERP10. Esta noche se vuelve a intentar, o pulsa «Cuadrar ahora».' : p ? (e.sociedad ? `${p.recuentos['factura.antes'] ? 'Las facturas que se comparan una a una' : 'Las facturas'}, los cobros, los asientos y los saldos de Sumied son iguales, céntimo a céntimo, a los de ERP10.` : 'Lo que hay en Sumied es igual, céntimo a céntimo, a lo que hay en ERP10.') : 'Todavía no se ha cuadrado: se cuadra por la noche, por turno, o pulsa «Cuadrar ahora».'} />
      ) : grupos.map((g) => (
        <Fragment key={g.gravedad}>
          <div><strong>{GRAVEDAD[g.gravedad].titulo}</strong> <span className="cxl-apoyo">· {g.filas.length} · {GRAVEDAD[g.gravedad].apoyo}</span></div>
          <TablaDiferencias filas={g.filas} />
        </Fragment>
      ))}

      {e.sociedad && p ? <SaldosYEsperas companyId={e.companyId} pasada={p.id} /> : null}

      {datos.resueltas.length > 0 ? (
        <details>
          <summary>Resueltas en los últimos 30 días ({datos.resueltas.length})</summary>
          <TablaDiferencias filas={datos.resueltas} />
        </details>
      ) : null}
      <p className="cxl-pie">No hay botón de «aceptar» ni de «ocultar»: una diferencia solo se va cuando se arregla el lado que falla. Aquí solo hay recuentos y cifras de lo que está en Sumied y en ERP10.</p>
    </div>
  )
}

export function CuadreErp10() {
  // Sin useLibros: el cuadre no es de un ejercicio, así que sale también en estimación (sin ejercicio de plan contable).
  const { accountId } = useCuentaConta()
  const { activa } = useEmpresas()
  const [elegida, setElegida] = useState<string | null>(null)
  const empresas = useLeer(() => leerEmpresasDelCuadre(accountId ?? ""), `cuadre-empresas-${accountId}`)
  const lista = empresas.datos
  const e = lista?.find((x) => x.companyId === (elegida ?? activa?.id)) ?? lista?.[0] ?? null
  const detalle = useLeer(e ? () => leerCuadre(e.companyId) : null, `cuadre-detalle-${e?.companyId ?? ''}`)

  return (
    <section className="cxl-pagina" aria-label="Cuadre con ERP10">
      <div className="cxl-seccion">
        <div><Migas migas={[{ etiqueta: 'Libros' }, { etiqueta: 'Cierre' }]} /><h2>Cuadre con ERP10</h2></div>
      </div>
      <p className="cxl-apoyo">Cada noche, de 00:00 a 06:55, Sumied compara con ERP10 los libros y los modelos 303 y 130 de los autónomos (de los que van en módulos, solo los libros), y de las sociedades, las facturas, los cobros y pagos, los demás asientos y el saldo de cada cuenta. Si no caben todas en una noche, van por turno: primero la que lleva más sin cuadrar. Aquí se ve qué empresa cuadra y qué no.</p>
      {empresas.error ? <ErrorConReintento mensaje={empresas.error} reintentar={empresas.recargar} /> : !lista ? <Hueso alto={80} /> : lista.length === 0 ? (
        <Vacio titulo="Ninguna empresa tiene la salida a ERP10 encendida" explicacion="El cuadre solo mira las empresas con la salida encendida (Ajustes › Ejercicio)." />
      ) : (
        <>
          <table className="cxl-tabla cxl-apilada" aria-label="Empresas del cuadre">
            <thead><tr><th>Empresa</th><th>Estado</th><th className="cxl-der">Diferencias</th><th>Última noche</th></tr></thead>
            <tbody>{lista.map((x) => <FilaDespacho key={x.companyId} e={x} elegida={x.companyId === e?.companyId} alElegir={() => setElegida(x.companyId)} />)}</tbody>
          </table>
          {e ? (detalle.error ? <ErrorConReintento mensaje={detalle.error} reintentar={detalle.recargar} />
            : detalle.datos ? <Detalle key={e.companyId} e={e} datos={detalle.datos} recargar={detalle.recargar} /> : <Hueso alto={120} />) : null}
        </>
      )}
    </section>
  )
}

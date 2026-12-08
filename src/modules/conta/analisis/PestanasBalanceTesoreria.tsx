// src/modules/conta/analisis/PestanasBalanceTesoreria.tsx
//
// E6b y E6t · Las pestañas «Balance y ratios» y «Tesorería» de Análisis (maqueta E6, estados b y c, aprobadas por Julio
// el 07/12). En su fichero, para que AnalisisPage solo las nombre.
//
//   · Balance y ratios: el balance a fin de mes frente a la misma fecha del año anterior (de conta_informe_cliente, lo
//     que ya lee Análisis) y los diez ratios de la maqueta con su punto de color frente a la referencia (por defecto: el
//     despacho aún no puede fijar la suya). «Bancos y caja» abre el mayor de las 57.
//   · Tesorería: la de hoy (no cambia con el periodo), de conta_tesoreria_prevision: lo que hay en los bancos según su
//     último extracto, lo que entra y sale en 90 días, el saldo previsto semana a semana con el punto más bajo, y las 6
//     salidas más grandes. Un clic en una salida abre el mayor de su cuenta.

import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { XCircle } from 'lucide-react'
import { CONTA, rutaConta } from '@/config/navegacion'
import { TEXTO_PUNTO, cifra } from '@/modules/conta/lib/analisis'
import { enPalabras, filasBalance, filasRatios, puntoRatio, textoRatio, type FilaRatio } from '@/modules/conta/lib/balanceRatios'
import { barrasSaldo, ddmm, fraseMinimo, loQueViene, motivoCorto, prevision, textoSalida, type Tesoreria } from '@/modules/conta/lib/tesoreria'
import type { InformeCliente } from '@/modules/conta/lib/informeCliente'
import { leerTesoreria } from '@/modules/conta/services/tesoreriaService'
import './balanceTesoreria.css'

function useMayor() {
  const navegar = useNavigate()
  return (cuenta: string, ejercicio: string) => navegar(`${rutaConta(`${CONTA.rutas.libros}/mayor/libro-mayor`)}?cuenta=${encodeURIComponent(cuenta)}&ejercicio=${ejercicio}`)
}

// ── Balance y ratios ────────────────────────────────────────────────────────────────────────────────────────────────────

function CeldaRatio({ f, corte }: { f: FilaRatio; corte: 'actual' | 'anterior' }) {
  const x = f[corte]
  if (x.valor === null) return <td title={x.motivo ?? undefined}><span className="an-gris">—</span></td>
  const p = corte === 'actual' ? puntoRatio(x.valor, f.referencia) : null
  return (
    <td data-neg={x.valor < 0 ? 'si' : undefined}>
      {textoRatio(x.valor, f.unidad, f.id)}
      {p && <span className="an-sem" data-punto={p} role="img" aria-label={TEXTO_PUNTO[p]} title={TEXTO_PUNTO[p]} />}
    </td>
  )
}

export function BalanceYRatios({ inf }: { inf: InformeCliente }) {
  const mayor = useMayor()
  const anio = inf.mes.slice(0, 4)
  const anioAnt = inf.periodos.anioAnterior.desde.slice(0, 4)
  const hasta = inf.periodos.mes.hasta
  const filas = filasBalance(inf)
  const ratios = filasRatios(inf)
  const palabras = enPalabras(ratios)
  const importe = (v: number, cuenta: string | null, texto: string, ejercicio: string) => {
    const t = Math.round(v * 100) === 0 ? '' : cifra(v)
    if (!cuenta || !t) return t
    return <button type="button" className="an-cifra" title={`Abrir el mayor de ${texto.toLowerCase()} (${cuenta})`} onClick={() => mayor(cuenta, ejercicio)}>{t}</button>
  }

  return (
    <div className="an-fila an-fila-mitad">
      <section className="an-caja an-caja-pyg" aria-label="Balance de situación">
        <table className="an-pyg an-bal" aria-label="Balance de situación">
          <thead><tr><th scope="col">Balance a {ddmm(hasta)}</th><th scope="col">{anio}</th><th scope="col">{anioAnt}</th></tr></thead>
          <tbody>
            {filas.map((f) => (
              <tr key={f.codigo} data-clase={f.clase === 'masa' ? 'total' : f.clase === 'total' ? 'resultado' : 'linea'}>
                <td>{f.texto}</td>
                <td data-neg={f.actual < 0 ? 'si' : undefined}>{importe(f.actual, f.cuenta, f.texto, anio) || (f.clase === 'parte' ? '' : '0,00')}</td>
                <td data-neg={f.anterior < 0 ? 'si' : undefined}>{importe(f.anterior, f.cuenta, f.texto, anioAnt) || (f.clase === 'parte' ? '' : '0,00')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="an-caja" aria-label="Ratios">
        <h3>Ratios<small>el punto compara con la referencia</small></h3>
        <table className="an-rat an-ratios" aria-label="Ratios">
          <thead><tr><th scope="col"><span className="an-oculto">Ratio</span></th><th scope="col">{anio}</th><th scope="col">{anioAnt}</th><th scope="col">Referencia</th></tr></thead>
          <tbody>
            {ratios.map((f) => (
              <tr key={f.id}>
                <td title={f.ayuda}>{f.texto}</td>
                <CeldaRatio f={f} corte="actual" />
                <CeldaRatio f={f} corte="anterior" />
                <td className="an-ref">{f.referencia?.texto ?? (f.id === 'fondoManiobra' ? 'positivo' : '')}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {palabras && <div className="an-dentro an-palabras"><span className="an-nota">{palabras}</span></div>}
      </section>
    </div>
  )
}

// ── Tesorería ───────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Lee la tesorería de hoy de la empresa (una vez por empresa y día; cambiar de pestaña no vuelve a leer). */
export function PestanaTesoreria({ empresa, hoy }: { empresa: string; hoy: string }) {
  const clave = `${empresa}|${hoy}`
  const [r, setR] = useState<{ clave: string; datos: Tesoreria | null; error: string | null }>({ clave: '', datos: null, error: null })
  const [vuelta, setVuelta] = useState(0)
  useEffect(() => {
    let vivo = true
    leerTesoreria(empresa, hoy).then(
      (datos) => { if (vivo) setR({ clave, datos, error: null }) },
      (e: unknown) => { if (vivo) setR({ clave, datos: null, error: e instanceof Error ? e.message : String(e) }) },
    )
    return () => { vivo = false }
  }, [empresa, hoy, clave, vuelta])
  if (r.clave !== clave) return <p className="an-vacio" role="status">Leyendo los bancos y lo que viene…</p>
  if (r.error || !r.datos) {
    return (
      <div className="an-error" role="alert">
        <XCircle aria-hidden="true" />
        <span><b>No se ha podido leer la tesorería.</b> {r.error}</span>
        <button type="button" className="an-btn" onClick={() => setVuelta((v) => v + 1)}>Volver a leer</button>
      </div>
    )
  }
  return <PantallaTesoreria t={r.datos} />
}

/** Lo que se ve, sin leer nada (se prueba pintado). */
export function PantallaTesoreria({ t }: { t: Tesoreria }) {
  const mayor = useMayor()
  const p = prevision(t)
  const barras = barrasSaldo(p, t.hoy)
  const viene = loQueViene(t)
  const frase = fraseMinimo(p)
  const hayNeg = barras.some((b) => b.negativa && b.alto > 0)
  const hayPos = barras.some((b) => !b.negativa && b.alto > 0)
  const alto = 84
  const por = [...new Set(p.minimo.porque.map(motivoCorto))].slice(0, 2)
  const ctas = p.bancos.conExtracto
  const sinExtracto = p.bancos.sinExtracto.length ? ` · sin extracto: ${p.bancos.sinExtracto.join(', ')}` : ''
  const ritmo = `al ritmo de las últimas ${t.ritmo.semanas} semanas (${cifra(t.ritmo.entradas, 0)} € de entradas y ${cifra(t.ritmo.salidas, 0)} € de salidas por semana)`

  return (
    <>
      <div className="an-kpi" role="list" aria-label="Tesorería de hoy">
        <div role="listitem" data-tono={p.bancos.saldo < 0 ? 'mal' : undefined} title={p.bancos.desde ? `Saldo del último extracto de cada banco; el más antiguo, del ${ddmm(p.bancos.desde)}${sinExtracto}` : undefined}>
          <span>En bancos hoy</span><b>{cifra(p.bancos.saldo)}</b>
          <small>{ctas === 1 ? '1 cuenta' : `${ctas} cuentas`}{p.bancos.desde ? ` · extractos hasta ${ddmm(p.bancos.desde)}` : ''}</small>
        </div>
        <div role="listitem" title={`Lo que entra en el banco ${ritmo}`}>
          <span>Entra en {p.dias} días</span><b>{cifra(p.entra, 0)}</b><small>ventas previstas y cobros</small>
        </div>
        <div role="listitem" title="Proveedores y gastos del día a día al ritmo de las últimas semanas, más nóminas, seguros sociales, impuestos, préstamos y alquileres en su fecha">
          <span>Sale en {p.dias} días</span><b>{cifra(p.sale, 0)}</b><small>proveedores, nóminas, impuestos</small>
        </div>
        <div role="listitem" data-tono={p.minimo.saldo < 0 ? 'mal' : 'vigilar'}>
          <span>Mínimo previsto</span><b>{cifra(p.minimo.saldo, 0)}</b>
          <small>el {ddmm(p.minimo.fecha)}{por.length ? `, por ${por.join(' y ')}` : ''}</small>
        </div>
      </div>

      <div className="an-fila">
        <section className="an-caja" aria-label="Saldo previsto día a día">
          <h3>Saldo previsto día a día<small>próximos {p.dias} días</small></h3>
          <div className="an-dentro">
            <div className="an-evo an-evo-tes" role="img" aria-label={`Saldo previsto: ${barras.map((b) => `${b.etiqueta} ${cifra(b.saldo, 0)}`).join(', ')}`}
              data-neg={hayNeg ? 'si' : undefined} data-pos={hayPos ? 'si' : undefined}>
              {barras.map((b) => (
                <div key={b.fecha} title={`${ddmm(b.fecha)}: ${cifra(b.saldo)} €`}>
                  <div className="an-evo-arriba" style={{ height: hayPos ? alto * (hayNeg ? 0.5 : 1) : 0 }}>{!b.negativa && <i data-actual={b.minima ? 'si' : undefined} style={{ height: `${b.alto * 100}%` }} />}</div>
                  <div className="an-evo-abajo" style={{ height: hayNeg ? alto * (hayPos ? 0.5 : 1) : 0 }}>{b.negativa && <i data-actual={b.minima ? 'si' : undefined} data-neg="si" style={{ height: `${b.alto * 100}%` }} />}</div>
                  <span>{b.etiqueta}</span>
                </div>
              ))}
            </div>
            <span className="an-nota">El punto más bajo es el <b>{frase.dia}</b>{frase.resto}</span>
          </div>
        </section>

        <section className="an-caja" aria-label="Lo que viene">
          <h3>Lo que viene<small>{viene.length === 1 ? 'la salida más grande' : `las ${viene.length} salidas más grandes`}</small></h3>
          {viene.length ? (
            <table className="an-rat an-viene" aria-label="Las salidas más grandes">
              <tbody>
                {viene.map((s) => (
                  <tr key={`${s.fecha}-${s.tipo}-${s.concepto}`}>
                    <td>{textoSalida(s)}{s.estimado && <small className="an-est" title="Estimado con lo apuntado: el importe real puede cambiar"> · estimado</small>}</td>
                    <td>{ddmm(s.fecha)}</td>
                    <td data-neg="si">
                      {s.cuenta
                        ? <button type="button" className="an-cifra" title={`Abrir el mayor de ${s.cuenta}`} onClick={() => mayor(s.cuenta!, t.hoy.slice(0, 4))}>{cifra(s.importe)}</button>
                        : cifra(s.importe)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <p className="an-falta an-margen" role="note">No hay nóminas, impuestos, préstamos ni alquileres con fecha en los próximos {p.dias} días.</p>}
        </section>
      </div>
      <p className="an-nota an-refs">
        Cómo se calcula: lo de hoy es el saldo del último extracto de cada banco{sinExtracto}. Entra y sale {ritmo}, sin traspasos entre cuentas propias; las nóminas, los seguros sociales, el IVA, las retenciones, los préstamos y los alquileres van aparte, en su fecha.
      </p>
    </>
  )
}

// src/modules/conta/administracion/ComprobacionImportada.tsx
//
// IMP2 (13/12) · Al terminar de importar una empresa, lo que ha entrado contra lo que traía el fichero de ERP10, en la
// misma ventana de «Importación empresa» y con su estilo (maqueta 18a1): una frase arriba («Importada: 10 recibidas ·
// 611,60 €, igual que en ERP10…»), los libros por ejercicio y trimestre, los asientos y cada cosa que trae el fichero con lo que
// es y si entra. Lo que no cuadra, en rojo y con su porqué (regla 8); nada se esconde (regla 7).
// IMP4 · Volver a importar no pisa lo que ya se trajo: si en ERP10 cambió, sale aquí con los dos importes y qué hacer.

import { NOMBRE_LIBRO_PANTALLA, euros, textoEstadoTabla, type ComprobacionEmpresa } from './progreso'

export function ComprobacionImportada({ empresa, c }: { empresa: string; c: ComprobacionEmpresa }) {
  return (
    <div className="a01-grupo imp2-comp" data-prueba="imp2-comprobacion" aria-label={`Comprobación de ${empresa}`}>
      <div className="a01-cab">Comprobación con ERP10 · {empresa}</div>
      <p className={c.cuadra ? 'imp2-frase a01-ok' : 'imp2-frase imp2-rojo'} data-prueba="imp2-frase">{c.frase}</p>
      {c.libros && c.libros.lineas.length > 0 && (
        <table className="imp2-tabla" aria-label="Libros: ERP10 contra Sumied">
          <thead><tr><th>Libro</th><th>Ejercicio</th><th>Trim.</th><th className="imp2-num">En ERP10</th><th className="imp2-num">En Sumied</th><th>Estado</th></tr></thead>
          <tbody>
            {c.libros.lineas.map((l) => (
              <tr key={`${l.libro}-${l.ejercicio}-${l.trimestre}`} className={l.cuadra ? undefined : 'imp2-rojo'} data-cuadra={l.cuadra ? 'si' : 'no'}>
                <td>{NOMBRE_LIBRO_PANTALLA[l.libro]}</td><td>{l.ejercicio}</td><td>{l.trimestre ? `${l.trimestre}.º` : '—'}</td>
                <td className="imp2-num">{l.fichero.n} · {euros(l.fichero.total)} €</td>
                <td className="imp2-num">{l.sumied.n} · {euros(l.sumied.total)} €</td>
                <td>
                  {l.cuadra ? 'Igual' : (
                    <ul className="imp2-por">
                      {l.faltan.map((x) => <li key={`f${x.numero}`}>Falta {x.numero} ({euros(x.total)} €): {x.porque}.</li>)}
                      {l.distintos.map((x) => <li key={`d${x.numero}`}>{x.numero}: en ERP10 {euros(x.fichero)} €, en Sumied {euros(x.sumied)} €. Ha cambiado en ERP10 después de traerla y en Sumied no se ha tocado: corrígela a mano en Sumied si la buena es la de ERP10.</li>)}
                    </ul>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {c.asientos && (
        <p className={c.asientos.faltan.length ? 'imp2-linea imp2-rojo' : 'imp2-linea a01-ok'} data-prueba="imp2-asientos">
          Asientos: {c.asientos.sumied} de {c.asientos.fichero} en Sumied{c.asientos.faltan.length ? `. Faltan: ${c.asientos.faltan.slice(0, 10).map((x) => `${x.clave} (${x.porque})`).join('; ')}${c.asientos.faltan.length > 10 ? ` y ${c.asientos.faltan.length - 10} más` : ''}.` : ', igual que en ERP10.'}
        </p>
      )}
      {Object.keys(c.pagosSinAplicar).length > 0 && (
        <p className="imp2-linea imp2-rojo">Pagos de ERP10 que no se han aplicado, porque aún no sabemos a qué documentos van: {Object.values(c.pagosSinAplicar).reduce((a, b) => a + b, 0)}.</p>
      )}
      <table className="imp2-tabla" aria-label="Tablas del fichero">
        <thead><tr><th>Qué trae el fichero</th><th className="imp2-num">Cuántos</th><th>En Sumied</th></tr></thead>
        <tbody>
          {c.tablas.map((t) => (
            <tr key={t.tabla} data-tabla={t.tabla} className={t.rojo ? 'imp2-rojo' : undefined}>
              <td>{t.que}</td><td className="imp2-num">{t.filas}</td><td>{textoEstadoTabla(t)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

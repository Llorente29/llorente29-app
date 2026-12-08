// El día del negocio. Estas pruebas se corren en VARIOS husos a propósito
// (`TZ=... npx vitest`): el código se fija a Europe/Madrid, así que el
// resultado NO puede depender de dónde esté el navegador. Es justo el fallo
// que se coló el 02/09 en las pruebas del 86 — verdes en Madrid, rojas en UTC.

import { describe, it, expect } from 'vitest'
import {
  diaNatural, diasNaturalesEntre, diaDelNegocio, diaEspejo, diaAnterior,
  lunesDeLaSemana, semanasEntre, fechaHoraDelNegocio, diaYHora,
} from '@/lib/fechas'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { lineaEnPrueba } from '@/modules/conta/lib/traer/pantalla'
import { modeloMensajes } from '@/publicas/bitrixPestanaModelo'

describe('diaNatural', () => {
  it('las 23:30 UTC del 1 son ya el día 2 en Madrid', () => {
    expect(diaNatural(new Date('2026-09-01T23:30:00Z'))).toBe('2026-09-02')
  })
  it('las 21:30 UTC del 1 siguen siendo el día 1', () => {
    expect(diaNatural(new Date('2026-09-01T21:30:00Z'))).toBe('2026-09-01')
  })
})

describe('diasNaturalesEntre', () => {
  it('el caso real del 86 en Alcalá: 28/08 12:17 → 02/09 = 5', () => {
    expect(diasNaturalesEntre(
      new Date('2026-08-28T10:17:23Z'), new Date('2026-09-02T08:25:18Z'))).toBe(5)
  })
  it('no depende de la hora: 00:05 y 23:55 del mismo día dan lo mismo', () => {
    const agotado = new Date('2026-08-28T10:17:23Z')
    expect(diasNaturalesEntre(agotado, new Date('2026-09-01T22:05:00Z'))).toBe(5)
    expect(diasNaturalesEntre(agotado, new Date('2026-09-02T21:55:00Z'))).toBe(5)
  })
  it('el cambio de hora de octubre no mete ni quita un día', () => {
    // La madrugada del 25/10/2026 España pasa a horario de invierno.
    expect(diasNaturalesEntre(
      new Date('2026-10-24T10:00:00Z'), new Date('2026-10-26T10:00:00Z'))).toBe(2)
  })
})

describe('diaDelNegocio', () => {
  it('un día normal empieza a las 22:00 UTC del día anterior (verano, UTC+2)', () => {
    const { desde, hasta, ymd } = diaDelNegocio(new Date('2026-09-02T08:25:00Z'))
    expect(ymd).toBe('2026-09-02')
    expect(desde.toISOString()).toBe('2026-09-01T22:00:00.000Z')
    expect(hasta.toISOString()).toBe('2026-09-02T22:00:00.000Z')
  })

  it('en invierno empieza a las 23:00 UTC (UTC+1)', () => {
    const { desde, hasta } = diaDelNegocio(new Date('2026-01-15T10:00:00Z'))
    expect(desde.toISOString()).toBe('2026-01-14T23:00:00.000Z')
    expect(hasta.toISOString()).toBe('2026-01-15T23:00:00.000Z')
  })

  // El día del cambio de hora dura 23 o 25 horas. Sumar «+24 h» lo parte mal.
  it('el día del cambio de hora de octubre dura 25 horas', () => {
    const { desde, hasta, ymd } = diaDelNegocio(new Date('2026-10-25T10:00:00Z'))
    expect(ymd).toBe('2026-10-25')
    expect((hasta.getTime() - desde.getTime()) / 3600_000).toBe(25)
  })

  it('el día del cambio de marzo dura 23 horas', () => {
    const { desde, hasta } = diaDelNegocio(new Date('2026-03-29T10:00:00Z'))
    expect((hasta.getTime() - desde.getTime()) / 3600_000).toBe(23)
  })

  it('el rango no deja huecos: el fin de un día es el principio del siguiente', () => {
    const hoy = diaDelNegocio(new Date('2026-09-02T08:25:00Z'))
    const manana = diaDelNegocio(new Date(hoy.hasta.getTime() + 3600_000))
    expect(manana.desde.getTime()).toBe(hoy.hasta.getTime())
  })
})

describe('diaEspejo y diaAnterior', () => {
  it('el espejo es el MISMO día de la semana, siete días antes', () => {
    // Miércoles 2 de septiembre de 2026.
    expect(diaEspejo(new Date('2026-09-02T08:00:00Z')).ymd).toBe('2026-08-26')
  })
  it('el espejo cruza el cambio de hora sin descuadrarse', () => {
    // 29/10 (invierno) mira al 22/10 (verano).
    expect(diaEspejo(new Date('2026-10-29T10:00:00Z')).ymd).toBe('2026-10-22')
  })
  it('«ayer» es el día natural anterior, no «hace 24 horas»', () => {
    expect(diaAnterior(new Date('2026-09-02T00:30:00Z')).ymd).toBe('2026-09-01')
  })
  it('«ayer» el día siguiente al cambio de hora sigue siendo el día anterior', () => {
    expect(diaAnterior(new Date('2026-10-26T10:00:00Z')).ymd).toBe('2026-10-25')
  })
})

describe('lunesDeLaSemana', () => {
  it('el miércoles 2/09/2026 pertenece a la semana del lunes 31/08', () => {
    expect(lunesDeLaSemana(new Date('2026-09-02T08:00:00Z'))).toBe('2026-08-31')
  })
  it('un lunes es su propio lunes', () => {
    expect(lunesDeLaSemana(new Date('2026-08-31T10:00:00Z'))).toBe('2026-08-31')
  })
  // El domingo cierra la semana, no abre la siguiente: si no, el cuadrante del
  // domingo por la noche sería el de la semana que aún no ha empezado.
  it('el domingo pertenece a la semana que termina', () => {
    expect(lunesDeLaSemana(new Date('2026-09-06T20:00:00Z'))).toBe('2026-08-31')
  })
  it('a las 23:30 UTC del domingo ya es lunes en Madrid: semana nueva', () => {
    expect(lunesDeLaSemana(new Date('2026-09-06T23:30:00Z'))).toBe('2026-09-07')
  })
})

describe('semanasEntre', () => {
  it('el caso real: Carabanchel publicó por última vez la semana del 3/08', () => {
    expect(semanasEntre('2026-08-03', '2026-08-31')).toBe(4)
  })
  it('cruzando el cambio de hora sigue contando semanas enteras', () => {
    expect(semanasEntre('2026-10-19', '2026-11-02')).toBe(2)
  })
})

describe('fechaHoraDelNegocio', () => {
  it('el corte de las 22:43 UTC del 8 es ya la 00:43 del 9 en Madrid', () => {
    // El caso de la regla 4, con el día cambiado además de la hora: pintarlo en
    // UTC diría «corte el 8» de algo que pasó el 9.
    expect(fechaHoraDelNegocio('2026-09-08T22:43:00Z')).toBe('09/09/2026, 00:43')
  })
  it('en invierno el desfase es de una hora, no de dos', () => {
    expect(fechaHoraDelNegocio('2026-01-15T22:43:00Z')).toBe('15/01/2026, 23:43')
  })
  it('sin valor devuelve la reserva que se le pase, no una fecha', () => {
    expect(fechaHoraDelNegocio(null, 'sin conteo cerrado')).toBe('sin conteo cerrado')
    expect(fechaHoraDelNegocio(undefined)).toBe('—')
  })
  it('una cadena que no es fecha se devuelve tal cual: se ve, no se disfraza', () => {
    expect(fechaHoraDelNegocio('mañana')).toBe('mañana')
  })
})

// #1047 y 08/12 · Intl en español, con la hora y sin el año, da el día con UNA cifra aunque se pida «2-digit»
// («8/12, 10:02»): solo del 1 al 9 de cada mes. Un solo formateador para todas las pantallas.
describe('diaYHora: el día y la hora del negocio, siempre con dos cifras', () => {
  it('del 1 al 9 también con dos cifras («08/12», no «8/12»), en la hora de Madrid', () => {
    expect(diaYHora('2026-12-08T09:02:09Z')).toBe('08/12 10:02')
    expect(diaYHora('2026-12-01T08:00:00Z')).toBe('01/12 09:00')
    expect(diaYHora('2026-03-01T00:05:00Z')).toBe('01/03 01:05')
    expect(diaYHora('2026-09-09T22:59:00Z')).toBe('10/09 00:59')
    expect(diaYHora(new Date('2026-07-05T06:30:00Z'))).toBe('05/07 08:30')
    expect(diaYHora('2026-10-31T22:59:00Z')).toBe('31/10 23:59')
  })
  it('a medianoche, 00 (no 24)', () => {
    expect(diaYHora('2026-02-03T23:00:00Z')).toBe('04/02 00:00')
  })
  it('lo dicen así las pantallas que lo usan (traer de ERP10, la pestaña de Bitrix24)', () => {
    expect(lineaEnPrueba('Ana', new Date('2026-12-08T09:02:00Z'), '10 asientos')).toMatch(/^Traído en prueba el 08\/12 a las 10:02 por Ana: /)
    const m = modeloMensajes({ lista: [{ id: 1, de: 'cliente', texto: 'Hola', cuando: '2026-11-03T09:55:00Z' }] })
    expect(m?.lista[0].cuando).toBe('03/11 · 10:55')
  })

  // Que no vuelva: ninguna pantalla arma el día y la hora sin el año con Intl/toLocaleString en español.
  it('ningún otro formateador de día y hora sin el año en src (todos con diaYHora)', () => {
    const malos: string[] = []
    const andar = (d: string) => {
      for (const e of readdirSync(d)) {
        const f = join(d, e)
        if (statSync(f).isDirectory()) andar(f)
        else if (/\.(ts|tsx)$/.test(f) && f !== join('src', 'lib', 'fechas.ts')) {
          readFileSync(f, 'utf8').split('\n').forEach((l, i) => {
            if (/'es-ES'/.test(l) && /day: '2-digit'/.test(l) && /month: '2-digit'/.test(l) && /hour:/.test(l) && !/year:/.test(l)) malos.push(`${f}:${i + 1}`)
          })
        }
      }
    }
    andar('src')
    expect(malos, `formatean el día y la hora a mano: ${malos.join(', ')}. Usa diaYHora de src/lib/fechas.ts.`).toEqual([])
  })
})

// tests/conta/fix2/fix2.test.ts
//
// FIX2 · Lo que salió al importar a la autónoma, con filas INVENTADAS de la misma forma que el fichero (T11: el fichero de la
// autónoma no viene al repositorio; la regla 31 se pasa en local contra él y va en la descripción del PR):
//   · la 013 (ANO, MES, EMP, ACT) es la cabecera de la pantalla de personal: entra, con sus meses sin trabajadores, y la
//     comprobación la cuenta (filas y cuántas con trabajadores); ya no es «tabla interna»;
//   · el epígrafe de las actividades se guarda tal como viene de ERP10 («849.5») además de la clave del catálogo («8495»);
//   · y se enseña así: el de ERP10 si lo hay; si no, el del catálogo con su punto; nunca «8495».
import { describe, expect, it } from 'vitest'
import { bienesDelFichero, cifrasDelFichero, mesesPersonalConLineas, textoCifra } from '../../../supabase/functions/_shared/erp10Bienes'
import { explicarTablas, INVENTARIO_ESTIMACION } from '../../../supabase/functions/_shared/erp10Inventario'
import { epigrafeCifras, epigrafeTalCual, librosDelFichero } from '../../../supabase/functions/_shared/erp10Libros'
import { epigrafeQueSeEnsena } from '@/modules/conta/empresa/datosEmpresa'

type Fila = Record<string, unknown>
// Como el fichero de la autónoma: dos meses de personal con líneas en la actividad 2, y el mismo enero abierto en la 1 sin líneas.
const TABLAS: Record<string, Fila[]> = {
  '002': [
    { EMP: 1, COD: 1, NOM: 'ACTIVIDAD UNO', EPI: '834', TIP: 1, FECINI: 20181001, FECFIN: 20210430, GRUING: '01', GRUGAS: '01' },
    { EMP: 1, COD: 3, NOM: 'MENSAJERIA DE PRUEBA', EPI: '849.5', TIP: 1, FECINI: 20180102, FECFIN: 20210730, GRUING: '01', GRUGAS: '01' },
    { EMP: 1, COD: 4, NOM: 'TRANSPORTE DE PRUEBA', EPI: ' 722 ', TIP: 1, FECINI: 20240424, FECFIN: 0, GRUING: '', GRUGAS: '' },
  ],
  '013': [{ ANO: 2024, MES: 1, EMP: 1, ACT: 1 }, { ANO: 2024, MES: 1, EMP: 1, ACT: 2 }, { ANO: 2024, MES: 2, EMP: 1, ACT: 2 }],
  '018': [
    { ANO: 2024, MES: 1, EMP: 1, ACT: 2, LIN: 1, TRA: 1, SUE: 900, SEGSOC: 50 },
    { ANO: 2024, MES: 2, EMP: 1, ACT: 2, LIN: 2, TRA: 1, SUE: 300, SEGSOC: 60 },
  ],
}
const t = (n: string) => TABLAS[n] ?? []

describe('FIX2 · la 013: los meses abiertos en la pantalla de personal', () => {
  const b = bienesDelFichero(t)
  it('entran los tres, también el que no tiene trabajadores', () => {
    expect(b.mesesPersonal).toEqual([{ ejercicio: 2024, mes: 1, actividad: 1 }, { ejercicio: 2024, mes: 1, actividad: 2 }, { ejercicio: 2024, mes: 2, actividad: 2 }])
    expect(mesesPersonalConLineas(b)).toBe(2)
  })
  it('la cifra de control y su frase', () => {
    expect(cifrasDelFichero(t)['013']).toEqual({ filas: 3, importe: 2 })
    expect(textoCifra('013', { filas: 3, importe: 2 })).toBe('3 meses abiertos en la pantalla de personal (2 con trabajadores)')
  })
  it('ya no es «tabla interna»: entra y se cuenta contra Sumied, como las del BIE1', () => {
    expect(INVENTARIO_ESTIMACION['013'].estado).toBe('trae_bie1')
    expect(INVENTARIO_ESTIMACION['013'].porque).not.toMatch(/interna/)
    const [x] = explicarTablas('E00001', 'estimacion', [{ nombre: 'E00001013', filas: 3, columnas: ['ANO', 'MES', 'EMP', 'ACT'] }])
    expect(x).toMatchObject({ tabla: '013', estado: 'trae_bie1', rojo: false })
  })
  it('sin 013 en el fichero, nada', () => {
    expect(bienesDelFichero(() => []).mesesPersonal).toEqual([])
  })
})

describe('FIX2 · el epígrafe, tal como viene de ERP10', () => {
  it('la clave del catálogo, en cifras; lo que se guarda y se enseña, tal cual', () => {
    expect(epigrafeCifras('849.5')).toBe('8495')
    expect(epigrafeTalCual('849.5')).toBe('849.5')
    expect(epigrafeTalCual(' 722 ')).toBe('722')
  })
  it('las actividades del fichero llevan las dos', () => {
    const a = librosDelFichero(t).actividades
    expect(a.map((x) => [x.numero, x.epigrafe, x.epigrafe_erp10])).toEqual([[1, '834', '834'], [3, '8495', '849.5'], [4, '722', '722']])
  })
  it('se enseña el de ERP10; sin él, el del catálogo con su punto; nunca «8495»', () => {
    expect(epigrafeQueSeEnsena('849.5', '1_8495')).toBe('849.5')
    expect(epigrafeQueSeEnsena(null, '1_8495')).toBe('849.5')
    expect(epigrafeQueSeEnsena('', '2_799')).toBe('799')
    expect(epigrafeQueSeEnsena('999.99', null)).toBe('999.99')
    expect(epigrafeQueSeEnsena(null, null)).toBeNull()
  })
})

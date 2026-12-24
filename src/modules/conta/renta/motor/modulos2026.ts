// Módulos de 2026 para la Renta: todas las actividades del Anexo II de la Orden HAC/1425/2025 (BOE-A-2025-25272).
//
// Sacado del texto de la Orden en boe.es el 24/12/2026 con un programa, fila a fila: rendimiento anual por unidad antes de amortización
// (IRPF) y cuantía del índice corrector de exceso (instrucción 2.3 b.3). Las cuentas las hace el mismo motor que el 131
// (_shared/estimacion/modulos.ts); el 131 sigue con sus tablas, que tienen que coincidir con estas (tests/conta/renta/modulos.test.ts).
// Importes en céntimos.

import type { ClaveModulo, FamiliaIndices, ModuloOrden, TablaEpigrafe } from '../../../../../supabase/functions/_shared/estimacion/modulosTablas.ts'

const TEXTOS: Record<ClaveModulo, [texto: string, unidad: string]> = {
  asalariado: ['Personal asalariado', 'personas'], no_asalariado: ['Personal no asalariado', 'personas'],
  asalariado_fabricacion: ['Personal asalariado de fabricación', 'personas'], asalariado_resto: ['Resto del personal asalariado', 'personas'],
  superficie: ['Superficie del local', 'm²'], superficie_independiente: ['Superficie del local independiente', 'm²'], superficie_no_independiente: ['Superficie del local no independiente', 'm²'],
  superficie_fabricacion: ['Superficie del local de fabricación', 'm²'], superficie_horno: ['Superficie del horno', 'dm² entre 100'],
  carga: ['Carga de vehículos', 'toneladas'], carga_kg: ['Carga de los elementos de transporte', 'kg'], energia: ['Consumo de energía eléctrica', 'cientos de kWh'],
  distancia: ['Distancia recorrida', 'miles de km'], potencia: ['Potencia eléctrica', 'kW contratados'], potencia_fiscal: ['Potencia fiscal del vehículo', 'CVF'],
  mesas: ['Mesas', 'de cuatro personas'], barra: ['Longitud de barra', 'metros'], maquinas_a: ['Máquinas tipo A', 'máquinas'], maquinas_b: ['Máquinas tipo B', 'máquinas'],
  plazas: ['Número de plazas', 'plazas'], asientos: ['Número de asientos', 'asientos'], vehiculos: ['Número de vehículos', 'vehículos'],
}

type Fila = [claves: string, epigrafe: string, nombre: string, modulos: Partial<Record<ClaveModulo, number>>, exceso: number | null, especial?: FamiliaIndices]
// prettier-ignore
const FILAS: Fila[] = [
  ['4191', '419.1', 'Industrias del pan y de la bollería', { asalariado: 6_248_22, no_asalariado: 14_530_89, superficie: 49_13, superficie_horno: 629_86 }, 41_602_30],
  ['4192', '419.2', 'Industrias de la bollería, pastelería y galletas', { asalariado: 6_657_63, no_asalariado: 13_485_32, superficie: 45_35, superficie_horno: 541_68 }, 33_760_53],
  ['4193', '419.3', 'Industrias de elaboración de masas fritas', { asalariado: 4_238_96, no_asalariado: 12_301_18, superficie: 25_82 }, 19_670_55],
  ['4239', '423.9', 'Elaboración de patatas fritas, palomitas de maíz y similares', { asalariado: 4_390_12, no_asalariado: 12_723_18, superficie: 26_45 }, 19_670_55],
  ['641', '641', 'Comercio al por menor de frutas, verduras, hortalizas y tubérculos', { asalariado: 2_387_18, no_asalariado: 10_581_66, superficie_independiente: 57_94, superficie_no_independiente: 88_18, carga_kg: 1_01 }, 16_867_67],
  ['6421 6422 6423 6424', '642.1, 2, 3 y 4', 'Comercio al por menor de carne y despojos; de productos y derivados cárnicos elaborados', { asalariado: 2_355_68, no_asalariado: 10_991_07, superficie_independiente: 35_90, superficie_no_independiente: 81_88, energia: 39_05 }, 21_635_71],
  ['6425', '642.5', 'Comercio al por menor de huevos, aves, conejos de granja, caza; y de productos derivados de los mismos', { asalariado: 3_382_36, no_asalariado: 11_337_49, energia: 25_19, superficie_independiente: 27_08, superficie_no_independiente: 58_57 }, 20_136_65],
  ['6426', '642.6', 'Comercio al por menor, en casquerías, de vísceras y despojos procedentes de animales de abasto, frescos y congelados', { asalariado: 2_254_90, no_asalariado: 11_098_14, superficie_independiente: 27_71, superficie_no_independiente: 69_28, energia: 35_90 }, 16_237_81],
  ['6431 6432', '643.1 y 2', 'Comercio al por menor de pescados y otros productos de la pesca y de la acuicultura y de caracoles', { asalariado: 3_823_25, no_asalariado: 13_296_36, superficie_independiente: 36_53, superficie_no_independiente: 113_37, energia: 28_98 }, 24_551_97],
  ['6441', '644.1', 'Comercio al por menor de pan, pastelería, confitería y similares y de leche y productos lácteos', { asalariado_fabricacion: 6_248_22, asalariado_resto: 1_058_17, no_asalariado: 14_530_89, superficie_fabricacion: 49_13, superficie_independiente: 34_01, superficie_no_independiente: 125_97, superficie_horno: 629_86 }, 43_605_26],
  ['6442', '644.2', 'Despachos de pan, panes especiales y bollería', { asalariado_fabricacion: 6_134_85, asalariado_resto: 1_039_27, no_asalariado: 14_266_34, superficie_fabricacion: 48_50, superficie_independiente: 33_38, superficie_no_independiente: 125_97, superficie_horno: 629_86 }, 42_925_01],
  ['6443', '644.3', 'Comercio al por menor de productos de pastelería, bollería y confitería', { asalariado_fabricacion: 6_367_89, asalariado_resto: 1_014_08, no_asalariado: 12_912_15, superficie_fabricacion: 43_46, superficie_independiente: 34_01, superficie_no_independiente: 113_37, superficie_horno: 522_78 }, 33_760_53],
  ['6446', '644.6', 'Comercio al por menor de masas fritas, con o sin coberturas o rellenos, patatas fritas, productos de aperitivos, frutos secos, golosinas, preparados de chocolate y bebidas refrescantes', { asalariado_fabricacion: 6_852_88, asalariado_resto: 2_254_90, no_asalariado: 13_214_47, superficie_fabricacion: 27_71, superficie_independiente: 21_41, superficie_no_independiente: 36_53 }, 19_670_55],
  ['6471', '647.1', 'Comercio al por menor de cualquier clase de productos alimenticios y de bebidas en establecimientos con vendedor', { asalariado: 1_026_67, no_asalariado: 10_839_90, superficie_independiente: 20_15, superficie_no_independiente: 68_65, energia: 8_81 }, 15_822_10],
  ['6472 6473', '647.2 y 3', 'Comercio al por menor de cualquier clase de productos alimenticios y de bebidas en régimen de autoservicio o mixto en establecimientos cuya sala de ventas tenga una superficie inferior a 400 metros cuadrados', { asalariado: 1_788_80, no_asalariado: 10_827_31, superficie: 23_31, energia: 32_75 }, 25_219_62],
  ['6511', '651.1', 'Comercio al por menor de productos textiles, confecciones para el hogar, alfombras y similares y artículos de tapicería', { asalariado: 3_010_74, no_asalariado: 13_812_85, energia: 38_42, superficie_independiente: 35_28, superficie_no_independiente: 107_07 }, 23_638_67],
  ['6512', '651.2', 'Comercio al por menor de toda clase de prendas para el vestido y tocado', { asalariado: 2_569_83, no_asalariado: 13_995_51, superficie: 49_13, energia: 56_69 }, 24_848_00],
  ['6513 6515', '651.3 y 5', 'Comercio al por menor de lencería, corsetería y prendas especiales', { asalariado: 2_198_21, no_asalariado: 11_998_85, superficie: 47_87, energia: 75_58 }, 19_626_46],
  ['6514', '651.4', 'Comercio al por menor de artículos de mercería y paquetería', { asalariado: 1_902_18, no_asalariado: 10_291_93, superficie: 28_98, energia: 58_57 }, 14_862_05],
  ['6516', '651.6', 'Comercio al por menor de calzado, artículos de piel e imitación o productos sustitutivos, cinturones, carteras, bolsos, maletas y artículos de viaje en general', { asalariado: 3_130_41, no_asalariado: 13_453_83, superficie: 27_71, energia: 52_27 }, 24_306_32],
  ['6522 6523', '652.2 y 3', 'Comercio al por menor de productos de droguería, perfumería y cosmética, limpieza, pinturas, barnices, disolventes, papeles y otros productos para la decoración y de productos químicos, y de artículos para la higiene y el aseo personal', { asalariado: 3_722_48, no_asalariado: 12_786_18, energia: 31_49, superficie_independiente: 18_27, superficie_no_independiente: 55_43 }, 25_333_00],
  ['6531', '653.1', 'Comercio al por menor de muebles', { asalariado: 4_075_20, no_asalariado: 16_200_02, energia: 50_39, superficie: 16_38 }, 30_718_31],
  ['6532', '653.2', 'Comercio al por menor de material y aparatos eléctricos, electrónicos, electrodomésticos y otros aparatos de uso doméstico accionados por otro tipo de energía distinta de la eléctrica, así como muebles de cocina', { asalariado: 2_884_77, no_asalariado: 14_656_86, energia: 100_78, superficie_independiente: 36_53, superficie_no_independiente: 113_37 }, 26_189_61],
  ['6533', '653.3', 'Comercio al por menor de artículos de menaje, ferretería, adorno, regalo, o reclamo (incluyendo bisutería y pequeños electrodomésticos)', { asalariado: 3_709_88, no_asalariado: 15_116_66, energia: 51_02, superficie: 21_41 }, 24_470_09],
  ['6534 6535', '653.4 y 5', 'Comercio al por menor de materiales de construcción, artículos y mobiliario de saneamiento, puertas, ventanas, persianas, etc', { asalariado: 3_061_12, no_asalariado: 16_527_55, energia: 94_48, superficie: 8_81 }, 26_454_15],
  ['6539', '653.9', 'Comercio al por menor de otros artículos para el equipamiento del hogar n.c.o.p', { asalariado: 4_950_71, no_asalariado: 20_061_07, energia: 81_88, superficie: 39_68 }, 32_765_35],
  ['6542', '654.2', 'Comercio al por menor de accesorios y piezas de recambio para vehículos terrestres', { asalariado: 3_098_92, no_asalariado: 17_018_84, energia: 201_55, potencia_fiscal: 617_26 }, 32_815_74],
  ['6545', '654.5', 'Comercio al por menor de toda clase de maquinaria (excepto aparatos del hogar, de oficina, médicos, ortopédicos, ópticos y fotográficos)', { asalariado: 9_422_71, no_asalariado: 18_858_03, energia: 39_05, potencia_fiscal: 132_27 }, 31_367_06],
  ['6546', '654.6', 'Comercio al por menor de cubiertas, bandas o bandajes y cámaras de aire para toda clase de vehículos, excepto las actividades de comercio al por mayor de los artículos citados', { asalariado: 2_746_19, no_asalariado: 14_222_25, energia: 119_67, potencia_fiscal: 377_92 }, 26_970_63],
  ['6592', '659.2', 'Comercio al por menor de muebles de oficina y de máquinas y equipos de oficina', { asalariado: 4_157_08, no_asalariado: 16_521_25, energia: 56_69, superficie: 17_01 }, 30_718_31],
  ['6593', '659.3', 'Comercio al por menor de aparatos e instrumentos médicos, ortopédicos, ópticos y fotográficos', { asalariado: 7_174_12, no_asalariado: 19_273_74, energia: 119_67, potencia_fiscal: 1_070_76 }, 35_524_14],
  ['6594', '659.4', 'Comercio al por menor de libros, periódicos, artículos de papelería y escritorio y artículos de dibujo y bellas artes, excepto en quioscos situados en la vía pública', { asalariado: 4_648_37, no_asalariado: 17_176_30, energia: 57_94, superficie: 30_86, potencia_fiscal: 535_38 }, 25_207_02],
  ['6594-quiosco', '659.4', 'Comercio al por menor de prensa, revistas y libros en quioscos situados en la vía pública', { asalariado: 3_476_83, no_asalariado: 17_220_39, energia: 403_11, superficie: 844_02 }, 28_860_22, 'quioscos_prensa'],
  ['6596', '659.6', 'Comercio al por menor de juguetes, artículos de deporte, prendas deportivas de vestido, calzado y tocado, armas, cartuchería y artículos de pirotecnia', { asalariado: 2_916_26, no_asalariado: 13_258_56, energia: 138_57, superficie: 32_75 }, 24_948_78],
  ['6597', '659.7', 'Comercio al por menor de semillas, abonos, flores y plantas y pequeños animales', { asalariado: 4_988_50, no_asalariado: 16_124_43, potencia_fiscal: 258_24 }, 23_978_80],
  ['6622', '662.2', 'Comercio al por menor de toda clase de artículos, incluyendo alimentación y bebidas, en establecimientos distintos de los especificados en el Grupo 661 y en el epígrafe 662.1', { asalariado: 4_868_82, no_asalariado: 9_429_01, energia: 28_98, superficie: 37_79 }, 16_395_27],
  ['6631', '663.1', 'Comercio al por menor fuera de un establecimiento comercial permanente de productos alimenticios, incluso bebidas y helados', { asalariado: 1_398_29, no_asalariado: 13_989_21, potencia_fiscal: 113_37 }, 14_379_72],
  ['6632', '663.2', 'Comercio al por menor fuera de un establecimiento comercial permanente de artículos textiles y de confección', { asalariado: 2_991_84, no_asalariado: 13_982_91, potencia_fiscal: 239_34 }, 19_059_58],
  ['6633', '663.3', 'Comercio al por menor fuera de un establecimiento comercial permanente de calzado, pieles y artículos de cuero', { asalariado: 2_613_92, no_asalariado: 11_186_32, potencia_fiscal: 151_16 }, 17_081_82],
  ['6634', '663.4', 'Comercio al por menor fuera de un establecimiento comercial permanente de artículos de droguería y cosméticos y de productos químicos en general', { asalariado: 3_678_39, no_asalariado: 12_641_30, potencia_fiscal: 113_37 }, 16_886_56],
  ['6639', '663.9', 'Comercio al por menor fuera de un establecimiento comercial permanente de otras clases de mercancías n.c.o.p', { asalariado: 5_448_29, no_asalariado: 10_537_57, potencia_fiscal: 283_44 }, 18_354_14],
  ['6714', '671.4', 'Restaurantes de dos tenedores', { asalariado: 3_709_88, no_asalariado: 17_434_55, potencia: 201_55, mesas: 585_77, maquinas_a: 1_077_06, maquinas_b: 3_810_65 }, 51_617_08],
  ['6715', '671.5', 'Restaurantes de un tenedor', { asalariado: 3_602_80, no_asalariado: 16_174_82, potencia: 125_97, mesas: 220_45, maquinas_a: 1_077_06, maquinas_b: 3_810_65 }, 38_081_38],
  ['6721 6722 6723', '672.1,2 y 3', 'Cafeterías', { asalariado: 1_448_68, no_asalariado: 13_743_56, potencia: 478_69, mesas: 377_92, maquinas_a: 957_39, maquinas_b: 3_747_67 }, 39_070_26],
  ['6731', '673.1', 'Cafés y bares de categoría especial', { asalariado: 4_056_30, no_asalariado: 15_538_66, potencia: 321_23, mesas: 233_04, barra: 371_62, maquinas_a: 957_39, maquinas_b: 2_903_66 }, 30_586_03],
  ['6732', '673.2', 'Otros cafés y bares', { asalariado: 1_643_93, no_asalariado: 11_413_08, potencia: 94_48, mesas: 119_67, barra: 163_76, maquinas_a: 806_23, maquinas_b: 2_947_75 }, 19_084_78],
  ['675', '675', 'Servicios en quioscos, cajones, barracas u otros locales análogos', { asalariado: 2_802_88, no_asalariado: 14_461_60, potencia: 107_07, superficie: 26_45 }, 16_596_83],
  ['676', '676', 'Servicios en chocolaterías, heladerías y horchaterías', { asalariado: 2_418_67, no_asalariado: 20_016_97, potencia: 541_68, mesas: 220_45, maquinas_a: 806_23 }, 25_528_25],
  ['681', '681', 'Servicio de hospedaje en hoteles y moteles de una o dos estrellas', { asalariado: 6_223_02, no_asalariado: 20_438_98, plazas: 371_62 }, 61_512_19],
  ['682', '682', 'Servicio de hospedaje en hostales y pensiones', { asalariado: 5_145_96, no_asalariado: 17_541_62, plazas: 270_85 }, 32_840_94],
  ['683', '683', 'Servicio de hospedaje en fondas y casas de huéspedes', { asalariado: 4_478_31, no_asalariado: 14_587_57, plazas: 132_27 }, 16_256_70],
  ['6911', '691.1', 'Reparación de artículos eléctricos para el hogar', { asalariado: 4_314_54, no_asalariado: 15_538_66, superficie: 17_01 }, 21_585_33],
  ['6912', '691.2', 'Reparación de vehículos automóviles, bicicletas y otros vehículos', { asalariado: 4_157_08, no_asalariado: 17_094_42, superficie: 27_08 }, 33_729_04],
  ['6919-calzado', '691.9', 'Reparación de calzado', { asalariado: 1_845_50, no_asalariado: 10_014_78, energia: 125_97 }, 16_552_74],
  ['6919', '691.9', 'Reparación de otros bienes de consumo n.c.o.p. (excepto reparación de calzado, restauración de obras de arte, muebles, antigüedades e instrumentos musicales)', { asalariado: 4_094_10, no_asalariado: 16_187_42, superficie: 45_35 }, 24_803_91],
  ['692', '692', 'Reparación de maquinaria industrial', { asalariado: 4_409_02, no_asalariado: 18_146_29, superficie: 94_48 }, 30_352_99],
  ['699', '699', 'Otras reparaciones n.c.o.p', { asalariado: 3_703_58, no_asalariado: 15_230_03, superficie: 88_18 }, 23_607_18],
  ['7211 7213', '721.1 y 3', 'Transporte urbano colectivo y de viajeros por carretera', { asalariado: 2_981_02, no_asalariado: 16_016_97, asientos: 121_40 }, 35_196_62, 'viajeros'],
  ['7212', '721.2', 'Transporte por autotaxis', { asalariado: 1_346_27, no_asalariado: 7_656_89, distancia: 45_08 }, null, 'autotaxis'],
  ['722', '722', 'Transporte de mercancías por carretera', { asalariado: 2_728_59, no_asalariado: 10_090_99, carga: 126_21 }, 33_640_86, 'transporte_mercancias'],
  ['7515', '751.5', 'Engrase y lavado de vehículos', { asalariado: 4_667_27, no_asalariado: 19_191_86, superficie: 30_23 }, 28_280_74],
  ['757', '757', 'Servicios de mudanzas', { asalariado: 2_566_32, no_asalariado: 10_175_13, carga: 48_08 }, 33_640_86, 'transporte_mercancias'],
  ['8495', '849.5', 'Transporte de mensajería y recadería, cuando la actividad se realice exclusivamente con medios de transporte propios', { asalariado: 2_728_59, no_asalariado: 10_090_99, carga: 126_21 }, 33_640_86],
  ['9331', '933.1', 'Enseñanza de conducción de vehículos terrestres, acuáticos, aeronáuticos, etc', { asalariado: 3_067_42, no_asalariado: 20_596_45, vehiculos: 774_72, potencia_fiscal: 258_24 }, 47_233_25],
  ['9339', '933.9', 'Otras actividades de enseñanza, tales como idiomas corte y confección, mecanografía, taquigrafía, preparación de exámenes y oposiciones y similares n.c.o.p', { asalariado: 1_253_49, no_asalariado: 15_727_62, superficie: 62_36 }, 33_697_55],
  ['9672', '967.2', 'Escuelas y servicios de perfeccionamiento del deporte', { asalariado: 7_035_55, no_asalariado: 14_215_95, superficie: 34_01 }, 37_067_30],
  ['9711', '971.1', 'Tinte, limpieza en seco, lavado y planchado de ropas hechas y de prendas y artículos del hogar usados', { asalariado: 4_553_90, no_asalariado: 16_773_19, energia: 45_98 }, 37_224_77],
  ['9721', '972.1', 'Servicios de peluquería de señora y caballero', { asalariado: 3_161_90, no_asalariado: 9_649_47, superficie: 94_48, energia: 81_88 }, 18_051_81],
  ['9722', '972.2', 'Salones e institutos de belleza', { asalariado: 1_788_80, no_asalariado: 14_896_21, superficie: 88_18, energia: 55_43 }, 26_945_44],
  ['9733', '973.3', 'Servicios de copias de documentos con máquinas fotocopiadoras', { asalariado: 4_125_59, no_asalariado: 17_044_03, potencia: 541_68 }, 24_192_95],
]

/** Por las cifras del epígrafe, sin punto. Dos llevan apellido porque la Orden da dos tablas con el mismo epígrafe: «6594-quiosco» y «6919-calzado». */
export const MODULOS_RENTA_2026: Readonly<Record<string, TablaEpigrafe>> = Object.fromEntries(FILAS.flatMap(([claves, epigrafe, nombre, ms, exceso, especial]) => {
  const modulos: ModuloOrden[] = (Object.entries(ms) as [ClaveModulo, number][]).map(([clave, importe]) => ({ clave, texto: TEXTOS[clave][0], unidad: TEXTOS[clave][1], importe }))
  const t: TablaEpigrafe = { epigrafe, nombre, modulos, exceso, indicesEspeciales: especial ?? null, fuente: `Orden HAC/1425/2025 (BOE-A-2025-25272), Anexo II, epígrafe ${epigrafe}` }
  return claves.split(' ').map((c) => [c, t] as const)
}))

/** La tabla de un epígrafe («673.2», «722A», «659.4-quiosco»); null si la Orden del año no lo tiene o no está cargada. */
export function tablaRenta(ejercicio: number, epigrafe: string): TablaEpigrafe | null {
  if (ejercicio !== 2026) return null
  const [numero, apellido] = epigrafe.toLowerCase().split('-')
  const cifras = numero.replace(/[.,]0+(?=\D*$)/, '').replace(/[^0-9]/g, '')
  return MODULOS_RENTA_2026[apellido ? `${cifras}-${apellido.trim()}` : cifras] ?? null
}

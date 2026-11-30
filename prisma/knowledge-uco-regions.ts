// Valle de Uco region entries for the Knowledge Layer (topic "region").
// Shared by prisma/seed.ts and prisma/add-uco-regions.ts so both write the
// exact same content. Figures were cross-checked across official INV
// resolutions, independent press (Decanter, Vinous) and winery technical
// sheets; where sources disagree the fact chips give a range and the
// representative `elevationMeters` sits in the middle of it.

export interface RegionSeed {
  key: string;
  title: string;
  locationLine: string;
  elevationMeters: number;
  teaser: string;
  factChips: { label: string; value: string }[];
  narrative: string;
  sources: { label: string; url: string }[];
}

export const UCO_REGIONS: RegionSeed[] = [
  {
    key: "los-chacayes",
    title: "Los Chacayes",
    locationLine: "Tunuyán, Valle de Uco, Mendoza",
    elevationMeters: 1250,
    teaser:
      "Tu vino viene de Los Chacayes, en Tunuyán: una de las zonas más altas y pedregosas del Valle de Uco, al pie mismo de la Cordillera.",
    factChips: [
      { label: "Elevación", value: "~1.000–1.500 m (algunas parcelas, más arriba)" },
      { label: "Suelo", value: "Aluvional y coluvial, muy pedregoso, con grandes rodados y poca materia orgánica" },
      { label: "Reconocimiento", value: "Indicación Geográfica propia, reconocida por el INV en 2017" },
      { label: "Reconocida por", value: "Malbec intenso, de fruta oscura y taninos firmes" },
    ],
    narrative:
      "Los Chacayes está en el oeste de Tunuyán, sobre los abanicos aluviales que fue dejando el arroyo Grande al bajar de la Cordillera: en la parte alta el suelo es casi pura piedra, con rodados enormes, y hacia abajo la grava se vuelve más fina. Son suelos muy pobres, que obligan a la planta a dar poco y concentrado, y junto al frío de la altura suelen dar vinos de mucha energía, con fruta oscura y una estructura de taninos marcada. En 2017 el Instituto Nacional de Vitivinicultura la reconoció como Indicación Geográfica propia, y hoy reúne a varias de las bodegas más buscadas del Valle de Uco. Como en todo terroir, la altura y la piedra explican mucho, pero no todo: cada parcela y cada año ponen lo suyo.",
    sources: [
      { label: "Boletín Oficial — reconocimiento de la IG Los Chacayes (2017)", url: "https://www.boletinoficial.gob.ar/pdf/aviso/primera/174117/20171103" },
      { label: "Decanter — Cru Mendoza: Los Chacayes", url: "https://www.decanter.com/wine/argentina/cru-mendoza-the-three-areas-where-argentine-wine-is-being-taken-to-new-heights/" },
      { label: "Vinous — The Uco Valley: diverse terroirs", url: "https://billing.vinous.com/articles/the-uco-valley-where-diverse-terroirs-work-their-magic-sep-2023" },
      { label: "South America Wine Guide — Los Chacayes", url: "https://southamericawineguide.com/?p=12216" },
      { label: "Zuccardi — ficha Aluvional Los Chacayes", url: "https://zuccardiwines.com/wp-content/uploads/2024/06/FT-ESP-ALUVIONAL-LOS-CHACAYES-2019.pdf" },
      { label: "Vinetur — Los Chacayes, el sabor extremo del Valle de Uco", url: "https://www.vinetur.com/2022051169052/los-chacayes-el-sabor-extremo-del-valle-de-uco.html" },
    ],
  },
  {
    key: "paraje-altamira",
    title: "Paraje Altamira",
    locationLine: "San Carlos, Valle de Uco, Mendoza",
    elevationMeters: 1050,
    teaser:
      "Tu vino nació en Paraje Altamira, en San Carlos, una zona con Indicación Geográfica propia desde 2013 y un suelo de piedras cubiertas de calcáreo.",
    factChips: [
      { label: "Elevación", value: "~1.000–1.150 m" },
      { label: "Suelo", value: "Abanico aluvial del río Tunuyán: piedras y grava cubiertas de carbonato de calcio" },
      { label: "Reconocimiento", value: "Indicación Geográfica propia, reconocida por el INV en 2013 (Res. C.44/2013)" },
      { label: "Reconocida por", value: "Malbec de textura fina y tensión" },
    ],
    narrative:
      "Paraje Altamira ocupa la parte alta del cono aluvial que formó el río Tunuyán en San Carlos, al sur del Valle de Uco. Debajo de una capa de suelo franco arenoso aparecen piedras de granito y grava recubiertas por una costra de carbonato de calcio, una combinación que muchos productores asocian a vinos con una textura más fina y una sensación de tiza en boca. En 2013 el Instituto Nacional de Vitivinicultura la reconoció como Indicación Geográfica — una de las primeras de Argentina delimitadas a escala de paraje y no de departamento — y desde 2014 su nombre puede figurar en las etiquetas. Ahí está, por ejemplo, la bodega Zuccardi Valle de Uco. El calcáreo no aparece igual en todas las parcelas, así que entre viñedos vecinos también hay diferencias.",
    sources: [
      { label: "INV — Resolución C.44/2013 (IG Paraje Altamira)", url: "https://www.argentina.gob.ar/normativa/nacional/norma-224994/texto" },
      { label: "UNCuyo — estudio de suelos de Paraje Altamira", url: "https://posgradoffyl.bdigital.uncu.edu.ar/objetos_digitales/14438/6587.pdf" },
      { label: "Vinous — Argentina classifies its terroirs", url: "https://v1.vinous.com/articles/a-revolution-of-place-argentina-classifies-its-terroirs-sep-2019" },
      { label: "Decanter — Paraje Altamira", url: "https://www.decanter.com/premium/paraje-altamira-the-geographic-indication-that-transformed-argentinas-terroirs-20-wines-tasted-509768/" },
      { label: "Zuccardi — ficha Aluvional Paraje Altamira", url: "https://zuccardiwines.com/wp-content/uploads/2026/03/FT-ESP-ALUVIONAL-PARAJE-ALTAMIRA-2023.pdf" },
    ],
  },
  {
    key: "la-consulta",
    title: "La Consulta",
    locationLine: "San Carlos, Valle de Uco, Mendoza",
    elevationMeters: 1000,
    teaser:
      "Tu vino viene de La Consulta, en San Carlos, una de las zonas vitícolas más tradicionales del Valle de Uco, con viñedos de Malbec de muchas décadas.",
    factChips: [
      { label: "Elevación", value: "~950–1.100 m" },
      { label: "Suelo", value: "Aluvional profundo, mayormente arenoso, con algo de limo y arcilla" },
      { label: "Historia", value: "Viñedos con más de un siglo; fuente de Malbec para Catena desde los años 50" },
      { label: "Reconocida por", value: "Malbec de viñas viejas" },
    ],
    narrative:
      "La Consulta está en el sur del Valle de Uco, en el departamento de San Carlos, y es una de sus zonas vitícolas más antiguas: se plantó hace más de cien años, mucho antes de que el Valle de Uco se volviera la región de moda. Ya en los años 50 Domingo Catena compraba Malbec de sus viñedos. Sus suelos son aluvionales y más profundos que los de zonas vecinas como Paraje Altamira, con predominio de arena, y la altura ronda los mil metros, lo que le da noches frescas y buena amplitud térmica. Muchos de sus viñedos son viejos, y las viñas viejas suelen dar poca uva y más concentrada. Es un lugar de tradición más que de moda, y por eso mismo guarda parte de la historia del Malbec en Mendoza.",
    sources: [
      { label: "Decanter — Malbec of Mendoza: diversity of flavours", url: "https://www.decanter.com/argentina-2014-coverage/malbec-of-mendoza-diversity-of-flavours-478/" },
      { label: "Winebow — Catena Appellation La Consulta Malbec", url: "https://www.winebow.com/our-brands/catena-zapata/catena-appellation-la-consulta-malbec/2020" },
      { label: "La Nación — Vinos de altura", url: "https://www.lanacion.com.ar/sociedad/vinos-de-altura-con-uvas-de-alta-calidad-nid2120388" },
      { label: "Zuccardi — Aluvional La Consulta", url: "https://www.bodeboca.com/vino/zuccardi-aluvional-la-consulta-2013" },
    ],
  },
];

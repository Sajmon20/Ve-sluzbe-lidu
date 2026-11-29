// Území a startovní služebny (data, ne kód – snadno se rozšíří)
export const TERRITORIES = {
  opava: { label: "Jen Opava", desc: "Menší a hustší mapa. Městská kriminalita, studentské akce, místní StB." },
  okres: { label: "Okres Opava", desc: "Město i okolní obce. Víc logistiky, dojezdové časy, obvodní oddělení VB." },
  kraj:  { label: "Moravskoslezský kraj", desc: "Několik okresů a krajské vedení. Již brzy.", locked: true }
};

export const START = {
  gameDate: "1988-01-04",
  budget: 500000,
  crime: 12,          // 0–100 (začíná nízko)
  satisfaction: 60    // spokojenost s KSČ, 0–100
};

// Souřadnice obcí jsou orientační – doladíme při práci na mapě (Etapa 2).
const SNB_OPAVA = {
  type: "SNB", name: "Služebna SNB Opava", lat: 49.9387, lng: 17.9026,
  vb: { people: 6, cars: 3 }, stb: { people: 4, cars: 2 }
};
const oo = (name, lat, lng) => ({
  type: "OO", name: "Obvodní oddělení VB " + name, lat, lng,
  vb: { people: 3, cars: 1 }, stb: { people: 0, cars: 0 }
});

export function startStations(territory) {
  if (territory === "opava") return [SNB_OPAVA];
  if (territory === "okres") return [
    SNB_OPAVA,
    oo("Hlučín", 49.8978, 18.1908),
    oo("Vítkov", 49.7733, 17.7478),
    oo("Hradec nad Moravicí", 49.8617, 17.8683),
    oo("Kravaře", 49.9378, 17.9778),
    oo("Háj ve Slezsku", 49.9747, 17.9744)
  ];
  return [];
}

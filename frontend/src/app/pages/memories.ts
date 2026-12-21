export const PHOTO_CREDIT = 'Fortner Fotos';

// The file numbers match the original numbering within each Fortner album.
export const ALBUMS = [
  { id: 1, title: 'Eröffnung & Auftanzen', count: 266 },
  { id: 2, title: 'Klassenfotos', count: 21 },
  { id: 3, title: 'Klassenvorstellung', count: 241 },
  { id: 4, title: 'Mitternachtseinlage', count: 361 },
  { id: 5, title: 'Reportage', count: 176 },
];

export const MEMORIES = ALBUMS.flatMap((album, i) => {
  const start = ALBUMS.slice(0, i).reduce((sum, entry) => sum + entry.count, 0);
  return Array.from({ length: album.count }, (_, offset) => {
    const number = offset + 1;
    const id = `${album.id}-${number}`;
    const path = `assets/ball-2026/${id}`;
    return {
      id,
      index: start + offset,
      albumStart: start,
      albumSize: album.count,
      title: album.title,
      sub: `Foto ${number} von ${album.count}`,
      alt: `${album.title}, Foto ${number}`,
      file: `${path}.webp`,
      preview: `${path}-sm.webp`,
    };
  });
});

// Three highlights in the prototype's home page grid, linked to their original gallery positions.
function highlight(album: number, number: number, title: string, alt: string) {
  const photo = MEMORIES.find((m) => m.id === `${album}-${number}`)!;
  return { ...photo, title, alt };
}

export const FEATURED = [
  highlight(
    5,
    95,
    'Reportage',
    'Zwei lächelnde Ballgäste in grüner und pinker Abendrobe tanzen im blau beleuchteten Saal',
  ),
  highlight(1, 192, 'Eröffnungstanz', 'Ein Tanzpaar im Gegenlicht der Bühne'),
  highlight(
    4,
    245,
    'Mitternachtseinlage',
    'Zwei Reihen von Tänzern mit Strohhüten im Scheinwerferlicht',
  ),
];

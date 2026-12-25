/* ================= parts =================
   The app is a reader. What it can do besides reading comes from parts: games, image editing, page sounds, the Modder. A part never
   calls another part, and the reader never calls a part by name: the reader asks at a place ("who can edit this picture?") and whoever
   offers it answers. With nobody there the answer is undefined, and the reader goes on without it.
   What a game, a layer or a sound IS (its record, its pieces) belongs to the reader: it keeps, syncs and backs them up in any case.
   Which file belongs to which part, and which part needs another: _dev/parts.json (checked by _dev/test/parts.js). */
const Parts = {
  list: new Map(), off: new Set(), // (off: add-ons that are loaded but were turned off)
  add(id, places) { this.list.set(id, places); },
  has(id) { return this.list.has(id) && !this.off.has(id); },
  offers(place) { return [...this.list].filter(([id, p]) => p[place] && !this.off.has(id)).map(([, p]) => p); },
  /* the first one that offers it answers */
  ask(place, ...a) { const p = this.offers(place)[0]; return p ? p[place](...a) : undefined; },
  /* one part, by the name of its add-on */
  tell(id, place, ...a) { const p = this.has(id) && this.list.get(id); return p && p[place] ? p[place](...a) : undefined; },
  /* everyone who offers it answers */
  all(place, ...a) { return this.offers(place).map(p => p[place](...a)); },
};

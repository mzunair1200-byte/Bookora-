// ---------------------------------------------------------------------------
// The Blender book. Source: Blender/make_book.py (run it headless to rebuild).
// To swap in your own model:
// 1. In Blender: File > Export > glTF 2.0, "glTF Binary (.glb)", +Y Up, Apply Modifiers.
//    Keep it light for phones: < 2 MB, < 50k triangles, textures <= 1024px.
//    Center it at the origin, about 2 units tall, spine on the left (-X), front facing +Z.
// 2. Save it as Frontend/assets/models/book.glb (same name = no code change).
// Set BLENDER_BOOK_MODEL to null to fall back to the procedural book.
// ---------------------------------------------------------------------------
export const BLENDER_BOOK_MODEL = require('../../../assets/models/book.glb');

// Materials in the .glb that follow the book's generated cover colours.
// Names must match the Blender material names. Anything not listed keeps its Blender colour.
export const TINT_MATERIALS = {
  Cover: 'color', // cover cloth  -> coverFor(book).bg
  Ribbon: 'accent', // bookmark  -> coverFor(book).accent
  Foil: 'accent', // foil band + spine rings -> accent too
};

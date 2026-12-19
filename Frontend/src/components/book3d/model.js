// ---------------------------------------------------------------------------
// YOUR BLENDER MODEL GOES HERE
// 1. In Blender: File > Export > glTF 2.0, format "glTF Binary (.glb)", +Y Up, Apply Modifiers.
//    Keep it light for phones: < 2 MB, < 50k triangles, textures <= 1024px.
//    Center the book at the origin, roughly 2 units tall, spine on the left (-X).
// 2. Save it as Frontend/assets/models/book.glb
// 3. Replace `null` below with:  require('../../../assets/models/book.glb')
// Until then a procedural book is drawn instead.
// ---------------------------------------------------------------------------
export const BLENDER_BOOK_MODEL = null;

// Optional: name of the mesh/material in your .glb whose color should follow the
// book's generated cover color (e.g. "Cover"). Leave null to keep your Blender colors.
export const TINT_MATERIAL_NAME = null;

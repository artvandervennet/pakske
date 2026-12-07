/**
 * The study in two of Gesso's paints that a row without a picture shows: the paints (1 to 8) and
 * the angle come from the id alone, so the server and the browser draw the same one. A row that
 * was just added has an id below zero until the server gives it one (temp-ids.ts); it gets a
 * study too, and the one of its real id once it has it.
 */
export function studyOf(id: number): { first: number, second: number, angle: number } {
  const first = ((id % 8) + 8) % 8
  // Three paints along the wheel: far enough apart to tell the two halves apart.
  const second = (first + 3) % 8
  return { first: first + 1, second: second + 1, angle: 45 + (((id % 4) + 4) % 4) * 45 }
}

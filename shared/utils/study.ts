export function studyOf(id: number): { first: number, second: number, angle: number } {
  const first = ((id % 8) + 8) % 8
  const second = (first + 3) % 8
  return { first: first + 1, second: second + 1, angle: 45 + (((id % 4) + 4) % 4) * 45 }
}

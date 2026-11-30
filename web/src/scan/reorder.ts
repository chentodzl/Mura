// Helpers for dragging pages into playing order.

/** A copy of the list with one item moved from one place to another. */
export function moveItem<T>(list: readonly T[], from: number, to: number): T[] {
  const copy = [...list]
  const [item] = copy.splice(from, 1)
  copy.splice(Math.max(0, Math.min(to, copy.length)), 0, item)
  return copy
}

type Box = { left: number; top: number; width: number; height: number }

/** Which box the pointer is over, or the nearest one (pages wrap onto several rows). */
export function nearestIndex(boxes: readonly Box[], x: number, y: number): number {
  let best = -1
  let bestDistance = Infinity
  boxes.forEach((box, index) => {
    const dx = Math.max(box.left - x, 0, x - (box.left + box.width))
    const dy = Math.max(box.top - y, 0, y - (box.top + box.height))
    // Rows count for more than columns, so a pointer between rows picks its own row
    const distance = dx + dy * 4
    if (distance < bestDistance) {
      best = index
      bestDistance = distance
    }
  })
  return best
}

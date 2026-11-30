// Layout rules for every drawing of sheet music in Murora (the practice page and the
// review screen), so both look the same and like the player's own copy.

type Rules = {
  PageTopMargin: number
  PageBottomMargin: number
  TupletNumberLimitConsecutiveRepetitions: boolean
}

export function applySheetRules(rules: Rules) {
  // OSMD leaves paper-sized margins at the top and bottom of each page, which made a
  // page turn look like a whole new sheet. Trim them so the gap is only a little
  // bigger than between two lines.
  rules.PageTopMargin = 1
  rules.PageBottomMargin = 0
  // OSMD stops drawing the "3" after two triplets in a row that look alike. Exercise
  // sheets often print it on every group (like the 16th-triplet chromatic exercise),
  // so draw every tuplet number the file has.
  rules.TupletNumberLimitConsecutiveRepetitions = false
}

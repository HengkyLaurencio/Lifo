// Proverbs, so there is nobody to misquote and nothing to fetch.
export const QUOTES: [text: string, from: string][] = [
  ["Fall seven times, stand up eight.", "Japanese proverb"],
  ["Little by little, the bird builds its nest.", "French proverb"],
  ["A smooth sea never made a skilled sailor.", "English proverb"],
  ["Little by little becomes a hill.", "Indonesian proverb"],
  ["Where there's a will, there's a way.", "English proverb"],
  ["Dripping water hollows out the stone.", "Latin proverb"],
  ["Measure seven times, cut once.", "Russian proverb"],
  ["A good beginning is half the work.", "Irish proverb"],
  ["Slow and steady wins the race.", "English proverb"],
  ["Many hands make light work.", "English proverb"],
  ["Even monkeys fall from trees.", "Japanese proverb"],
  ["Better late than never.", "English proverb"],
  ["Who goes slowly goes safely and goes far.", "Italian proverb"],
  ["Practice makes perfect.", "English proverb"],
  ["After rain comes sunshine.", "German proverb"],
  ["Three years on a cold stone will make it warm.", "Japanese proverb"],
  ["Every beginning is hard.", "German proverb"],
  ["Still waters run deep.", "English proverb"],
  ["Actions speak louder than words.", "English proverb"],
  ["Tomorrow is another day.", "English proverb"],
]

/** One a day, the same all day. */
export const quoteFor = (day: string) => QUOTES[Math.floor(Date.parse(day) / 86_400_000) % QUOTES.length]

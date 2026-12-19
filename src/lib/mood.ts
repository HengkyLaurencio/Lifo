import { hourIn } from "./format"

/** The sky over Lifo: day 06–17, dusk 17–20, night otherwise, in the user's time zone. */
export type Mood = "day" | "dusk" | "night"
export const moodAt = (hour: number): Mood => (hour >= 6 && hour < 17 ? "day" : hour >= 17 && hour < 20 ? "dusk" : "night")
export const moodIn = (now: Date, timeZone: string) => moodAt(hourIn(now, timeZone))

export const THEMES = ["light", "dark", "system", "auto"] as const
export type Theme = (typeof THEMES)[number]
/** "Auto (time of day)" is Lifo's own; next-themes only ever sees the light or dark it stands for. */
export const resolveTheme = (theme: string, mood: Mood) => (theme === "auto" ? (mood === "day" ? "light" : "dark") : theme)

// ThemeSync keeps these current, so the script below knows the account's choices before any data arrives.
export const TZ_KEY = "lifo:tz"
export const AUTO_KEY = "lifo:auto"

/**
 * Runs first in <body>, before the first paint and before next-themes' own script: sets html[data-mood] and, for Auto,
 * the theme next-themes is about to read. Same rules as moodAt and resolveTheme (mood.test.ts compares them).
 */
export const MOOD_SCRIPT = `(function(){var h,tz,s;try{s=localStorage;tz=s.getItem("${TZ_KEY}")||undefined}catch(e){}
try{h=+new Intl.DateTimeFormat("en-GB",{hour:"numeric",hourCycle:"h23",timeZone:tz}).format(new Date())}catch(e){h=new Date().getHours()}
var m=h>=6&&h<17?"day":h>=17&&h<20?"dusk":"night";document.documentElement.setAttribute("data-mood",m);
try{if(s.getItem("${AUTO_KEY}"))s.setItem("theme",m==="day"?"light":"dark")}catch(e){}})()`

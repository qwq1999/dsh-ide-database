import { t } from './i18n.js'
/**
 * "刚刚 / 5 分钟前 / 2 小时前 / 3 天前" for history rows and tree details.
 *
 * Floor per unit (never rounds a 23h40m age up to "24 小时前"), so the two
 * surfaces that show an age cannot drift apart again.
 */
export function agoText(seconds: number): string {
  if (!Number.isFinite(seconds)) return t("刚刚")
  // Floor the age itself: 59.9s is still "刚刚", not the next unit.
  const whole = Math.max(0, Math.floor(seconds))
  if (whole < 60) return t("刚刚")
  const minutes = Math.floor(whole / 60)
  if (minutes < 60) {
    return minutes === 1 ? t("{n} 分钟前", { n: minutes }) : t("{minutes} 分钟前", { minutes })
  }
  const hours = Math.floor(minutes / 60)
  if (hours < 24) {
    return hours === 1 ? t("{n} 小时前", { n: hours }) : t("{hours} 小时前", { hours })
  }
  const days = Math.floor(hours / 24)
  return days === 1 ? t("{n} 天前", { n: days }) : t("{days} 天前", { days })
}

/** Cached-structure age shown under a data source; '' when the stamp is unusable. */
export function relativeTime(iso: string): string {
  const stamp = Date.parse(iso)
  if (Number.isNaN(stamp)) return ''
  return agoText((Date.now() - stamp) / 1000)
}
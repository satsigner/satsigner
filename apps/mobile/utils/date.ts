import {
  DAYS_PER_MONTH,
  DAYS_PER_WEEK,
  DAYS_PER_YEAR,
  HOURS_PER_DAY,
  MINUTES_PER_HOUR,
  MS_PER_SECOND,
  SECONDS_PER_MINUTE
} from '@/constants/time'
import { t } from '@/locales'
import { formatDate as formatDateUtil } from '@/utils/format'
import { nowInSeconds } from '@/utils/time'

export const formatRelativeTime = (timestamp: number | undefined): string => {
  if (!timestamp) {
    return ''
  }

  const now = nowInSeconds()
  const diff = now - timestamp

  const minutes = Math.floor(diff / SECONDS_PER_MINUTE)
  const hours = Math.floor(minutes / MINUTES_PER_HOUR)
  const days = Math.floor(hours / HOURS_PER_DAY)
  const weeks = Math.floor(days / DAYS_PER_WEEK)
  const months = Math.floor(days / DAYS_PER_MONTH)
  const years = Math.floor(days / DAYS_PER_YEAR)

  if (years > 1) {
    return `(${t('time.yearsAgo', { value: years })})`
  }
  if (years === 1) {
    return `(${t('time.yearAgo')})`
  }
  if (months > 1) {
    return `(${t('time.monthsAgo', { value: months })})`
  }
  if (months === 1) {
    return `(${t('time.monthAgo')})`
  }
  if (weeks > 1) {
    return `(${t('time.weeksAgo', { value: weeks })})`
  }
  if (weeks === 1) {
    return `(${t('time.weekAgo')})`
  }
  if (days > 1) {
    return `(${t('time.daysAgo', { value: days })})`
  }
  if (days === 1) {
    return `(${t('time.dayAgo')})`
  }
  if (hours > 1) {
    return `(${t('time.hoursAgo', { value: hours })})`
  }
  if (hours === 1) {
    return `(${t('time.hourAgo')})`
  }
  if (minutes > 1) {
    return `(${t('time.minutesAgo', { value: minutes })})`
  }
  if (minutes === 1) {
    return `(${t('time.minuteAgo')})`
  }
  return `(${t('time.justNow')})`
}

export const formatDate = (timestamp: number | undefined): string => {
  if (typeof timestamp !== 'number') {
    return ''
  }

  const date = new Date(timestamp * MS_PER_SECOND)

  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  const hours = String(date.getHours()).padStart(2, '0')
  const minutes = String(date.getMinutes()).padStart(2, '0')
  const seconds = String(date.getSeconds()).padStart(2, '0')

  return `${year}-${month}-${day} ${hours}:${minutes}:${seconds}`
}

/** Same format as chat message cards: "Feb 22, 2025, 03:45 PM" */
export function formatDateShort(timestamp: number | undefined): string {
  if (typeof timestamp !== 'number') {
    return ''
  }
  return new Date(timestamp * MS_PER_SECOND).toLocaleString('en-US', {
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    month: 'short',
    year: 'numeric'
  })
}

export function formatAccountCreationDate(
  createdAt: Date | string | number | undefined
): string {
  if (!createdAt) {
    return 'Invalid date'
  }

  if (createdAt instanceof Date) {
    return formatDateUtil(createdAt)
  }
  const date = new Date(createdAt)
  if (Number.isNaN(date.getTime())) {
    return 'Invalid date'
  }
  return formatDateUtil(date)
}

export function isToday(date: Date, nowMs = Date.now()): boolean {
  return date.toDateString() === new Date(nowMs).toDateString()
}

export function futureDate(from: Date, days: number): Date {
  return new Date(new Date(from).setDate(from.getDate() + days))
}

export function toValidDate(value: Date | string | undefined) {
  if (!value) {
    return null
  }
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

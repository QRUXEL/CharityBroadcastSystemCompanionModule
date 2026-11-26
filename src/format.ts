/** Formatting helpers. Pure functions, so they can be tested without Companion. */

/** 1234567 → "1 234 567" (Swedish grouping with a plain space, which every button font has). */
export function kr(n: number | null | undefined): string {
	if (n === null || n === undefined || !Number.isFinite(n)) return '–'
	const sign = n < 0 ? '-' : ''
	return (
		sign +
		Math.round(Math.abs(n))
			.toString()
			.replace(/\B(?=(\d{3})+(?!\d))/g, ' ')
	)
}

/** Short form for tight spaces: 950 → "950", 12 400 → "12,4k", 1 234 567 → "1,23M". */
export function krShort(n: number | null | undefined): string {
	if (n === null || n === undefined || !Number.isFinite(n)) return '–'
	const a = Math.abs(n)
	const fmt = (v: number, dp: number) =>
		v
			.toFixed(dp)
			.replace(/\.?0+$/, '')
			.replace('.', ',')
	if (a >= 1_000_000) return `${n < 0 ? '-' : ''}${fmt(a / 1_000_000, a >= 10_000_000 ? 1 : 2)}M`
	if (a >= 10_000) return `${n < 0 ? '-' : ''}${fmt(a / 1000, a >= 100_000 ? 0 : 1)}k`
	return kr(n)
}

/** Seconds → "m:ss", or "h:mm:ss" from an hour. Negative = 0. */
export function clock(seconds: number | null | undefined): string {
	if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return ''
	const s = Math.max(0, Math.floor(seconds))
	const h = Math.floor(s / 3600)
	const m = Math.floor((s % 3600) / 60)
	const ss = String(s % 60).padStart(2, '0')
	return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`
}

/** Seconds left until an ISO time (null when there is no end). Rounded up, like a countdown. */
export function secondsUntil(iso: string | null | undefined, now: number): number | null {
	if (!iso) return null
	const t = Date.parse(iso)
	if (Number.isNaN(t)) return null
	return Math.max(0, Math.ceil((t - now) / 1000))
}

/** Seconds since an ISO time. */
export function secondsSince(iso: string | null | undefined, now: number): number | null {
	if (!iso) return null
	const t = Date.parse(iso)
	if (Number.isNaN(t)) return null
	return Math.max(0, Math.floor((now - t) / 1000))
}

/** "12:34" in local time. */
export function hhmm(iso: string | null | undefined): string {
	if (!iso) return ''
	const d = new Date(iso)
	if (Number.isNaN(d.getTime())) return ''
	return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

/** Keep button text short. */
export function clip(s: string | null | undefined, max: number): string {
	const t = (s ?? '').replace(/\s+/g, ' ').trim()
	return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t
}

/**
 * Turns CharityBroadcastSystem's state into flat values for variables and feedbacks.
 * Pure functions (state + lists + clock in, values out).
 */
import type { DonationDto, GoalDto, PollDto, ShowEventDto, StateV1 } from './cbs.js'
import type { Lists } from './client.js'
import { clip, clock, hhmm, kr, krShort, secondsSince, secondsUntil } from './format.js'

export type Value = string | number | boolean

export const HELD: DonationDto['presentationStatus'][] = ['held', 'hold_window']
export const WAITING: DonationDto['presentationStatus'][] = ['queued', 'scheduled']

export const held = (s: StateV1 | null): DonationDto[] =>
	(s?.queue ?? []).filter((d) => HELD.includes(d.presentationStatus))
export const waiting = (s: StateV1 | null): DonationDto[] =>
	(s?.queue ?? []).filter((d) => WAITING.includes(d.presentationStatus))

// ------------------------------------------------------------------ donations

export const DONATION_FIELDS = {
	name: 'Name (as shown)',
	amount: 'Amount (number)',
	amount_fmt: 'Amount ("1 500")',
	amount_short: 'Amount, short ("12,4k")',
	message: 'Message',
	message_short: 'Message, first 40 characters',
	level: 'Level (small, medium, large …)',
	status: 'Status (held, queued, shown …)',
	time: 'Time donated (hh:mm)',
	wait: 'Waiting for (m:ss)',
	auto_release: 'Auto-release in (m:ss)',
	test: 'Is a test donation',
} as const
export type DonationField = keyof typeof DONATION_FIELDS

export function donationFields(d: DonationDto | null | undefined, now: number): Record<DonationField, Value> {
	return {
		name: d?.displayName ?? '',
		amount: d?.amount ?? 0,
		amount_fmt: d ? kr(d.amount) : '',
		amount_short: d ? krShort(d.amount) : '',
		message: d?.message ?? '',
		message_short: clip(d?.message, 40),
		level: d?.level ?? '',
		status: d?.presentationStatus ?? '',
		time: hhmm(d?.occurredAt),
		wait: d ? clock(secondsSince(d.heldSince ?? d.occurredAt, now)) : '',
		auto_release: d?.autoReleaseAt ? clock(secondsUntil(d.autoReleaseAt, now)) : '',
		test: d?.isTest ?? false,
	}
}

export type DonationTarget = 'current' | 'last' | 'oldest_held' | 'next'
export function donationFor(s: StateV1 | null, target: DonationTarget): DonationDto | null {
	if (!s) return null
	switch (target) {
		case 'current':
			return s.current
		case 'last':
			return s.latest[0] ?? null
		case 'oldest_held':
			return held(s)[0] ?? null
		case 'next':
			return waiting(s)[0] ?? null
	}
}

// ------------------------------------------------------------------ show events (countdowns, trains, counters, competitions)

export const EVENT_FIELDS = {
	title: 'Title',
	kind: 'Kind (countdown, train, counter, lowest_unique, raffle)',
	status: 'Status (ready, active, ended)',
	time: 'Time left (m:ss) — countdowns and trains',
	seconds_left: 'Seconds left (number)',
	added: 'Time added by donations (m:ss)',
	count: 'Counter total (number; the real total even when hidden)',
	count_label: 'Counter total with unit ("42 situps")',
	unit: 'Counter unit',
	raised: 'Raised while active (number)',
	raised_fmt: 'Raised while active ("12 400")',
	donations: 'Donations while active',
	price: 'Current price ("5 kr/s", "50 kr/situp")',
	last: 'Last effect ("+40 s Anna")',
	tickets: 'Raffle: tickets',
	people: 'Raffle: people',
	winner: 'Raffle: latest winner',
	leader: 'Lowest unique: current leader',
	bids: 'Lowest unique: bids',
	showing: 'Shown on the overlay',
	headline: 'The main value for this kind (time, count, tickets or bids)',
} as const
export type EventField = keyof typeof EVENT_FIELDS

const KIND_LABEL: Record<string, string> = {
	countdown: 'Countdown',
	train: 'Train',
	counter: 'Counter',
	lowest_unique: 'Lowest unique',
	raffle: 'Raffle',
}
export const kindLabel = (k: string): string => KIND_LABEL[k] ?? k

export function eventFields(e: ShowEventDto | null | undefined, now: number): Record<EventField, Value> {
	const left = e && e.status === 'active' ? secondsUntil(e.endsAt, now) : null
	const count = e ? (e.realCount ?? e.count ?? 0) : 0
	const timed = e?.kind === 'countdown' || e?.kind === 'train'
	const unit = e?.unitLabel ?? ''
	const lastWinner = e?.raffle?.winners?.at(-1)?.name ?? ''
	const leader = e?.lowestUnique?.leader
	let headline = ''
	if (e) {
		if (timed) headline = left !== null ? clock(left) : e.status === 'ended' ? '0:00' : 'READY'
		else if (e.kind === 'counter') headline = kr(count)
		else if (e.kind === 'raffle') headline = kr(e.raffle?.tickets ?? 0)
		else if (e.kind === 'lowest_unique') headline = kr(e.lowestUnique?.bids ?? 0)
	}
	return {
		title: e?.title ?? '',
		kind: e?.kind ?? '',
		status: e?.status ?? '',
		time: left !== null ? clock(left) : '',
		seconds_left: left ?? 0,
		added: e?.addedSeconds ? clock(e.addedSeconds) : '',
		count,
		count_label: e ? `${kr(count)}${unit ? ` ${unit}` : ''}` : '',
		unit,
		raised: e?.raised ?? 0,
		raised_fmt: e ? kr(e.raised) : '',
		donations: e?.donations ?? 0,
		price:
			e?.pricePerUnit !== null && e?.pricePerUnit !== undefined
				? `${kr(e.pricePerUnit)} kr/${timed ? 's' : unit || 'st'}`
				: '',
		last: e?.last ? clip(`${e.last.label} ${e.last.name}`, 30) : '',
		tickets: e?.raffle?.tickets ?? 0,
		people: e?.raffle?.people ?? 0,
		winner: lastWinner,
		leader: leader ? clip(`${leader.amount ?? '?'} kr ${leader.name ?? ''}`, 30) : '',
		bids: e?.lowestUnique?.bids ?? 0,
		showing: e?.showing ?? false,
		headline,
	}
}

/** The freshest copy of an event: the live state has up-to-date totals; the list has every event. */
export function findEvent(s: StateV1 | null, l: Lists, id: string): ShowEventDto | null {
	return s?.events.find((e) => e.id === id) ?? l.showEvents.find((e) => e.id === id) ?? null
}

/** Events for the numbered slots: active ones (ending soonest first), then ones shown on the overlay. */
export function eventSlots(s: StateV1 | null): ShowEventDto[] {
	const ev = [...(s?.events ?? [])]
	const rank = (e: ShowEventDto) => (e.status === 'active' ? 0 : e.showing ? 1 : 2)
	return ev.sort(
		(a, b) => rank(a) - rank(b) || (Date.parse(a.endsAt ?? '') || Infinity) - (Date.parse(b.endsAt ?? '') || Infinity),
	)
}

// ------------------------------------------------------------------ goals

export const GOAL_FIELDS = {
	title: 'Title',
	status: 'Status (upcoming, active, achieved, failed, cancelled)',
	percent: 'Percent reached (0–100, number)',
	progress: 'Progress (number)',
	progress_fmt: 'Progress ("8 400")',
	target_fmt: 'Target ("10 000")',
	remaining_fmt: 'Remaining ("1 600")',
	time: 'Time left (m:ss), for time-limited goals',
	seconds_left: 'Seconds left (number)',
} as const
export type GoalField = keyof typeof GOAL_FIELDS

export function goalFields(g: GoalDto | null | undefined, now: number): Record<GoalField, Value> {
	const left = g && g.status === 'active' ? secondsUntil(g.endsAt, now) : null
	return {
		title: g?.title ?? '',
		status: g?.status ?? '',
		percent: g ? Math.max(0, Math.min(100, Math.round(g.percent))) : 0,
		progress: g?.progress ?? 0,
		progress_fmt: g ? kr(g.progress) : '',
		target_fmt: g ? kr(g.target) : '',
		remaining_fmt: g ? kr(g.remaining) : '',
		time: left !== null ? clock(left) : '',
		seconds_left: left ?? 0,
	}
}

export function findGoal(s: StateV1 | null, l: Lists, id: string): GoalDto | null {
	return s?.goals.find((g) => g.id === id) ?? l.goals.find((g) => g.id === id) ?? null
}

/** Goals for the numbered slots: active first, then upcoming, then just achieved. */
export function goalSlots(s: StateV1 | null): GoalDto[] {
	const rank = (g: GoalDto) => (g.status === 'active' ? 0 : g.status === 'upcoming' ? 1 : 2)
	return [...(s?.goals ?? [])].sort((a, b) => rank(a) - rank(b))
}

// ------------------------------------------------------------------ polls

export const POLL_FIELDS = {
	title: 'Title',
	status: 'Status (draft, open, closed)',
	leader: 'Leading option',
	leader_percent: 'Leading option, percent (number)',
	total_fmt: 'Total ("12 400")',
	summary: 'All options ("A 40% · B 60%")',
	time: 'Closes in (m:ss)',
	result_shown: 'Result shown on the overlay',
} as const
export type PollField = keyof typeof POLL_FIELDS

export function pollFields(p: PollDto | null | undefined, now: number): Record<PollField, Value> {
	const top = p ? [...p.options].sort((a, b) => b.value - a.value)[0] : undefined
	const left = p && p.status === 'open' ? secondsUntil(p.closesAt, now) : null
	return {
		title: p?.title ?? '',
		status: p?.status ?? '',
		leader: top && top.value > 0 ? top.label : '',
		leader_percent: top ? Math.round(top.percent) : 0,
		total_fmt: p ? kr(p.total) : '',
		summary: p ? p.options.map((o) => `${o.code || o.label} ${Math.round(o.percent)}%`).join(' · ') : '',
		time: left !== null ? clock(left) : '',
		result_shown: p?.resultShown ?? false,
	}
}

export function findPoll(s: StateV1 | null, l: Lists, id: string): PollDto | null {
	return s?.polls.find((p) => p.id === id) ?? l.polls.find((p) => p.id === id) ?? null
}

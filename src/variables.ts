import type { CompanionVariableDefinitions } from '@companion-module/base'
import type { StateV1 } from './cbs.js'
import type { ConnectionState, Lists } from './client.js'
import { clip, kr, krShort } from './format.js'
import {
	DONATION_FIELDS,
	EVENT_FIELDS,
	GOAL_FIELDS,
	POLL_FIELDS,
	donationFields,
	eventFields,
	eventSlots,
	goalFields,
	goalSlots,
	held,
	pollFields,
	waiting,
	type DonationField,
	type EventField,
	type GoalField,
	type PollField,
	type Value,
} from './model.js'

export const GOAL_SLOTS = 3
export const EVENT_SLOTS = 3

export type VariablesSchema = Record<string, Value>

const CURRENT: DonationField[] = ['name', 'amount', 'amount_fmt', 'amount_short', 'message', 'message_short', 'level']
const LAST: DonationField[] = ['name', 'amount', 'amount_fmt', 'amount_short', 'message_short', 'level', 'time']
const HELD_F: DonationField[] = ['name', 'amount_fmt', 'amount_short', 'wait', 'auto_release']
const GOAL_F = Object.keys(GOAL_FIELDS) as GoalField[]
const EVENT_F: EventField[] = [
	'title',
	'kind',
	'status',
	'time',
	'seconds_left',
	'headline',
	'count',
	'count_label',
	'raised_fmt',
	'price',
	'last',
	'showing',
]
const POLL_F = Object.keys(POLL_FIELDS) as PollField[]

export function variableDefinitions(): CompanionVariableDefinitions<VariablesSchema> {
	const d: Record<string, { name: string }> = {
		connected: { name: 'Connected to CharityBroadcastSystem' },
		status_text: { name: 'Connection status, in words' },
		production_name: { name: 'Production name' },
		production_slug: { name: 'Production slug' },
		total: { name: 'On-air total (number)' },
		total_fmt: { name: 'On-air total ("123 456")' },
		total_short: { name: 'On-air total, short ("123k")' },
		official: { name: 'Official total (number)' },
		official_fmt: { name: 'Official total ("123 456")' },
		held_amount_fmt: { name: 'Amount waiting in holds ("2 500")' },
		donation_count: { name: 'Number of donations' },
		queue_paused: { name: 'Popup queue paused' },
		queue_count: { name: 'Donations waiting to be shown' },
		held_count: { name: 'Donations held for moderation' },
		showing: { name: 'A donation is on screen now' },
		now_playing: { name: 'Schedule: now' },
		up_next: { name: 'Schedule: up next' },
		rank: { name: 'Leaderboard position (number, 0 = unknown)' },
		rank_text: { name: 'Leaderboard position ("#3")' },
		goal_count: { name: 'Goals active or upcoming' },
		event_count: { name: 'Trains, timers and competitions running or shown' },
		alert_count: { name: 'Open alerts' },
		alert_title: { name: 'Latest open alert' },
		alert_severity: { name: 'Latest open alert: severity (info, warning, urgent)' },
		last_spell: { name: 'Last spell drawn on the blackboard' },
	}
	for (const f of CURRENT) d[`current_${f}`] = { name: `On screen now: ${DONATION_FIELDS[f]}` }
	for (const f of LAST) d[`last_${f}`] = { name: `Latest donation: ${DONATION_FIELDS[f]}` }
	for (const f of HELD_F) d[`held_${f}`] = { name: `Oldest held donation: ${DONATION_FIELDS[f]}` }
	for (let i = 1; i <= GOAL_SLOTS; i++)
		for (const f of GOAL_F) d[`goal_${i}_${f}`] = { name: `Goal ${i}: ${GOAL_FIELDS[f]}` }
	for (let i = 1; i <= EVENT_SLOTS; i++)
		for (const f of EVENT_F) d[`event_${i}_${f}`] = { name: `Event ${i}: ${EVENT_FIELDS[f]}` }
	for (const f of POLL_F) d[`poll_${f}`] = { name: `Open vote: ${POLL_FIELDS[f]}` }
	return d
}

const STATUS_TEXT: Record<ConnectionState['status'], string> = {
	ok: 'Connected',
	connecting: 'Connecting…',
	auth: 'Not allowed',
	error: 'Offline',
	config: 'Not set up',
	partial: 'Partly loaded',
}

export function variableValues(s: StateV1 | null, l: Lists, conn: ConnectionState, now: number): VariablesSchema {
	const h = held(s)
	const openAlerts = l.alerts.filter((a) => !a.acknowledgedAt && !a.resolvedAt)
	const rank = s?.leaderboard?.rank ?? 0
	const v: VariablesSchema = {
		connected: conn.status === 'ok',
		status_text: STATUS_TEXT[conn.status],
		production_name: s?.production.name ?? '',
		production_slug: s?.production.slug ?? '',
		total: s?.totals.onAir ?? 0,
		total_fmt: s ? kr(s.totals.onAir) : '–',
		total_short: s ? krShort(s.totals.onAir) : '–',
		official: s?.totals.official ?? 0,
		official_fmt: s ? kr(s.totals.official) : '–',
		held_amount_fmt: s ? kr(s.totals.held) : '–',
		donation_count: s?.totals.donationCount ?? 0,
		queue_paused: l.queuePaused,
		queue_count: waiting(s).length,
		held_count: h.length,
		showing: !!s?.current,
		now_playing: s?.nowPlaying ?? '',
		up_next: s?.upNext ?? '',
		rank,
		rank_text: rank ? `#${rank}` : '',
		goal_count: s?.goals.filter((g) => g.status === 'active' || g.status === 'upcoming').length ?? 0,
		event_count: s?.events.filter((e) => e.status === 'active' || e.showing).length ?? 0,
		alert_count: openAlerts.length,
		alert_title: clip(openAlerts[0]?.title, 40),
		alert_severity: openAlerts[0]?.severity ?? '',
		last_spell: s?.board?.lastSpell?.label || s?.board?.lastSpell?.name || '',
	}
	const put = <F extends string>(prefix: string, fields: F[], values: Record<F, Value>) => {
		for (const f of fields) v[`${prefix}${f}`] = values[f]
	}
	put('current_', CURRENT, donationFields(s?.current, now))
	put('last_', LAST, donationFields(s?.latest[0], now))
	put('held_', HELD_F, donationFields(h[0], now))
	const goals = goalSlots(s)
	for (let i = 1; i <= GOAL_SLOTS; i++) put(`goal_${i}_`, GOAL_F, goalFields(goals[i - 1], now))
	const events = eventSlots(s)
	for (let i = 1; i <= EVENT_SLOTS; i++) put(`event_${i}_`, EVENT_F, eventFields(events[i - 1], now))
	put('poll_', POLL_F, pollFields(s?.polls.find((p) => p.status === 'open') ?? s?.polls[0], now))
	return v
}

/** Only the values that changed since the last call (Companion rate-limits variable updates). */
export function diffValues(prev: VariablesSchema, next: VariablesSchema): Partial<VariablesSchema> {
	const out: Partial<VariablesSchema> = {}
	for (const [k, val] of Object.entries(next)) if (prev[k] !== val) out[k] = val
	return out
}

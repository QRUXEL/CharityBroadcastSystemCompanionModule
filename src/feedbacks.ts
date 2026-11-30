import type { CompanionFeedbackDefinitions, DropdownChoice } from '@companion-module/base'
import { eventChoices } from './actions.js'
import {
	DONATION_FIELDS,
	EVENT_FIELDS,
	GOAL_FIELDS,
	POLL_FIELDS,
	donationFields,
	donationFor,
	eventFields,
	findEvent,
	findGoal,
	findPoll,
	goalFields,
	held,
	pollFields,
	type DonationField,
	type DonationTarget,
	type EventField,
	type GoalField,
	type PollField,
} from './model.js'
import { C } from './palette.js'
import { emptyLists } from './client.js'
import { studioFeedbacks } from './studio.js'
import { extrasFeedbacks } from './showExtras.js'
import type ModuleInstance from './main.js'

export type FeedbacksSchema = {
	connected: { type: 'boolean'; options: Record<string, never> }
	queue_paused: { type: 'boolean'; options: Record<string, never> }
	has_held: { type: 'boolean'; options: { min: number } }
	donation_showing: { type: 'boolean'; options: { level: string } }
	event_state: { type: 'boolean'; options: { event: string; state: string } }
	event_ending: { type: 'boolean'; options: { event: string; seconds: number } }
	goal_state: { type: 'boolean'; options: { goal: string; state: string } }
	poll_state: { type: 'boolean'; options: { poll: string; state: string } }
	alert_open: { type: 'boolean'; options: { severity: string } }
	event_field: { type: 'value'; options: { event: string; field: string } }
	goal_field: { type: 'value'; options: { goal: string; field: string } }
	poll_field: { type: 'value'; options: { poll: string; field: string } }
	donation_field: { type: 'value'; options: { target: string; field: string } }
}

/** Value feedbacks whose result depends on the clock (re-checked every second). */
export const TIMED_FEEDBACKS = ['event_field', 'goal_field', 'poll_field', 'donation_field', 'event_ending'] as const

const fieldChoices = (fields: Record<string, string>): DropdownChoice<string>[] =>
	Object.entries(fields).map(([id, label]) => ({ id, label }))
const DONATION_TARGETS: DropdownChoice<string>[] = [
	{ id: 'current', label: 'On screen now' },
	{ id: 'last', label: 'The latest donation' },
	{ id: 'oldest_held', label: 'The oldest held donation' },
	{ id: 'next', label: 'Next in the queue' },
]
const SEVERITIES = ['info', 'warning', 'urgent']

export function updateFeedbacks(self: ModuleInstance): void {
	const s = () => self.client?.state ?? null
	const l = () => self.client?.lists ?? emptyLists()
	const events = eventChoices(l().showEvents)
	const goals = l().goals.map((g) => ({ id: g.id, label: g.title }))
	const polls = l().polls.map((p) => ({ id: p.id, label: p.title }))
	const first = (c: DropdownChoice<string>[]) => c[0]?.id ?? ''

	const feedbacks: CompanionFeedbackDefinitions<FeedbacksSchema> = {
		connected: {
			type: 'boolean',
			name: 'Connected to CharityBroadcastSystem',
			defaultStyle: { bgcolor: C.green },
			options: [],
			callback: () => self.client?.connection.status === 'ok',
		},
		queue_paused: {
			type: 'boolean',
			name: 'Popups: the queue is paused',
			defaultStyle: { bgcolor: C.red, color: C.white },
			options: [],
			callback: () => l().queuePaused,
		},
		has_held: {
			type: 'boolean',
			name: 'Donations: some are held for moderation',
			defaultStyle: { bgcolor: C.orange, color: C.black },
			options: [{ type: 'number', id: 'min', label: 'At least', default: 1, min: 1, max: 1000 }],
			callback: ({ options }) => held(s()).length >= options.min,
		},
		donation_showing: {
			type: 'boolean',
			name: 'Donations: one is on screen now',
			defaultStyle: { bgcolor: C.green, color: C.white },
			options: [
				{
					type: 'textinput',
					id: 'level',
					label: 'Only for level (empty = any)',
					tooltip: 'A level name from the settings, e.g. large',
					default: '',
				},
			],
			callback: ({ options }) => {
				const d = s()?.current
				return !!d && (!options.level || d.level === options.level.trim())
			},
		},
		event_state: {
			type: 'boolean',
			name: 'Trains & timers: state',
			defaultStyle: { bgcolor: C.cyanDark, color: C.white },
			options: [
				{ type: 'dropdown', id: 'event', label: 'Event', default: first(events), choices: events, allowCustom: true },
				{
					type: 'dropdown',
					id: 'state',
					label: 'Is',
					default: 'active',
					choices: [
						{ id: 'active', label: 'Running' },
						{ id: 'ready', label: 'Ready (not started)' },
						{ id: 'ended', label: 'Ended' },
						{ id: 'showing', label: 'Shown on the overlay' },
						{ id: 'hidden', label: 'Counter total hidden' },
					],
				},
			],
			callback: ({ options }) => {
				const e = findEvent(s(), l(), options.event)
				if (!e) return false
				if (options.state === 'showing') return e.showing
				if (options.state === 'hidden') return e.hidden && !e.revealed
				return e.status === options.state
			},
		},
		event_ending: {
			type: 'boolean',
			name: 'Trains & timers: running out',
			defaultStyle: { bgcolor: C.red, color: C.white },
			options: [
				{ type: 'dropdown', id: 'event', label: 'Event', default: first(events), choices: events, allowCustom: true },
				{ type: 'number', id: 'seconds', label: 'Seconds left or less', default: 30, min: 1, max: 86400 },
			],
			callback: ({ options }) => {
				const e = findEvent(s(), l(), options.event)
				if (!e || e.status !== 'active' || !e.endsAt) return false
				return Date.parse(e.endsAt) - Date.now() <= options.seconds * 1000
			},
		},
		goal_state: {
			type: 'boolean',
			name: 'Goals: state',
			defaultStyle: { bgcolor: C.green, color: C.white },
			options: [
				{ type: 'dropdown', id: 'goal', label: 'Goal', default: first(goals), choices: goals, allowCustom: true },
				{
					type: 'dropdown',
					id: 'state',
					label: 'Is',
					default: 'achieved',
					choices: ['upcoming', 'active', 'achieved', 'failed', 'cancelled'].map((x) => ({ id: x, label: x })),
				},
			],
			callback: ({ options }) => findGoal(s(), l(), options.goal)?.status === options.state,
		},
		poll_state: {
			type: 'boolean',
			name: 'Votes: state',
			defaultStyle: { bgcolor: C.purple, color: C.white },
			options: [
				{ type: 'dropdown', id: 'poll', label: 'Vote', default: first(polls), choices: polls, allowCustom: true },
				{
					type: 'dropdown',
					id: 'state',
					label: 'Is',
					default: 'open',
					choices: [
						{ id: 'open', label: 'Open' },
						{ id: 'closed', label: 'Closed' },
						{ id: 'result', label: 'Result shown on the overlay' },
					],
				},
			],
			callback: ({ options }) => {
				const p = findPoll(s(), l(), options.poll)
				if (!p) return false
				return options.state === 'result' ? p.resultShown : p.status === options.state
			},
		},
		alert_open: {
			type: 'boolean',
			name: 'Alerts: one is open',
			defaultStyle: { bgcolor: C.orange, color: C.black },
			options: [
				{
					type: 'dropdown',
					id: 'severity',
					label: 'At least',
					default: 'warning',
					choices: SEVERITIES.map((x) => ({ id: x, label: x })),
				},
			],
			callback: ({ options }) => {
				const min = SEVERITIES.indexOf(options.severity)
				return l().alerts.some((a) => !a.acknowledgedAt && !a.resolvedAt && SEVERITIES.indexOf(a.severity) >= min)
			},
		},

		// value feedbacks: drive a button's own local variables (one button per event/goal/vote)
		event_field: {
			type: 'value',
			name: 'Trains & timers: a value (for local variables)',
			description: 'Use as a feedback-based local variable, e.g. $(local:time) on the button.',
			options: [
				{ type: 'dropdown', id: 'event', label: 'Event', default: first(events), choices: events, allowCustom: true },
				{ type: 'dropdown', id: 'field', label: 'Value', default: 'headline', choices: fieldChoices(EVENT_FIELDS) },
			],
			callback: ({ options }) =>
				eventFields(findEvent(s(), l(), options.event), Date.now())[options.field as EventField] ?? '',
		},
		goal_field: {
			type: 'value',
			name: 'Goals: a value (for local variables)',
			options: [
				{ type: 'dropdown', id: 'goal', label: 'Goal', default: first(goals), choices: goals, allowCustom: true },
				{ type: 'dropdown', id: 'field', label: 'Value', default: 'percent', choices: fieldChoices(GOAL_FIELDS) },
			],
			callback: ({ options }) =>
				goalFields(findGoal(s(), l(), options.goal), Date.now())[options.field as GoalField] ?? '',
		},
		poll_field: {
			type: 'value',
			name: 'Votes: a value (for local variables)',
			options: [
				{ type: 'dropdown', id: 'poll', label: 'Vote', default: first(polls), choices: polls, allowCustom: true },
				{ type: 'dropdown', id: 'field', label: 'Value', default: 'leader', choices: fieldChoices(POLL_FIELDS) },
			],
			callback: ({ options }) =>
				pollFields(findPoll(s(), l(), options.poll), Date.now())[options.field as PollField] ?? '',
		},
		donation_field: {
			type: 'value',
			name: 'Donations: a value (for local variables)',
			options: [
				{ type: 'dropdown', id: 'target', label: 'Donation', default: 'current', choices: DONATION_TARGETS },
				{ type: 'dropdown', id: 'field', label: 'Value', default: 'name', choices: fieldChoices(DONATION_FIELDS) },
			],
			callback: ({ options }) =>
				donationFields(donationFor(s(), options.target as DonationTarget), Date.now())[
					options.field as DonationField
				] ?? '',
		},
	}
	self.setFeedbackDefinitions({ ...feedbacks, ...studioFeedbacks(self), ...extrasFeedbacks(self) })
}

import type { CompanionActionDefinitions, DropdownChoice } from '@companion-module/base'
import { MOODS, type DonationDto, type ShowEventDto } from './cbs.js'
import { held, kindLabel, waiting } from './model.js'
import { emptyLists } from './client.js'
import { studioActions } from './studio.js'
import { extrasActions } from './showExtras.js'
import type ModuleInstance from './main.js'

export type ActionsSchema = {
	queue: { options: { mode: string } }
	moderate: { options: { target: string; action: string } }
	release_all: { options: Record<string, never> }
	test_donation: { options: { amount: number; name: string; message: string } }
	event: { options: { event: string; op: string; seconds: number; units: number } }
	event_draw: { options: { event: string }; result: string }
	goal: { options: { goal: string; op: string; minutes: number } }
	poll: { options: { poll: string; op: string } }
	schedule: { options: { op: string; item: string } }
	up_next: { options: { text: string } }
	mood: { options: { mood: string } }
	spell: { options: { spell: string } }
	wands_message: { options: { text: string; seconds: number } }
	train_break: { options: Record<string, never> }
	alert_ack: { options: { which: string } }
}

export const EVENT_OPS: DropdownChoice<string>[] = [
	{ id: 'start', label: 'Start (from zero)' },
	{ id: 'stop', label: 'Stop' },
	{ id: 'resume', label: 'Resume an ended one (+ seconds)' },
	{ id: 'time', label: 'Add or remove time (seconds)' },
	{ id: 'count', label: 'Add or remove from a counter (units)' },
	{ id: 'toggle_show', label: 'Toggle: show on the overlay' },
	{ id: 'show', label: 'Show on the overlay' },
	{ id: 'unshow', label: 'Hide from the overlay' },
	{ id: 'reveal', label: 'Reveal a hidden counter' },
	{ id: 'hide', label: 'Hide the counter total again' },
	{ id: 'draw', label: 'Raffle: spin the wheel' },
	{ id: 'clear_spin', label: 'Raffle: clear the wheel' },
	{ id: 'reset', label: 'Reset (back to ready)' },
]

export const eventChoices = (events: ShowEventDto[]): DropdownChoice<string>[] =>
	events.map((e) => ({
		id: e.id,
		label: `${e.title} (${kindLabel(e.kind)}${e.status === 'active' ? ', running' : ''})`,
	}))

const pick = (choices: DropdownChoice<string>[], empty: string): DropdownChoice<string>[] =>
	choices.length ? choices : [{ id: '', label: empty }]

export function updateActions(self: ModuleInstance): void {
	const c = self.client
	const l = () => c?.lists ?? emptyLists()
	const call = async <T = unknown>(method: string, path: string, body?: unknown): Promise<T> => {
		if (!c) throw new Error('not connected')
		try {
			return await c.prod<T>(method, path, body)
		} catch (e) {
			self.log('warn', `${method} ${path} failed: ${e instanceof Error ? e.message : String(e)}`)
			throw e
		}
	}

	const events = pick(eventChoices(l().showEvents), 'No trains, timers or competitions yet')
	const goals = pick(
		l().goals.map((g) => ({ id: g.id, label: `${g.title} (${g.status})` })),
		'No goals yet',
	)
	const polls = pick(
		l().polls.map((p) => ({ id: p.id, label: `${p.title} (${p.status})` })),
		'No votes yet',
	)
	const items = pick(
		l()
			.schedule.filter((i) => i.status !== 'cancelled')
			.map((i) => ({ id: i.id, label: `${i.title} (${i.status})` })),
		'The schedule is empty',
	)
	const spells = pick(
		l().spells.map((s) => ({ id: s.id, label: s.label || s.name })),
		'No blackboard spells yet',
	)

	const actions: CompanionActionDefinitions<ActionsSchema> = {
		queue: {
			name: 'Popups: pause / resume the queue',
			options: [
				{
					type: 'dropdown',
					id: 'mode',
					label: 'Do',
					default: 'toggle',
					choices: [
						{ id: 'toggle', label: 'Toggle' },
						{ id: 'pause', label: 'Pause' },
						{ id: 'resume', label: 'Resume' },
					],
				},
			],
			callback: async ({ options }) => {
				const pause = options.mode === 'toggle' ? !l().queuePaused : options.mode === 'pause'
				await call('POST', `/queue/${pause ? 'pause' : 'resume'}`)
			},
		},

		moderate: {
			name: 'Donations: release, hold or skip',
			description: 'Acts on the oldest held donation, or the next one waiting to be shown.',
			options: [
				{
					type: 'dropdown',
					id: 'target',
					label: 'Donation',
					default: 'oldest_held',
					choices: [
						{ id: 'oldest_held', label: 'The oldest held donation' },
						{ id: 'next', label: 'The next donation in the queue' },
					],
				},
				{
					type: 'dropdown',
					id: 'action',
					label: 'Do',
					default: 'release',
					choices: [
						{ id: 'release', label: 'Release (show it)' },
						{ id: 'hold', label: 'Hold it' },
						{ id: 'skip', label: 'Skip it (never shown)' },
					],
				},
			],
			callback: async ({ options }) => {
				const s = c?.state ?? null
				const d: DonationDto | undefined = options.target === 'next' ? waiting(s)[0] : held(s)[0]
				if (!d) {
					self.log('info', options.target === 'next' ? 'nothing is waiting in the queue' : 'no donation is held')
					return
				}
				await call('POST', `/donations/${d.id}/moderate`, { action: options.action })
			},
		},

		release_all: {
			name: 'Donations: release everything held',
			options: [],
			callback: async () => {
				for (const d of held(c?.state ?? null)) await call('POST', `/donations/${d.id}/moderate`, { action: 'release' })
			},
		},

		test_donation: {
			name: 'Donations: add a test donation (never counted)',
			options: [
				{ type: 'number', id: 'amount', label: 'Amount', default: 500, min: 1, max: 1_000_000 },
				{ type: 'textinput', id: 'name', label: 'Name', default: 'Companion test', useVariables: true },
				{ type: 'textinput', id: 'message', label: 'Message', default: 'Testing, testing!', useVariables: true },
			],
			callback: async ({ options }) => {
				await call('POST', '/donations', {
					amount: Number(options.amount),
					name: options.name || null,
					message: options.message || null,
					test: true,
				})
			},
		},

		event: {
			name: 'Trains & timers: control',
			description: 'Countdowns, trains, counters, lowest-unique competitions and raffles.',
			options: [
				{
					type: 'dropdown',
					id: 'event',
					label: 'Event',
					default: events[0].id,
					choices: events,
					allowCustom: true,
					minChoicesForSearch: 8,
				},
				{ type: 'dropdown', id: 'op', label: 'Do', default: 'start', choices: EVENT_OPS },
				{
					type: 'number',
					id: 'seconds',
					label: 'Seconds (negative removes time)',
					default: 60,
					min: -86400,
					max: 86400,
					isVisibleExpression: `$(options:op) == 'time' || $(options:op) == 'resume'`,
				},
				{
					type: 'number',
					id: 'units',
					label: 'Units (negative removes)',
					default: 1,
					min: -100000,
					max: 100000,
					isVisibleExpression: `$(options:op) == 'count'`,
				},
			],
			callback: async ({ options }) => {
				if (!options.event) return
				let op = options.op
				if (op === 'toggle_show') {
					const e =
						c?.state?.events.find((x) => x.id === options.event) ?? l().showEvents.find((x) => x.id === options.event)
					op = e?.showing ? 'unshow' : 'show'
				}
				const body =
					op === 'time' || op === 'resume'
						? { seconds: options.seconds }
						: op === 'count'
							? { units: options.units }
							: {}
				await call('POST', `/show-events/${options.event}/${op}`, body)
			},
		},

		event_draw: {
			name: 'Trains & timers: draw a raffle winner (returns the name)',
			description: 'Spins the wheel. The result is the winner, so you can store it in a variable.',
			options: [
				{ type: 'dropdown', id: 'event', label: 'Raffle', default: events[0].id, choices: events, allowCustom: true },
			],
			hasResult: true,
			callback: async ({ options }) => {
				if (!options.event) return ''
				const e = await call<ShowEventDto>('POST', `/show-events/${options.event}/draw`, {})
				return e?.raffle?.winners?.at(-1)?.name ?? ''
			},
		},

		goal: {
			name: 'Goals: start, extend, cancel or mark achieved',
			options: [
				{ type: 'dropdown', id: 'goal', label: 'Goal', default: goals[0].id, choices: goals, allowCustom: true },
				{
					type: 'dropdown',
					id: 'op',
					label: 'Do',
					default: 'start',
					choices: [
						{ id: 'start', label: 'Start now' },
						{ id: 'extend', label: 'Extend (minutes)' },
						{ id: 'cancel', label: 'Cancel' },
						{ id: 'achieve', label: 'Mark achieved' },
					],
				},
				{
					type: 'number',
					id: 'minutes',
					label: 'Minutes',
					default: 5,
					min: 1,
					max: 1440,
					isVisibleExpression: `$(options:op) == 'extend' || $(options:op) == 'start'`,
				},
			],
			callback: async ({ options }) => {
				if (!options.goal) return
				const body = options.op === 'extend' || options.op === 'start' ? { minutes: options.minutes } : {}
				await call('POST', `/goals/${options.goal}/${options.op}`, body)
			},
		},

		poll: {
			name: 'Votes: open, close or show the result',
			options: [
				{ type: 'dropdown', id: 'poll', label: 'Vote', default: polls[0].id, choices: polls, allowCustom: true },
				{
					type: 'dropdown',
					id: 'op',
					label: 'Do',
					default: 'open',
					choices: [
						{ id: 'open', label: 'Open' },
						{ id: 'close', label: 'Close' },
						{ id: 'toggle', label: 'Toggle open / closed' },
						{ id: 'show_result', label: 'Show the result on the overlay' },
						{ id: 'hide_result', label: 'Hide the result' },
						{ id: 'toggle_result', label: 'Toggle the result' },
					],
				},
			],
			callback: async ({ options }) => {
				if (!options.poll) return
				const p = c?.state?.polls.find((x) => x.id === options.poll) ?? l().polls.find((x) => x.id === options.poll)
				const patch: Record<string, unknown> = {}
				switch (options.op) {
					case 'open':
						patch.status = 'open'
						break
					case 'close':
						patch.status = 'closed'
						break
					case 'toggle':
						patch.status = p?.status === 'open' ? 'closed' : 'open'
						break
					case 'show_result':
						patch.resultShown = true
						break
					case 'hide_result':
						patch.resultShown = false
						break
					case 'toggle_result':
						patch.resultShown = !p?.resultShown
						break
				}
				await call('PATCH', `/polls/${options.poll}`, patch)
			},
		},

		schedule: {
			name: 'Schedule: start or end an item',
			options: [
				{
					type: 'dropdown',
					id: 'op',
					label: 'Do',
					default: 'next',
					choices: [
						{ id: 'next', label: 'Start the next planned item' },
						{ id: 'start', label: 'Start this item' },
						{ id: 'end', label: 'End the live item' },
					],
				},
				{
					type: 'dropdown',
					id: 'item',
					label: 'Item',
					default: items[0].id,
					choices: items,
					allowCustom: true,
					isVisibleExpression: `$(options:op) == 'start'`,
				},
			],
			callback: async ({ options }) => {
				const sched = l().schedule
				if (options.op === 'end') {
					const live = sched.find((i) => i.status === 'live')
					if (live) await call('POST', `/schedule/${live.id}/end`)
					return
				}
				const id = options.op === 'next' ? sched.find((i) => i.status === 'planned')?.id : options.item
				if (id) await call('POST', `/schedule/${id}/start`)
				else self.log('info', 'no planned schedule item left')
			},
		},

		up_next: {
			name: 'Schedule: set the "up next" text',
			description: 'Leave empty to go back to the schedule.',
			options: [{ type: 'textinput', id: 'text', label: 'Text', default: '', useVariables: true }],
			callback: async ({ options }) => {
				await call('POST', '/up-next', { text: options.text?.trim() || null })
			},
		},

		mood: {
			name: 'Photo frames: every portrait reacts',
			options: [
				{
					type: 'dropdown',
					id: 'mood',
					label: 'Mood',
					default: 'cheer',
					choices: MOODS.map((m) => ({ id: m, label: m[0].toUpperCase() + m.slice(1) })),
				},
			],
			callback: async ({ options }) => {
				await call('POST', '/canvases/mood', { mood: options.mood })
			},
		},

		spell: {
			name: 'Blackboard: cast a spell',
			options: [
				{ type: 'dropdown', id: 'spell', label: 'Spell', default: spells[0].id, choices: spells, allowCustom: true },
			],
			callback: async ({ options }) => {
				if (options.spell) await call('POST', `/board/spells/${options.spell}/cast`)
			},
		},

		wands_message: {
			name: "Wands: show text on every wand's screen",
			options: [
				{ type: 'textinput', id: 'text', label: 'Text', default: 'Expelliarmus!', useVariables: true },
				{ type: 'number', id: 'seconds', label: 'Seconds', default: 10, min: 1, max: 600 },
			],
			callback: async ({ options }) => {
				if (options.text)
					await call('POST', '/wands/message', { text: options.text.slice(0, 200), seconds: options.seconds })
			},
		},

		train_break: {
			name: 'Donation train: break the classic train',
			options: [],
			callback: async () => {
				await call('POST', '/trains/break')
			},
		},

		alert_ack: {
			name: 'Alerts: acknowledge',
			options: [
				{
					type: 'dropdown',
					id: 'which',
					label: 'Which',
					default: 'latest',
					choices: [
						{ id: 'latest', label: 'The latest open alert' },
						{ id: 'all', label: 'All open alerts' },
					],
				},
			],
			callback: async ({ options }) => {
				const open = l().alerts.filter((a) => !a.acknowledgedAt && !a.resolvedAt)
				for (const a of options.which === 'all' ? open : open.slice(0, 1)) {
					if (!c) return
					await c.request('POST', `/alerts/${a.id}/ack`)
				}
			},
		},
	}
	self.setActionDefinitions({ ...actions, ...studioActions(self), ...extrasActions(self) })
}

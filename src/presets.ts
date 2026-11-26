/**
 * Presets: Companion 5 layered buttons.
 *
 * - Static presets read the module's variables ($(cbs:total_fmt) …).
 * - Per-item presets (one per countdown/train/counter, goal, vote and spell that exists in the
 *   production) carry their own feedback-based local variables, so each key shows its own live
 *   values without using up a numbered slot. They are rebuilt when items are added or renamed.
 * - Test donations and frame moods are template groups (one preset, several values).
 */
import type {
	CompanionButtonStepActions,
	CompanionPresetDefinitions,
	CompanionPresetGroup,
	CompanionPresetSection,
	CompanionPresetLocalVariable,
} from '@companion-module/base'
import type { ShowEventDto } from './cbs.js'
import type { Lists } from './client.js'
import { kindLabel } from './model.js'
import { CANVAS, control, dot, ex, ring, tile, type El } from './graphics.js'
import { C, KIND_COLOR, MOOD_STYLE } from './palette.js'
import { EVENT_SLOTS, GOAL_SLOTS } from './variables.js'
import type { ModuleSchema } from './main.js'

type Presets = CompanionPresetDefinitions<ModuleSchema>
type Steps = CompanionButtonStepActions<ModuleSchema>
type Feedback = {
	feedbackId: string
	options: Record<string, unknown>
	styleOverrides: { elementId: string; elementProperty: string; override: unknown }[]
	isInverted?: boolean
}
type LocalVar = CompanionPresetLocalVariable<ModuleSchema['feedbacks']>

const hex = (n: number) => `0x${n.toString(16).padStart(6, '0')}`
const so = (elementId: string, elementProperty: string, override: unknown) => ({ elementId, elementProperty, override })
const fb = (
	feedbackId: string,
	options: Record<string, unknown>,
	...styleOverrides: Feedback['styleOverrides']
): Feedback => ({
	feedbackId,
	options,
	styleOverrides,
})
const act = (actionId: string, options: Record<string, unknown>) => ({ actionId, options })
const press = (...down: ReturnType<typeof act>[]): Steps[] => [{ down, up: [] } as unknown as Steps]
/** Actions that only run when the key is held (protects against an accidental tap). */
const hold = (ms: number, ...actions: ReturnType<typeof act>[]): Steps[] => [
	{ down: [], up: [], [ms]: { options: { runWhileHeld: true }, actions } } as unknown as Steps,
]
const NONE: Steps[] = [{ down: [], up: [] }]
const localFb = (variableName: string, feedbackId: string, options: Record<string, unknown>): LocalVar =>
	({ variableName, variableType: 'feedback', feedbackId, options }) as unknown as LocalVar

function layered(
	name: string,
	elements: El[],
	opts: { steps?: Steps[]; feedbacks?: Feedback[]; localVariables?: LocalVar[]; keywords?: string[] } = {},
): NonNullable<Presets[string]> {
	return {
		type: 'layered',
		name,
		keywords: opts.keywords,
		canvas: CANVAS,
		elements,
		feedbacks: (opts.feedbacks ?? []) as never,
		steps: opts.steps ?? NONE,
		localVariables: opts.localVariables,
	} as NonNullable<Presets[string]>
}

export function buildPresets(
	label: string,
	lists: Lists,
): { structure: CompanionPresetSection<ModuleSchema>[]; presets: Presets } {
	const v = (name: string) => `$(${label}:${name})`
	const presets: Presets = {}
	const add = (id: string, p: NonNullable<Presets[string]>) => {
		presets[id] = p
		return id
	}

	// ------------------------------------------------------------ overview
	const overview = [
		add(
			'total',
			layered(
				'Total raised',
				tile({ label: 'RAISED', value: v('total_fmt'), footer: `kr · ${v('donation_count')} gifts`, accent: C.gold }),
				{
					keywords: ['total', 'sum', 'insamlat'],
					feedbacks: [
						fb('donation_showing', { level: '' }, so('bg', 'color', C.greenDark), so('accent', 'color', C.green)),
					],
				},
			),
		),
		add(
			'latest',
			layered(
				'Latest donation',
				tile({ label: 'LATEST', value: `${v('last_amount_fmt')} kr`, footer: v('last_name'), accent: C.green }),
				{
					keywords: ['last', 'donation'],
				},
			),
		),
		add(
			'on_screen',
			layered(
				'Donation on screen now',
				tile({
					label: 'ON SCREEN',
					value: ex(`${v('showing')} ? concat(${v('current_amount_fmt')}, ' kr') : '—'`),
					footer: v('current_name'),
					accent: C.dim,
				}),
				{
					feedbacks: [
						fb(
							'donation_showing',
							{ level: '' },
							so('bg', 'color', C.greenDark),
							so('accent', 'color', C.green),
							so('label', 'color', C.green),
						),
					],
				},
			),
		),
		add(
			'status',
			layered(
				'Connection and production',
				[
					...tile({ label: 'CBS', value: v('production_name'), footer: v('status_text'), accent: C.gold }),
					dot('dot', ex(`${v('connected')} ? ${hex(C.green)} : ${hex(C.red)}`)),
				],
				{
					feedbacks: [
						{ ...fb('connected', {}, so('bg', 'color', C.redDark), so('accent', 'color', C.red)), isInverted: true },
					],
				},
			),
		),
		add(
			'rank',
			layered(
				'Leaderboard position',
				tile({
					label: 'POSITION',
					value: ex(`${v('rank')} > 0 ? ${v('rank_text')} : '–'`),
					footer: 'Musikhjälpen',
					accent: C.gold,
					valueColor: C.gold,
				}),
			),
		),
		add(
			'now_next',
			layered(
				'Schedule: now and next',
				tile({ label: 'NOW', value: v('now_playing'), footer: `next: ${v('up_next')}`, accent: C.cyan }),
			),
		),
	]

	// ------------------------------------------------------------ moderation
	const testId = add(
		'test_donation',
		layered(
			'Test donation',
			control({ label: 'TEST', verb: '$(local:amount)', footer: 'kr · not counted', accent: C.cyan }),
			{
				steps: press(
					act('test_donation', { amount: ex('$(local:amount)'), name: 'Companion test', message: 'Testing, testing!' }),
				),
				localVariables: [{ variableName: 'amount', variableType: 'simple', startupValue: 500 }],
			},
		),
	)
	const moderation: CompanionPresetGroup<ModuleSchema>[] = [
		{
			id: 'queue',
			type: 'simple',
			name: 'Popup queue',
			description: 'Held donations: tap to release the oldest. Skip and release-all need a 1 s hold.',
			presets: [
				add(
					'held',
					layered(
						'Held donations (tap releases the oldest)',
						tile({
							label: 'HELD',
							value: v('held_count'),
							footer: ex(
								`${v('held_count')} > 0 ? concat(${v('held_amount_short')}, ' kr · ', ${v('held_wait')}) : 'none'`,
							),
							accent: C.orange,
						}),
						{
							keywords: ['moderation', 'hold', 'release'],
							steps: press(act('moderate', { target: 'oldest_held', action: 'release' })),
							feedbacks: [
								fb(
									'has_held',
									{ min: 1 },
									so('bg', 'color', C.orangeDark),
									so('accent', 'color', ex(`blink(1000) ? ${hex(C.orange)} : ${hex(C.orangeDark)}`)),
									so('value', 'color', C.orange),
								),
							],
						},
					),
				),
				add(
					'held_name',
					layered(
						'Oldest held donation',
						tile({
							label: 'NEXT HELD',
							value: ex(`${v('held_count')} > 0 ? concat(${v('held_amount_fmt')}, ' kr') : '—'`),
							footer: v('held_name'),
							accent: C.orange,
						}),
						{
							steps: press(act('moderate', { target: 'oldest_held', action: 'release' })),
							feedbacks: [fb('has_held', { min: 1 }, so('bg', 'color', C.orangeDark))],
						},
					),
				),
				add(
					'pause',
					layered(
						'Pause / resume popups',
						tile({
							label: 'POPUPS',
							value: ex(`${v('queue_paused')} ? 'PAUSED' : 'LIVE'`),
							footer: `${v('queue_count')} waiting`,
							accent: C.green,
							valueColor: C.green,
						}),
						{
							steps: press(act('queue', { mode: 'toggle' })),
							feedbacks: [
								fb(
									'queue_paused',
									{},
									so('bg', 'color', C.redDark),
									so('accent', 'color', C.red),
									so('label', 'color', C.red),
									so('value', 'color', C.red),
								),
							],
						},
					),
				),
				add(
					'skip_next',
					layered(
						'Skip the next popup (hold 1 s)',
						control({ label: 'NEXT POPUP', verb: 'SKIP', footer: 'hold 1 s', accent: C.red }),
						{
							steps: hold(1000, act('moderate', { target: 'next', action: 'skip' })),
						},
					),
				),
				add(
					'release_all',
					layered(
						'Release everything held (hold 1 s)',
						control({ label: 'ALL HELD', verb: 'RELEASE', footer: 'hold 1 s', accent: C.orange }),
						{
							steps: hold(1000, act('release_all', {})),
						},
					),
				),
				add(
					'alerts',
					layered(
						'Alerts (tap acknowledges the latest)',
						tile({ label: 'ALERTS', value: v('alert_count'), footer: v('alert_title'), accent: C.dim }),
						{
							steps: press(act('alert_ack', { which: 'latest' })),
							feedbacks: [
								fb('alert_open', { severity: 'info' }, so('accent', 'color', C.cyan), so('label', 'color', C.cyan)),
								fb(
									'alert_open',
									{ severity: 'warning' },
									so('bg', 'color', C.orangeDark),
									so('accent', 'color', C.orange),
									so('label', 'color', C.orange),
								),
								fb(
									'alert_open',
									{ severity: 'urgent' },
									so('bg', 'color', ex(`blink(700) ? ${hex(C.redDark)} : ${hex(C.bg)}`)),
									so('accent', 'color', C.red),
									so('label', 'color', C.red),
								),
							],
						},
					),
				),
			],
		},
		{
			id: 'test',
			type: 'template',
			name: 'Test donations',
			description: 'Never counted in the totals; shown like real ones.',
			presetId: testId,
			templateVariableName: 'amount',
			templateValues: [50, 200, 500, 2500, 10000].map((a) => ({ name: `Test ${a} kr`, value: a })),
		},
	]

	// ------------------------------------------------------------ goals
	const goalSlots: string[] = []
	for (let i = 1; i <= GOAL_SLOTS; i++) {
		goalSlots.push(
			add(
				`goal_slot_${i}`,
				layered(
					`Goal slot ${i}`,
					ring({
						percent: ex(`${v(`goal_${i}_percent`)} ?? 0`),
						center: ex(`${v(`goal_${i}_title`)} ? concat(${v(`goal_${i}_percent`)}, '%') : '—'`),
						label: ex(`${v(`goal_${i}_title`)} || 'no goal'`),
						footer: v(`goal_${i}_time`),
					}),
				),
			),
		)
	}
	const goalItems: string[] = []
	for (const g of lists.goals.filter((x) => x.status !== 'cancelled')) {
		goalItems.push(
			add(
				`goal_${g.id}`,
				layered(
					`Goal: ${g.title}`,
					ring({
						percent: ex('$(local:pct) ?? 0'),
						center: '$(local:pct)%',
						label: '$(local:title)',
						footer: '$(local:time)',
					}),
					{
						localVariables: [
							localFb('pct', 'goal_field', { goal: g.id, field: 'percent' }),
							localFb('title', 'goal_field', { goal: g.id, field: 'title' }),
							localFb('time', 'goal_field', { goal: g.id, field: 'time' }),
						],
						feedbacks: [
							fb(
								'goal_state',
								{ goal: g.id, state: 'achieved' },
								so('bg', 'color', C.greenDark),
								so('value', 'color', C.green),
							),
						],
					},
				),
			),
			add(
				`goal_${g.id}_start`,
				layered(`Goal: ${g.title} — start`, control({ label: g.title, verb: 'START', accent: C.gold }), {
					steps: press(act('goal', { goal: g.id, op: 'start', minutes: 10 })),
					feedbacks: [
						fb(
							'goal_state',
							{ goal: g.id, state: 'active' },
							so('frame', 'color', C.green),
							so('value', 'color', C.green),
						),
					],
				}),
			),
			add(
				`goal_${g.id}_extend`,
				layered(`Goal: ${g.title} — +5 min`, control({ label: g.title, verb: '+5 MIN', accent: C.gold }), {
					steps: press(act('goal', { goal: g.id, op: 'extend', minutes: 5 })),
				}),
			),
		)
	}

	// ------------------------------------------------------------ trains, timers, competitions
	const kindExpr = (kindVar: string, part: 'fg' | 'bg') =>
		ex(
			Object.entries(KIND_COLOR)
				.map(([k, c]) => `${kindVar} == '${k}' ? ${hex(c[part])} : `)
				.join('') + hex(part === 'fg' ? C.gold : C.bg),
		)
	const eventSlots: string[] = []
	for (let i = 1; i <= EVENT_SLOTS; i++) {
		const kind = v(`event_${i}_kind`)
		eventSlots.push(
			add(
				`event_slot_${i}`,
				layered(
					`Running event ${i}`,
					tile({
						label: v(`event_${i}_title`),
						value: ex(`${v(`event_${i}_headline`)} || '—'`),
						footer: ex(`${v(`event_${i}_raised_fmt`)} ? concat(${v(`event_${i}_raised_fmt`)}, ' kr') : ''`),
						accent: kindExpr(kind, 'fg'),
						bg: ex(`${v(`event_${i}_status`)} == 'active' ? ${kindExpr(kind, 'bg').value} : ${hex(C.bg)}`),
						valueColor: ex(warnColor(v(`event_${i}_seconds_left`))),
						mono: true,
					}),
				),
			),
		)
	}
	const eventGroups: CompanionPresetGroup<ModuleSchema>[] = lists.showEvents.map((e) => ({
		id: `event_${e.id}`,
		type: 'simple',
		name: `${e.title} (${kindLabel(e.kind)})`,
		presets: eventPresets(e, add),
	}))

	// ------------------------------------------------------------ votes
	const pollItems: string[] = []
	for (const p of lists.polls) {
		pollItems.push(
			add(
				`poll_${p.id}`,
				layered(
					`Vote: ${p.title} (tap opens / closes)`,
					tile({
						label: '$(local:title)',
						value: ex(`$(local:leader) || '—'`),
						footer: '$(local:pct)%',
						accent: C.purple,
						bar: ex('$(local:pct) ?? 0'),
					}),
					{
						localVariables: [
							localFb('title', 'poll_field', { poll: p.id, field: 'title' }),
							localFb('leader', 'poll_field', { poll: p.id, field: 'leader' }),
							localFb('pct', 'poll_field', { poll: p.id, field: 'leader_percent' }),
						],
						steps: press(act('poll', { poll: p.id, op: 'toggle' })),
						feedbacks: [fb('poll_state', { poll: p.id, state: 'open' }, so('bg', 'color', C.purpleDark))],
					},
				),
			),
			add(
				`poll_${p.id}_result`,
				layered(`Vote: ${p.title} — show result`, control({ label: p.title, verb: 'RESULT', accent: C.purple }), {
					steps: press(act('poll', { poll: p.id, op: 'toggle_result' })),
					feedbacks: [
						fb(
							'poll_state',
							{ poll: p.id, state: 'result' },
							so('bg', 'color', C.purpleDark),
							so('label', 'color', C.white),
						),
					],
				}),
			),
		)
	}

	// ------------------------------------------------------------ studio
	const moodId = add(
		'mood',
		layered(
			'Photo frames: mood',
			control({
				label: 'FRAMES',
				verb: ex('toUpperCase($(local:mood))'),
				accent: ex(
					Object.entries(MOOD_STYLE)
						.map(([m, s]) => `$(local:mood) == '${m}' ? ${hex(s.fg)} : `)
						.join('') + hex(C.gold),
				),
			}),
			{
				steps: press(act('mood', { mood: ex('$(local:mood)') })),
				localVariables: [{ variableName: 'mood', variableType: 'simple', startupValue: 'cheer' }],
			},
		),
	)
	const studio = [
		add(
			'schedule_next',
			layered(
				'Schedule: start the next item',
				control({ label: 'SCHEDULE', verb: 'NEXT', footer: v('up_next'), accent: C.cyan }),
				{
					steps: press(act('schedule', { op: 'next', item: '' })),
				},
			),
		),
		add(
			'schedule_end',
			layered(
				'Schedule: end the live item',
				control({ label: 'SCHEDULE', verb: 'END', footer: v('now_playing'), accent: C.cyan }),
				{
					steps: press(act('schedule', { op: 'end', item: '' })),
				},
			),
		),
		add(
			'up_next_clear',
			layered(
				'Up next: back to the schedule',
				control({ label: 'UP NEXT', verb: 'AUTO', footer: 'clears the text', accent: C.cyan }),
				{
					steps: press(act('up_next', { text: '' })),
				},
			),
		),
		add(
			'wands',
			layered(
				'Wands: message',
				control({ label: 'WANDS', verb: 'MESSAGE', footer: 'Expelliarmus!', accent: C.purple }),
				{
					steps: press(act('wands_message', { text: 'Expelliarmus!', seconds: 10 })),
				},
			),
		),
		add(
			'train_break',
			layered(
				'Donation train: break (hold 1 s)',
				control({ label: 'TRAIN', verb: 'BREAK', footer: 'hold 1 s', accent: C.red }),
				{
					steps: hold(1000, act('train_break', {})),
				},
			),
		),
	]
	const spells = lists.spells.map((s) =>
		add(
			`spell_${s.id}`,
			layered(`Spell: ${s.label || s.name}`, control({ label: 'SPELL', verb: s.label || s.name, accent: C.purple }), {
				steps: press(act('spell', { spell: s.id })),
			}),
		),
	)

	const structure: CompanionPresetSection<ModuleSchema>[] = [
		{
			id: 'overview',
			name: 'Overview',
			description: 'Totals, the latest donation and the connection.',
			definitions: overview,
		},
		{ id: 'moderation', name: 'Popups & moderation', definitions: moderation },
		{
			id: 'events',
			name: 'Trains, timers & competitions',
			description:
				'One group per countdown, train, counter, lowest-unique competition and raffle in this production. The slots show whatever is running.',
			definitions: [
				{ id: 'event_slots', type: 'simple', name: 'Whatever is running', presets: eventSlots },
				...eventGroups,
			],
		},
		{
			id: 'goals',
			name: 'Goals',
			definitions: [
				{ id: 'goal_slots', type: 'simple', name: 'Active goals (by position)', presets: goalSlots },
				...(goalItems.length
					? [{ id: 'goal_items', type: 'simple' as const, name: 'This production’s goals', presets: goalItems }]
					: []),
			],
		},
		...(pollItems.length ? [{ id: 'polls', name: 'Votes', definitions: pollItems }] : []),
		{
			id: 'studio',
			name: 'Studio',
			definitions: [
				{
					id: 'moods',
					type: 'template',
					name: 'Photo frames',
					description: 'Every portrait on the frames reacts.',
					presetId: moodId,
					templateVariableName: 'mood',
					templateValues: Object.entries(MOOD_STYLE).map(([m, s]) => ({
						name: `Frames: ${s.label.toLowerCase()}`,
						value: m,
					})),
				},
				{ id: 'show', type: 'simple', name: 'Schedule, wands and train', presets: studio },
				...(spells.length
					? [{ id: 'spells', type: 'simple' as const, name: 'Blackboard spells', presets: spells }]
					: []),
			],
		},
	]
	return { structure, presets }
}

/** Red, blinking, in the last 30 seconds of a running clock. */
function warnColor(secondsLeftExpr: string): string {
	return `${secondsLeftExpr} > 0 && ${secondsLeftExpr} <= 30 ? (blink(500) ? ${hex(C.red)} : ${hex(C.white)}) : ${hex(C.white)}`
}

function eventPresets(e: ShowEventDto, add: (id: string, p: NonNullable<Presets[string]>) => string): string[] {
	const col = KIND_COLOR[e.kind] ?? { fg: C.gold, bg: C.goldDark }
	const timed = e.kind === 'countdown' || e.kind === 'train'
	const id = `ev_${e.id}`
	const f = (variableName: string, field: string) => localFb(variableName, 'event_field', { event: e.id, field })
	const footerField = timed
		? 'raised_fmt'
		: e.kind === 'counter'
			? 'raised_fmt'
			: e.kind === 'raffle'
				? 'winner'
				: 'leader'
	const footer =
		footerField === 'raised_fmt' ? ex(`$(local:foot) ? concat($(local:foot), ' kr') : ''`) : '$(local:foot)'
	const running = fb('event_state', { event: e.id, state: 'active' }, so('bg', 'color', col.bg))
	const showing = fb(
		'event_state',
		{ event: e.id, state: 'showing' },
		so('frame', 'color', C.white),
		so('label', 'color', C.white),
	)
	const ctl = (
		suffix: string,
		name: string,
		verb: string,
		steps: Steps[],
		feedbacks: Feedback[] = [],
		accent: number = col.fg,
	) =>
		add(
			`${id}_${suffix}`,
			layered(`${e.title}: ${name}`, control({ label: e.title, verb, accent }), { steps, feedbacks }),
		)
	const op = (o: string, extra: Record<string, unknown> = {}) =>
		act('event', { event: e.id, op: o, seconds: 60, units: 1, ...extra })

	const ids = [
		add(
			id,
			layered(
				`${e.title} (tap starts it when ready)`,
				tile({
					label: '$(local:title)',
					value: '$(local:head)',
					footer,
					accent: col.fg,
					mono: timed,
					valueColor: timed ? ex(warnColor('$(local:left)')) : C.white,
				}),
				{
					keywords: [e.kind, kindLabel(e.kind)],
					localVariables: [
						f('title', 'title'),
						f('head', 'headline'),
						f('foot', footerField),
						f('left', 'seconds_left'),
					],
					feedbacks: [running],
					steps: [
						{
							down: [
								{
									actionId: 'internal:logicIf',
									options: {},
									children: {
										condition: [{ feedbackId: 'event_state', options: { event: e.id, state: 'ready' } }],
										actions: [op('start')],
									},
								},
							],
							up: [],
						} as unknown as Steps,
					],
				},
			),
		),
	]
	if (timed) {
		ids.push(
			ctl('plus', '+1 minute', '+1:00', press(op('time', { seconds: 60 }))),
			ctl('minus', '−1 minute', '−1:00', press(op('time', { seconds: -60 }))),
		)
	}
	if (e.kind === 'counter') {
		ids.push(
			ctl('plus', '+1', '+1', press(op('count', { units: 1 }))),
			ctl('minus', '−1', '−1', press(op('count', { units: -1 }))),
		)
		if (e.hidden)
			ids.push(
				ctl('reveal', 'reveal the total', 'REVEAL', press(op('reveal')), [
					fb('event_state', { event: e.id, state: 'hidden' }, so('value', 'color', C.white)),
				]),
			)
	}
	if (e.kind === 'raffle')
		ids.push(ctl('draw', 'spin the wheel (hold 1 s)', 'DRAW', hold(1000, act('event_draw', { event: e.id }))))
	ids.push(
		ctl('show', 'show on the overlay', 'SHOW', press(op('toggle_show')), [showing]),
		ctl(
			'stop',
			'stop (hold 1 s)',
			'STOP',
			hold(1000, op('stop')),
			[fb('event_state', { event: e.id, state: 'active' }, so('frame', 'color', C.red))],
			C.dim,
		),
	)
	return ids
}

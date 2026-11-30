/**
 * The rest of the show: start a train/countdown/counter/competition from a template, feature an
 * auction, chess, the host queue (messages to read on stream), donation cards on the site, TV modes.
 */
import type {
	CompanionActionDefinitions,
	CompanionFeedbackDefinitions,
	CompanionPresetGroup,
	CompanionPresetSection,
	CompanionVariableDefinitions,
	DropdownChoice,
} from '@companion-module/base'
import type { StateV1 } from './cbs.js'
import { emptyLists, type CbsClient, type Lists } from './client.js'
import { clip, kr } from './format.js'
import { control, ex, tile } from './graphics.js'
import { kindLabel, type Value } from './model.js'
import { act, fb, hex, hold, layered, press, so, type Presets } from './presetKit.js'
import { C, KIND_COLOR } from './palette.js'
import type ModuleInstance from './main.js'

export type ExtrasActionsSchema = {
	event_quick_start: { options: { template: string; title: string; start: boolean } }
	auction_feature: { options: { auction: string; op: string; minutes: number } }
	chess: { options: { op: string } }
	host_queue: { options: { op: string } }
	card: { options: { card: string; op: string } }
	tv_mode: { options: { tv: string; mode: string } }
}

export type ExtrasFeedbacksSchema = {
	auction_featured: { type: 'boolean'; options: { auction: string } }
	card_state: { type: 'boolean'; options: { card: string; state: string } }
	tv_mode_is: { type: 'boolean'; options: { tv: string; mode: string } }
	host_queue_waiting: { type: 'boolean'; options: Record<string, never> }
	chess_our_turn: { type: 'boolean'; options: Record<string, never> }
}

const pick = (c: DropdownChoice<string>[], empty: string): DropdownChoice<string>[] =>
	c.length ? c : [{ id: '', label: empty }]
const openItems = (l: Lists) => l.hostQueue.filter((q) => q.status === 'open')

/** The card as it is saved, with a change (the server replaces the whole card). */
export function cardWith(
	raw: Record<string, unknown>,
	change: { enabled?: boolean; paused?: boolean },
): Record<string, unknown> {
	const { id: _id, productionId: _p, ...rest } = raw
	const availability = { ...((rest.availability as Record<string, unknown> | undefined) ?? {}) }
	if (change.paused !== undefined) availability.paused = change.paused
	return { ...rest, ...(change.enabled !== undefined ? { enabled: change.enabled } : {}), availability }
}

// ------------------------------------------------------------------ variables

export function extrasVariableDefinitions(): CompanionVariableDefinitions<Record<string, Value>> {
	return {
		host_queue_count: { name: 'Host queue: messages waiting' },
		host_queue_next: { name: 'Host queue: the next message' },
		chess_instruction: { name: 'Chess: what the hosts should do' },
		chess_status: { name: 'Chess: status (waiting, active, ended)' },
		auction_featured: { name: 'Auction featured in the studio now' },
		auction_last_bid: { name: 'Latest auction bid ("1 200 kr Anna – Signed shirt")' },
	}
}

export function extrasVariableValues(s: StateV1 | null, l: Lists): Record<string, Value> {
	const next = openItems(l)[0]
	const bid = s?.auctions?.lastBid
	return {
		host_queue_count: openItems(l).length,
		host_queue_next: next ? clip(next.title, 60) : '',
		chess_instruction: s?.chess?.instruction ?? '',
		chess_status: s?.chess?.game?.status ?? '',
		auction_featured: s?.auctions?.featured.map((a) => a.title).join(', ') ?? '',
		auction_last_bid: bid ? clip(`${kr(bid.amount)} kr ${bid.leader ?? ''} – ${bid.title}`, 60) : '',
	}
}

// ------------------------------------------------------------------ actions

export function extrasActions(self: ModuleInstance): CompanionActionDefinitions<ExtrasActionsSchema> {
	const c = (): CbsClient => {
		if (!self.client) throw new Error('not connected')
		return self.client
	}
	const l = () => self.client?.lists ?? emptyLists()
	const s = () => self.client?.state ?? null
	const prod = async (method: string, path: string, body?: unknown): Promise<unknown> => {
		try {
			return await c().prod(method, path, body)
		} catch (e) {
			self.log('warn', `${method} ${path} failed: ${e instanceof Error ? e.message : String(e)}`)
			throw e
		}
	}
	const L = l()
	const templates = pick(
		L.eventTemplates.map((t) => ({
			id: t.ref,
			label: `${t.name} (${kindLabel(t.kind)}${t.ref.startsWith('saved:') ? ', saved' : ''})`,
		})),
		'No templates',
	)
	const auctions = pick(
		(s()?.auctions?.items ?? []).map((a) => ({ id: a.id, label: a.title })),
		'No auctions',
	)
	const cards = pick(
		L.cards.map((x) => ({ id: x.id, label: x.title })),
		'No cards',
	)
	const tvs = pick(
		L.tvs.map((t) => ({ id: t.id, label: t.name || `TV ${t.id}` })),
		'No TVs',
	)
	const modes = pick(
		L.tvModes.map((m) => ({ id: m.value, label: m.label })),
		'No modes',
	)

	return {
		event_quick_start: {
			name: 'Trains & timers: start a new one from a template',
			description: 'Makes a new countdown, train, counter, competition or raffle from a built-in or saved template.',
			options: [
				{
					type: 'dropdown',
					id: 'template',
					label: 'Template',
					default: templates[0].id,
					choices: templates,
					allowCustom: true,
				},
				{ type: 'textinput', id: 'title', label: 'Title (empty = the template’s)', default: '', useVariables: true },
				{ type: 'checkbox', id: 'start', label: 'Start it straight away', default: true },
			],
			callback: async ({ options }) => {
				const [kind, ref] = options.template.split(/:(.*)/)
				if (!ref) return
				await prod('POST', '/show-events/from-template', {
					...(kind === 'saved' ? { templateId: ref } : { preset: ref }),
					...(options.title?.trim() ? { title: options.title.trim() } : {}),
					start: options.start,
				})
			},
		},
		auction_feature: {
			name: 'Auctions: feature one in the studio',
			description: 'Puts it at the top of the donation page as “Just nu i studion”.',
			options: [
				{
					type: 'dropdown',
					id: 'auction',
					label: 'Auction',
					default: auctions[0].id,
					choices: auctions,
					allowCustom: true,
					minChoicesForSearch: 8,
				},
				{
					type: 'dropdown',
					id: 'op',
					label: 'Do',
					default: 'toggle',
					choices: [
						{ id: 'toggle', label: 'Toggle' },
						{ id: 'on', label: 'Feature' },
						{ id: 'off', label: 'Stop featuring' },
					],
				},
				{ type: 'number', id: 'minutes', label: 'For minutes (0 = until turned off)', default: 0, min: 0, max: 1440 },
			],
			callback: async ({ options }) => {
				if (!options.auction) return
				const now = s()?.auctions?.items.find((a) => a.id === options.auction)?.featured ?? false
				const on = options.op === 'toggle' ? !now : options.op === 'on'
				await prod('PATCH', `/auctions/${options.auction}`, {
					featured: on,
					featuredMinutes: on && options.minutes ? options.minutes : null,
				})
			},
		},
		chess: {
			name: 'Chess: the game in play',
			options: [
				{
					type: 'dropdown',
					id: 'op',
					label: 'Do',
					default: 'undo',
					choices: [
						{ id: 'start', label: 'Start the game' },
						{ id: 'undo', label: 'Undo the last move' },
						{ id: 'draw', label: 'End as a draw' },
						{ id: 'resign', label: 'The hosts resign' },
					],
				},
			],
			callback: async ({ options }) => {
				const g = s()?.chess?.game
				if (!g) return self.log('info', 'no chess game in play')
				await prod('POST', `/chess/${g.id}/${options.op}`, {})
			},
		},
		host_queue: {
			name: 'Host queue: the next message',
			description: 'Messages viewers paid to have read on stream, oldest first.',
			options: [
				{
					type: 'dropdown',
					id: 'op',
					label: 'Do',
					default: 'done',
					choices: [
						{ id: 'done', label: 'Mark it read' },
						{ id: 'skipped', label: 'Skip it' },
					],
				},
			],
			callback: async ({ options }) => {
				const next = openItems(l())[0]
				if (!next) return
				await prod('POST', `/host-queue/${next.id}/${options.op === 'skipped' ? 'skipped' : 'done'}`)
				c().refresh('hostQueue')
			},
		},
		card: {
			name: 'Donation cards: show, hide or pause one',
			description: 'Hidden cards are gone from the donation site; paused ones stay visible but can’t be ordered.',
			options: [
				{
					type: 'dropdown',
					id: 'card',
					label: 'Card',
					default: cards[0].id,
					choices: cards,
					allowCustom: true,
					minChoicesForSearch: 8,
				},
				{
					type: 'dropdown',
					id: 'op',
					label: 'Do',
					default: 'toggle',
					choices: [
						{ id: 'toggle', label: 'Show / hide' },
						{ id: 'show', label: 'Show' },
						{ id: 'hide', label: 'Hide' },
						{ id: 'toggle_pause', label: 'Pause / resume' },
						{ id: 'pause', label: 'Pause' },
						{ id: 'resume', label: 'Resume' },
					],
				},
			],
			callback: async ({ options }) => {
				const card = l().cards.find((x) => x.id === options.card)
				if (!card) return
				const op = options.op
				const change =
					op === 'toggle'
						? { enabled: !card.enabled }
						: op === 'show' || op === 'hide'
							? { enabled: op === 'show' }
							: { paused: op === 'toggle_pause' ? !card.paused : op === 'pause' }
				await prod('PUT', `/cards/${card.id}`, cardWith(card.raw, change))
				c().refresh('cards')
			},
		},
		tv_mode: {
			name: 'TVs: what a screen shows',
			options: [
				{ type: 'dropdown', id: 'tv', label: 'Screen', default: tvs[0].id, choices: tvs, allowCustom: true },
				{
					type: 'dropdown',
					id: 'mode',
					label: 'Shows',
					default: modes[0].id,
					choices: modes,
					allowCustom: true,
					minChoicesForSearch: 8,
				},
			],
			callback: async ({ options }) => {
				if (!options.tv || !options.mode) return
				await c().request('PATCH', `/tvs/${encodeURIComponent(options.tv)}`, { mode: options.mode })
				c().refresh('tvs')
			},
		},
	}
}

// ------------------------------------------------------------------ feedbacks

export function extrasFeedbacks(self: ModuleInstance): CompanionFeedbackDefinitions<ExtrasFeedbacksSchema> {
	const l = () => self.client?.lists ?? emptyLists()
	const s = () => self.client?.state ?? null
	const L = l()
	const dd = <K extends string>(id: K, label: string, choices: DropdownChoice<string>[]) => ({
		type: 'dropdown' as const,
		id,
		label,
		default: choices[0]?.id ?? '',
		choices,
		allowCustom: true,
		minChoicesForSearch: 8,
	})
	return {
		auction_featured: {
			type: 'boolean',
			name: 'Auctions: featured in the studio',
			defaultStyle: { bgcolor: C.gold, color: C.black },
			options: [
				dd(
					'auction',
					'Auction',
					(s()?.auctions?.items ?? []).map((a) => ({ id: a.id, label: a.title })),
				),
			],
			callback: ({ options }) => s()?.auctions?.items.find((a) => a.id === options.auction)?.featured === true,
		},
		card_state: {
			type: 'boolean',
			name: 'Donation cards: shown / paused',
			defaultStyle: { bgcolor: C.green, color: C.black },
			options: [
				dd(
					'card',
					'Card',
					L.cards.map((x) => ({ id: x.id, label: x.title })),
				),
				{
					type: 'dropdown',
					id: 'state',
					label: 'Is',
					default: 'shown',
					choices: [
						{ id: 'shown', label: 'Shown on the site' },
						{ id: 'paused', label: 'Paused' },
						{ id: 'hidden', label: 'Hidden' },
					],
				},
			],
			callback: ({ options }) => {
				const card = l().cards.find((x) => x.id === options.card)
				if (!card) return false
				return options.state === 'paused'
					? card.paused
					: options.state === 'hidden'
						? !card.enabled
						: card.enabled && !card.paused
			},
		},
		tv_mode_is: {
			type: 'boolean',
			name: 'TVs: a screen shows this',
			defaultStyle: { bgcolor: C.cyanDark, color: C.white },
			options: [
				dd(
					'tv',
					'Screen',
					L.tvs.map((t) => ({ id: t.id, label: t.name || `TV ${t.id}` })),
				),
				dd(
					'mode',
					'Shows',
					L.tvModes.map((m) => ({ id: m.value, label: m.label })),
				),
			],
			callback: ({ options }) => l().tvs.find((t) => t.id === options.tv)?.mode === options.mode,
		},
		host_queue_waiting: {
			type: 'boolean',
			name: 'Host queue: messages waiting',
			defaultStyle: { bgcolor: C.orange, color: C.black },
			options: [],
			callback: () => openItems(l()).length > 0,
		},
		chess_our_turn: {
			type: 'boolean',
			name: 'Chess: the hosts must move',
			defaultStyle: { bgcolor: C.gold, color: C.black },
			options: [],
			callback: () => {
				const g = s()?.chess?.game
				return !!g && g.status === 'active' && g.turn !== g.donorSide
			},
		},
	}
}

// ------------------------------------------------------------------ presets

type Add = (id: string, p: NonNullable<Presets[string]>) => string

export function buildExtrasPresets(
	label: string,
	l: Lists,
	s: StateV1 | null,
	add: Add,
): CompanionPresetSection<ModuleSchemaRef>[] {
	const v = (name: string) => `$(${label}:${name})`
	const groups: CompanionPresetGroup<ModuleSchemaRef>[] = []

	if (l.eventTemplates.length)
		groups.push({
			id: 'quick_start',
			type: 'simple',
			name: 'Start a new one from a template',
			description: 'Each press makes a new event and starts it (built-in templates and the ones saved in the admin).',
			presets: l.eventTemplates.map((t) => {
				const col = KIND_COLOR[t.kind] ?? { fg: C.gold, bg: C.goldDark }
				return add(
					`quick_${t.ref.replace(/[^\w-]/g, '_')}`,
					layered(
						`Start: ${t.name}`,
						control({
							label: `NEW ${kindLabel(t.kind).toUpperCase()}`,
							verb: t.title,
							footer: 'hold 1 s',
							accent: col.fg,
						}),
						{
							keywords: ['start', 'train', 'countdown', 'template', t.kind],
							steps: hold(1000, act('event_quick_start', { template: t.ref, title: '', start: true })),
						},
					),
				)
			}),
		})

	const auctions = (s?.auctions?.items ?? []).slice(0, 24)
	groups.push({
		id: 'auctions',
		type: 'simple',
		name: 'Auctions',
		presets: [
			add(
				'auction_last_bid',
				layered(
					'Latest auction bid',
					tile({ label: 'LATEST BID', value: ex(`${v('auction_last_bid')} || '—'`), accent: C.gold }),
				),
			),
			...auctions.map((a) =>
				add(
					`auction_${a.id}`,
					layered(`Feature: ${a.title}`, control({ label: 'IN THE STUDIO', verb: a.title, accent: C.gold }), {
						steps: press(act('auction_feature', { auction: a.id, op: 'toggle', minutes: 0 })),
						feedbacks: [
							fb(
								'auction_featured',
								{ auction: a.id },
								so('bg', 'color', C.goldDark),
								so('label', 'text', '⭐ FEATURED'),
								so('label', 'color', C.gold),
							),
						],
					}),
				),
			),
		],
	})

	groups.push({
		id: 'chess',
		type: 'simple',
		name: 'Chess',
		presets: [
			add(
				'chess_now',
				layered(
					'Chess: what the hosts should do',
					tile({
						label: 'CHESS',
						value: ex(`${v('chess_status')} || '—'`),
						footer: v('chess_instruction'),
						accent: C.cyan,
					}),
					{
						feedbacks: [
							fb(
								'chess_our_turn',
								{},
								so('bg', 'color', ex(`blink(1000) ? ${hex(C.cyanDark)} : ${hex(C.bg)}`)),
								so('value', 'text', 'YOUR MOVE'),
							),
						],
					},
				),
			),
			add(
				'chess_undo',
				layered('Chess: undo the last move', control({ label: 'CHESS', verb: 'UNDO', accent: C.cyan }), {
					steps: press(act('chess', { op: 'undo' })),
				}),
			),
			add(
				'chess_draw',
				layered(
					'Chess: end as a draw (hold 1 s)',
					control({ label: 'CHESS', verb: 'DRAW', footer: 'hold 1 s', accent: C.red }),
					{ steps: hold(1000, act('chess', { op: 'draw' })) },
				),
			),
			add(
				'chess_resign',
				layered(
					'Chess: hosts resign (hold 1 s)',
					control({ label: 'CHESS', verb: 'RESIGN', footer: 'hold 1 s', accent: C.red }),
					{ steps: hold(1000, act('chess', { op: 'resign' })) },
				),
			),
		],
	})

	groups.push({
		id: 'host_queue',
		type: 'simple',
		name: 'Host queue (messages to read)',
		presets: [
			add(
				'host_queue_next',
				layered(
					'Host queue: next message (tap = read)',
					tile({ label: 'TO READ', value: v('host_queue_count'), footer: v('host_queue_next'), accent: C.orange }),
					{
						steps: press(act('host_queue', { op: 'done' })),
						feedbacks: [fb('host_queue_waiting', {}, so('bg', 'color', C.orangeDark), so('value', 'color', C.orange))],
					},
				),
			),
			add(
				'host_queue_skip',
				layered('Host queue: skip the next message', control({ label: 'TO READ', verb: 'SKIP', accent: C.dim }), {
					steps: press(act('host_queue', { op: 'skipped' })),
				}),
			),
		],
	})

	if (l.cards.length)
		groups.push({
			id: 'cards',
			type: 'simple',
			name: 'Donation cards (on the site)',
			presets: l.cards.map((x) =>
				add(
					`card_${x.id}`,
					layered(`Card: ${x.title} (show / hide)`, control({ label: 'CARD', verb: x.title, accent: C.green }), {
						steps: press(act('card', { card: x.id, op: 'toggle' })),
						feedbacks: [
							fb(
								'card_state',
								{ card: x.id, state: 'hidden' },
								so('frame', 'color', C.dim),
								so('label', 'text', 'HIDDEN'),
								so('value', 'color', C.dim),
							),
							fb(
								'card_state',
								{ card: x.id, state: 'paused' },
								so('frame', 'color', C.orange),
								so('label', 'text', 'PAUSED'),
								so('label', 'color', C.orange),
							),
						],
					}),
				),
			),
		})

	const screens = l.tvs.slice(0, 20)
	const usefulModes = l.tvModes.filter((m) => !['idle', 'clock'].includes(m.value))
	for (const t of screens)
		groups.push({
			id: `tv_${t.id}`,
			type: 'simple',
			name: `TV: ${t.name || t.id}`,
			presets: usefulModes.map((m) =>
				add(
					`tv_${t.id}_${m.value}`,
					layered(
						`${t.name || `TV ${t.id}`}: ${m.label}`,
						control({
							label: clip(t.name || `TV ${t.id}`, 18),
							verb: clip(m.label.replace(/\s*\(.*\)/, ''), 24),
							accent: C.cyan,
						}),
						{
							steps: press(act('tv_mode', { tv: t.id, mode: m.value })),
							feedbacks: [
								fb(
									'tv_mode_is',
									{ tv: t.id, mode: m.value },
									so('bg', 'color', C.cyanDark),
									so('frame', 'color', C.white),
								),
							],
						},
					),
				),
			),
		})

	return [{ id: 'show_extras', name: 'Show: templates, auctions, chess, cards & TVs', definitions: groups }]
}

type ModuleSchemaRef = import('./main.js').ModuleSchema

import { InstanceBase, InstanceStatus, type SomeCompanionConfigField } from '@companion-module/base'
import { updateActions, type ActionsSchema } from './actions.js'
import { CbsClient, emptyLists, type ConnectionState, type Lists } from './client.js'
import type { StateV1 } from './cbs.js'
import { getConfigFields, type ModuleConfig, type ModuleSecrets } from './config.js'
import { TIMED_FEEDBACKS, updateFeedbacks, type FeedbacksSchema } from './feedbacks.js'
import { compositeElements, type CompositeSchemas } from './graphics.js'
import { buildPresets } from './presets.js'
import {
	studioVariableDefinitions,
	studioVariableValues,
	type StudioActionsSchema,
	type StudioFeedbacksSchema,
} from './studio.js'
import {
	extrasVariableDefinitions,
	extrasVariableValues,
	type ExtrasActionsSchema,
	type ExtrasFeedbacksSchema,
} from './showExtras.js'
import { UpgradeScripts } from './upgrades.js'
import { diffValues, variableDefinitions, variableValues, type VariablesSchema } from './variables.js'

export type ModuleSchema = {
	config: ModuleConfig
	secrets: ModuleSecrets
	actions: ActionsSchema & StudioActionsSchema & ExtrasActionsSchema
	feedbacks: FeedbacksSchema & StudioFeedbacksSchema & ExtrasFeedbacksSchema
	variables: VariablesSchema
	compositeElements: CompositeSchemas
}

export { UpgradeScripts }

const STATUS: Record<ConnectionState['status'], InstanceStatus> = {
	ok: InstanceStatus.Ok,
	connecting: InstanceStatus.Connecting,
	auth: InstanceStatus.AuthenticationFailure,
	error: InstanceStatus.ConnectionFailure,
	config: InstanceStatus.BadConfig,
	partial: InstanceStatus.UnknownWarning,
}

/** What the dropdowns and per-item presets are built from; rebuilt only when this changes. */
const listSignature = (l: Lists, s: StateV1 | null, errors: object = {}) =>
	JSON.stringify([
		(s?.soundboard?.buttons ?? []).map((b) => [b.id, b.page, b.slot, b.label, b.color, b.emoji]),
		s?.soundboard?.pages,
		l.modes.map((m) => [m.id, m.name, m.kind, m.color, m.icon, m.enabled]),
		l.playlists.map((p) => [p.id, p.name, p.kind]),
		l.tracks.map((t) => [t.id, t.name, t.kind]),
		l.lighting,
		l.overlayCatalog.map((o) => o.id),
		l.rotations.map((r) => [r.id, r.name, r.everyMinutes]),
		l.guests.map((g) => [g.id, g.name]),
		l.dispensers.map((d) => [d.id, d.name]),
		l.tvs.map((t) => [t.id, t.name]),
		Object.keys(errors),
		l.eventTemplates.map((t) => [t.ref, t.name]),
		l.cards.map((x) => [x.id, x.title]),
		l.tvModes.map((m) => m.value),
		(s?.auctions?.items ?? []).map((a) => [a.id, a.title]),
		l.showEvents.map((e) => [e.id, e.title, e.kind, e.hidden]),
		l.goals.map((g) => [g.id, g.title, g.status === 'cancelled']),
		l.polls.map((p) => [p.id, p.title]),
		l.schedule.map((i) => [i.id, i.title, i.status]),
		l.spells.map((s) => [s.id, s.label, s.name]),
	])

export default class CbsInstance extends InstanceBase<ModuleSchema> {
	config!: ModuleConfig
	secrets!: ModuleSecrets
	client: CbsClient | null = null

	#values: VariablesSchema = {}
	#ticker: NodeJS.Timeout | null = null
	#signature = ''
	#label = ''
	/** soundboard pictures by button id (data URLs) */
	readonly icons = new Map<string, string>()
	#iconKeys = new Map<string, string>()

	async init(config: ModuleConfig, _isFirstInit: boolean, secrets: ModuleSecrets): Promise<void> {
		this.setVariableDefinitions({
			...variableDefinitions(),
			...studioVariableDefinitions(),
			...extrasVariableDefinitions(),
		})
		this.setCompositeElementDefinitions(compositeElements())
		await this.configUpdated(config, secrets)
		this.#ticker = setInterval(() => this.#tick(), 1000)
	}

	async destroy(): Promise<void> {
		if (this.#ticker) clearInterval(this.#ticker)
		this.client?.stop()
		this.client = null
	}

	async configUpdated(config: ModuleConfig, secrets: ModuleSecrets): Promise<void> {
		this.config = config
		this.secrets = secrets ?? { token: '' }
		this.client?.stop()
		this.#signature = ''
		this.#values = {}

		const client = new CbsClient({
			url: config.url ?? '',
			production: config.production ?? '',
			token: this.secrets.token ?? '',
			actor: config.actor || 'Companion',
			log: (level, msg) => this.log(level, msg),
		})
		this.client = client
		client.on('connection', (c) => {
			// the dropdowns say "not connected" until the lists load
			this.#rebuild(client.lists)
			this.updateStatus(STATUS[c.status], 'message' in c ? (c.message ?? null) : null)
			this.#publish()
			this.checkFeedbacks('connected')
		})
		client.on('state', (s) => {
			this.#rebuildIfChanged(client.lists, s)
			this.#publish()
			this.checkAllFeedbacks()
		})
		client.on('lists', (l) => {
			this.#rebuildIfChanged(l, client.state)
			this.#publish()
			this.checkAllFeedbacks()
		})
		client.on('donationShown', (d) => this.log('debug', `on screen: ${d.displayName} ${d.amount ?? ''}`))

		this.#rebuild(client.lists)
		client.start()
	}

	getConfigFields(): SomeCompanionConfigField[] {
		return getConfigFields()
	}

	/** Push changed variable values. */
	#publish(): void {
		const c = this.client
		if (!c) return
		const next = {
			...variableValues(c.state, c.lists, c.connection, Date.now()),
			...studioVariableValues(c.state, c.lists),
			...extrasVariableValues(c.state, c.lists),
		}
		const changed = diffValues(this.#values, next)
		this.#values = next
		if (Object.keys(changed).length) this.setVariableValues(changed)
	}

	/** Clocks: countdowns, goal timers and hold times move every second. */
	#tick(): void {
		if (this.client?.connection.status !== 'ok') return
		if (this.label !== this.#label) this.#rebuild(this.client.lists)
		this.#publish()
		this.checkFeedbacks(...TIMED_FEEDBACKS)
	}

	#rebuildIfChanged(l: Lists, s: StateV1 | null): void {
		if (listSignature(l, s, this.client?.loadErrors) !== this.#signature) this.#rebuild(l)
	}

	#rebuild(l: Lists): void {
		const s = this.client?.state ?? null
		this.#signature = listSignature(l, s, this.client?.loadErrors)
		this.#label = this.label
		updateActions(this)
		updateFeedbacks(this)
		this.#publishPresets()
		void this.#loadIcons()
	}

	#publishPresets(): void {
		const c = this.client
		const { structure, presets } = buildPresets(this.label, c?.lists ?? emptyLists(), c?.state ?? null, this.icons)
		this.setPresetDefinitions(structure, presets)
	}

	/** Soundboard icons, fetched once per look (label/colour/emoji) of each key; presets are redrawn when new ones arrive. */
	async #loadIcons(): Promise<void> {
		const c = this.client
		const buttons = c?.state?.soundboard?.buttons ?? []
		const todo = buttons.filter((b) => this.#iconKeys.get(b.id) !== `${b.label}|${b.color}|${b.emoji}`)
		if (!c || !todo.length) return
		let got = 0
		for (const b of todo) {
			this.#iconKeys.set(b.id, `${b.label}|${b.color}|${b.emoji}`)
			const url = c.slug
				? await c.dataUrl(`/productions/${encodeURIComponent(c.slug)}/soundboard/buttons/${b.id}/icon.png?size=72`)
				: null
			if (url) {
				this.icons.set(b.id, url)
				got++
			} else this.icons.delete(b.id)
		}
		if (got && this.client === c) {
			this.#publishPresets()
			this.checkFeedbacks('sound_at')
		}
	}
}

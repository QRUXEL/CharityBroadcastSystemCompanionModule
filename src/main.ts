import { InstanceBase, InstanceStatus, type SomeCompanionConfigField } from '@companion-module/base'
import { updateActions, type ActionsSchema } from './actions.js'
import { CbsClient, type ConnectionState, type Lists } from './client.js'
import { getConfigFields, type ModuleConfig, type ModuleSecrets } from './config.js'
import { TIMED_FEEDBACKS, updateFeedbacks, type FeedbacksSchema } from './feedbacks.js'
import { compositeElements, type CompositeSchemas } from './graphics.js'
import { buildPresets } from './presets.js'
import { UpgradeScripts } from './upgrades.js'
import { diffValues, variableDefinitions, variableValues, type VariablesSchema } from './variables.js'

export type ModuleSchema = {
	config: ModuleConfig
	secrets: ModuleSecrets
	actions: ActionsSchema
	feedbacks: FeedbacksSchema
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
}

/** What the dropdowns and per-item presets are built from; rebuilt only when this changes. */
const listSignature = (l: Lists) =>
	JSON.stringify([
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

	async init(config: ModuleConfig, _isFirstInit: boolean, secrets: ModuleSecrets): Promise<void> {
		this.setVariableDefinitions(variableDefinitions())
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
			this.updateStatus(STATUS[c.status], 'message' in c ? (c.message ?? null) : null)
			this.#publish()
			this.checkFeedbacks('connected')
		})
		client.on('state', () => {
			this.#publish()
			this.checkAllFeedbacks()
		})
		client.on('lists', (l) => {
			this.#rebuildIfChanged(l)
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
		const next = variableValues(c.state, c.lists, c.connection, Date.now())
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

	#rebuildIfChanged(l: Lists): void {
		if (listSignature(l) !== this.#signature) this.#rebuild(l)
	}

	#rebuild(l: Lists): void {
		this.#signature = listSignature(l)
		this.#label = this.label
		updateActions(this)
		updateFeedbacks(this)
		const { structure, presets } = buildPresets(this.label, l)
		this.setPresetDefinitions(structure, presets)
	}
}

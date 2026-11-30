import { EventEmitter } from 'node:events'
import { io, type Socket } from 'socket.io-client'
import {
	SocketEvents,
	type AlertDto,
	type AudioCompanion,
	type AudioPlaylist,
	type AudioTrack,
	type Dispenser,
	type DonationCard,
	type EventTemplate,
	type HostQueueItem,
	type TvMode,
	type GuestPack,
	type LightingEffect,
	type LightingScene,
	type LightingState,
	type ModeDto,
	type ModesCompanion,
	type OverlayCatalogItem,
	type OverlayRotation,
	type TvScreen,
	type DonationDto,
	type GoalDto,
	type PollDto,
	type ProductionRow,
	type ScheduleItem,
	type ShowEventDto,
	type SpellDto,
	type StateV1,
} from './cbs.js'

export interface ClientOptions {
	/** e.g. http://10.8.1.10:8080 */
	url: string
	/** production slug; empty = the live production (or the newest) */
	production: string
	/** COMPANION_TOKEN on the server (only needed when the admin has sign-in turned on) */
	token: string
	/** name in the audit log when sign-in is off */
	actor: string
	log: (level: 'debug' | 'info' | 'warn' | 'error', msg: string) => void
}

export type ConnectionState =
	| { status: 'connecting'; message?: string }
	| { status: 'ok' }
	| { status: 'auth'; message: string }
	| { status: 'error'; message: string }
	| { status: 'config'; message: string }
	/** connected, but some lists couldn't be loaded (their dropdowns and presets stay empty) */
	| { status: 'partial'; message: string }

/** Lists the actions' dropdowns are built from (the state only has active items). */
export interface Lists {
	showEvents: ShowEventDto[]
	goals: GoalDto[]
	polls: PollDto[]
	schedule: ScheduleItem[]
	spells: SpellDto[]
	alerts: AlertDto[]
	queuePaused: boolean
	/** overlays/rotations (from the production's settings) */
	rotations: OverlayRotation[]
	overlayCatalog: OverlayCatalogItem[]
	modes: ModeDto[]
	modesOn: ModesCompanion | null
	audio: AudioCompanion | null
	playlists: AudioPlaylist[]
	tracks: AudioTrack[]
	/** null = the lighting engine isn't connected to CBS */
	lighting: { rooms: string[]; scenes: LightingScene[]; effects: LightingEffect[] } | null
	light: LightingState | null
	guests: GuestPack[]
	dispensers: Dispenser[]
	tvs: TvScreen[]
	eventTemplates: EventTemplate[]
	cards: DonationCard[]
	hostQueue: HostQueueItem[]
	tvModes: TvMode[]
}

export const emptyLists = (): Lists => ({
	showEvents: [],
	goals: [],
	polls: [],
	schedule: [],
	spells: [],
	alerts: [],
	queuePaused: false,
	rotations: [],
	overlayCatalog: [],
	modes: [],
	modesOn: null,
	audio: null,
	playlists: [],
	tracks: [],
	lighting: null,
	light: null,
	guests: [],
	dispensers: [],
	tvs: [],
	eventTemplates: [],
	cards: [],
	hostQueue: [],
	tvModes: [],
})

/** What can be reloaded; each loader fills one or more lists. */
export type Loader =
	| 'showEvents'
	| 'goals'
	| 'polls'
	| 'schedule'
	| 'spells'
	| 'alerts'
	| 'production'
	| 'overlays'
	| 'modes'
	| 'audio'
	| 'audioLibrary'
	| 'lighting'
	| 'light'
	| 'guests'
	| 'dispensers'
	| 'tvs'
	| 'templates'
	| 'cards'
	| 'hostQueue'
	| 'tvModes'

const ALL_LOADERS: Loader[] = [
	'showEvents',
	'goals',
	'polls',
	'schedule',
	'spells',
	'alerts',
	'production',
	'overlays',
	'modes',
	'audio',
	'audioLibrary',
	'lighting',
	'light',
	'guests',
	'dispensers',
	'tvs',
	'templates',
	'cards',
	'hostQueue',
	'tvModes',
]

/** A setting is wrong (shown as "bad config" in Companion). */
export class ConfigError extends Error {}

export class HttpError extends Error {
	constructor(
		readonly status: number,
		message: string,
	) {
		super(message)
	}
}

type Events = {
	state: [StateV1]
	lists: [Lists]
	connection: [ConnectionState]
	donationShown: [DonationDto]
	alert: [AlertDto]
	effect: [{ eventId: string; kind: string; delta: number; label: string; name: string; amount: number }]
}

/** entity.updated types → what to reload */
const LIST_KEYS: Record<string, Loader[]> = {
	goal: ['goals'],
	poll: ['polls'],
	schedule: ['schedule'],
	production: ['production'],
	alert: ['alerts'],
	modes: ['modes'],
	audio: ['audio'],
	audio_library: ['audioLibrary'],
	guests: ['guests'],
	dispenser: ['dispensers'],
	tv: ['tvs'],
	show_event: ['showEvents', 'templates'],
	card: ['cards'],
	host_queue: ['hostQueue'],
}

export class CbsClient extends EventEmitter<Events> {
	readonly base: string
	slug: string | null = null
	state: StateV1 | null = null
	lists: Lists = emptyLists()
	connection: ConnectionState = { status: 'connecting' }
	/** why a list couldn't be loaded (cleared when it loads) */
	loadErrors: Partial<Record<Loader, string>> = {}

	#socket: Socket | null = null
	#stopped = false
	#retry: NodeJS.Timeout | null = null
	#refreshTimer: NodeJS.Timeout | null = null
	#slowTimer: NodeJS.Timeout | null = null
	#lightTimer: NodeJS.Timeout | null = null
	#pending = new Set<Loader>()
	#listsSetStatus = false

	constructor(readonly opts: ClientOptions) {
		super()
		this.base = opts.url.trim().replace(/\/+$/, '')
	}

	start(): void {
		if (!/^https?:\/\/[^/]+/i.test(this.base)) {
			this.#setConnection({ status: 'config', message: 'Set the server address, e.g. http://10.8.1.10:8080' })
			return
		}
		void this.#connect()
	}

	stop(): void {
		this.#stopped = true
		if (this.#retry) clearTimeout(this.#retry)
		if (this.#refreshTimer) clearTimeout(this.#refreshTimer)
		if (this.#slowTimer) clearInterval(this.#slowTimer)
		if (this.#lightTimer) clearInterval(this.#lightTimer)
		this.#socket?.removeAllListeners()
		this.#socket?.disconnect()
		this.#socket = null
		this.removeAllListeners()
	}

	// ------------------------------------------------------------------ REST

	async request<T = unknown>(method: string, path: string, body?: unknown): Promise<T> {
		const headers: Record<string, string> = {
			accept: 'application/json',
			'x-actor': encodeURIComponent(this.opts.actor || 'Companion'),
		}
		if (this.opts.token) headers.authorization = `Bearer ${this.opts.token}`
		if (body !== undefined) headers['content-type'] = 'application/json'
		const res = await fetch(`${this.base}/api/v1${path}`, {
			method,
			headers,
			body: body === undefined ? undefined : JSON.stringify(body),
			signal: AbortSignal.timeout(5000),
		})
		const text = await res.text()
		let data: unknown = text
		try {
			data = text ? JSON.parse(text) : null
		} catch {
			/* not JSON */
		}
		if (!res.ok) {
			const msg = data && typeof data === 'object' && 'error' in data ? String(data.error) : text || res.statusText
			throw new HttpError(res.status, `${msg} (${res.status})`)
		}
		return data as T
	}

	/** An image from CBS as a data: URL (e.g. a soundboard icon), or null. */
	async dataUrl(path: string): Promise<string | null> {
		const headers: Record<string, string> = {}
		if (this.opts.token) headers.authorization = `Bearer ${this.opts.token}`
		try {
			const res = await fetch(`${this.base}/api/v1${path}`, { headers, signal: AbortSignal.timeout(5000) })
			const type = res.headers.get('content-type') ?? ''
			if (!res.ok || !type.startsWith('image/')) return null
			return `data:${type.split(';')[0]};base64,${Buffer.from(await res.arrayBuffer()).toString('base64')}`
		} catch {
			return null
		}
	}

	/** A call into this production: /productions/<slug><path>. */
	async prod<T = unknown>(method: string, path: string, body?: unknown): Promise<T> {
		if (!this.slug) throw new Error('not connected to a production yet')
		return this.request<T>(method, `/productions/${encodeURIComponent(this.slug)}${path}`, body)
	}

	// ------------------------------------------------------------------ connection

	async #connect(): Promise<void> {
		if (this.#stopped) return
		this.#setConnection({ status: 'connecting', message: this.slug ? undefined : 'finding the production' })
		try {
			this.slug = this.opts.production.trim() || (await this.#liveSlug())
			if (this.opts.production.trim()) await this.#checkSlug(this.slug)
		} catch (e) {
			this.#fail(e)
			return
		}
		const socket = io(this.base, {
			query: { production: this.slug },
			transports: ['websocket', 'polling'],
			reconnectionDelay: 1000,
			reconnectionDelayMax: 10000,
			timeout: 8000,
		})
		this.#socket = socket
		socket.on('connect', () => {
			this.opts.log('info', `connected to ${this.base} (production ${this.slug})`)
			this.#setConnection({ status: 'ok' })
			this.#refresh(ALL_LOADERS)
		})
		socket.on('disconnect', (reason) => {
			if (this.#stopped) return
			this.#setConnection({ status: 'connecting', message: `disconnected (${reason})` })
		})
		socket.on('connect_error', (err) => {
			if (this.#stopped) return
			const forbidden = /forbidden/i.test(err.message)
			this.#setConnection(
				forbidden
					? { status: 'auth', message: "The server refused this computer's address (ALLOWED_CIDRS)" }
					: { status: 'error', message: `can't reach the server: ${err.message}` },
			)
		})
		socket.on(SocketEvents.state, (s: StateV1) => {
			this.state = s
			this.emit('state', s)
		})
		socket.on(SocketEvents.donationShown, (d: DonationDto) => this.emit('donationShown', d))
		socket.on(SocketEvents.alert, (a: AlertDto) => {
			this.emit('alert', a)
			this.#refresh(['alerts'])
		})
		socket.on(SocketEvents.showEffect, (e: Events['effect'][0]) => this.emit('effect', e))
		socket.on(SocketEvents.entityUpdated, (e: { type: string }) => {
			const keys = LIST_KEYS[e.type]
			if (keys) this.#refresh(keys)
		})
		// lists without change events (spells, lighting setup), and a safety net for missed events
		this.#slowTimer = setInterval(() => this.#refresh(ALL_LOADERS), 60_000)
		// the lighting engine sends no events to CBS's socket: poll what's playing
		this.#lightTimer = setInterval(() => {
			if (this.connection.status === 'ok' && this.lists.lighting) this.#refresh(['light'])
		}, 2000)
	}

	/** A configured production that doesn't exist is the usual reason everything stays empty: say so. */
	async #checkSlug(slug: string): Promise<void> {
		try {
			await this.request('GET', `/productions/${encodeURIComponent(slug)}`)
		} catch (e) {
			if (!(e instanceof HttpError) || e.status !== 404) throw e
			let known = ''
			try {
				const all = await this.request<ProductionRow[]>('GET', '/productions')
				known = all.map((p) => `${p.slug}${p.status === 'live' ? ' (live)' : ''}`).join(', ')
			} catch {
				/* only the hint is lost */
			}
			throw new ConfigError(
				`There is no production "${slug}" on this server.${known ? ` Use one of: ${known}` : ''} (or leave Production empty to follow the live one)`,
			)
		}
	}

	async #liveSlug(): Promise<string> {
		const all = await this.request<ProductionRow[]>('GET', '/productions')
		const p = all.find((x) => x.status === 'live') ?? all[0]
		if (!p) throw new Error('the server has no productions yet')
		return p.slug
	}

	#fail(e: unknown): void {
		if (e instanceof ConfigError) this.#setConnection({ status: 'config', message: e.message })
		else if (e instanceof HttpError && (e.status === 401 || e.status === 403)) {
			this.#setConnection({
				status: 'auth',
				message:
					e.status === 401
						? 'The server refused the token: copy COMPANION_TOKEN from the server into this connection’s Companion token'
						: `refused: ${e.message}`,
			})
		} else this.#setConnection({ status: 'error', message: e instanceof Error ? e.message : String(e) })
		if (this.#stopped) return
		this.#retry = setTimeout(() => void this.#connect(), e instanceof ConfigError ? 15_000 : 5000)
	}

	#setConnection(c: ConnectionState): void {
		this.connection = c
		this.emit('connection', c)
	}

	// ------------------------------------------------------------------ lists

	/** Refetch some lists (debounced: entity events come in bursts). */
	/** Reload some lists now (e.g. right after an action). */
	refresh(...keys: Loader[]): void {
		this.#refresh(keys)
	}

	#refresh(keys: Loader[]): void {
		for (const k of keys) this.#pending.add(k)
		if (this.#refreshTimer) return
		this.#refreshTimer = setTimeout(() => {
			this.#refreshTimer = null
			const todo = [...this.#pending]
			this.#pending.clear()
			void this.#load(todo)
		}, 200)
	}

	async #load(keys: Loader[]): Promise<void> {
		const L = this.lists
		const loaders: Record<Loader, () => Promise<void>> = {
			showEvents: async () => void (this.lists.showEvents = await this.prod('GET', '/show-events')),
			goals: async () => void (this.lists.goals = await this.prod('GET', '/goals')),
			polls: async () => void (this.lists.polls = await this.prod('GET', '/polls')),
			schedule: async () => void (this.lists.schedule = await this.prod('GET', '/schedule')),
			spells: async () => void (this.lists.spells = await this.prod('GET', '/board/spells')),
			alerts: async () => void (this.lists.alerts = await this.prod('GET', '/alerts?open=1')),
			production: async () => {
				const p = await this.prod<ProductionRow>('GET', '')
				L.queuePaused = !!p.settings?.queuePaused
				L.rotations = p.settings?.overlays?.rotations ?? []
			},
			overlays: async () => {
				const o = await this.prod<{ catalog: OverlayCatalogItem[] }>('GET', '/overlays')
				L.overlayCatalog = o.catalog
			},
			modes: async () => {
				const [list, on] = await Promise.all([
					this.prod<{ modes: ModeDto[] }>('GET', '/modes'),
					this.prod<ModesCompanion>('GET', '/modes/companion'),
				])
				L.modes = list.modes
				L.modesOn = on
			},
			audio: async () => void (L.audio = await this.prod('GET', '/audio/companion')),
			audioLibrary: async () => {
				const a = await this.prod<{ tracks: AudioTrack[]; playlists: AudioPlaylist[] }>('GET', '/audio')
				L.tracks = a.tracks.map((t) => ({ id: t.id, kind: t.kind, name: t.name }))
				L.playlists = a.playlists.map((p) => ({ id: p.id, kind: p.kind, name: p.name }))
			},
			lighting: async () => {
				const { configured } = await this.request<{ configured: boolean }>('GET', '/lighting-status')
				if (!configured) {
					L.lighting = null
					L.light = null
					return
				}
				const o = await this.request<{ rooms: string[]; scenes: LightingScene[]; effects: LightingEffect[] }>(
					'GET',
					'/lighting/overview',
				)
				L.lighting = {
					// rooms with lights patched, plus any a scene names
					rooms: [...new Set([...o.rooms, ...o.scenes.map((x) => x.room)])],
					scenes: o.scenes.map((x) => ({ id: x.id, name: x.name, room: x.room })),
					effects: o.effects.map((x) => ({ id: x.id, name: x.name, room: x.room })),
				}
			},
			light: async () => {
				if (!L.lighting) return
				const st = await this.request<{
					state: Omit<LightingState, 'running'>
					effects: LightingState['running']
				}>('GET', '/lighting/status')
				L.light = { rooms: st.state.rooms, grand: st.state.grand, blackout: st.state.blackout, running: st.effects }
			},
			guests: async () => {
				const g = await this.prod<{ packs: GuestPack[] }>('GET', '/guests')
				L.guests = g.packs.map((x) => ({ id: x.id, name: x.name }))
			},
			dispensers: async () => {
				const d = await this.prod<(Omit<Dispenser, 'pending'> & { queue?: { pending?: number } })[]>(
					'GET',
					'/dispensers',
				)
				L.dispensers = d.map((x) => ({ id: x.id, name: x.name, enabled: x.enabled, pending: x.queue?.pending ?? 0 }))
			},
			templates: async () => {
				const t = await this.prod<{
					presets: { key: string; name: string; kind: ShowEventDto['kind']; title: string }[]
					saved: { id: string; title: string; kind: ShowEventDto['kind'] }[]
				}>('GET', '/show-events/templates')
				L.eventTemplates = [
					...t.saved.map((x) => ({ ref: `saved:${x.id}`, title: x.title, kind: x.kind, name: x.title })),
					...t.presets.map((x) => ({ ref: `preset:${x.key}`, title: x.title, kind: x.kind, name: x.name })),
				]
			},
			cards: async () => {
				const cards = await this.prod<
					(Record<string, unknown> & {
						id: string
						title: string
						enabled: boolean
						availability?: { paused?: boolean }
					})[]
				>('GET', '/cards')
				L.cards = cards.map((c) => ({
					id: c.id,
					title: c.title,
					enabled: c.enabled,
					paused: !!c.availability?.paused,
					raw: c,
				}))
			},
			hostQueue: async () => {
				const q = await this.prod<HostQueueItem[]>('GET', '/host-queue')
				L.hostQueue = q.map((x) => ({
					id: x.id,
					title: x.title,
					body: x.body,
					status: x.status,
					createdAt: x.createdAt,
				}))
			},
			tvModes: async () => {
				if (!L.tvModes.length) L.tvModes = await this.request<TvMode[]>('GET', '/tv-modes')
			},
			tvs: async () => {
				const t = await this.request<TvScreen[]>('GET', '/tvs')
				L.tvs = t.map((x) => ({ id: x.id, name: x.name, mode: x.mode, online: x.online }))
			},
		}
		const results = await Promise.allSettled(keys.map(async (k) => loaders[k]()))
		results.forEach((r, i) => {
			const k = keys[i]
			if (r.status === 'fulfilled') delete this.loadErrors[k]
			else {
				const why = r.reason instanceof Error ? r.reason.message : String(r.reason)
				if (this.loadErrors[k] !== why) this.opts.log('warn', `couldn't load ${k}: ${why}`)
				this.loadErrors[k] = why
			}
		})
		const errors = Object.entries(this.loadErrors) as [Loader, string][]
		const refused = errors.some(([, why]) => /401|403|sign_in|only admins|refused/i.test(why))
		if (
			this.connection.status === 'ok' ||
			this.connection.status === 'partial' ||
			(this.connection.status === 'auth' && this.#listsSetStatus)
		) {
			if (refused) {
				this.#listsSetStatus = true
				this.#setConnection({
					status: 'auth',
					message:
						'Live data works, but the server refuses the rest: put the server’s COMPANION_TOKEN in this connection’s Companion token',
				})
			} else if (errors.length) {
				this.#listsSetStatus = true
				this.#setConnection({
					status: 'partial',
					message: `Couldn't load ${errors.map(([k]) => k).join(', ')}: ${errors[0][1]}`,
				})
			} else if (this.#listsSetStatus) {
				this.#listsSetStatus = false
				this.#setConnection({ status: 'ok' })
			}
		}
		this.emit('lists', this.lists)
	}
}

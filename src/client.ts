import { EventEmitter } from 'node:events'
import { io, type Socket } from 'socket.io-client'
import {
	SocketEvents,
	type AlertDto,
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

/** Lists the actions' dropdowns are built from (the state only has active items). */
export interface Lists {
	showEvents: ShowEventDto[]
	goals: GoalDto[]
	polls: PollDto[]
	schedule: ScheduleItem[]
	spells: SpellDto[]
	alerts: AlertDto[]
	queuePaused: boolean
}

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

const LIST_KEYS: Record<string, (keyof Lists)[]> = {
	show_event: ['showEvents'],
	goal: ['goals'],
	poll: ['polls'],
	schedule: ['schedule'],
	production: ['queuePaused'],
	alert: ['alerts'],
}

export class CbsClient extends EventEmitter<Events> {
	readonly base: string
	slug: string | null = null
	state: StateV1 | null = null
	lists: Lists = { showEvents: [], goals: [], polls: [], schedule: [], spells: [], alerts: [], queuePaused: false }
	connection: ConnectionState = { status: 'connecting' }

	#socket: Socket | null = null
	#stopped = false
	#retry: NodeJS.Timeout | null = null
	#refreshTimer: NodeJS.Timeout | null = null
	#slowTimer: NodeJS.Timeout | null = null
	#pending = new Set<keyof Lists>()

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
			throw new HttpError(res.status, msg)
		}
		return data as T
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
			this.#refresh(['showEvents', 'goals', 'polls', 'schedule', 'spells', 'alerts', 'queuePaused'])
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
		// lists without change events (spells), and a safety net for missed events
		this.#slowTimer = setInterval(
			() => this.#refresh(['spells', 'alerts', 'goals', 'showEvents', 'polls', 'schedule', 'queuePaused']),
			60_000,
		)
	}

	async #liveSlug(): Promise<string> {
		const all = await this.request<ProductionRow[]>('GET', '/productions')
		const p = all.find((x) => x.status === 'live') ?? all[0]
		if (!p) throw new Error('the server has no productions yet')
		return p.slug
	}

	#fail(e: unknown): void {
		if (e instanceof HttpError && (e.status === 401 || e.status === 403)) {
			this.#setConnection({
				status: 'auth',
				message:
					e.status === 401
						? 'Sign-in is on: set COMPANION_TOKEN on the server and the same token here'
						: `refused: ${e.message}`,
			})
		} else this.#setConnection({ status: 'error', message: e instanceof Error ? e.message : String(e) })
		if (this.#stopped) return
		this.#retry = setTimeout(() => void this.#connect(), 5000)
	}

	#setConnection(c: ConnectionState): void {
		this.connection = c
		this.emit('connection', c)
	}

	// ------------------------------------------------------------------ lists

	/** Refetch some lists (debounced: entity events come in bursts). */
	#refresh(keys: (keyof Lists)[]): void {
		for (const k of keys) this.#pending.add(k)
		if (this.#refreshTimer) return
		this.#refreshTimer = setTimeout(() => {
			this.#refreshTimer = null
			const todo = [...this.#pending]
			this.#pending.clear()
			void this.#load(todo)
		}, 200)
	}

	async #load(keys: (keyof Lists)[]): Promise<void> {
		const loaders: Record<keyof Lists, () => Promise<void>> = {
			showEvents: async () => void (this.lists.showEvents = await this.prod('GET', '/show-events')),
			goals: async () => void (this.lists.goals = await this.prod('GET', '/goals')),
			polls: async () => void (this.lists.polls = await this.prod('GET', '/polls')),
			schedule: async () => void (this.lists.schedule = await this.prod('GET', '/schedule')),
			spells: async () => void (this.lists.spells = await this.prod('GET', '/board/spells')),
			alerts: async () => void (this.lists.alerts = await this.prod('GET', '/alerts?open=1')),
			queuePaused: async () => {
				const p = await this.prod<ProductionRow>('GET', '')
				this.lists.queuePaused = !!p.settings?.queuePaused
			},
		}
		const results = await Promise.allSettled(keys.map(async (k) => loaders[k]()))
		const failed = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected')
		const auth = failed.find(
			(r) => r.reason instanceof HttpError && (r.reason.status === 401 || r.reason.status === 403),
		)
		if (auth && this.connection.status === 'ok') {
			this.#setConnection({
				status: 'auth',
				message: 'Live data works, but buttons are refused: set COMPANION_TOKEN on the server and the same token here',
			})
		} else if (failed.length) this.opts.log('warn', `couldn't load ${keys.join(', ')}: ${String(failed[0].reason)}`)
		this.emit('lists', this.lists)
	}
}

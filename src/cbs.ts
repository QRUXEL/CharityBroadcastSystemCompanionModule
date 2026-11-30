/**
 * The parts of CharityBroadcastSystem's API this module uses.
 * Mirrors packages/contracts/src/realtime.ts (StateV1) and the DTOs of the server's feature modules.
 * Amounts are whole kronor (or the production's currency).
 */

export type PresentationStatus = 'hold_window' | 'held' | 'scheduled' | 'queued' | 'shown' | 'skipped' | 'synced'

export interface DonationDto {
	id: string
	occurredAt: string
	amount: number | null
	donorName: string | null
	displayName: string
	message: string | null
	presentationStatus: PresentationStatus
	autoReleaseAt: string | null
	heldSince: string | null
	shownAt: string | null
	isTest: boolean
	level: string
	rewards: { key: string; name: string; icon: string }[]
}

export interface TotalsDto {
	official: number
	onAir: number
	held: number
	unattributed: number
	donationCount: number
}

export interface GoalDto {
	id: string
	title: string
	kind: string
	measure: string
	target: number
	progress: number
	remaining: number
	percent: number
	status: string
	startsAt: string | null
	endsAt: string | null
	achievedAt: string | null
}

export interface PollDto {
	id: string
	title: string
	status: string
	resultShown: boolean
	closesAt: string | null
	options: { id: string; code: string; label: string; value: number; votes: number; percent: number }[]
	total: number
	leader: string | null
}

export type ShowEventKind = 'countdown' | 'train' | 'counter' | 'lowest_unique' | 'raffle'

export interface ShowEventDto {
	id: string
	kind: ShowEventKind
	title: string
	description: string
	status: 'ready' | 'active' | 'ended'
	startedAt: string | null
	endsAt: string | null
	raised: number
	donations: number
	addedSeconds: number | null
	count: number | null
	realCount?: number
	hidden: boolean
	revealed: boolean
	showing: boolean
	unitLabel: string
	pricePerUnit: number | null
	last: { delta: number; label: string; name: string; amount: number; at: string } | null
	raffle?: { tickets: number; people: number; winners: { name: string; tickets: number; at: string }[] }
	lowestUnique?: { bids: number; leader: { amount: number | null; name: string | null } | null }
}

export interface StateV1 {
	production: { id: string; slug: string; name: string; status: string; currency: string }
	totals: TotalsDto
	current: DonationDto | null
	latest: DonationDto[]
	queue: DonationDto[]
	goals: GoalDto[]
	polls: PollDto[]
	events: ShowEventDto[]
	board?: { drawers: { name: string }[]; lastSpell: { name: string; label: string; at: string } | null }
	chess?: {
		game: { id: string; title: string; status: string; turn: string; donorSide: string } | null
		instruction: string | null
	}
	auctions?: {
		items: {
			id: string
			title: string
			currentBid: number | null
			bidCount: number
			leader: string | null
			status: string
			featured: boolean
			endsAt: string | null
		}[]
		featured: { id: string; title: string }[]
		lastBid: { auctionId: string; title: string; amount: number | null; leader: string | null; at: string } | null
	}
	upNext: string | null
	nowPlaying: string | null
	leaderboard: { rank: number | null; ourAmount: number | null } | null
	overlays?: {
		cues: OverlayCue[]
		previewCues?: OverlayCue[]
		rotation?: {
			onAir: { rotationId: string; overlay: string; endsAt: string }[]
			status: { id: string; phase: string; nextAt: string | null }[]
		}
	}
	soundboard?: SoundboardState
}

// ------------------------------------------------------------------ studio (soundboard, music, modes, lighting, overlays …)

export interface OverlayCue {
	id: string
	component: string
	props: Record<string, unknown>
	startedAt: string
	endsAt: string | null
	preview?: boolean
}

export interface OverlayCatalogItem {
	id: string
	name: string
	slot: string
	/** auto = shown by CBS itself, manual = only by hand, both */
	mode: 'auto' | 'manual' | 'both'
	static: boolean
	example: Record<string, unknown>
}

export interface OverlayRotation {
	id: string
	name: string
	enabled: boolean
	everyMinutes: number
}

export interface SoundButton {
	id: string
	page: number
	slot: number
	label: string
	color: string
	emoji: string | null
	hasSound: boolean
	durationMs: number | null
}

export interface SoundboardState {
	columns: number
	rows: number
	pages: string[]
	masterVolume: number
	buttons: SoundButton[]
	playing: { playId: string; buttonId: string; startedAt: string; endsAt: string | null }[]
}

/** GET …/audio/companion */
export interface AudioCompanion {
	sfx: number
	sfxMuted: boolean
	event: number
	eventMuted: boolean
	background: number
	backgroundMuted: boolean
	backgroundPlaying: boolean
	backgroundTrack: string
	playlist: string
	eventTrack: string
	eventLooping: boolean
	eventQueue: number
}

export interface AudioTrack {
	id: string
	kind: 'event' | 'background'
	name: string
}

export interface AudioPlaylist {
	id: string
	kind: 'event' | 'background'
	name: string
}

export interface ModeDto {
	id: string
	name: string
	kind: 'main' | 'moment'
	color: string
	icon: string
	enabled: boolean
}

export interface ModesCompanion {
	main: string
	moments: number
	[name: string]: string | number | boolean
}

export interface LightingScene {
	id: string
	name: string
	room: string
}

export interface LightingEffect {
	id: string
	name: string
	room: string | null
}

/** The lighting engine's state (GET /api/v1/lighting/status → .state, .effects) */
export interface LightingState {
	rooms: Record<string, { scenes: string[]; cue: string | null; master: number }>
	grand: number
	blackout: boolean
	running: { id: string; key: string | null; preset: string | null; name: string; stopping: boolean }[]
}

export interface GuestPack {
	id: string
	name: string
}

export interface Dispenser {
	id: string
	name: string
	enabled: boolean
	pending: number
}

export interface EventTemplate {
	/** "preset:<key>" (built in) or "saved:<id>" (saved in the admin) */
	ref: string
	title: string
	kind: ShowEventKind
	name: string
}

export interface DonationCard {
	id: string
	title: string
	enabled: boolean
	paused: boolean
	/** the whole card, needed to save it back */
	raw: Record<string, unknown>
}

export interface HostQueueItem {
	id: string
	title: string
	body: string | null
	status: 'open' | 'done' | 'skipped'
	createdAt: string
}

export interface TvMode {
	value: string
	label: string
}

export interface TvScreen {
	id: string
	name: string | null
	mode: string
	online: boolean
}

export interface AlertDto {
	id: string
	kind: string
	severity: 'info' | 'warning' | 'urgent'
	title: string
	body: string | null
	createdAt: string
	acknowledgedAt: string | null
	resolvedAt: string | null
}

export interface ScheduleItem {
	id: string
	title: string
	status: 'planned' | 'live' | 'done' | 'cancelled'
	plannedStart: string | null
	sort: number
	showOnOverlay: boolean
}

export interface SpellDto {
	id: string
	name: string
	label?: string
}

export interface ProductionRow {
	id: string
	slug: string
	name: string
	status: string
	settings?: { queuePaused?: boolean; overlays?: { rotations?: OverlayRotation[] } }
}

/** Socket.IO event names (packages/contracts/src/realtime.ts SocketEvents). */
export const SocketEvents = {
	state: 'state.v1',
	donationShown: 'donation.shown',
	entityUpdated: 'entity.updated',
	alert: 'alert.created',
	showEffect: 'event.effect',
} as const

export const MOODS = ['cheer', 'dance', 'afraid', 'bored'] as const
export type Mood = (typeof MOODS)[number]

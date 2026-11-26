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
	upNext: string | null
	nowPlaying: string | null
	leaderboard: { rank: number | null; ourAmount: number | null } | null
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
	settings?: { queuePaused?: boolean }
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

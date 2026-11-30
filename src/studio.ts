/**
 * The studio around the show: soundboard, music, modes, lighting, overlays (incl. preview/take and
 * rotations), guest media on the frames, the TVs, the assistant's talk key and the money dispenser.
 *
 * Lighting goes through CBS (/api/v1/lighting/… is passed on to the lighting engine), so one server
 * address and one token cover everything.
 */
import type {
	CompanionActionDefinitions,
	CompanionFeedbackDefinitions,
	CompanionVariableDefinitions,
	DropdownChoice,
} from '@companion-module/base'
import type { ModeDto, OverlayCue, SoundButton, StateV1 } from './cbs.js'
import { emptyLists, type CbsClient, type Lists, type Loader } from './client.js'
import { clip } from './format.js'
import { C, colour, tint } from './palette.js'
import type { Value } from './model.js'
import type ModuleInstance from './main.js'

// ------------------------------------------------------------------ schemas

export type StudioActionsSchema = {
	sound_play: { options: { button: string } }
	sound_press: { options: { page: number; row: number; col: number } }
	sound_slot: { options: { page: number; slot: number } }
	mode_slot: { options: { index: number; op: string } }
	mode_key: { options: { mode: string; op: string } }
	sound_stop: { options: { button: string } }
	sound_volume: { options: { op: string; value: number } }
	music_background: { options: { op: string } }
	music_playlist: { options: { playlist: string } }
	music_event_play: { options: { track: string; now: boolean } }
	music_event: { options: { op: string } }
	music_volume: { options: { layer: string; op: string; value: number } }
	mode: { options: { mode: string; op: string } }
	modes_end_all: { options: Record<string, never> }
	light_scene: { options: { scene: string } }
	light_layer: { options: { scene: string; op: string } }
	light_level: { options: { scene: string; level: number } }
	light_effect: { options: { effect: string; op: string } }
	light_stop_effects: { options: Record<string, never> }
	light_master: { options: { room: string; op: string; value: number } }
	light_blackout: { options: { op: string } }
	light_smoke: { options: { seconds: number } }
	overlay_show: { options: { overlay: string; props: string; seconds: number; preview: boolean } }
	overlay_hide: { options: { overlay: string } }
	overlay_toggle: { options: { overlay: string; props: string; seconds: number } }
	overlay_take: { options: { overlay: string } }
	overlays_clear: { options: Record<string, never> }
	rotation: { options: { rotation: string; op: string } }
	guest_show: { options: { pack: string } }
	frames: { options: { op: string } }
	tv_brightness: { options: { tv: string; op: string; value: number } }
	tv_command: { options: { tv: string; cmd: string } }
	assistant: { options: { state: string } }
	dispense: { options: { dispenser: string; notes: number } }
	dispenser_clear: { options: { dispenser: string } }
}

export type StudioFeedbacksSchema = {
	sound_at: { type: 'value'; options: { page: number; slot: number; field: string } }
	mode_at: { type: 'value'; options: { index: number; field: string } }
	mode_pick: { type: 'value'; options: { mode: string; index: number } }
	mode_info: { type: 'value'; options: { mode: string; field: string } }
	sound_playing: { type: 'boolean'; options: { button: string } }
	mode_on: { type: 'boolean'; options: { mode: string } }
	music_playing: { type: 'boolean'; options: Record<string, never> }
	music_muted: { type: 'boolean'; options: { layer: string } }
	event_music_playing: { type: 'boolean'; options: Record<string, never> }
	light_scene_on: { type: 'boolean'; options: { scene: string } }
	light_effect_running: { type: 'boolean'; options: { effect: string } }
	light_blackout: { type: 'boolean'; options: Record<string, never> }
	overlay_on_air: { type: 'boolean'; options: { overlay: string } }
	overlay_in_preview: { type: 'boolean'; options: { overlay: string } }
	rotation_showing: { type: 'boolean'; options: { rotation: string } }
	dispenser_busy: { type: 'boolean'; options: { dispenser: string } }
	tv_offline: { type: 'boolean'; options: { tv: string } }
}

// ------------------------------------------------------------------ helpers (pure)

const LAYERS: DropdownChoice<string>[] = [
	{ id: 'sfx', label: 'Sound effects (soundboard)' },
	{ id: 'event', label: 'Event music' },
	{ id: 'background', label: 'Background music' },
]
const pick = (c: DropdownChoice<string>[], empty: string): DropdownChoice<string>[] =>
	c.length ? c : [{ id: '', label: empty }]

/** Scenes are named per room ("S1 Programledning"); the id carries the room for the engine's routes. */
export const sceneChoices = (l: Lists): DropdownChoice<string>[] =>
	(l.lighting?.scenes ?? []).map((s) => ({ id: s.id, label: `${s.room}: ${s.name}` }))
export const sceneRoom = (l: Lists, id: string): string => l.lighting?.scenes.find((s) => s.id === id)?.room ?? ''

export const cuesOf = (s: StateV1 | null, component: string, preview = false): OverlayCue[] =>
	(preview ? (s?.overlays?.previewCues ?? []) : (s?.overlays?.cues ?? [])).filter((c) => c.component === component)

export function effectRunning(l: Lists, effectId: string): boolean {
	return (l.light?.running ?? []).some(
		(r) => !r.stopping && (r.preset === effectId || r.key === `companion:${effectId}`),
	)
}

export function sceneOn(l: Lists, sceneId: string): boolean {
	return Object.values(l.light?.rooms ?? {}).some((r) => r.cue === sceneId || r.scenes.includes(sceneId))
}

/** Parse the overlay content option: JSON, or empty for the overlay's own example. */
export function overlayProps(
	text: string | undefined,
	example: Record<string, unknown> | undefined,
): Record<string, unknown> {
	const t = (text ?? '').trim()
	if (!t) return example ?? {}
	const v: unknown = JSON.parse(t)
	if (!v || typeof v !== 'object' || Array.isArray(v))
		throw new Error('the content must be a JSON object, e.g. {"text": "Hej!"}')
	return v as Record<string, unknown>
}

// ------------------------------------------------------------------ positions (keys that follow what sits in a place)

/** The soundboard button at a page and place (both from 1, places counted along the rows). */
export function soundAt(s: StateV1 | null, page: number, slot: number): SoundButton | null {
	return s?.soundboard?.buttons.find((b) => b.page === page - 1 && b.slot === slot - 1) ?? null
}

export const SOUND_AT_FIELDS = {
	label: 'Label',
	emoji: 'Emoji',
	icon: 'Picture (data URL, empty when none)',
	colour: 'Colour (number)',
	tint: 'Key face: a dark tint of the colour (number)',
	glow: 'Key face while playing (number)',
	playing: 'Playing now',
	filled: 'Something sits here',
} as const

export function soundAtField(
	s: StateV1 | null,
	icons: Map<string, string>,
	page: number,
	slot: number,
	field: string,
): Value {
	const b = soundAt(s, page, slot)
	const c = colour(b?.color)
	switch (field) {
		case 'label':
			return b?.label ?? ''
		case 'emoji':
			return b?.emoji ?? ''
		case 'icon':
			return (b && icons.get(b.id)) ?? ''
		case 'colour':
			return b ? c : C.track
		case 'tint':
			return b ? tint(c) : C.bg
		case 'glow':
			return b ? tint(c, 0.25) : C.bg
		case 'playing':
			return !!b && (s?.soundboard?.playing ?? []).some((p) => p.buttonId === b.id)
		case 'filled':
			return !!b
	}
	return ''
}

/** The modes in the admin's order (only the ones switched on); index from 1. */
export function modeAt(l: Lists, index: number): ModeDto | null {
	return l.modes.filter((m) => m.enabled !== false)[index - 1] ?? null
}

export const MODE_AT_FIELDS = {
	name: 'Name',
	icon: 'Icon (emoji)',
	kind: 'Kind (MODE or MOMENT)',
	colour: 'Colour (number)',
	tint: 'Key face while on (number)',
	on: 'On now',
	filled: 'There is a mode here',
} as const

export function modeAtField(l: Lists, index: number, field: string): Value {
	return modeField(l, modeAt(l, index), field)
}

export const modeById = (l: Lists, id: string): ModeDto | null => l.modes.find((m) => m.id === id) ?? null

/** The mode a key is set to: a chosen mode (by id), or '' + a place = the mode at that place. Returns its id. */
export function pickMode(l: Lists, mode: string, index: number): string {
	if (mode) return modeById(l, mode)?.id ?? ''
	return modeAt(l, index)?.id ?? ''
}

/** Dropdown of the real modes (by id, so a renamed mode stays on its key). */
export const modeChoices = (l: Lists): DropdownChoice<string>[] =>
	l.modes.map((m) => ({
		id: m.id,
		label: `${m.icon} ${m.name}${m.kind === 'moment' ? ' (moment)' : ''}${m.enabled === false ? ' – off' : ''}`,
	}))

export function modeField(l: Lists, m: ModeDto | null, field: string): Value {
	const c = colour(m?.color)
	switch (field) {
		case 'name':
			return m?.name ?? ''
		case 'icon':
			return m?.icon ?? ''
		case 'kind':
			return m ? (m.kind === 'moment' ? 'MOMENT' : 'MODE') : ''
		case 'colour':
			return m ? c : C.track
		case 'tint':
			return m ? tint(c, 0.35) : C.panel
		case 'on':
			return !!m && l.modesOn?.[m.name] === true
		case 'filled':
			return !!m
	}
	return ''
}

// ------------------------------------------------------------------ variables

export const ROOM_SLOTS = 3

export function studioVariableDefinitions(): CompanionVariableDefinitions<Record<string, Value>> {
	const d: Record<string, { name: string }> = {
		music_playing: { name: 'Background music is playing' },
		music_track: { name: 'Background music: track' },
		music_playlist: { name: 'Background music: playlist' },
		event_track: { name: 'Event music: what plays now' },
		event_queue: { name: 'Event music: tracks waiting' },
		volume_sfx: { name: 'Volume: sound effects (0–100)' },
		volume_event: { name: 'Volume: event music (0–100)' },
		volume_background: { name: 'Volume: background music (0–100)' },
		soundboard_master: { name: 'Soundboard master volume (0–100)' },
		sound_playing: { name: 'Soundboard: what plays now' },
		mode_main: { name: 'Mode on now (main)' },
		mode_moments: { name: 'Moments playing over it' },
		lights_blackout: { name: 'Lighting: blackout' },
		lights_grand: { name: 'Lighting: grand master (0–100)' },
		lights_effects: { name: 'Lighting: effects running' },
		overlays_on_air: { name: 'Overlays on air (manual cues)' },
		overlays_on_air_names: { name: 'Overlays on air, by name' },
		overlays_in_preview: { name: 'Overlays waiting on the preview output' },
	}
	for (let i = 1; i <= ROOM_SLOTS; i++) {
		d[`light_room_${i}`] = { name: `Lighting room ${i}: name` }
		d[`light_room_${i}_scene`] = { name: `Lighting room ${i}: scene playing` }
		d[`light_room_${i}_master`] = { name: `Lighting room ${i}: master (0–100)` }
	}
	return d
}

export function studioVariableValues(s: StateV1 | null, l: Lists): Record<string, Value> {
	const a = l.audio
	const catalog = new Map(l.overlayCatalog.map((o) => [o.id, o.name]))
	const sb = s?.soundboard
	const playing = (sb?.playing ?? []).map((p) => sb?.buttons.find((b) => b.id === p.buttonId)?.label).filter(Boolean)
	const sceneName = new Map((l.lighting?.scenes ?? []).map((x) => [x.id, x.name]))
	const cues = s?.overlays?.cues ?? []
	const v: Record<string, Value> = {
		music_playing: a?.backgroundPlaying ?? false,
		music_track: a?.backgroundTrack ?? '',
		music_playlist: a?.playlist ?? '',
		event_track: a?.eventTrack ?? '',
		event_queue: a?.eventQueue ?? 0,
		volume_sfx: a?.sfx ?? 0,
		volume_event: a?.event ?? 0,
		volume_background: a?.background ?? 0,
		soundboard_master: sb ? Math.round(sb.masterVolume * 100) : 0,
		sound_playing: playing.join(', '),
		mode_main: l.modesOn?.main ?? '',
		mode_moments: Number(l.modesOn?.moments ?? 0),
		lights_blackout: l.light?.blackout ?? false,
		lights_grand: Math.round((l.light?.grand ?? 0) * 100),
		lights_effects: (l.light?.running ?? [])
			.filter((r) => !r.stopping)
			.map((r) => r.name)
			.join(', '),
		overlays_on_air: cues.length,
		overlays_on_air_names: clip(cues.map((c) => catalog.get(c.component) ?? c.component).join(', '), 80),
		overlays_in_preview: (s?.overlays?.previewCues ?? [])
			.map((c) => catalog.get(c.component) ?? c.component)
			.join(', '),
	}
	const rooms = l.lighting?.rooms ?? []
	for (let i = 1; i <= ROOM_SLOTS; i++) {
		const room = rooms[i - 1]
		const st = room ? l.light?.rooms[room] : undefined
		v[`light_room_${i}`] = room ?? ''
		v[`light_room_${i}_scene`] = st?.cue ? (sceneName.get(st.cue) ?? '') : ''
		v[`light_room_${i}_master`] = st ? Math.round(st.master * 100) : 0
	}
	return v
}

// ------------------------------------------------------------------ actions

export function studioActions(self: ModuleInstance): CompanionActionDefinitions<StudioActionsSchema> {
	const c = (): CbsClient => {
		if (!self.client) throw new Error('not connected')
		return self.client
	}
	const l = () => self.client?.lists ?? emptyLists()
	const s = () => self.client?.state ?? null
	const run = async <T = unknown>(what: () => Promise<T>, label: string): Promise<T> => {
		try {
			return await what()
		} catch (e) {
			self.log('warn', `${label} failed: ${e instanceof Error ? e.message : String(e)}`)
			throw e
		}
	}
	const prod = async (method: string, path: string, body?: unknown): Promise<unknown> =>
		run(async () => c().prod(method, path, body), `${method} ${path}`)
	const api = async (method: string, path: string, body?: unknown): Promise<unknown> =>
		run(async () => c().request(method, path, body), `${method} ${path}`)
	const enc = encodeURIComponent

	const L = l()
	/** An empty dropdown says why: nothing made yet, or the list couldn't be loaded. */
	const none = (k: Loader, text: string) =>
		self.client?.connection.status !== 'ok' && self.client?.connection.status !== 'partial'
			? 'Not connected (see the connection status)'
			: self.client?.loadErrors[k]
				? `Couldn't load ${k} (see the connection status)`
				: text
	const sounds = pick(
		(s()?.soundboard?.buttons ?? []).map((b) => ({ id: b.id, label: `${b.label} (page ${b.page + 1})` })),
		'The soundboard is empty',
	)
	const soundsOrAll = [{ id: '', label: 'Everything playing' }, ...sounds.filter((x) => x.id)]
	const playlists = pick(
		L.playlists.filter((p) => p.kind === 'background').map((p) => ({ id: p.name, label: p.name })),
		none('audioLibrary', 'No playlists yet'),
	)
	const eventTracks = pick(
		[
			...L.playlists.filter((p) => p.kind === 'event').map((p) => ({ id: p.name, label: `${p.name} (group)` })),
			...L.tracks.filter((t) => t.kind === 'event').map((t) => ({ id: t.name, label: t.name })),
		],
		none('audioLibrary', 'No event music yet'),
	)
	const modes = pick(
		L.modes.map((m) => ({ id: m.name, label: `${m.icon} ${m.name}${m.kind === 'moment' ? ' (moment)' : ''}` })),
		none('modes', 'No modes yet'),
	)
	const scenes = pick(sceneChoices(L), L.lighting ? 'No scenes yet' : 'The lighting engine is not connected')
	const effects = pick(
		(L.lighting?.effects ?? []).map((e) => ({ id: e.id, label: e.name })),
		L.lighting ? 'No effects yet' : 'The lighting engine is not connected',
	)
	const rooms = [
		{ id: '', label: 'Grand master (everything)' },
		...(L.lighting?.rooms ?? []).map((r) => ({ id: r, label: r })),
	]
	const overlays = pick(
		L.overlayCatalog.map((o) => ({ id: o.id, label: o.name })),
		none('overlays', 'No overlays yet'),
	)
	const rotations = pick(
		L.rotations.map((r) => ({ id: r.id, label: r.name })),
		none('production', 'No rotations yet'),
	)
	const guests = pick(
		L.guests.map((g) => ({ id: g.id, label: g.name })),
		none('guests', 'No guests yet'),
	)
	const tvs = [
		{ id: 'master', label: 'All screens (master)' },
		...L.tvs.map((t) => ({ id: t.id, label: t.name || `TV ${t.id}` })),
	]
	const dispensers = pick(
		L.dispensers.map((d) => ({ id: d.id, label: d.name })),
		none('dispensers', 'No dispensers yet'),
	)
	const example = (id: string) => L.overlayCatalog.find((o) => o.id === id)?.example
	const propsField = {
		type: 'textinput' as const,
		id: 'props' as const,
		label: 'Content (JSON; empty = the overlay’s example)',
		tooltip: 'e.g. {"title": "$(custom:quest)", "body": ""}. Variables are filled in.',
		default: '',
		useVariables: true,
	}

	return {
		// ---- soundboard
		sound_play: {
			name: 'Soundboard: play a sound',
			options: [
				{
					type: 'dropdown',
					id: 'button',
					label: 'Sound',
					default: sounds[0].id,
					choices: sounds,
					allowCustom: true,
					minChoicesForSearch: 8,
				},
			],
			callback: async ({ options }) =>
				void (options.button && (await prod('POST', `/soundboard/buttons/${options.button}/play`))),
		},
		sound_press: {
			name: 'Soundboard: press a key by position',
			description: 'Plays whatever sits there, the way the key is set to play (restart, toggle …).',
			options: [
				{ type: 'number', id: 'page', label: 'Page', default: 1, min: 1, max: 50 },
				{ type: 'number', id: 'row', label: 'Row', default: 1, min: 1, max: 20 },
				{ type: 'number', id: 'col', label: 'Column', default: 1, min: 1, max: 20 },
			],
			callback: async ({ options }) =>
				void (await prod('POST', `/soundboard/press/${options.page}/${options.row}/${options.col}`)),
		},
		sound_slot: {
			name: 'Soundboard: press the key at a place',
			description:
				'The place counts along the rows from 1 (on an 8 × 4 board: 1–8 is the top row). Follows whatever sits there.',
			options: [
				{ type: 'number', id: 'page', label: 'Page', default: 1, min: 1, max: 50 },
				{ type: 'number', id: 'slot', label: 'Place', default: 1, min: 1, max: 400 },
			],
			callback: async ({ options }) => {
				const cols = s()?.soundboard?.columns ?? 8
				const i = Math.max(1, Math.round(options.slot)) - 1
				await prod(
					'POST',
					`/soundboard/press/${Math.round(options.page)}/${Math.floor(i / cols) + 1}/${(i % cols) + 1}`,
				)
			},
		},
		sound_stop: {
			name: 'Soundboard: stop',
			options: [
				{ type: 'dropdown', id: 'button', label: 'Stop', default: '', choices: soundsOrAll, allowCustom: true },
			],
			callback: async ({ options }) =>
				void (await prod('POST', options.button ? `/soundboard/buttons/${options.button}/stop` : '/soundboard/stop')),
		},
		sound_volume: {
			name: 'Soundboard: master volume',
			options: [
				{
					type: 'dropdown',
					id: 'op',
					label: 'Do',
					default: 'up',
					choices: [
						{ id: 'up', label: 'Up 5' },
						{ id: 'down', label: 'Down 5' },
						{ id: 'set', label: 'Set' },
					],
				},
				{
					type: 'number',
					id: 'value',
					label: 'Volume (0–100)',
					default: 70,
					min: 0,
					max: 100,
					isVisibleExpression: `$(options:op) == 'set'`,
				},
			],
			callback: async ({ options }) => {
				const cur = Math.round((s()?.soundboard?.masterVolume ?? 0.7) * 100)
				const v = options.op === 'set' ? options.value : cur + (options.op === 'up' ? 5 : -5)
				await prod('PATCH', '/soundboard', { masterVolume: Math.max(0, Math.min(100, v)) / 100 })
			},
		},

		// ---- music
		music_background: {
			name: 'Music: background play / pause / skip',
			options: [
				{
					type: 'dropdown',
					id: 'op',
					label: 'Do',
					default: 'toggle',
					choices: [
						{ id: 'toggle', label: 'Play / pause' },
						{ id: 'play', label: 'Play' },
						{ id: 'pause', label: 'Pause' },
						{ id: 'next', label: 'Next track' },
						{ id: 'previous', label: 'Previous track' },
					],
				},
			],
			callback: async ({ options }) => {
				await prod('POST', `/audio/background/${options.op}`)
				c().refresh('audio')
			},
		},
		music_playlist: {
			name: 'Music: switch the background playlist',
			options: [
				{
					type: 'dropdown',
					id: 'playlist',
					label: 'Playlist',
					default: playlists[0].id,
					choices: playlists,
					allowCustom: true,
				},
			],
			callback: async ({ options }) =>
				void (options.playlist && (await prod('POST', `/audio/background/playlist/${enc(options.playlist)}`))),
		},
		music_event_play: {
			name: 'Music: play event music',
			description: 'A track, or a group (one of its tracks). Background music waits until it ends.',
			options: [
				{
					type: 'dropdown',
					id: 'track',
					label: 'Track or group',
					default: eventTracks[0].id,
					choices: eventTracks,
					allowCustom: true,
				},
				{ type: 'checkbox', id: 'now', label: 'Cut in now (otherwise it queues)', default: true },
			],
			callback: async ({ options }) =>
				void (
					options.track && (await prod('POST', `/audio/event/play/${enc(options.track)}${options.now ? '?now=1' : ''}`))
				),
		},
		music_event: {
			name: 'Music: finish or stop event music',
			options: [
				{
					type: 'dropdown',
					id: 'op',
					label: 'Do',
					default: 'finish',
					choices: [
						{ id: 'finish', label: 'Finish (a loop plays to its end)' },
						{ id: 'stop', label: 'Stop now' },
					],
				},
			],
			callback: async ({ options }) =>
				void (await prod('POST', `/audio/event/${options.op === 'stop' ? 'stop' : 'finish'}`)),
		},
		music_volume: {
			name: 'Music & sound: volume or mute',
			options: [
				{ type: 'dropdown', id: 'layer', label: 'Layer', default: 'background', choices: LAYERS },
				{
					type: 'dropdown',
					id: 'op',
					label: 'Do',
					default: 'up',
					choices: [
						{ id: 'up', label: 'Up' },
						{ id: 'down', label: 'Down' },
						{ id: 'set', label: 'Set' },
						{ id: 'toggle-mute', label: 'Mute / unmute' },
						{ id: 'mute', label: 'Mute' },
						{ id: 'unmute', label: 'Unmute' },
					],
				},
				{
					type: 'number',
					id: 'value',
					label: 'Volume (0–100)',
					default: 60,
					min: 0,
					max: 100,
					isVisibleExpression: `$(options:op) == 'set'`,
				},
			],
			callback: async ({ options }) => {
				await prod(
					'POST',
					`/audio/volume/${options.layer}/${options.op}${options.op === 'set' ? `/${options.value}` : ''}`,
				)
				c().refresh('audio')
			},
		},

		// ---- modes
		mode: {
			name: 'Modes: start, end or toggle',
			description: 'A mode sets lights, music, overlays, frames and TVs together.',
			options: [
				{ type: 'dropdown', id: 'mode', label: 'Mode', default: modes[0].id, choices: modes, allowCustom: true },
				{
					type: 'dropdown',
					id: 'op',
					label: 'Do',
					default: 'toggle',
					choices: [
						{ id: 'toggle', label: 'Toggle' },
						{ id: 'start', label: 'Start' },
						{ id: 'end', label: 'End' },
					],
				},
			],
			callback: async ({ options }) => {
				if (!options.mode) return
				await prod('POST', `/modes/by-name/${enc(options.mode)}/${options.op}`)
				c().refresh('modes')
			},
		},
		mode_slot: {
			name: 'Modes: the mode at a place (in the admin’s order)',
			options: [
				{ type: 'number', id: 'index', label: 'Place', default: 1, min: 1, max: 100 },
				{
					type: 'dropdown',
					id: 'op',
					label: 'Do',
					default: 'toggle',
					choices: [
						{ id: 'toggle', label: 'Toggle' },
						{ id: 'start', label: 'Start' },
						{ id: 'end', label: 'End' },
					],
				},
			],
			callback: async ({ options }) => {
				const m = modeAt(l(), Math.round(options.index))
				if (!m) return
				await prod('POST', `/modes/by-name/${enc(m.name)}/${options.op}`)
				c().refresh('modes')
			},
		},
		mode_key: {
			name: 'Modes: a mode (chosen by id, follows renames)',
			description: 'On a mode key the mode comes from the key’s own “mode” variable: pick it there.',
			options: [
				{
					type: 'dropdown',
					id: 'mode',
					label: 'Mode',
					default: modeChoices(l())[0]?.id ?? '',
					choices: pick(modeChoices(l()), none('modes', 'No modes yet')),
					allowCustom: true,
				},
				{
					type: 'dropdown',
					id: 'op',
					label: 'Do',
					default: 'toggle',
					choices: [
						{ id: 'toggle', label: 'Toggle' },
						{ id: 'start', label: 'Start' },
						{ id: 'end', label: 'End' },
					],
				},
			],
			callback: async ({ options }) => {
				const m = modeById(l(), options.mode)
				if (!m) return self.log('info', `no mode ${options.mode || '(none chosen)'}`)
				await prod('POST', `/modes/by-name/${enc(m.name)}/${options.op}`)
				c().refresh('modes')
			},
		},
		modes_end_all: {
			name: 'Modes: end everything',
			options: [],
			callback: async () => {
				await prod('POST', '/modes/end-all')
				c().refresh('modes')
			},
		},

		// ---- lighting
		light_scene: {
			name: 'Lighting: go to a scene',
			description: 'Crossfades the scene’s room to it.',
			options: [
				{
					type: 'dropdown',
					id: 'scene',
					label: 'Scene',
					default: scenes[0].id,
					choices: scenes,
					allowCustom: true,
					minChoicesForSearch: 8,
				},
			],
			callback: async ({ options }) => {
				const room = sceneRoom(l(), options.scene)
				if (!options.scene || !room) return
				await api('POST', `/lighting/companion/scene/${enc(room)}/${enc(options.scene)}`)
				c().refresh('light')
			},
		},
		light_layer: {
			name: 'Lighting: layer a scene on top',
			options: [
				{
					type: 'dropdown',
					id: 'scene',
					label: 'Scene',
					default: scenes[0].id,
					choices: scenes,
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
						{ id: 'on', label: 'On' },
						{ id: 'off', label: 'Off' },
					],
				},
			],
			callback: async ({ options }) => {
				const room = sceneRoom(l(), options.scene)
				if (!room) return
				await api(
					'POST',
					`/lighting/companion/layer/${enc(room)}/${enc(options.scene)}${options.op === 'toggle' ? '' : `/${options.op}`}`,
				)
				c().refresh('light')
			},
		},
		light_level: {
			name: 'Lighting: a scene’s level',
			options: [
				{
					type: 'dropdown',
					id: 'scene',
					label: 'Scene',
					default: scenes[0].id,
					choices: scenes,
					allowCustom: true,
					minChoicesForSearch: 8,
				},
				{ type: 'number', id: 'level', label: 'Level (0–100)', default: 100, min: 0, max: 100 },
			],
			callback: async ({ options }) => {
				const room = sceneRoom(l(), options.scene)
				if (room) await api('POST', `/lighting/companion/level/${enc(room)}/${enc(options.scene)}/${options.level}`)
			},
		},
		light_effect: {
			name: 'Lighting: an effect',
			options: [
				{
					type: 'dropdown',
					id: 'effect',
					label: 'Effect',
					default: effects[0].id,
					choices: effects,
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
						{ id: 'effect', label: 'Start' },
						{ id: 'stop', label: 'Stop' },
					],
				},
			],
			callback: async ({ options }) => {
				if (!options.effect) return
				await api('POST', `/lighting/companion/${options.op}/${enc(options.effect)}`)
				c().refresh('light')
			},
		},
		light_stop_effects: {
			name: 'Lighting: stop every effect',
			options: [],
			callback: async () => {
				await api('POST', '/lighting/effects/stop', { all: true, fadeMs: 500 })
				c().refresh('light')
			},
		},
		light_master: {
			name: 'Lighting: master level',
			options: [
				{ type: 'dropdown', id: 'room', label: 'Master', default: '', choices: rooms, allowCustom: true },
				{
					type: 'dropdown',
					id: 'op',
					label: 'Do',
					default: 'set',
					choices: [
						{ id: 'set', label: 'Set' },
						{ id: 'up', label: 'Up 10' },
						{ id: 'down', label: 'Down 10' },
					],
				},
				{
					type: 'number',
					id: 'value',
					label: 'Level (0–100)',
					default: 100,
					min: 0,
					max: 100,
					isVisibleExpression: `$(options:op) == 'set'`,
				},
			],
			callback: async ({ options }) => {
				const st = l().light
				const cur = options.room ? (st?.rooms[options.room]?.master ?? 1) : (st?.grand ?? 1)
				const v = options.op === 'set' ? options.value / 100 : cur + (options.op === 'up' ? 0.1 : -0.1)
				await api('POST', '/lighting/master', {
					room: options.room || null,
					value: Math.max(0, Math.min(1, v)),
					fadeMs: 300,
				})
				c().refresh('light')
			},
		},
		light_blackout: {
			name: 'Lighting: blackout',
			options: [
				{
					type: 'dropdown',
					id: 'op',
					label: 'Do',
					default: 'toggle',
					choices: [
						{ id: 'toggle', label: 'Toggle' },
						{ id: 'on', label: 'On' },
						{ id: 'off', label: 'Off' },
					],
				},
			],
			callback: async ({ options }) => {
				const on = options.op === 'toggle' ? !l().light?.blackout : options.op === 'on'
				await api('POST', `/lighting/companion/blackout/${on ? 'on' : 'off'}`)
				c().refresh('light')
			},
		},
		light_smoke: {
			name: 'Lighting: smoke burst',
			options: [{ type: 'number', id: 'seconds', label: 'Seconds', default: 3, min: 0.5, max: 60, step: 0.5 }],
			callback: async ({ options }) =>
				void (await api('POST', '/lighting/smoke', { durationMs: Math.round(options.seconds * 1000) })),
		},

		// ---- overlays
		overlay_show: {
			name: 'Overlays: show',
			description: 'Puts an overlay on air (or on the preview output, to check before taking it).',
			options: [
				{
					type: 'dropdown',
					id: 'overlay',
					label: 'Overlay',
					default: overlays[0].id,
					choices: overlays,
					allowCustom: true,
					minChoicesForSearch: 8,
				},
				propsField,
				{ type: 'number', id: 'seconds', label: 'For (seconds, 0 = until taken down)', default: 0, min: 0, max: 86400 },
				{
					type: 'checkbox',
					id: 'preview',
					label: 'To the preview output (take it with “Overlays: take”)',
					default: false,
				},
			],
			callback: async ({ options }) => {
				if (!options.overlay) return
				await prod('POST', '/overlays/cues', {
					component: options.overlay,
					props: overlayProps(options.props, example(options.overlay)),
					durationSeconds: options.seconds || null,
					preview: options.preview,
				})
			},
		},
		overlay_hide: {
			name: 'Overlays: take down',
			description: 'Takes down every cue of this overlay that is on air.',
			options: [
				{
					type: 'dropdown',
					id: 'overlay',
					label: 'Overlay',
					default: overlays[0].id,
					choices: overlays,
					allowCustom: true,
					minChoicesForSearch: 8,
				},
			],
			callback: async ({ options }) => {
				for (const cue of cuesOf(s(), options.overlay)) await prod('DELETE', `/overlays/cues/${cue.id}`)
			},
		},
		overlay_toggle: {
			name: 'Overlays: show / take down',
			options: [
				{
					type: 'dropdown',
					id: 'overlay',
					label: 'Overlay',
					default: overlays[0].id,
					choices: overlays,
					allowCustom: true,
					minChoicesForSearch: 8,
				},
				propsField,
				{ type: 'number', id: 'seconds', label: 'For (seconds, 0 = until taken down)', default: 0, min: 0, max: 86400 },
			],
			callback: async ({ options }) => {
				if (!options.overlay) return
				const on = cuesOf(s(), options.overlay)
				if (on.length) for (const cue of on) await prod('DELETE', `/overlays/cues/${cue.id}`)
				else
					await prod('POST', '/overlays/cues', {
						component: options.overlay,
						props: overlayProps(options.props, example(options.overlay)),
						durationSeconds: options.seconds || null,
					})
			},
		},
		overlay_take: {
			name: 'Overlays: take from preview to air',
			options: [
				{
					type: 'dropdown',
					id: 'overlay',
					label: 'Overlay',
					default: '',
					choices: [{ id: '', label: 'Everything on the preview output' }, ...overlays.filter((o) => o.id)],
					allowCustom: true,
				},
			],
			callback: async ({ options }) => {
				const cues = (s()?.overlays?.previewCues ?? []).filter(
					(x) => !options.overlay || x.component === options.overlay,
				)
				for (const cue of cues) await prod('POST', `/overlays/cues/${cue.id}/take`)
			},
		},
		overlays_clear: {
			name: 'Overlays: take everything down (panic)',
			options: [],
			callback: async () => void (await prod('POST', '/overlays/clear')),
		},
		rotation: {
			name: 'Overlays: run or stop a rotation',
			options: [
				{
					type: 'dropdown',
					id: 'rotation',
					label: 'Rotation',
					default: rotations[0].id,
					choices: rotations,
					allowCustom: true,
				},
				{
					type: 'dropdown',
					id: 'op',
					label: 'Do',
					default: 'run',
					choices: [
						{ id: 'run', label: 'Run a round now' },
						{ id: 'stop', label: 'Stop the round' },
					],
				},
			],
			callback: async ({ options }) =>
				void (
					options.rotation &&
					(await prod('POST', `/overlays/rotations/${enc(options.rotation)}/${options.op === 'stop' ? 'stop' : 'run'}`))
				),
		},

		// ---- frames, TVs, assistant, dispenser
		guest_show: {
			name: 'Frames: show a guest’s media',
			options: [
				{
					type: 'dropdown',
					id: 'pack',
					label: 'Guest',
					default: guests[0].id,
					choices: guests,
					allowCustom: true,
					minChoicesForSearch: 8,
				},
			],
			callback: async ({ options }) =>
				void (options.pack && (await prod('POST', `/guests/packs/${options.pack}/show`))),
		},
		frames: {
			name: 'Frames: back to normal or release',
			options: [
				{
					type: 'dropdown',
					id: 'op',
					label: 'Do',
					default: 'normal',
					choices: [
						{ id: 'normal', label: 'Back to normal (portraits, ends painting)' },
						{ id: 'release', label: 'Release guest media from every frame' },
					],
				},
			],
			callback: async ({ options }) =>
				void (await prod('POST', `/guests/${options.op === 'release' ? 'release' : 'normal'}`, {})),
		},
		tv_brightness: {
			name: 'TVs: brightness',
			options: [
				{ type: 'dropdown', id: 'tv', label: 'Screen', default: 'master', choices: tvs, allowCustom: true },
				{
					type: 'dropdown',
					id: 'op',
					label: 'Do',
					default: 'up',
					choices: [
						{ id: 'up', label: 'Up' },
						{ id: 'down', label: 'Down' },
						{ id: 'set', label: 'Set' },
						{ id: 'clear', label: 'Follow the master again' },
					],
				},
				{
					type: 'number',
					id: 'value',
					label: 'Brightness (0–100)',
					default: 80,
					min: 0,
					max: 100,
					isVisibleExpression: `$(options:op) == 'set'`,
				},
			],
			callback: async ({ options }) =>
				void (await api(
					'POST',
					`/tvs/brightness/${enc(options.tv || 'master')}/${options.op === 'set' ? options.value : options.op}`,
				)),
		},
		tv_command: {
			name: 'TVs: reload or identify',
			options: [
				{
					type: 'dropdown',
					id: 'tv',
					label: 'Screen',
					default: '',
					choices: [{ id: '', label: 'Every screen' }, ...tvs.slice(1)],
					allowCustom: true,
				},
				{
					type: 'dropdown',
					id: 'cmd',
					label: 'Do',
					default: 'identify',
					choices: [
						{ id: 'identify', label: 'Identify (shows its name)' },
						{ id: 'reload', label: 'Reload' },
					],
				},
			],
			callback: async ({ options }) => {
				const ids = options.tv ? [options.tv] : l().tvs.map((t) => t.id)
				for (const id of ids) await api('POST', `/tvs/${enc(id)}/${options.cmd === 'reload' ? 'reload' : 'identify'}`)
			},
		},
		assistant: {
			name: 'Assistant: talk key',
			description: 'Put “Press to talk” on the key’s press and “Release” on its release.',
			options: [
				{
					type: 'dropdown',
					id: 'state',
					label: 'Do',
					default: 'down',
					choices: [
						{ id: 'down', label: 'Press to talk' },
						{ id: 'up', label: 'Release (sends what was said)' },
						{ id: 'toggle', label: 'Toggle talking' },
						{ id: 'stop', label: 'Stop it speaking' },
					],
				},
			],
			callback: async ({ options }) => void (await prod('POST', `/assistant/ptt/${options.state}`)),
		},
		dispense: {
			name: 'Money dispenser: drop notes',
			options: [
				{
					type: 'dropdown',
					id: 'dispenser',
					label: 'Dispenser',
					default: dispensers[0].id,
					choices: dispensers,
					allowCustom: true,
				},
				{ type: 'number', id: 'notes', label: 'Notes', default: 1, min: 1, max: 100 },
			],
			callback: async ({ options }) =>
				void (
					options.dispenser &&
					(await prod('POST', `/dispensers/${options.dispenser}/dispense`, { notes: options.notes, name: 'Companion' }))
				),
		},
		dispenser_clear: {
			name: 'Money dispenser: clear the queue',
			options: [
				{
					type: 'dropdown',
					id: 'dispenser',
					label: 'Dispenser',
					default: dispensers[0].id,
					choices: dispensers,
					allowCustom: true,
				},
			],
			callback: async ({ options }) =>
				void (options.dispenser && (await prod('POST', `/dispensers/${options.dispenser}/clear`))),
		},
	}
}

// ------------------------------------------------------------------ feedbacks

export function studioFeedbacks(self: ModuleInstance): CompanionFeedbackDefinitions<StudioFeedbacksSchema> {
	const l = () => self.client?.lists ?? emptyLists()
	const s = () => self.client?.state ?? null
	const L = l()
	const sounds = (s()?.soundboard?.buttons ?? []).map((b) => ({ id: b.id, label: b.label }))
	const modes = L.modes.map((m) => ({ id: m.name, label: m.name }))
	const scenes = sceneChoices(L)
	const effects = (L.lighting?.effects ?? []).map((e) => ({ id: e.id, label: e.name }))
	const overlays = L.overlayCatalog.map((o) => ({ id: o.id, label: o.name }))
	const rotations = L.rotations.map((r) => ({ id: r.id, label: r.name }))
	const tvs = L.tvs.map((t) => ({ id: t.id, label: t.name || `TV ${t.id}` }))
	const dispensers = L.dispensers.map((d) => ({ id: d.id, label: d.name }))
	const first = (x: DropdownChoice<string>[]) => x[0]?.id ?? ''
	const dd = <K extends string>(id: K, label: string, choices: DropdownChoice<string>[]) => ({
		type: 'dropdown' as const,
		id,
		label,
		default: first(choices),
		choices,
		allowCustom: true,
		minChoicesForSearch: 8,
	})

	return {
		sound_at: {
			type: 'value',
			name: 'Soundboard: what sits at a place (for local variables)',
			options: [
				{ type: 'number', id: 'page', label: 'Page', default: 1, min: 1, max: 50 },
				{ type: 'number', id: 'slot', label: 'Place', default: 1, min: 1, max: 400 },
				{
					type: 'dropdown',
					id: 'field',
					label: 'Value',
					default: 'label',
					choices: Object.entries(SOUND_AT_FIELDS).map(([id, label]) => ({ id, label })),
				},
			],
			callback: ({ options }) =>
				soundAtField(s(), self.icons, Math.round(options.page), Math.round(options.slot), options.field),
		},
		mode_pick: {
			type: 'value',
			name: 'Modes: the mode this key controls (pick it here)',
			description:
				'The key’s “mode” variable: choose a mode, or “By place” for the mode at a place in the admin’s order.',
			options: [
				{
					type: 'dropdown',
					id: 'mode',
					label: 'Mode',
					default: '',
					choices: [{ id: '', label: 'By place in the admin’s order' }, ...modeChoices(l())],
					allowCustom: true,
					minChoicesForSearch: 8,
				},
				{
					type: 'number',
					id: 'index',
					label: 'Place',
					default: 1,
					min: 1,
					max: 100,
					isVisibleExpression: `$(options:mode) == ''`,
				},
			],
			callback: ({ options }) => pickMode(l(), options.mode, Math.round(options.index)),
		},
		mode_info: {
			type: 'value',
			name: 'Modes: a mode’s name, icon, colour or state (for local variables)',
			options: [
				{ type: 'textinput', id: 'mode', label: 'Mode id', default: '$(local:mode)', useVariables: true },
				{
					type: 'dropdown',
					id: 'field',
					label: 'Value',
					default: 'name',
					choices: Object.entries(MODE_AT_FIELDS).map(([id, label]) => ({ id, label })),
				},
			],
			callback: ({ options }) => modeField(l(), modeById(l(), options.mode), options.field),
		},
		mode_at: {
			type: 'value',
			name: 'Modes: the mode at a place (for local variables)',
			options: [
				{ type: 'number', id: 'index', label: 'Place', default: 1, min: 1, max: 100 },
				{
					type: 'dropdown',
					id: 'field',
					label: 'Value',
					default: 'name',
					choices: Object.entries(MODE_AT_FIELDS).map(([id, label]) => ({ id, label })),
				},
			],
			callback: ({ options }) => modeAtField(l(), Math.round(options.index), options.field),
		},
		sound_playing: {
			type: 'boolean',
			name: 'Soundboard: a sound is playing',
			defaultStyle: { bgcolor: C.purple, color: C.black },
			options: [dd('button', 'Sound', sounds)],
			callback: ({ options }) => (s()?.soundboard?.playing ?? []).some((p) => p.buttonId === options.button),
		},
		mode_on: {
			type: 'boolean',
			name: 'Modes: this mode is on',
			defaultStyle: { bgcolor: C.gold, color: C.black },
			options: [dd('mode', 'Mode', modes)],
			callback: ({ options }) => l().modesOn?.[options.mode] === true,
		},
		music_playing: {
			type: 'boolean',
			name: 'Music: background music is playing',
			defaultStyle: { bgcolor: C.purple, color: C.black },
			options: [],
			callback: () => !!l().audio?.backgroundPlaying,
		},
		music_muted: {
			type: 'boolean',
			name: 'Music & sound: a layer is muted',
			defaultStyle: { bgcolor: C.red, color: C.white },
			options: [{ type: 'dropdown', id: 'layer', label: 'Layer', default: 'background', choices: LAYERS }],
			callback: ({ options }) => {
				const a = l().audio
				return (
					!!a && (options.layer === 'sfx' ? a.sfxMuted : options.layer === 'event' ? a.eventMuted : a.backgroundMuted)
				)
			},
		},
		event_music_playing: {
			type: 'boolean',
			name: 'Music: event music is playing',
			defaultStyle: { bgcolor: C.purple, color: C.black },
			options: [],
			callback: () => !!l().audio?.eventTrack,
		},
		light_scene_on: {
			type: 'boolean',
			name: 'Lighting: a scene is playing',
			defaultStyle: { bgcolor: C.gold, color: C.black },
			options: [dd('scene', 'Scene', scenes)],
			callback: ({ options }) => sceneOn(l(), options.scene),
		},
		light_effect_running: {
			type: 'boolean',
			name: 'Lighting: an effect is running',
			defaultStyle: { bgcolor: C.gold, color: C.black },
			options: [dd('effect', 'Effect', effects)],
			callback: ({ options }) => effectRunning(l(), options.effect),
		},
		light_blackout: {
			type: 'boolean',
			name: 'Lighting: blackout is on',
			defaultStyle: { bgcolor: C.red, color: C.white },
			options: [],
			callback: () => !!l().light?.blackout,
		},
		overlay_on_air: {
			type: 'boolean',
			name: 'Overlays: on air',
			defaultStyle: { bgcolor: C.red, color: C.white },
			options: [dd('overlay', 'Overlay', overlays)],
			callback: ({ options }) => cuesOf(s(), options.overlay).length > 0,
		},
		overlay_in_preview: {
			type: 'boolean',
			name: 'Overlays: waiting on the preview output',
			defaultStyle: { bgcolor: C.green, color: C.black },
			options: [dd('overlay', 'Overlay', overlays)],
			callback: ({ options }) => cuesOf(s(), options.overlay, true).length > 0,
		},
		rotation_showing: {
			type: 'boolean',
			name: 'Overlays: a rotation is showing',
			defaultStyle: { bgcolor: C.orange, color: C.black },
			options: [dd('rotation', 'Rotation', rotations)],
			callback: ({ options }) =>
				(s()?.overlays?.rotation?.status ?? []).some((r) => r.id === options.rotation && r.phase === 'showing'),
		},
		dispenser_busy: {
			type: 'boolean',
			name: 'Money dispenser: notes waiting',
			defaultStyle: { bgcolor: C.green, color: C.black },
			options: [dd('dispenser', 'Dispenser', dispensers)],
			callback: ({ options }) => (l().dispensers.find((d) => d.id === options.dispenser)?.pending ?? 0) > 0,
		},
		tv_offline: {
			type: 'boolean',
			name: 'TVs: a screen is offline',
			defaultStyle: { bgcolor: C.red, color: C.white },
			options: [dd('tv', 'Screen', tvs)],
			callback: ({ options }) => l().tvs.find((t) => t.id === options.tv)?.online === false,
		},
	}
}

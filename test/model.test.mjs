import { test } from 'node:test'
import assert from 'node:assert/strict'
import { clock, kr, krShort, secondsUntil } from '../dist/format.js'
import { eventFields, eventSlots, goalFields, pollFields } from '../dist/model.js'
import { variableValues } from '../dist/variables.js'
import { buildPresets } from '../dist/presets.js'
import { emptyLists } from '../dist/client.js'
import { cuesOf, effectRunning, overlayProps, sceneOn, studioVariableValues } from '../dist/studio.js'

const NOW = Date.parse('2026-12-14T20:00:00Z')
const at = (s) => new Date(NOW + s * 1000).toISOString()

test('money and clocks', () => {
	assert.equal(kr(1234567), '1 234 567')
	assert.equal(kr(-950), '-950')
	assert.equal(kr(null), '–')
	assert.equal(krShort(9999), '9 999')
	assert.equal(krShort(12400), '12,4k')
	assert.equal(krShort(734000), '734k')
	assert.equal(krShort(1234567), '1,23M')
	assert.equal(clock(65), '1:05')
	assert.equal(clock(3725), '1:02:05')
	assert.equal(clock(-3), '0:00')
	assert.equal(secondsUntil(at(10.2), NOW), 11)
})

const STUDIO_LISTS = {
	modes: [{ id: 'm1', name: 'Julfest', kind: 'main', color: 'grape', icon: '🎄', enabled: true }],
	modesOn: { main: 'Julfest', moments: 0, Julfest: true },
	audio: {
		sfx: 80,
		sfxMuted: false,
		event: 70,
		eventMuted: true,
		background: 40,
		backgroundMuted: false,
		backgroundPlaying: true,
		backgroundTrack: 'Jingle',
		playlist: 'Jul',
		eventTrack: '',
		eventLooping: false,
		eventQueue: 0,
	},
	playlists: [{ id: 'pl1', kind: 'background', name: 'Jul' }],
	tracks: [{ id: 't1', kind: 'event', name: 'Fanfar' }],
	lighting: {
		rooms: ['Studio 1', 'Studio 2'],
		scenes: [
			{ id: 'sc1', name: 'S1 Programledning', room: 'Studio 1' },
			{ id: 'sc2', name: 'S2 Greenscreen', room: 'Studio 2' },
		],
		effects: [
			{ id: 'fx-party', name: 'Party', room: 'Studio 1' },
			{ id: 'fx-smoke', name: 'Smoke burst', room: 'Studio 1' },
		],
	},
	light: {
		rooms: {
			'Studio 1': { scenes: ['sc1'], cue: 'sc1', master: 0.8 },
			'Studio 2': { scenes: [], cue: null, master: 1 },
		},
		grand: 1,
		blackout: false,
		running: [{ id: 'x', key: 'companion:fx-party', preset: 'fx-party', name: 'Party', stopping: false }],
	},
	overlayCatalog: [
		{ id: 'quest', name: 'Uppdrag', slot: 'fullscreen', mode: 'manual', static: false, example: { title: 'x' } },
		{ id: 'sh-logo', name: 'Logga', slot: 'logo', mode: 'both', static: true, example: { badge: true } },
		{ id: 'host-points', name: 'Poäng', slot: 'fullscreen', mode: 'manual', static: false, example: {} },
	],
	rotations: [{ id: 'r1', name: 'QR-koder', enabled: true, everyMinutes: 10 }],
	guests: [{ id: 'g1', name: '🎨 Shrek' }],
	dispensers: [{ id: 'd1', name: 'Sedelautomat', enabled: true, pending: 2 }],
	tvs: [{ id: '1', name: 'Above sofa', mode: 'canvas', online: false }],
}
const STUDIO_STATE = {
	soundboard: {
		columns: 8,
		rows: 4,
		pages: ['Sidan 1'],
		masterVolume: 0.64,
		buttons: [
			{
				id: 'b1',
				page: 0,
				slot: 0,
				label: 'Air horn',
				color: '#e53935',
				emoji: null,
				hasSound: true,
				durationMs: 3000,
			},
			{ id: 'b2', page: 0, slot: 1, label: 'Skratt', color: '#ffb300', emoji: '😂', hasSound: true, durationMs: 4000 },
		],
		playing: [{ playId: 'p', buttonId: 'b2', startedAt: '', endsAt: null }],
	},
	overlays: {
		cues: [{ id: 'c1', component: 'quest', props: {}, startedAt: '', endsAt: null }],
		previewCues: [{ id: 'c2', component: 'sh-logo', props: {}, startedAt: '', endsAt: null, preview: true }],
	},
}

test('studio: lighting, overlays and variables', () => {
	const l = { ...emptyLists(), ...STUDIO_LISTS }
	assert.equal(sceneOn(l, 'sc1'), true)
	assert.equal(sceneOn(l, 'sc2'), false)
	assert.equal(effectRunning(l, 'fx-party'), true)
	assert.equal(effectRunning(l, 'fx-smoke'), false)
	assert.equal(cuesOf(STUDIO_STATE, 'quest').length, 1)
	assert.equal(cuesOf(STUDIO_STATE, 'sh-logo', true).length, 1)
	assert.deepEqual(overlayProps('', { title: 'x' }), { title: 'x' })
	assert.deepEqual(overlayProps(' {"text": "Hej"} ', {}), { text: 'Hej' })
	assert.throws(() => overlayProps('[1]', {}))
	const v = studioVariableValues(STUDIO_STATE, l)
	assert.equal(v.music_track, 'Jingle')
	assert.equal(v.soundboard_master, 64)
	assert.equal(v.sound_playing, 'Skratt')
	assert.equal(v.mode_main, 'Julfest')
	assert.equal(v.light_room_1, 'Studio 1')
	assert.equal(v.light_room_1_scene, 'S1 Programledning')
	assert.equal(v.light_room_1_master, 80)
	assert.equal(v.lights_effects, 'Party')
	assert.equal(v.overlays_on_air_names, 'Uppdrag')
	assert.equal(v.overlays_in_preview, 'Logga')
})

const countdown = {
	id: 'e1',
	kind: 'countdown',
	title: 'Nattmanglet',
	status: 'active',
	endsAt: at(95),
	raised: 4200,
	donations: 7,
	addedSeconds: 125,
	count: null,
	hidden: false,
	revealed: false,
	showing: true,
	unitLabel: '',
	pricePerUnit: 2,
	last: { delta: 40, label: '+40 s', name: 'Anna', amount: 80, at: at(-5) },
}
const counter = {
	...countdown,
	id: 'e2',
	kind: 'counter',
	title: 'Armhävningar',
	endsAt: null,
	count: null,
	realCount: 42,
	hidden: true,
	unitLabel: 'st',
	pricePerUnit: 50,
}

test('show events: the main value follows the kind, and a hidden counter still shows the real total here', () => {
	const f = eventFields(countdown, NOW)
	assert.equal(f.headline, '1:35')
	assert.equal(f.seconds_left, 95)
	assert.equal(f.added, '2:05')
	assert.equal(f.price, '2 kr/s')
	assert.equal(f.last, '+40 s Anna')
	const c = eventFields(counter, NOW)
	assert.equal(c.headline, '42')
	assert.equal(c.count_label, '42 st')
	assert.equal(c.price, '50 kr/st')
	assert.equal(eventFields({ ...countdown, status: 'ready', endsAt: null }, NOW).headline, 'READY')
	assert.equal(eventFields(null, NOW).headline, '')
})

test('event slots: running ones first, ending soonest first', () => {
	const later = { ...countdown, id: 'e3', endsAt: at(500) }
	const ended = { ...countdown, id: 'e4', status: 'ended', showing: false }
	assert.deepEqual(
		eventSlots({ events: [ended, later, countdown] }).map((e) => e.id),
		['e1', 'e3', 'e4'],
	)
})

test('goals and votes', () => {
	const g = goalFields(
		{
			id: 'g',
			title: 'Kvällsmålet',
			status: 'active',
			percent: 64.4,
			progress: 12880,
			target: 20000,
			remaining: 7120,
			endsAt: at(600),
		},
		NOW,
	)
	assert.deepEqual([g.percent, g.progress_fmt, g.target_fmt, g.time], [64, '12 880', '20 000', '10:00'])
	assert.equal(goalFields({ title: 'x', status: 'achieved', percent: 130, endsAt: null }, NOW).percent, 100)
	const p = pollFields(
		{
			id: 'p',
			title: 'Nästa låt',
			status: 'open',
			resultShown: false,
			closesAt: null,
			total: 900,
			leader: 'Kent',
			options: [
				{ code: 'A', label: 'Abba', value: 300, percent: 33.3 },
				{ code: 'B', label: 'Kent', value: 600, percent: 66.7 },
			],
		},
		NOW,
	)
	assert.deepEqual([p.leader, p.leader_percent, p.summary, p.total_fmt], ['Kent', 67, 'A 33% · B 67%', '900'])
})

test('variables from a state', () => {
	const state = {
		production: { id: 'p', slug: 'sh26', name: 'Streamhjälpen 2026', status: 'live', currency: 'SEK' },
		totals: { official: 734512, onAir: 733012, held: 1500, unattributed: 0, donationCount: 4182 },
		current: null,
		latest: [
			{
				id: 'd1',
				displayName: 'Anna',
				amount: 250,
				message: 'Heja!',
				presentationStatus: 'shown',
				occurredAt: at(-60),
				level: 'small',
				isTest: false,
			},
		],
		queue: [
			{
				id: 'd2',
				displayName: 'Stor Givare',
				amount: 1500,
				presentationStatus: 'held',
				occurredAt: at(-90),
				heldSince: at(-75),
				autoReleaseAt: at(45),
				level: 'large',
				isTest: false,
			},
		],
		goals: [],
		polls: [],
		events: [countdown],
		upNext: 'Kent-quiz',
		nowPlaying: 'Morgonshow',
		leaderboard: { rank: 3, ourAmount: 734512 },
	}
	const v = variableValues(state, { ...emptyLists(), queuePaused: true }, { status: 'ok' }, NOW)
	assert.equal(v.total_fmt, '733 012')
	assert.equal(v.total_short, '733k')
	assert.equal(v.held_count, 1)
	assert.equal(v.held_name, 'Stor Givare')
	assert.equal(v.held_wait, '1:15')
	assert.equal(v.held_auto_release, '0:45')
	assert.equal(v.last_name, 'Anna')
	assert.equal(v.rank_text, '#3')
	assert.equal(v.event_1_time, '1:35')
	assert.equal(v.event_2_title, '')
	assert.equal(v.queue_paused, true)
	assert.equal(v.connected, true)
})

test('presets: per-item groups and valid references', () => {
	const lists = {
		...emptyLists(),
		showEvents: [countdown, counter],
		goals: [{ id: 'g1', title: 'Kvällsmålet', status: 'upcoming' }],
		polls: [{ id: 'p1', title: 'Nästa låt', options: [] }],
		spells: [{ id: 's1', name: 'lumos', label: 'Lumos' }],
	}
	Object.assign(lists, STUDIO_LISTS)
	const { structure, presets } = buildPresets(
		'cbs',
		lists,
		STUDIO_STATE,
		new Map([['b1', 'data:image/png;base64,AAAA']]),
	)
	const ids = new Set(Object.keys(presets))
	const refs = structure.flatMap((s) =>
		s.definitions.flatMap((d) => (typeof d === 'string' ? [d] : d.type === 'template' ? [d.presetId] : d.presets)),
	)
	for (const r of refs) assert.ok(ids.has(r), `missing preset ${r}`)
	assert.ok(
		ids.has('ev_e1') &&
			ids.has('ev_e1_plus') &&
			ids.has('ev_e2_reveal') &&
			ids.has('goal_g1') &&
			ids.has('poll_p1') &&
			ids.has('spell_s1'),
	)
	for (const [id, p] of Object.entries(presets)) {
		assert.equal(p.type, 'layered', id)
		const elIds = p.elements.map((e) => e.id)
		assert.equal(new Set(elIds).size, elIds.length, `duplicate element ids in ${id}`)
		for (const f of p.feedbacks)
			for (const o of f.styleOverrides)
				assert.ok(elIds.includes(o.elementId), `${id}: override for missing element ${o.elementId}`)
		const json = JSON.stringify(p)
		for (const m of json.matchAll(/\$\(local:(\w+)\)/g))
			assert.ok(
				(p.localVariables ?? []).some((l) => l.variableName === m[1]),
				`${id}: unknown local variable ${m[1]}`,
			)
	}
})

test('positions: soundboard places and modes in order', async () => {
	const { soundAtField, modeAtField } = await import('../dist/studio.js')
	const icons = new Map([['b1', 'data:image/png;base64,AAAA']])
	assert.equal(soundAtField(STUDIO_STATE, icons, 1, 1, 'label'), 'Air horn')
	assert.equal(soundAtField(STUDIO_STATE, icons, 1, 1, 'icon'), 'data:image/png;base64,AAAA')
	assert.equal(soundAtField(STUDIO_STATE, icons, 1, 1, 'colour'), 0xe53935)
	assert.equal(soundAtField(STUDIO_STATE, icons, 1, 2, 'playing'), true)
	assert.equal(soundAtField(STUDIO_STATE, icons, 1, 2, 'emoji'), '😂')
	assert.equal(soundAtField(STUDIO_STATE, icons, 1, 3, 'filled'), false, 'an empty place')
	assert.equal(soundAtField(STUDIO_STATE, icons, 2, 1, 'label'), '', 'no page 2')
	const l = {
		...emptyLists(),
		...STUDIO_LISTS,
		modes: [
			...STUDIO_LISTS.modes,
			{ id: 'm2', name: 'Off', kind: 'main', color: 'red', icon: 'x', enabled: false },
			{ id: 'm3', name: 'Applåd', kind: 'moment', color: 'teal', icon: '👏', enabled: true },
		],
	}
	assert.equal(modeAtField(l, 1, 'name'), 'Julfest')
	assert.equal(modeAtField(l, 1, 'on'), true)
	assert.equal(modeAtField(l, 2, 'name'), 'Applåd', 'disabled modes are skipped')
	assert.equal(modeAtField(l, 2, 'kind'), 'MOMENT')
	assert.equal(modeAtField(l, 3, 'filled'), false)
})

test('show extras: cards are saved whole, presets for templates, auctions, chess, queue, cards and TVs', async () => {
	const { cardWith } = await import('../dist/showExtras.js')
	const raw = {
		id: 'c1',
		productionId: 'p',
		title: 'Foto',
		enabled: true,
		availability: { paused: false, maxPerPerson: 2 },
		priceKr: 100,
	}
	assert.deepEqual(cardWith(raw, { enabled: false }), {
		title: 'Foto',
		enabled: false,
		availability: { paused: false, maxPerPerson: 2 },
		priceKr: 100,
	})
	assert.deepEqual(cardWith(raw, { paused: true }).availability, { paused: true, maxPerPerson: 2 })
	const lists = {
		...emptyLists(),
		...STUDIO_LISTS,
		eventTemplates: [{ ref: 'preset:train-8', title: '8-tåget', kind: 'train', name: '8-tåget' }],
		cards: [{ id: 'c1', title: 'Foto', enabled: true, paused: false, raw }],
		tvs: [{ id: '14', name: 'banner center', mode: 'chatwall', online: true }],
		tvModes: [
			{ value: 'idle', label: 'Not assigned' },
			{ value: 'chatwall', label: 'Chat wall' },
			{ value: 'donations', label: 'Donation list (with ornaments)' },
		],
	}
	const state = {
		...STUDIO_STATE,
		auctions: { items: [{ id: 'a1', title: 'Signerad tröja', featured: true }], featured: [], lastBid: null },
	}
	const { presets, structure } = buildPresets('cbs', lists, state, new Map())
	for (const id of [
		'quick_preset_train-8',
		'auction_a1',
		'chess_now',
		'chess_undo',
		'host_queue_next',
		'card_c1',
		'tv_14_chatwall',
		'tv_14_donations',
		'sound_position',
		'mode_position',
	])
		assert.ok(presets[id], `missing ${id}`)
	assert.ok(!presets.tv_14_idle)
	assert.ok(presets['quick_preset_train-8'].steps[0][1000], 'starting an event needs a hold')
	const pos = structure.find((x) => x.id === 'soundboard_positions').definitions[0]
	assert.equal(pos.templateValues.length, 32)
	assert.deepEqual(pos.commonVariableValues, { page: 1 })
	assert.equal(pos.templateValues[8].name, 'Page 1, row 2, column 1')
})

test('mode keys: the mode is picked by dropdown (by id) or by place, and the key shows its real name', async () => {
	const { pickMode, modeField, modeById, modeChoices } = await import('../dist/studio.js')
	const l = { ...emptyLists(), ...STUDIO_LISTS, modes: [...STUDIO_LISTS.modes, { id: 'm3', name: 'Applåd', kind: 'moment', color: 'teal', icon: '👏', enabled: true }] }
	assert.equal(pickMode(l, 'm3', 1), 'm3', 'a chosen mode wins over the place')
	assert.equal(pickMode(l, '', 2), 'm3', 'by place')
	assert.equal(pickMode(l, 'gone', 1), '', 'a deleted mode')
	assert.equal(modeField(l, modeById(l, 'm1'), 'name'), 'Julfest')
	assert.equal(modeField(l, modeById(l, 'm1'), 'on'), true)
	assert.deepEqual(modeChoices(l).map((c) => c.id), ['m1', 'm3'])
	const { presets, structure } = buildPresets('cbs', l, null, new Map())
	const key = presets.mode_m3
	const pick = key.localVariables.find((v) => v.variableName === 'mode')
	assert.deepEqual([pick.feedbackId, pick.options.mode], ['mode_pick', 'm3'])
	assert.equal(key.steps[0].down[0].actionId, 'mode_key')
	assert.equal(key.name, 'Mode: Applåd')
	const pos = structure.find((x) => x.id === 'modes').definitions.find((d) => d.id === 'modes_positions')
	assert.equal(pos.templateValues[0].name, '1 · 🎄 Julfest')
	assert.equal(pos.templateValues[1].name, '2 · 👏 Applåd')
	assert.equal(presets.mode_position.localVariables.find((v) => v.variableName === 'mode').options.mode, '', 'by place')
})

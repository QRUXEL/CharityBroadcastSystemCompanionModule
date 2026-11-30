/**
 * Studio presets: soundboard (each sound with its own icon), music, modes, lighting, overlays,
 * frames & screens. Built from what exists in the production; rebuilt when that changes.
 */
import type { CompanionPresetGroup, CompanionPresetSection } from '@companion-module/base'
import type { StateV1 } from './cbs.js'
import type { Lists } from './client.js'
import { control, ex, levelBar, soundKey, tile, type El } from './graphics.js'
import { act, fb, hex, hold, layered, localFb, press, so, type Presets, type Steps } from './presetKit.js'
import { C, colour, tint } from './palette.js'
import { ROOM_SLOTS } from './studio.js'
import type { ModuleSchema } from './main.js'

type Group = CompanionPresetGroup<ModuleSchema>
type Section = CompanionPresetSection<ModuleSchema>
type Add = (id: string, p: NonNullable<Presets[string]>) => string

/**
 * Overlays whose text is typed per use: the key fills them from Companion custom variables
 * (create them under Variables → Custom), so nobody has to edit the key mid-show.
 */
export const OVERLAY_TEXT: Record<string, string> = {
	quest: '{"title": "$(custom:quest_title)", "body": "$(custom:quest_body)"}',
	'quest-small': '{"title": "$(custom:quest_title)"}',
	'big-message': '{"text": "$(custom:big_message)"}',
	'now-playing': '{"text": "$(custom:now_text)"}',
	'up-next': '{"text": "$(custom:up_next_text)"}',
	later: '{"text": "$(custom:later_text)"}',
}
/** Too structured for one key (a list of hosts and points): use the action with your own JSON. */
const OVERLAY_SKIP = new Set(['host-points', 'donation-popup', 'donation-popup-small', 'countdown-clock', 'time-left'])

const short = (s: string, room: string) => {
	// "S1 Programledning" in room "Studio 1" → "Programledning"
	const n = s.replace(/^S\d+\s+/i, '')
	return n.toLowerCase().startsWith(room.toLowerCase()) ? n.slice(room.length).trim() || n : n
}
const q = (s: string) => `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`

export function buildStudioPresets(
	label: string,
	l: Lists,
	s: StateV1 | null,
	icons: Map<string, string>,
	add: Add,
): Section[] {
	const v = (name: string) => `$(${label}:${name})`
	const sections: Section[] = []

	// ------------------------------------------------------------ soundboard
	const sb = s?.soundboard
	if (sb) {
		const groups: Group[] = sb.pages.map((pageName, page) => ({
			id: `sb_page_${page}`,
			type: 'simple',
			name: `Page ${page + 1}: ${pageName}`,
			presets: sb.buttons
				.filter((b) => b.page === page)
				.sort((a, b) => a.slot - b.slot)
				.map((b) => {
					const c = colour(b.color)
					return add(
						`sound_${b.id}`,
						layered(
							`Sound: ${b.label}`,
							soundKey({ label: b.label, colour: c, icon: icons.get(b.id) ?? null, emoji: b.emoji }),
							{
								keywords: ['sound', 'soundboard', b.label],
								steps: press(act('sound_play', { button: b.id })),
								feedbacks: [
									fb(
										'sound_playing',
										{ button: b.id },
										so('bg', 'color', tint(c, 0.25)),
										so('accent', 'color', C.white),
									),
								],
							},
						),
					)
				}),
		}))
		groups.push({
			id: 'sb_controls',
			type: 'simple',
			name: 'Soundboard controls',
			presets: [
				add(
					'sound_stop_all',
					layered('Stop every sound', control({ label: 'SOUNDBOARD', verb: 'STOP', accent: C.red }), {
						steps: press(act('sound_stop', { button: '' })),
					}),
				),
				add(
					'sound_master_down',
					layered(
						'Soundboard volume down',
						[
							...control({ label: 'SOUNDBOARD', verb: 'VOL −', accent: C.purple }),
							...levelBar(ex(`${v('soundboard_master')} ?? 0`), C.purple),
						],
						{
							steps: press(act('sound_volume', { op: 'down', value: 70 })),
						},
					),
				),
				add(
					'sound_master_up',
					layered(
						'Soundboard volume up',
						[
							...control({ label: 'SOUNDBOARD', verb: 'VOL +', accent: C.purple }),
							...levelBar(ex(`${v('soundboard_master')} ?? 0`), C.purple),
						],
						{
							steps: press(act('sound_volume', { op: 'up', value: 70 })),
						},
					),
				),
			],
		})
		sections.push({
			id: 'soundboard',
			name: 'Soundboard',
			description: 'Every sound with its own icon and colour; it lights up while it plays.',
			definitions: groups,
		})

		// one key per place: it shows and plays whatever sits there, so a deck mirrors the soundboard 1:1
		const posId = add('sound_position', soundPositionPreset())
		const places = sb.rows * sb.columns
		sections.push({
			id: 'soundboard_positions',
			name: 'Soundboard by position',
			description: `Place these keys like the soundboard (${sb.rows} rows × ${sb.columns}). Each key shows and plays whatever sits in that place, and follows when sounds are moved or swapped.`,
			definitions: sb.pages.map((pageName, page) => ({
				id: `sb_pos_page_${page}`,
				type: 'template' as const,
				name: `Page ${page + 1}: ${pageName}`,
				presetId: posId,
				templateVariableName: 'slot',
				templateValues: Array.from({ length: places }, (_, i) => ({
					name: `Page ${page + 1}, row ${Math.floor(i / sb.columns) + 1}, column ${(i % sb.columns) + 1}`,
					value: i + 1,
				})),
				commonVariableValues: { page: page + 1 },
			})),
		})
	}

	// ------------------------------------------------------------ music
	const layers = [
		['background', 'BACKGROUND'],
		['event', 'EVENT'],
		['sfx', 'SOUND FX'],
	] as const
	const music: Group[] = [
		{
			id: 'music_main',
			type: 'simple',
			name: 'Background and event music',
			presets: [
				add(
					'music_toggle',
					layered(
						'Background music: play / pause',
						tile({
							label: 'MUSIC',
							value: ex(`${v('music_playing')} ? 'PLAYING' : 'PAUSED'`),
							footer: v('music_track'),
							accent: C.purple,
						}),
						{
							steps: press(act('music_background', { op: 'toggle' })),
							feedbacks: [fb('music_playing', {}, so('bg', 'color', C.purpleDark))],
						},
					),
				),
				add(
					'music_next',
					layered(
						'Background music: next track',
						control({ label: v('music_playlist'), verb: 'NEXT', accent: C.purple }),
						{ steps: press(act('music_background', { op: 'next' })) },
					),
				),
				add(
					'music_previous',
					layered(
						'Background music: previous track',
						control({ label: v('music_playlist'), verb: 'PREV', accent: C.purple }),
						{ steps: press(act('music_background', { op: 'previous' })) },
					),
				),
				add(
					'music_event_finish',
					layered(
						'Event music: finish',
						tile({
							label: 'EVENT MUSIC',
							value: ex(`${v('event_track')} || '—'`),
							footer: ex(`${v('event_queue')} > 0 ? concat(${v('event_queue')}, ' waiting') : 'tap: finish'`),
							accent: C.purple,
						}),
						{
							steps: press(act('music_event', { op: 'finish' })),
							feedbacks: [fb('event_music_playing', {}, so('bg', 'color', C.purpleDark))],
						},
					),
				),
				add(
					'music_event_stop',
					layered('Event music: stop now', control({ label: 'EVENT MUSIC', verb: 'STOP', accent: C.red }), {
						steps: press(act('music_event', { op: 'stop' })),
					}),
				),
			],
		},
		{
			id: 'music_levels',
			type: 'simple',
			name: 'Volumes and mutes',
			presets: layers.flatMap(([layer, name]) => {
				const lvl = levelBar(ex(`${v(`volume_${layer}`)} ?? 0`), C.purple)
				return [
					add(
						`vol_${layer}_down`,
						layered(`${name} volume down`, [...control({ label: name, verb: 'VOL −', accent: C.purple }), ...lvl], {
							steps: press(act('music_volume', { layer, op: 'down', value: 60 })),
						}),
					),
					add(
						`vol_${layer}_up`,
						layered(`${name} volume up`, [...control({ label: name, verb: 'VOL +', accent: C.purple }), ...lvl], {
							steps: press(act('music_volume', { layer, op: 'up', value: 60 })),
						}),
					),
					add(
						`vol_${layer}_mute`,
						layered(`${name} mute`, control({ label: name, verb: 'MUTE', accent: C.purple }), {
							steps: press(act('music_volume', { layer, op: 'toggle-mute', value: 60 })),
							feedbacks: [
								fb(
									'music_muted',
									{ layer },
									so('bg', 'color', C.redDark),
									so('frame', 'color', C.red),
									so('value', 'color', C.red),
								),
							],
						}),
					),
				]
			}),
		},
	]
	const bgLists = l.playlists.filter((p) => p.kind === 'background')
	if (bgLists.length)
		music.push({
			id: 'music_playlists',
			type: 'simple',
			name: 'Background playlists',
			presets: bgLists.map((p) =>
				add(
					`playlist_${p.id}`,
					layered(`Playlist: ${p.name}`, control({ label: 'PLAYLIST', verb: p.name, accent: C.purple }), {
						steps: press(act('music_playlist', { playlist: p.name })),
						feedbacks: [
							fb(
								'internal:checkExpression',
								{ expression: `${v('music_playlist')} == ${q(p.name)}` },
								so('bg', 'color', C.purpleDark),
								so('label', 'color', C.white),
							),
						],
					}),
				),
			),
		})
	const eventItems = [
		...l.playlists.filter((p) => p.kind === 'event').map((p) => ({ id: `g_${p.id}`, name: p.name, group: true })),
		...l.tracks.filter((t) => t.kind === 'event').map((t) => ({ id: `t_${t.id}`, name: t.name, group: false })),
	].slice(0, 48)
	if (eventItems.length)
		music.push({
			id: 'music_event',
			type: 'simple',
			name: 'Event music (cuts in)',
			presets: eventItems.map((e) =>
				add(
					`event_music_${e.id}`,
					layered(
						`Event music: ${e.name}`,
						control({ label: e.group ? 'EVENT GROUP' : 'EVENT MUSIC', verb: e.name, accent: C.purple }),
						{
							steps: press(act('music_event_play', { track: e.name, now: true })),
							feedbacks: e.group
								? []
								: [
										fb(
											'internal:checkExpression',
											{ expression: `${v('event_track')} == ${q(e.name)}` },
											so('bg', 'color', C.purpleDark),
											so('label', 'color', C.white),
										),
									],
						},
					),
				),
			),
		})
	sections.push({
		id: 'music',
		name: 'Music',
		description: 'Background playlists, event music and the three volume layers.',
		definitions: music,
	})

	// ------------------------------------------------------------ modes
	// every mode key: the mode is picked in the key's "mode" variable (a dropdown); name, icon, colour and state follow it
	const enabledModes = l.modes.filter((m) => m.enabled !== false)
	const modePresets = l.modes
		.filter((m) => m.enabled !== false)
		.map((m) => add(`mode_${m.id}`, modeKeyPreset(`Mode: ${m.name}`, m.id)))
	sections.push({
		id: 'modes',
		name: 'Modes',
		description:
			'One key sets lights, music, overlays, frames and TVs together. Make modes in the admin; they appear here.',
		definitions: [
			{
				id: 'modes_status',
				type: 'simple',
				name: 'On now',
				presets: [
					add(
						'mode_now',
						layered(
							'Mode on now',
							tile({
								label: 'MODE',
								value: ex(`${v('mode_main')} || '—'`),
								footer: ex(`${v('mode_moments')} > 0 ? concat(${v('mode_moments')}, ' moment(s)') : ''`),
								accent: C.gold,
							}),
						),
					),
					add(
						'modes_end_all',
						layered(
							'End every mode (hold 1 s)',
							control({ label: 'MODES', verb: 'END ALL', footer: 'hold 1 s', accent: C.red }),
							{ steps: hold(1000, act('modes_end_all', {})) },
						),
					),
				],
			},
			...(modePresets.length
				? [{ id: 'modes_all', type: 'simple' as const, name: 'Modes and moments', presets: modePresets }]
				: []),
			{
				id: 'modes_positions',
				type: 'template',
				name: 'Modes by position',
				description: 'Mode 1, 2, 3 … in the admin’s order: the keys follow when modes are added or reordered.',
				presetId: add('mode_position', modeKeyPreset('Mode at a place', '')),
				templateVariableName: 'index',
				templateValues: Array.from({ length: Math.max(8, enabledModes.length) }, (_, i) => {
					const m = enabledModes[i]
					return { name: m ? `${i + 1} · ${m.icon} ${m.name}` : `${i + 1} · (no mode yet)`, value: i + 1 }
				}),
			},
		],
	})

	// ------------------------------------------------------------ lighting
	if (l.lighting) {
		const lt = l.lighting
		const groups: Group[] = lt.rooms.map((room) => ({
			id: `light_${room}`,
			type: 'simple',
			name: `${room}: scenes`,
			presets: lt.scenes
				.filter((x) => x.room === room)
				.map((x) =>
					add(
						`scene_${x.id}`,
						layered(
							`Scene: ${x.name}`,
							control({ label: room.toUpperCase(), verb: short(x.name, room), accent: C.gold }),
							{
								keywords: ['light', 'scene', x.name],
								steps: press(act('light_scene', { scene: x.id })),
								feedbacks: [
									fb(
										'light_scene_on',
										{ scene: x.id },
										so('bg', 'color', C.goldDark),
										so('frame', 'color', C.white),
										so('label', 'color', C.white),
									),
								],
							},
						),
					),
				),
		}))
		groups.push({
			id: 'light_effects',
			type: 'simple',
			name: 'Effects (toggle)',
			presets: lt.effects.map((e) => {
				const smoke = /smoke|rök/i.test(e.name) || e.id.includes('smoke')
				return add(
					`effect_${e.id}`,
					layered(
						`Effect: ${e.name}${smoke ? ' (hold 1 s)' : ''}`,
						control({
							label: 'EFFECT',
							verb: e.name,
							footer: smoke ? 'hold 1 s' : undefined,
							accent: smoke ? C.red : C.gold,
						}),
						{
							steps: smoke
								? hold(1000, act('light_effect', { effect: e.id, op: 'toggle' }))
								: press(act('light_effect', { effect: e.id, op: 'toggle' })),
							feedbacks: [
								fb(
									'light_effect_running',
									{ effect: e.id },
									so('bg', 'color', C.goldDark),
									so('frame', 'color', C.white),
									so('label', 'color', C.white),
								),
							],
						},
					),
				)
			}),
		})
		const masters: string[] = []
		lt.rooms.slice(0, ROOM_SLOTS).forEach((room, i) => {
			const lvl = levelBar(ex(`${v(`light_room_${i + 1}_master`)} ?? 0`), C.gold)
			masters.push(
				add(
					`light_room_${i + 1}_now`,
					layered(
						`${room}: scene playing`,
						tile({
							label: room.toUpperCase(),
							value: ex(`${v(`light_room_${i + 1}_scene`)} || '—'`),
							footer: ex(`concat(${v(`light_room_${i + 1}_master`)}, '%')`),
							accent: C.gold,
						}),
					),
				),
				add(
					`light_room_${i + 1}_down`,
					layered(
						`${room} master down`,
						[...control({ label: room.toUpperCase(), verb: 'MASTER −', accent: C.gold }), ...lvl],
						{ steps: press(act('light_master', { room, op: 'down', value: 100 })) },
					),
				),
				add(
					`light_room_${i + 1}_up`,
					layered(
						`${room} master up`,
						[...control({ label: room.toUpperCase(), verb: 'MASTER +', accent: C.gold }), ...lvl],
						{ steps: press(act('light_master', { room, op: 'up', value: 100 })) },
					),
				),
			)
		})
		const grand = levelBar(ex(`${v('lights_grand')} ?? 0`), C.gold)
		masters.push(
			add(
				'light_grand_down',
				layered('Grand master down', [...control({ label: 'GRAND', verb: 'MASTER −', accent: C.gold }), ...grand], {
					steps: press(act('light_master', { room: '', op: 'down', value: 100 })),
				}),
			),
			add(
				'light_grand_up',
				layered('Grand master up', [...control({ label: 'GRAND', verb: 'MASTER +', accent: C.gold }), ...grand], {
					steps: press(act('light_master', { room: '', op: 'up', value: 100 })),
				}),
			),
			add(
				'light_blackout',
				layered(
					'Blackout (hold 1 s)',
					control({ label: 'LIGHTS', verb: 'BLACKOUT', footer: 'hold 1 s', accent: C.red }),
					{
						steps: hold(1000, act('light_blackout', { op: 'toggle' })),
						feedbacks: [
							fb(
								'light_blackout',
								{},
								so('bg', 'color', ex(`blink(800) ? ${hex(C.redDark)} : ${hex(C.black)}`)),
								so('value', 'color', C.red),
							),
						],
					},
				),
			),
			add(
				'light_smoke',
				layered(
					'Smoke burst (hold 1 s)',
					control({ label: 'SMOKE', verb: 'BURST', footer: 'hold 1 s', accent: C.red }),
					{ steps: hold(1000, act('light_smoke', { seconds: 3 })) },
				),
			),
			add(
				'light_stop_fx',
				layered(
					'Stop every effect',
					control({ label: 'EFFECTS', verb: 'STOP ALL', footer: v('lights_effects'), accent: C.dim }),
					{ steps: press(act('light_stop_effects', {})) },
				),
			),
		)
		groups.push({ id: 'light_masters', type: 'simple', name: 'Masters, blackout and smoke', presets: masters })
		sections.push({
			id: 'lighting',
			name: 'Lighting',
			description: 'Scenes per room (lit while playing), effects as toggles, masters with level bars.',
			definitions: groups,
		})
	}

	// ------------------------------------------------------------ overlays
	const overlayKeys = l.overlayCatalog
		.filter((o) => !OVERLAY_SKIP.has(o.id))
		.map((o) => {
			const text = OVERLAY_TEXT[o.id]
			return add(
				`overlay_${o.id}`,
				layered(
					`Overlay: ${o.name}`,
					control({ label: 'OVERLAY', verb: o.name, footer: text ? 'text: custom vars' : undefined, accent: C.orange }),
					{
						keywords: ['overlay', 'graphics', o.name],
						steps: press(act('overlay_toggle', { overlay: o.id, props: text ?? '', seconds: 0 })),
						feedbacks: [
							fb(
								'overlay_in_preview',
								{ overlay: o.id },
								so('label', 'text', 'PREVIEW'),
								so('label', 'color', C.green),
								so('frame', 'color', C.green),
							),
							fb(
								'overlay_on_air',
								{ overlay: o.id },
								so('label', 'text', '● ON AIR'),
								so('label', 'color', C.red),
								so('frame', 'color', C.red),
								so('bg', 'color', C.redDark),
							),
						],
					},
				),
			)
		})
	const overlayControls = [
		add(
			'overlay_take',
			layered(
				'Take everything on the preview output to air',
				control({ label: 'PREVIEW', verb: 'TAKE', footer: v('overlays_in_preview'), accent: C.green }),
				{
					steps: press(act('overlay_take', { overlay: '' })),
					feedbacks: [
						fb(
							'internal:checkExpression',
							{ expression: `${v('overlays_in_preview')} != ''` },
							so('bg', 'color', C.greenDark),
						),
					],
				},
			),
		),
		add(
			'overlays_clear',
			layered(
				'Take every overlay down (hold 1 s)',
				control({ label: 'OVERLAYS', verb: 'CLEAR', footer: 'hold 1 s', accent: C.red }),
				{ steps: hold(1000, act('overlays_clear', {})) },
			),
		),
		add(
			'overlays_now',
			layered(
				'Overlays on air',
				tile({ label: 'ON AIR', value: v('overlays_on_air'), footer: v('overlays_on_air_names'), accent: C.orange }),
			),
		),
		...l.rotations.map((r) =>
			add(
				`rotation_${r.id}`,
				layered(
					`Rotation: ${r.name}`,
					control({ label: 'ROTATION', verb: r.name, footer: `every ${r.everyMinutes} min`, accent: C.orange }),
					{
						steps: press(act('rotation', { rotation: r.id, op: 'run' })),
						feedbacks: [
							fb(
								'rotation_showing',
								{ rotation: r.id },
								so('bg', 'color', C.orangeDark),
								so('label', 'color', C.white),
							),
						],
					},
				),
			),
		),
	]
	sections.push({
		id: 'overlays',
		name: 'Overlays',
		description:
			'Tap to put an overlay on air, tap again to take it down. Text overlays read Companion custom variables.',
		definitions: [
			{ id: 'overlay_items', type: 'simple', name: 'Overlays', presets: overlayKeys },
			{ id: 'overlay_controls', type: 'simple', name: 'Preview, rotations and panic', presets: overlayControls },
		],
	})

	// ------------------------------------------------------------ frames, screens and devices
	const devices: Group[] = []
	devices.push({
		id: 'frames_guests',
		type: 'simple',
		name: 'Guest media on the frames',
		presets: [
			add(
				'frames_normal',
				layered(
					'Frames back to normal',
					control({ label: 'FRAMES', verb: 'NORMAL', footer: 'portraits', accent: C.cyan }),
					{ steps: press(act('frames', { op: 'normal' })) },
				),
			),
			add(
				'frames_release',
				layered(
					'Release guest media',
					control({ label: 'FRAMES', verb: 'RELEASE', footer: 'guest media off', accent: C.cyan }),
					{ steps: press(act('frames', { op: 'release' })) },
				),
			),
			...l.guests.map((g) =>
				add(
					`guest_${g.id}`,
					layered(
						`Guest: ${g.name}`,
						control({ label: 'GUEST', verb: g.name.replace(/^\p{Extended_Pictographic}\s*/u, ''), accent: C.cyan }),
						{ steps: press(act('guest_show', { pack: g.id })) },
					),
				),
			),
		],
	})
	devices.push({
		id: 'tvs',
		type: 'simple',
		name: 'Studio TVs',
		presets: [
			add(
				'tvs_down',
				layered('All TVs dimmer', control({ label: 'ALL TVs', verb: 'BRIGHT −', accent: C.cyan }), {
					steps: press(act('tv_brightness', { tv: 'master', op: 'down', value: 80 })),
				}),
			),
			add(
				'tvs_up',
				layered('All TVs brighter', control({ label: 'ALL TVs', verb: 'BRIGHT +', accent: C.cyan }), {
					steps: press(act('tv_brightness', { tv: 'master', op: 'up', value: 80 })),
				}),
			),
			add(
				'tvs_identify',
				layered('Identify every TV', control({ label: 'ALL TVs', verb: 'IDENTIFY', accent: C.cyan }), {
					steps: press(act('tv_command', { tv: '', cmd: 'identify' })),
				}),
			),
			add(
				'tvs_reload',
				layered(
					'Reload every TV (hold 1 s)',
					control({ label: 'ALL TVs', verb: 'RELOAD', footer: 'hold 1 s', accent: C.red }),
					{ steps: hold(1000, act('tv_command', { tv: '', cmd: 'reload' })) },
				),
			),
		],
	})
	const talk: Steps[] = [
		{ down: [act('assistant', { state: 'down' })], up: [act('assistant', { state: 'up' })] } as unknown as Steps,
	]
	devices.push({
		id: 'assistant',
		type: 'simple',
		name: 'Assistant',
		presets: [
			add(
				'assistant_talk',
				layered(
					'Assistant: hold to talk',
					control({ label: 'ASSISTANT', verb: 'TALK', footer: 'hold while speaking', accent: C.cyan }),
					{
						steps: talk,
						feedbacks: [fb('internal:buttonPushed', {}, so('bg', 'color', C.cyanDark), so('frame', 'color', C.white))],
					},
				),
			),
			add(
				'assistant_stop',
				layered('Assistant: stop speaking', control({ label: 'ASSISTANT', verb: 'QUIET', accent: C.dim }), {
					steps: press(act('assistant', { state: 'stop' })),
				}),
			),
		],
	})
	if (l.dispensers.length)
		devices.push({
			id: 'dispensers',
			type: 'simple',
			name: 'Money dispenser',
			presets: l.dispensers.flatMap((d) => [
				add(
					`dispense_${d.id}`,
					layered(`${d.name}: drop a note`, control({ label: d.name, verb: '1 NOTE', accent: C.green }), {
						steps: press(act('dispense', { dispenser: d.id, notes: 1 })),
						feedbacks: [fb('dispenser_busy', { dispenser: d.id }, so('bg', 'color', C.greenDark))],
					}),
				),
				add(
					`dispenser_clear_${d.id}`,
					layered(`${d.name}: clear the queue`, control({ label: d.name, verb: 'CLEAR', accent: C.dim }), {
						steps: press(act('dispenser_clear', { dispenser: d.id })),
					}),
				),
			]),
		})
	sections.push({ id: 'devices', name: 'Frames, screens & devices', definitions: devices })

	return sections
}

// ------------------------------------------------------------------ position keys

const local = (name: string) => `$(local:${name})`

/** A soundboard place: page and slot are local variables (set by the template group); the rest follows from them. */
function soundPositionPreset(): NonNullable<Presets[string]> {
	const at = (field: string) => localFb(field, 'sound_at', { page: ex(local('page')), slot: ex(local('slot')), field })
	const hasPicture = `${local('icon')} != '' || ${local('emoji')} != ''`
	const elements: El[] = [
		{ id: 'bg', name: 'bg', type: 'box', x: 0, y: 0, width: 100, height: 100, color: ex(local('tint')) },
		{ id: 'accent', name: 'accent', type: 'box', x: 0, y: 0, width: 100, height: 5, color: ex(local('colour')) },
		{
			id: 'icon',
			name: 'icon',
			type: 'image',
			enabled: ex(`${local('icon')} != ''`),
			x: 22,
			y: 11,
			width: 56,
			height: 50,
			base64Image: local('icon'),
			fillMode: 'fit',
			halign: 'center',
			valign: 'center',
		},
		{
			id: 'emoji',
			name: 'emoji',
			type: 'text',
			enabled: ex(`${local('icon')} == '' && ${local('emoji')} != ''`),
			text: local('emoji'),
			x: 4,
			y: 14,
			width: 92,
			height: 44,
			fontsize: 100,
			halign: 'center',
			valign: 'center',
			color: C.white,
		},
		{
			id: 'label',
			name: 'label',
			type: 'text',
			text: ex(`${local('filled')} ? ${local('label')} : concat('${'P'}', ${local('page')}, ' · ', ${local('slot')})`),
			x: 4,
			y: ex(`${hasPicture} ? 64 : 30`),
			width: 92,
			height: ex(`${hasPicture} ? 28 : 40`),
			fontsize: 100,
			fontsizeAllowShrink: true,
			weight: 'bold',
			halign: 'center',
			valign: 'center',
			color: ex(`${local('filled')} ? ${hex(C.white)} : ${hex(C.dim)}`),
		},
	]
	return layered('Soundboard place', elements, {
		keywords: ['sound', 'soundboard', 'position', 'place'],
		localVariables: [
			{ variableName: 'page', variableType: 'simple', startupValue: 1 },
			{ variableName: 'slot', variableType: 'simple', startupValue: 1 },
			at('label'),
			at('emoji'),
			at('icon'),
			at('colour'),
			at('tint'),
			at('glow'),
			at('playing'),
			at('filled'),
		],
		steps: press(act('sound_slot', { page: ex(local('page')), slot: ex(local('slot')) })),
		feedbacks: [
			fb(
				'internal:checkExpression',
				{ expression: local('playing') },
				so('bg', 'color', ex(local('glow'))),
				so('accent', 'color', C.white),
			),
		],
	})
}

/**
 * A mode key. Its "mode" variable picks the mode: a dropdown of the real modes (or "By place"
 * + the place). Everything else (name, icon, colour, lit while on, what a press toggles) follows it.
 */
function modeKeyPreset(name: string, modeId: string): NonNullable<Presets[string]> {
	const info = (field: string) => localFb(field, 'mode_info', { mode: local('mode'), field })
	const filled = local('filled')
	return layered(
		name,
		control({
			label: ex(`${filled} ? concat(${local('icon')}, ' ', ${local('kind')}) : concat('MODE ', ${local('index')})`),
			verb: ex(`${filled} ? ${local('name')} : '—'`),
			accent: ex(local('colour')),
		}),
		{
			keywords: ['mode', 'moment', 'position', 'place'],
			localVariables: [
				{
					variableName: 'index',
					variableType: 'simple',
					startupValue: 1,
					headline: 'Place (used when the mode is “By place”)',
				},
				localFbHeadline('mode', 'mode_pick', { mode: modeId, index: ex(local('index')) }, 'Pick the mode here'),
				info('name'),
				info('icon'),
				info('kind'),
				info('colour'),
				info('tint'),
				info('on'),
				info('filled'),
			],
			steps: press(act('mode_key', { mode: ex(local('mode')), op: 'toggle' })),
			feedbacks: [
				fb(
					'internal:checkExpression',
					{ expression: local('on') },
					so('bg', 'color', ex(local('tint'))),
					so('label', 'color', C.white),
					so('value', 'color', C.white),
				),
			],
		},
	)
}

const localFbHeadline = (
	variableName: string,
	feedbackId: string,
	options: Record<string, unknown>,
	headline: string,
) => ({
	...localFb(variableName, feedbackId, options),
	headline,
})

/**
 * Button graphics (Companion 5 layered buttons). The same builders draw the presets and the
 * composite elements, so a preset and a hand-made button with "CBS: Stat tile" look alike.
 *
 * Coordinates are percent of the button; text sizes are percent of the element's height.
 * Any value is either plain or an expression: ex('$(cbs:total) > 0').
 */
import type {
	ButtonGraphicsCanvasElement,
	ButtonGraphicsGaugeStop,
	CompanionGraphicsCompositeElementDefinitions,
	CompanionGraphicsElementValue,
	SomeButtonGraphicsElement,
} from '@companion-module/base'
import { C, tint } from './palette.js'

export type V<T> = CompanionGraphicsElementValue<T>
export type El = SomeButtonGraphicsElement
export const ex = (value: string): { isExpression: true; value: string } => ({ isExpression: true, value })

/** No top bar: the drawing uses the whole key. */
export const CANVAS: ButtonGraphicsCanvasElement = {
	decoration: 'none' as ButtonGraphicsCanvasElement['decoration'],
}

const text = (
	id: string,
	t: V<string>,
	y: number,
	h: number,
	more: Partial<Extract<El, { type: 'text' }>> = {},
): El => ({
	id,
	name: id,
	type: 'text',
	text: t,
	x: 4,
	y,
	width: 92,
	height: h,
	fontsize: 100,
	fontsizeAllowShrink: true,
	halign: 'center',
	valign: 'center',
	color: C.text,
	...more,
})

const box = (
	id: string,
	color: V<number>,
	x = 0,
	y = 0,
	width = 100,
	height = 100,
	more: Partial<Extract<El, { type: 'box' }>> = {},
): El => ({
	id,
	name: id,
	type: 'box',
	x,
	y,
	width,
	height,
	color,
	...more,
})

// ------------------------------------------------------------------ tiles

export interface TileProps {
	label: V<string>
	value: V<string>
	footer?: V<string>
	/** strip on top and the label colour */
	accent: V<number>
	bg?: V<number>
	valueColor?: V<number>
	/** monospace digits for clocks */
	mono?: boolean
	/** 0–100: a thin progress bar at the bottom */
	bar?: V<number>
	barColor?: V<number>
}

/** The workhorse: a label, a big value and a footer line. */
export function tile(p: TileProps): El[] {
	const els: El[] = [
		box('bg', p.bg ?? C.bg),
		box('accent', p.accent, 0, 0, 100, 5),
		text('label', p.label, 9, 17, { color: p.accent, weight: 'bold' }),
		text('value', p.value, 28, 38, {
			color: p.valueColor ?? C.white,
			weight: 'bold',
			font: p.mono ? 'companion-mono' : 'companion-sans',
		}),
	]
	if (p.footer !== undefined) els.push(text('footer', p.footer, 70, 17, { color: C.muted }))
	if (p.bar !== undefined) els.push(...bar('bar', p.bar, p.barColor ?? p.accent, 90, 6))
	return els
}

/** A horizontal progress bar (0–100) with a dim track. */
export function bar(id: string, value: V<number>, color: V<number>, y: number, height: number): El[] {
	return [
		{
			id,
			name: id,
			type: 'gauge',
			x: 8,
			y,
			width: 84,
			height,
			orientation: 'horizontal',
			min: 0,
			max: 100,
			value,
			roundedEnds: true,
			trackStyle: 'dimmed',
			trackAmount: 22,
			stops: [{ value: 0, color, gradient: false }],
		},
	]
}

export interface RingProps {
	/** 0–100 */
	percent: V<number>
	center: V<string>
	label: V<string>
	footer?: V<string>
	bg?: V<number>
}

const GOAL_STOPS: ButtonGraphicsGaugeStop[] = [
	{ value: 0, color: C.orange, gradient: true },
	{ value: 60, color: C.gold, gradient: true },
	{ value: 100, color: C.green, gradient: false },
]

/** A goal: a ring that fills from orange through gold to green, the percent in the middle. */
export function ring(p: RingProps): El[] {
	const els: El[] = [
		box('bg', p.bg ?? C.bg),
		{
			id: 'gauge',
			name: 'gauge',
			type: 'gauge',
			x: 7,
			y: 7,
			width: 86,
			height: 86,
			orientation: 'ring',
			min: 0,
			max: 100,
			value: p.percent,
			ringWidth: 11,
			roundedEnds: true,
			trackStyle: 'dimmed',
			trackAmount: 22,
			multiColour: true,
			stops: GOAL_STOPS,
		},
		text('value', p.center, 30, 26, { color: C.white, weight: 'bold', x: 20, width: 60 }),
		text('label', p.label, 56, 13, { color: C.muted, x: 22, width: 56 }),
	]
	if (p.footer !== undefined) els.push(text('footer', p.footer, 69, 10, { color: C.gold, x: 26, width: 48 }))
	return els
}

export interface ButtonProps {
	/** small line on top (what it acts on) */
	label: V<string>
	/** the verb, big */
	verb: V<string>
	accent: V<number>
	bg?: V<number>
	footer?: V<string>
}

/** A control: what it acts on, and what pressing does. */
export function control(p: ButtonProps): El[] {
	const els: El[] = [
		box('frame', p.accent, 0, 0, 100, 100, { cornerRadius: 14 }),
		box('bg', p.bg ?? C.panel, 3.5, 3.5, 93, 93, { cornerRadius: 12 }),
		text('label', p.label, 10, 17, { color: C.muted }),
		text('value', p.verb, 30, 34, { color: p.accent, weight: 'bold' }),
	]
	if (p.footer !== undefined) els.push(text('footer', p.footer, 70, 16, { color: C.muted }))
	return els
}

/** A round status light in the top-right corner. */
export function dot(id: string, color: V<number>): El {
	return { id, name: id, type: 'circle', x: 80, y: 9, width: 12, height: 12, color }
}

// ------------------------------------------------------------------ composite elements (for hand-made buttons)

export type CompositeSchemas = {
	stat_tile: { options: { label: string; value: string; footer: string; accent: number; mono: boolean } }
	goal_ring: { options: { percent: number; center: string; label: string } }
	progress_bar: { options: { value: number; color: number } }
}

const o = (id: string) => `$(options:${id})`

export function compositeElements(): CompanionGraphicsCompositeElementDefinitions<CompositeSchemas> {
	return {
		stat_tile: {
			type: 'composite',
			name: 'CBS: Stat tile',
			description: 'Label, big value and a footer line, in the CharityBroadcastSystem style.',
			options: [
				{ type: 'textinput', id: 'label', label: 'Label', default: 'RAISED' },
				{ type: 'textinput', id: 'value', label: 'Value', default: '123 456' },
				{ type: 'textinput', id: 'footer', label: 'Footer', default: 'kr' },
				{ type: 'colorpicker', id: 'accent', label: 'Accent', default: C.gold },
				{ type: 'checkbox', id: 'mono', label: 'Monospace value (clocks)', default: false },
			],
			elements: [
				box('bg', C.bg),
				box('accent', ex(o('accent')), 0, 0, 100, 5),
				text('label', o('label'), 9, 17, { color: ex(o('accent')), weight: 'bold' }),
				text('value', o('value'), 28, 38, {
					color: C.white,
					weight: 'bold',
					font: ex(`$(options:mono) ? 'companion-mono' : 'companion-sans'`),
				}),
				text('footer', o('footer'), 70, 17, { color: C.muted }),
			],
		},
		goal_ring: {
			type: 'composite',
			name: 'CBS: Goal ring',
			description: 'A ring that fills orange → gold → green with a value in the middle.',
			options: [
				{ type: 'number', id: 'percent', label: 'Percent (0–100)', default: 64, min: 0, max: 100 },
				{ type: 'textinput', id: 'center', label: 'Middle text', default: '64%' },
				{ type: 'textinput', id: 'label', label: 'Label', default: 'Goal' },
			],
			elements: ring({ percent: ex(o('percent')), center: o('center'), label: o('label') }),
		},
		progress_bar: {
			type: 'composite',
			name: 'CBS: Progress bar',
			description: 'A rounded horizontal bar, 0–100.',
			options: [
				{ type: 'number', id: 'value', label: 'Value (0–100)', default: 50, min: 0, max: 100 },
				{ type: 'colorpicker', id: 'color', label: 'Colour', default: C.gold },
			],
			elements: [
				{
					id: 'bar',
					name: 'bar',
					type: 'gauge',
					orientation: 'horizontal',
					min: 0,
					max: 100,
					value: ex(o('value')),
					roundedEnds: true,
					trackStyle: 'dimmed',
					trackAmount: 22,
					stops: [{ value: 0, color: ex(o('color')), gradient: false }],
				},
			],
		},
	}
}

export interface SoundKeyProps {
	label: V<string>
	colour: number
	/** data:image/png;base64,… from CBS (the soundboard's own icon), or null */
	icon: string | null
	/** shown big when there is no icon */
	emoji?: string | null
}

/** A soundboard key: its icon (or emoji) over the label, on a dark tint of its colour. */
export function soundKey(p: SoundKeyProps): El[] {
	const els: El[] = [box('bg', tint(p.colour)), box('accent', p.colour, 0, 0, 100, 5)]
	if (p.icon)
		els.push({
			id: 'icon',
			name: 'icon',
			type: 'image',
			x: 22,
			y: 11,
			width: 56,
			height: 50,
			base64Image: p.icon,
			fillMode: 'fit',
			halign: 'center',
			valign: 'center',
		})
	else if (p.emoji) els.push(text('icon', p.emoji, 14, 44, { color: C.white }))
	els.push(
		text('label', p.label, p.icon || p.emoji ? 64 : 30, p.icon || p.emoji ? 28 : 40, {
			color: C.white,
			weight: 'bold',
		}),
	)
	return els
}

/** A level bar along the bottom of any key (0–100). */
export function levelBar(value: V<number>, colour: V<number>): El[] {
	return bar('level', value, colour, 88, 7)
}

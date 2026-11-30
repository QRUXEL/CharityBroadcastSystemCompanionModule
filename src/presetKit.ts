/** Small helpers for writing layered presets (shared by the show and studio presets). */
import type {
	CompanionButtonStepActions,
	CompanionPresetDefinitions,
	CompanionPresetLocalVariable,
} from '@companion-module/base'
import { CANVAS, type El } from './graphics.js'
import type { ModuleSchema } from './main.js'

export type Presets = CompanionPresetDefinitions<ModuleSchema>
export type Steps = CompanionButtonStepActions<ModuleSchema>
export type Feedback = {
	feedbackId: string
	options: Record<string, unknown>
	styleOverrides: { elementId: string; elementProperty: string; override: unknown }[]
	isInverted?: boolean
}
export type LocalVar = CompanionPresetLocalVariable<ModuleSchema['feedbacks']>

export const hex = (n: number): string => `0x${n.toString(16).padStart(6, '0')}`
export type StyleOverride = { elementId: string; elementProperty: string; override: unknown }
export const so = (elementId: string, elementProperty: string, override: unknown): StyleOverride => ({
	elementId,
	elementProperty,
	override,
})
export const fb = (
	feedbackId: string,
	options: Record<string, unknown>,
	...styleOverrides: Feedback['styleOverrides']
): Feedback => ({
	feedbackId,
	options,
	styleOverrides,
})
export type PresetAction = { actionId: string; options: Record<string, unknown> }
export const act = (actionId: string, options: Record<string, unknown>): PresetAction => ({ actionId, options })
export const press = (...down: ReturnType<typeof act>[]): Steps[] => [{ down, up: [] } as unknown as Steps]
/** Actions that only run when the key is held (protects against an accidental tap). */
export const hold = (ms: number, ...actions: ReturnType<typeof act>[]): Steps[] => [
	{ down: [], up: [], [ms]: { options: { runWhileHeld: true }, actions } } as unknown as Steps,
]
export const NONE: Steps[] = [{ down: [], up: [] }]
export const localFb = (variableName: string, feedbackId: string, options: Record<string, unknown>): LocalVar =>
	({ variableName, variableType: 'feedback', feedbackId, options }) as unknown as LocalVar

export function layered(
	name: string,
	elements: El[],
	opts: { steps?: Steps[]; feedbacks?: Feedback[]; localVariables?: LocalVar[]; keywords?: string[] } = {},
): NonNullable<Presets[string]> {
	return {
		type: 'layered',
		name,
		keywords: opts.keywords,
		canvas: CANVAS,
		elements,
		feedbacks: (opts.feedbacks ?? []) as never,
		steps: opts.steps ?? NONE,
		localVariables: opts.localVariables,
	} as NonNullable<Presets[string]>
}

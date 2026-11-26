/** Button colours: a dark broadcast palette with Streamhjälpen's gold as the accent. */
export const C = {
	bg: 0x0b1020,
	panel: 0x141b2f,
	panel2: 0x1e2742,
	track: 0x2a3352,
	white: 0xffffff,
	text: 0xe8ecf6,
	muted: 0x8b95b0,
	dim: 0x566082,
	black: 0x000000,
	gold: 0xf6c445,
	goldDark: 0x3d3110,
	green: 0x22c55e,
	greenDark: 0x0d3a22,
	red: 0xef4444,
	redDark: 0x4a1212,
	orange: 0xf59e0b,
	orangeDark: 0x4a3008,
	cyan: 0x38bdf8,
	cyanDark: 0x0b3550,
	purple: 0xa78bfa,
	purpleDark: 0x2b1d5c,
	pink: 0xf472b6,
	pinkDark: 0x4a1636,
} as const

/** Colour per show-event kind. */
export const KIND_COLOR: Record<string, { fg: number; bg: number }> = {
	countdown: { fg: C.cyan, bg: C.cyanDark },
	train: { fg: C.gold, bg: C.goldDark },
	counter: { fg: C.green, bg: C.greenDark },
	lowest_unique: { fg: C.pink, bg: C.pinkDark },
	raffle: { fg: C.purple, bg: C.purpleDark },
}

export const MOOD_STYLE: Record<string, { label: string; fg: number; bg: number }> = {
	cheer: { label: 'CHEER', fg: C.gold, bg: C.goldDark },
	dance: { label: 'DANCE', fg: C.pink, bg: C.pinkDark },
	afraid: { label: 'AFRAID', fg: C.cyan, bg: C.cyanDark },
	bored: { label: 'BORED', fg: C.muted, bg: C.panel2 },
}

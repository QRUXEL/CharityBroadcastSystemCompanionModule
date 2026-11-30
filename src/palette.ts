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

/** The admin's colour names (Mantine) for modes, as button colours. */
export const MANTINE: Record<string, number> = {
	dark: 0x5c5f66,
	gray: 0x868e96,
	red: 0xfa5252,
	pink: 0xe64980,
	grape: 0xbe4bdb,
	violet: 0x7950f2,
	indigo: 0x4c6ef5,
	blue: 0x228be6,
	cyan: 0x15aabf,
	teal: 0x12b886,
	green: 0x40c057,
	lime: 0x82c91e,
	yellow: 0xfab005,
	orange: 0xfd7e14,
}

/** "#e53935", "e53935" or a Mantine name → 0xe53935 (gold when unknown). */
export function colour(c: string | null | undefined): number {
	const t = (c ?? '').trim().toLowerCase()
	if (t in MANTINE) return MANTINE[t]
	const m = /^#?([0-9a-f]{6})$/.exec(t) ?? /^#?([0-9a-f]{3})$/.exec(t)
	if (!m) return C.gold
	const h = m[1].length === 3 ? [...m[1]].map((x) => x + x).join('') : m[1]
	return parseInt(h, 16)
}

/** Mix a colour towards the key background (0 = the colour, 1 = background): a dark tint for key faces. */
export function tint(c: number, towardsBg = 0.72): number {
	const bg = C.bg
	const ch = (v: number, s: number) => Math.round(((v >> s) & 255) * (1 - towardsBg) + ((bg >> s) & 255) * towardsBg)
	return (ch(c, 16) << 16) | (ch(c, 8) << 8) | ch(c, 0)
}

import type { SomeCompanionConfigField } from '@companion-module/base'

export type ModuleConfig = {
	url: string
	production: string
	actor: string
}

export type ModuleSecrets = {
	token: string
}

export function getConfigFields(): SomeCompanionConfigField[] {
	return [
		{
			type: 'static-text',
			id: 'intro',
			label: '',
			width: 12,
			value:
				'Connects to the internal CharityBroadcastSystem server (the admin). Live data comes over WebSockets, so buttons update instantly.',
		},
		{
			type: 'textinput',
			id: 'url',
			label: 'Server address',
			tooltip: 'The internal server (admin), with http:// or https:// and the port',
			width: 8,
			default: 'http://10.8.1.10:8080',
			regex: '/^https?:\\/\\/[^\\s/]+(\\/.*)?$/i',
		},
		{
			type: 'textinput',
			id: 'production',
			label: 'Production (slug)',
			tooltip: 'The production slug, e.g. streamhjalpen-2026. Leave empty to follow the live production (recommended).',
			width: 4,
			default: '',
		},
		{
			type: 'secret-text',
			id: 'token',
			label: 'Companion token',
			tooltip: 'Only needed when admin sign-in (ADMIN_AUTH) is on: the value of COMPANION_TOKEN on the server.',
			width: 8,
			default: '',
		},
		{
			type: 'textinput',
			id: 'actor',
			label: 'Name in the audit log',
			tooltip: 'Shown in the admin log when sign-in is off. With a token, the server logs "Companion".',
			width: 4,
			default: 'Companion',
		},
	]
}

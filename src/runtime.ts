import type { Command } from 'commander';
import { ApiClient } from './api.js';
import { CliError } from './errors.js';

const DEFAULT_API_URL = 'https://burner.m5stack.com/api/v1';

export type Language = 'EN' | 'CN' | 'JP';

export interface GlobalOptions {
	json: boolean;
	quiet: boolean;
	verbose: boolean;
	lang: Language;
	token?: string;
	apiUrl: string;
}

export function resolveGlobals(command: Command): GlobalOptions {
	const flags = command.optsWithGlobals() as Record<string, unknown>;

	const lang = String(flags.lang ?? 'EN').toUpperCase();
	if (lang !== 'EN' && lang !== 'CN' && lang !== 'JP') {
		throw new CliError(`Unsupported language "${lang}"`, {
			code: 'INVALID_LANGUAGE',
			exitCode: 5,
			hint: 'Use one of: EN, CN, JP.',
		});
	}

	const apiUrl = String(flags.apiUrl ?? process.env.M5_BURNER_API_URL ?? DEFAULT_API_URL).trim();
	if (!isHttpUrl(apiUrl)) {
		throw new CliError(`Invalid API URL "${apiUrl}"`, {
			code: 'INVALID_API_URL',
			exitCode: 5,
			hint: 'Expected an absolute http(s) URL, for example https://burner.m5stack.com/api/v1.',
		});
	}

	const token = readToken(flags.token) ?? readToken(process.env.M5_BURNER_TOKEN);

	return {
		json: Boolean(flags.json),
		quiet: Boolean(flags.quiet),
		verbose: Boolean(flags.verbose),
		lang,
		token,
		apiUrl,
	};
}

export function createClient(globals: GlobalOptions, requireAuth = false): ApiClient {
	if (requireAuth && !globals.token) {
		throw new CliError('This command requires an access token', {
			code: 'AUTH_REQUIRED',
			exitCode: 3,
			hint: 'Pass --token <token>, set M5_BURNER_TOKEN, or get a token with "m5burner auth login".',
		});
	}

	return new ApiClient({
		baseUrl: globals.apiUrl,
		token: globals.token,
		language: globals.lang,
	});
}

function readToken(value: unknown): string | undefined {
	if (typeof value !== 'string') return undefined;
	const token = value.trim();
	return token.length > 0 ? token : undefined;
}

function isHttpUrl(value: string): boolean {
	try {
		const url = new URL(value);
		return url.protocol === 'http:' || url.protocol === 'https:';
	} catch {
		return false;
	}
}

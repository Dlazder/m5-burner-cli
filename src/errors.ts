export type ExitCode = 1 | 2 | 3 | 4 | 5 | 6;

export interface CliErrorOptions {
	code: string;
	exitCode?: ExitCode;
	hint?: string;
	details?: unknown;
	cause?: unknown;
}

export class CliError extends Error {
	readonly code: string;
	readonly exitCode: ExitCode;
	readonly hint?: string;
	readonly details?: unknown;

	constructor(message: string, options: CliErrorOptions) {
		super(message, options.cause === undefined ? undefined : { cause: options.cause });
		this.name = 'CliError';
		this.code = options.code;
		this.exitCode = options.exitCode ?? 1;
		this.hint = options.hint;
		this.details = options.details;
	}
}

export interface ApiErrorOptions {
	status: number;
	apiCode?: number;
	errorCode?: string;
	requestId?: string;
}

export class ApiError extends CliError {
	readonly status: number;
	readonly apiCode?: number;
	readonly requestId?: string;

	constructor(message: string, options: ApiErrorOptions) {
		const hint =
			options.status === 401 || options.status === 403
				? 'The token is missing, expired, or invalid. Get a new one with "m5burner auth login".'
				: undefined;

		super(message, {
			code: options.errorCode ?? `HTTP_${options.status}`,
			exitCode: exitCodeForStatus(options.status),
			hint,
			details: {
				status: options.status,
				apiCode: options.apiCode,
				requestId: options.requestId,
			},
		});

		this.name = 'ApiError';
		this.status = options.status;
		this.apiCode = options.apiCode;
		this.requestId = options.requestId;
	}
}

export function exitCodeForStatus(status: number): ExitCode {
	if (status === 401 || status === 403) return 3;
	if (status === 409) return 6;
	if (status === 400 || status === 422) return 5;
	if (status === 404) return 1;
	return 4;
}

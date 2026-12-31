import { randomUUID } from 'node:crypto';
import type { z } from 'zod';
import { ApiError, CliError } from './errors.js';
import {
	createSigningSession,
	isSigningSessionFresh,
	SIGNING_SESSION_PATH,
	signRequest,
	type SigningSession,
} from './signing.js';
import {
	categoriesEnvelope,
	devicesEnvelope,
	firmwareDetailEnvelope,
	firmwareListEnvelope,
	firmwareUpdateEnvelope,
	firmwareUploadEnvelope,
	firmwareVersionsEnvelope,
	loginEnvelope,
	requestSecuritySessionEnvelope,
	userEnvelope,
} from './types.js';

export type {
	Category,
	Device,
	FirmwareDetail,
	FirmwareSummary,
	FirmwareUpdateResult,
	FirmwareUploadResult,
	FirmwareVersion,
	LoginResult,
	User,
} from './types.js';

export type FirmwareSort =
	| 'LATEST'
	| 'RECENTLY_UPDATED'
	| 'MOST_DOWNLOADED'
	| 'LOWEST_DOWNLOADS'
	| 'MOST_LIKED';

const DEFAULT_TIMEOUT_MS = 30_000;

type QueryValue = string | number | boolean | null | undefined;
type QueryParams = Record<string, QueryValue>;

export interface ApiClientOptions {
	baseUrl: string;
	token?: string;
	language: string;
	timeoutMs?: number;
}

export class ApiClient {
	private readonly baseUrl: string;
	private readonly token?: string;
	private readonly language: string;
	private readonly timeoutMs: number;
	private signingSession?: SigningSession;
	private signingSessionPromise?: Promise<SigningSession>;

	constructor(options: ApiClientOptions) {
		this.baseUrl = options.baseUrl.replace(/\/+$/, '');
		this.token = options.token;
		this.language = options.language;
		this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
	}

	get<T>(path: string, schema: z.ZodType<T>, query?: QueryParams): Promise<T> {
		return this.request('GET', path, schema, { query });
	}

	post<T>(path: string, schema: z.ZodType<T>, body?: unknown): Promise<T> {
		return this.request('POST', path, schema, { body });
	}

	postForm<T>(path: string, schema: z.ZodType<T>, form: FormData, timeoutMs?: number): Promise<T> {
		return this.request('POST', path, schema, { form, timeoutMs });
	}

	patchForm<T>(path: string, schema: z.ZodType<T>, form: FormData, timeoutMs?: number): Promise<T> {
		return this.request('PATCH', path, schema, { form, timeoutMs });
	}

	private async request<T>(
		method: string,
		path: string,
		schema: z.ZodType<T>,
		options: { query?: QueryParams; body?: unknown; form?: FormData; timeoutMs?: number } = {},
	): Promise<T> {
		const url = new URL(this.buildUrl(path, options.query));

		const headers: Record<string, string> = {
			accept: 'application/json',
			language: this.language,
			'x-request-id': randomUUID(),
			'user-agent': 'm5burner-cli',
		};
		if (this.token) headers.authorization = `Bearer ${this.token}`;
		const hasJsonBody = options.form === undefined && options.body !== undefined;
		if (hasJsonBody) headers['content-type'] = 'application/json';

		const body =
			options.form ?? (hasJsonBody ? JSON.stringify(options.body) : undefined);
		const timeoutMs = options.timeoutMs ?? this.timeoutMs;

		// Signed requests can be rejected when the session or clock expires. In
		// that case invalidate the session and retry once with a fresh one.
		for (let attempt = 0; ; attempt += 1) {
			const session = await this.getSigningSession(attempt > 0);
			await signRequest({ method, url, headers, body, session });

			let response: Response;
			try {
				response = await fetch(url, {
					method,
					headers,
					body,
					signal: AbortSignal.timeout(timeoutMs),
				});
			} catch (error) {
				throw networkError(error, method, url, timeoutMs);
			}

			const text = await response.text();
			let payload: unknown;
			try {
				payload = text.length === 0 ? undefined : JSON.parse(text);
			} catch (error) {
				throw new CliError(`The API returned invalid JSON for ${method} ${url}`, {
					code: 'INVALID_RESPONSE',
					exitCode: 4,
					details: { status: response.status, body: text.slice(0, 500) },
					cause: error,
				});
			}

			const record = isRecord(payload) ? payload : undefined;
			const apiCode = typeof record?.code === 'number' ? record.code : undefined;
			const apiMessage = typeof record?.msg === 'string' ? record.msg : '';
			const requestId = typeof record?.requestId === 'string' ? record.requestId : undefined;
			const errorCode =
				isRecord(record?.data) && typeof record.data.errorCode === 'string'
					? record.data.errorCode
					: undefined;

			if (!response.ok || (apiCode !== undefined && apiCode >= 400)) {
				if (attempt === 0 && response.status === 403 && isExpiredSigningError(errorCode)) {
					this.signingSession = undefined;
					continue;
				}
				throw new ApiError(apiMessage || `${response.status} ${response.statusText}`.trim(), {
					status: response.status >= 400 ? response.status : (apiCode ?? 500),
					apiCode,
					errorCode,
					requestId,
				});
			}

			const parsed = schema.safeParse(payload);
			if (!parsed.success) {
				throw new CliError(`Unexpected API response shape for ${method} ${url}`, {
					code: 'INVALID_RESPONSE',
					exitCode: 4,
					details: { issues: parsed.error.issues, requestId },
				});
			}

			return parsed.data;
		}
	}

	/** Returns a cached signing session, fetching a new one when needed. */
	private getSigningSession(force = false): Promise<SigningSession> {
		if (force) this.signingSession = undefined;
		if (this.signingSession && isSigningSessionFresh(this.signingSession)) {
			return Promise.resolve(this.signingSession);
		}
		if (!this.signingSessionPromise) {
			this.signingSessionPromise = this.fetchSigningSession()
				.then((session) => {
					this.signingSession = session;
					return session;
				})
				.finally(() => {
					this.signingSessionPromise = undefined;
				});
		}
		return this.signingSessionPromise;
	}

	private async fetchSigningSession(): Promise<SigningSession> {
		const url = new URL(this.buildUrl(SIGNING_SESSION_PATH));
		const headers = { accept: 'application/json', 'content-type': 'application/json' };
		const timeoutMs = this.timeoutMs;

		let response: Response;
		try {
			response = await fetch(url, {
				method: 'POST',
				headers,
				signal: AbortSignal.timeout(timeoutMs),
			});
		} catch (error) {
			throw networkError(error, 'POST', url, timeoutMs);
		}

		const text = await response.text();
		let payload: unknown;
		try {
			payload = text.length === 0 ? undefined : JSON.parse(text);
		} catch (error) {
			throw new CliError(`The API returned invalid JSON for POST ${url}`, {
				code: 'INVALID_RESPONSE',
				exitCode: 4,
				details: { status: response.status, body: text.slice(0, 500) },
				cause: error,
			});
		}

		const record = isRecord(payload) ? payload : undefined;
		const apiCode = typeof record?.code === 'number' ? record.code : undefined;
		const apiMessage = typeof record?.msg === 'string' ? record.msg : '';
		const requestId = typeof record?.requestId === 'string' ? record.requestId : undefined;

		if (!response.ok || (apiCode !== undefined && apiCode >= 400)) {
			throw new ApiError(apiMessage || `${response.status} ${response.statusText}`.trim(), {
				status: response.status >= 400 ? response.status : (apiCode ?? 500),
				apiCode,
				requestId,
			});
		}

		const parsed = requestSecuritySessionEnvelope.safeParse(payload);
		if (!parsed.success) {
			throw new CliError(`Unexpected API response shape for POST ${url}`, {
				code: 'INVALID_RESPONSE',
				exitCode: 4,
				details: { issues: parsed.error.issues, requestId },
			});
		}

		return createSigningSession(parsed.data.data);
	}

	private buildUrl(path: string, query?: QueryParams): string {
		const url = new URL(this.baseUrl + path);
		for (const [key, value] of Object.entries(query ?? {})) {
			if (value === undefined || value === null || value === '') continue;
			url.searchParams.set(key, String(value));
		}
		return url.toString();
	}
}

export interface ListFirmwaresParams {
	keyword?: string;
	categoryId?: string;
	deviceId?: string;
	chipSeries?: string;
	official?: boolean;
	sort?: FirmwareSort;
	pageNum: number;
	pageSize: number;
}

export function listFirmwares(client: ApiClient, params: ListFirmwaresParams) {
	return client.get('/firmwares', firmwareListEnvelope, {
		keyword: params.keyword,
		categoryId: params.categoryId,
		deviceId: params.deviceId,
		chipSeries: params.chipSeries,
		isOnlyOfficial: params.official,
		sort: params.sort,
		pageNum: params.pageNum,
		pageSize: params.pageSize,
	});
}

export function getFirmware(client: ApiClient, firmwareId: string) {
	return client.get(`/firmwares/${encodeURIComponent(firmwareId)}`, firmwareDetailEnvelope);
}

export function getFirmwareVersions(client: ApiClient, firmwareId: string) {
	return client.get(`/firmwares/${encodeURIComponent(firmwareId)}/versions`, firmwareVersionsEnvelope, {
		scope: 'PUBLIC',
	});
}

export function listCategories(client: ApiClient) {
	return client.get('/firmware-categories', categoriesEnvelope);
}

export function listDevices(client: ApiClient) {
	return client.get('/devices', devicesEnvelope);
}

export interface LoginParams {
	email: string;
	password: string;
	rememberMe: boolean;
	deviceName: string;
}

export function login(client: ApiClient, params: LoginParams) {
	return client.post('/auth/login', loginEnvelope, params);
}

export function whoami(client: ApiClient) {
	return client.get('/users/me', userEnvelope);
}

export type FirmwareVisibility = 'PUBLIC' | 'PRIVATE';

export interface FirmwareUploadInput {
	firmwareName: string;
	versionName: string;
	categoryIds: string[];
	deviceIds: string[];
	visibility: FirmwareVisibility;
	sourceUrl?: string;
	firmwareDescription?: string;
	versionDescription?: string;
	uiflowType?: string;
	binFile: Blob;
	binFileName: string;
	coverFile?: Blob;
	coverFileName?: string;
}

const UPLOAD_TIMEOUT_MS = 5 * 60_000;

function markdownField(value: string | undefined): string | undefined {
	const content = value?.trim();
	return content ? JSON.stringify({ format: 'markdown', content }) : undefined;
}

export function uploadFirmware(client: ApiClient, input: FirmwareUploadInput) {
	const form = new FormData();
	form.append('firmwareName', input.firmwareName);
	form.append('versionName', input.versionName);
	if (input.sourceUrl) form.append('sourceUrl', input.sourceUrl);
	if (input.uiflowType) form.append('uiflowType', input.uiflowType);
	form.append('categoryIds', JSON.stringify(input.categoryIds));
	form.append('deviceIds', JSON.stringify(input.deviceIds));

	const firmwareDescription = markdownField(input.firmwareDescription);
	if (firmwareDescription) form.append('firmwareDescription', firmwareDescription);

	const versionDescription = markdownField(input.versionDescription);
	if (versionDescription) form.append('versionDescription', versionDescription);

	form.append('visibility', input.visibility);
	form.append('binFile', input.binFile, input.binFileName);
	if (input.coverFile && input.coverFileName) {
		form.append('coverFile', input.coverFile, input.coverFileName);
	}

	return client.postForm('/firmwares', firmwareUploadEnvelope, form, UPLOAD_TIMEOUT_MS);
}

export interface FirmwareUpdateInput {
	firmwareName?: string;
	firmwareDescription?: string;
	uiflowType?: string;
	categoryIds?: string[];
	deviceIds?: string[];
}

/**
 * Updates the data shared by every version of a firmware (its "public data").
 * Fields left undefined are not sent, so they keep their current value.
 */
export function updateFirmware(client: ApiClient, firmwareId: string, input: FirmwareUpdateInput) {
	const form = new FormData();

	if (input.firmwareName !== undefined) form.append('firmwareName', input.firmwareName);
	if (input.firmwareDescription !== undefined) {
		// The API expects a structured Markdown document, not plain text.
		form.append(
			'firmwareDescription',
			JSON.stringify({ format: 'markdown', content: input.firmwareDescription.trim() }),
		);
	}
	if (input.uiflowType !== undefined) form.append('uiflowType', input.uiflowType);
	if (input.categoryIds !== undefined && input.categoryIds.length > 0) {
		form.append('categoryIds', JSON.stringify(input.categoryIds));
	}
	if (input.deviceIds !== undefined) {
		form.append('deviceIds', JSON.stringify(input.deviceIds));
	}

	return client.patchForm(`/firmwares/${encodeURIComponent(firmwareId)}`, firmwareUpdateEnvelope, form);
}

function networkError(error: unknown, method: string, url: URL, timeoutMs: number): CliError {
	const reason = error instanceof Error ? error.message : String(error);
	const timedOut = error instanceof Error && error.name === 'TimeoutError';
	return new CliError(
		timedOut ? `Request timed out after ${timeoutMs} ms: ${method} ${url}` : `Cannot reach ${url}: ${reason}`,
		{
			code: timedOut ? 'REQUEST_TIMEOUT' : 'NETWORK_ERROR',
			exitCode: 4,
			cause: error,
		},
	);
}

function isExpiredSigningError(errorCode: string | undefined): boolean {
	return errorCode === 'REQUEST_SIGNING_SESSION_EXPIRED' || errorCode === 'REQUEST_TIMESTAMP_EXPIRED';
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null;
}

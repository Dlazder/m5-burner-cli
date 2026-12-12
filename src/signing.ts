import { createHash, createHmac, randomBytes } from 'node:crypto';

/**
 * M5Burner requires every API request (except the session bootstrap) to carry
 * an HMAC-SHA256 signature. This mirrors the "request-security" protocol used
 * by the official web client:
 *
 * - obtain a short-lived session from POST /auth/request-security/session
 * - hash the body (including a canonical form of multipart payloads)
 * - sign a length-prefixed descriptor of the request with the session key
 *
 * The server rejects unsigned requests with HTTP 403 and
 * `data.errorCode = "REQUEST_SIGNATURE_INVALID"`.
 */

export const SIGNING_SESSION_PATH = '/auth/request-security/session';
export const SIGNING_PROTOCOL_VERSION = '1';
export const SIGNING_APP_NAME = 'webburner';

/** Refresh a little before the server-side expiry to avoid races. */
const REFRESH_MARGIN_MS = 30_000;

export interface SigningSession {
	id: string;
	key: Buffer;
	expiresAt: number;
	serverTime: number;
	receivedAt: number;
}

export interface SigningSessionData {
	sessionId: string;
	sessionKey: string;
	expiresAt: number;
	serverTime: number;
}

export interface SignRequestInput {
	method: string;
	url: URL;
	headers: Record<string, string>;
	body?: string | FormData;
	session: SigningSession;
}

export function createSigningSession(
	data: SigningSessionData,
	receivedAt = performance.now(),
): SigningSession {
	return {
		id: data.sessionId,
		key: Buffer.from(data.sessionKey, 'base64url'),
		expiresAt: data.expiresAt,
		serverTime: data.serverTime,
		receivedAt,
	};
}

/** Current server time extrapolated from the session handshake. */
export function signingSessionNow(session: SigningSession, now = performance.now()): number {
	return session.serverTime + (now - session.receivedAt);
}

export function isSigningSessionFresh(session: SigningSession, now = performance.now()): boolean {
	return signingSessionNow(session, now) < session.expiresAt - REFRESH_MARGIN_MS;
}

export async function signRequest(input: SignRequestInput): Promise<void> {
	const { method, url, headers, body, session } = input;

	const bodyHash = await hashBody(body);
	const contentType =
		body instanceof FormData
			? 'multipart/form-data'
			: (headerValue(headers, 'content-type') ?? '').split(';', 1)[0]?.trim().toLowerCase() ?? '';
	const nonce = randomBytes(16).toString('base64url');
	const time = String(Math.floor(signingSessionNow(session)));

	const message = lengthPrefixed([
		SIGNING_PROTOCOL_VERSION,
		SIGNING_APP_NAME,
		session.id,
		method.toUpperCase(),
		url.pathname,
		url.search.slice(1),
		contentType,
		bodyHash,
		sha256Hex(Buffer.from(headerValue(headers, 'authorization') ?? '', 'utf8')),
		headerValue(headers, 'language') ?? '',
		headerValue(headers, 'x-visitor-id') ?? '',
		time,
		nonce,
	]);

	const signature = createHmac('sha256', session.key).update(message).digest('base64url');

	headers['X-WB-Version'] = SIGNING_PROTOCOL_VERSION;
	headers['X-WB-Session'] = session.id;
	headers['X-WB-Time'] = time;
	headers['X-WB-Nonce'] = nonce;
	headers['X-WB-Body'] = bodyHash;
	headers['X-WB-Signature'] = signature;
}

async function hashBody(body: string | FormData | undefined): Promise<string> {
	if (body === undefined) return sha256Hex(Buffer.alloc(0));
	if (typeof body === 'string') return sha256Hex(Buffer.from(body, 'utf8'));
	return hashFormData(body);
}

async function hashFormData(form: FormData): Promise<string> {
	const entries = Array.from(form.entries()).map(([name, value]) => ({
		name: escapeFieldName(name),
		value,
	}));
	entries.sort((a, b) => Buffer.compare(Buffer.from(a.name, 'utf8'), Buffer.from(b.name, 'utf8')));

	const parts: string[] = [];
	for (const { name, value } of entries) {
		if (typeof value === 'string') {
			const content = Buffer.from(value.replace(/\r\n|\r|\n/g, '\r\n'), 'utf8');
			parts.push(name, 'text', '', '', String(content.length), sha256Hex(content));
			continue;
		}

		const content = Buffer.from(await value.arrayBuffer());
		parts.push(
			name,
			'file',
			escapeFieldName(value.name),
			value.type || 'application/octet-stream',
			String(content.length),
			sha256Hex(content),
		);
	}

	return sha256Hex(lengthPrefixed(parts));
}

/** Field names are percent-escaped for line breaks and quotes. */
function escapeFieldName(value: string): string {
	return value
		.replace(/\r\n|\r|\n/g, '\r\n')
		.replace(/\r/g, '%0D')
		.replace(/\n/g, '%0A')
		.replace(/"/g, '%22');
}

/** Concatenates UTF-8 strings, each prefixed with its 4-byte big-endian length. */
function lengthPrefixed(parts: string[]): Buffer {
	const buffers = parts.map((part) => Buffer.from(part, 'utf8'));
	const total = buffers.reduce((sum, buffer) => sum + 4 + buffer.length, 0);
	const output = Buffer.alloc(total);

	let offset = 0;
	for (const buffer of buffers) {
		output.writeUInt32BE(buffer.length, offset);
		offset += 4;
		buffer.copy(output, offset);
		offset += buffer.length;
	}

	return output;
}

function sha256Hex(value: Buffer): string {
	return createHash('sha256').update(value).digest('hex');
}

function headerValue(headers: Record<string, string>, name: string): string | undefined {
	const direct = headers[name];
	if (direct !== undefined) return direct;
	for (const [key, value] of Object.entries(headers)) {
		if (key.toLowerCase() === name) return value;
	}
	return undefined;
}

import { z } from 'zod';

// Schemas
// These describe exactly what the M5Burner API returns. The client parses
// every response through one of the envelopes below, so a breaking change in
// the API surfaces here instead of printing "undefined" somewhere in a table.

// IDs are 19-digit strings and must never be parsed as JS numbers.
const numericIdSchema = z
	.string()
	.min(1)
	.regex(/^\d+$/, 'expected a numeric id');

const optionalString = z.string().nullish();

const categorySchema = z.looseObject({
	categoryId: numericIdSchema,
	categoryCode: z.string(),
	categoryName: z.string(),
	sort: z.number().optional(),
	firmwareCount: z.number().optional(),
});

const firmwareCategorySchema = z.looseObject({
	categoryId: numericIdSchema,
	categoryCode: z.string().optional(),
	categoryName: z.string(),
});

const deviceSchema = z.looseObject({
	deviceId: numericIdSchema,
	deviceCode: z.string(),
	deviceSlug: z.string(),
	deviceName: z.string(),
	chipSeries: optionalString,
	imageUrl: optionalString,
	netMode: optionalString,
	ethMode: optionalString,
	productUrl: optionalString,
	sort: z.number().optional(),
	firmwareCount: z.number().optional(),
});

const developerSchema = z.looseObject({
	userId: numericIdSchema,
	nickname: z.string().default(''),
	avatarUrl: optionalString,
	website: optionalString,
	followed: z.boolean().optional(),
});

const statisticsSchema = z.looseObject({
	downloadCount: z.number().default(0),
	likeCount: z.number().default(0),
	commentCount: z.number().default(0),
});

const firmwareVersionRefSchema = z.looseObject({
	versionId: numericIdSchema,
	versionName: z.string(),
	versionDescription: optionalString,
	publishTime: optionalString,
	visibility: z.string().optional(),
	status: z.string().optional(),
});

const firmwareBaseShape = {
	firmwareId: numericIdSchema,
	firmwareName: z.string(),
	firmwareDescription: optionalString,
	sourceType: z.string().optional(),
	coverUrl: optionalString,
	uploadedAt: optionalString,
	updatedAt: optionalString,
	categories: z.array(firmwareCategorySchema).default([]),
	developer: developerSchema,
	currentVersion: firmwareVersionRefSchema.nullish(),
	supportedDevices: z.array(deviceSchema).default([]),
	statistics: statisticsSchema.default({ downloadCount: 0, likeCount: 0, commentCount: 0 }),
	liked: z.boolean().optional(),
	followed: z.boolean().optional(),
};

const firmwareSummarySchema = z.looseObject(firmwareBaseShape);

const firmwareDetailSchema = z.looseObject({
	...firmwareBaseShape,
	sourceUrl: optionalString,
	uiflowType: optionalString,
	editable: z.boolean().optional(),
	reviewable: z.boolean().optional(),
});

const firmwareVersionSchema = z.looseObject({
	versionId: numericIdSchema,
	versionName: z.string(),
	versionDescription: optionalString,
	publishTime: optionalString,
	uploadedAt: optionalString,
	updatedAt: optionalString,
	visibility: z.string().optional(),
	status: z.string().optional(),
	binFileName: optionalString,
	coverUrl: optionalString,
	downloadCount: z.number().optional(),
	current: z.boolean().optional(),
	supportedDevices: z.array(deviceSchema).default([]),
});

const firmwareUploadResultSchema = z.looseObject({
	operationType: z.string().optional(),
	firmwareId: numericIdSchema,
	versionId: numericIdSchema,
	firmwareName: z.string(),
	versionName: z.string(),
	visibility: z.string().optional(),
	status: z.string().optional(),
});

const userSchema = z.looseObject({
	userId: z.string().optional(),
	email: z.string().optional(),
	nickname: z.string().optional(),
	username: z.string().optional(),
	roleKey: z.string().optional(),
	roleName: z.string().optional(),
	status: z.string().optional(),
	avatarUrl: optionalString,
});

const loginResultSchema = z.looseObject({
	accessToken: z.string().min(1),
	expiresIn: z.union([z.number(), z.string()]).optional(),
	tokenType: z.string().optional(),
	user: userSchema.optional(),
});

const requestSecuritySessionSchema = z.looseObject({
	sessionId: z.string().regex(/^[\w-]{22}$/, 'expected a 22-character session id'),
	sessionKey: z.string().regex(/^[\w-]{43}$/, 'expected a 43-character session key'),
	expiresAt: z.number(),
	serverTime: z.number(),
	protocolVersion: z.literal('1'),
});

// Response envelopes
// Lists: { code, msg, rows: [...], total, requestId }
// Detail: { code, msg, data: {...}, requestId }
// Errors: { code, msg, data: { errorCode }, requestId }

const envelopeShape = {
	code: z.number(),
	msg: z.string(),
	requestId: z.string().optional(),
};

function detailEnvelope<T extends z.ZodType>(data: T) {
	return z.looseObject({ ...envelopeShape, data });
}

function listEnvelope<T extends z.ZodType>(row: T) {
	return z.looseObject({ ...envelopeShape, rows: z.array(row), total: z.number() });
}

export const firmwareDetailEnvelope = detailEnvelope(firmwareDetailSchema);
export const firmwareUploadEnvelope = detailEnvelope(firmwareUploadResultSchema);
// PATCH responses only guarantee the standard envelope; some endpoints omit data.
export const firmwareUpdateEnvelope = z.looseObject({
	...envelopeShape,
	data: z.unknown().optional(),
});
export const firmwareVersionsEnvelope = detailEnvelope(z.array(firmwareVersionSchema));
export const userEnvelope = detailEnvelope(userSchema);
export const loginEnvelope = detailEnvelope(loginResultSchema);
export const requestSecuritySessionEnvelope = detailEnvelope(requestSecuritySessionSchema);
export const categoriesEnvelope = z.looseObject({
	...envelopeShape,
	data: z.array(categorySchema),
	totalFirmwareCount: z.number().optional(),
});
export const devicesEnvelope = z.looseObject({
	...envelopeShape,
	data: z.array(deviceSchema),
});

export const firmwareListEnvelope = listEnvelope(firmwareSummarySchema);

// Types
// Derived from the schemas above: one description, no chance of a type and its
// runtime validation drifting apart.

export type Category = z.infer<typeof categorySchema>;
export type Device = z.infer<typeof deviceSchema>;
export type FirmwareSummary = z.infer<typeof firmwareSummarySchema>;
export type FirmwareDetail = z.infer<typeof firmwareDetailSchema>;
export type FirmwareUpdateResult = z.infer<typeof firmwareUpdateEnvelope>;
export type FirmwareUploadResult = z.infer<typeof firmwareUploadResultSchema>;
export type FirmwareVersion = z.infer<typeof firmwareVersionSchema>;
export type LoginResult = z.infer<typeof loginResultSchema>;
export type User = z.infer<typeof userSchema>;

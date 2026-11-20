export class Presenter {
	constructor(private readonly flags: { json: boolean; quiet: boolean }) {}

	/** Prints machine-readable data, or calls the human renderer. */
	emit(payload: unknown, render: () => void): void {
		if (this.flags.json) {
			process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
			return;
		}
		render();
	}

	/** Result output. Printed even with --quiet. */
	line(text = ''): void {
		if (!this.flags.json) process.stdout.write(`${text}\n`);
	}

	/** Chrome, footers, and hints. Suppressed by --quiet and --json. */
	info(text = ''): void {
		if (!this.flags.json && !this.flags.quiet) process.stdout.write(`${text}\n`);
	}

	/** Warnings always go to stderr in human mode. */
	warn(text: string): void {
		if (!this.flags.json) process.stderr.write(`${text}\n`);
	}
}

const MAX_COLUMN_WIDTH = 60;

export function renderTable(headers: string[], rows: string[][]): string {
	const widths = headers.map((header, index) => {
		const cellWidth = rows.reduce((max, row) => Math.max(max, displayWidth(row[index] ?? '')), 0);
		return Math.max(displayWidth(header), Math.min(cellWidth, MAX_COLUMN_WIDTH));
	});

	const formatRow = (row: string[]): string =>
		row
			.map((cell, index) => {
				const width = widths[index] ?? 0;
				return pad(truncate(cell.replace(/\s+/g, ' '), width), width);
			})
			.join('  ')
			.trimEnd();

	const lines = [formatRow(headers), widths.map((width) => '-'.repeat(width)).join('  ')];
	for (const row of rows) lines.push(formatRow(row));
	return lines.join('\n');
}

function pad(value: string, width: number): string {
	const current = displayWidth(value);
	return current >= width ? value : value + ' '.repeat(width - current);
}

/** Terminal columns used by a string: CJK and emoji take two cells. */
function displayWidth(value: string): number {
	let width = 0;
	for (const char of value) width += charWidth(char.codePointAt(0) ?? 0);
	return width;
}

function charWidth(codePoint: number): number {
	if (
		codePoint >= 0x1100 &&
		(codePoint <= 0x115f ||
			codePoint === 0x2329 ||
			codePoint === 0x232a ||
			(codePoint >= 0x2e80 && codePoint <= 0xa4cf && codePoint !== 0x303f) ||
			(codePoint >= 0xac00 && codePoint <= 0xd7a3) ||
			(codePoint >= 0xf900 && codePoint <= 0xfaff) ||
			(codePoint >= 0xfe10 && codePoint <= 0xfe19) ||
			(codePoint >= 0xfe30 && codePoint <= 0xfe6f) ||
			(codePoint >= 0xff00 && codePoint <= 0xff60) ||
			(codePoint >= 0xffe0 && codePoint <= 0xffe6) ||
			(codePoint >= 0x1f300 && codePoint <= 0x1f64f) ||
			(codePoint >= 0x1f900 && codePoint <= 0x1f9ff) ||
			(codePoint >= 0x20000 && codePoint <= 0x3fffd))
	) {
		return 2;
	}
	return 1;
}

export function parseDescription(value: string | null | undefined): string {
	if (!value) return '';
	const trimmed = value.trim();
	if (!trimmed.startsWith('{')) return value;

	try {
		const parsed: unknown = JSON.parse(trimmed);
		if (typeof parsed === 'object' && parsed !== null && 'content' in parsed) {
			const content = (parsed as { content?: unknown }).content;
			if (typeof content === 'string') return content;
		}
	} catch {
		// Not JSON after all: fall back to the raw value.
	}

	return value;
}

export function formatDate(value: string | null | undefined): string {
	if (!value) return '-';
	const match = /^\d{4}-\d{2}-\d{2}/.exec(value);
	return match ? match[0] : value;
}

export function truncate(value: string, maxLength: number): string {
	if (displayWidth(value) <= maxLength) return value;
	if (maxLength <= 1) return '…';
	let result = '';
	let width = 0;
	for (const char of value) {
		const next = width + charWidth(char.codePointAt(0) ?? 0);
		if (next > maxLength - 1) break;
		result += char;
		width = next;
	}
	return `${result}…`;
}

export function joinNames(values: Array<string | null | undefined>, fallback = '-'): string {
	const names = values.filter((value): value is string => typeof value === 'string' && value.length > 0);
	return names.length > 0 ? names.join(', ') : fallback;
}

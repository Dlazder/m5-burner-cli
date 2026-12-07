import { createRequire } from 'node:module';
import { Command, CommanderError } from 'commander';
import { registerCommands } from './commands/index.js';
import { CliError } from './errors.js';

const require = createRequire(import.meta.url);
const { version: VERSION } = require('../package.json') as { version: string };

function createProgram(): Command {
	const program = new Command();

	program
		.name('m5burner')
		.description('Browse the M5Burner firmware registry. Alias: m5b.')
		.version(VERSION)
		.option('--token <token>', 'access token (or set M5_BURNER_TOKEN)')
		.option('--api-url <url>', 'API base URL (or set M5_BURNER_API_URL)')
		.option('--json', 'print machine-readable JSON')
		.option('--lang <language>', 'API language: EN, CN, JP', 'EN')
		.option('--verbose', 'print stack traces and extra diagnostics')
		.option('--quiet', 'suppress informational messages')
		.showHelpAfterError('(add --help for additional information)')
		.showSuggestionAfterError()
		.allowExcessArguments(true)
		.exitOverride()
		.configureOutput({
			writeOut: (text) => process.stdout.write(text),
			writeErr: (text) => process.stderr.write(text),
		});

	registerCommands(program);

	program.action(() => {
		const [unknown] = program.args;
		if (unknown !== undefined) {
			const suggestion = suggestCommand(unknown, program.commands.map((item) => item.name()));
			throw new CliError(`Unknown command "${unknown}"`, {
				code: 'UNKNOWN_COMMAND',
				exitCode: 2,
				hint: suggestion
					? `Did you mean "m5burner ${suggestion}"? Run "m5burner --help" for the full list.`
					: 'Run "m5burner --help" for the full list of commands.',
			});
		}
		program.outputHelp();
	});

	return program;
}

async function main(argv: string[]): Promise<number> {
	const program = createProgram();

	try {
		await program.parseAsync(argv, { from: 'node' });
		return 0;
	} catch (error) {
		if (error instanceof CommanderError) {
			return error.exitCode === 0 ? 0 : 2;
		}

		const cliError = toCliError(error);
		const rootFlags = program.opts() as { json?: boolean; verbose?: boolean };
		const json = Boolean(rootFlags.json);
		const verbose = Boolean(rootFlags.verbose);

		if (json) {
			const payload: Record<string, unknown> = {
				error: {
					code: cliError.code,
					message: cliError.message,
				},
			};
			const errorPayload = payload.error as Record<string, unknown>;
			if (cliError.hint) errorPayload.hint = cliError.hint;
			if (cliError.details !== undefined) errorPayload.details = cliError.details;
			if (verbose && error instanceof Error && error.stack) errorPayload.stack = error.stack;
			process.stderr.write(`${JSON.stringify(payload, null, 2)}\n`);
		} else {
			process.stderr.write(`error: ${cliError.message}\n`);
			if (cliError.hint) process.stderr.write(`hint: ${cliError.hint}\n`);
			if (verbose && error instanceof Error && error.stack) process.stderr.write(`${error.stack}\n`);
		}

		return cliError.exitCode;
	}
}

function toCliError(error: unknown): CliError {
	if (error instanceof CliError) return error;

	const message = error instanceof Error ? error.message : String(error);
	return new CliError(message, {
		code: 'INTERNAL_ERROR',
		exitCode: 1,
		cause: error,
	});
}

function suggestCommand(input: string, commands: string[]): string | undefined {
	let best: { name: string; distance: number } | undefined;

	for (const name of commands) {
		const distance = editDistance(input.toLowerCase(), name.toLowerCase());
		if (distance <= 2 && (best === undefined || distance < best.distance)) {
			best = { name, distance };
		}
	}

	return best?.name;
}

function editDistance(a: string, b: string): number {
	const previous = Array.from({ length: b.length + 1 }, (_, index) => index);
	const current = new Array<number>(b.length + 1).fill(0);

	for (let i = 1; i <= a.length; i += 1) {
		current[0] = i;
		for (let j = 1; j <= b.length; j += 1) {
			const cost = a[i - 1] === b[j - 1] ? 0 : 1;
			current[j] = Math.min(
				(current[j - 1] ?? 0) + 1,
				(previous[j] ?? 0) + 1,
				(previous[j - 1] ?? 0) + cost,
			);
		}
		for (let j = 0; j <= b.length; j += 1) previous[j] = current[j] ?? 0;
	}

	return previous[b.length] ?? 0;
}

process.exitCode = await main(process.argv);

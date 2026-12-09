# m5-burner-cli

Unofficial command-line client for the [M5Burner](https://burner.m5stack.com)
firmware registry. Publish firmware and manage its public data from your
terminal or a CI/CD pipeline.

[Authentication](#authentication) - [Publishing firmware](#publishing-firmware) - [Updating firmware](#updating-firmware) - [CI](#ci) - [Browsing](#browsing-firmware) - [Manifests](#manifests) - [Environment](#environment-and-global-flags)

## Authentication

```bash
export M5_BURNER_TOKEN="$(npx -y m5-burner-cli auth login --email you@example.com --password 'your-password')"
```

`auth login` prints only the token, so it can be assigned directly. You can
also set `M5_AUTH_EMAIL` and `M5_AUTH_PASSWORD` and omit the flags:

```bash
export M5_AUTH_EMAIL="you@example.com"
export M5_AUTH_PASSWORD="your-password"
export M5_BURNER_TOKEN="$(npx -y m5-burner-cli auth login)"
```

Tokens are valid for 2 hours by default. Pass `--remember` to request a 7-day
token. In CI, pass credentials through environment variables: `--password` is
visible in the process list and shell history.

## Publishing firmware

Create a manifest

```json
// firmware-manifest.json
{
  "firmwareName": "Crystal firmware for M5StickS3",
  "versionName": "1.3.1",
  "sourceUrl": "https://github.com/Dlazder/m5_crystal_firmware",
  "categoryIds": ["CODEX_TOOLS", "SECURITY_RESEARCH"],
  "deviceIds": ["STICKS3"],
  "visibility": "PUBLIC",
  "versionDescription": "Markdown release notes for this version.",
  "binFile": "./crystal_firmware_m5sticks3_v1.3.1.bin",
  "coverFile": "./cover.png"
}
```

The list of device/category codes can be obtained like this:

```bash
# The list of device/category codes can be obtained like this
npx -y m5-burner-cli category list
npx -y m5-burner-cli device list

# Publish firmware
npx -y m5-burner-cli firmware upload ./firmware-manifest.json
```

See [Manifests](#manifests) for all manifest fields.

## Updating firmware

Use the Firmware ID printed by `firmware upload`. The firmware name,
description, categories, and supported devices are shared by every version.

Create a manifest (`firmware-update.json`):

```json
{
  "firmwareId": "1897200000000003462",
  "firmwareName": "Crystal firmware for CARDPUTER (ADV/v1.1)",
  "firmwareDescription": "Multifunctional firmware for pentesting and everyday use.",
  "categoryIds": ["CODEX_TOOLS", "SECURITY_RESEARCH"],
  "deviceIds": ["CARDPUTER", "cardputer-adv"]
}
```

```bash
# Update public data shared by all versions
npx -y m5-burner-cli firmware update ./firmware-update.json
```

See [Manifests](#manifests) for all manifest fields and overwrite rules.

<!-- ## Commands

```bash
npx -y m5-burner-cli auth login
npx -y m5-burner-cli auth whoami
npx -y m5-burner-cli firmware list
npx -y m5-burner-cli firmware show <firmwareId>
npx -y m5-burner-cli firmware versions <firmwareId>
npx -y m5-burner-cli firmware upload <manifest>
npx -y m5-burner-cli firmware update <manifest>
npx -y m5-burner-cli category list
npx -y m5-burner-cli device list
``` -->

## CI

### GitHub Actions

```yml
jobs:
  publish:
    runs-on: ubuntu-latest

    steps:
      - name: Checkout code
        uses: actions/checkout@v6.0.2

        # build your firmware

      - name: Set up Node.js
        uses: actions/setup-node@v4
        with:
          node-version: 22

      - name: Publish to M5Burner
        env:
          M5_AUTH_EMAIL: ${{ secrets.M5_AUTH_EMAIL }}
          M5_AUTH_PASSWORD: ${{ secrets.M5_AUTH_PASSWORD }}
        run: |
          export M5_BURNER_TOKEN="$(npx -y m5-burner-cli auth login)"
          npx -y m5-burner-cli firmware upload ./firmware-manifest.json
```

I recommend adding `M5_AUTH_EMAIL` and `M5_AUTH_PASSWORD` to the environment variables. m5-burner-cli will read them automatically when you run the login command.
You can also just add a token, but it expires after 2 hours or after 7 days if you received it using the `--remember` flag.

You can also look at a real example of use in the project https://github.com/Dlazder/m5_crystal_firmware

## Browsing firmware

```bash
npx -y m5-burner-cli firmware list --keyword crystal
npx -y m5-burner-cli firmware list --device STICKS3 --sort downloads
npx -y m5-burner-cli firmware show 1897200000000003462
npx -y m5-burner-cli firmware versions 1897200000000003462

# for filters, sorting, and pagination
npx -y m5-burner-cli --help
```

## Manifests

Full field reference for the manifests used above.

### Upload manifest

| Field | Required | Notes |
| - | - | - |
| `firmwareName` | yes | If the name already belongs to your firmware, a new version is added. |
| `versionName` | yes | Version string, for example `1.3.1`. |
| `categoryIds` | yes | Non-empty array of category codes or numeric ids. |
| `deviceIds` | yes | Non-empty array of device codes, slugs, or numeric ids. |
| `binFile` | yes | Path to the firmware binary, relative to the manifest. |
| `coverFile` | no | Path to a cover image (`png`, `jpg`, `jpeg`, `webp`, `gif`), relative to the manifest. |
| `sourceUrl` | no | Project or source-code URL. |
| `versionDescription` | no | Markdown; only sent when present. |
| `visibility` | no | `PUBLIC` or `PRIVATE` (case-insensitive); defaults to `PRIVATE`. |

### Update manifest

| Field | Required | Notes |
| - | - | - |
| `firmwareId` | yes | Numeric id as a string. |
| `firmwareName` | no | New firmware name. |
| `firmwareDescription` | no | Markdown shared by all versions. An empty string clears it. |
| `categoryIds` | no | Non-empty array of category codes or numeric ids; replaces the whole list. |
| `deviceIds` | no | Non-empty array of device codes, slugs, or numeric ids; replaces the whole list. |

The manifest must contain `firmwareId` and at least one field to update. Fields
that are omitted are left unchanged. `categoryIds` and `deviceIds` replace the
whole list, so include every value you want to keep.

Numeric ids must be strings: M5Burner ids are 19-digit values and would lose
precision as JavaScript numbers.

## Environment and global flags

Examples use POSIX shell syntax. In PowerShell, set variables with
`$env:M5_BURNER_TOKEN = "..."`.

| Variable | Description |
| - | - |
| `M5_BURNER_TOKEN` | Access token used by authenticated commands. |
| `M5_BURNER_API_URL` | API base URL. Default `https://burner.m5stack.com/api/v1`. |
| `M5_AUTH_EMAIL` | Email used by `auth login` when `--email` is omitted. |
| `M5_AUTH_PASSWORD` | Password used by `auth login` when `--password` is omitted. |

| Flag | Description |
| - | - |
| `--token <token>` | Access token; overrides `M5_BURNER_TOKEN`. |
| `--json` | Print machine-readable JSON. Errors are also printed as JSON. |
| `--lang <language>` | API language: `EN` (default), `CN`, or `JP`. |
| `--verbose` | Print stack traces and extra diagnostics. |
| `--quiet` | Suppress informational messages. |

Exit codes are stable for scripting:

| Code | Meaning |
| - | - |
| `0` | Success. |
| `1` | General error, or resource not found. |
| `2` | Usage error or unknown command. |
| `3` | Authentication required, token expired, or access denied. |
| `4` | Network or API error. |
| `5` | Invalid input, manifest, or arguments. |
| `6` | Conflict (for example, an existing resource). |


Create an issue if you have any problems or questions.

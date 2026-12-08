# m5-burner-cli

Command-line client for the [M5Burner](https://burner.m5stack.com).

## Basic commands

### Get token

```bash
m5burner auth login --email example@gmail.com --password your-password
```

### Or set token in global variable

```bash
export M5_BURNER_TOKEN="$(m5burner auth login --email "$M5_AUTH_EMAIL" --password "$M5_AUTH_PASSWORD")"
```

### Category and device keys

Manifests can use readable keys instead of numeric ids. List the valid values
with:

```bash
m5burner category list  # category codes
m5burner device list    # device codes and slugs
```

### Uploading firmware

```bash
m5burner firmware upload ./firmware.json
```

### Manifest example

```json
{
  "firmwareName": "Crystal firmware for M5StickS3",
  "versionName": "1.3.1",
  "sourceUrl": "https://github.com/Dlazder/m5_crystal_firmware",
  "categoryIds": ["CODEX_TOOLS", "SECURITY_RESEARCH"],
  "deviceIds": ["STICKS3"],
  "visibility": "PUBLIC",
  "versionDescription": "diff (new features, bug fixes etc.)",
  "binFile": "./crystal_firmware_m5sticks3_v1.3.1.bin",
  "coverFile": "./cover.png"
}
```

| Field | Required | Notes |
| - | - | - |
| `firmwareName` | yes | If the name already belongs to your firmware, a new version is added. |
| `versionName` | yes | Version string, for example `1.3.1`. |
| `categoryIds` | yes | Non-empty array of category codes or numeric ids. |
| `deviceIds` | yes | Non-empty array of device codes, slugs, or numeric ids. |
| `binFile` | yes | Path to the firmware binary. |
| `coverFile` | no | Path to a cover image. |
| `sourceUrl` | no | Project or source-code URL. |
| `versionDescription` | no | Markdown; only sent when present. |
| `visibility` | no | `PUBLIC` or `PRIVATE`; defaults to `PRIVATE`. |

### Updating firmware public data

The name, description, categories, and supported devices are shared by every
version of a firmware. Write them in a JSON manifest and run:

```bash
m5burner firmware update ./firmware-update.json
```

```json
{
  "firmwareId": "1897200000000003462",
  "firmwareName": "Crystal firmware for CARDPUTER (ADV/v1.1)",
  "firmwareDescription": "Multifunctional firmware for pentesting and everyday use.",
  "categoryIds": ["CODEX_TOOLS", "SECURITY_RESEARCH"],
  "deviceIds": ["CARDPUTER", "cardputer-adv"]
}
```

New values overwrite old ones. Fields omitted from the manifest are left
unchanged. `categoryIds` and `deviceIds` overwrite the whole list, so include
all values you want to keep. `firmwareDescription` is Markdown, and an empty
string clears it.

| Field | Required | Notes |
| - | - | - |
| `firmwareId` | yes | Numeric id as a string. |
| `firmwareName` | no | New firmware name. |
| `firmwareDescription` | no | Markdown shared by all versions. |
| `categoryIds` | no | Non-empty array of category codes or numeric ids; replaces the list. |
| `deviceIds` | no | Non-empty array of device codes, slugs, or numeric ids; replaces the list. |

The manifest must contain `firmwareId` and at least one other field. Numeric
ids must be strings because M5Burner ids are 19-digit values and would lose
precision as JavaScript numbers.

## License

MIT © Dlazder

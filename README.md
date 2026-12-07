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
  "categoryIds": ["1897000000000000001", "2190000000000000001"],
  "deviceIds": ["1897100000000000020"],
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
| `categoryIds` | yes | Non-empty array of numeric ids as strings. |
| `deviceIds` | yes | Non-empty array of numeric ids as strings. |
| `binFile` | yes | Path to the firmware binary. |
| `coverFile` | no | Path to a cover image. |
| `sourceUrl` | no | Project or source-code URL. |
| `versionDescription` | no | Markdown; only sent when present. |
| `visibility` | no | `PUBLIC` or `PRIVATE`; defaults to `PRIVATE`. |

Ids must be strings because M5Burner ids are 19-digit values and would lose
precision as JavaScript numbers.

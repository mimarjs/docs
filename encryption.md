# Encryption

`crypt` encrypts values with the application key, `APP_KEY`, so that only this application can read them back. It can also sign text, so that the application can tell later whether the text was changed. Encryption is AES-256-GCM. A payload that was altered, or made with another key, never decrypts to something wrong: it throws. The framework already uses the key for its cookies, sessions, signed URLs and pagination cursors. `crypt` is for your own values.

```ts
import { crypt, DecryptError } from 'mimarjs/crypt'

const payload = crypt.encrypt({ userId: 7, plan: 'pro' })      // a URL-safe string
const value = crypt.decrypt<{ userId: number; plan: string }>(payload)

try {
    crypt.decryptString('not a payload')
} catch (error) {
    if (!(error instanceof DecryptError)) throw error
}

const signature = crypt.sign('invoice:42')
crypt.verify('invoice:42', signature) // true
```

## The key

`npx mimar key:generate` writes a new key into `.env`: `APP_KEY=base64:` followed by 32 random bytes. `--show` prints a key instead of writing it, and `--force` replaces an existing one. Keep the key secret, keep it the same across every server of one application, and never commit it. An application without a valid key does not start: the startup check names the command to run.

## Encrypting

| Function | Takes | Returns |
| --- | --- | --- |
| `crypt.encrypt(value)` | Any JSON value | A payload |
| `crypt.decrypt<T>(payload)` | A payload from `encrypt` | The value |
| `crypt.encryptString(text)` | A string | A payload |
| `crypt.decryptString(payload)` | A payload from `encryptString` | The string |

Each payload is encrypted with a key of its own, derived from the application key and a random salt, and with a random nonce, so encrypting one value twice gives two different payloads. Payloads are base64url, safe in URLs, cookies and form fields. A value that was not encrypted with this application's key, or that was changed by even one character, throws `DecryptError`. A signature verifies only exactly as `sign()` wrote it.

## Encrypted columns

A model column declared `column.encrypted<T>()` is encrypted when a row is written and decrypted when it is read. The column holds the payload: give it a `text` column in its table.

```ts
import { column, Model } from 'mimarjs/model'

export class Integration extends Model('integrations', {
    id: column.id(),
    service: column.string(),
    credentials: column.encrypted<{ clientId: string; secret: string }>(),
    ...column.timestamps(),
}) {}
```

An encrypted column is hidden, so it never reaches JSON. It cannot be searched or compared: `where('credentials', …)`, `unique()` and `exists()` cannot match a payload. For a value you need to look up by, such as an API token, store a hash of it. See the token recipe in [Authentication](authentication.md#api-tokens).

## Signing

`crypt.sign(text)` gives an HMAC-SHA256 signature. `crypt.verify(text, signature)` checks it in constant time. A signature says that the application made the text, and it hides nothing: use it when the text may be read but must not be changed. Links are signed with `signedRoute()` and `temporarySignedRoute()` from [routing](routing.md), which use the same key.

## One key, many uses

The framework never uses `APP_KEY` itself. Each use gets its own key, derived from it with HKDF, and a value made for one use cannot be read as another. A session cookie cannot be passed off as an encrypted model column, and a pagination cursor cannot be passed off as a signed link. `crypt` uses its own derived key too. For values of your own that must stay apart, ask for an encrypter with a purpose:

```ts
import { resolve } from 'mimarjs'
import { Encrypter } from 'mimarjs/crypt'

export function inviteCode(team: number, role: string): string {
    return resolve(Encrypter).forPurpose('invites').encrypt({ team, role })
}

/** The invite a code holds. A payload from crypt.encrypt(), or from any other purpose, throws DecryptError. */
export function readInvite(code: string): { team: number; role: string } {
    return resolve(Encrypter).forPurpose('invites').decrypt(code)
}
```

## Rotating the key

Put the new key in `APP_KEY` and the old one in `APP_PREVIOUS_KEYS`:

```bash
APP_KEY=base64:new…
APP_PREVIOUS_KEYS=base64:old…
```

New values are encrypted and signed with the new key. Values made with an old key still decrypt and verify: each payload names the key it was made with, so decrypting does not try them all. Sessions, cookies and encrypted columns keep working while they move over. An encrypted column moves when its row is next written. When nothing made with the old key is left, remove it from `APP_PREVIOUS_KEYS`. A key that leaked must go at once, which signs every user out.

Because each value gets its own key, there is no limit on how many values one `APP_KEY` may encrypt. Rotating the key from time to time is still good practice, and so is rotating it at once when it may have leaked. Rotating through `APP_PREVIOUS_KEYS` signs no one out: a cookie made with the old key is encrypted with the new one the next time it is sent.

## Reference

| Function | Does |
| --- | --- |
| `crypt.encrypt(value)`, `crypt.decrypt(payload)` | Encrypts and decrypts a JSON value |
| `crypt.encryptString(text)`, `crypt.decryptString(payload)` | The same for a string |
| `crypt.sign(text)`, `crypt.verify(text, signature)` | Signs text; checks a signature |
| `resolve(Encrypter).forPurpose(name)` | An encrypter whose values no other purpose can read |
| `resolve(Encrypter).isCurrent(payload)` | Whether a payload that already decrypted was made with the current key in the current format; one that is not can be encrypted again. It does not check the payload: decrypt it first |
| `generateKey()` | A new key, as `key:generate` writes it |
| `parseKey(text, variable?)` | Reads an `APP_KEY` value (`base64:` and 32 bytes) into its bytes. Throws `E_INVALID_APP_KEY`, naming `variable` (default `APP_KEY`), when it is not one. For a tool that checks a key; the framework uses it at startup |
| `DecryptError` | A payload that was altered, or made with another key |
| `MissingKeyError` | `APP_KEY` is not set |

## Coming from Laravel

`Crypt::encrypt($value)` is `crypt.encrypt(value)`, and `Crypt::encryptString()` is `crypt.encryptString()`. `DecryptException` is `DecryptError`, the `encrypted` cast is `column.encrypted<T>()`, and `APP_PREVIOUS_KEYS` works as it does in Laravel. Values are JSON, never PHP-serialized objects. Payloads differ from Laravel's: Mimar cannot read values that Laravel encrypted, and Laravel cannot read Mimar's.

## What it does not do

- **No key management service.** The key comes from the environment. To keep it in a vault, load it into `APP_KEY` before the application starts.
- **No public-key encryption or signatures.** For those, use `node:crypto`.

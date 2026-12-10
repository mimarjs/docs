# Hashing

Passwords are stored as Argon2id hashes. A hash can be checked against a password but never turned back into one. Usually you do not call the hasher at all. `v.password()` gives a handler the password as a `Password`, the `password()` column hashes it when the row is written, and `auth.attempt()` checks it. `hash` is there for the times you need it yourself.

```ts
import { auth } from 'mimarjs/auth'
import { hash, Password, type PasswordHash } from 'mimarjs/hash'
import { type HttpRequest, json } from 'mimarjs/http'
import { authenticated, input, v, ValidationError } from 'mimarjs/validation'

const DeleteAccount = input({ password: v.password().required().min(1) }).authorize(authenticated)

export async function destroy(request: HttpRequest) {
    const form = await request.validate(DeleteAccount)
    const user = auth.userOrFail()
    if (!(await hash.check(form.password, user.password))) {
        throw ValidationError.withMessages({ password: 'The password is incorrect.' })
    }
    await auth.logout()
    await user.delete()
    return json({ deleted: true })
}

export async function makeHash(text: string): Promise<PasswordHash> {
    return hash.make(new Password(text))
}
```

## Password

A `Password` holds the text of a password, and it is hard to leak. `String(password)`, `JSON.stringify(password)` and `console.log(password)` all give `[Password]`. `password.expose()` gives the text, which is the one call to look for in a security review.

| Where | What you get |
| --- | --- |
| `v.password()` in an input | A `Password`, at least 8 characters or the application's [password defaults](validation.md#password-defaults); `.min(1)` for a sign-in form |
| A `password()` column, read | A `PasswordHash`: the stored string, typed so it is not mistaken for a password |
| A `password()` column, written | Takes a `Password`, hashed before the row is written, or a `PasswordHash`, stored as it is. A plain string is refused, so no password is stored as typed |
| `new Password(text)` | A `Password` from text you hold, in a seeder or a command |

The column is hidden, so a model turned into JSON never contains it. A form that fails validation never flashes a password field back into the session.

`v.password()` takes the rules for a new password: `min(n)`, `letters()`, `mixedCase()`, `numbers()`, `symbols()` and `confirmed()`. `confirmed()` compares with the field `passwordConfirmation`. Until a rule sets its own strength with one of the first five, it checks the application's [password defaults](validation.md#password-defaults).

## Cost

`HASH_COST` chooses how much memory and time each hash takes:

| `HASH_COST` | Memory | Passes | For |
| --- | --- | --- | --- |
| `low` | 1 MiB | 1 | Tests only |
| `standard` | 64 MiB | 3 | Most applications (the default) |
| `high` | 256 MiB | 4 | Servers with memory to spare, for passwords worth the extra cost |

A higher cost makes stolen hashes slower to crack, and signing in slower too. `low` is for tests, where every user the factories create is hashed. With `APP_ENV=production` it is a startup warning.

When you change the cost, stored hashes keep working: each hash records the parameters it was made with. `auth.attempt()` hashes a user's password again with the new cost the next time they sign in. `hash.needsRehash(hashed)` tells your own code the same. `hash.check()` refuses a stored hash with parameters out of range (more than 1 GiB of memory, more than 16 passes or lanes, a salt shorter than 8 bytes or a hash shorter than 16) with `E_INVALID_HASH`, so one altered row cannot make a sign-in exhaust the server.

## Reference

| Function | Does |
| --- | --- |
| `hash.make(password)` | A new `PasswordHash`, with a random salt |
| `hash.check(password, hashed)` | Whether the password matches, in constant time. A stored value that is not an Argon2 hash (empty, a placeholder, a bcrypt hash) throws `E_INVALID_HASH` instead of answering false; `auth.attempt()` treats such an account as one without a password. A `null` hash, a user who has no password, is false after the same work |
| `hash.needsRehash(hashed)` | Whether the hash was made with another cost or algorithm |
| `new Password(text)`, `password.expose()` | Wraps text; gives it back |
| `Hasher` | The class behind `hash`, from the container: `app.resolve(Hasher)` |
| `hashPresets` | The `HashParameters` of each cost: `hashPresets.standard` is `{ memory: 65536, passes: 3, parallelism: 1 }` |

| Type | Describes |
| --- | --- |
| `HashParameters` | The cost of one hash: `memory` in KiB, `passes` and `parallelism` |

`hash` uses the application of the current request or command. In a test, `app.swap(Hasher, new Hasher('low'))` replaces it.

## Coming from Laravel

`Hash::make($text)` is `hash.make(new Password(text))`, `Hash::check()` is `hash.check()`, and `Hash::needsRehash()` is `hash.needsRehash()`. The `hashed` cast is the `password()` column. Mimar's default is Argon2id, Laravel's is bcrypt, and `HASH_COST` replaces `BCRYPT_ROUNDS` and the `config/hashing.php` options.

## What it does not do

- **Bcrypt hashes are not read.** An application moving from Laravel with bcrypt hashes cannot check them yet, so its users would need to reset their passwords.
- **There is no general-purpose hashing here.** For checksums and identifiers use `node:crypto` (`createHash('sha256')`). For values you need back, see [Encryption](encryption.md).

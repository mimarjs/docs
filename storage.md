# File storage

Storage keeps the files your application makes and receives: uploaded avatars, generated reports, exports. Each place files live is a disk: a folder on this machine, or a bucket on Amazon S3 or an S3-compatible service. Your code reads and writes the same way whichever disk it uses, so moving from a folder to a bucket is a setting, not a rewrite.

```ts
import { type HttpRequest, json } from 'mimarjs/http'
import { storage } from 'mimarjs/storage'
import { anyone, input, v } from 'mimarjs/validation'

export const UpdateAvatar = input({ avatar: v.file().required().image().maxSize('2mb') }).authorize(anyone)

export async function update(request: HttpRequest) {
    const { avatar } = await request.validate(UpdateAvatar)
    const path = await avatar.store('avatars', { disk: 'public' })
    return json({ path, url: storage.disk('public').url(path) })
}
```

`avatar.store()` gives the file a new random name with the extension of its detected type, and returns its path on the disk: `avatars/2f1c…e9.png`. Keep the path in your database; the URL follows from it.

## Disks

| Disk | Keeps files in | Over HTTP |
| --- | --- | --- |
| `local` | `storage/app/private` | Never in the open. A temporary URL lets someone read one file for a while. The default disk. |
| `public` | `storage/app/public` | Anyone can read them at `/storage/…`, which the application serves. |
| `s3` | the bucket `AWS_BUCKET` | As the bucket allows; temporary URLs are presigned by S3. |

`storage` uses the default disk, set by `FILESYSTEM_DISK`. `storage.disk('public')` gives another disk, with the same methods:

```ts
import { storage } from 'mimarjs/storage'

export async function archive(month: string, csv: string) {
    await storage.put(`reports/${month}.csv`, csv)
    await storage.disk('s3').put(`archive/reports/${month}.csv`, csv)
}
```

Keep files people may see on `public`, and everything else (invoices, exports, documents) on `local` or `s3`.

## Writing files

`put(path, contents)` writes a file and replaces one that is there. Contents are text, bytes (`Uint8Array`), a `Blob` or a stream. `put` returns nothing and throws when the file cannot be written; a reader never sees a file half written, because the local disk writes a temporary file and renames it into place.

| Call | Does |
| --- | --- |
| `put(path, contents, { contentType? })` | Writes a file. The type defaults to the one the path's extension names. |
| `writeStream(path, stream)` | Writes a stream as it arrives, in constant memory |
| `putFile(folder, file)` | Stores an uploaded file, or a file on this machine given by its path, under a new random name; returns the path |
| `putFileAs(folder, file, name)` | The same, under a name you choose |
| `copy(from, to)`, `move(from, to)` | Copies or moves a file, replacing `to`. `FileNotFoundError` when `from` is missing. |
| `delete(path)`, `delete([paths])` | Removes files. A missing file is not an error. |

An uploaded file stores itself: `await avatar.store('avatars', { disk: 'public' })`, or `await avatar.storeAs('avatars', `${user.id}.png`)` to choose the name. Never build a name from `avatar.name`, which the visitor chose.

Large files stream. A file written from a stream never sits in memory whole: the local disk pipes it to the file, and S3 receives it in parts of 8 MB.

```ts
import { storage } from 'mimarjs/storage'

export async function saveExport(rows: AsyncIterable<string>) {
    const lines = ReadableStream.from(rows).pipeThrough(new TextEncoderStream())
    await storage.writeStream('exports/orders.csv', lines)
}
```

## Reading files

| Call | Gives |
| --- | --- |
| `get(path)` | The bytes, or `null` when there is no such file |
| `getOrFail(path)` | The bytes, or throws `FileNotFoundError`, which answers 404 |
| `text(path)`, `json<T>(path)` | The file as text, or parsed as JSON; `null` when missing |
| `readStream(path, range?)` | The file as it arrives (or the bytes from `start` to `end`), or `null` |
| `exists(path)`, `missing(path)` | Whether the file is there |
| `size(path)`, `lastModified(path)`, `mimeType(path)` | Its size in bytes, when it was written (a `Temporal.Instant`), its type. Throw `FileNotFoundError` for a missing file. |
| `path(path)` | Its place on this machine, for a library that needs one. Local disks only. |

## Folders

| Call | Gives or does |
| --- | --- |
| `files(folder?)`, `allFiles(folder?)` | The files directly in a folder, or everywhere below it, as paths from the disk's root |
| `directories(folder?)`, `allDirectories(folder?)` | The folders in it, or everywhere below it |
| `makeDirectory(path)` | Makes a folder. S3 has no folders, so there it writes an empty marker. |
| `deleteDirectory(path)` | Removes a folder and everything in it. The disk's root (`''` or `.`) is refused with `E_STORAGE_PATH`, so a folder name that comes out empty cannot empty the disk |

Without a folder, these list the disk's root. Lists are sorted.

## Paths

A path is relative to the disk's root and separates folders with `/`: `avatars/2026/me.png`. A path that could leave the root, or a name Windows would not store as written, is refused with `UnsafePathError` before any disk sees it:

| Refused | Because |
| --- | --- |
| `../secret`, `a/../../b` | A `..` segment |
| `/etc/passwd`, `C:/x`, `./c:x` | An absolute path or a drive letter |
| `a\b` | A backslash; use `/` |
| a NUL, a line break or another control character | No file name needs one |
| more than 1024 bytes | S3's limit |
| `aux.txt`, `CON`, `com1.log`, `lpt0`, `nul:` | A name Windows keeps for a device (CON, PRN, AUX, NUL, CONIN$, CONOUT$, COM0 to COM9, LPT0 to LPT9), in any case, alone or followed by an extension or a colon |
| `draft.`, `notes /a.txt` | A name ending in a dot or a space, which Windows drops |

The last two are refused on every system, not only on Windows, so an application behaves the same on every host.

On a local disk, a symbolic link inside the disk that leads outside it is refused too, for every operation. Paths are never URL-decoded: `%2e%2e` is a folder of that name. A local disk checks a path, then opens the file, in two steps: whoever can create links inside the disk's folder while the application runs could slip one in between, so keep the folder writable by the application alone.

## Serving files

The `public` disk's files are served at `/storage/…`: `storage/app/public/avatars/me.png` is `/storage/avatars/me.png`, with a cache header. `url(path)` gives the full URL, from `APP_URL`. There is no link to make: the application serves the folder itself.

To send a file from any disk from your own handler, return `response(path)`, which shows it, or `download(path, name?)`, which downloads it:

```ts
import type { HttpRequest } from 'mimarjs/http'
import { storage } from 'mimarjs/storage'

export function show(request: HttpRequest<{ invoice: string }>) {
    return storage.download(`invoices/${request.param('invoice')}.pdf`, 'invoice.pdf')
}
```

Both stream the file, answer a `Range` request with the part asked for (so video and audio can seek), and answer 404 when the file is missing. A page, an SVG or any other XML type (`text/xml`, `application/atom+xml`…) from a disk is sent sandboxed (`Content-Security-Policy: sandbox`), so a file someone uploaded cannot run script as your site.

### Temporary URLs

A temporary URL lets someone read one private file until it expires, without your application checking who they are:

```ts
import { storage } from 'mimarjs/storage'

export async function shareInvoice(path: string) {
    return storage.temporaryUrl(path, '15 minutes', { download: 'invoice.pdf' })
}
```

On S3 the URL is presigned by S3, and works for up to 7 days. On a local disk it is a URL of your application, `/_storage/local/…?expires=…&signature=…`, signed with `APP_KEY`; a URL that is changed, or has expired, answers 403.

To let a browser upload a large file straight to S3, without passing it through your application, give it an upload URL:

```ts
import { type HttpRequest, json } from 'mimarjs/http'
import { storage } from 'mimarjs/storage'

export async function uploadUrl(_request: HttpRequest) {
    const path = `videos/${crypto.randomUUID()}.mp4`
    const { url, headers } = await storage.disk('s3').temporaryUploadUrl(path, '10 minutes', { contentType: 'video/mp4' })
    return json({ path, url, headers })
}
```

The browser then sends `PUT url` with those headers and the file as the body. S3 refuses another content type, and the URL after it expires. The type is pinned only when you give `contentType`; without it the uploader chooses the type. S3 cannot limit the size of an upload to a presigned URL.

## Amazon S3 and compatible services

The `s3` disk is set from the environment:

| Variable | Is |
| --- | --- |
| `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_SESSION_TOKEN` | The credentials |
| `AWS_DEFAULT_REGION` | The region, `us-east-1` unless you say |
| `AWS_BUCKET` | The bucket |
| `AWS_URL` | Where the files are read publicly, such as a CDN in front of the bucket |
| `AWS_ENDPOINT` | An S3-compatible service's URL: Cloudflare R2, MinIO, DigitalOcean Spaces… |
| `AWS_USE_PATH_STYLE_ENDPOINT` | `true` to put the bucket in the path, as MinIO and most compatible services need |

With `FILESYSTEM_DISK=s3`, the application does not start without a bucket and credentials, and says which setting is missing. The disk talks to S3 with `fetch`: there is no AWS SDK to install.

## More disks

Add a disk, or change one, in `config/storage.ts`:

```ts
import { defineConfig } from 'mimarjs'

export default defineConfig('storage', (storage, env) => {
    storage.disks.documents = { driver: 'local', root: '/mnt/documents', serve: 'signed' }
    storage.disks.backups = {
        driver: 's3',
        bucket: env.string('BACKUP_BUCKET', 'acme-backups'),
        region: 'eu-west-1',
        key: env.string('AWS_ACCESS_KEY_ID') || null,
        secret: env.string('AWS_SECRET_ACCESS_KEY') || null,
        root: 'nightly',
    }
})
```

| Setting | Is |
| --- | --- |
| `driver` | `local`, `s3`, or a driver you register |
| `root` | A local disk's folder (from the application's folder unless absolute), or a folder inside the bucket |
| `url` | Where the files are read publicly, for `url()` |
| `serve` | A local disk's files over HTTP: `'public'` at the path of `url`, `'signed'` through temporary URLs only, `false` never |
| `bucket`, `region`, `key`, `secret`, `token`, `endpoint`, `usePathStyleEndpoint` | An `s3` disk's settings |

## Your own driver

A driver implements `DiskDriver` (`put`, `read`, `stat`, `delete`, `copy`, `move`, `list`, `makeDirectory`, `deleteDirectory`, `url`, and optionally `temporaryUrl`, `temporaryUploadUrl` and `localPath`) and is registered by a provider. Paths reach a driver already checked:

```ts
import { defineProvider } from 'mimarjs'
import { MemoryDisk } from 'mimarjs/storage'

export const ScratchDiskProvider = defineProvider({
    name: 'scratch-disk',
    config(config) {
        config.storage.disks.scratch = { driver: 'memory' }
    },
    register(app) {
        app.storage().extend('memory', (context) => new MemoryDisk({ clock: context.clock }))
    },
})
```

`testDiskDriver(name, factory)` from `mimarjs/testing/conformance` runs the tests every built-in driver passes against yours.

## Watching storage

Each operation is published on the `mimar:storage.operation` tracing channel, with the `disk`, the `operation` (`put`, `get`, `list`…) and the `path`.

## Testing

`storage.fake(name?)` replaces a disk (the default one unless you name it) with an empty one in memory for the rest of the test. The code under test reads and writes as usual, and nothing touches the real folder or bucket. A fake's temporary URLs, even for `s3`, are URLs of your application that the test can read with `app.get()`; a fake gives no upload URLs.

```ts
import { fakeFile } from 'mimarjs/testing'
import { storage } from 'mimarjs/storage'
import { test } from 'app/tests/setup'

test('an avatar is stored on the public disk', async (app) => {
    const disk = storage.fake('public')

    const response = await app.post('/profile/avatar', { multipart: { avatar: fakeFile.image('me.png', 200, 200) } })

    const { path } = response.assertOk().json<{ path: string }>()
    disk.assertExists(path).assertCount('avatars', 1)
})
```

| Assertion | Fails unless |
| --- | --- |
| `assertExists(path, contents?)` | The file (or each of a list) is there, holding `contents` when given |
| `assertMissing(path)` | The file (or each of a list) is not there |
| `assertCount(folder, n, recursive?)` | The folder holds `n` files |
| `assertDirectoryEmpty(folder?)` | The folder holds nothing |

## What it does not do

- Files have no visibility of their own: a disk is public or private as a whole. On S3, make the bucket or a CDN public, not each file.
- It does not resize or convert images. Read the file with `readStream()` and hand it to a library such as `sharp`.
- Responses do not answer `If-Modified-Since` or `ETag` with 304, and answer a request for several ranges with the whole file.
- A local disk cannot give an upload URL; only S3 can.
- S3 requests are not retried. A failed request rejects with `StorageError`, which names the disk, the file and S3's error code.

## Reference

From `mimarjs/storage`:

| Name | What it does |
| --- | --- |
| `storage` | The default disk, with `storage.disk(name)`, `storage.fake()` and the methods of every disk |
| `Disk` | A disk, as `storage.disk('public')` returns it: all the calls in this guide. An application does not construct one. |
| `LocalDisk`, `S3Disk`, `MemoryDisk` | For a driver package or a test: the drivers behind the `local`, `s3` and `memory` disks. `new LocalDisk({ root })` gives a driver for a folder, to hand to `new Disk(…)` in your own code. |
| `FakeDisk` | The in-memory disk `storage.fake()` returns, with the assertions of [Testing](#testing) |
| `StorageManager` | The framework uses it: it holds an application's disks and drivers. A provider registers a driver with `app.storage().extend()`, not through the manager. |
| `DiskUploadedFileStore` | The framework uses it: it makes `file.store()` of an uploaded file write to a disk |
| `UnknownDiskError` | Thrown when `storage.disk()` is given a name `config/storage.ts` does not list |
| `parseRange(header, size)` | For a driver package or a handler of your own: reads a `Range` header into `{ start, end }`, `'unsatisfiable'`, or `null` for the whole file. `response()` and `download()` use it. |
| `mimeTypeOf(path)` | The content type for a path's extension, `application/octet-stream` when unknown |
| `filePath(path)`, `directoryPath(path)`, `joinPath(directory, name)` | Check a path as the disks do and return it tidied (`.` segments and repeated slashes dropped). They throw `UnsafePathError` for the paths in [Paths](#paths); for a driver package, which receives checked paths and rarely needs them. |
| `storageOperationChannel` | The tracing channel of [Watching storage](#watching-storage), as a value |

| Type | Describes |
| --- | --- |
| `DiskOptions`, `LocalDiskOptions`, `S3DiskOptions` | What the constructors of `Disk`, `LocalDisk` and `S3Disk` take |
| `StorageManagerOptions` | What `StorageManager` is built from: the framework does it |
| `FileContents` | What `put()` accepts: text, bytes, a `Blob` or a stream |
| `PutOptions` | The options of `put()`, `putFile()` and the other writes: `contentType` |
| `FileResponseOptions` | The options of `response()`: `download` and `headers` |
| `StorageOperationEvent` | What the tracing channel publishes: `disk`, `operation` and `path` |

## Coming from Laravel

`Storage::put()` is `storage.put()`, and `Storage::disk('s3')` is `storage.disk('s3')`. Every call that touches a file is awaited. `put` throws instead of returning false, and `get` returns `null` for a missing file instead of throwing. The public disk needs no `storage:link`: the application serves it. `$file->store('avatars', 'public')` is `file.store('avatars', { disk: 'public' })`. The local disk's temporary URLs work as Laravel's with `serve` set, and `Storage::fake()` is `storage.fake()`, with the same assertions. There are no per-file visibility settings and no `Storage::build()`. Laravel's `Storage::deleteDirectory('')` empties the whole disk; Mimar refuses it.

# File uploads

A file arrives with a `multipart/form-data` request and is validated like any other field. The validated value is an `UploadedFile`, already on disk in a temporary folder.

```ts
import { type HttpRequest, json } from 'mimarjs/http'
import { anyone, input, v } from 'mimarjs/validation'

export const UpdateAvatar = input({
    avatar: v.file().required().image().maxSize('2mb').dimensions({ maxWidth: 4000, maxHeight: 4000 }),
}).authorize(anyone)

export async function update(request: HttpRequest) {
    const { avatar } = await request.validate(UpdateAvatar)
    const path = await avatar.store('avatars', { disk: 'public' })
    return json({ path, size: avatar.size, type: avatar.mimeType })
}
```

The form needs `enctype="multipart/form-data"`.

## Keeping a file

`file.store(folder, { disk? })` stores the file on a disk under a new random name, with the extension of its detected type, and gives its path: `avatars/2f1c…e9.png`. `file.storeAs(folder, name, { disk? })` stores it under a name you choose. Without `disk`, the file goes to the default disk. Never build a name from `file.name`, which the visitor chose. Disks, URLs and the rest are in [File storage](storage.md).

## What a file tells you

| Member | Is |
| --- | --- |
| `mimeType`, `extension` | The type detected from the file's first bytes, and its usual extension. MP4, QuickTime, M4A, 3GP, HEIC, HEIF and AVIF files share one container and are told apart by the brand it names: `video/mp4` is MP4 video only. |
| `name`, `clientMimeType` | What the browser claimed. Show the name to people if you like (control characters, line and paragraph separators, and the characters that reorder text are removed, and it is cut to 255 characters); never use either for a path or a decision. |
| `size` | Bytes |
| `path` | The temporary copy, readable by the application's user only. It is removed after the response, whatever happened. If `<tmpdir>/mimar-uploads` belongs to another user or is a link, each request uses a private folder instead. |
| `isImage()`, `dimensions()` | Whether it is an image that cannot run script (SVG counts only with `isImage({ svg: true })`), and its width and height |
| `bytes()`, `stream()` | The contents |

A process that stops in the middle of a request (killed, out of memory, cut off by a deploy) cannot remove its temporary copies. An upload clears them away: the folders in `<tmpdir>/mimar-uploads` that the framework made and in which nothing has changed for an hour. It looks at most once an hour, and a `.swept` file in the folder records when it last did; only that file's time changes, and if a link or a folder has its name, the sweep leaves it alone and does not run. A handler that keeps an upload for more than an hour without touching it should copy it somewhere first, with `file.store()`.

## Rules

| Rule | Checks |
| --- | --- |
| `v.file()` | The field is a file |
| `.maxSize('2mb')` | The largest file |
| `.mimes('application/pdf', 'image/*')` | The detected type |
| `.extensions('pdf', 'txt')` | The detected type's extension (not the file name's) |
| `.image()` | JPEG, PNG, GIF, WebP, AVIF, HEIC or HEIF, BMP or ICO |
| `.image({ svg: true })` | Those, and SVG |
| `.dimensions({ minWidth, maxWidth, minHeight, maxHeight, width, height })` | An image's size |

A file renamed to `photo.png` is still refused by `.image()`: the check reads the bytes. SVG is left out unless you ask for it, because an SVG is a document that runs script when it is opened on its own: an avatar on the `public` disk, served by your web server or a bucket from your domain, could run script as your site. Take SVG only for files you serve from another domain or as downloads.

## Limits

Files stream to disk as they arrive, so a large upload does not fill memory, and the request stops the moment it passes a limit: the answer, 413, goes out at once, and the connection is closed, so the rest of the upload is never read. A malformed part stops it the same way, with 400. The defaults are 16 MB of files in total and 20 files per request. The fields of a multipart form, names and values together, count against the route's `body` limit, as an urlencoded form does; files count against `uploads`. Change them for a route:

<!-- snippet -->
```ts
route.post('/videos', videos.store).limits({ uploads: '2gb', files: 1 }).timeout('10 minutes')
```

## Testing

<!-- snippet -->
```ts
import { fakeFile } from 'mimarjs/testing'

await app.post('/avatar', { multipart: { avatar: fakeFile.image('me.png', 640, 480) } })
await app.post('/avatar', { multipart: { avatar: fakeFile.text('notes.txt', 'hello') } })   // assertInvalid('avatar')
```

`fakeFile.create(name, size, claimedType?)` makes a file of any size.

## Coming from Laravel

The same rules (`image`, `mimes`, `extensions`, `max` as `maxSize`, `dimensions`; `image` leaves SVG out unless asked, as Laravel's does since version 12, and `image:allow_svg` is `.image({ svg: true })`), but types always come from the file's contents, as Laravel's `mimes` does, and `$file->store('avatars', 'public')` is `file.store('avatars', { disk: 'public' })`.

# Legacy Frontend

このディレクトリ配下は、Skyshare v1.X.X のフロントエンドのコードです。  
移行のために残置しますが、今後の開発は v2.X.X のコードに追従します。

# Build Frontend

## Setup

Setup node_modules:

```sh
docker run --rm -v $PWD:/src -w /src -u `id -u`:`id -g` -p 80:4321 -it node:18.17.1 npm install
```

Into node container:

```sh
docker run --rm -v $PWD:/src -w /src -u `id -u`:`id -g` -p 80:4321 -it node:18.17.1 /bin/bash
```

setup .env:

```sh
PUBLIC_OGP_EXTRACTOR_API="https://ogpextractor.example.com" # OGP抽出サービス(v2と共通)
PUBLIC_V2_BACKEND_ENDPOINT="" # v2 backend(skyshare v2, /v2/*)のオリジン。本番は空文字(同一オリジン配信)前提
```

## v2バックエンドとの連携について

v1は画面だけを持ち、ログインから投稿までの処理はv2バックエンド
(このリポジトリのルートにある Astro/Cloudflare Workers 実装)のAPIを呼び出す。
呼び出しは `src/lib/v2BackendAPI/` にまとめている。

| 操作           | 呼び出すAPI                                     |
| -------------- | ----------------------------------------------- |
| ログイン       | `POST /v2/bsky/session/`                        |
| ログインの再開 | `GET /v2/bsky/session/`(有効なアカウントを使う) |
| ログアウト     | `DELETE /v2/bsky/session/{did}/`                |
| 投稿           | `POST /v2/entry/`                               |

- v2はログイン状態を `HttpOnly; SameSite=Strict` の Cookie で保持する。v1はトークンを持たず、
  **ログイン状態はv2と共通**になる。このため、v1とv2は同一オリジンで配信する必要がある
  (例: v2が `https://skyshare.nekono.dev/`、v1が `https://skyshare.nekono.dev/legacy/`)。
- 別のタブのv2でアカウントが切り替わることがあるため、投稿の直前に、有効なアカウントが
  画面のアカウントと同じことを確かめる(`PostButton.tsx`)。
- 添付画像の圧縮とサムネイルの合成は、ブラウザ内で行う(`src/lib/image/`)。v2とは別のビルドのため、
  `src/lib/image/postImageProcessing/`(リポジトリのルート側)から必要な処理を複製している。
- 送信内容の形は `buildEntryFormData.ts` で組み立てる。v2の入力の形とずれると、エラーにならずに
  X用ページだけが作られなくなるため、ルート側の `tests/unit/legacy/entryFormData.test.ts` が
  v2の入力スキーマに通して検査する。
- 投稿のレコードには `version: "v1"` が付き、v2からの投稿(`"v2"`)と区別できる。
- リンクカードの情報は、v2と共通のOGP抽出サービス(`PUBLIC_OGP_EXTRACTOR_API`)から取得する(`lib/getOgp.ts`)。
- Firebase Functionsバックエンド(`_legacy/backend`)は、v1の画面からは呼び出さない。

## Debug

```sh
# astro develop server
npm run dev
```

### How to fix `UnhandledRejection`

when error occurd while develop code

```log
22:39:52 [ERROR] [UnhandledRejection] Astro detected an unhandled rejection. Here's the stack trace:
Error: ENOSPC: System limit for number of file watchers reached, watch '/home/ubuntu/git/skyshare/astro/tests/detectFacets.test.ts'
    at FSWatcher.<computed> (node:internal/fs/watchers:247:19)
    at Object.watch (node:fs:2473:36)
    at createFsWatchInstance (file:///home/ubuntu/git/skyshare/astro/node_modules/vite/dist/node/chunks/dep-jvB8WLp9.js:44166:17)
    at setFsWatchListener (file:///home/ubuntu/git/skyshare/astro/node_modules/vite/dist/node/chunks/dep-jvB8WLp9.js:44213:15)
    at NodeFsHandler._watchWithNodeFs (file:///home/ubuntu/git/skyshare/astro/node_modules/vite/dist/node/chunks/dep-jvB8WLp9.js:44368:14)
    at NodeFsHandler._handleFile (file:///home/ubuntu/git/skyshare/astro/node_modules/vite/dist/node/chunks/dep-jvB8WLp9.js:44432:23)
    at NodeFsHandler._addToNodeFs (file:///home/ubuntu/git/skyshare/astro/node_modules/vite/dist/node/chunks/dep-jvB8WLp9.js:44674:21)
  Hint:
    Make sure your promises all have an `await` or a `.catch()` handler.
  Error reference:
    https://docs.astro.build/en/reference/errors/unhandled-rejection/
  Stack trace:
    at FSWatcher.<computed> (node:internal/fs/watchers:247:19)
    [...] See full stack trace in the browser, or rerun with --verbose.
```

Setup `sysctl.conf`  
https://code.visualstudio.com/docs/setup/linux#_visual-studio-code-is-unable-to-watch-for-file-changes-in-this-large-workspace-error-enospc

```
fs.inotify.max_user_watches=524288
```

And reload sysctl `sudo sysctl -p`

## Deploy

This application works as SSR mode in cloudflare, no support by SSG.

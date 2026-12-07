# Structure: lib（業務の判断）

`src/lib/<領域>/` は業務の判断（検証・状態遷移・外部の呼び出し）を置き、`src/pages/` と `src/components/` の両方から使う。

- `platform/` は複数の領域が使う Cloudflare の型と宣言。特定の機能に属さない共有の型はここに置く。
- `api/schema/` は endpoint の入出力スキーマで、`src/pages/` の経路と同じ階層にする（`api/schema/v2/feedback/post.ts`）。

## 領域の一覧

`src/lib/` の領域（`lib/<領域>` の形で書く）は、基盤と業務の二つの層に分ける。依存は業務 → 基盤の一方向だけ（規則 `libLayer`）。対応表は `scripts/architecture/lib-layers.ts` にあり、下の表と一致させる。

### 層の表

| 層   | 領域               | 役割                                                                                    |
| ---- | ------------------ | --------------------------------------------------------------------------------------- |
| 基盤 | `lib/api`          | API の契約（`schema/`・`contract/`）。業務を参照せず、業務が `api/contract/` を参照する |
| 基盤 | `lib/atproto`      | Bluesky のレコードの組み立てと読み取り                                                  |
| 基盤 | `lib/codegen`      | 生成物が import する fetch と form-data                                                 |
| 基盤 | `lib/i18n`         | 表示言語の判断と辞書                                                                    |
| 基盤 | `lib/image`        | 画像の上限・処理・配置                                                                  |
| 基盤 | `lib/oauth`        | OAuth・トークン・DPoP                                                                   |
| 基盤 | `lib/platform`     | Cloudflare の型と宣言、endpoint                                                         |
| 基盤 | `lib/session`      | セッションの保持と更新                                                                  |
| 基盤 | `lib/site`         | ビルド情報・サイト設定・ポリシーの文面                                                  |
| 基盤 | `lib/video`        | 動画の判断                                                                              |
| 業務 | `lib/entry`        | Entry の作成・更新・削除（旧 pageDB の取得と削除を含む）                                |
| 業務 | `lib/feedback`     | 不具合の報告と機能の提案                                                                |
| 業務 | `lib/guestMode.ts` | ゲストモード（`lib` 直下のファイル）                                                    |
| 業務 | `lib/schedule`     | 予約投稿                                                                                |
| 業務 | `lib/settings`     | 利用者の設定                                                                            |
| 業務 | `lib/share`        | 他 SNS への共有の本文と文字数の補正                                                     |
| 業務 | `lib/survey`       | アンケート                                                                              |
| 業務 | `lib/timeline`     | スレッドのまとめ・一覧・下書きの一覧                                                    |

### 残す領域

- `lib/codegen`: 生成物と `config/orval.config.ts` がこのフォルダを参照する。移すと生成物の import 経路が変わり `npm run apigen` の差分になるため、移動しない。
- `lib/share`: 他 SNS への共有の純粋な判断（URL・本文・文字数・切り詰め・File の組み立て）をまとめる。ブラウザ側（`window.open`・`navigator.share`）は `components/share/IntentShareDialog/` の内側に置く。`lib/share` は `lib/settings` を参照しない。

## lib の領域の依存の向き

`lib` の領域どうしの依存は閉路を作らない（相互参照も長い閉路も不可）。共有の型・定数・スキーマは参照される側（下位）に置き、上位は再エクスポートで参照を保つ。型のみの import も依存として数える。

- 基盤の領域は業務の領域を import しない（規則 `libLayer`）。業務は基盤を import してよい。
-

土台になる領域ほど依存が少ない向きにする（例: `atproto` は `util`・`src/types` を参照しない）。実際の依存は import を正とし、新しい向きを加えるときは、閉路を作らず、基盤が業務を参照しないことを確かめる。

`lib` の領域は `@/env`・`@/vars`（設定）を参照してよい。`src/` 直下の `env.ts`・`middleware.ts`・`worker.ts` は組み立ての層で `lib` を参照する。領域どうしの閉路は `tests/unit/scripts/libRegionPairs.test.ts`、ファイル単位の循環は `npm run test:imports` が確かめる。

---

_規約の概要は [structure.md](structure.md)。_
_updated_at: 2026-12-07（要点だけに圧縮）_

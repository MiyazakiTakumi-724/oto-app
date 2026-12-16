# oto-app UI/UX・モーション・サウンド機能改善 設計書

## 目的・背景
Android PWA として日常利用されている音楽プレイヤー `oto` に対し、既存の分かりやすい4タブ構成・データモデル（IndexedDB / Google Drive 同期 / `localStorage`）を維持したまま、以下を実現する。
- **物理ベースの中断可能なアニメーション**：Apple *Designing Fluid Interfaces* に基づくバネ物理・運動量予測・ラバーバンディングをゼロ依存 ES モジュールとして実装し、触るたびに心地よい手触りを提供する。
- **質感と Android ネイティブ感の向上**：ジャケット連動のアンビエント背景、フロストガラス質感、カスタム触覚スライダー、ネイティブ `<dialog closedby="any">` による Android 戻るジェスチャー対応を導入する。
- **サウンド体験の品質向上と拡張**：既存の 5 バンド EQ やリバーブ・立体音響を磨き上げつつ、クリアベース・アナログ温かみ（Lo-Fi）・L/R バランス・モノラル統合・3種ビジュアライザーを追加する。

## 検討したアプローチと採用理由
1. **案A（採用）：物理モーション＋質感の全面ブラッシュアップ ＋ サウンド設定の品質向上・拡充**
   - 使い慣れた4タブ・ミニプレイヤー・再生画面の導線を壊さず、全画面の操作感・質感・音質を一段引き上げられる。
2. **案B（不採用）：モーション特化のミニマル改善**
   - 安全性は高いが、質感の単調さや再生キューの視認性、Android の戻る操作対応が残る。
3. **案C（不採用）：案A ＋ サウンドタブの大規模再設計**
   - 慣れた設定配置が大きく変わるため、現行構成を好むユーザー体験との整合で案Aをベースに整理する方針を採った。

## アーキテクチャ・変更ファイル
- `js/spring.js`（新規）：ゼロ依存の物理スプリング（`createSpring`, `stepSpring`）、運動量予測（`project`）、境界ゴム引き（`rubberband`）、`VelocityTracker`、安全な振動フィードバック（`haptic`）。
- `js/theme.js`（新規）：ジャケット画像からの主色抽出（`extractArtworkTheme`）、暗色背景向けコントラスト保証（`clampForDarkBackdrop`）、シード値によるフォールバック色生成（`hashColor`）。
- `js/fx.js`（更新）：
  - 既存機能強化：リバーブ空間4種（`studio` / `hall` / `cathedral` / `plate`）、EQ プリセット追加（`lofi`, `latenight`）、リアルタイム周波数応答計算（`eqResponseAt`）、コンプレッサー/リバーブ切替のクリック音低減、ビジュアライザー3モード（`bars` / `wave` / `orb`）＋波形取得（`readWaveform`）。
  - 新機能：クリアベース（`bassBoost`）、アナログの温かみ（`warmth`）、左右バランス（`balance`）、モノラル統合（`mono`）。
  - 既存の `localStorage` 設定（`oto.fx`）との後方互換を維持（旧 `visualizer: true` を `vizMode: 'bars'` に自動マイグレーション）。
- `index.html` / `style.css` / `js/app.js`（更新）：
  - `.topbar` と `<main>` を `#appShell` で包み、シート開閉時の奥行き縮小を `position: fixed` なタブバー／ミニプレイヤーを壊さずに実現。
  - `#actionSheet` と `#dialog` をネイティブ `<dialog closedby="any">` へ移行（`@starting-style` + `overlay` + `transition-behavior: allow-discrete`、Safari/Firefox 向けフォールバック付き）。
  - 再生画面 ↔ キューの FLIP モーフィング、カスタム触覚スライダー（ダブルタップリセット・節目ハプティクス）、スライドするセグメントインジケーター、EQ リアルタイムカーブ描画、再生中トラックの音波インジケーターを実装。
- `sw.js`（更新）：`CACHE` を `oto-v44`（`APP_VERSION = 44`）へ更新し、`js/spring.js` と `js/theme.js` を `ASSETS` に追加。

## 非対象（スコープ外）
- IndexedDB スキーマの変更
- Google Drive 同期仕様・YouTube 取り込みサーバーの変更
- PC 大画面専用の 2 ペインレイアウト化

## 検証計画
1. Node.js 組み込みテスト（`node --test tests/core.test.mjs`）により、スプリング物理・テーマ色のコントラスト保証・EQ 周波数応答と `fx.js` の状態管理を検証。
2. 構文チェック（`node --check`）を全変更 JS ファイルで実行。
3. ローカル HTTP サーバー上でモバイル（`390x844`）およびデスクトップ（`1280x800`）の描画・操作・コンソールエラーゼロ・横はみ出しゼロをブラウザで実機確認。

# speech-corpus-creation-tool

![screenshot](docs/screenshot.png)

録音の流れ（マイクON → 話し始めで録音 → 認識が合ったら自動停止 → 前後の空白をトリムして判定）:

![demo](docs/demo.gif)

Win / Mac のブラウザ（Chrome / Edge 推奨）で動作する、音声コーパス作成・収録支援 Web アプリケーションです。

## 主な機能

- **ローカルフォルダへの即時自動保存 & 途中再開**
  - Chrome / Edge の File System Access API により、録音・調整のたびに指定フォルダへ `wavs/<ID>.wav`、`metadata.csv`、`corpus-project.json` を即時書き出し。
  - 大量の原稿を数日にまたいで収録する場合でも、翌日同じフォルダにワンクリックで再接続して続きから再開できます。
  - IndexedDB による自動バックアップおよび ZIP 一括エクスポートにも対応。
- **非圧縮 16-bit PCM WAV 録音 & 発話前後の空白自動調整**
  - Web Audio API（AudioWorklet）で劣化のない生 PCM を収録し、16kHz / 22.05kHz / 24kHz / 44.1kHz / 48kHz の WAV に変換。
  - 発話区間を自動検出し、発話前後の空白（ms）をスライダーで自在に設定・リアルタイム再トリミング可能。
- **読み上げ一致判定 & 音質チェック**
  - Web Speech API によるリアルタイム音声認識で原稿（および読み仮名）との一致率（％）と文字単位の誤読差分をハイライト表示。
  - 音割れ（クリッピング）・音量不足・無音・発話長も自動チェック。
- **キーボードショートカット主体の高速ワークフロー**
  - `Space`: 録音開始 / 停止（設定で長押し録音も選択可）
  - `Enter`: 現在の録音を OK 登録して次の原稿へ
  - `R`: やり直し（現在の録音を破棄して即再録音開始）
  - `Backspace`: 現在の録音を削除
  - `P`: 再生 / 停止
  - `←` / `→` / `↑` / `↓`: 前後の原稿へ移動
  - `U`: 次の未録音原稿へジャンプ
  - `T`: 発話前後の空白自動調整 ON / OFF
  - `?`: ショートカット一覧

## 起動方法

```bash
npm install
npm run dev
```

ブラウザで表示された URL（通常 `http://localhost:5173`）を開いてご利用ください。

## テスト・ビルド

```bash
npm test
npm run build
```

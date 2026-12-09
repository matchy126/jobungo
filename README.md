# 条文語 (Jobungo) — すべての法律を形式言語で記述するプロジェクト

**条文語（Jobungo）** は、日本の法律・政令・規則を、人間が読める自然な日本語の語彙を保ったまま、機械的に構文解析・論理評価できる形式言語として記述・検証するオープンソースプロジェクトです。

- **ブラウザで今すぐ試す（Web IDE）**: https://matchy126.github.io/jobungo/engine/ide/
- **文法・評価仕様書 1.0**: [`docs/spec-v1.0.md`](docs/spec-v1.0.md)
- **自己記述メタ体系設計書**: [`docs/self-hosting.md`](docs/self-hosting.md)

## 特徴
- **3値論理（`真`・`偽`・`人の判断`）**: 数値基準や形式的要件は機械的に判定しつつ、解釈や事実認定が必要な規範的要件（「正当な理由」「正常な運転ができないおそれ」など）を `人の判断` として明示的に残せます。
- **原則と例外の忠実な再現**: 法律特有の「〜とする。ただし、〜の場合はこの限りでない」を `ただし` 節でそのまま構造化できます。
- **ブラウザ単体で動くIDEとCLIテスト**: インストール不要のWebエディタ（`engine/ide/index.html`）と、Node.jsによるCI自動検証スクリプト（`engine/cli/verify.js`）の両方を備えています。
- **自己記述メタモデル（Self-Hosting）**: 条文語自身の3値論理真理値表・例外規則・検証ルールを条文語で記述したメタ仕様（`laws/meta/jobungo_spec.jb`）を含んでいます。

## クイックスタート

### 1. Webエディタ（IDE）で試す
オンライン版（https://matchy126.github.io/jobungo/engine/ide/ ）を開くか、`engine/ide/index.html` をブラウザで直接開くだけで、道路交通法・民法・3値論理サンプルの評価とコード編集が可能です。

### 2. CLIで全法令・テストを検証する（Node.js 20+）
```bash
node engine/cli/verify.js
```

## ライセンス
- 処理系・ツール類 (`engine/`): [MIT License](LICENSE)
- 法令記述ファイル (`laws/`, `cases/`): [CC0 1.0 Universal (Public Domain)](LICENSE-LAWS)

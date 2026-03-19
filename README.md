# レクリエーションクイズゲーム

友達と一緒に楽しめる二択クイズのオンラインゲームです。
フロントエンドのみで完結し、サーバー不要で動作します。

## 概要

- **プレイヤー**: スマホで参加。画面を左右にタップ（またはスマホを傾ける）して回答
- **管理者**: 大画面（PC/タブレット）でクイズの進行状況を表示
- **最大4人** まで同時参加可能
- **10問** の二択クイズ（10秒の制限時間付き）

## ゲームの流れ

1. 管理者が `admin.html` を大画面で開く
2. プレイヤーが `player.html` をスマホで開き、写真とユーザー名を登録
3. 待機室で全員が「スタート」側にタップするとゲーム開始
4. 各問題: 出題 → 10秒カウントダウン → 回答表示 → 正解発表
5. 全10問終了後にランキング表示

## 技術仕様

- HTML / CSS / JavaScript のみ（フレームワーク不使用）
- タブ間通信: [BroadcastChannel API](https://developer.mozilla.org/ja/docs/Web/API/BroadcastChannel)
- 傾き検知: DeviceOrientation API（対応デバイスのみ。非対応の場合はタップで操作）
- 同一ブラウザの複数タブ、または同一オリジンで動作

## ローカル開発

### 必要なもの

- Web ブラウザ（Chrome 推奨）
- ローカルHTTPサーバー（いずれか）

### 起動方法

**Python を使う場合:**

```bash
cd recreation-quiz
python3 -m http.server 8080
```

**Node.js を使う場合:**

```bash
npx serve .
```

**VS Code を使う場合:**

Live Server 拡張機能をインストールして `index.html` を右クリック → 「Open with Live Server」

### 動作確認

1. ブラウザで `http://localhost:8080` を開く
2. 管理者用タブ: `http://localhost:8080/admin.html` を開く
3. プレイヤー用タブ: `http://localhost:8080/player.html` を複数タブで開く
4. 各プレイヤータブで写真・ユーザー名を登録してゲーム開始

> **注意**: BroadcastChannel API は同一オリジン（同じドメイン・ポート）のタブ間でのみ動作します。
> スマホ実機でテストする場合は、PCとスマホを同じネットワークに接続し、PCのIPアドレスでアクセスしてください。

## Google Cloud Storage へのデプロイ

### 前提条件

- Google Cloud SDK (`gcloud`) がインストール済み
- GCS バケットが作成済み
- バケットが静的ウェブサイトホスティング用に設定済み

### 手順

**1. バケット作成（初回のみ）:**

```bash
# バケット作成
gsutil mb -l asia-northeast1 gs://your-quiz-bucket-name

# 静的ウェブサイト設定
gsutil web set -m index.html gs://your-quiz-bucket-name

# 公開アクセス許可
gsutil iam ch allUsers:objectViewer gs://your-quiz-bucket-name
```

**2. ファイルのアップロード:**

```bash
gsutil -m rsync -r -x '\.git|\.gitignore|LICENSE|README\.md' . gs://your-quiz-bucket-name
```

**3. アクセス:**

```
https://storage.googleapis.com/your-quiz-bucket-name/index.html
```

または、カスタムドメインを設定している場合はそのURLでアクセスしてください。

### Cloud Load Balancing を使う場合（HTTPS + カスタムドメイン）

```bash
# バックエンドバケットを作成してロードバランサーに設定
gcloud compute backend-buckets create quiz-backend \
  --gcs-bucket-name=your-quiz-bucket-name

# URL マップ・ターゲットプロキシ・転送ルールを設定
# 詳細は GCP 公式ドキュメントを参照
```

## ファイル構成

```
├── index.html        # トップページ（ロール選択）
├── player.html       # プレイヤー画面
├── admin.html        # 管理者画面
├── css/
│   └── style.css     # スタイルシート
├── js/
│   ├── questions.js  # クイズ問題データ
│   ├── comm.js       # BroadcastChannel 通信レイヤー
│   ├── player.js     # プレイヤーロジック
│   └── admin.js      # 管理者ロジック
└── README.md
```

## クイズ問題のカスタマイズ

`js/questions.js` を編集して問題を変更できます:

```javascript
const QUESTIONS = [
  {
    question: "問題文",
    choiceA: "左の選択肢",
    choiceB: "右の選択肢",
    answer: "A"  // "A" または "B"
  },
  // ...
];
```

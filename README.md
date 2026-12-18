# おうちレシピ帳（暗号化静的サイト）

個人用のレシピ・献立アーカイブを GitHub Pages でパスワード保護付き公開するための静的サイトです。

## セキュリティ設計

- **AES-256-GCM + PBKDF2-HMAC-SHA256（310,000 iterations）** によるクライアントサイド暗号化
- レシピデータ（`data/recipes.enc`）および保存写真（`assets/keep_enc/p_*.enc`）はすべて暗号化バイナリとして格納されており、パスワードなしでは復号できません
- 復号処理はすべてブラウザの Web Crypto API 内で完結し、パスワードが外部サーバーへ送信されることはありません
- 検索エンジンのインデックス防止のため `robots.txt` および `noindex, nofollow` を設定しています

## GitHub Pages 公開手順

1. GitHub 上で新しいリポジトリを作成（Private でも Public でも可。GitHub Free で Pages を使う場合は Public、Pro/Team なら Private 推奨）
2. このディレクトリからプッシュ:
   ```bash
   git remote add origin https://github.com/<your-username>/<repo-name>.git
   git push -u origin main
   ```
3. GitHub リポジトリの **Settings → Pages → Build and deployment** で
   - **Source**: `Deploy from a branch`
   - **Branch**: `main` / `/ (root)`
   を選択して保存します。数分で `https://<your-username>.github.io/<repo-name>/` に公開されます。

## パスワード変更・データ再暗号化

ローカル元プロジェクト側の暗号化スクリプトを実行し、新しいパスワードを設定して再コミット＆プッシュしてください。

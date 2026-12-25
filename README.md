# AfricaTrip

アフリカの観光スポット24件を、スマホで地図や一覧から探せるWebアプリです。スポットを選ぶと見どころと体験を確認できます。検索、カテゴリ、お気に入りの絞り込みは地図と一覧で共通です。

## 起動

リポジトリのルートで次のコマンドを実行し、ブラウザで http://localhost:8000/ を開きます。

```sh
python -m http.server 8000
```

GitHub Pagesで公開する場合は、公開元を `main` ブランチの `/ (root)` に設定します。ビルドは必要ありません。

## データ

- `data/spots.json` にスポットの情報と位置を収録しています。広い公園や保護区のピンは代表地点です。
- お気に入りはブラウザのローカルストレージに保存します。
- 国境データは [Natural Earth](https://www.naturalearthdata.com/about/terms-of-use/) に基づきます。
- 地図の表示には [Leaflet 1.9.4](https://leafletjs.com/) を使用しています。[ライセンス](vendor/LICENSE)

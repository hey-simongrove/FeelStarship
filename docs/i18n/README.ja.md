<div align="center">

<br />

<h1>✦ &nbsp; F E E L S T A R S H I P &nbsp; ✦</h1>

<h3>STARBASE PAD 2 &nbsp;·&nbsp; リアルタイム 3D スターシップ打上げ＆メカジラ捕獲シミュレーター</h3>

<p>
  <a href="https://officialbench.com/game/feelstarship">
    <img src="https://img.shields.io/badge/LAUNCH%20LIVE%20SIM-STARBASE%20PAD%202-FF5A1F?style=for-the-badge&logo=spacex&logoColor=white" alt="オンラインで今すぐ体験" />
  </a>
  <a href="https://github.com/hey-simongrove/FeelStarship/stargazers">
    <img src="https://img.shields.io/github/stars/hey-simongrove/FeelStarship?style=for-the-badge&logo=github&color=0F172A&labelColor=1E293B" alt="GitHub Stars" />
  </a>
  <img src="https://img.shields.io/badge/%E3%83%93%E3%83%AB%E3%83%89%E3%82%B5%E3%82%A4%E3%82%BA-200%2B%20KB%20GZIP-0EA5E9?style=for-the-badge" alt="200+ KB Gzipped" />
  <img src="https://img.shields.io/badge/STARSHIP-V3%20%E5%AF%BE%E5%BF%9C%20%C2%B7%20V4%20%E9%96%8B%E7%99%BA%E4%B8%AD-6366F1?style=for-the-badge" alt="Starship V3 対応 · V4 開発中" />
  <img src="https://img.shields.io/badge/CRAFTED%20WITH-GPT--6.3--ASTRA%20ULTRA-111827?style=for-the-badge&logo=sparkles&logoColor=38BDF8" alt="Crafted with GPT-6.3-Astra Ultra" />
</p>

<p>
  <a href="../../README.md">English</a> &nbsp;·&nbsp;
  <a href="README.zh.md">中文</a> &nbsp;·&nbsp;
  <strong>日本語</strong> &nbsp;·&nbsp;
  <a href="README.ko.md">한국어</a> &nbsp;·&nbsp;
  <a href="README.es.md">Español</a>
</p>

<p>
  <strong>スターベース Pad 2 を歩き、33基のラプターエンジンに点火し、メカジラのアームで両段をキャッチ——すべてがわずか 200+ KB（Gzip圧縮後）の単一オフライン HTML に凝縮。</strong>
</p>

<a href="https://officialbench.com/game/feelstarship">
  <img src="../images/night-overview.jpg" alt="FeelStarship — Starbase Pad 2 夜間パノラマ" width="100%" />
</a>

<sub><b>STARBASE PAD 2 · 夜間待機全景</b> — 100% リアルタイム・プロシージャル WebGL 2 · 外部モデル・画像・音声ファイル一切なし · <a href="https://officialbench.com/game/feelstarship"><b>今すぐプレイ →</b></a></sub>

<br /><br />

<table>
  <tr>
    <td align="center" width="25%">
      <h3><code>200+ KB</code></h3>
      <sub><b>単一 HTML（Gzip 圧縮後）</b><br />約 236 KB · 外部アセットゼロ</sub>
    </td>
    <td align="center" width="25%">
      <h3><code>33 Raptor</code></h3>
      <sub><b>120 Hz 飛行物理演算</b><br />リアルタイム炎＆音速遅延音響</sub>
    </td>
    <td align="center" width="25%">
      <h3><code>両段キャッチ</code></h3>
      <sub><b>メカジラ・チョップスティック</b><br />ブースター捕獲＋宇宙船リスタック</sub>
    </td>
    <td align="center" width="25%">
      <h3><code>V3 → V4</code></h3>
      <sub><b>機体ロードマップ</b><br />Starship V3 実装済 · V4 開発中</sub>
    </td>
  </tr>
</table>

</div>

---

## ⚡ 驚異のエンジニアリング：なぜ 200+ KB で動くのか

スクリーンショットに映るすべて——高さ 120 m のステンレス製 Starship V3、冷却管やターボポンプまで再現された 33 基のラプターエンジン、可動エレベーターと 35 折り返し階段を備えた OLIT-03 発射塔、リアルタイム監視モニター付き管制バンカー、3 層構造の船内キャビン、夜間サーチライト、ショックダイヤモンドを描くメタロックス噴炎、動的環境反射、AgX フィルミックトーンマッピング、音速遅延を伴う Web Audio 轟音——これらすべてが**わずか約 236 KB（Gzip 圧縮後 200+ KB）の単一 HTML ファイル**に収まっています。

- **外部 3D モデルゼロ（`.glb` / `.obj` なし）** — すべてのトラス、クランプ、溶接跡、耐熱タイルを TypeScript でリアルタイム生成。
- **外部テクスチャ・音声ゼロ** — PBR 金属表面、環境マップ、UI アイコン、エンジン音響まで完全プロシージャル合成。
- **完全オフライン動作** — `dist/index.html` を WebGL 2 対応ブラウザーで直接開くだけ。サーバーも通信も不要です。
- **GPT-6.3-Astra Ultra によって創造** — プロシージャル WebGL 2 設計からカスタムシェーダー、120 Hz 飛行物理・音響合成まで **GPT-6.3-Astra Ultra** を用いて構築され、次世代 AI エンジニアリングの可能性を体現しています。

---

## 🛸 対応機体＆ロードマップ

| 機体 | ステータス | 特徴 |
| :--- | :---: | :--- |
| **Starship V3** | ![対応済](https://img.shields.io/badge/LIVE-10B981?style=flat-square) | Super Heavy + Ship V3 フルスタック、33 基ラプター配列、ホットステージリング、Pad 2 発射台、OLIT-03 キャッチアーム、3 層キャビン、打上げ＆両段キャッチ完全対応 |
| **Starship V4** | ![開発中](https://img.shields.io/badge/%E9%96%8B%E7%99%BA%E4%B8%AD%20%C2%B7%20COMING%20SOON-F59E0B?style=flat-square) | 次世代 Starship V4 アーキテクチャ——**現在鋭意開発中、まもなく公開予定！** |

> [!TIP]
> **すごいと思ったらぜひ ⭐ Star を！** **Starship V4** が Pad 2 にロールアウトされた際の最新アップデートを見逃しません。

---

## 🎯 できること

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="../images/launch-liftoff.jpg" alt="33基ラプター夜間リフトオフ" width="100%" />
      <h4>🔥 33基ラプター点火＆フル打上げシーケンス</h4>
      <p><code>2</code> キーで 5 秒カウントダウン開始。T−3.5 秒で水冷デリュージ噴射、T−2.5 秒から内・中・外リングの 33 基が順次点火し、77 MN 超の推力で蒸気雲を照らしながらリフトオフ＆ホットステージ分離へ。</p>
    </td>
    <td width="50%" valign="top">
      <img src="../images/mechazilla-catch.jpg" alt="メカジラ・チョップスティック捕獲" width="100%" />
      <h4>🦾 メカジラによる両段キャッチ＆リスタック</h4>
      <p>高度 1,500 m 到達後、<code>4</code> でブースター帰還・捕獲、<code>5</code> で降下固定。続けて <code>B</code> で Starship 本体のプラズマ再突入・ベリーフロップ反転・空中キャッチから再結合まで体験できます（待機中から <code>B</code> で単独帰還も可能）。</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="../images/control-bunker.jpg" alt="発射管制バンカー" width="100%" />
      <h4>🎛️ 防爆発射管制バンカーからの指揮</h4>
      <p>防爆ガラス越しに発射台を望む管制室へ。ライブ 2 系統 WebGL 監視モニター、33 チャンネルのエンジンテレメトリ、一人称視点で直接押せる 6 つの発光操作ボタン（<code>E</code>）を備えています。</p>
    </td>
    <td width="50%" valign="top">
      <img src="../images/raptor-closeup.jpg" alt="ラプターエンジン＆ターボポンプ接写" width="100%" />
      <h4>🔬 13 種のカメラで機体細部を精密観察</h4>
      <p>ラプターノズル＆ターボポンプ、ホールドダウンクランプ、グリッドフィン、ホットステージリング、304L ステンレス外板、キャッチレール、オンボードカメラ、望遠追尾まで自由に切り替え・ズームできます。</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="../images/ground-walk.jpg" alt="地上一人称視点で見上げるスターシップ" width="100%" />
      <h4>🚶 実寸 1:1 スケールでスターベースを散策</h4>
      <p>発射台の真下に立ち、120 m の巨大な機体を見上げる迫力。OLIT-03 発射塔のエレベーターで L0〜L3 を移動（または 35 折り返しの階段を登頂）し、搭乗ブリッジへ進めます。</p>
    </td>
    <td width="50%" valign="top">
      <img src="../images/starship-cabin.jpg" alt="スターシップ3層キャビン内部" width="100%" />
      <h4>🧑‍🚀 3層構造のスターシップ船内へ搭乗</h4>
      <p>地上 124 m の L2 クルーブリッジから円形エアロックハッチを <code>E</code> で開放して乗船。中央ラダーで 3 フロアを行き来し、パノラマ窓からメカジラのアームを間近に望めます。</p>
    </td>
  </tr>
</table>

<div align="center">
  <img src="../images/day-overview.jpg" alt="Starbase Pad 2 昼間パノラマ" width="100%" />
  <sub><b>シームレスな昼夜切替＆シネマモード</b> — <code>N</code> で昼景と夜間サーチライトを瞬時に切替、<code>C</code> で HUD を非表示にして美しい撮影が可能。</sub>
</div>

---

## 🎮 基本操作

| キー | 操作 | キー | 操作 |
| :---: | :--- | :---: | :--- |
| <kbd>1</kbd> | 水冷デリュージ切替 | <kbd>N</kbd> / <kbd>C</kbd> | 昼夜切替 · HUD 表示 / 非表示 |
| <kbd>2</kbd> | 5 秒打上げカウントダウン | <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> + <kbd>Shift</kbd> | 一人称歩行・ダッシュ |
| <kbd>3</kbd> | 監視カメラ映像切替 | <kbd>Space</kbd> / <kbd>Q</kbd> | ジャンプ · 船内ハシゴ上昇 / 下降 |
| <kbd>4</kbd> | ブースター帰還・捕獲 | <kbd>E</kbd> | 管制ボタン・ハッチ・エレベーター操作 |
| <kbd>B</kbd> | スターシップ再突入・捕獲 | <kbd>V</kbd> / <kbd>Esc</kbd> | マウスロック切替・ドラッグ視点復帰 |
| <kbd>5</kbd> | 降下固定 / リスタック | <kbd>F</kbd> / <kbd>M</kbd> / <kbd>R</kbd> / <kbd>H</kbd> | ヘッドライト · 音声 · リセット · ヘルプ |

---

## 🚀 ローカル実行＆ビルド

```bash
git clone https://github.com/hey-simongrove/FeelStarship.git
cd FeelStarship
npm ci
npm run dev       # ローカル開発サーバーを起動
```

```bash
npm run check     # TypeScript 型チェック
npm test          # 自動シミュレーションテスト
npm run build     # 約 236 KB（Gzip 後）の単一ファイル dist/index.html を出力
```

---

## 🤝 スポンサー

<div align="center">

<table>
  <tr>
    <td align="center" width="760">
      <br />
      <a href="https://officialbench.com">
        <img src="https://img.shields.io/badge/SPONSORED%20BY-OFFICIALBENCH.COM-0F172A?style=for-the-badge&logo=sparkles&logoColor=FF5A1F" alt="officialbench のご支援に感謝します" />
      </a>
      <br /><br />
      <b>✨ <a href="https://officialbench.com">officialbench</a> のご支援に心より感謝いたします ✨</b>
      <br />
      <sub>リアルタイム WebGL エンジニアリングへの支援と、<a href="https://officialbench.com/game/feelstarship">Starbase Pad 2</a> オンライン版のホスティングに感謝します。</sub>
      <br /><br />
      <a href="https://officialbench.com"><b>officialbench 公式サイトへ →</b></a>
      <br /><br />
    </td>
  </tr>
</table>

<br />

<a href="https://www.spacex.com/">
  <img src="https://img.shields.io/badge/THANKS%20TO-SPACEX-0B1220?style=flat-square&logo=spacex&logoColor=white" alt="SpaceX に感謝" />
</a>
<br />
<sub>宇宙開発の限界に挑み、本プロジェクトにインスピレーションを与えてくれた <a href="https://www.spacex.com/">SpaceX</a> に感謝します。</sub>

<br /><br />

<sub>FeelStarship を気に入っていただけたら、ぜひ <a href="https://github.com/hey-simongrove/FeelStarship">GitHub</a> で <b>⭐ Star</b> をお願いします — 次は Starship V4 です。</sub>

</div>

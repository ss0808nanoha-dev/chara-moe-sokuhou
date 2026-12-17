// クローラー向けページ(/, /t/ID, /c/名前, /ep/作品名)に共通で付ける、サイトのヘッダー・メニュー・フッター。
// 人間のブラウザには表示されない(人間はサイト本体へリダイレクトされる)が、
// 検索エンジンや広告審査のロボットにも「ひとつのまとまったサイト」として見えるようにする。

const ADSENSE_CLIENT = "ca-pub-6127347344916483";

const HEAD_EXTRA = `<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${ADSENSE_CLIENT}" crossorigin="anonymous"></script>
<style>
.site-hd{background:#e05a00;margin:-16px -16px 16px;padding:12px 16px}
.site-hd .logo{color:#fff;font-weight:900;font-size:17px;text-decoration:none}
.site-hd nav{margin-top:6px;display:flex;flex-wrap:wrap;gap:4px 14px}
.site-hd nav a{color:#fff;font-size:13px;text-decoration:none}
.site-ft{margin:32px -16px -16px;padding:16px;background:#fbe6da;font-size:12px;color:#666;text-align:center;line-height:2}
.site-ft a{color:#c04a00;margin:0 6px}
</style>`;

const HUB = "/ep/%E3%83%96%E3%83%AB%E3%83%BC%E3%83%AD%E3%83%83%E3%82%AF"; // /ep/ブルーロック

const HEADER = `<header class="site-hd">
<a class="logo" href="/">ダラルズ｜キャラ萌え速報</a>
<nav><a href="/">トップ</a><a href="${HUB}">ブルーロック最新話 感想まとめ</a><a href="/about.html">このサイトについて</a><a href="/contact.html">お問い合わせ</a></nav>
</header>`;

const FOOTER = `<footer class="site-ft">
<div><a href="/about.html">このサイトについて</a>|<a href="/contact.html">お問い合わせ</a>|<a href="/terms.html">利用規約</a>|<a href="/privacy.html">プライバシーポリシー</a></div>
<div>公式SNS：<a href="https://x.com/charamoesokuhou" rel="noopener">X</a>|<a href="https://www.threads.com/@chara.moe.sokuhou" rel="noopener">Threads</a>|<a href="https://www.youtube.com/@%E3%82%AD%E3%83%A3%E3%83%A9%E8%90%8C%E3%81%88%E9%80%9F%E5%A0%B1" rel="noopener">YouTube</a></div>
<div>© ダラルズ｜キャラ萌え速報</div>
</footer>`;

// ページのHTMLに、広告コード・共通CSS・ヘッダー・フッターを差し込む
function withLayout(html) {
  return html
    .replace("</head>", `${HEAD_EXTRA}\n</head>`)
    .replace(/<body>\s*/, `<body>\n${HEADER}\n`)
    .replace("</body>", `${FOOTER}\n</body>`);
}

module.exports = { withLayout };

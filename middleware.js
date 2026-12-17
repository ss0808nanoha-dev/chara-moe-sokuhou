// トップページに ?t=スレID 付きで来たクローラーにだけ、そのスレのクローラー向けHTML(/t/ID、canonicalも/t/ID)を返す。
// YouTube等の概要欄リンク(/?t=108&utm_source=...)が、Googleにトップとは別ページとして登録されてしまう問題への対策。
// 人間のブラウザには何もしない(静的なindex.htmlがそのURLのまま返る)ので、utm_* はそのままGA4に届く。
// vercel.json の rewrites は静的ファイル(index.html)より後に評価されるため、ここ(静的ファイルより前に動く)で振り分ける。
// ?t= の無いトップページにクローラーが来たときは、スレ一覧などの中身が入ったクローラー向けトップ(/api/home)を返す
// (index.html はスレ一覧を画面を開いた後に読み込むため、ロボットには中身が空に見えてしまう)。

const BOT_UA_RE = /bot|crawl|spider|slurp|inspectiontool|googlebot|mediapartners-google|adsbot-google|bingbot|yandex|baiduspider|duckduckbot|applebot|petalbot/i;

export const config = { matcher: "/" };

export default function middleware(request) {
  try {
    const url = new URL(request.url);
    const ua = request.headers.get("user-agent") || "";
    if (!BOT_UA_RE.test(ua)) return;
    const t = url.searchParams.get("t");
    const dest = t && /^\d+$/.test(t) ? `/api/t/${t}` : "/api/home";
    return new Response(null, {
      headers: { "x-middleware-rewrite": new URL(dest, url.origin).toString() },
    });
  } catch (e) {
    return;
  }
}

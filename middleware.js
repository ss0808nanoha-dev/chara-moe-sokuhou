// トップページに ?t=スレID 付きで来たクローラーにだけ、そのスレのクローラー向けHTML(/t/ID、canonicalも/t/ID)を返す。
// YouTube等の概要欄リンク(/?t=108&utm_source=...)が、Googleにトップとは別ページとして登録されてしまう問題への対策。
// 人間のブラウザには何もしない(静的なindex.htmlがそのURLのまま返る)ので、utm_* はそのままGA4に届く。
// vercel.json の rewrites は静的ファイル(index.html)より後に評価されるため、ここ(静的ファイルより前に動く)で振り分ける。

const BOT_UA_RE = /bot|crawl|spider|slurp|inspectiontool|googlebot|bingbot|yandex|baiduspider|duckduckbot|applebot|petalbot/i;

export const config = { matcher: "/" };

export default function middleware(request) {
  try {
    const url = new URL(request.url);
    const t = url.searchParams.get("t");
    if (!t || !/^\d+$/.test(t)) return;
    const ua = request.headers.get("user-agent") || "";
    if (!BOT_UA_RE.test(ua)) return;
    return new Response(null, {
      headers: { "x-middleware-rewrite": new URL(`/api/t/${t}`, url.origin).toString() },
    });
  } catch (e) {
    return;
  }
}

// 検索エンジンのクローラーにだけ、スレッド内容を実際のHTMLとして返すサーバー関数。
// index.html側は #t=ID のハッシュ付きURLでスレを表示するが、ハッシュ以降は
// クローラーに別ページとして認識されないため、Googleに個別スレが出ない問題があった。
//
// 「検索エンジンのロボットかどうか」でレスポンスを出し分ける(Dynamic Rendering。
// Google公式にも認められている一般的な手法)。
// - クローラー: このページで直接、読める形のHTML(タイトル・タグ・レス本文)を返す→検索に出る
// - 人間のブラウザ: 即座にサーバー側でハッシュ付きURL(#t=ID)へリダイレクト
//   →見た目は今まで通りの本物のサイトそのまま
//
// 閲覧注意タグが付いているスレは、クローラー・人間どちらであっても検索に出したくないため、
// 常にハッシュ付きURLへリダイレクトしてこの仕組みの対象から外す。

const SUPABASE_URL = "https://xflcbgsonmvvzbefbreq.supabase.co";
const SUPABASE_KEY = "sb_publishable_in8cVtZwe3SbE0l6Y3Jf2Q_awVX6mJY";
const SITE_URL = "https://chara-moe-sokuhou.com";

// 主要な検索エンジン・SNS・各種ツールのクローラーのUser-Agent（カード表示用のSNS botや、
// Search Console「URL検査」が使うGoogle-InspectionToolのような、"bot"を含まない名前も含める）
const BOT_UA_RE = /bot|crawl|spider|slurp|inspectiontool|googlebot|google-inspectiontool|adsbot-google|mediapartners-google|google-read-aloud|storebot-google|bingbot|yandex|baiduspider|duckduckbot|facebookexternalhit|twitterbot|threadsbot|discordbot|slackbot|telegrambot|whatsapp|linkedinbot|pinterest|redditbot|semrushbot|ahrefsbot|mj12bot|dotbot|gptbot|chatgpt-user|oai-searchbot|perplexitybot|ccbot|bytespider|applebot|petalbot|lighthouse|headlesschrome/i;

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]));
}

const { threadEpisodeNum, hubPath } = require("../_lib/episode-threads");
const { withLayout } = require("../_lib/layout");

async function fetchThread(id) {
  const res = await fetch(
    `${SUPABASE_URL}/rest/v1/threads?id=eq.${id}&select=id,title,work_tag,chara_tag,cat,caution_reason`,
    { headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` } }
  );
  const rows = await res.json();
  return rows[0] || null;
}

async function fetchPosts(id) {
  const res = await fetch(
    `${SUPABASE_URL}/rest/v1/posts?thread_id=eq.${id}&deleted=eq.false&select=name,body,created_at&order=id.asc&limit=50`,
    { headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` } }
  );
  return res.json();
}

module.exports = async function handler(req, res) {
  try {
    const id = Number(req.query.id);
    if (!id) {
      res.statusCode = 404;
      res.end("Not found");
      return;
    }

    const thread = await fetchThread(id);
    if (!thread) {
      res.statusCode = 404;
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.end("<!doctype html><html><body>スレッドが見つかりません</body></html>");
      return;
    }

    // 閲覧注意スレは、ロボット・人間を問わず常に非公開の通常URLへ
    if (thread.caution_reason) {
      res.statusCode = 302;
      res.setHeader("Location", `/#t=${id}`);
      res.end();
      return;
    }

    const ua = req.headers["user-agent"] || "";
    const isBot = BOT_UA_RE.test(ua);

    // 人間のブラウザには、見慣れた本物のサイト画面をそのまま見せる
    if (!isBot) {
      res.statusCode = 302;
      res.setHeader("Location", `/#t=${id}`);
      res.end();
      return;
    }

    // ここから先はクローラー向け：読める形のHTMLを直接返す
    const posts = await fetchPosts(id);
    const tagLine = [thread.work_tag, thread.chara_tag].filter(Boolean).join(" ");
    const pageTitle = `${thread.title}${tagLine ? `【${tagLine}】` : ""} - キャラ萌え速報`;
    const description = (posts[0] && posts[0].body ? posts[0].body : thread.title || "").slice(0, 120);
    // キャラ名タグはキャラページ(/c/名前)へリンクし、Googleがスレからキャラページへたどれるようにする。
    // 閲覧注意スレは上で全員リダイレクト済みなので、ここに来るのは閲覧注意でないスレだけ(サイトマップと同じ条件)。
    const charaHref = thread.chara_tag ? `/c/${encodeURIComponent(thread.chara_tag)}` : "";
    const tagParts = [];
    if (thread.work_tag) tagParts.push(esc(thread.work_tag));
    if (thread.chara_tag) tagParts.push(`<a href="${charaHref}">${esc(thread.chara_tag)}</a>`);
    // 話数ごとの感想スレ(作品タグ＋「N話」)なら、その作品の「最新話 感想まとめ」ページへリンク
    const hubHref = threadEpisodeNum(thread) ? hubPath(thread.work_tag) : "";
    const tagsHtml = tagParts.length ? `<div class="tags">${tagParts.join(" ")}</div>` : "";

    const postsHtml = posts
      .map(
        (p) => `
      <div class="post">
        <div class="pname">${esc(p.name || "萌えてる匿名さん")}</div>
        <div class="pbody">${esc(p.body || "").replace(/\n/g, "<br>")}</div>
      </div>`
      )
      .join("");

    const html = `<!doctype html>
<html lang="ja">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(pageTitle)}</title>
<meta name="description" content="${esc(description)}">
<meta property="og:title" content="${esc(pageTitle)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${SITE_URL}/t/${id}">
<link rel="canonical" href="${SITE_URL}/t/${id}">${posts.length <= 3 ? `
<meta name="robots" content="noindex,follow">` : ""}
<style>
*{box-sizing:border-box}
body{font-family:'Hiragino Kaku Gothic ProN','Meiryo',sans-serif;background:#fff4f0;color:#222;max-width:680px;margin:0 auto;padding:16px;line-height:1.6}
h1{font-size:19px;color:#c04a00;margin-bottom:4px}
.tags{color:#e05a00;font-size:13px;margin-bottom:14px}
.tags a{color:#c04a00}
.post{border-bottom:1px solid #ecd2c2;padding:10px 0}
.pname{font-size:12px;color:#888;margin-bottom:2px}
.pbody{font-size:14px;white-space:pre-wrap}
.back{display:inline-block;margin-top:16px;color:#c04a00}
</style>
</head>
<body>
<h1>${esc(thread.title)}</h1>
${tagsHtml}
${hubHref ? `<p><a class="back" href="${hubHref}">${esc(thread.work_tag)} 最新話 感想まとめ【ネタバレ注意】→</a></p>` : ""}
<div class="posts">${postsHtml}</div>
${charaHref ? `<a class="back" href="${charaHref}">${esc(thread.chara_tag)}の登場回・活躍回まとめ →</a><br>` : ""}
<a class="back" href="/">← キャラ萌え速報 トップへ</a>
</body>
</html>`;

    res.statusCode = 200;
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.setHeader("Cache-Control", "s-maxage=300, stale-while-revalidate=600");
    res.setHeader("Vary", "User-Agent");
    res.end(withLayout(html));
  } catch (e) {
    console.error(e);
    res.statusCode = 500;
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.end("<!doctype html><html><body>エラーが発生しました</body></html>");
  }
};

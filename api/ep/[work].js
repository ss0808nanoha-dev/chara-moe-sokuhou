// 「ブルーロック 最新話 感想」まとめページ(/ep/作品名)。URLは固定なので、検索の評価がここに貯まる。
// 毎週立つ話数ごとの感想スレ(作品タグ付き＋タイトルに「N話」)を自動で集めて、
// 一番上に最新話のスレ、その下に過去の話数スレを新しい順に並べる。手作業での更新は不要。
//
// /c/名前 と同じ Dynamic Rendering:
// - クローラー: このページのHTMLを直接返す(スレへの <a href="/t/ID"> 付き)
// - 人間のブラウザ: サイト本体の同じ画面(#ep=作品名)へリダイレクト

const { episodeThreads, hubPath } = require("../_lib/episode-threads");
const { withLayout } = require("../_lib/layout");

const SUPABASE_URL = "https://xflcbgsonmvvzbefbreq.supabase.co";
const SUPABASE_KEY = "sb_publishable_in8cVtZwe3SbE0l6Y3Jf2Q_awVX6mJY";
const SITE_URL = "https://chara-moe-sokuhou.com";
const WORK_ABBR = { "ブルーロック": "ブルロ" };

const BOT_UA_RE = /bot|crawl|spider|slurp|inspectiontool|googlebot|google-inspectiontool|adsbot-google|mediapartners-google|google-read-aloud|storebot-google|bingbot|yandex|baiduspider|duckduckbot|facebookexternalhit|twitterbot|threadsbot|discordbot|slackbot|telegrambot|whatsapp|linkedinbot|pinterest|redditbot|semrushbot|ahrefsbot|mj12bot|dotbot|gptbot|chatgpt-user|oai-searchbot|perplexitybot|ccbot|bytespider|applebot|petalbot|lighthouse|headlesschrome/i;

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

async function sbGet(path) {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` },
  });
  return r.json();
}

// マガポケの話数データ(今はブルーロックだけ)。取れなくてもページは出す
async function getEpisodeData(work) {
  try {
    const r = await fetch(`${SITE_URL}/api/episodes`);
    const j = await r.json();
    return j && j.work === work ? j : null;
  } catch (e) {
    return null;
  }
}

function fmtDate(iso) {
  const d = new Date(new Date(iso).getTime() + 9 * 3600000); // 日本時間
  return `${d.getUTCFullYear()}/${d.getUTCMonth() + 1}/${d.getUTCDate()}`;
}

module.exports = async function handler(req, res) {
  try {
    let work = req.query.work || "";
    try { work = decodeURIComponent(work); } catch (e) { /* そのまま */ }

    const threads = await sbGet(
      `threads?work_tag=eq.${encodeURIComponent(work)}&caution_reason=is.null&select=id,title,work_tag&order=id.desc&limit=1000`
    );
    const eps = episodeThreads(Array.isArray(threads) ? threads : []);
    if (!work || !eps.length) {
      res.statusCode = 404;
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.end("<!doctype html><html><body>まとめページが見つかりません</body></html>");
      return;
    }

    const isBot = BOT_UA_RE.test(req.headers["user-agent"] || "");
    if (!isBot) {
      res.statusCode = 302;
      res.setHeader("Location", `/#ep=${encodeURIComponent(work)}`);
      res.end();
      return;
    }

    // レス数と最後の書き込み日時
    const ids = eps.map((x) => x.thread.id);
    const posts = await sbGet(`posts?thread_id=in.(${ids.join(",")})&deleted=eq.false&select=thread_id,created_at&limit=10000`);
    const count = {}, last = {};
    (Array.isArray(posts) ? posts : []).forEach((p) => {
      count[p.thread_id] = (count[p.thread_id] || 0) + 1;
      if (!last[p.thread_id] || p.created_at > last[p.thread_id]) last[p.thread_id] = p.created_at;
    });

    const epData = await getEpisodeData(work);
    const epFor = (x) => {
      if (!epData) return null;
      let hits = epData.episodes.filter((e) => e.n === x.n);
      if (x.part && hits.length > 1) hits = hits.filter((e) => e.t.includes(x.part));
      return hits[0] || null;
    };
    const epUrl = (e) => epData.base + e.id;

    const latest = eps[0];
    const latestN = latest.n;
    const abbr = WORK_ABBR[work];
    const workFull = abbr ? `${work}(${abbr})` : work;
    const oldestN = eps[eps.length - 1].n;
    const pageTitle = `${work} 最新話 感想まとめ【第${latestN}話・ネタバレ注意】｜キャラ萌え速報`;
    const description = `${workFull}の最新話・第${latestN}話の感想・ネタバレ考察スレと、過去の話数（第${oldestN}話〜第${latestN}話）の本誌感想スレのまとめです。毎週の最新話に合わせて自動で更新されます。`;
    const url = `${SITE_URL}${hubPath(work)}`;

    const epLabel = (x) => `第${x.n}話${x.part ? `（${x.part}）` : ""}`;
    const latestEp = epFor(latest);
    const latestHtml = `<section class="latest">
<h2>${esc(work)} 最新話（第${latestN}話）の感想スレ</h2>
<p class="ep-name">${esc(epLabel(latest))}${latestEp ? `「${esc(latestEp.t)}」` : ""}</p>
<p><a class="thread" href="/t/${latest.thread.id}">${esc(latest.thread.title)}</a> <span class="meta">${count[latest.thread.id] || 0}レス${last[latest.thread.id] ? `・最終書き込み ${fmtDate(last[latest.thread.id])}` : ""}</span></p>
${latestEp ? `<p><a class="read" href="${esc(epUrl(latestEp))}" rel="noopener">📖 第${latestEp.n}話「${esc(latestEp.t)}」をマガポケ(公式)で読む</a></p>` : ""}
</section>`;

    const pastHtml = eps.length > 1 ? `<h2>過去の話数の感想スレ一覧（新しい順）</h2>
<ul class="ep-list">${eps.slice(1).map((x) => {
      const e = epFor(x);
      return `
  <li><span class="num">${esc(epLabel(x))}</span>${e ? `<span class="ep-t">「${esc(e.t)}」</span>` : ""} <a href="/t/${x.thread.id}">${esc(x.thread.title)}</a> <span class="meta">${count[x.thread.id] || 0}レス</span></li>`;
    }).join("")}
</ul>` : "";

    const html = `<!doctype html>
<html lang="ja">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(pageTitle)}</title>
<meta name="description" content="${esc(description)}">
<meta property="og:title" content="${esc(pageTitle)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${url}">
<link rel="canonical" href="${url}">
<style>
*{box-sizing:border-box}
body{font-family:'Hiragino Kaku Gothic ProN','Meiryo',sans-serif;background:#fff4f0;color:#222;max-width:680px;margin:0 auto;padding:16px;line-height:1.6}
h1{font-size:19px;color:#c04a00;margin-bottom:4px}
h2{font-size:15px;color:#e05a00;margin-top:24px;border-bottom:2px solid #e05a00;padding-bottom:4px}
.lead{font-size:14px;color:#444}
.latest{background:#fff;border:2px solid #e05a00;border-radius:8px;padding:4px 14px 10px}
.ep-name{font-weight:700;margin:4px 0}
.thread{font-weight:700;color:#c04a00}
.read{color:#2a5ca8}
.meta{color:#888;font-size:12px}
.ep-list{list-style:none;padding:0}
.ep-list li{border-bottom:1px solid #ecd2c2;padding:8px 0;font-size:14px}
.ep-list .num{font-weight:700;margin-right:4px}
.ep-list .ep-t{color:#555;margin-right:6px}
.ep-list a{color:#222}
.back{display:inline-block;margin-top:16px;color:#c04a00}
</style>
</head>
<body>
<h1>${esc(work)} 最新話 感想まとめ【ネタバレ注意】</h1>
<p class="lead">${esc(workFull)}の本誌最新話の感想・ネタバレ考察スレをまとめています。最新話は第${latestN}話。新しい話の感想スレが立つと、このページに自動で追加されます。</p>
${latestHtml}
${pastHtml}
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

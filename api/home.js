// クローラー(検索エンジン・広告審査のロボット)向けのトップページ。middleware.js から呼ばれる。
// サイト本体(index.html)はスレ一覧を画面を開いた後に読み込むため、ロボットには中身が空に見えていた。
// ここでは同じ内容(新着スレと冒頭の書き込み・キャラ別の登場回データベース・最新話まとめ)をHTMLで返す。
// 人間のブラウザは middleware を通らないので、今まで通り index.html がそのまま表示される。

const { withLayout } = require("./_lib/layout");
const { episodeThreads, hubPath } = require("./_lib/episode-threads");

const SUPABASE_URL = "https://xflcbgsonmvvzbefbreq.supabase.co";
const SUPABASE_KEY = "sb_publishable_in8cVtZwe3SbE0l6Y3Jf2Q_awVX6mJY";
const SITE_URL = "https://chara-moe-sokuhou.com";
const MIN_POSTS = 4; // 3レス以下のスレは検索・審査の対象外(サイト内では今まで通り見られる)

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

async function sbGet(path) {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` } });
  const j = await r.json();
  return Array.isArray(j) ? j : [];
}
async function sbGetAll(path) {
  const out = [];
  for (let off = 0; off < 50000; off += 1000) {
    const rows = await sbGet(`${path}&limit=1000&offset=${off}`);
    out.push(...rows);
    if (rows.length < 1000) break;
  }
  return out;
}
function fmtDate(iso) {
  const d = new Date(new Date(iso).getTime() + 9 * 3600000);
  return `${d.getUTCFullYear()}/${d.getUTCMonth() + 1}/${d.getUTCDate()}`;
}

module.exports = async function handler(req, res) {
  try {
    const [threads, posts, appearances] = await Promise.all([
      sbGet(`threads?caution_reason=is.null&select=id,title,work_tag,chara_tag,created_at&order=id.desc&limit=1000`),
      sbGetAll(`posts?deleted=eq.false&select=thread_id,body,created_at&order=id.asc`),
      sbGetAll(`chara_appearances?select=chara_tag&order=id.asc`),
    ]);

    const byThread = {};
    posts.forEach((p) => { (byThread[p.thread_id] = byThread[p.thread_id] || []).push(p); });
    const live = threads
      .filter((t) => (byThread[t.id] || []).length >= MIN_POSTS)
      .map((t) => {
        const ps = byThread[t.id];
        return { ...t, count: ps.length, first: ps[0].body, last: ps[ps.length - 1].created_at };
      })
      .sort((a, b) => (a.last < b.last ? 1 : -1));

    // キャラ別の登場回の件数(登場回データベース)
    const appearCount = {};
    appearances.forEach((a) => { if (a.chara_tag) appearCount[a.chara_tag] = (appearCount[a.chara_tag] || 0) + 1; });
    const charaThreads = {};
    threads.forEach((t) => { if (t.chara_tag) charaThreads[t.chara_tag] = (charaThreads[t.chara_tag] || 0) + 1; });
    const charas = Object.keys({ ...appearCount, ...charaThreads })
      .filter((n) => (appearCount[n] || 0) >= 3 || charaThreads[n])
      .sort((a, b) => (appearCount[b] || 0) - (appearCount[a] || 0) || a.localeCompare(b, "ja"));
    const totalAppear = appearances.length;

    // 作品ごとの「最新話 感想まとめ」
    const works = Array.from(new Set(threads.map((t) => t.work_tag).filter(Boolean)));
    const hubs = works
      .map((w) => ({ w, eps: episodeThreads(threads.filter((t) => t.work_tag === w)) }))
      .filter((x) => x.eps.length);

    const title = "ダラルズ｜キャラ萌え速報 - 叩きなし・キャラ萌え専用の匿名掲示板";
    const description = `叩きなし・キャラ萌え専用の匿名掲示板。マンガ・アニメのキャラ萌え・解釈・考察を安心して語り合えます。ブルーロックを中心に、キャラごとの登場回・活躍回データベース（${totalAppear}件）や最新話の感想スレも。`;

    const hubHtml = hubs.length ? `<h2>最新話の感想まとめ</h2>
<ul class="hubs">${hubs.map((x) => `<li><a href="${hubPath(x.w)}">${esc(x.w)} 最新話（第${x.eps[0].n}話）感想まとめ【ネタバレ注意】</a> <span class="meta">第${x.eps[x.eps.length - 1].n}話〜第${x.eps[0].n}話の感想スレ${x.eps.length}本</span></li>`).join("")}</ul>` : "";

    const threadHtml = `<h2>新着スレッド</h2>
<ul class="threads">${live.slice(0, 40).map((t) => `
<li><a class="tt" href="/t/${t.id}">${esc(t.title)}</a>
<div class="tags">${[t.work_tag, t.chara_tag].filter(Boolean).map(esc).join(" / ")}</div>
<p class="ex">${esc(String(t.first || "").replace(/\s+/g, " ").slice(0, 90))}</p>
<div class="meta">${t.count}レス・最終書き込み ${fmtDate(t.last)}</div></li>`).join("")}
</ul>`;

    const charaHtml = charas.length ? `<h2>キャラ別 登場回・活躍回データベース</h2>
<p class="lead">キャラクターごとに、原作・アニメで登場・活躍した回を「何巻・何話・どのくらい活躍したか（★）」で整理し、ファンの投票でランキングしています。登録済みの登場回は全${totalAppear}件。</p>
<ul class="charas">${charas.map((n) => `<li><a href="/c/${encodeURIComponent(n)}">${esc(n)}</a><span class="meta">${appearCount[n] ? `登場回${appearCount[n]}件` : ""}${charaThreads[n] ? `${appearCount[n] ? "・" : ""}スレ${charaThreads[n]}本` : ""}</span></li>`).join("")}</ul>` : "";

    const html = `<!doctype html>
<html lang="ja">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${SITE_URL}/">
<link rel="canonical" href="${SITE_URL}/">
<style>
*{box-sizing:border-box}
body{font-family:'Hiragino Kaku Gothic ProN','Meiryo',sans-serif;background:#fff4f0;color:#222;max-width:720px;margin:0 auto;padding:16px;line-height:1.6}
h1{font-size:19px;color:#c04a00;margin:0 0 6px}
h2{font-size:15px;color:#e05a00;margin-top:26px;border-bottom:2px solid #e05a00;padding-bottom:4px}
.lead{font-size:14px;color:#444}
ul{list-style:none;padding:0}
.threads li{background:#fff;border:1px solid #ecd2c2;border-radius:6px;padding:10px 12px;margin-bottom:8px}
.tt{font-weight:700;color:#c04a00;font-size:15px}
.tags{font-size:12px;color:#888}
.ex{font-size:13px;color:#444;margin:4px 0}
.meta{font-size:12px;color:#999;margin-left:6px}
.threads .meta{margin-left:0}
.charas{display:flex;flex-wrap:wrap;gap:6px}
.charas li{background:#fff;border:1px solid #ecd2c2;border-radius:999px;padding:4px 12px;font-size:13px}
.charas a{color:#222;font-weight:700}
.hubs li{margin-bottom:6px}
.hubs a{font-weight:700;color:#c04a00}
</style>
</head>
<body>
<h1>叩きなし・キャラ萌え専用の匿名掲示板</h1>
<p class="lead">「ダラルズ｜キャラ萌え速報」は、マンガ・アニメのキャラクターへの萌え・解釈・考察を、匿名で安心して語り合うための掲示板です。叩き・誹謗中傷を禁止し、推しへの愛を語ることに特化しています。現在はブルーロックの話題を中心に、毎週の本誌最新話の感想スレと、キャラクターごとの登場回・活躍回データベースを運営しています。</p>
${hubHtml}
${threadHtml}
${charaHtml}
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

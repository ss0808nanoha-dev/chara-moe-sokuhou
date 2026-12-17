// Googleがスレッド一覧・キャラ一覧を発見できるよう、閲覧注意タグの付いていないスレッドの
// /t/ID と、キャラ名タグ(スレ由来＋登場回由来)の /c/名前 一覧をサイトマップとして返す
// （閲覧注意スレは意図的に含めない＝検索に出さない）
// 各URLには <lastmod>(最終更新日時)を付ける:
//   /c/名前 … そのキャラの登場回が最後に登録された日時(登場回が無ければ、そのキャラのスレの最終書き込み)
//   /t/ID   … そのスレの最後の書き込み日時
//   トップ  … サイト全体で一番新しい日時
// ただし FLOOR より古い日時は FLOOR にそろえる(この日以降に作り直したページを Google に再取得してもらうため)

const { threadEpisodeNum, hubPath } = require("./_lib/episode-threads");

const SUPABASE_URL = "https://xflcbgsonmvvzbefbreq.supabase.co";
const SUPABASE_KEY = "sb_publishable_in8cVtZwe3SbE0l6Y3Jf2Q_awVX6mJY";
const SITE_URL = "https://chara-moe-sokuhou.com";
const FLOOR = "2026-12-06T00:00:00.000Z";
const PAGE = 1000;

const HEADERS = { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` };

async function sbGet(path) {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { headers: HEADERS });
  const j = await r.json();
  if (!Array.isArray(j)) throw new Error(`supabase: ${JSON.stringify(j).slice(0, 200)}`);
  return j;
}

// 1回で返る件数に上限があるので、少しずつずらして全部取る
async function sbGetAll(path) {
  const out = [];
  for (let offset = 0; offset < 100000; offset += PAGE) {
    const rows = await sbGet(`${path}&limit=${PAGE}&offset=${offset}`);
    out.push(...rows);
    if (rows.length < PAGE) break;
  }
  return out;
}

const later = (a, b) => (!a ? b : !b ? a : new Date(a) > new Date(b) ? a : b);
const lastmod = (t) => new Date(later(t, FLOOR)).toISOString();
const xmlEsc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const urlTag = (loc, t) => `  <url><loc>${xmlEsc(loc)}</loc><lastmod>${lastmod(t)}</lastmod></url>`;

module.exports = async function handler(req, res) {
  const threads = await sbGet(`threads?caution_reason=is.null&select=id,title,work_tag,chara_tag,created_at&order=id.desc`);

  // スレごとの最後の書き込み日時
  const threadLast = {};
  const threadCount = {};
  try {
    const posts = await sbGetAll(`posts?deleted=eq.false&select=thread_id,created_at&order=id.asc`);
    posts.forEach((p) => {
      threadLast[p.thread_id] = later(threadLast[p.thread_id], p.created_at);
      threadCount[p.thread_id] = (threadCount[p.thread_id] || 0) + 1;
    });
  } catch (e) {
    console.error(e);
  }

  // キャラごとの、登場回が最後に登録された日時
  // （スレがまだ無く、登場回だけ登録されているキャラも /c/名前 ページとして載せる）
  const appearLast = {};
  const appearCount = {};
  try {
    const rows = await sbGetAll(`chara_appearances?select=chara_tag,created_at&order=id.asc`);
    rows.forEach((a) => {
      if (!a.chara_tag) return;
      appearLast[a.chara_tag] = later(appearLast[a.chara_tag], a.created_at);
      appearCount[a.chara_tag] = (appearCount[a.chara_tag] || 0) + 1;
    });
  } catch (e) {
    console.error(e);
  }

  // 登場回の無いキャラは、そのキャラのスレの最終書き込みで代用
  const charaThreadLast = {};
  let siteLast = null;
  // 3レス以下のスレは中身が薄いので載せない(ページ側も noindex)。レスが増えれば自動で載る
  const threadUrls = threads.filter((t) => (threadCount[t.id] || 0) > 3).map((t) => {
    const last = later(threadLast[t.id], t.created_at);
    if (t.chara_tag) charaThreadLast[t.chara_tag] = later(charaThreadLast[t.chara_tag], last);
    siteLast = later(siteLast, last);
    return urlTag(`${SITE_URL}/t/${t.id}`, last);
  });

  // 作品ごとの「最新話 感想まとめ」(/ep/作品名)。その作品の話数スレの最後の書き込みを更新日時にする
  const hubLast = {};
  threads.forEach((t) => {
    if (threadEpisodeNum(t)) hubLast[t.work_tag] = later(hubLast[t.work_tag], later(threadLast[t.id], t.created_at));
  });
  const hubUrls = Object.keys(hubLast).map((w) => urlTag(`${SITE_URL}${hubPath(w)}`, hubLast[w]));

  const charaNames = Array.from(
    new Set([...threads.map((t) => t.chara_tag), ...Object.keys(appearLast)].filter(Boolean))
  );
  // 登場回が3件未満でスレも無いキャラは載せない(ページ側も noindex)。登場回が増えれば自動で載る
  const charaHasThread = new Set(threads.map((t) => t.chara_tag).filter(Boolean));
  const charaUrls = charaNames.filter((name) => (appearCount[name] || 0) >= 3 || charaHasThread.has(name)).map((name) => {
    const last = appearLast[name] || charaThreadLast[name];
    siteLast = later(siteLast, last);
    return urlTag(`${SITE_URL}/c/${encodeURIComponent(name)}`, last);
  });

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urlTag(`${SITE_URL}/`, siteLast)}
${hubUrls.join("\n")}
${urlTag(`${SITE_URL}/about.html`, null)}
${urlTag(`${SITE_URL}/contact.html`, null)}
${threadUrls.join("\n")}
${charaUrls.join("\n")}
</urlset>`;

  res.statusCode = 200;
  res.setHeader("Content-Type", "application/xml; charset=utf-8");
  res.setHeader("Cache-Control", "s-maxage=3600, stale-while-revalidate=7200");
  res.end(xml);
};

-- IPアドレスと合言葉を、サイトの外(公開のAPI)から読めないようにする。
--   posts.ip_address             … 開示請求に備えて保管するだけ。誰にも見せない
--   threads.op_password          … スレ主合言葉
--   chara_appearances.edit_password … 登場回の編集用合言葉
-- 合言葉の照合は、データベースの中の関数(verify_*)で行い、「合っている/違う/合言葉なし」だけを返す。
-- ※ このあと各テーブルに列を追加したときは、その列も下の grant select (...) に足すこと(足さないと読めない)。
-- Supabaseダッシュボードの SQL Editor でこのファイルの内容をそのまま実行してください。

-- ---------- posts: ip_address を読めない・書き換えられないようにする
revoke select, update on public.posts from anon, authenticated;
grant select (id, created_at, thread_id, name, body, uid, deleted, medal_hidden, post_lang)
  on public.posts to anon, authenticated;
grant update (name, body, deleted, medal_hidden) on public.posts to anon, authenticated;

-- ---------- threads: op_password を読めないようにする(合言葉があるかどうかだけ has_op_password で分かる)
alter table public.threads add column if not exists has_op_password boolean
  generated always as (op_password is not null) stored;
revoke select on public.threads from anon, authenticated;
grant select (id, created_at, title, cat, mag_tag, work_tag, chara_tag, kanso, op_uid, thumb_url, caution_reason, has_op_password)
  on public.threads to anon, authenticated;

-- ---------- chara_appearances: edit_password を読めないようにする
revoke select on public.chara_appearances from anon, authenticated;
grant select (id, created_at, chara_tag, label, note, uid, media_type, volume, level)
  on public.chara_appearances to anon, authenticated;

-- ---------- 合言葉の照合(null=合言葉が設定されていない / true=合っている / false=違う)
create or replace function public.verify_thread_password(p_thread_id bigint, p_password text)
returns boolean language sql stable security definer set search_path = public as $$
  select case when op_password is null then null else op_password = p_password end
  from threads where id = p_thread_id
$$;
create or replace function public.verify_appearance_password(p_appearance_id bigint, p_password text)
returns boolean language sql stable security definer set search_path = public as $$
  select case when edit_password is null then null else edit_password = p_password end
  from chara_appearances where id = p_appearance_id
$$;
revoke all on function public.verify_thread_password(bigint, text) from public;
revoke all on function public.verify_appearance_password(bigint, text) from public;
grant execute on function public.verify_thread_password(bigint, text) to anon, authenticated;
grant execute on function public.verify_appearance_password(bigint, text) to anon, authenticated;

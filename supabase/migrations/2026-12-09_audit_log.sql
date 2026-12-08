-- 開示請求への備え: 書き込み・スレ立て・登場回の「誰が(IP)・いつ・何を」を、管理者だけが見られる記録(audit_log)に残す。
--   - スレ立て(threads)       … 作成・変更・削除
--   - 登場回(chara_appearances) … 登録・編集・削除
--   - 書き込み(posts)          … 変更・削除(削除で本文と名前を空にする前の内容も残る)。作成時のIPは posts.ip_address に記録済み
-- IPは、サイトからデータベースへの通信に付いてくる情報(x-forwarded-for の先頭)から取る。
-- audit_log はサイトの外(公開のAPI)からは読めない・書けない。Supabaseダッシュボードの Table Editor / SQL Editor でだけ見られる。
-- 記録に失敗しても、書き込み自体は止めない(サイトが止まらないように)。
-- Supabaseダッシュボードの SQL Editor でこのファイルの内容をそのまま実行してください。

create table if not exists public.audit_log (
  id bigserial primary key,
  created_at timestamptz not null default now(),
  table_name text not null,
  row_id bigint,
  action text not null,          -- insert / update / delete
  ip_address text,
  user_agent text,
  old_data jsonb,                -- 変更・削除の前の内容
  new_data jsonb                 -- 作成・変更の後の内容
);
create index if not exists audit_log_lookup on public.audit_log (table_name, row_id);
alter table public.audit_log enable row level security;   -- 公開用の許可(ポリシー)は作らない＝外からは見えない
revoke all on public.audit_log from anon, authenticated;
revoke all on sequence public.audit_log_id_seq from anon, authenticated;

create or replace function public.audit_write() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  h json;
  ip text;
begin
  begin
    h := nullif(current_setting('request.headers', true), '')::json;
    ip := coalesce(
      nullif(trim(split_part(coalesce(h->>'x-forwarded-for', ''), ',', 1)), ''),
      h->>'cf-connecting-ip',
      h->>'x-real-ip');
    insert into audit_log (table_name, row_id, action, ip_address, user_agent, old_data, new_data)
    values (
      TG_TABLE_NAME,
      case when TG_OP = 'DELETE' then (to_jsonb(OLD)->>'id')::bigint else (to_jsonb(NEW)->>'id')::bigint end,
      lower(TG_OP),
      ip,
      left(h->>'user-agent', 300),
      case when TG_OP in ('UPDATE', 'DELETE') then to_jsonb(OLD) end,
      case when TG_OP in ('INSERT', 'UPDATE') then to_jsonb(NEW) end);
  exception when others then
    null; -- 記録に失敗しても書き込みは通す
  end;
  if TG_OP = 'DELETE' then return OLD; end if;
  return NEW;
end;
$$;
revoke all on function public.audit_write() from public, anon, authenticated;

drop trigger if exists audit_threads on public.threads;
create trigger audit_threads after insert or update or delete on public.threads
  for each row execute function public.audit_write();

drop trigger if exists audit_chara_appearances on public.chara_appearances;
create trigger audit_chara_appearances after insert or update or delete on public.chara_appearances
  for each row execute function public.audit_write();

drop trigger if exists audit_posts on public.posts;
create trigger audit_posts after update or delete on public.posts
  for each row execute function public.audit_write();

create extension if not exists pgcrypto with schema extensions;
create table accounts(id serial primary key, username text unique, hash text, role text default 'class', label text, fails int default 0, locked_until timestamptz, help boolean default false);
create table sessions(token uuid primary key default gen_random_uuid(), account_id int references accounts, last_seen timestamptz default now(), out boolean default false);
create table students(id serial primary key, class_id int references accounts, name text, voted boolean default false);
create table parties(id int primary key, name text, leader text, logo text);
create table ballots(id uuid primary key default gen_random_uuid(), party_id int references parties, minute timestamptz);
create table election(one boolean primary key default true check(one), status text default 'ready', starts_at timestamptz default now()+interval '30 days', ends_at timestamptz default now()+interval '30 days 60 minutes', paused_at timestamptz);
create table logs(id bigserial primary key, at timestamptz default now(), who text, what text);
insert into election default values;
insert into parties select i,'Party '||i,'Leader '||i,'/logos/'||i||'.svg' from generate_series(1,8) i;

create function no_edit() returns trigger language plpgsql as $$begin raise exception 'Log is read only'; end$$;
create trigger logs_locked before update or delete or truncate on logs execute function no_edit();

do $$declare t text; begin foreach t in array array['accounts','sessions','students','parties','ballots','election','logs'] loop
 execute format('alter table %I enable row level security',t); execute format('revoke all on %I from anon, authenticated',t); end loop; end$$;

create function phase() returns text language sql stable security definer set search_path=public as $$
 select case when status='paused' then 'paused' when status='stopped' or now()>=ends_at then 'stopped'
 when status='running' or now()>=starts_at then 'running' else 'ready' end from election$$;
create function who(t uuid) returns accounts language plpgsql security definer set search_path=public as $$
declare a accounts; begin
 update sessions set last_seen=now() where token=t and not out;
 select x.* into a from accounts x join sessions s on s.account_id=x.id where s.token=t and not s.out;
 if a.id is null then raise exception 'Please log in again'; end if; return a; end$$;
create function public_info() returns json language sql security definer set search_path=public as $$
 select json_build_object('status',phase(),'starts',starts_at,'ends',ends_at,'paused',paused_at,'now',now(),
 'parties',(select json_agg(p order by id) from parties p)) from election$$;

create function login(u text,p text) returns json language plpgsql security definer set search_path=public,extensions as $$
declare a accounts; t uuid; begin
 select * into a from accounts where upper(regexp_replace(username,'[ /]','','g'))=upper(regexp_replace(u,'[ /]','','g')) for update;
 if a.id is null then return json_build_object('error','Wrong username or password'); end if;
 if a.locked_until>now() then return json_build_object('error','Locked for 5 minutes'); end if;
 if a.hash<>crypt(p,a.hash) then
  update accounts set fails=fails+1, locked_until=case when fails>=4 then now()+interval '5 min' end where id=a.id;
  insert into logs(who,what) values(a.username,'failed login');
  return json_build_object('error','Wrong username or password'); end if;
 update accounts set fails=0, locked_until=null where id=a.id;
 insert into sessions(account_id) values(a.id) returning token into t;
 insert into logs(who,what) values(a.username,'login');
 return json_build_object('token',t,'role',a.role,'label',a.label); end$$;

create function logout(t uuid) returns void language sql security definer set search_path=public as $$
 update sessions set out=true where token=t$$;
create function class_state(t uuid) returns json language plpgsql security definer set search_path=public as $$
declare a accounts:=who(t); begin
 return json_build_object('help',a.help,'students',(select coalesce(json_agg(json_build_object('id',id,'name',name,'voted',voted) order by name),'[]') from students where class_id=a.id)); end$$;
create function cast_vote(t uuid,s int,party int) returns void language plpgsql security definer set search_path=public as $$
declare a accounts:=who(t); begin
 perform 1 from election for share;
 if phase()<>'running' then raise exception 'Voting is not open'; end if;
 if not exists(select 1 from parties where id=party) then raise exception 'Unknown party'; end if;
 update students set voted=true where id=s and class_id=a.id and not voted;
 if not found then raise exception 'This student already voted'; end if;
 insert into ballots(party_id,minute) values(party,date_trunc('minute',now())); end$$;
create function set_help(t uuid,v boolean) returns void language plpgsql security definer set search_path=public as $$
declare a accounts:=who(t); begin
 update accounts set help=v where id=a.id;
 insert into logs(who,what) values(a.username,case when v then 'asked for help' else 'help closed' end); end$$;

create function admin_data(t uuid) returns json language plpgsql security definer set search_path=public as $$
declare a accounts:=who(t); begin
 if a.role<>'admin' then raise exception 'Admin only'; end if;
 return json_build_object(
 'classes',(select json_agg(x order by x.id) from (select c.id,c.label,c.help,
   (select count(*) from students where class_id=c.id) total,
   (select count(*) from students where class_id=c.id and voted) voted,
   case when exists(select 1 from sessions where account_id=c.id and not out and last_seen>now()-interval '8 sec') then 'Active'
        when exists(select 1 from sessions where account_id=c.id and not out) then 'Offline'
        when exists(select 1 from sessions where account_id=c.id) then 'Logged out' else 'Not logged in' end state
   from accounts c where c.role='class') x),
 'tally',(select json_agg(x order by x.id) from (select p.id,p.name,p.leader,count(b.id) votes from parties p left join ballots b on b.party_id=p.id group by p.id) x),
 'minutes',(select coalesce(json_agg(x order by x.minute),'[]') from (select minute,party_id,count(*) n from ballots group by 1,2) x),
 'students',(select json_agg(x order by x.class,x.name) from (select c.label class,s.name,s.voted from students s join accounts c on c.id=s.class_id) x),
 'logs',(select coalesce(json_agg(l order by l.id),'[]') from logs l)); end$$;

create function control(t uuid,act text,start_time timestamptz default null) returns void language plpgsql security definer set search_path=public as $$
declare a accounts:=who(t); e election; begin
 if a.role<>'admin' then raise exception 'Admin only'; end if;
 select * into e from election for update;
 if act='schedule' and phase()='ready' then update election set starts_at=start_time, ends_at=start_time+interval '60 min' where one;
 elsif act='start' and phase()='ready' then update election set status='running', starts_at=now(), ends_at=now()+interval '60 min' where one;
 elsif act='pause' and phase()='running' then update election set status='paused', paused_at=now() where one;
 elsif act='resume' and phase()='paused' then update election set status='running', ends_at=ends_at+(now()-paused_at), paused_at=null where one;
 elsif act='stop' and phase() in('running','paused') then update election set status='stopped', ends_at=now(), paused_at=null where one;
 else raise exception 'Not possible right now'; end if;
 insert into logs(who,what) values(a.username,act); end$$;

revoke execute on function who(uuid), phase(), no_edit() from public, anon, authenticated;

notify pgrst, 'reload schema';

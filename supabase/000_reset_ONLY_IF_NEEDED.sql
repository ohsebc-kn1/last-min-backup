-- WARNING: permanently deletes all election accounts, students, votes and logs.
-- Run only if 001_election.sql says something "already exists".
drop table if exists ballots, students, sessions, accounts, parties, election, logs cascade;
drop function if exists no_edit(), phase(), who(uuid), public_info(), login(text,text), logout(uuid),
 class_state(uuid), cast_vote(uuid,int,int), set_help(uuid,boolean), admin_data(uuid), control(uuid,text,timestamptz) cascade;

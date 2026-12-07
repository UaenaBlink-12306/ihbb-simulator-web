-- Run against a migrated test database. All changes roll back.
begin;
do $test$
declare teacher uuid; student uuid; cls uuid:=gen_random_uuid(); aid uuid:=gen_random_uuid();
  saved public.assignment_submissions%rowtype; receipt jsonb;
begin
  select id into teacher from public.profiles where role='teacher' limit 1;
  select id into student from public.profiles where role='student' limit 1;
  insert into public.classes(id,teacher_id,name,code) values(cls,teacher,'Homework review QA',substr(md5(cls::text),1,6));
  insert into public.class_students(class_id,student_id) values(cls,student);
  insert into public.assignments(id,class_id,teacher_id,title) values(aid,cls,teacher,'Review QA');
  insert into public.assignment_questions(assignment_id,question_id,question_text,answer_text,aliases) values
    (aid,'qa1','First?','Alpha','[]'),(aid,'qa2','Second?','Beta','[]'),(aid,'qa3','Third?','Gamma','[]');
  insert into public.user_drill_sessions(user_id,client_session_id,ts,total,correct,items,results,meta) values(student,'homework-ruling-qa',1,2,1,
    '["qa1","qa2","qa3"]','[true,false,null]',jsonb_build_array('{}'::jsonb,jsonb_build_object('assignment_id',aid,'retry_mode','first','client_attempt_id','r2'),
        jsonb_build_object('assignment_id',aid,'retry_mode','first','client_attempt_id','r3')));
  set local role service_role;
  receipt:=public.save_assignment_ruling(aid,student,'qa2','r2','Zeta',false,'Different letter','Beta','[]','Second?');
  reset role;
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',student::text,true);
  saved:=public.submit_assignment_attempts(aid,'[
    {"question_id":"qa1","answer":"Alpha","client_attempt_id":"r1"},
    {"question_id":"qa2","answer":"Zeta","client_attempt_id":"r2","review_requested":true},
    {"question_id":"qa3","answer":"A variant","client_attempt_id":"r3","system_correct":true,"correct":true}]');
  if (saved.total,saved.correct,saved.pending_count,saved.review_count)<>(2,1,1,2) then raise exception 'wrong pending/review counts'; end if;
  if not exists(select 1 from public.user_wrong_questions where user_id=student and question_id='qa2' and homework_attempt_id='r2') then raise exception 'confirmed miss missing'; end if;
  if exists(select 1 from public.user_wrong_questions where user_id=student and question_id='qa3') then raise exception 'pending counted as a miss'; end if;
  if has_function_privilege('authenticated','public.save_assignment_ruling(uuid,uuid,text,text,text,boolean,text,text,jsonb,text)','execute') then raise exception 'students can issue grade receipts'; end if;
  saved:=public.request_assignment_review(aid,'qa2');
  if saved.review_count<>2 then raise exception 'duplicate student request'; end if;
  perform set_config('request.jwt.claim.sub',teacher::text,true);
  saved:=public.review_assignment_answer(aid,student,'qa2','correct');
  if (saved.total,saved.correct,saved.pending_count,saved.review_count)<>(2,2,1,1) then raise exception 'wrong corrected counts'; end if;
  if exists(select 1 from public.user_wrong_questions where user_id=student and question_id='qa2') then raise exception 'false miss survived'; end if;
  saved:=public.review_assignment_answer(aid,student,'qa2','correct');
  if jsonb_array_length(saved.grading_overrides->'qa2'->'history')<>1 then raise exception 'duplicate review'; end if;
  saved:=public.review_assignment_answer(aid,student,'qa3','incorrect');
  if (saved.total,saved.correct,saved.pending_count,saved.review_count)<>(3,2,0,0) then raise exception 'pending resolution incorrect'; end if;
  saved:=public.review_assignment_answer(aid,student,'qa3','reset');
  if (saved.total,saved.correct,saved.pending_count,saved.review_count)<>(2,2,1,1) then raise exception 'pending reset incorrect'; end if;
  if exists(select 1 from public.user_wrong_questions where user_id=student and question_id='qa3') then raise exception 'reset miss survived'; end if;
  if not exists(select 1 from public.user_drill_sessions where user_id=student and client_session_id='homework-ruling-qa'
    and results='[true,true,null]'::jsonb and total=2 and correct=2) then raise exception 'session marks were not reconciled'; end if;
end $test$;
rollback;

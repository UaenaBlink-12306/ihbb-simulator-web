begin;

-- Homework grades are authored by the grader or the assignment teacher. Browser
-- submissions carry answers and review requests, never trusted score fields.
alter table public.assignment_submissions
  add column if not exists pending_count integer not null default 0,
  add column if not exists review_count integer not null default 0;
alter table public.user_wrong_questions add column if not exists homework_attempt_id text;

create table if not exists ihbb_private.assignment_rulings (
  assignment_id uuid not null references public.assignments(id) on delete cascade,
  student_id uuid not null references auth.users(id) on delete cascade,
  question_id text not null, attempt_id text not null, answer text not null,
  expected text not null, aliases jsonb not null, prompt text not null,
  correct boolean not null, reason text not null,
  primary key (assignment_id,student_id,question_id,attempt_id)
);
revoke all on ihbb_private.assignment_rulings from public, anon, authenticated;

create or replace function public.save_assignment_ruling(p_assignment uuid,p_student uuid,p_question text,
  p_attempt text,p_answer text,p_correct boolean,p_reason text,p_expected text,p_aliases jsonb,p_prompt text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r ihbb_private.assignment_rulings%rowtype;
begin
  if not exists(select 1 from public.assignment_questions q join public.assignments a on a.id=q.assignment_id
      join public.class_students cs on cs.class_id=a.class_id where a.id=p_assignment and q.question_id=p_question
      and cs.student_id=p_student and q.answer_text=p_expected and q.question_text=p_prompt
      and coalesce(q.aliases,'[]'::jsonb)=p_aliases)
      or length(p_answer)>500 or length(p_attempt) not between 1 and 120 then raise exception 'Invalid assignment'; end if;
  insert into ihbb_private.assignment_rulings values
    (p_assignment,p_student,p_question,p_attempt,p_answer,p_expected,p_aliases,p_prompt,p_correct,left(p_reason,1500))
    on conflict do nothing;
  select * into strict r from ihbb_private.assignment_rulings where assignment_id=p_assignment and student_id=p_student
    and question_id=p_question and attempt_id=p_attempt and answer=p_answer and expected=p_expected and aliases=p_aliases and prompt=p_prompt;
  return jsonb_build_object('correct',r.correct,'reason',r.reason);
end $$;
revoke all on function public.save_assignment_ruling(uuid,uuid,text,text,text,boolean,text,text,jsonb,text) from public,anon,authenticated;
grant execute on function public.save_assignment_ruling(uuid,uuid,text,text,text,boolean,text,text,jsonb,text) to service_role;

create or replace function public.submit_assignment_attempts(p_assignment_id uuid, p_attempts jsonb)
returns public.assignment_submissions language plpgsql security definer set search_path='' as $$
declare caller uuid:=auth.uid(); n integer; pending integer:=0; right_count integer:=0; reviews integer:=0;
  attempts jsonb:='[]'; x jsonb; q public.assignment_questions%rowtype; r ihbb_private.assignment_rulings%rowtype;
  verdict boolean; requested boolean; why text; saved public.assignment_submissions%rowtype; receipt_id text;
begin
  if caller is null or not exists(select 1 from public.assignments a join public.class_students cs on cs.class_id=a.class_id
    where a.id=p_assignment_id and cs.student_id=caller) then raise exception 'assignment unavailable'; end if;
  -- Serialize retries and never replace a teacher's ruling with a resubmission.
  perform pg_advisory_xact_lock(hashtextextended(p_assignment_id::text || caller::text,0));
  select * into saved from public.assignment_submissions where assignment_id=p_assignment_id and student_id=caller and verified;
  if found then return saved; end if;
  select count(*) into n from public.assignment_questions where assignment_id=p_assignment_id;
  if p_attempts is null or jsonb_typeof(p_attempts)<>'array' or n not between 1 and 200 or jsonb_array_length(p_attempts)<>n or
     (select count(distinct a->>'question_id') from jsonb_array_elements(p_attempts) a)<>n then raise exception 'attempt set does not match assignment'; end if;
  for x in select value from jsonb_array_elements(p_attempts) loop
    select * into q from public.assignment_questions where assignment_id=p_assignment_id and question_id=x->>'question_id';
    if not found or jsonb_typeof(x->'answer') is distinct from 'string' or length(x->>'answer')>500 then raise exception 'invalid assignment attempt'; end if;
    receipt_id:=coalesce(nullif(left(x->>'client_attempt_id',120),''),p_assignment_id::text || '/' || q.question_id);
    select * into r from ihbb_private.assignment_rulings rr where rr.assignment_id=p_assignment_id and rr.student_id=caller
      and rr.question_id=q.question_id and rr.attempt_id=receipt_id and rr.answer=x->>'answer' and rr.expected=q.answer_text
      and rr.aliases=coalesce(q.aliases,'[]') and rr.prompt=q.question_text;
    if found then verdict:=r.correct; why:=r.reason;
    elsif trim(x->>'answer')='' then verdict:=false; why:='No answer submitted.';
    elsif lower(trim(x->>'answer'))=lower(trim(q.answer_text)) or exists(select 1 from jsonb_array_elements_text(coalesce(q.aliases,'[]')) a
      where lower(trim(a))=lower(trim(x->>'answer'))) then verdict:=true; why:='Matched the official answer key.';
    else verdict:=null; why:='Awaiting a teacher ruling.'; end if;
    requested:=verdict is null or x->'review_requested'='true'::jsonb;
    attempts:=attempts||jsonb_build_array(jsonb_build_object('question_id',q.question_id,'answer',x->>'answer',
      'question_text',q.question_text,'expected_answer',q.answer_text,'aliases',q.aliases,
      'buzz_seconds',case when jsonb_typeof(x->'buzz_seconds')='number' then x->'buzz_seconds' end,
      'client_attempt_id',receipt_id,'system_correct',verdict,'reason',why,'review_requested',coalesce(requested,false)));
    if verdict is null then pending:=pending+1; elsif verdict then right_count:=right_count+1;
    else
      insert into public.user_wrong_questions(user_id,question_id,homework_attempt_id) values(caller,q.question_id,receipt_id)
        on conflict(user_id,question_id) do nothing;
    end if;
    if requested then reviews:=reviews+1; end if;
  end loop;
  insert into public.assignment_submissions(assignment_id,student_id,total,correct,verified,attempts,pending_count,review_count,submitted_at)
    values(p_assignment_id,caller,n-pending,right_count,true,attempts,pending,reviews,now())
    on conflict(assignment_id,student_id) do update set total=excluded.total,correct=excluded.correct,verified=true,
      attempts=excluded.attempts,pending_count=excluded.pending_count,review_count=excluded.review_count,submitted_at=excluded.submitted_at
    returning * into saved;
  return saved;
end $$;
revoke all on function public.submit_assignment_attempts(uuid,jsonb) from public,anon;
grant execute on function public.submit_assignment_attempts(uuid,jsonb) to authenticated;

create or replace function public.review_assignment_answer(p_assignment_id uuid,p_student_id uuid,p_question_id text,p_action text)
returns public.assignment_submissions language plpgsql security definer set search_path='' as $$
declare caller uuid:=auth.uid(); saved public.assignment_submissions%rowtype; x jsonb; prev jsonb;
  original boolean; before_grade boolean; after_grade boolean; active boolean; request boolean; aid text; other_aid text; session_row record; updated_results jsonb; updated_meta jsonb;
begin
  if caller is null or not exists(select 1 from public.assignments a join public.classes c on c.id=a.class_id
    where a.id=p_assignment_id and c.teacher_id=caller and a.teacher_id=caller) then raise exception 'only the assignment teacher can override grades'; end if;
  if p_action is null or p_action not in ('correct','incorrect','reset') then raise exception 'invalid grade action'; end if;
  select * into strict saved from public.assignment_submissions where assignment_id=p_assignment_id and student_id=p_student_id and verified for update;
  select a into x from jsonb_array_elements(saved.attempts) a where a->>'question_id'=p_question_id and a ? 'answer';
  if x is null then raise exception 'saved answer unavailable'; end if;
  if not x ? 'system_correct' then
    -- The old rows used exact matching. Keep their original marks and guarded
    -- correction implementation instead of reinterpreting historical grades.
    if p_action='incorrect' then raise exception 'legacy review supports marking correct and undo'; end if;
    return ihbb_private.override_assignment_grade(p_assignment_id,p_student_id,p_question_id,p_action='correct');
  end if;
  original:=(x->>'system_correct')::boolean; prev:=saved.grading_overrides->p_question_id;
  active:=coalesce((prev->>'active')::boolean,false); request:=coalesce((x->>'review_requested')::boolean,false);
  before_grade:=case when active then (prev->>'correct')::boolean else original end;
  after_grade:=case when p_action='reset' then original else p_action='correct' end;
  if (p_action='reset' and not active) or (active and p_action<>'reset' and after_grade is not distinct from before_grade) then return saved; end if;
  update public.assignment_submissions set
    total=total+(after_grade is not null)::int-(before_grade is not null)::int,
    correct=correct+coalesce(after_grade::int,0)-coalesce(before_grade::int,0),
    pending_count=pending_count+(after_grade is null)::int-(before_grade is null)::int,
    review_count=review_count+case when request and p_action='reset' then 1 when request and not active then -1 else 0 end,
    grading_overrides=jsonb_set(grading_overrides,array[p_question_id],jsonb_build_object('active',p_action<>'reset',
      'correct',after_grade,'original_correct',original,'teacher_id',caller,'reviewed_at',now(),
      'history',coalesce(prev->'history','[]')||jsonb_build_array(jsonb_build_object('action',p_action,'teacher_id',caller,'reviewed_at',now()))))
    where id=saved.id returning * into saved;
  aid:=x->>'client_attempt_id';
  if after_grade is false then
    insert into public.user_wrong_questions(user_id,question_id,homework_attempt_id) values(p_student_id,p_question_id,aid)
      on conflict(user_id,question_id) do nothing;
  else
    -- Keep this question if a different assignment also has a confirmed miss.
    select a->>'client_attempt_id' into other_aid from public.assignment_submissions s cross join lateral jsonb_array_elements(s.attempts) a
      where s.student_id=p_student_id and s.id<>saved.id and a->>'question_id'=p_question_id and a ? 'system_correct'
      and (case when (s.grading_overrides->p_question_id->>'active')::boolean then (s.grading_overrides->p_question_id->>'correct')::boolean
        else (a->>'system_correct')::boolean end) is false limit 1;
    if other_aid is null then
      delete from public.user_wrong_questions where user_id=p_student_id and question_id=p_question_id and homework_attempt_id=aid;
    else
      update public.user_wrong_questions set homework_attempt_id=other_aid where user_id=p_student_id and question_id=p_question_id and homework_attempt_id=aid;
    end if;
  end if;
  update public.user_coach_attempts set correct=coalesce(after_grade,true) where user_id=p_student_id and question_id=p_question_id and client_attempt_id=aid;
  for session_row in select s.id,s.results,s.meta,(m.ordinality-1)::integer as ix
      from public.user_drill_sessions s cross join lateral jsonb_array_elements(s.meta) with ordinality m
      where s.user_id=p_student_id and m.value->>'assignment_id'=p_assignment_id::text
        and m.value->>'retry_mode'='first' and m.value->>'client_attempt_id'=aid for update of s loop
    updated_results:=jsonb_set(session_row.results,array[session_row.ix::text],coalesce(to_jsonb(after_grade),'null'::jsonb));
    updated_meta:=jsonb_set(session_row.meta,array[session_row.ix::text],
      (session_row.meta->session_row.ix)||jsonb_build_object('status',case when after_grade then 'correct'
        when after_grade is false then 'incorrect' else 'pending' end,'review_requested',p_action='reset' and request,
        'reason',case when p_action='reset' then x->>'reason' else 'Teacher ruling.' end));
    update public.user_drill_sessions set results=updated_results,meta=updated_meta,
      total=(select count(*) from jsonb_array_elements(updated_results) v where jsonb_typeof(v)='boolean'),
      correct=(select count(*) from jsonb_array_elements(updated_results) v where v='true'::jsonb) where id=session_row.id;
  end loop;
  return saved;
end $$;
revoke all on function public.review_assignment_answer(uuid,uuid,text,text) from public,anon;
grant execute on function public.review_assignment_answer(uuid,uuid,text,text) to authenticated;

-- Existing clients calling the boolean API still use the new checked path.
create or replace function public.override_assignment_grade(p_assignment_id uuid,p_student_id uuid,p_question_id text,p_mark_correct boolean)
returns public.assignment_submissions language sql security invoker set search_path='' as $$
  select public.review_assignment_answer(p_assignment_id,p_student_id,p_question_id,
    case when p_mark_correct then 'correct' when not p_mark_correct then 'reset' end);
$$;
revoke execute on function ihbb_private.override_assignment_grade(uuid,uuid,text,boolean) from authenticated;

create or replace function public.request_assignment_review(p_assignment_id uuid,p_question_id text)
returns public.assignment_submissions language plpgsql security definer set search_path='' as $$
declare saved public.assignment_submissions%rowtype; item jsonb; ix integer;
begin
  select * into strict saved from public.assignment_submissions
    where student_id=auth.uid() and assignment_id=p_assignment_id and verified for update;
  select a.value,(a.ordinality-1)::integer into item,ix from jsonb_array_elements(saved.attempts) with ordinality a
    where a.value->>'question_id'=p_question_id and a.value ? 'system_correct';
  if item is null then raise exception 'saved answer unavailable'; end if;
  if coalesce((item->>'review_requested')::boolean,false) or coalesce((saved.grading_overrides->p_question_id->>'active')::boolean,false) then return saved; end if;
  update public.assignment_submissions set attempts=jsonb_set(attempts,array[ix::text,'review_requested'],'true'),review_count=review_count+1
    where id=saved.id returning * into saved;
  return saved;
end $$;
revoke all on function public.request_assignment_review(uuid,text) from public,anon;
grant execute on function public.request_assignment_review(uuid,text) to authenticated;

commit;

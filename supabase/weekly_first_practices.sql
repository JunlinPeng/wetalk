-- Last complete Monday-to-Sunday week in Shanghai. Requires the reporting view.
with period as (
  select date_trunc('week', current_timestamp at time zone 'Asia/Shanghai')::date - 7 as week_start
), sources(source) as (values ('social'), ('student_group'), ('unknown'))
select p.week_start, p.week_start + 6 as week_end, s.source,
       coalesce(w.first_practices, 0) as first_practices
from period p cross join sources s
left join wetalk_reporting.weekly_first_practices w
  on w.week_start = p.week_start and w.source = s.source
order by s.source;

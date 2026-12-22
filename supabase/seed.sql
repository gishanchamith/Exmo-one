-- Demo initialization only. This creates no people and grants no access.
insert into public.event_editions (name, year, description, phase)
select 'EXMO', 2027, 'University-wide exhibition edition.', 'planning'
where not exists (select 1 from public.event_editions where name = 'EXMO' and year = 2027);

with edition as (
  select id from public.event_editions where name = 'EXMO' and year = 2027
), root as (
  insert into public.organizational_units (event_edition_id, name, unit_type, description)
  select edition.id, 'Executive Committee', 'executive', 'University-wide event leadership.'
  from edition
  where not exists (
    select 1 from public.organizational_units u where u.event_edition_id = edition.id and u.name = 'Executive Committee'
  )
  returning id, event_edition_id
), executive as (
  select u.id, u.event_edition_id from public.organizational_units u
  join edition e on e.id = u.event_edition_id where u.name = 'Executive Committee' limit 1
)
insert into public.organizational_units (event_edition_id, parent_id, name, unit_type)
select executive.event_edition_id, executive.id, committee.name, 'committee'
from executive
cross join (values
  ('Marketing Committee'),
  ('Finance Committee'),
  ('Public Relations Committee'),
  ('Programme & Logistics Committee')
) as committee(name)
where not exists (
  select 1 from public.organizational_units existing
  where existing.event_edition_id = executive.event_edition_id and existing.parent_id = executive.id and existing.name = committee.name
);

with committees as (
  select u.id, u.event_edition_id, u.name
  from public.organizational_units u
  join public.event_editions e on e.id = u.event_edition_id
  where e.name = 'EXMO' and e.year = 2027
    and u.name in ('Marketing Committee', 'Finance Committee', 'Public Relations Committee', 'Programme & Logistics Committee')
), subcommittees(parent_name, subcommittee_name) as (
  values
    ('Marketing Committee', 'Design'),
    ('Marketing Committee', 'Publicity'),
    ('Marketing Committee', 'Editorial'),
    ('Marketing Committee', 'Media Production'),
    ('Finance Committee', 'Budget Management'),
    ('Finance Committee', 'Sponsorship Outreach'),
    ('Finance Committee', 'Compliance'),
    ('Public Relations Committee', 'School Outreach'),
    ('Public Relations Committee', 'Industry & Public Outreach'),
    ('Public Relations Committee', 'Alumni Relations'),
    ('Programme & Logistics Committee', 'Technical'),
    ('Programme & Logistics Committee', 'Events'),
    ('Programme & Logistics Committee', 'Exhibit'),
    ('Programme & Logistics Committee', 'Day Programme'),
    ('Programme & Logistics Committee', 'Logistics & Operations'),
    ('Programme & Logistics Committee', 'Decorations')
)
insert into public.organizational_units (event_edition_id, parent_id, name, unit_type)
select committees.event_edition_id, committees.id, subcommittees.subcommittee_name, 'subcommittee'
from committees
join subcommittees on subcommittees.parent_name = committees.name
where not exists (
  select 1 from public.organizational_units existing
  where existing.event_edition_id = committees.event_edition_id
    and existing.parent_id = committees.id
    and existing.name = subcommittees.subcommittee_name
);

insert into public.roles (event_edition_id, name, description, permissions, is_system_role)
select e.id, role.name, role.description, role.permissions::jsonb, true
from public.event_editions e
cross join (values
  ('Chairperson', 'Strategic event leadership.', '["event.read","reports.read","reports.read_all","reports.review","reports.review_all","approvals.decide","organization.manage","members.manage","members.read","roles.manage","tasks.read","tasks.manage","audit.read","projects.manage","meetings.manage","meetings.read","requests.manage","requests.review","reports.manage","risks.read","risks.manage","departments.read","eventprep.manage","operations.manage","incidents.manage","incidents.report","announcements.publish","post_event.manage","post_event.review","exports.read","event.archive","people.manage"]'),
  ('Vice Chairperson', 'University-wide operational coordination.', '["event.read","tasks.read","tasks.manage","risks.read","requests.coordinate","organization.manage","members.manage","members.read","audit.read","projects.manage","meetings.manage","meetings.read","requests.manage","requests.review","reports.read","reports.read_all","reports.review","reports.review_all","reports.manage","risks.manage","departments.read","eventprep.manage","operations.manage","incidents.manage","incidents.report","announcements.publish","post_event.manage","post_event.review","exports.read","people.manage"]'),
  ('Executive Officer', 'Documentation, updates, and alignment across committees.', '["event.read","reports.read","reports.read_all","reports.review","reports.review_all","requests.read","tasks.read","members.read","audit.read","meetings.read","meetings.manage","risks.read","departments.read"]'),
  ('Committee Head', 'Leads a main committee and its subcommittees.', '["unit.read","unit.manage","projects.manage","tasks.manage","members.manage","members.read","people.manage","meetings.manage","meetings.read","requests.manage","requests.review","reports.submit","reports.read_all","reports.review","risks.manage","departments.read","eventprep.manage","operations.manage","incidents.manage","incidents.report","announcements.publish","post_event.contribute","exports.read"]'),
  ('Assistant Committee Head', 'Supports the main committee head and coordinates unit work.', '["unit.read","tasks.read","tasks.manage","members.read","members.manage","people.manage","reports.submit","reports.read_all","requests.read","risks.create","meetings.manage","meetings.read","requests.manage","requests.review","risks.manage"]'),
  ('Executive Committee Representative (ECR)', 'Represents an assigned main committee in executive coordination. Cross-committee progress is aggregate-only.', '["unit.read","tasks.read","reports.read","requests.read","meetings.read","members.read","departments.read"]'),
  ('Programme Head', 'Leads programme responsibilities in Programme & Logistics.', '["unit.read","unit.manage","projects.manage","tasks.manage","members.manage","members.read","people.manage","reports.submit","reports.read_all","reports.review","requests.manage","requests.review","risks.manage","eventprep.manage","meetings.manage","meetings.read"]'),
  ('Programme Assistant Head', 'Supports programme planning and assigned programme work.', '["unit.read","tasks.manage","members.read","members.manage","people.manage","reports.submit","reports.read_all","requests.read","risks.create","eventprep.manage","meetings.manage","meetings.read","requests.manage","requests.review","risks.manage"]'),
  ('Logistics Head', 'Leads logistics responsibilities in Programme & Logistics.', '["unit.read","unit.manage","projects.manage","tasks.manage","members.manage","members.read","people.manage","reports.submit","reports.read_all","reports.review","requests.manage","requests.review","risks.manage","eventprep.manage","operations.manage","incidents.manage","incidents.report","announcements.publish","meetings.manage","meetings.read"]'),
  ('Logistics Assistant Head', 'Supports logistics and assigned operations work.', '["unit.read","tasks.manage","members.read","members.manage","people.manage","reports.submit","reports.read_all","requests.read","risks.create","eventprep.manage","operations.manage","incidents.report","meetings.manage","meetings.read","requests.manage","requests.review","risks.manage"]'),
  ('Subcommittee Lead', 'Leads a subcommittee and its progress updates.', '["unit.read","unit.manage","projects.manage","tasks.manage","members.manage","members.read","people.manage","reports.submit","reports.review","risks.create","requests.read","meetings.manage","meetings.read","requests.manage","requests.review","risks.manage"]'),
  ('Assistant Subcommittee Lead', 'Supports the subcommittee lead and coordinates assigned responsibilities.', '["unit.read","tasks.manage","members.read","people.manage","reports.submit","risks.create","requests.read","meetings.manage","meetings.read","requests.manage","requests.review","risks.manage"]'),
  ('Subcommittee Member', 'Contribute to assigned subcommittee work.', '["unit.read","tasks.update","requests.read","risks.create","incidents.report","meetings.read"]'),
  ('Committee Member', 'Work on assigned responsibilities.', '["unit.read","tasks.update","requests.read","reports.submit","risks.create","incidents.report","meetings.read"]'),
  ('Faculty Coordinator', 'Coordinate faculty-level organizational work.', '["department.read","department.manage","members.read","people.manage","reports.submit","requests.create","meetings.read"]'),
  ('Department Coordinator', 'Coordinate a department and its event representatives.', '["department.read","department.manage","members.read","people.manage","reports.submit","requests.create","meetings.read"]'),
  ('Departmental OC Head', 'Lead a departmental organizing committee.', '["department.read","department.manage","members.manage","tasks.manage","reports.submit","reports.review","requests.create","requests.read","risks.create","incidents.report","meetings.manage","meetings.read"]'),
  ('Departmental OC Member', 'Contribute to a departmental organizing committee.', '["department.read","tasks.update","requests.create","requests.read","risks.create","incidents.report","meetings.read"]'),
  ('Departmental Coordinator', 'Coordinate a departmental OC.', '["department.read","department.manage","members.manage","members.read","reports.submit","reports.review","requests.create","requests.manage","requests.review","risks.manage","post_event.contribute","exports.read","meetings.read"]')
) as role(name, description, permissions)
where e.name = 'EXMO' and e.year = 2027
  and not exists (select 1 from public.roles existing where existing.event_edition_id = e.id and existing.name = role.name);

-- Keep post-migration seeds and repeated seed runs aligned without duplicate permissions.
update public.roles existing_role
set permissions = (
  select coalesce(jsonb_agg(permission order by permission), '[]'::jsonb)
  from (
    select distinct value as permission
    from jsonb_array_elements_text(existing_role.permissions || '["people.manage"]'::jsonb) as permission_values(value)
  ) unique_permissions
)
where existing_role.event_edition_id in (select id from public.event_editions where name = 'EXMO' and year = 2027)
  and existing_role.name in (
  'Chairperson','Vice Chairperson','Committee Head','Assistant Committee Head',
    'Programme Head','Programme Assistant Head','Logistics Head','Logistics Assistant Head',
    'Subcommittee Lead','Assistant Subcommittee Lead','Faculty Coordinator','Department Coordinator',
    'Departmental Coordinator','Departmental OC Head'
  );

update public.roles existing_role
set permissions = (
  select coalesce(jsonb_agg(permission order by permission), '[]'::jsonb)
  from (
    select distinct value as permission
    from jsonb_array_elements_text(existing_role.permissions || '["meetings.manage"]'::jsonb) as permission_values(value)
  ) unique_permissions
)
where existing_role.event_edition_id in (select id from public.event_editions where name = 'EXMO' and year = 2027)
  and existing_role.name in ('Executive Officer','Faculty Coordinator','Department Coordinator','Departmental Coordinator');

-- Verified committee folders from the connected EXMO 27' Drive root.
update public.organizational_units unit
set drive_folder_url = folder.url
from (values
  ('Executive Committee', 'https://drive.google.com/drive/folders/1kefnxfuZjpplDF_4viNfz8VLNMBl8sTe'),
  ('Marketing Committee', 'https://drive.google.com/drive/folders/1P8zuHUDQaHW0ssBXHsyHoObO7bvNdE-s'),
  ('Finance Committee', 'https://drive.google.com/drive/folders/1_kMmNbObbzf3VoOWBhLykEXfsTAza67x'),
  ('Public Relations Committee', 'https://drive.google.com/drive/folders/1yI_OxYZP2NuUQStMsDBmJQp2mQaZ0iud'),
  ('Programme & Logistics Committee', 'https://drive.google.com/drive/folders/17XcfZkz3ZQGr8gNrt-g4RM40_ciDR1Ae')
) as folder(unit_name, url)
where unit.event_edition_id in (select id from public.event_editions where name = 'EXMO' and year = 2027)
  and unit.name = folder.unit_name;

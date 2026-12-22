import Link from "next/link";
import { io } from "next/cache";
import { redirect } from "next/navigation";
import { Network, Users } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { asRows } from "@/lib/supabase/relations";
import { AddMemberForm } from "./add-member-form";
import { createUnit, saveUnitDriveFolderLink } from "./actions";
import { RoleAssignmentForm } from "./role-assignment-form";
import { RoleRemovalList } from "./role-removal-list";

export const instant=false;

type DirectoryName={user_id:string;full_name:string};
type RoleRecord={id:string;event_edition_id:string;name:string;description:string;is_system_role:boolean;permissions:unknown};

export default async function OrganizationPage(){
  await io();
  const currentTimestamp=new Date().getTime();
  const supabase=await createClient(); if(!supabase) redirect("/login");
  const {data:{user}}=await supabase.auth.getUser(); if(!user) redirect("/login");
  const {data:events,error:eventsError}=await supabase.from("event_editions").select("id,name,year").eq("is_archived",false).order("year",{ascending:false});
  const eventIds=(events??[]).map(event=>event.id); const noEvent="00000000-0000-0000-0000-000000000000";
  const [unitResult,membershipResult,roleResult,directoryResult]=await Promise.all([
    supabase.from("organizational_units").select("id,event_edition_id,parent_id,name,unit_type,is_active").in("event_edition_id",eventIds.length?eventIds:[noEvent]).order("name"),
    supabase.from("memberships").select("id,event_edition_id,organizational_unit_id,user_id,title,is_active,ends_at,role_assignments(role_id,roles(name,permissions))").in("event_edition_id",eventIds.length?eventIds:[noEvent]).order("created_at",{ascending:false}).limit(300),
    supabase.from("roles").select("id,event_edition_id,name,description,is_system_role,permissions").in("event_edition_id",eventIds.length?eventIds:[noEvent]).order("name"),
    supabase.rpc("get_member_directory",{search_text:null}),
  ]);
  const rawUnits=unitResult.data??[]; const memberships=membershipResult.data??[]; const roles=(roleResult.data??[]) as RoleRecord[];
  const directoryNames=(directoryResult.data??[]) as DirectoryName[];
  const memberNames=new Map<string,string>(directoryNames.map((member)=>[member.user_id,member.full_name]));
  const driveLinkResult=rawUnits.length?await supabase.from("organizational_units").select("id,drive_folder_url").in("id",rawUnits.map(unit=>unit.id)):{data:[],error:null};
  const driveFolders=new Map((driveLinkResult.data??[]).map(unit=>[unit.id,unit.drive_folder_url]));
  const units=rawUnits.map(unit=>({...unit,drive_folder_url:driveFolders.get(unit.id)??null}));
  const unitNames=new Map(units.map(unit=>[unit.id,unit.name]));
  const myMemberships=memberships.filter(membership=>membership.user_id===user.id&&membership.is_active&&(!membership.ends_at||new Date(membership.ends_at).getTime()>currentTimestamp));
  const unitById=new Map(units.map(unit=>[unit.id,unit]));
  const rolePermissions=(role:RoleRecord)=>Array.isArray(role.permissions)?role.permissions.filter((permission):permission is string=>typeof permission==="string"):[];
  const membershipHasPermission=(membership:typeof myMemberships[number],permission:string)=>asRows(membership.role_assignments).some(assignment=>asRows(assignment.roles).some(role=>Array.isArray(role.permissions)&&role.permissions.includes(permission)));
  function hasUnitPermissionForMe(unitId:string,permission:string,includeTarget=true){
    let current=unitById.get(unitId);
    if(!includeTarget&&current?.parent_id) current=unitById.get(current.parent_id);
    else if(!includeTarget) return false;
    while(current){
      if(myMemberships.some(membership=>membership.organizational_unit_id===current?.id&&membershipHasPermission(membership,permission))) return true;
      current=current.parent_id?unitById.get(current.parent_id):undefined;
    }
    return false;
  }
  const executiveMemberships=myMemberships.filter(membership=>unitById.get(membership.organizational_unit_id)?.unit_type==="executive");
  const eventMemberManagers=new Set(executiveMemberships.filter(membership=>membershipHasPermission(membership,"members.manage")).map(membership=>membership.event_edition_id));
  const roleManagerEvents=new Set(executiveMemberships.filter(membership=>membershipHasPermission(membership,"roles.manage")).map(membership=>membership.event_edition_id));
  const organizationManagerEvents=new Set(executiveMemberships.filter(membership=>membershipHasPermission(membership,"organization.manage")).map(membership=>membership.event_edition_id));
  const canManageOrganization=organizationManagerEvents.size>0;
  const manageableMemberUnitIds=units.filter(unit=>unit.is_active&&(eventMemberManagers.has(unit.event_edition_id)||hasUnitPermissionForMe(unit.id,"members.manage"))).map(unit=>unit.id);
  const manageableMemberships=memberships.filter(membership=>manageableMemberUnitIds.includes(membership.organizational_unit_id)&&membership.is_active&&(!membership.ends_at||new Date(membership.ends_at).getTime()>currentTimestamp));
  const roleUnitNames:Record<string,string[]>={
    executive:["Chairperson","Vice Chairperson","Executive Officer"],
    committee:["Committee Head","Assistant Committee Head","Executive Committee Representative (ECR)","Programme Head","Programme Assistant Head","Logistics Head","Logistics Assistant Head","Committee Member"],
    subcommittee:["Subcommittee Lead","Assistant Subcommittee Lead","Subcommittee Member","Committee Member"],
    faculty:["Faculty Coordinator"],
    department:["Department Coordinator"],
    departmental_oc:["Departmental Coordinator","Departmental OC Head","Departmental OC Member"],
  };
  const unitManagerAssignable:Record<string,string[]>={
    committee:["Assistant Committee Head","Executive Committee Representative (ECR)","Programme Head","Programme Assistant Head","Logistics Head","Logistics Assistant Head","Committee Member"],
    subcommittee:["Subcommittee Lead","Assistant Subcommittee Lead","Subcommittee Member"],
    departmental_oc:["Departmental OC Member"],
  };
  function canAssignRole(unit:typeof units[number],role:RoleRecord){
    if(!(roleUnitNames[unit.unit_type]??[]).includes(role.name)) return false;
    if(roleManagerEvents.has(unit.event_edition_id)) return true;
    if(!role.is_system_role||!hasUnitPermissionForMe(unit.id,"members.manage")) return false;
    if(unit.unit_type==="subcommittee"&&role.name==="Subcommittee Lead") return hasUnitPermissionForMe(unit.id,"members.manage",false);
    return (unitManagerAssignable[unit.unit_type]??[]).includes(role.name);
  }
  const roleAssignmentOptions=manageableMemberships.flatMap(membership=>{
    const unit=unitById.get(membership.organizational_unit_id);
    if(!unit) return [];
    const availableRoles=roles.filter(role=>role.event_edition_id===membership.event_edition_id&&canAssignRole(unit,role));
    if(!availableRoles.length) return [];
    return [{membershipId:membership.id,memberLabel:memberNames.get(membership.user_id)??`Account ${membership.user_id.slice(0,8)}`,unitLabel:unit.name,unitType:unit.unit_type,roles:availableRoles.map(role=>({id:role.id,name:role.name,description:role.description}))}];
  });
  const roleRemovalOptions=manageableMemberships.flatMap(membership=>{
    const unit=unitById.get(membership.organizational_unit_id);
    const assignedRoles=asRows(membership.role_assignments).map(assignment=>({id:assignment.role_id,name:asRows(assignment.roles)[0]?.name??"Role"}));
    if(!unit||!assignedRoles.length) return [];
    return [{membershipId:membership.id,memberLabel:memberNames.get(membership.user_id)??`Account ${membership.user_id.slice(0,8)}`,unitLabel:unit.name,roles:assignedRoles}];
  });
  const eventDriveManagers=new Set(executiveMemberships.filter(membership=>membershipHasPermission(membership,"meetings.manage")).map(membership=>membership.event_edition_id));
  function canManageDriveFolder(unitId:string){return eventDriveManagers.has(unitById.get(unitId)?.event_edition_id??"")||hasUnitPermissionForMe(unitId,"meetings.manage");}
  const roleScope=(roleName:string)=>roleUnitNames.executive.includes(roleName)?"Executive Committee":roleUnitNames.committee.includes(roleName)?"Main committee":roleUnitNames.subcommittee.includes(roleName)?"Subcommittee":roleUnitNames.faculty.includes(roleName)?"Faculty":roleUnitNames.department.includes(roleName)?"Department":"Departmental OC";
  const accessLabels:[string,string][]=[["roles.manage","Assign leadership roles"],["organization.manage","Manage organization structure"],["members.manage","Manage unit members"],["tasks.manage","Manage tasks and actions"],["meetings.manage","Manage meeting reports"],["reports.review","Review progress reports"],["departments.read","View committee progress"],["event.read","View event-wide information"]];
  const children=new Map<string,typeof units>();
  for(const unit of units){const key=unit.parent_id??"root";children.set(key,[...(children.get(key)??[]),unit]);}
  function renderBranch(parentId:string|null,depth=0):React.ReactNode{return (children.get(parentId??"root")??[]).map(unit=><div key={unit.id} style={{paddingLeft:depth*20}} className="py-1"><div className="flex items-center gap-2 rounded-lg px-3 py-2 hover:bg-slate-50"><Network size={15} className="text-teal-800"/><span className="text-sm font-medium">{unit.name}</span><span className="text-xs capitalize text-slate-400">{unit.unit_type.replaceAll("_"," ")}</span></div>{renderBranch(unit.id,depth+1)}</div>);}
  return <main className="min-h-screen bg-[#f5f7f8] px-5 py-8 sm:px-8"><div className="mx-auto max-w-6xl"><Link href="/" className="text-sm text-teal-800">← Dashboard</Link><div className="mt-4"><p className="text-sm text-slate-500">Management / Governance</p><h1 className="mt-1 text-2xl font-semibold">Organization</h1><p className="mt-1 text-sm text-slate-500">Event structure and memberships are stored in Supabase. Management actions are permission-checked by RLS.</p></div>
    {(eventsError||unitResult.error||membershipResult.error||roleResult.error)&&<p role="status" className="mt-5 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">Organization data could not fully load. Check the organization migrations and your membership permissions.</p>}
    {directoryResult.error&&<p role="status" className="mt-3 rounded-lg border border-slate-200 bg-white p-3 text-xs text-slate-600">Member names need the scoped directory migration. <Link href="/members" className="font-semibold text-teal-800">Open Members</Link></p>}
    <section className="mt-6 rounded-xl border border-slate-200 bg-white p-5"><h2 className="font-semibold">Organization tree</h2>{units.length? <div className="mt-4">{renderBranch(null)}</div>:<p className="mt-4 text-sm text-slate-500">No event structure is visible to your account.</p>}</section>
    <section className="mt-5 rounded-xl border border-slate-200 bg-white p-5"><details><summary className="cursor-pointer list-none"><span className="font-semibold">Role access map</span><span className="ml-2 text-xs text-slate-500">{roles.length} standard roles · access follows the assigned unit</span></summary><div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{roles.map(role=><article key={role.id} className="rounded-lg border border-slate-200 p-3"><div className="flex items-start justify-between gap-2"><h3 className="text-sm font-semibold">{role.name}</h3><span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] text-slate-600">{roleScope(role.name)}</span></div><p className="mt-1 text-xs leading-5 text-slate-500">{role.description}</p><div className="mt-2 flex flex-wrap gap-1">{accessLabels.filter(([permission])=>rolePermissions(role).includes(permission)).map(([,label])=><span key={label} className="rounded-full bg-teal-50 px-2 py-1 text-[10px] text-teal-900">{label}</span>)}</div></article>)}</div><p className="mt-3 text-[11px] text-slate-500">Executive role managers can assign leadership roles. Committee heads manage their committee and descendant subcommittees; subcommittee access does not extend to sibling teams. Cross-committee comparison shows summary metrics only.</p></details></section>
    <section className="mt-5 rounded-xl border border-slate-200 bg-white p-5"><div className="flex flex-wrap items-start justify-between gap-2"><div><h2 className="font-semibold">Committee Google Drive folders</h2><p className="mt-1 text-xs text-slate-500">Attach the existing folder for each unit. Access is still controlled by Google Drive sharing.</p></div><span className="text-xs text-slate-400">{units.filter(unit=>unit.drive_folder_url).length} linked</span></div>{driveLinkResult.error&&<p role="status" className="mt-3 rounded-lg bg-amber-50 p-3 text-xs text-amber-900">Apply the Google Workspace links migration to manage committee folders.</p>}{units.length>0&&<div className="mt-3 divide-y divide-slate-100">{units.map(unit=><div key={unit.id} className="flex flex-wrap items-center gap-3 py-3"><div className="min-w-36 flex-1"><p className="text-sm font-medium">{unit.name}</p><p className="text-[10px] capitalize text-slate-400">{unit.unit_type.replaceAll("_"," ")}</p></div>{unit.drive_folder_url&&<a href={unit.drive_folder_url} target="_blank" rel="noreferrer" className="text-xs font-medium text-teal-800">Open folder</a>}{!driveLinkResult.error&&canManageDriveFolder(unit.id)&&<form action={saveUnitDriveFolderLink} className="flex min-w-full gap-2 sm:min-w-[420px] sm:flex-1"><input type="hidden" name="unitId" value={unit.id}/><input name="url" type="url" defaultValue={unit.drive_folder_url??""} placeholder="https://drive.google.com/drive/folders/..." className="h-9 min-w-0 flex-1 rounded-lg border border-slate-300 px-2 text-xs"/><button className="h-9 rounded-lg border border-teal-800 px-3 text-xs font-medium text-teal-900">Save</button></form>}{!unit.drive_folder_url&&!canManageDriveFolder(unit.id)&&<span className="text-xs text-slate-400">Not linked</span>}</div>)}</div>}</section>
    <div className="mt-5 grid gap-5 lg:grid-cols-2"><section className="rounded-xl border border-slate-200 bg-white p-5"><h2 className="font-semibold">Create organizational unit</h2>{events?.length&&canManageOrganization?<form action={createUnit} className="mt-4 grid gap-3 sm:grid-cols-2"><label className="text-xs font-medium">Event<select name="eventId" className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-2 text-sm">{events.map(event=><option key={event.id} value={event.id}>{event.name} ’{String(event.year).slice(-2)}</option>)}</select></label><label className="text-xs font-medium">Parent unit<select name="parentId" className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-2 text-sm"><option value="">Top level</option>{units.map(unit=><option key={unit.id} value={unit.id}>{unit.name}</option>)}</select></label><label className="text-xs font-medium">Unit name<input name="name" required minLength={2} className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"/></label><label className="text-xs font-medium">Unit type<select name="unitType" className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-2 text-sm">{["committee","subcommittee","faculty","department","departmental_oc","society","working_group","executive","other"].map(type=><option key={type}>{type}</option>)}</select></label><button className="h-10 rounded-lg bg-[#0c3544] text-sm font-medium text-white sm:col-span-2">Create unit</button></form>:<p className="mt-3 text-sm text-slate-500">{events?.length?"Organization management permission is required.":"Seed the event edition before creating its organization."}</p>}</section>
    <section className="rounded-xl border border-slate-200 bg-white p-5"><div className="flex items-center gap-2"><Users size={18} className="text-teal-800"/><h2 className="font-semibold">Memberships</h2><span className="ml-auto text-xs text-slate-400">{memberships.length} records</span></div><div className="mt-4 max-h-64 overflow-auto divide-y divide-slate-100">{memberships.map(membership=><div key={membership.id} className="py-3"><div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm font-medium">{unitNames.get(membership.organizational_unit_id)??"Unit"}{membership.title?` · ${membership.title}`:""}</p><span className="text-[11px] text-slate-500">{memberNames.get(membership.user_id)??`Account ${membership.user_id.slice(0,8)}…`}</span></div><div className="mt-1 flex flex-wrap gap-1">{asRows(membership.role_assignments).map(assignment=><span key={assignment.role_id} className="rounded-full bg-teal-50 px-2 py-0.5 text-[10px] text-teal-900">{asRows(assignment.roles)[0]?.name??"Role"}</span>)}</div></div>)}{memberships.length===0&&<p className="py-8 text-center text-sm text-slate-500">No memberships available.</p>}</div>
      {manageableMemberUnitIds.length>0&&<div className="mt-4 border-t border-slate-100 pt-4"><AddMemberForm units={units.filter(unit=>manageableMemberUnitIds.includes(unit.id))}/>
      {manageableMemberUnitIds.length>0&&<div className="mt-4 border-t border-slate-100 pt-4"><RoleAssignmentForm options={roleAssignmentOptions}/><RoleRemovalList options={roleRemovalOptions}/></div>}</div>}
    </section></div>
  </div></main>;
}

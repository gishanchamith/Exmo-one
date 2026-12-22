import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const read = (path) => readFileSync(resolve(root, path), "utf8");

test("membership operations live in the Members section", () => {
  const membersPage = read("src/app/members/page.tsx");
  const organizationPage = read("src/app/organization/page.tsx");
  assert.match(membersPage, /AddMemberForm/);
  assert.match(membersPage, /RoleAssignmentForm/);
  assert.match(membersPage, /RoleRemovalList/);
  assert.match(membersPage, /MembershipEditForm/);
  assert.match(organizationPage, /Manage memberships/);
  assert.doesNotMatch(organizationPage, /AddMemberForm|RoleAssignmentForm|RoleRemovalList/);
});

test("membership changes preserve history and enforce scoped role removal", () => {
  const actions = read("src/app/members/actions.ts");
  const migration = read("supabase/migrations/20261222171500_membership_management_controls.sql");
  const sqlTest = read("supabase/tests/phase13_membership_management_test.sql");
  assert.match(actions, /export async function updateMembership/);
  assert.match(actions, /is_active: input\.data\.isActive === "true"/);
  assert.match(actions, /ends_at: endsAt\?\.toISOString\(\) \?\? null/);
  assert.match(migration, /prevent_membership_identity_change/);
  assert.match(migration, /authorized leaders remove matching roles/);
  assert.match(migration, /app_private\.can_assign_role\(member\.id, role\.id\)/);
  assert.match(sqlTest, /unit manager can update membership details/);
  assert.match(sqlTest, /cannot remove a protected committee leadership role/);
});

test("new member accounts are created server-side inside the manager's hierarchy", () => {
  const actions = read("src/app/members/actions.ts");
  const adminClient = read("src/lib/supabase/admin.ts");
  const form = read("src/app/members/create-member-account-form.tsx");
  const migration = read("supabase/migrations/20261222180000_member_account_provisioning.sql");
  const sqlTest = read("supabase/tests/phase14_member_account_provisioning_test.sql");
  assert.ok(actions.indexOf('rpc("can_manage_member_unit"') < actions.indexOf("admin.auth.admin.createUser"));
  assert.match(actions, /email_confirm:\s*true/);
  assert.match(actions, /must_change_password:\s*true/);
  assert.doesNotMatch(actions, /inviteUserByEmail/);
  assert.match(adminClient, /import "server-only"/);
  assert.match(adminClient, /SUPABASE_SECRET_KEY/);
  assert.match(form, /temporary password/);
  assert.match(migration, /app_private\.has_unit_permission/);
  assert.match(migration, /app_private\.has_event_permission/);
  assert.match(sqlTest, /cannot create accounts in a sibling committee/);
});

test("first sign-in requires a private password change", () => {
  const proxy = read("src/proxy.ts");
  const page = read("src/app/change-password/page.tsx");
  const actions = read("src/app/change-password/actions.ts");
  assert.match(proxy, /must_change_password/);
  assert.match(proxy, /\/change-password/);
  assert.match(page, /minLength=\{12\}/);
  assert.match(actions, /auth\.updateUser\(\{ password:/);
  assert.match(actions, /must_change_password: false/);
});

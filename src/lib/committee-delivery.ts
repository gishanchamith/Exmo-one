export type CommitteeDelivery = {
  committee_unit_id: string;
  committee_name: string;
  my_committee: boolean;
  active_member_count: number;
  active_volunteer_count: number;
  task_count: number;
  completed_task_count: number;
  overdue_task_count: number;
  blocked_task_count: number;
  milestone_count: number;
  completed_milestone_count: number;
  overdue_milestone_count: number;
  open_request_count: number;
  latest_report_on: string | null;
  latest_report_status: string | null;
};

export function completionRate(team: CommitteeDelivery) {
  return team.task_count ? Math.round(team.completed_task_count * 100 / team.task_count) : null;
}

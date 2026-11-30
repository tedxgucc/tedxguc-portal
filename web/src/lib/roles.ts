// Role and division helpers for the screens. These only decide what to
// SHOW; the database enforces every rule again (row-level security).
import type { DivisionKind, Me, Member, Role, Team } from './types';

// Division accent class suffix used by tx-tag / tx-kcard / tx-pill.
export function divClass(kind: DivisionKind | null | undefined): 'talks' | 'ops' | 'od' | 'mc' | null {
  switch (kind) {
    case 'talks': return 'talks';
    case 'operations': return 'ops';
    case 'org_development': return 'od';
    case 'marketing': return 'mc';
    default: return null;
  }
}

export const roleLabel: Record<Role, string> = {
  chairman: 'Chairman',
  curator: 'Curator',
  executive: 'Executive',
  associate: 'Associate',
};

export const isBoard = (me: Me | null) => me?.role === 'chairman' || me?.role === 'curator' || me?.role === 'executive';
export const isChairman = (me: Me | null) => me?.role === 'chairman';

export const memberTeamIds = (member: Pick<Member, 'team_id' | 'team_ids'>): string[] => member.team_ids ?? (member.team_id ? [member.team_id] : []);
export const isInTeam = (member: Pick<Member, 'team_id' | 'team_ids'>, teamId: string | null) => !!teamId && memberTeamIds(member).includes(teamId);

export function canManageTeamMember(me: Me | null, team: Team, member: Member, action: 'add' | 'remove', teams: Team[] = []): boolean {
  if (!me || !canManageTeam(me, team)) return false;
  if (me.role === 'chairman') return true;
  const ids = memberTeamIds(member);
  if (me.role === 'curator') return ['executive', 'associate'].includes(member.role)
    && (member.division_id === me.division_id || teams.some((t) => t.division_id === me.division_id && ids.includes(t.id)));
  return me.role === 'executive' && member.role === 'associate'
    && (action === 'remove' ? ids.includes(team.id) : member.team_id === null && ids.length === 0 && member.division_id === team.division_id);
}

// Chairman, the Curator of the team's division, or an Executive of the team.
export function canManageTeam(me: Me | null, team: Pick<Team, 'id' | 'division_id'> | null | undefined): boolean {
  if (!me || !team) return false;
  if (me.role === 'chairman') return true;
  if (me.role === 'curator') return me.division_id === team.division_id;
  if (me.role === 'executive') return me.team_id === team.id;
  return false;
}

// Teams this person can create tasks / team calendar entries for.
export function manageableTeams(me: Me | null, teams: Team[]): Team[] {
  return teams.filter((t) => canManageTeam(me, t));
}

export const canLeadOperations = (me: Me | null) =>
  me?.role === 'chairman' || (me?.role === 'curator' && me.division_kind === 'operations');

export const canManageEvents = (me: Me | null) => me?.role === 'chairman' || me?.role === 'curator';

// Door scanner: the Chairman, all Curators and L&P Executives always;
// L&P Associates only on the day of an event; anyone added as door staff.
export const canScanAlways = (me: Me | null) => canManageEvents(me) || (me?.role === 'executive' && me.team_kind === 'logistics_planning');
export const isLpAssociate = (me: Me | null) => me?.role === 'associate' && me.team_kind === 'logistics_planning';
export const canScanTickets = (me: Me | null, eventToday = false) => canScanAlways(me) || (isLpAssociate(me) && eventToday);

export const canPostClubWide = (me: Me | null) => me?.role === 'chairman' || me?.role === 'curator';

// ----- Phase 2 -----
// Chairman and Operations Curator see all money and the balances.
export const isFinanceAdmin = (me: Me | null) => canLeadOperations(me);
export const isLpExec = (me: Me | null) => me?.role === 'executive' && me.team_kind === 'logistics_planning';
export const isPartnershipsExec = (me: Me | null) => me?.role === 'executive' && me.team_kind === 'partnerships';
export const canRecordCashOut = (me: Me | null) => isFinanceAdmin(me) || isLpExec(me);
// Money requests: only L&P Executives ask; the Ops Curator and Chairman see and decide.
export const canRequestMoney = (me: Me | null) => isLpExec(me);
export const seesMoneyRequests = (me: Me | null) => isLpExec(me) || isFinanceAdmin(me);
export const canRecordDeposits = (me: Me | null) => isFinanceAdmin(me) || isPartnershipsExec(me);
// Who takes attendance: Executives (own team), Curators (division), the Chairman.
export const takesAttendance = (me: Me | null) => me?.role === 'executive' || me?.role === 'curator' || me?.role === 'chairman';
// Cross-team task requests: Curators and the Chairman only (migration 0012).
export const canSendTaskRequests = (me: Me | null) => me?.role === 'chairman' || me?.role === 'curator';

// ----- Admin areas -----
// Run of show: event managers and L&P Executives edit, members read.
export const canEditRunOfShow = (me: Me | null) => canManageEvents(me) || isLpExec(me);
// Site sections: the Chairman edits all; a Curator edits their division's.
export const canEditSection = (me: Me | null, owner: DivisionKind | null) =>
  me?.role === 'chairman' || (!!owner && me?.role === 'curator' && me.division_kind === owner);
export const canOpenSiteEditor = (me: Me | null) => me?.role === 'chairman' || me?.role === 'curator';
// Inquiries: partner leads go to Operations leads and Partnerships; contact messages to the Chairman and Curators.
export const seesPartnerInquiries = (me: Me | null) => canLeadOperations(me) || me?.team_kind === 'partnerships';
export const seesContactInquiries = (me: Me | null) => me?.role === 'chairman' || me?.role === 'curator';
export const canOpenInbox = (me: Me | null) => seesPartnerInquiries(me) || seesContactInquiries(me);

// Pickup leadership can scan and assign additional active members.
export const canLeadPickups = (me: Me | null) => !!me && (me.role === 'chairman' || me.role === 'curator' || isLpExec(me));

// Sign-ups (packages, trips, anything with registration): who manages them.
export const canManageSignUps = (me: Me | null) => !!me && (me.role === 'chairman'
  || (me.role === 'curator' && (me.division_kind === 'operations' || me.division_kind === 'org_development'))
  || (me.role === 'executive' && (me.team_kind === 'logistics_planning' || me.team_kind === 'associates_experience')));

// X Access (FR-18): Partnerships Executives, the Operations Curator and the
// Chairman manage it; Partnerships Associates can view.
export const canManageXAccess = (me: Me | null) => canLeadOperations(me) || (me?.role === 'executive' && me.team_kind === 'partnerships');
export const canViewXAccess = (me: Me | null) => canManageXAccess(me) || me?.team_kind === 'partnerships';

export function canSeeMeeting(me: Me | null, meeting: { type: string; team_id: string | null; division_id: string | null }, teams: Team[]): boolean {
  if (!me?.role) return false;
  if (me.role === 'chairman') return true;
  if (meeting.type === 'boc_meeting') return me.role === 'curator';
  if (meeting.type === 'boe_meeting') return me.role === 'executive';
  if (meeting.team_id) return (canManageTeam(me, teams.find((t) => t.id === meeting.team_id)) || isInTeam(me, meeting.team_id))
    && (meeting.type !== 'board_meeting' || ['curator', 'executive'].includes(me.role));
  if (meeting.division_id) return ['curator', 'executive'].includes(me.role) && me.division_id === meeting.division_id;
  if (meeting.type === 'board_meeting') return me.role === 'curator';
  return true;
}

// Task delegation: Chairman -> whole board, Curator -> their division, Executive -> their team.
export function canAssignTask(me: Me | null, team: Team | null | undefined, member: Member, teams: Team[] = []): boolean {
  if (!me || !team || !canManageTeam(me, team)) return false;
  if (me.role === 'chairman') return ['curator', 'executive'].includes(member.role);
  if (me.role === 'curator') return ['executive', 'associate'].includes(member.role)
    && (member.division_id === me.division_id || teams.some((t) => t.division_id === me.division_id && isInTeam(member, t.id)));
  return me.role === 'executive' && member.role === 'associate' && isInTeam(member, team.id);
}

/** Talks workspace (speakers, calls, events, contacts): Chairman, Talks Curator, Talks Executives. */
export const canUseTalks = (me: Me | null) => !!me && (me.role === 'chairman' || ((me.role === 'curator' || me.role === 'executive') && me.division_kind === 'talks'));

// Partnerships workspace: leads see everything; Partnerships Associates add and see their own.
export const leadsPartnerships = (me: Me | null) => !!me && (me.role === 'chairman'
  || (me.role === 'curator' && me.division_kind === 'operations') || (me.role === 'executive' && me.team_kind === 'partnerships'));
export const canUsePartnerships = (me: Me | null) => leadsPartnerships(me) || (!!me && me.role === 'associate' && me.team_kind === 'partnerships');

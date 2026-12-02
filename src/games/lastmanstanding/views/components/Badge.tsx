import type { Team } from '../../api/types';
import { tier } from '../../models/lib';

/** Card-tier style OVR badge. */
export function Badge({ team, small }: { team: Team; small?: boolean }) {
  return (
    <span className={`lms-ovr ${tier(team)}${small ? ' sm' : ''}`} aria-label={`OVR ${team.ovr}`}>
      {!small && <small>OVR</small>}
      {team.ovr}
    </span>
  );
}

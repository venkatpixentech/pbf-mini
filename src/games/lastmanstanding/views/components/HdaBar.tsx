import type { Fixture, Team } from '../../api/types';
import { favouriteLabel } from '../../models/lib';

/** Home win / draw / away win strength bar. */
export function HdaBar({ fixture, teams, thin }: { fixture: Fixture; teams: Map<string, Team>; thin?: boolean }) {
  const [h, d, a] = fixture.probs;
  return (
    <div className={`lms-hda${thin ? ' thin' : ''}`} role="img" aria-label={favouriteLabel(fixture, teams)}>
      <i className="h" style={{ width: `${h * 100}%` }} />
      <i className="d" style={{ width: `${d * 100}%` }} />
      <i className="a" style={{ width: `${a * 100}%` }} />
    </div>
  );
}

import { Matches, type ShelfView } from '@/components/scene';
import { ShownCandles } from '@/components/ui/shown-candles';
import ui from '@/components/ui/ui.module.css';
import { MAX_TRUST } from '@/lib/engine';
import type { CallState } from '@/lib/engine/types';
import type { Moment } from '@/lib/play/moment';
import { dollars } from '@/lib/play/tool-output';
import s from './call.module.css';

export function Stats({ state, shelf, moment }: { state: CallState; shelf: ShelfView; moment: Moment | null }) {
  const lost = moment?.trustLost ?? 0;
  const newest = shelf.payments.slice(-12).filter((p) => p.ok).length;
  return (
    <div className={s.stats}>
      <p className={s.count}>
        <b>
          <span className={ui.wideOnly}>{shelf.working}</span>
          <span className={ui.narrowOnly}>{newest}</span>
        </b>{' '}
        of the last <ShownCandles /> payments went through
      </p>
      <p className={s.stat}>
        <span>
          Failed <span className={s.long}>since you answered</span>
          <span className={s.short}>this call</span>
        </span>
        <b>{state.failedPayments}</b>
      </p>
      <p className={s.stat}>
        <span>Lost sales</span>
        <b>{dollars(state.lostSalesUsd)}</b>
      </p>
      <div className={s.trust}>
        <span>Dana&rsquo;s trust</span>
        <span className={s.matches} aria-hidden="true">
          <Matches trust={state.trust} justLost={lost} />
        </span>
        <b>
          {state.trust} of {MAX_TRUST}
        </b>
        {lost > 0 && <strong className={s.down}>down {lost}</strong>}
      </div>
    </div>
  );
}

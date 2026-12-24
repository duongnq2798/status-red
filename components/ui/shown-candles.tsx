import ui from './ui.module.css';

/** How many candles the shelf shows: a small screen has room for the newest 12. */
export const ShownCandles = () => (
  <>
    <span className={ui.wideOnly}>24</span>
    <span className={ui.narrowOnly}>12</span>
  </>
);

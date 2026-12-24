import { FLAME } from './drawings';
import css from './scene.module.css';

/** The outer box appears and goes out; the drawing inside flickers. */
export function Flame({ className }: { className?: string }) {
  return (
    <span className={className}>
      <svg className={css.flicker} viewBox="0 0 40 80">
        <path d={FLAME.outer} fill="#FFC93C" />
        <path d={FLAME.inner} fill="#FFF7DC" />
      </svg>
    </span>
  );
}

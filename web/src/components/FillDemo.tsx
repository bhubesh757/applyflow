import { useEffect, useState } from 'react';

interface DemoRow {
  label: string;
  value: string;
  state: 'profile' | 'saved' | 'review';
  tag: string;
}

const DEMO_ROWS: DemoRow[] = [
  { label: 'Full name', value: 'Kavya Menon', state: 'profile', tag: 'Profile' },
  { label: 'Email', value: 'kavya.menon@applyflow.local', state: 'profile', tag: 'Profile' },
  { label: 'Phone', value: '+91 98765 43210', state: 'profile', tag: 'Profile' },
  { label: 'LinkedIn', value: 'linkedin.com/in/kavyamenon', state: 'profile', tag: 'Profile' },
  { label: 'Total experience', value: '5 years', state: 'profile', tag: 'Profile' },
  { label: 'Notice period', value: '30 days (negotiable to 15)', state: 'saved', tag: 'Remembered' },
  { label: 'Expected CTC', value: '34 LPA', state: 'saved', tag: 'Remembered' },
  { label: 'Why join Razorpay?', value: 'Drafted from résumé summary & React performance highlights…', state: 'review', tag: 'Needs review' }
];

export function FillDemo() {
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(true);

  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => {
      setStep((prev) => (prev >= DEMO_ROWS.length + 2 ? 0 : prev + 1));
    }, 850);
    return () => window.clearInterval(timer);
  }, [playing]);

  const filledCount = Math.min(step, DEMO_ROWS.length);
  const reviewCount = DEMO_ROWS.slice(0, filledCount).filter((r) => r.state === 'review').length;

  return (
    <div className="demo-stage" id="fill-demo">
      <div className="row-between" style={{ marginBottom: 14 }}>
        <div>
          <strong style={{ fontSize: 14, color: 'var(--ink)' }}>Interactive Fill Preview</strong>
          <div className="field-hint">
            {filledCount} / {DEMO_ROWS.length} fields mapped · {reviewCount > 0 ? `${reviewCount} paused for review` : 'pauses before submit'}
          </div>
        </div>
        <div className="row">
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPlaying((p) => !p)}>
            {playing ? 'Pause' : 'Play'}
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setStep(0)}>
            Replay
          </button>
        </div>
      </div>

      <div className="stack-sm">
        {DEMO_ROWS.map((row, idx) => {
          const active = idx < filledCount;
          const cls = !active
            ? 'demo-field'
            : row.state === 'review'
              ? 'demo-field review'
              : 'demo-field filled';
          return (
            <div key={row.label} className={cls}>
              <span className="field-label" style={{ fontSize: 13 }}>{row.label}</span>
              <span style={{ fontSize: 13.5, color: active ? 'var(--ink)' : 'var(--ink-muted)' }}>
                {active ? row.value : 'Waiting…'}
              </span>
              <span
                className={
                  !active
                    ? 'tag'
                    : row.state === 'review'
                      ? 'tag tag-warning'
                      : 'tag tag-success'
                }
              >
                {active ? row.tag : 'Empty'}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

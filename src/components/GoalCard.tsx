import { GOALS } from "../data/islandData";
import { Icon } from "./Icons";

interface GoalCardProps {
  goal: number;
  progress: string | null;
  hidden: boolean;
  onToggle: () => void;
  afterword: string;
}

/** The current goal, tucked under the title plaque. Collapses to a pill. */
export function GoalCard({ goal, progress, hidden, onToggle, afterword }: GoalCardProps) {
  const done = goal >= GOALS.length;
  const current = GOALS[Math.min(goal, GOALS.length - 1)];
  const title = done ? "Keep growing" : current.title;

  if (hidden) {
    return (
      <button className="goal-pill px-btn small" onClick={onToggle} aria-label="Show current goal">
        <Icon name="flag" size={14} />
        <span>{done ? "Goals done" : `Goal ${goal + 1}/${GOALS.length}`}</span>
      </button>
    );
  }

  return (
    <section className="goal-card px-panel" aria-label="Current goal" aria-live="polite">
      <header>
        <p className="eyebrow">{done ? "All goals done" : `Goal ${goal + 1} of ${GOALS.length}`}</p>
        <button className="text-button" onClick={onToggle}>
          Hide
        </button>
      </header>
      <h2>{title}</h2>
      <p>{done ? afterword : current.hint}</p>
      {progress && !done && <p className="goal-progress">{progress}</p>}
      <div className="goal-steps" aria-hidden="true">
        {GOALS.map((g, i) => (
          <i key={g.id} className={i < goal ? "done" : i === goal ? "now" : ""} />
        ))}
      </div>
    </section>
  );
}

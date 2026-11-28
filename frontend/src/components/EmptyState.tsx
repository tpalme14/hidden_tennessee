import { Icon } from "./Icon";
import styles from "./SharedStates.module.css";

export interface EmptyStateProps {
  message: string;
}

/** Explains an empty result set rather than showing a blank area (spec §8 "No results"). */
export function EmptyState({ message }: EmptyStateProps) {
  return (
    <p className={styles.empty}>
      <Icon name="empty" size={24} className={styles.emptyIcon} />
      {message}
    </p>
  );
}

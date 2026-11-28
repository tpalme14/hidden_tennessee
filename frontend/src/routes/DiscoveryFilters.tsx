import { CategoryIcon } from "../components/CategoryIcon";
import { EmptyState } from "../components/EmptyState";
import { Icon } from "../components/Icon";
import styles from "./DiscoveryFilters.module.css";
import { ErrorState } from "../components/ErrorState";
import { LoadingState } from "../components/LoadingState";
import { useCategoryOptions } from "./useCategoryOptions";
import type { DiscoveryFiltersControls } from "./useDiscoveryFilters";

const SEARCH_INPUT_ID = "landmark-search-input";

export interface DiscoveryFiltersProps {
  controls: DiscoveryFiltersControls;
}

/**
 * The name-search input and category checkboxes (originally M02-T05/M02-T06,
 * lifted out of `LandmarkSearch` in M02-T07): rendered once, shared by both
 * the results list and the map's markers via the same committed
 * `q`/`categories` state (`useDiscoveryFilters`). This is the UI half of the
 * central M02-T07 decision — one filter control surface, two separately
 * privacy-scoped consumers.
 */
export function DiscoveryFilters({ controls }: DiscoveryFiltersProps) {
  const {
    inputValue,
    selectedCategories,
    onInputChange,
    onSubmitNow,
    onToggleCategory,
    onClearAll,
  } = controls;
  const categoryOptions = useCategoryOptions();

  return (
    <section aria-labelledby="filters-heading" className={styles.section}>
      <h3 id="filters-heading" className="ht-visually-hidden">
        Search and filter
      </h3>
      <div className={styles.search}>
        {/* The label stays the accessible name; the placeholder repeats it
            visually inside the search field, as in docs/design/discover.png. */}
        <label htmlFor={SEARCH_INPUT_ID} className="ht-visually-hidden">
          Search landmarks by name
        </label>
        <span className={styles.searchField}>
          <Icon name="search" size={20} className={styles.searchIcon} />
          <input
            id={SEARCH_INPUT_ID}
            type="text"
            placeholder="Search landmarks by name…"
            value={inputValue}
            maxLength={100}
            onChange={(event) => onInputChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") onSubmitNow();
            }}
          />
        </span>
      </div>

      <fieldset className={styles.categories}>
        <legend className="ht-visually-hidden">Filter by category</legend>
        {categoryOptions.status.kind === "loading" ? (
          <LoadingState label="Loading categories…" />
        ) : null}
        {categoryOptions.status.kind === "error" ? (
          <ErrorState message={categoryOptions.status.message} onRetry={categoryOptions.retry} />
        ) : null}
        {categoryOptions.status.kind === "success" &&
        categoryOptions.status.categories.length === 0 ? (
          <EmptyState message="No category filters are available right now." />
        ) : null}
        {categoryOptions.status.kind === "success"
          ? categoryOptions.status.categories.map((category) => (
              <label key={category.slug} className={styles.chip}>
                <input
                  type="checkbox"
                  checked={selectedCategories.includes(category.slug)}
                  onChange={() => onToggleCategory(category.slug)}
                />
                <CategoryIcon category={category.slug} size="sm" />
                {category.label}
              </label>
            ))
          : null}
      </fieldset>

      <button type="button" onClick={onClearAll} className={styles.clear}>
        Clear all filters
      </button>

      <p className={styles.note}>
        These filters apply to both the map and the results lists — the map only ever shows publicly
        viewable landmark locations, while the name search list can also surface landmarks that
        don&apos;t have a public location yet.
      </p>
    </section>
  );
}

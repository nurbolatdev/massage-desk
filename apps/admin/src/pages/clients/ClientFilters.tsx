import { FilterChips } from "@/components/FilterChips";
import { FILTER_LABEL, SEGMENT_FILTERS } from "@/lib/data/clientList";
import type { SegmentFilter } from "@/lib/data/clients";

/** Segment chips above the clients table. */
export function ClientFilters({
  value,
  onChange,
}: {
  value: SegmentFilter;
  onChange: (next: SegmentFilter) => void;
}) {
  return (
    <FilterChips label={FILTER_LABEL} options={SEGMENT_FILTERS} value={value} onChange={onChange} />
  );
}

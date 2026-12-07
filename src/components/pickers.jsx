import { useMemo, useState } from 'react';
import { Select } from '@mantine/core';
import { IconBuildingStore, IconUserSearch } from '@tabler/icons-react';
import { useAuth } from '../auth/AuthContext';
import { useData } from '../data/hooks';
import { isTodayCustomer } from '../data/selectors';

/** Searchable customer picker (name, mobile or code). */
export function CustomerSelect({ customers, value, onChange, label = 'Customer', ...rest }) {
  const { can } = useAuth();
  const history = can('history.view');
  const data = useMemo(
    () =>
      customers
        // Branch users can only pick customers who registered or visited today.
        .filter((c) => history || isTodayCustomer(c) || c.id === value)
        .filter((c) => c.status === 'active' || c.id === value)
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((c) => ({ value: c.id, label: `${c.name} · ${c.mobile} · ${c.code}` })),
    [customers, value, history],
  );
  return (
    <Select
      label={label}
      placeholder="Search by name, mobile or customer code"
      data={data}
      value={value}
      onChange={onChange}
      searchable
      clearable
      limit={30}
      nothingFoundMessage={history ? 'No matching customer' : "No match among today's customers — log a walk-in first"}
      leftSection={<IconUserSearch size={16} />}
      {...rest}
    />
  );
}

/** Branch picker over active branches. */
export function BranchSelect({ value, onChange, label = 'Branch', includeInactive = false, ...rest }) {
  const { branches } = useData('branches');
  const data = branches
    .filter((b) => includeInactive || b.active || b.id === value)
    .map((b) => ({ value: b.id, label: `${b.name} (${b.code})` }));
  return (
    <Select
      label={label}
      placeholder="Select branch"
      data={data}
      value={value}
      onChange={onChange}
      leftSection={<IconBuildingStore size={16} />}
      {...rest}
    />
  );
}

/**
 * The branch a new record should be created in. Branch users always use their
 * own branch; admins use the branch picked in the header, or must choose one
 * in the form when "All branches" is selected.
 */
export function useWorkingBranch(initial = null) {
  const { branchId } = useAuth();
  const [picked, setPicked] = useState(initial);
  return {
    branchId: branchId ?? picked,
    needsPick: !branchId,
    setBranch: setPicked, // head office only: preselect a branch (e.g. the customer's)
    picker: !branchId ? <BranchSelect value={picked} onChange={setPicked} required /> : null,
  };
}

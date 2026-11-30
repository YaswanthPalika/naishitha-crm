import { useMemo, useState } from 'react';
import { Center, Group, Loader, Pagination, Table, Text, UnstyledButton } from '@mantine/core';
import { IconChevronDown, IconChevronUp, IconSelector } from '@tabler/icons-react';
import { Empty } from './ui';

/**
 * columns: [{ key, header, render?(row), sort?(row) => value, align?, width?, hidden? }]
 */
export function DataTable({
  columns,
  rows,
  loading,
  pageSize = 10,
  initialSort,
  onRowClick,
  empty,
  minWidth = 720,
  footer,
}) {
  const cols = columns.filter((c) => !c.hidden);
  const [sort, setSort] = useState(initialSort ?? null); // { key, dir: 'asc' | 'desc' }
  const [rawPage, setPage] = useState(1);

  const sorted = useMemo(() => {
    if (!sort) return rows;
    const col = cols.find((c) => c.key === sort.key);
    if (!col?.sort) return rows;
    const dir = sort.dir === 'asc' ? 1 : -1;
    return [...rows].sort((a, b) => {
      const x = col.sort(a);
      const y = col.sort(b);
      if (x == null && y == null) return 0;
      if (x == null) return 1;
      if (y == null) return -1;
      return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y))) * dir;
    });
  }, [rows, sort, cols]);

  const pages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const page = Math.min(rawPage, pages); // filters may shrink the list
  const visible = sorted.slice((page - 1) * pageSize, page * pageSize);

  const toggleSort = (key) =>
    setSort((s) => (s?.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'asc' }));

  if (loading) {
    return (
      <Center py="xl">
        <Loader size="sm" />
      </Center>
    );
  }
  if (!rows.length) return empty ?? <Empty />;

  return (
    <>
      <Table.ScrollContainer minWidth={minWidth} type="native">
        <Table>
          <Table.Thead>
            <Table.Tr>
              {cols.map((c) => (
                <Table.Th key={c.key} style={{ width: c.width, textAlign: c.align ?? 'left', whiteSpace: 'nowrap' }}>
                  {c.sort ? (
                    <UnstyledButton onClick={() => toggleSort(c.key)} style={{ font: 'inherit', fontWeight: 600 }}>
                      <Group gap={4} wrap="nowrap" justify={c.align === 'right' ? 'flex-end' : 'flex-start'}>
                        {c.header}
                        {sort?.key === c.key ? (
                          sort.dir === 'asc' ? <IconChevronUp size={14} /> : <IconChevronDown size={14} />
                        ) : (
                          <IconSelector size={14} opacity={0.4} />
                        )}
                      </Group>
                    </UnstyledButton>
                  ) : (
                    c.header
                  )}
                </Table.Th>
              ))}
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {visible.map((row) => (
              <Table.Tr key={row.id} onClick={onRowClick ? () => onRowClick(row) : undefined} className={onRowClick ? 'clickable-row' : undefined}>
                {cols.map((c) => (
                  <Table.Td key={c.key} style={{ textAlign: c.align ?? 'left' }}>
                    {c.render ? c.render(row) : row[c.key]}
                  </Table.Td>
                ))}
              </Table.Tr>
            ))}
          </Table.Tbody>
          {footer}
        </Table>
      </Table.ScrollContainer>
      {sorted.length > pageSize && (
        <Group justify="space-between" px="md" py="sm" style={{ borderTop: '1px solid var(--mantine-color-default-border)' }}>
          <Text size="sm" c="dimmed">
            Showing {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, sorted.length)} of {sorted.length}
          </Text>
          <Pagination size="sm" total={pages} value={page} onChange={setPage} />
        </Group>
      )}
    </>
  );
}

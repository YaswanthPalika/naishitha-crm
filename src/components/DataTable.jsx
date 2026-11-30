import { useMemo, useState } from 'react';
import { Box, Center, Group, Loader, Pagination, Paper, Stack, Table, Text, UnstyledButton } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { IconChevronDown, IconChevronUp, IconSelector } from '@tabler/icons-react';
import { Empty } from './ui';

/**
 * columns: [{ key, header, render?(row), sort?(row) => value, align?, width?, hidden?, mobile? }]
 *
 * On phones the table turns into a list of cards. Per column, `mobile` decides where it goes:
 * 'title' (card heading; defaults to the first column), 'badge' (top right), 'footer' (bottom,
 * used automatically for columns without a header such as action buttons), or false (hidden).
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

  const phone = useMediaQuery('(max-width: 48em)');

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

  const pager = sorted.length > pageSize && (
    <Group justify="space-between" px="md" py="sm" style={{ borderTop: '1px solid var(--mantine-color-default-border)' }} wrap="wrap" gap="xs">
      <Text size="sm" c="dimmed">
        Showing {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, sorted.length)} of {sorted.length}
      </Text>
      <Pagination size="sm" total={pages} value={page} onChange={setPage} siblings={phone ? 0 : 1} />
    </Group>
  );

  if (phone) {
    const shown = cols.filter((c) => c.mobile !== false);
    const title = shown.find((c) => c.mobile === 'title') ?? shown[0];
    const badges = shown.filter((c) => c.mobile === 'badge');
    const footers = shown.filter((c) => c !== title && (c.mobile === 'footer' || (!c.header && c.mobile == null)));
    const body = shown.filter((c) => c !== title && !badges.includes(c) && !footers.includes(c));
    const cell = (c, row) => (c.render ? c.render(row) : row[c.key]);
    return (
      <>
        <Stack gap="xs" p="xs" className="dt-cards">
          {visible.map((row) => (
            <Paper
              key={row.id}
              withBorder
              p="sm"
              radius="md"
              className={onRowClick ? 'dt-card clickable-row' : 'dt-card'}
              onClick={onRowClick ? () => onRowClick(row) : undefined}
            >
              <Group justify="space-between" align="flex-start" wrap="nowrap" gap="xs" mb={body.length ? 6 : 0}>
                <Box fw={600} style={{ minWidth: 0, flex: 1 }}>{cell(title, row)}</Box>
                {badges.length > 0 && <Group gap={4} wrap="nowrap">{badges.map((c) => <span key={c.key}>{cell(c, row)}</span>)}</Group>}
              </Group>
              {body.map((c) => (
                <Group key={c.key} justify="space-between" wrap="nowrap" gap="sm" py={2}>
                  <Text size="xs" c="dimmed" style={{ flexShrink: 0 }}>{c.header}</Text>
                  <Box fz="sm" ta="right" style={{ minWidth: 0 }}>{cell(c, row)}</Box>
                </Group>
              ))}
              {footers.length > 0 && (
                <Group justify="flex-end" gap="xs" mt={6} onClick={(e) => e.stopPropagation()}>
                  {footers.map((c) => <span key={c.key}>{cell(c, row)}</span>)}
                </Group>
              )}
            </Paper>
          ))}
        </Stack>
        {pager}
      </>
    );
  }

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
      {pager}
    </>
  );
}

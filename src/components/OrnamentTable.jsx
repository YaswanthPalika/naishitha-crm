import { ActionIcon, Group, NumberInput, Select, Table, Text, Tooltip } from '@mantine/core';
import { IconMinus, IconPlus } from '@tabler/icons-react';
import { KARATS, TESTING_METHODS } from '../config';
import { useOrnamentNames } from '../data/hooks';
import {
  blankRow, isBlankRow, itemTotals, purityFor, rebalanceToTotal, rowAmount, rowError, rowNet, setRowAmount,
} from '../lib/saleCalc';

const parse = (v) => Number(String(v ?? '').replace(/[^\d.]/g, '')) || 0;

/**
 * A money input that only applies its value when you leave the field or press Enter,
 * so typing "1", "10", "105…" doesn't rebalance the table on every keystroke.
 */
function CommitAmount({ value, onCommit, disabled, strong, ...rest }) {
  const shown = Math.round((value || 0) * 100) / 100;
  return (
    <NumberInput
      key={shown}
      defaultValue={shown || ''}
      onBlur={(e) => {
        const v = parse(e.currentTarget.value);
        if (Math.abs(v - shown) >= 0.005) onCommit(v);
      }}
      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
      thousandSeparator=","
      thousandsGroupStyle="lakh"
      decimalScale={2}
      hideControls
      prefix="₹"
      size="xs"
      disabled={disabled}
      classNames={{ input: strong ? 'cell-input cell-input--strong' : 'cell-input' }}
      styles={{ input: { textAlign: 'right' } }}
      {...rest}
    />
  );
}

/**
 * Spreadsheet-style ornament assessment. Every cell is editable; amounts follow from
 * net × purity × rate. Editing a row's amount or the grand total adjusts the rates so it all tallies.
 */
export function OrnamentTable({ rows: given, onChange, rate, readOnly = false, priced = true, errorRow = null }) {
  const ornamentNames = useOrnamentNames();
  const rows = given.length || readOnly ? given : [blankRow(rate)];
  const t = itemTotals(rows);

  const setRow = (key, patch) => onChange(rows.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const addAfter = (key) => {
    const i = rows.findIndex((r) => r.key === key);
    const next = [...rows];
    next.splice(i + 1, 0, blankRow(rate));
    onChange(next);
  };
  const remove = (key) => onChange(rows.length === 1 ? [blankRow(rate)] : rows.filter((r) => r.key !== key));

  const cell = { size: 'xs', classNames: { input: 'cell-input' }, disabled: readOnly };

  return (
    <Table.ScrollContainer minWidth={priced ? 1040 : 820} type="native">
      <Table withTableBorder withColumnBorders verticalSpacing={4} horizontalSpacing={6} className="sheet" fz="xs">
        <Table.Thead>
          <Table.Tr>
            <Table.Th w={28}>#</Table.Th>
            <Table.Th>Ornament</Table.Th>
            <Table.Th w={56} ta="right">Pcs</Table.Th>
            <Table.Th w={88} ta="right">Gross (g)</Table.Th>
            <Table.Th w={84} ta="right">Stone (g)</Table.Th>
            <Table.Th w={76} ta="right">Net (g)</Table.Th>
            <Table.Th w={72}>Karat</Table.Th>
            <Table.Th w={72} ta="right">Purity %</Table.Th>
            <Table.Th w={118}>Testing</Table.Th>
            {priced && <Table.Th w={96} ta="right">Rate /g</Table.Th>}
            {priced && <Table.Th w={124} ta="right">Amount</Table.Th>}
            {!readOnly && <Table.Th w={64} />}
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {rows.map((r, i) => {
            const err = !isBlankRow(r) || errorRow === i ? rowError(r, { priced }) : null;
            return (
              <Table.Tr key={r.key} data-error={err ? true : undefined}>
                <Table.Td c="dimmed">{i + 1}</Table.Td>
                <Table.Td>
                  <Select
                    {...cell}
                    data={r.ornament && !ornamentNames.includes(r.ornament) ? [...ornamentNames, r.ornament] : ornamentNames}
                    searchable
                    placeholder="Select ornament"
                    value={r.ornament}
                    onChange={(v) => setRow(r.key, { ornament: v })}
                    comboboxProps={{ withinPortal: true }}
                    error={err === 'Pick the ornament' ? true : undefined}
                  />
                </Table.Td>
                <Table.Td>
                  <NumberInput {...cell} hideControls min={1} allowDecimal={false} value={r.pcs} onChange={(v) => setRow(r.key, { pcs: v })} styles={{ input: { textAlign: 'right' } }} />
                </Table.Td>
                <Table.Td>
                  <NumberInput {...cell} hideControls min={0} decimalScale={3} placeholder="0.000" value={r.gross} onChange={(v) => setRow(r.key, { gross: v })} styles={{ input: { textAlign: 'right' } }} error={err === 'Enter gross weight' ? true : undefined} />
                </Table.Td>
                <Table.Td>
                  <NumberInput {...cell} hideControls min={0} decimalScale={3} placeholder="0.000" value={r.stone} onChange={(v) => setRow(r.key, { stone: v })} styles={{ input: { textAlign: 'right' } }} error={err === 'Stone must be less than gross' ? true : undefined} />
                </Table.Td>
                <Table.Td ta="right" className="num" fw={600}>
                  {rowNet(r) ? rowNet(r).toFixed(3) : '—'}
                </Table.Td>
                <Table.Td>
                  <Select {...cell} data={KARATS} allowDeselect={false} value={r.karat} onChange={(v) => setRow(r.key, { karat: v, purity: purityFor(v) })} comboboxProps={{ withinPortal: true }} />
                </Table.Td>
                <Table.Td>
                  <NumberInput {...cell} hideControls min={0} max={100} decimalScale={2} value={r.purity} onChange={(v) => setRow(r.key, { purity: v })} styles={{ input: { textAlign: 'right' } }} error={err?.startsWith('Purity') ? true : undefined} />
                </Table.Td>
                <Table.Td>
                  <Select {...cell} data={TESTING_METHODS} allowDeselect={false} value={r.test} onChange={(v) => setRow(r.key, { test: v })} comboboxProps={{ withinPortal: true }} />
                </Table.Td>
                {priced && (
                  <>
                <Table.Td>
                  <NumberInput {...cell} hideControls min={0} decimalScale={2} thousandSeparator="," value={r.rate === '' ? '' : Math.round(Number(r.rate) * 100) / 100} onChange={(v) => setRow(r.key, { rate: v })} styles={{ input: { textAlign: 'right' } }} error={err === 'Enter the rate' ? true : undefined} />
                </Table.Td>
                <Table.Td>
                  <CommitAmount value={rowAmount(r)} disabled={readOnly || !(rowNet(r) > 0)} onCommit={(v) => onChange(rows.map((x) => (x.key === r.key ? setRowAmount(x, v) : x)))} aria-label={`Amount row ${i + 1}`} />
                </Table.Td>
                  </>
                )}
                {!readOnly && (
                  <Table.Td>
                    <Group gap={4} wrap="nowrap" justify="center">
                      <Tooltip label="Add row below" openDelay={400}>
                        <ActionIcon variant="outline" radius="xl" size={22} onClick={() => addAfter(r.key)} aria-label="Add row">
                          <IconPlus size={13} stroke={2.2} />
                        </ActionIcon>
                      </Tooltip>
                      <Tooltip label={rows.length === 1 ? 'Clear row' : 'Remove row'} openDelay={400}>
                        <ActionIcon variant="outline" color="red" radius="xl" size={22} onClick={() => remove(r.key)} aria-label="Remove row">
                          <IconMinus size={13} stroke={2.2} />
                        </ActionIcon>
                      </Tooltip>
                    </Group>
                  </Table.Td>
                )}
              </Table.Tr>
            );
          })}
        </Table.Tbody>
        <Table.Tfoot>
          <Table.Tr className="sheet-total">
            <Table.Td />
            <Table.Td fw={700}>
              Total{' '}
              <Text span size="xs" c="dimmed" fw={400}>
                · {t.count} ornament{t.count === 1 ? '' : 's'}
              </Text>
            </Table.Td>
            <Table.Td ta="right" fw={700} className="num">{t.pieces || '—'}</Table.Td>
            <Table.Td ta="right" fw={700} className="num">{t.gross.toFixed(3)}</Table.Td>
            <Table.Td ta="right" fw={700} className="num">{t.stone.toFixed(3)}</Table.Td>
            <Table.Td ta="right" fw={700} className="num">{t.net.toFixed(3)}</Table.Td>
            <Table.Td colSpan={priced ? 4 : 3}>
              <Text size="xs" c="dimmed">{readOnly || !priced ? '' : 'Change the total to spread it across the rows'}</Text>
            </Table.Td>
            {priced && (
              <Table.Td>
                <CommitAmount strong value={t.amount} disabled={readOnly || !(t.net > 0)} onCommit={(v) => onChange(rebalanceToTotal(rows, v))} aria-label="Total amount" />
              </Table.Td>
            )}
            {!readOnly && <Table.Td />}
          </Table.Tr>
        </Table.Tfoot>
      </Table>
    </Table.ScrollContainer>
  );
}


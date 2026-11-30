import { useMemo, useState } from 'react';
import { Badge, Button, Group, NumberInput, Progress, Select, SimpleGrid, Stack, Text, TextInput, Textarea } from '@mantine/core';
import { IconArrowDownRight, IconArrowUpRight, IconBuildingWarehouse, IconHistory, IconScale, IconTruckDelivery } from '@tabler/icons-react';
import { useAuth } from '../../auth/AuthContext';
import { useAction, useData } from '../../data/hooks';
import { recordDispatch } from '../../data/services';
import { billsFor, isToday } from '../../data/selectors';
import { fmtDateTime, grams } from '../../lib/format';
import { DataTable } from '../../components/DataTable';
import { Empty, FormModal, PageHeader, SectionCard, StatCard } from '../../components/ui';

const r3 = (n) => Math.round(n * 1000) / 1000;

function DispatchModal({ branches, stockOf, onClose }) {
  const { user, branchId } = useAuth();
  const save = useAction(recordDispatch, { success: (d) => `${grams(d.grams)} recorded as sent to ${d.refinery}` });
  const [v, setV] = useState({ branchId: branchId ?? null, grams: '', refinery: '', reference: '', note: '' });
  const set = (k) => (x) => setV((s) => ({ ...s, [k]: x?.currentTarget ? x.currentTarget.value : x }));
  const available = v.branchId ? stockOf(v.branchId) : null;

  return (
    <FormModal title="Dispatch gold to refinery" onClose={onClose} size="md">
      <Stack>
        <Select
          label="From branch"
          withAsterisk
          placeholder="Select branch"
          data={branches.map((b) => ({ value: b.id, label: `${b.name} (${b.code})` }))}
          value={v.branchId}
          onChange={set('branchId')}
          description={available != null ? `In stock: ${grams(available)}` : undefined}
        />
        <NumberInput label="Weight sent (g)" withAsterisk min={0} decimalScale={3} value={v.grams} onChange={set('grams')} max={available ?? undefined} />
        <TextInput label="Refinery / buyer" withAsterisk placeholder="e.g. ABC Refiners, Hyderabad" value={v.refinery} onChange={set('refinery')} />
        <TextInput label="Reference" placeholder="Challan / docket no. (optional)" value={v.reference} onChange={set('reference')} />
        <Textarea label="Note" autosize minRows={2} value={v.note} onChange={set('note')} />
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>Cancel</Button>
          <Button
            leftSection={<IconTruckDelivery size={16} />}
            loading={save.loading}
            onClick={async () => {
              if (await save.run(v, user)) onClose();
            }}
          >
            Record dispatch
          </Button>
        </Group>
      </Stack>
    </FormModal>
  );
}

export default function Inventory() {
  const { branchId, gstOnly } = useAuth();
  const d = useData('transactions', 'dispatches', 'branches');
  const [dispatching, setDispatching] = useState(false);

  const s = useMemo(() => {
    const bills = billsFor(d.transactions, gstOnly).filter((t) => t.status === 'paid');
    // The GST admin sees GST bills only; dispatches can't be split by GST, so they are left out of that view.
    const dispatches = gstOnly ? [] : d.dispatches;
    const branchById = Object.fromEntries(d.branches.map((b) => [b.id, b]));

    const moves = [
      ...bills.map((t) => ({ id: `t-${t.id}`, at: t.createdAt, branchId: t.branchId, grams: r3(t.netWeight || 0), ref: t.billNo, kind: t.type, note: '' })),
      ...dispatches.map((x) => ({ id: `d-${x.id}`, at: x.createdAt, branchId: x.branchId, grams: -x.grams, ref: x.reference || '—', kind: 'dispatch', note: x.refinery + (x.note ? ` · ${x.note}` : '') })),
    ].sort((a, b) => a.at.localeCompare(b.at));

    const running = {};
    const last = {};
    for (const m of moves) {
      running[m.branchId] = r3((running[m.branchId] ?? 0) + m.grams);
      m.running = running[m.branchId];
      last[m.branchId] = m.at;
    }

    const shownBranches = d.branches.filter((b) => (branchId ? b.id === branchId : true));
    const rows = shownBranches
      .map((b) => ({ id: b.id, branch: b, stock: running[b.id] ?? 0, lastAt: last[b.id] ?? null }))
      .sort((a, b) => b.stock - a.stock);
    const max = Math.max(1, ...rows.map((r) => r.stock));
    const inScope = (m) => !branchId || m.branchId === branchId;
    const todays = bills.filter((t) => isToday(t.createdAt) && inScope(t));

    return {
      rows,
      max,
      total: r3(rows.reduce((x, r) => x + r.stock, 0)),
      boughtToday: r3(todays.filter((t) => t.type === 'gold_in_hand').reduce((x, t) => x + (t.netWeight || 0), 0)),
      pledgeToday: r3(todays.filter((t) => t.type === 'pledge_release').reduce((x, t) => x + (t.netWeight || 0), 0)),
      moves: moves.filter(inScope).reverse().slice(0, 50),
      stockOf: (id) => running[id] ?? 0,
      branchById,
    };
  }, [d.transactions, d.dispatches, d.branches, branchId, gstOnly]);

  return (
    <>
      <PageHeader
        title="Gold inventory"
        subtitle={gstOnly ? 'Gold bought on GST bills, per branch.' : 'Gold bought at each branch, less what has been sent to the refinery.'}
        actions={
          !gstOnly && (
            <Button leftSection={<IconTruckDelivery size={16} />} onClick={() => setDispatching(true)}>
              Dispatch to refinery
            </Button>
          )
        }
      />

      <Stack gap="lg">
        <SimpleGrid cols={{ base: 2, md: 3 }}>
          <StatCard label={branchId ? 'Gold in stock' : 'Total gold · all branches'} value={grams(s.total)} icon={IconBuildingWarehouse} loading={d.loading} />
          <StatCard label="Gold bought today" value={grams(s.boughtToday)} hint="Gold in hand bills" icon={IconArrowDownRight} color="green" loading={d.loading} />
          <StatCard label="Pledge released today" value={grams(s.pledgeToday)} hint="Gold in pledge bills" icon={IconScale} color="indigo" loading={d.loading} />
        </SimpleGrid>

        <SectionCard title="Stock per branch" icon={IconBuildingWarehouse} padding={0}>
          <DataTable
            loading={d.loading}
            rows={s.rows}
            minWidth={640}
            pageSize={20}
            empty={<Empty icon={IconBuildingWarehouse} title="No branches" />}
            columns={[
              {
                key: 'branch',
                header: 'Branch',
                mobile: 'title',
                sort: (r) => r.branch.name,
                render: (r) => (
                  <Group gap={6} wrap="nowrap">
                    <Text size="sm" fw={600}>{r.branch.name}</Text>
                    {!r.branch.active && <Badge size="xs" color="gray">Inactive</Badge>}
                  </Group>
                ),
              },
              { key: 'code', header: 'Code', mobile: 'badge', render: (r) => <Badge variant="outline" color="gray">{r.branch.code}</Badge> },
              { key: 'stock', header: 'Current stock', align: 'right', sort: (r) => r.stock, render: (r) => <Text fw={700} c="gold.8" className="num">{grams(r.stock)}</Text> },
              { key: 'bar', header: 'Share', width: 220, render: (r) => <Progress value={(Math.max(0, r.stock) / s.max) * 100} color="gold" size="md" radius="xl" miw={120} /> },
              { key: 'last', header: 'Last movement', sort: (r) => r.lastAt, render: (r) => (r.lastAt ? fmtDateTime(r.lastAt) : '—') },
            ]}
            footer={
              s.rows.length > 1 && (
                <tfoot>
                  <tr>
                    <td colSpan={2} style={{ padding: '10px 12px', fontWeight: 700 }}>Total</td>
                    <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 700 }} className="num">{grams(s.total)}</td>
                    <td colSpan={2} />
                  </tr>
                </tfoot>
              )
            }
          />
        </SectionCard>

        <SectionCard title="Recent movements (last 50)" icon={IconHistory} padding={0}>
          <DataTable
            loading={d.loading}
            rows={s.moves}
            minWidth={760}
            pageSize={15}
            empty={<Empty icon={IconHistory} title="No movements yet" />}
            columns={[
              { key: 'at', header: 'Date / time', mobile: 'title', render: (m) => fmtDateTime(m.at) },
              { key: 'branch', header: 'Branch', hidden: !!branchId, render: (m) => s.branchById[m.branchId]?.name ?? '—' },
              {
                key: 'kind',
                header: 'Type',
                mobile: 'badge',
                render: (m) =>
                  m.kind === 'dispatch' ? (
                    <Badge color="red" leftSection={<IconArrowUpRight size={12} />}>Dispatch</Badge>
                  ) : (
                    <Badge color={m.kind === 'gold_in_hand' ? 'teal' : 'indigo'} leftSection={<IconArrowDownRight size={12} />}>
                      {m.kind === 'gold_in_hand' ? 'Bought' : 'Pledge'}
                    </Badge>
                  ),
              },
              { key: 'ref', header: 'Bill / ref', render: (m) => <Text size="sm" className="mono">{m.ref}</Text> },
              { key: 'grams', header: 'Movement', align: 'right', render: (m) => <Text size="sm" fw={600} c={m.grams < 0 ? 'red.7' : 'green.7'} className="num">{m.grams > 0 ? '+' : ''}{m.grams.toFixed(3)} g</Text> },
              { key: 'running', header: 'Running total', align: 'right', render: (m) => <span className="num">{grams(m.running)}</span> },
              { key: 'note', header: 'Notes', render: (m) => <Text size="sm" c="dimmed">{m.note || '—'}</Text> },
            ]}
          />
        </SectionCard>
      </Stack>

      {dispatching && (
        <DispatchModal branches={s.rows.map((r) => r.branch).filter((b) => b.active)} stockOf={s.stockOf} onClose={() => setDispatching(false)} />
      )}
    </>
  );
}

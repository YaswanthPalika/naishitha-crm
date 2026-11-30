import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import dayjs from 'dayjs';
import {
  ActionIcon, Alert, Anchor, Badge, Button, Card, Grid, Group, Modal, NumberInput, Paper, SegmentedControl,
  Select, SimpleGrid, Stack, Table, Text, TextInput, Tooltip,
} from '@mantine/core';
import { modals } from '@mantine/modals';
import {
  IconAlertTriangle, IconCalculator, IconCircleCheck, IconFileInvoice, IconList, IconPlus, IconPrinter, IconReceipt2,
  IconTrash, IconX,
} from '@tabler/icons-react';
import { useAuth } from '../auth/AuthContext';
import { useAction, useData } from '../data/hooks';
import { cancelEstimate, convertEstimate, createEstimate } from '../data/services';
import { inScope, isToday, kycComplete, rateForDay, registerSummary } from '../data/selectors';
import { computeLine, totals } from '../lib/calc';
import { fmtDateTime, grams, inr, todayKey, maskAccount } from '../lib/format';
import { digits, isPan } from '../lib/validators';
import { ESTIMATE_STATUS, ORNAMENT_TYPES, PAN_THRESHOLD, PAYOUT_MODES, PURITY_GRADES, TXN_TYPES } from '../config';
import { CustomerSelect, useWorkingBranch } from '../components/pickers';
import { DataTable } from '../components/DataTable';
import { Empty, PageHeader, SectionCard, StatusBadge } from '../components/ui';

const NEW_LINE = { ornament: null, basis: 'cash', pcs: 1, gross: '', stone: 0, dust: 0, grade: '91.6', purity: 91.6, marginPct: 3 };

function LineEditor({ rates, onAdd, initial }) {
  const [line, setLine] = useState(() => ({ ...NEW_LINE, ...initial }));
  const set = (k) => (v) => setLine((l) => ({ ...l, [k]: v }));
  const preview = rates ? computeLine({ ...line, gross: Number(line.gross) || 0 }, rates) : null;
  const gross = Number(line.gross) || 0;
  const error = !line.ornament
    ? 'Pick an ornament'
    : !(gross > 0)
      ? 'Enter gross weight'
      : Number(line.stone) + Number(line.dust) >= gross
        ? 'Stone + dust must be less than gross'
        : !(Number(line.purity) > 0 && Number(line.purity) <= 100)
          ? 'Purity must be 0–100%'
          : null;

  return (
    <Paper withBorder p="md" bg="var(--mantine-color-default-hover)">
      <Grid gutter="sm" align="flex-end">
        <Grid.Col span={{ base: 12, sm: 6, md: 3 }}>
          <Select label="Ornament" placeholder="Select" data={ORNAMENT_TYPES} searchable value={line.ornament} onChange={set('ornament')} />
        </Grid.Col>
        <Grid.Col span={{ base: 6, sm: 3, md: 1.5 }}>
          <Select label="Basis" data={[{ value: 'cash', label: 'Cash' }, { value: 'imps', label: 'IMPS' }]} value={line.basis} onChange={set('basis')} />
        </Grid.Col>
        <Grid.Col span={{ base: 6, sm: 3, md: 1.5 }}>
          <NumberInput label="Pieces" min={1} allowDecimal={false} value={line.pcs} onChange={set('pcs')} />
        </Grid.Col>
        <Grid.Col span={{ base: 4, md: 2 }}>
          <NumberInput label="Gross (g)" min={0} decimalScale={3} value={line.gross} onChange={set('gross')} />
        </Grid.Col>
        <Grid.Col span={{ base: 4, md: 2 }}>
          <NumberInput label="Stone (g)" min={0} decimalScale={3} value={line.stone} onChange={set('stone')} />
        </Grid.Col>
        <Grid.Col span={{ base: 4, md: 2 }}>
          <NumberInput label="Dust (g)" min={0} decimalScale={3} value={line.dust} onChange={set('dust')} />
        </Grid.Col>
        <Grid.Col span={{ base: 12, sm: 6, md: 3 }}>
          <Select
            label="Purity grade"
            data={PURITY_GRADES}
            value={line.grade}
            onChange={(v) => setLine((l) => ({ ...l, grade: v, purity: Number(v) }))}
          />
        </Grid.Col>
        <Grid.Col span={{ base: 6, sm: 3, md: 2 }}>
          <NumberInput label="Tested purity %" min={0} max={100} decimalScale={2} value={line.purity} onChange={set('purity')} />
        </Grid.Col>
        <Grid.Col span={{ base: 6, sm: 3, md: 2 }}>
          <NumberInput label="Margin %" min={0} max={99} decimalScale={2} value={line.marginPct} onChange={set('marginPct')} />
        </Grid.Col>
        <Grid.Col span={{ base: 12, md: 5 }}>
          <Group justify="space-between" wrap="nowrap">
            <Text size="sm" c="dimmed">
              Net <b className="num">{grams(preview?.net ?? 0)}</b> · Payable{' '}
              <Text span fw={700} c="green.7" className="num">
                {inr(preview?.payable ?? 0)}
              </Text>
            </Text>
            <Tooltip label={error} disabled={!error}>
              <Button
                leftSection={<IconPlus size={16} />}
                disabled={!!error || !rates}
                onClick={() => {
                  onAdd({ ...line, gross, stone: Number(line.stone) || 0, dust: Number(line.dust) || 0, pcs: Number(line.pcs) || 1, purity: Number(line.purity), marginPct: Number(line.marginPct) || 0 });
                  setLine({ ...NEW_LINE, basis: line.basis, marginPct: line.marginPct });
                }}
              >
                Add
              </Button>
            </Tooltip>
          </Group>
        </Grid.Col>
      </Grid>
    </Paper>
  );
}

function ConvertModal({ estimate, onClose, onDone }) {
  const { user } = useAuth();
  const d = useData('customers', 'registers', 'cash');
  const convert = useAction(convertEstimate, { success: (t) => `Bill ${t.billNo} created` });
  const customer = d.customers.find((c) => c.id === estimate?.customerId);
  const [type, setType] = useState(estimate?.txnModel || 'gold_in_hand');
  const [mode, setMode] = useState(() => customer?.payoutMode ?? 'cash');
  const [cashPart, setCashPart] = useState('');
  const [pan, setPan] = useState('');
  const [bank, setBank] = useState(() => ({ holder: customer?.name ?? '', bankName: '', accountNo: '', ifsc: '' }));

  if (!estimate || !customer) return null;
  const reg = registerSummary(d.registers, d.cash, estimate.branchId, todayKey());
  const cashNeeded = mode === 'cash' ? estimate.total : mode === 'cash_account' ? Number(cashPart) || 0 : 0;
  const issues = [];
  if (!kycComplete(customer)) issues.push('KYC is incomplete — add ID type and number on the customer profile.');
  const needsPan = estimate.total > PAN_THRESHOLD && !customer.pan;
  if (needsPan && !isPan(pan)) issues.push(`PAN is required for bills above ${inr(PAN_THRESHOLD)} — enter it above.`);
  if (cashNeeded > 0 && !reg.register) issues.push("Today's cash register is not open.");
  if (cashNeeded > 0 && reg.register && cashNeeded > reg.balance) issues.push(`Not enough cash in register (available ${inr(reg.balance)}).`);
  if (dayjs(estimate.createdAt).format('YYYY-MM-DD') !== todayKey()) issues.push('This estimate is from an earlier day. Create a fresh estimate.');
  const needsBank = mode !== 'cash' && !customer.bank;

  return (
    <Modal opened onClose={onClose} title={`Convert ${estimate.estNo} to bill`} size="lg">
      <Stack>
        <Paper withBorder p="sm">
          <Group justify="space-between">
            <div>
              <Text fw={600}>{customer.name}</Text>
              <Text size="sm" c="dimmed">
                {customer.mobile} · {customer.code}
              </Text>
            </div>
            <div style={{ textAlign: 'right' }}>
              <Text size="xs" c="dimmed">Bill amount</Text>
              <Text fw={700} fz="xl" className="num">{inr(estimate.total)}</Text>
            </div>
          </Group>
        </Paper>

        <SimpleGrid cols={{ base: 1, sm: 2 }}>
          <Select label="Transaction type" data={Object.entries(TXN_TYPES).map(([value, label]) => ({ value, label }))} value={type} onChange={setType} />
          <div>
            <Text size="sm" fw={500} mb={4}>Payout mode</Text>
            <SegmentedControl fullWidth size="sm" data={PAYOUT_MODES.map((p) => ({ ...p, label: p.label.replace(' only', '') }))} value={mode} onChange={setMode} />
          </div>
        </SimpleGrid>

        {needsPan && (
          <TextInput
            label="Customer PAN"
            withAsterisk
            description={`Required for bills above ${inr(PAN_THRESHOLD)}. It will be saved to the customer profile.`}
            placeholder="ABCDE1234F"
            maxLength={10}
            value={pan}
            onChange={(e) => setPan(e.currentTarget.value.toUpperCase())}
            error={pan.length === 10 && !isPan(pan) ? 'Format: ABCDE1234F' : null}
          />
        )}

        {mode === 'cash_account' && (
          <NumberInput
            label="Cash part"
            description={`Balance ${inr(Math.max(0, estimate.total - (Number(cashPart) || 0)))} goes to the bank account`}
            prefix="₹ "
            min={1}
            max={estimate.total - 1}
            decimalScale={2}
            value={cashPart}
            onChange={setCashPart}
          />
        )}

        {mode !== 'cash' &&
          (customer.bank ? (
            <Alert color="gray" variant="light" title="Bank account on file">
              {customer.bank.bankName} · {maskAccount(customer.bank.accountNo)} · {customer.bank.ifsc}
            </Alert>
          ) : (
            <Card withBorder>
              <Text fw={600} size="sm" mb="xs">Bank details (required for account payout)</Text>
              <SimpleGrid cols={{ base: 1, sm: 2 }}>
                <TextInput label="Account holder" value={bank.holder} onChange={(e) => setBank({ ...bank, holder: e.currentTarget.value })} />
                <TextInput label="Bank name" value={bank.bankName} onChange={(e) => setBank({ ...bank, bankName: e.currentTarget.value })} />
                <TextInput label="Account number" inputMode="numeric" value={bank.accountNo} onChange={(e) => setBank({ ...bank, accountNo: digits(e.currentTarget.value, 18) })} />
                <TextInput label="IFSC" maxLength={11} value={bank.ifsc} onChange={(e) => setBank({ ...bank, ifsc: e.currentTarget.value.toUpperCase() })} />
              </SimpleGrid>
            </Card>
          ))}

        {cashNeeded > 0 && reg.register && (
          <Text size="sm" c="dimmed">
            Cash in register: <b className="num">{inr(reg.balance)}</b> → after payout <b className="num">{inr(reg.balance - cashNeeded)}</b>
          </Text>
        )}

        {issues.length > 0 && (
          <Alert color="red" icon={<IconAlertTriangle size={18} />} title="Cannot create bill yet">
            <Stack gap={2}>
              {issues.map((i) => (
                <Text key={i} size="sm">• {i}</Text>
              ))}
            </Stack>
            {!kycComplete(customer) && (
              <Anchor component={Link} to={`/customers/${customer.id}`} size="sm" mt={6} display="inline-block">
                Open customer profile →
              </Anchor>
            )}
          </Alert>
        )}

        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>Cancel</Button>
          <Button
            leftSection={<IconReceipt2 size={16} />}
            loading={convert.loading}
            disabled={issues.length > 0}
            onClick={async () => {
              const txn = await convert.run(estimate.id, { type, payoutMode: mode, cashAmount: cashPart, bank: needsBank ? bank : null, pan: needsPan ? pan : null }, user);
              if (txn) onDone(txn);
            }}
          >
            Create bill
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}

export default function Estimates() {
  const { user, branchId: scopeBranch, can } = useAuth();
  const { branchId, picker } = useWorkingBranch();
  const [params, setParams] = useSearchParams();
  const d = useData('customers', 'estimates', 'rates', 'branches');
  const create = useAction(createEstimate, { success: (e) => `Estimate ${e.estNo} created` });
  const cancel = useAction(cancelEstimate, { success: 'Estimate cancelled' });

  const [customerId, setCustomerId] = useState(params.get('customer'));
  // Gold snapshot handed over from the walk-in page.
  const [walkInPrefill] = useState(() => {
    const out = {};
    if (Number(params.get('gross')) > 0) out.gross = Number(params.get('gross'));
    if (Number(params.get('pcs')) > 0) out.pcs = Number(params.get('pcs'));
    return out;
  });
  const [txnModel] = useState(() => params.get('model'));
  const [lines, setLines] = useState([]);
  const [statusFilter, setStatusFilter] = useState('open');
  const [converting, setConverting] = useState(null);
  const [lastDoc, setLastDoc] = useState(null); // { kind, id, no }

  const rates = rateForDay(d.rates, todayKey());
  const ratesAreToday = rates?.date === todayKey();
  const items = useMemo(() => (rates ? lines.map((l) => computeLine(l, rates)) : []), [lines, rates]);
  const t = totals(items);
  const customerById = useMemo(() => Object.fromEntries(d.customers.map((c) => [c.id, c])), [d.customers]);
  const branchById = useMemo(() => Object.fromEntries(d.branches.map((b) => [b.id, b])), [d.branches]);
  const selectedCustomer = customerById[customerId];

  const history = can('history.view');
  const list = inScope(d.estimates, scopeBranch).filter(
    (e) => (history || isToday(e.createdAt)) && (statusFilter === 'all' || e.status === statusFilter),
  );

  const submit = async () => {
    const est = await create.run({ branchId, customerId, lines, txnModel }, user);
    if (!est) return;
    setLines([]);
    setLastDoc({ kind: 'estimate', id: est.id, no: est.estNo, estimate: est });
    if (params.get('customer')) setParams({}, { replace: true });
  };

  return (
    <>
      <PageHeader title="Estimates" subtitle="Quote a price at today's rate. Estimates are valid only on the day of issue." />

      <Stack gap="lg">
        {lastDoc && (
          <Alert
            color="green"
            icon={<IconCircleCheck size={18} />}
            withCloseButton
            onClose={() => setLastDoc(null)}
            title={lastDoc.kind === 'estimate' ? `Estimate ${lastDoc.no} created` : `Bill ${lastDoc.no} created`}
          >
            <Group gap="xs" mt={4}>
              <Button size="xs" variant="white" leftSection={<IconPrinter size={14} />} component="a" href={`/print/${lastDoc.kind === 'estimate' ? 'estimate' : 'bill'}/${lastDoc.id}`} target="_blank">
                Print {lastDoc.kind === 'estimate' ? 'estimate slip' : 'bill'}
              </Button>
              {lastDoc.kind === 'estimate' && can('bill.convert') && (
                <Button size="xs" leftSection={<IconReceipt2 size={14} />} onClick={() => setConverting(lastDoc.estimate)}>
                  Convert to bill
                </Button>
              )}
            </Group>
          </Alert>
        )}

        <SectionCard title="New estimate" icon={IconCalculator}>
          <Stack>
            {picker}
            <Grid gutter="lg">
              <Grid.Col span={{ base: 12, md: 7 }}>
                <CustomerSelect
                  customers={d.customers}
                  value={customerId}
                  onChange={setCustomerId}
                  withAsterisk
                  description={
                    <>
                      Not in the list? <Anchor component={Link} to="/walk-in" size="xs">Log a new walk-in</Anchor> first.
                    </>
                  }
                />
                {selectedCustomer && !kycComplete(selectedCustomer) && (
                  <Text size="xs" c="orange" mt={6}>
                    KYC incomplete — you can quote, but the bill needs ID details.
                  </Text>
                )}
              </Grid.Col>
              <Grid.Col span={{ base: 12, md: 5 }}>
                <Paper withBorder p="sm" h="100%">
                  <Text size="xs" c="dimmed" fw={600} tt="uppercase">
                    Today's rates (₹/g, 24K)
                  </Text>
                  {rates ? (
                    <Group gap="lg" mt={6}>
                      <div>
                        <Text size="xs" c="dimmed">Cash</Text>
                        <Text fw={700} className="num">{inr(rates.cash)}</Text>
                      </div>
                      <div>
                        <Text size="xs" c="dimmed">IMPS</Text>
                        <Text fw={700} className="num">{inr(rates.imps)}</Text>
                      </div>
                      <div>
                        <Text size="xs" c="dimmed">Silver</Text>
                        <Text fw={700} className="num">{inr(rates.silver)}</Text>
                      </div>
                    </Group>
                  ) : (
                    <Text size="sm" c="red" mt={6}>No rate set.</Text>
                  )}
                  {rates && !ratesAreToday && (
                    <Text size="xs" c="orange" mt={4}>
                      Showing rate from {dayjs(rates.date).format('DD MMM')} — today's rate not set yet.
                    </Text>
                  )}
                </Paper>
              </Grid.Col>
            </Grid>

            <LineEditor rates={ratesAreToday ? rates : null} onAdd={(l) => setLines((ls) => [...ls, l])} initial={walkInPrefill} />
            {!ratesAreToday && (
              <Alert color="orange" icon={<IconAlertTriangle size={18} />}>
                Today's gold rate has not been set by head office, so estimates cannot be created yet.
              </Alert>
            )}

            <Table.ScrollContainer minWidth={760}>
              <Table withTableBorder>
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>#</Table.Th>
                    <Table.Th>Ornament</Table.Th>
                    <Table.Th>Basis</Table.Th>
                    <Table.Th ta="right">Gross</Table.Th>
                    <Table.Th ta="right">Net</Table.Th>
                    <Table.Th ta="right">Purity</Table.Th>
                    <Table.Th ta="right">Margin</Table.Th>
                    <Table.Th ta="right">Payable</Table.Th>
                    <Table.Th />
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {items.length === 0 && (
                    <Table.Tr>
                      <Table.Td colSpan={9}>
                        <Text c="dimmed" ta="center" size="sm" py="md">
                          No ornaments added yet.
                        </Text>
                      </Table.Td>
                    </Table.Tr>
                  )}
                  {items.map((i, idx) => (
                    <Table.Tr key={idx}>
                      <Table.Td>{idx + 1}</Table.Td>
                      <Table.Td>
                        {i.ornament} <Text span c="dimmed" size="xs">× {i.pcs}</Text>
                      </Table.Td>
                      <Table.Td tt="uppercase">{i.basis}</Table.Td>
                      <Table.Td ta="right" className="num">{grams(i.gross)}</Table.Td>
                      <Table.Td ta="right" className="num">{grams(i.net)}</Table.Td>
                      <Table.Td ta="right" className="num">{i.purity}%</Table.Td>
                      <Table.Td ta="right" className="num">{i.marginPct}%</Table.Td>
                      <Table.Td ta="right" fw={600} className="num">{inr(i.payable)}</Table.Td>
                      <Table.Td ta="right">
                        <ActionIcon variant="subtle" color="red" aria-label="Remove line" onClick={() => setLines((ls) => ls.filter((_, k) => k !== idx))}>
                          <IconTrash size={16} />
                        </ActionIcon>
                      </Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
                {items.length > 0 && (
                  <Table.Tfoot>
                    <Table.Tr bg="var(--mantine-color-gold-light)">
                      <Table.Td colSpan={3} fw={600}>Estimated total</Table.Td>
                      <Table.Td ta="right" fw={600} className="num">{grams(t.gross)}</Table.Td>
                      <Table.Td ta="right" fw={600} className="num">{grams(t.net)}</Table.Td>
                      <Table.Td colSpan={2} />
                      <Table.Td ta="right" fw={700} fz="md" className="num">{inr(t.payable)}</Table.Td>
                      <Table.Td />
                    </Table.Tr>
                  </Table.Tfoot>
                )}
              </Table>
            </Table.ScrollContainer>

            <Group justify="flex-end">
              {lines.length > 0 && (
                <Button variant="default" onClick={() => setLines([])}>
                  Clear
                </Button>
              )}
              <Button leftSection={<IconFileInvoice size={16} />} onClick={submit} loading={create.loading} disabled={!customerId || !lines.length || !branchId || !ratesAreToday}>
                Create estimate
              </Button>
            </Group>
          </Stack>
        </SectionCard>

        <SectionCard
          title="Estimates"
          icon={IconList}
          padding={0}
          actions={
            <SegmentedControl
              size="xs"
              value={statusFilter}
              onChange={setStatusFilter}
              data={[
                { value: 'open', label: 'Open' },
                { value: 'converted', label: 'Converted' },
                { value: 'cancelled', label: 'Cancelled' },
                { value: 'all', label: 'All' },
              ]}
            />
          }
        >
          <DataTable
            loading={d.loading}
            rows={list}
            initialSort={{ key: 'date', dir: 'desc' }}
            empty={<Empty icon={IconFileInvoice} title="No estimates" description="Estimates you create will show up here." />}
            columns={[
              { key: 'no', header: 'Estimate #', render: (e) => <Text className="mono">{e.estNo}</Text>, sort: (e) => e.estNo },
              { key: 'date', header: 'Date', render: (e) => fmtDateTime(e.createdAt), sort: (e) => e.createdAt },
              {
                key: 'customer',
                header: 'Customer',
                sort: (e) => customerById[e.customerId]?.name,
                render: (e) => (
                  <>
                    <Anchor component={Link} to={`/customers/${e.customerId}`} size="sm" fw={500}>{customerById[e.customerId]?.name}</Anchor>
                    <Text size="xs" c="dimmed">{customerById[e.customerId]?.mobile}</Text>
                  </>
                ),
              },
              { key: 'branch', header: 'Branch', hidden: !!scopeBranch, render: (e) => branchById[e.branchId]?.name },
              { key: 'items', header: 'Items', align: 'right', render: (e) => e.items.length },
              { key: 'total', header: 'Total', align: 'right', sort: (e) => e.total, render: (e) => <Text fw={600} size="sm" className="num">{inr(e.total)}</Text> },
              {
                key: 'status',
                header: 'Status',
                render: (e) => (
                  <Group gap={4} wrap="nowrap">
                    <StatusBadge status={ESTIMATE_STATUS[e.status]} />
                    {e.status === 'open' && dayjs(e.createdAt).format('YYYY-MM-DD') !== todayKey() && <Badge color="gray" variant="outline">Expired</Badge>}
                  </Group>
                ),
              },
              {
                key: 'actions',
                header: '',
                align: 'right',
                render: (e) => (
                  <Group gap={4} justify="flex-end" wrap="nowrap">
                    <Tooltip label="Print estimate slip">
                      <ActionIcon variant="default" component="a" href={`/print/estimate/${e.id}`} target="_blank" aria-label="Print">
                        <IconPrinter size={16} />
                      </ActionIcon>
                    </Tooltip>
                    {e.status === 'converted' && e.transactionId && (
                      <Tooltip label="Print bill">
                        <ActionIcon variant="default" component="a" href={`/print/bill/${e.transactionId}`} target="_blank" aria-label="Print bill">
                          <IconReceipt2 size={16} />
                        </ActionIcon>
                      </Tooltip>
                    )}
                    {e.status === 'open' && dayjs(e.createdAt).format('YYYY-MM-DD') === todayKey() && can('bill.convert') && (
                      <Button size="xs" onClick={() => setConverting(e)}>
                        Convert
                      </Button>
                    )}
                    {e.status === 'open' && (
                      <Tooltip label="Cancel estimate">
                        <ActionIcon
                          variant="subtle"
                          color="red"
                          aria-label="Cancel estimate"
                          onClick={() =>
                            modals.openConfirmModal({
                              title: `Cancel ${e.estNo}?`,
                              children: <Text size="sm">The estimate will be marked cancelled and cannot be converted.</Text>,
                              labels: { confirm: 'Cancel estimate', cancel: 'Keep' },
                              confirmProps: { color: 'red' },
                              onConfirm: () => cancel.run(e.id, user),
                            })
                          }
                        >
                          <IconX size={16} />
                        </ActionIcon>
                      </Tooltip>
                    )}
                  </Group>
                ),
              },
            ]}
          />
        </SectionCard>
      </Stack>

      {converting && (
        <ConvertModal
          estimate={converting}
          onClose={() => setConverting(null)}
          onDone={(txn) => {
            setConverting(null);
            setLastDoc({ kind: 'bill', id: txn.id, no: txn.billNo });
          }}
        />
      )}
    </>
  );
}


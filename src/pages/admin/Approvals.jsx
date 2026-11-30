import { useMemo, useState } from 'react';
import {
  Alert, Badge, Button, Drawer, Grid, Group, Image, NumberInput, Paper, SegmentedControl, Stack, Text, Textarea, TextInput,
} from '@mantine/core';
import { IconCheck, IconChecklist, IconClockHour4, IconPhoto, IconReceipt, IconVideo, IconX } from '@tabler/icons-react';
import { useAuth } from '../../auth/AuthContext';
import { useAction, useData } from '../../data/hooks';
import { approveAndRecordPayment, decideSale } from '../../data/services';
import { inScope } from '../../data/selectors';
import { GST_PCT, KYC_DOCS, SALE_STATUS, TXN_TYPES, idTypeLabel, nextPledgeStage, payoutLabel } from '../../config';
import { DataTable } from '../../components/DataTable';
import { Empty, InfoRow, PageHeader } from '../../components/ui';
import { OrnamentTable } from '../../components/OrnamentTable';
import { PledgeProgress } from '../../components/SaleSection';
import { saleSummary } from '../../lib/saleCalc';
import { fmtDateTime, fromNow, inr, maskAccount } from '../../lib/format';

function Thumbs({ photos = [], onOpen }) {
  if (!photos.length) return <Text size="xs" c="dimmed">None</Text>;
  return (
    <Group gap={6}>
      {photos.map((src, i) => (
        <Image key={i} src={src} w={52} h={42} radius="sm" fit="cover" style={{ cursor: 'zoom-in', border: '1px solid var(--mantine-color-default-border)' }} onClick={() => onOpen(src)} />
      ))}
    </Group>
  );
}

function SaleDrawer({ sale, customer, branch, onClose }) {
  const { user } = useAuth();
  const decide = useAction(decideSale, { success: (s) => (s.status === 'approved' ? 'Sale approved' : 'Sale rejected') });
  const pay = useAction(approveAndRecordPayment, { success: 'Payment recorded and bill generated' });
  const [reference, setReference] = useState('');
  const [paymentNote, setPaymentNote] = useState('');
  const sum = saleSummary(sale);
  const isPledge = sale.txnModel === 'pledge_release';
  const pc = sum.pledge;
  const [amount, setAmount] = useState(sale.override?.amount || sum.offer);
  const [note, setNote] = useState('');
  const [preview, setPreview] = useState(null);
  const pending = sale.status === 'pending';
  const after = saleSummary({ ...sale, approvedAmount: Number(amount) || 0 });

  const payNow = async () => {
    if (await pay.run(sale.id, { amount, note, reference, paymentNote }, user)) onClose();
  };

  const run = async (approve) => {
    if (await decide.run(sale.id, { approve, amount, note }, user)) onClose();
  };

  const needsRef = sale.payoutMode !== 'cash';
  const paymentFields = (
    <Paper withBorder p="xs" radius="md">
      <Text size="sm" fw={600} mb={4}>Payment to customer</Text>
      <Text size="xs" c="dimmed" mb={6}>
        {payoutLabel(sale.payoutMode)}
        {sale.payoutMode === 'cash_account' ? ` · cash ${inr(sale.cashPart)} + transfer ${inr(after.payable - (sale.cashPart || 0))}` : ` · ${inr(after.payable)}`}
      </Text>
      <Stack gap={6}>
        {needsRef && <TextInput size="xs" label="Bank UTR / reference" withAsterisk placeholder="e.g. UTR 4123 5678 9012" value={reference} onChange={(e) => setReference(e.currentTarget.value)} />}
        <TextInput size="xs" label="Payment note" placeholder="Optional, e.g. paid by accounts" value={paymentNote} onChange={(e) => setPaymentNote(e.currentTarget.value)} />
      </Stack>
      <Text size="xs" c="dimmed" mt={6}>Marking it paid generates the invoice; it appears in Transactions to view and download.</Text>
    </Paper>
  );

  return (
    <Drawer opened onClose={onClose} position="right" size={920} title={<Text fw={700}>{TXN_TYPES[sale.txnModel]} · {sale.ref}</Text>}>
      <Stack gap="md">
        <Group gap="xs">
          <Badge color={SALE_STATUS[sale.status].color}>{SALE_STATUS[sale.status].label}</Badge>
          <Text size="sm" c="dimmed">{branch?.name} · submitted {sale.submittedAt ? fmtDateTime(sale.submittedAt) : '—'}</Text>
        </Group>

        {isPledge && (sale.status === 'approved' || sale.status === 'billed') && <PledgeProgress sale={sale} />}

        <Grid gutter="md">
          <Grid.Col span={{ base: 12, md: 6 }}>
            <Paper withBorder p="sm" radius="md">
              <Text fw={600} size="sm" mb={6}>Customer</Text>
              <InfoRow label="Name">{customer?.name}</InfoRow>
              <InfoRow label="Mobile">{customer?.mobile}</InfoRow>
              <InfoRow label="ID">{customer?.idType ? `${idTypeLabel(customer.idType)} · ${customer.idNumber}` : ''}</InfoRow>
              <InfoRow label="PAN">{customer?.pan}</InfoRow>
            </Paper>
          </Grid.Col>
          <Grid.Col span={{ base: 12, md: 6 }}>
            <Paper withBorder p="sm" radius="md">
              <Text fw={600} size="sm" mb={6}>Payout</Text>
              <InfoRow label="Mode">{payoutLabel(sale.payoutMode)}{sale.payoutMode === 'cash_account' ? ` · cash ${inr(sale.cashPart)}` : ''}</InfoRow>
              {sale.payoutMode !== 'cash' && (
                <>
                  <InfoRow label="Account">{sale.bank?.holder} ({sale.bank?.relation}) · {maskAccount(sale.bank?.accountNo)}</InfoRow>
                  <InfoRow label="Bank">{sale.bank?.bankName} · {sale.bank?.ifsc}{sale.bank?.branchName ? ` · ${sale.bank.branchName}` : ''}</InfoRow>
                </>
              )}
              <InfoRow label="GST withheld">{sale.gstWithheld ? `Yes, ${GST_PCT}%` : 'No'}</InfoRow>
            </Paper>
          </Grid.Col>
        </Grid>

        {isPledge && (
          <Paper withBorder p="sm" radius="md">
            <Group justify="space-between" mb={6}>
              <Text fw={600} size="sm">Pledge slip & loan</Text>
              {pc?.band && <Badge color={pc.band.color} variant="filled">LTV {pc.ltv.toFixed(1)}% · {pc.band.label}</Badge>}
            </Group>
            <Grid gutter="xs">
              <Grid.Col span={{ base: 12, md: 6 }}>
                <InfoRow label="Slip / loan no.">{sale.pledge?.slipNo}</InfoRow>
                <InfoRow label="Pledged with">{sale.pledge?.institution}</InfoRow>
                <InfoRow label="Gross weight">{sale.pledge?.gross ? `${Number(sale.pledge.gross).toFixed(3)} g @ ${sale.pledge.purity}%` : ''}</InfoRow>
                <InfoRow label="Other loan on gold">{sale.pledge?.otherLoan ? inr(sale.pledge.otherLoan) : ''}</InfoRow>
              </Grid.Col>
              <Grid.Col span={{ base: 12, md: 6 }}>
                <InfoRow label="Principal">{inr(sale.pledge?.principal)}</InfoRow>
                <InfoRow label="Interest + charges">{inr((sale.pledge?.interest || 0) + (sale.pledge?.charges || 0))}</InfoRow>
                <InfoRow label="Gold value (today)">{inr(pc?.goldValue)}</InfoRow>
                <InfoRow label="Cash with executive">{inr(sale.pledge?.cashWithExec)}</InfoRow>
              </Grid.Col>
            </Grid>
          </Paper>
        )}

        <div>
          <Text fw={600} size="sm" mb={6}>{isPledge ? 'Pledged ornaments' : `Ornaments · 24K rate ${inr(sale.rate24)}/g`}</Text>
          {isPledge && !sale.items?.length ? (
            <Text size="xs" c="dimmed">Not listed yet; checked when the gold is collected.</Text>
          ) : (
            <OrnamentTable rows={sale.items} rate={sale.rate24} priced={!isPledge} readOnly onChange={() => {}} />
          )}
        </div>

        <Grid gutter="md">
          <Grid.Col span={{ base: 12, md: 6 }}>
            <Text fw={600} size="sm" mb={6}><IconPhoto size={14} /> {isPledge ? 'Pledge slip photos' : 'Gold photos'}</Text>
            <Thumbs photos={sale.photos} onOpen={setPreview} />
            <Text fw={600} size="sm" mt="sm" mb={6}>KYC documents</Text>
            <Stack gap={6}>
              {KYC_DOCS.map((d) => (
                <Group key={d.key} gap="xs" wrap="nowrap" align="flex-start">
                  <Text size="xs" c="dimmed" w={150}>{d.label}</Text>
                  {d.kind === 'video' ? (
                    sale.docs?.[d.key]?.[0] ? (
                      <Group gap={4}><IconVideo size={14} /><Text size="xs">{sale.docs[d.key][0].name}</Text></Group>
                    ) : <Text size="xs" c="dimmed">None</Text>
                  ) : (
                    <Thumbs photos={sale.docs?.[d.key]} onOpen={setPreview} />
                  )}
                </Group>
              ))}
            </Stack>
          </Grid.Col>
          <Grid.Col span={{ base: 12, md: 6 }}>
            <Paper withBorder p="sm" radius="md" className="summary-box">
              <Group justify="space-between"><Text size="sm" c="dimmed">Net gold</Text><Text size="sm" className="num">{sum.net.toFixed(3)} g</Text></Group>
              {!isPledge && (
                <>
                  <Group justify="space-between"><Text size="sm" c="dimmed">Calculated</Text><Text size="sm" className="num">{inr(sum.calculated)}</Text></Group>
                  <Group justify="space-between"><Text size="sm" c="dimmed">Internal margin</Text><Text size="sm" className="num">{inr(sum.margin)} ({sum.calculated ? ((sum.margin / sum.calculated) * 100).toFixed(2) : 0}%)</Text></Group>
                </>
              )}
              <Group justify="space-between"><Text size="sm" fw={600}>{isPledge ? 'Release amount' : "Branch's final offer"}</Text><Text size="sm" fw={700} className="num">{inr(sum.offer)}</Text></Group>
            </Paper>
            {sale.override && (
              <Alert color="orange" mt="sm" p="xs" title={`Override requested · ${inr(sale.override.amount)}`}>
                <Text size="xs">{sale.override.reason}</Text>
              </Alert>
            )}
            {pending ? (
              <Stack gap="xs" mt="sm">
                <NumberInput label="Approved amount" description="Change it to amend the branch's offer" prefix="₹" thousandSeparator="," thousandsGroupStyle="lakh" decimalScale={2} hideControls value={amount} onChange={setAmount} />
                <Text size="xs" c="dimmed">
                  {sale.gstWithheld ? `GST ${inr(after.gst)} withheld · ` : ''}{isPledge ? 'release payout' : 'customer receives'} <b className="num">{inr(after.payable)}</b>
                </Text>
                <Textarea label="Note to branch" placeholder="Required when rejecting" autosize minRows={2} value={note} onChange={(e) => setNote(e.currentTarget.value)} />
                {!isPledge && paymentFields}
                <Group grow>
                  <Button color="red" variant="light" leftSection={<IconX size={16} />} loading={decide.loading} disabled={pay.loading} onClick={() => run(false)}>Reject</Button>
                  {isPledge ? (
                    <Button color="green" leftSection={<IconCheck size={16} />} loading={decide.loading} onClick={() => run(true)}>Approve</Button>
                  ) : (
                    <Button variant="light" color="green" leftSection={<IconCheck size={16} />} loading={decide.loading} disabled={pay.loading} onClick={() => run(true)}>Approve only</Button>
                  )}
                </Group>
                {!isPledge && (
                  <Button color="green" size="md" leftSection={<IconReceipt size={18} />} loading={pay.loading} disabled={decide.loading} onClick={payNow}>
                    Approve & mark paid
                  </Button>
                )}
              </Stack>
            ) : sale.status === 'approved' && !isPledge ? (
              <Stack gap="xs" mt="sm">
                <Alert color="green" p="xs">Approved {inr(sale.approvedAmount)} · waiting for payment{sale.decidedAt ? ` · ${fmtDateTime(sale.decidedAt)}` : ''}</Alert>
                {paymentFields}
                <Button color="green" size="md" leftSection={<IconReceipt size={18} />} loading={pay.loading} onClick={payNow}>
                  Mark payment done
                </Button>
              </Stack>
            ) : (
              <Alert mt="sm" color={SALE_STATUS[sale.status].color} p="xs">
                {sale.status === 'rejected' ? `Rejected: ${sale.decisionNote}` : `Approved ${inr(sale.approvedAmount)}${sale.decisionNote ? ` · ${sale.decisionNote}` : ''}`}
                {sale.decidedAt ? ` · ${fmtDateTime(sale.decidedAt)}` : ''}
              </Alert>
            )}
          </Grid.Col>
        </Grid>
      </Stack>

      <Drawer opened={!!preview} onClose={() => setPreview(null)} position="right" size="lg" title="Photo">
        {preview && <Image src={preview} radius="sm" />}
      </Drawer>
    </Drawer>
  );
}

export default function Approvals() {
  const { branchId } = useAuth();
  const { sales, customers, branches, loading } = useData('sales', 'customers', 'branches');
  const [tab, setTab] = useState('pending');
  const [openId, setOpenId] = useState(null);
  const customerById = useMemo(() => Object.fromEntries(customers.map((c) => [c.id, c])), [customers]);
  const branchById = useMemo(() => Object.fromEntries(branches.map((b) => [b.id, b])), [branches]);

  const scoped = inScope(sales, branchId).filter((s) => s.status !== 'draft');
  const rows = scoped.filter((s) => tab === 'all' || s.status === tab);
  const count = (st) => scoped.filter((s) => s.status === st).length;
  const open = openId ? sales.find((s) => s.id === openId) : null;

  return (
    <>
      <PageHeader title="Approvals" subtitle="Gold purchases sent by branches. Check the ornaments, photos and KYC, then approve (optionally amending the amount) or reject." />
      <Group mb="sm">
        <SegmentedControl
          value={tab}
          onChange={setTab}
          data={[
            { value: 'pending', label: `Pending (${count('pending')})` },
            { value: 'approved', label: `Approved (${count('approved')})` },
            { value: 'billed', label: `Billed (${count('billed')})` },
            { value: 'rejected', label: `Rejected (${count('rejected')})` },
            { value: 'all', label: 'All' },
          ]}
        />
      </Group>
      <DataTable
        loading={loading}
        rows={rows}
        onRowClick={(s) => setOpenId(s.id)}
        initialSort={{ key: 'submitted', dir: 'desc' }}
        empty={<Empty icon={IconChecklist} title={tab === 'pending' ? 'Nothing waiting for approval' : 'No sales here'} />}
        columns={[
          { key: 'ref', header: 'Ref', render: (s) => <Text size="sm" className="mono">{s.ref}</Text> },
          { key: 'submitted', header: 'Submitted', sort: (s) => s.submittedAt, render: (s) => <div><Text size="sm">{fmtDateTime(s.submittedAt)}</Text><Text size="xs" c="dimmed">{fromNow(s.submittedAt)}</Text></div> },
          { key: 'branch', header: 'Branch', hidden: !!branchId, sort: (s) => branchById[s.branchId]?.name, render: (s) => branchById[s.branchId]?.name },
          { key: 'customer', header: 'Customer', sort: (s) => customerById[s.customerId]?.name, render: (s) => <div><Text size="sm" fw={500}>{customerById[s.customerId]?.name}</Text><Text size="xs" c="dimmed">{customerById[s.customerId]?.mobile}</Text></div> },
          { key: 'type', header: 'Type', render: (s) => <Badge variant="light" color={s.txnModel === 'pledge_release' ? 'violet' : 'gold'}>{TXN_TYPES[s.txnModel]}</Badge> },
          { key: 'net', header: 'Net gold', align: 'right', sort: (s) => s.totals?.net, render: (s) => <Text size="sm" className="num">{(s.totals?.net ?? 0).toFixed(3)} g</Text> },
          {
            key: 'amount', header: 'Offer', align: 'right', sort: (s) => s.totals?.offer,
            render: (s) => (
              <div>
                <Text size="sm" fw={600} className="num">{inr(s.approvedAmount ?? s.totals?.offer)}</Text>
                {s.override && s.status === 'pending' && <Text size="xs" c="orange.8">override {inr(s.override.amount)}</Text>}
              </div>
            ),
          },
          {
            key: 'status',
            header: 'Status',
            render: (s) => {
              const next = s.status !== 'approved' ? null : s.txnModel === 'pledge_release' ? nextPledgeStage(s) : { by: 'admin', label: 'Record payment' };
              return (
                <div>
                  <Badge color={SALE_STATUS[s.status].color} leftSection={s.status === 'pending' ? <IconClockHour4 size={12} /> : null}>{SALE_STATUS[s.status].label}</Badge>
                  {next && (
                    <Text size="xs" c={next.by === 'admin' ? 'grape.7' : 'dimmed'} fw={next.by === 'admin' ? 600 : 400}>
                      {next.by === 'admin' ? 'Your step: ' : 'Branch: '}{next.label}
                    </Text>
                  )}
                </div>
              );
            },
          },
          { key: 'action', header: '', align: 'right', render: (s) => <Button size="xs" variant={s.status === 'pending' ? 'filled' : 'default'} onClick={(e) => { e.stopPropagation(); setOpenId(s.id); }}>{s.status === 'pending' ? 'Review' : 'View'}</Button> },
        ]}
      />
      {open && <SaleDrawer key={open.id + open.status} sale={open} customer={customerById[open.customerId]} branch={branchById[open.branchId]} onClose={() => setOpenId(null)} />}
    </>
  );
}


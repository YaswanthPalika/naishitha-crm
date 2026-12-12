import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Alert, Anchor, Avatar, Badge, Button, Drawer, Group, Modal, NumberInput, Paper, ScrollArea, SegmentedControl, SimpleGrid, Stack, Text, Textarea, TextInput,
  UnstyledButton,
} from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import {
  IconAlertTriangle, IconBuildingBank, IconCash, IconCheck, IconChecklist, IconChevronLeft, IconChevronRight, IconCircleCheck, IconClockHour4, IconDiamond, IconId,
  IconPhoto, IconReceipt, IconX,
} from '@tabler/icons-react';
import { useAuth } from '../../auth/AuthContext';
import { useAction, useData } from '../../data/hooks';
import { approveAndRecordPayment, decideSale } from '../../data/services';
import { inScope, isToday } from '../../data/selectors';
import { GST_PCT, KYC_DOCS, SALE_STATUS, TXN_TYPES, idTypeLabel, nextPledgeStage, payoutLabel } from '../../config';
import { DataTable } from '../../components/DataTable';
import { Empty, InfoRow, PageHeader, StatCard } from '../../components/ui';
import { OrnamentTable } from '../../components/OrnamentTable';
import { PledgeProgress } from '../../components/SaleSection';
import { rowAmount, rowNet, saleSummary } from '../../lib/saleCalc';
import { fmtDateTime, fromNow, inr, maskAccount } from '../../lib/format';
import { PhotoAvatar, PhotoImage } from '../../components/Photo';

/** Large photo tiles; tap one to see it full size. */
function PhotoGrid({ photos = [], onOpen, empty = 'No photos' }) {
  if (!photos.length) return <Text size="sm" c="dimmed">{empty}</Text>;
  return (
    <SimpleGrid cols={{ base: 3, sm: 4 }} spacing="xs">
      {photos.map((src, i) => (
        <UnstyledButton key={i} onClick={() => onOpen(photos, i)} className="photo-tile" aria-label={`Open photo ${i + 1}`}>
          <PhotoImage src={src} radius="md" fit="cover" h="100%" w="100%" alt="" />
        </UnstyledButton>
      ))}
    </SimpleGrid>
  );
}

/** Full-size photo viewer with previous / next. */
function PhotoViewer({ view, onClose }) {
  const phone = useMediaQuery('(max-width: 48em)');
  const [i, setI] = useState(view?.index ?? 0);
  if (!view) return null;
  const list = view.photos;
  const n = list.length;
  return (
    <Modal opened onClose={onClose} size="xl" fullScreen={phone} title={<Text fw={600}>{view.title} · {i + 1} of {n}</Text>} zIndex={400}>
      <Stack gap="sm">
        <PhotoImage src={list[i]} radius="md" fit="contain" mah={phone ? '75vh' : '70vh'} alt="" />
        {n > 1 && (
          <Group justify="space-between">
            <Button variant="default" leftSection={<IconChevronLeft size={16} />} onClick={() => setI((i - 1 + n) % n)}>Previous</Button>
            <Button variant="default" rightSection={<IconChevronRight size={16} />} onClick={() => setI((i + 1) % n)}>Next</Button>
          </Group>
        )}
      </Stack>
    </Modal>
  );
}

function Section({ title, icon: Icon, right, children }) {
  return (
    <Paper withBorder p="sm" radius="md">
      <Group justify="space-between" mb="xs" wrap="nowrap">
        <Group gap={6} wrap="nowrap">
          {Icon && <Icon size={16} stroke={1.7} color="var(--mantine-color-dimmed)" />}
          <Text fw={600} size="sm">{title}</Text>
        </Group>
        {right}
      </Group>
      {children}
    </Paper>
  );
}

/** Ornaments as cards on phones (the full table is too wide there). */
function OrnamentCards({ rows, priced }) {
  const list = (rows ?? []).filter((r) => r.ornament || Number(r.gross));
  if (!list.length) return <Text size="sm" c="dimmed">No ornaments listed.</Text>;
  return (
    <Stack gap="xs">
      {list.map((r, k) => (
        <Paper key={r.key ?? k} withBorder p="xs" radius="md">
          <Group justify="space-between" wrap="nowrap">
            <Text size="sm" fw={600}>{k + 1}. {r.ornament || '—'}{Number(r.pcs) > 1 ? ` × ${r.pcs}` : ''}</Text>
            {priced && <Text size="sm" fw={700} className="num">{inr(rowAmount(r))}</Text>}
          </Group>
          <Text size="xs" c="dimmed" className="num">
            Gross {Number(r.gross || 0).toFixed(3)} g · stone {Number(r.stone || 0).toFixed(3)} g · net {rowNet(r).toFixed(3)} g
          </Text>
          <Text size="xs" c="dimmed">
            {r.karat ? `${r.karat}K · ` : ''}{Number(r.purity || 0).toFixed(2)}% · {r.test || '—'}{priced ? ` · ${inr(r.rate)}/g` : ''}
          </Text>
        </Paper>
      ))}
    </Stack>
  );
}

export function SaleDrawer({ sale, customer, branch, onClose }) {
  const phone = useMediaQuery('(max-width: 48em)');
  const { user, gstOnly } = useAuth();
  const decide = useAction(decideSale, { success: (s) => (s.status === 'approved' ? 'Sale approved' : 'Sale rejected') });
  const pay = useAction(approveAndRecordPayment, { success: 'Payment recorded and bill generated' });
  const [reference, setReference] = useState('');
  const [paymentNote, setPaymentNote] = useState('');
  const sum = saleSummary(sale);
  const isPledge = sale.txnModel === 'pledge_release';
  const pc = sum.pledge;
  const [amount, setAmount] = useState(sale.override?.amount || sum.offer);
  const [note, setNote] = useState('');
  const [noteError, setNoteError] = useState(null);
  const [view, setView] = useState(null); // { photos, index, title }
  const pending = sale.status === 'pending';
  const awaitingPayment = sale.status === 'approved' && !isPledge;
  const after = saleSummary({ ...sale, approvedAmount: Number(amount) || 0 });
  const busy = decide.loading || pay.loading;
  const open = (title) => (photos, index) => setView({ photos, index, title });

  const payNow = async () => {
    if (await pay.run(sale.id, { amount, note, reference, paymentNote }, user)) onClose();
  };

  const run = async (approve) => {
    if (!approve && !note.trim()) {
      setNoteError('Write why it is rejected, so the branch knows what to fix');
      document.getElementById('decision-note')?.focus();
      return;
    }
    if (await decide.run(sale.id, { approve, amount, note }, user)) onClose();
  };

  const needsRef = sale.payoutMode !== 'cash';
  const kycPhotos = KYC_DOCS.filter((d) => d.kind !== 'video');
  const ltvColor = pc?.band?.color;

  return (
    <Drawer
      opened
      onClose={onClose}
      position="right"
      size={phone ? '100%' : 760}
      padding={0}
      title={
        <div>
          <Text fw={700}>{customer?.name ?? 'Customer'}</Text>
          <Text size="xs" c="dimmed">{TXN_TYPES[sale.txnModel]} · {sale.ref}</Text>
        </div>
      }
      styles={{ header: { paddingInline: 16, borderBottom: '1px solid var(--mantine-color-default-border)' }, body: { padding: 0 } }}
    >
      <Stack gap="sm" p="md" pb={pending || awaitingPayment ? 8 : 'md'}>
        {/* Headline: what is being asked for */}
        <Paper p="md" radius="md" className="approval-hero">
          <Group justify="space-between" align="flex-start" wrap="nowrap">
            <div>
              <Text size="xs" c="dimmed" tt="uppercase" fw={600}>{isPledge ? 'Release amount' : "Branch's offer"}</Text>
              <Text fz={28} fw={800} lh={1.15} className="num">{inr(sum.offer)}</Text>
              <Text size="xs" c="dimmed">
                {sum.net.toFixed(3)} g net · 24K {inr(sale.rate24)}/g
              </Text>
            </div>
            <Stack gap={4} align="flex-end">
              <Badge color={SALE_STATUS[sale.status].color}>{SALE_STATUS[sale.status].label}</Badge>
              {isPledge && pc?.band && <Badge color={ltvColor} variant="filled">LTV {pc.ltv.toFixed(1)}%</Badge>}
            </Stack>
          </Group>
          <Text size="xs" c="dimmed" mt={6}>
            {branch?.name} · submitted {sale.submittedAt ? `${fmtDateTime(sale.submittedAt)} (${fromNow(sale.submittedAt)})` : '—'}
          </Text>
        </Paper>

        {sale.override && (
          <Alert color="orange" p="xs" icon={<IconAlertTriangle size={16} />} title={`Branch asks for ${inr(sale.override.amount)}`}>
            <Text size="xs">{sale.override.reason}</Text>
          </Alert>
        )}

        {isPledge && (sale.status === 'approved' || sale.status === 'billed') && <PledgeProgress sale={sale} />}

        <Section title={isPledge ? 'Pledge slip photos' : 'Gold photos'} icon={IconPhoto} right={<Badge variant="light" color="gray">{sale.photos?.length ?? 0}</Badge>}>
          <PhotoGrid photos={sale.photos} onOpen={open(isPledge ? 'Pledge slip' : 'Gold photo')} empty="No photos uploaded" />
        </Section>

        <Section title="Customer & KYC" icon={IconId}>
          <Group gap="sm" wrap="nowrap" align="flex-start" mb="xs">
            {sale.docs?.customerPhoto?.[0] ? (
              <UnstyledButton onClick={() => open('Customer photo')(sale.docs.customerPhoto, 0)} aria-label="Open customer photo">
                <PhotoAvatar src={sale.docs.customerPhoto[0]} size={64} radius="md" />
              </UnstyledButton>
            ) : (
              <Avatar size={64} radius="md" color="gold">{customer?.name?.[0]}</Avatar>
            )}
            <div style={{ minWidth: 0, flex: 1 }}>
              <Text fw={600}>{customer?.name}</Text>
              <Anchor href={`tel:${customer?.mobile}`} size="sm">{customer?.mobile}</Anchor>
              <Text size="xs" c="dimmed">{[customer?.area, customer?.city].filter(Boolean).join(', ') || '—'}</Text>
              {customer?.blacklisted && <Badge color="red" variant="filled" mt={4}>Blacklisted</Badge>}
            </div>
          </Group>
          <InfoRow label="ID">{customer?.idType ? `${idTypeLabel(customer.idType)} · ${customer.idNumber}` : ''}</InfoRow>
          <InfoRow label="PAN">{customer?.pan}</InfoRow>
          <SimpleGrid cols={{ base: 1, sm: kycPhotos.length > 2 ? 3 : 2 }} spacing="xs" mt="xs">
            {kycPhotos.map((d) => (
              <div key={d.key}>
                <Text size="xs" c="dimmed" mb={4}>{d.label}</Text>
                <PhotoGrid photos={sale.docs?.[d.key]} onOpen={open(d.label)} empty="Not uploaded" />
              </div>
            ))}
          </SimpleGrid>
        </Section>

        {isPledge && (
          <Section title="Pledge slip & loan" icon={IconBuildingBank} right={pc?.band && <Badge color={ltvColor} variant="filled">{pc.band.label}</Badge>}>
            <InfoRow label="Slip / loan no.">{sale.pledge?.slipNo}</InfoRow>
            <InfoRow label="Pledged with">{sale.pledge?.institution}</InfoRow>
            <InfoRow label="Gross weight">{sale.pledge?.gross ? `${Number(sale.pledge.gross).toFixed(3)} g @ ${sale.pledge.purity}%` : ''}</InfoRow>
            <InfoRow label="Principal">{inr(sale.pledge?.principal)}</InfoRow>
            <InfoRow label="Interest">{inr(sale.pledge?.interest || 0)}</InfoRow>
            {sale.pledge?.balance != null && (
              <>
                <InfoRow label="Balance to customer">{inr(sale.pledge.balance)}</InfoRow>
                {sale.pledge.balanceNote && <InfoRow label="Re-check note">{sale.pledge.balanceNote}</InfoRow>}
                <InfoRow label="Total purchase price">{inr(sum.final)}</InfoRow>
              </>
            )}
            <InfoRow label="Gold value (today)">{inr(pc?.goldValue)}</InfoRow>
          </Section>
        )}

        <Section title={isPledge ? 'Pledged ornaments' : 'Ornaments'} icon={IconDiamond} right={<Text size="xs" c="dimmed" className="num">{sum.count} · {sum.net.toFixed(3)} g</Text>}>
          {isPledge && !sale.items?.some((r) => r.ornament) ? (
            <Text size="sm" c="dimmed">Not listed yet; checked when the gold is collected.</Text>
          ) : phone ? (
            <OrnamentCards rows={sale.items} priced={!isPledge} />
          ) : (
            <OrnamentTable rows={sale.items} rate={sale.rate24} priced={!isPledge} readOnly onChange={() => {}} />
          )}
        </Section>

        <Section title="Amounts & payout" icon={IconCash}>
          <InfoRow label="Net gold">{`${sum.net.toFixed(3)} g`}</InfoRow>
          {!isPledge && <InfoRow label="Calculated value">{inr(sum.calculated)}</InfoRow>}
          {!isPledge && !gstOnly && <InfoRow label="Internal margin">{`${inr(sum.margin)} (${sum.calculated ? ((sum.margin / sum.calculated) * 100).toFixed(2) : 0}%)`}</InfoRow>}
          <InfoRow label={isPledge ? 'Release amount' : "Branch's final offer"}>{inr(sum.offer)}</InfoRow>
          <InfoRow label="GST withheld">{sale.gstWithheld ? `Yes, ${GST_PCT}%` : 'No'}</InfoRow>
          <InfoRow label="Payout">{payoutLabel(sale.payoutMode)}{sale.payoutMode === 'cash_account' ? ` · cash ${inr(sale.cashPart)}` : ''}</InfoRow>
          {sale.payoutMode !== 'cash' && (
            <>
              <InfoRow label="Account">{`${sale.bank?.holder ?? ''} (${sale.bank?.relation ?? 'Self'}) · ${maskAccount(sale.bank?.accountNo)}`}</InfoRow>
              <InfoRow label="Bank">{[sale.bank?.bankName, sale.bank?.ifsc, sale.bank?.branchName].filter(Boolean).join(' · ')}</InfoRow>
            </>
          )}
        </Section>

        {pending && (
          <Section title="Your decision" icon={IconChecklist}>
            <Stack gap="xs">
              <NumberInput
                label="Approved amount"
                description="Change it to amend the branch's offer"
                prefix="₹"
                thousandSeparator=","
                thousandsGroupStyle="lakh"
                decimalScale={2}
                value={amount}
                onChange={setAmount}
              />
              <Text size="sm">
                {sale.gstWithheld ? `GST ${inr(after.gst)} withheld · ` : ''}
                {isPledge ? 'release payout' : 'customer receives'} <b className="num">{inr(after.payable)}</b>
              </Text>
              <Textarea
                id="decision-note"
                label="Note to branch"
                placeholder="Required when rejecting"
                autosize
                minRows={2}
                value={note}
                error={noteError}
                onChange={(e) => {
                  setNote(e.currentTarget.value);
                  setNoteError(null);
                }}
              />
              {!isPledge && needsRef && (
                <TextInput label="Bank UTR / reference" description="Only needed for “Approve & mark paid”" placeholder="e.g. UTR 4123 5678 9012" value={reference} onChange={(e) => setReference(e.currentTarget.value)} />
              )}
              {!isPledge && <TextInput label="Payment note" placeholder="Optional, e.g. paid by accounts" value={paymentNote} onChange={(e) => setPaymentNote(e.currentTarget.value)} />}
            </Stack>
          </Section>
        )}

        {awaitingPayment && (
          <Section title="Record payment" icon={IconReceipt}>
            <Alert color="green" p="xs" mb="xs">
              Approved {inr(sale.approvedAmount)} · pay {payoutLabel(sale.payoutMode).toLowerCase()}
              {sale.payoutMode === 'cash_account' ? ` (cash ${inr(sale.cashPart)} + transfer ${inr(sum.payable - (sale.cashPart || 0))})` : ` ${inr(sum.payable)}`}
            </Alert>
            <Stack gap="xs">
              {needsRef && <TextInput label="Bank UTR / reference" withAsterisk placeholder="e.g. UTR 4123 5678 9012" value={reference} onChange={(e) => setReference(e.currentTarget.value)} />}
              <TextInput label="Payment note" placeholder="Optional" value={paymentNote} onChange={(e) => setPaymentNote(e.currentTarget.value)} />
              <Text size="xs" c="dimmed">Marking it paid generates the invoice.</Text>
            </Stack>
          </Section>
        )}

        {!pending && !awaitingPayment && (
          <Alert color={SALE_STATUS[sale.status].color} p="xs">
            {sale.status === 'rejected' ? `Rejected: ${sale.decisionNote}` : `Approved ${inr(sale.approvedAmount)}${sale.decisionNote ? ` · ${sale.decisionNote}` : ''}`}
            {sale.decidedAt ? ` · ${fmtDateTime(sale.decidedAt)}` : ''}
          </Alert>
        )}
      </Stack>

      {/* Decision buttons stay at the bottom of the screen while scrolling */}
      {(pending || awaitingPayment) && (
        <div className="approval-actions">
          {pending ? (
            <Stack gap={8}>
              <Group grow gap="xs">
                <Button color="red" variant="light" size="md" leftSection={<IconX size={18} />} loading={decide.loading} disabled={busy && !decide.loading} onClick={() => run(false)}>
                  Reject
                </Button>
                <Button color="green" variant={isPledge ? 'filled' : 'light'} size="md" leftSection={<IconCheck size={18} />} loading={decide.loading} disabled={busy && !decide.loading} onClick={() => run(true)}>
                  {isPledge ? 'Approve' : 'Approve only'}
                </Button>
              </Group>
              {!isPledge && (
                <Button color="green" size="md" fullWidth leftSection={<IconReceipt size={18} />} loading={pay.loading} disabled={busy && !pay.loading} onClick={payNow}>
                  Approve & mark paid · {inr(after.payable)}
                </Button>
              )}
            </Stack>
          ) : (
            <Button color="green" size="md" fullWidth leftSection={<IconReceipt size={18} />} loading={pay.loading} onClick={payNow}>
              Mark payment done · {inr(sum.payable)}
            </Button>
          )}
        </div>
      )}

      {view && <PhotoViewer key={`${view.title}-${view.index}`} view={view} onClose={() => setView(null)} />}
    </Drawer>
  );
}

export default function Approvals() {
  const { branchId, gstOnly } = useAuth();
  const { sales, customers, branches, loading } = useData('sales', 'customers', 'branches');
  const [tab, setTab] = useState('pending');
  const [openId, setOpenId] = useState(null);
  const customerById = useMemo(() => Object.fromEntries(customers.map((c) => [c.id, c])), [customers]);
  const branchById = useMemo(() => Object.fromEntries(branches.map((b) => [b.id, b])), [branches]);

  // The GST admin approves every sale, but finished (billed) ones are listed only when GST was withheld.
  const scoped = inScope(sales, branchId).filter((s) => s.status !== 'draft' && (!gstOnly || s.status !== 'billed' || s.gstWithheld));
  const rows = scoped.filter((s) => tab === 'all' || s.status === tab);
  const count = (st) => scoped.filter((s) => s.status === st).length;
  const open = openId ? sales.find((s) => s.id === openId) : null;
  const decidedToday = scoped.filter((s) => s.decidedAt && isToday(s.decidedAt));
  const approvedToday = decidedToday.filter((s) => s.status !== 'rejected');

  return (
    <>
      <PageHeader title="Approvals" subtitle="Check the ornaments, photos and KYC, then approve or reject. Approved sales move to Payments." />
      {count('approved') > 0 && (
        <Alert color="green" mb="md" icon={<IconCash size={18} />}>
          <Group justify="space-between" gap="xs">
            <Text size="sm">{count('approved')} approved sale{count('approved') === 1 ? '' : 's'} waiting for payment.</Text>
            <Button size="xs" color="green" variant="light" component={Link} to="/admin/payments">Go to Payments</Button>
          </Group>
        </Alert>
      )}
      <SimpleGrid cols={{ base: 2, md: 4 }} spacing="sm" mb="md">
        <StatCard label="Pending" value={count('pending')} icon={IconClockHour4} color="orange" loading={loading} />
        <StatCard label="Approved today" value={approvedToday.length} icon={IconCircleCheck} color="green" loading={loading} />
        <StatCard label="Rejected today" value={decidedToday.length - approvedToday.length} icon={IconX} color="red" loading={loading} />
        <StatCard label="Approved value today" value={inr(approvedToday.reduce((x, s) => x + (s.approvedAmount || 0), 0))} icon={IconCash} loading={loading} />
      </SimpleGrid>
      <ScrollArea type="never" mb="sm" offsetScrollbars={false}>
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
      </ScrollArea>
      <DataTable
        loading={loading}
        rows={rows}
        onRowClick={(s) => setOpenId(s.id)}
        initialSort={{ key: 'submitted', dir: 'desc' }}
        empty={<Empty icon={IconChecklist} title={tab === 'pending' ? 'Nothing waiting for approval' : 'No sales here'} />}
        columns={[
          { key: 'ref', header: 'Ref', mobile: false, render: (s) => <Text size="sm" className="mono">{s.ref}</Text> },
          { key: 'submitted', header: 'Submitted', sort: (s) => s.submittedAt, render: (s) => <div><Text size="sm">{fmtDateTime(s.submittedAt)}</Text><Text size="xs" c="dimmed">{fromNow(s.submittedAt)}</Text></div> },
          { key: 'branch', header: 'Branch', hidden: !!branchId, sort: (s) => branchById[s.branchId]?.name, render: (s) => branchById[s.branchId]?.name },
          { key: 'customer', header: 'Customer', mobile: 'title', sort: (s) => customerById[s.customerId]?.name, render: (s) => <div><Text size="sm" fw={500}>{customerById[s.customerId]?.name}</Text><Text size="xs" c="dimmed">{customerById[s.customerId]?.mobile}</Text></div> },
          { key: 'type', header: 'Type', mobile: 'badge', render: (s) => <Badge variant="light" color={s.txnModel === 'pledge_release' ? 'violet' : 'gold'}>{TXN_TYPES[s.txnModel]}</Badge> },
          { key: 'net', header: 'Net gold', align: 'right', sort: (s) => s.totals?.net, render: (s) => <Text size="sm" className="num">{(s.totals?.net ?? 0).toFixed(3)} g</Text> },
          {
            key: 'amount', header: 'Offer', align: 'right', sort: (s) => s.totals?.offer,
            render: (s) => (
              <div>
                <Text size="sm" fw={600} className="num">{inr(s.approvedAmount ?? s.totals?.offer)}</Text>
                {s.override && s.status === 'pending' && <Text size="xs" c="orange.8">override {inr(s.override.amount)}</Text>}
                {s.txnModel === 'pledge_release' && Number(s.pledge?.balance) > 0 && <Text size="xs" c="grape.7" className="num">+ balance {inr(s.pledge.balance)}</Text>}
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


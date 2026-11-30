import dayjs from 'dayjs';
import { useAuth } from '../auth/AuthContext';
import { useData } from '../data/hooks';
import { inScope, rateForDay, registerFor } from '../data/selectors';
import { todayKey } from '../lib/format';
import { nextPledgeStage } from '../config';

/** Things that need attention, used by the bell menu and the sidebar badges. */
export function useAlerts() {
  const { user, isAdmin, branchId } = useAuth();
  const d = useData('renewals', 'enquiries', 'leads', 'messages', 'registers', 'rates', 'recoveries', 'branches', 'sales');
  const today = todayKey();
  const alerts = [];

  const followUps = inScope(d.enquiries, branchId).filter((e) => e.status === 'open' && e.followUpDate && e.followUpDate <= today);
  const appointments = inScope(d.leads, branchId).filter((l) => l.status === 'appointment' && l.appointmentAt && dayjs(l.appointmentAt).isSame(dayjs(), 'day'));
  const pendingRenewals = inScope(d.renewals, branchId).filter((r) => r.status === 'pending');
  const openRecovery = inScope(d.recoveries, branchId).filter((r) => r.status === 'open' || r.status === 'partial');
  const pendingSales = inScope(d.sales, branchId).filter((x) => x.status === 'pending');
  const pledgesForHo = inScope(d.sales, branchId).filter((x) => x.status === 'approved' && x.txnModel === 'pledge_release' && nextPledgeStage(x)?.by === 'admin');
  const awaitingPayment = inScope(d.sales, branchId).filter((x) => x.status === 'approved' && x.txnModel !== 'pledge_release');
  const decidedSales = inScope(d.sales, branchId).filter((x) => x.status === 'approved' || x.status === 'rejected');
  const unread = d.messages.filter((m) => isInbox(m, user) && !m.readBy.includes(user?.id));

  if (isAdmin && !rateForDay(d.rates, today)?.date?.startsWith(today)) {
    alerts.push({ id: 'rates', color: 'red', title: "Today's gold rate is not set", to: '/settings' });
  }
  if (isAdmin && pendingSales.length) {
    alerts.push({ id: 'sales', color: 'orange', title: `${pendingSales.length} gold purchase(s) awaiting your approval`, to: '/admin/approvals' });
  }
  if (isAdmin && pledgesForHo.length) {
    alerts.push({ id: 'pledge-ho', color: 'grape', title: `${pledgesForHo.length} pledge(s) waiting for head office: ${nextPledgeStage(pledgesForHo[0]).label}`, to: '/admin/approvals' });
  }
  if (isAdmin && awaitingPayment.length) {
    alerts.push({ id: 'sales-payment', color: 'green', title: `${awaitingPayment.length} approved sale(s) waiting for payment`, to: '/admin/approvals' });
  }
  if (!isAdmin && decidedSales.length) {
    const s0 = decidedSales[0];
    alerts.push({
      id: 'sales-decided',
      color: s0.status === 'approved' ? 'green' : 'red',
      title: decidedSales.length === 1 ? `Sale ${s0.ref} was ${s0.status} by head office` : `${decidedSales.length} sales decided by head office`,
      to: `/transactions/${s0.id}`,
    });
  }
  if (isAdmin && pendingRenewals.length) {
    alerts.push({ id: 'renewals', color: 'yellow', title: `${pendingRenewals.length} renewal(s) awaiting your approval`, to: '/renewals' });
  }
  const regBranches = branchId ? d.branches.filter((b) => b.id === branchId) : d.branches.filter((b) => b.active);
  const notOpen = regBranches.filter((b) => b.active && !registerFor(d.registers, b.id, today));
  if (notOpen.length && (isAdmin || user?.role === 'manager')) {
    alerts.push({
      id: 'register',
      color: 'orange',
      title: notOpen.length === 1 ? `Cash register not opened today — ${notOpen[0].name}` : `${notOpen.length} branches have not opened today's register`,
      to: '/funds',
    });
  }
  if (followUps.length) alerts.push({ id: 'followups', color: 'blue', title: `${followUps.length} enquiry follow-up(s) due`, to: '/enquiries' });
  if (appointments.length) alerts.push({ id: 'appointments', color: 'violet', title: `${appointments.length} lead appointment(s) today`, to: '/leads' });
  if (unread.length) alerts.push({ id: 'mail', color: 'gold', title: `${unread.length} unread message(s)`, to: '/mailbox' });

  return {
    alerts,
    counts: {
      followUps: followUps.length,
      pendingRenewals: pendingRenewals.length,
      openRecovery: openRecovery.length,
      unread: unread.length,
      pendingSales: pendingSales.length + pledgesForHo.length + awaitingPayment.length,
    },
  };
}

export function isInbox(message, user) {
  if (!user) return false;
  if (message.fromUserId === user.id) return false;
  if (user.role === 'admin') return message.toBranchId === null;
  return message.toBranchId === user.branchId || message.toBranchId === 'all';
}

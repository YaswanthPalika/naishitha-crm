// The server runs on UTC. Business days are Indian days, so every date the rules work with is in IST
// (UTC+05:30): "today", a bill's day, the financial year in bill numbers.
import base from 'dayjs';
import utc from 'dayjs/plugin/utc.js';

base.extend(utc);
const IST = 330;

function dayjs(input, ...rest) {
  // "2026-12-07" is a calendar day in India, not midnight UTC.
  if (typeof input === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input)) return base.utc(input).utcOffset(IST, true);
  const d = input === undefined ? base() : base(input, ...rest);
  return d.isValid() ? d.utcOffset(IST) : d;
}

Object.assign(dayjs, base);
dayjs.extend = (plugin, option) => {
  base.extend(plugin, option);
  return dayjs;
};

export default dayjs;

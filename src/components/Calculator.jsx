import { useEffect, useState } from 'react';
import { ActionIcon, Modal, SimpleGrid, Text, Tooltip, UnstyledButton } from '@mantine/core';
import { IconBackspace, IconCalculator } from '@tabler/icons-react';

const OPS = { '+': 1, '−': 1, '×': 2, '÷': 2 };

/** Evaluates "12,100 × 10 − 5%"-style input without eval(). Returns null if incomplete. */
function evaluate(expr) {
  const tokens = expr.match(/\d*\.?\d+%?|[+−×÷]/g);
  if (!tokens || OPS[tokens.at(-1)]) return null;
  const out = [];
  const stack = [];
  const apply = () => {
    const op = stack.pop();
    const b = out.pop();
    const a = out.pop();
    if (a == null || b == null) throw new Error('bad');
    out.push(op === '+' ? a + b : op === '−' ? a - b : op === '×' ? a * b : a / b);
  };
  for (const t of tokens) {
    if (OPS[t]) {
      while (stack.length && OPS[stack.at(-1)] >= OPS[t]) apply();
      stack.push(t);
    } else {
      out.push(t.endsWith('%') ? parseFloat(t) / 100 : parseFloat(t));
    }
  }
  while (stack.length) apply();
  const v = out[0];
  return Number.isFinite(v) ? Math.round(v * 1e6) / 1e6 : null;
}

const fmt = (n) => (n == null ? '' : n.toLocaleString('en-IN', { maximumFractionDigits: 6 }));

const KEYS = ['C', '⌫', '%', '÷', '7', '8', '9', '×', '4', '5', '6', '−', '1', '2', '3', '+', '00', '0', '.', '='];

function CalcPad({ onClose }) {
  const [expr, setExpr] = useState('');
  const [last, setLast] = useState(null); // shown after "="
  const result = evaluate(expr);

  const press = (k) => {
    if (k === 'C') { setExpr(''); setLast(null); return; }
    if (k === '⌫') { setExpr((e) => e.slice(0, -1)); return; }
    if (k === '=') {
      if (result != null) { setLast(expr); setExpr(String(result)); }
      return;
    }
    setLast(null);
    setExpr((e) => {
      const end = e.at(-1);
      if (OPS[k]) {
        if (!e) return k === '−' ? '' : e;
        return OPS[end] ? e.slice(0, -1) + k : e + k;
      }
      if (k === '%') return e && /\d$/.test(e) ? e + '%' : e;
      if (k === '.') {
        const num = e.split(/[+−×÷]/).at(-1);
        return num.includes('.') ? e : e + (num === '' ? '0.' : '.');
      }
      if (end === '%') return e;
      return e + k;
    });
  };

  // Keyboard: digits, + - * /, Enter, Backspace, Escape.
  useEffect(() => {
    const map = { '*': '×', x: '×', '/': '÷', '-': '−', '+': '+', Enter: '=', '=': '=', Backspace: '⌫', Delete: 'C', '%': '%', '.': '.' };
    const onKey = (e) => {
      const k = /^\d$/.test(e.key) ? e.key : map[e.key];
      if (!k) return;
      e.preventDefault();
      press(k);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <div>
      <div className="calc-display">
        <Text size="xs" c="dimmed" ta="right" className="num" truncate>{last ? `${last} =` : expr && result != null && expr !== String(result) ? `= ${fmt(result)}` : ' '}</Text>
        <Text fz={30} fw={700} ta="right" className="num" truncate>{expr ? expr.replace(/\d+(\.\d+)?/g, (m) => (m.includes('.') ? m : Number(m).toLocaleString('en-IN'))) : '0'}</Text>
      </div>
      <SimpleGrid cols={4} spacing={8} mt="sm">
        {KEYS.map((k) => (
          <UnstyledButton key={k} className="calc-key" data-kind={k === '=' ? 'eq' : OPS[k] || k === '%' ? 'op' : k === 'C' || k === '⌫' ? 'fn' : 'num'} onClick={() => press(k)} aria-label={k}>
            {k === '⌫' ? <IconBackspace size={20} /> : k}
          </UnstyledButton>
        ))}
      </SimpleGrid>
      <Text size="xs" c="dimmed" ta="center" mt="sm">
        Keyboard works too · <UnstyledButton onClick={onClose} style={{ fontSize: 12, color: 'var(--mantine-color-dimmed)', textDecoration: 'underline' }}>Close</UnstyledButton>
      </Text>
    </div>
  );
}

/** Header button that opens a simple calculator popup. */
export function CalculatorButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Tooltip label="Calculator">
        <ActionIcon variant="default" size="lg" aria-label="Calculator" onClick={() => setOpen(true)}>
          <IconCalculator size={18} />
        </ActionIcon>
      </Tooltip>
      <Modal opened={open} onClose={() => setOpen(false)} title={<Text fw={700}>Calculator</Text>} size={340} centered>
        {open && <CalcPad onClose={() => setOpen(false)} />}
      </Modal>
    </>
  );
}

import { createTheme } from '@mantine/core';

// Warm bronze-gold brand colour. Shade 7 is used for filled buttons in light
// mode so white text keeps readable contrast.
const gold = [
  '#fbf7ee',
  '#f3ead3',
  '#e6d3a4',
  '#d8bb72',
  '#cca64a',
  '#c49a33',
  '#b38a26',
  '#8f6d1b',
  '#7d5f14',
  '#6a500b',
];

// Everywhere: label, then the input, then the grey hint (description), then any error.
const ORDER = { inputWrapperOrder: ['label', 'input', 'description', 'error'] };
const below = (extra = {}) => ({ defaultProps: { ...ORDER, ...extra } });

export const theme = createTheme({
  colors: { gold },
  primaryColor: 'gold',
  primaryShade: { light: 7, dark: 5 },
  autoContrast: true,
  fontFamily: 'Inter, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
  fontFamilyMonospace: '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace',
  headings: { fontFamily: 'Inter, system-ui, sans-serif', fontWeight: '650' },
  defaultRadius: 'md',
  cursorType: 'pointer',
  components: {
    Card: { defaultProps: { withBorder: true, radius: 'md', padding: 'lg' } },
    Paper: { defaultProps: { radius: 'md' } },
    Badge: {
      defaultProps: { variant: 'light', radius: 'sm', tt: 'none', fw: 600, size: 'md' },
      styles: { root: { flexShrink: 0, overflow: 'visible' }, label: { overflow: 'visible', textOverflow: 'clip' } },
    },
    Button: { defaultProps: { radius: 'md' } },
    InputWrapper: below(),
    TextInput: below({ radius: 'md' }),
    Select: below({ radius: 'md', allowDeselect: false, checkIconPosition: 'right' }),
    NumberInput: below({ radius: 'md', thousandSeparator: ',', hideControls: true }),
    PasswordInput: below(),
    Textarea: below(),
    Autocomplete: below(),
    MultiSelect: below(),
    TagsInput: below(),
    NativeSelect: below(),
    FileInput: below(),
    DateInput: below(),
    DatePickerInput: below(),
    DateTimePicker: below(),
    MonthPickerInput: below(),
    TimeInput: below(),
    RadioGroup: below(),
    CheckboxGroup: below(),
    Modal: { defaultProps: { radius: 'md', centered: true, overlayProps: { backgroundOpacity: 0.45, blur: 2 } } },
    Tooltip: { defaultProps: { withArrow: true, openDelay: 300 } },
    Table: { defaultProps: { verticalSpacing: 'sm', highlightOnHover: true } },
  },
});

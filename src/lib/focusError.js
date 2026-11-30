/**
 * Scrolls to the first invalid field on the page, focuses it and flashes it red.
 * Works with Mantine inputs (aria-invalid) and custom blocks marked data-invalid.
 */
export function focusFirstError(root) {
  // Wait a frame so freshly set errors (and opening sections) are rendered.
  requestAnimationFrame(() =>
    setTimeout(() => {
      const scope = root ?? document;
      const el = scope.querySelector('[aria-invalid="true"], [data-invalid="true"]');
      if (!el) return;
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.focus?.({ preventScroll: true });
      const box = el.closest('.mantine-InputWrapper-root, [data-invalid="true"]') ?? el;
      box.classList.remove('error-flash');
      void box.offsetWidth; // restart the animation
      box.classList.add('error-flash');
      setTimeout(() => box.classList.remove('error-flash'), 1600);
    }, 80),
  );
}

import { Button, Group, Modal, PasswordInput, Stack } from '@mantine/core';
import { useForm } from '@mantine/form';
import { useAuth } from '../auth/AuthContext';
import { useAction } from '../data/hooks';
import { changePassword } from '../data/services';

export function ChangePasswordModal({ opened, onClose }) {
  const { user } = useAuth();
  const action = useAction(changePassword, { success: 'Password changed' });
  const form = useForm({
    initialValues: { current: '', next: '', confirm: '' },
    validate: {
      current: (v) => (v ? null : 'Enter your current password'),
      next: (v) => (v.length >= 8 ? null : 'At least 8 characters'),
      confirm: (v, all) => (v === all.next ? null : 'Passwords do not match'),
    },
  });

  const close = () => {
    form.reset();
    onClose();
  };

  return (
    <Modal opened={opened} onClose={close} title="Change password" size="sm">
      <form
        onSubmit={form.onSubmit(async (v) => {
          if (await action.run(user, v.current, v.next)) close();
        })}
      >
        <Stack>
          <PasswordInput label="Current password" {...form.getInputProps('current')} />
          <PasswordInput label="New password" {...form.getInputProps('next')} />
          <PasswordInput label="Confirm new password" {...form.getInputProps('confirm')} />
          <Group justify="flex-end">
            <Button variant="default" onClick={close}>
              Cancel
            </Button>
            <Button type="submit" loading={action.loading}>
              Update password
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}
